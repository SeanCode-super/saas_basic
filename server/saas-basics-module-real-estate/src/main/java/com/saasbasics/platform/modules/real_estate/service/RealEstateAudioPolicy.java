package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.real_estate.mapper.ReUsageMapper;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.concurrent.*;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/** Authorize a speech scene by public workspace ID. The recorder cannot declare the billable duration. */
@Component
public class RealEstateAudioPolicy {
    private final Environment env;
    private final ReUsageMapper rows;
    private final RealEstateTranscriptionGateway speech;
    private static final String PREFIX="saas.real-estate.asr.";
    private final Semaphore slots=new Semaphore(3);

    RealEstateAudioPolicy(Environment env,ReUsageMapper rows,RealEstateTranscriptionGateway speech) {
        this.env=env;
        this.rows=rows;
        this.speech=speech;
    }

    private Path decoder() {
        String value=env.getProperty(PREFIX+"decoder","");
        if (value.isBlank()) return null;
        Path path=Path.of(value);
        return path.isAbsolute() && Files.isRegularFile(path) && Files.isExecutable(path)?path:null;
    }

    boolean allows(long tenant,String mode) {
        if (tenant!=TenantAccessContextHolder.requiredTenantId()) return false;
        var space=rows.space(tenant,false);
        if (space==null) return "long".equals(mode);
        if (!"long".equals(mode) && !"memo".equals(mode)) return false;
        String region=env.getProperty("saas.real-estate.inference.region","").trim();
        return speech.configured() && !region.isBlank() && region.equals(env.getProperty(PREFIX+"region"))
                && speech.modelId().equals(env.getProperty(PREFIX+mode+".model"))
                && (!"long".equals(mode) || decoder()!=null)
                && Arrays.stream(env.getProperty(PREFIX+mode+".workspaces","").split(","))
                   .map(String::trim).anyMatch(space.workspace()::equals);
    }

    void verify(long tenant,byte[] audio,int declared) {
        if (tenant!=TenantAccessContextHolder.requiredTenantId()) throw denied();
        if (rows.space(tenant,false)==null) return;
        if (!allows(tenant,"long")) throw denied();
        var path=decoder();
        if (path==null) throw denied();
        if (!slots.tryAcquire()) throw new BizException("AUDIO_BUSY","正在核验其他录音，请稍后重试");
        try {
            int actual=seconds(path,audio);
            if (actual!=declared) throw new BizException("INVALID_AUDIO_DURATION","服务端核验时长为 "+actual+" 秒，请核对后重试");
        } finally { slots.release(); }
    }

    private static BizException denied() {
        return new BizException("ASR_NOT_APPROVED","本工作区未启用受控长录音核验，可使用文字复盘");
    }
    private static BizException invalid() {
        return new BizException("INVALID_AUDIO","无法核验音频或已超过两小时，未调用转写服务");
    }

    // Count decoded samples, including silence. Never trust container duration/bitrate or ASR segment ends.
    static int seconds(Path binary,byte[] audio) {
        String format=switch (RealEstateRecordingMedia.detectMime(audio)) {
            case "audio/webm" -> "matroska";
            case "audio/mp4" -> "mov";
            case "audio/ogg" -> "ogg";
            case "audio/mpeg" -> "mp3";
            case "audio/wav" -> "wav";
            default -> throw invalid();
        };
        Process process;
        try {
            var builder=new ProcessBuilder(binary.toString(),"-nostdin","-loglevel","error","-xerror",
                    "-threads","1","-protocol_whitelist","pipe","-f",format,"-i","pipe:0",
                    "-map","0:a:0","-vn","-sn","-dn","-ac","1","-ar","8000","-f","s16le","pipe:1");
            builder.environment().clear();
            process=builder.redirectError(ProcessBuilder.Redirect.DISCARD).start();
        } catch(IOException ex) { throw invalid(); }
        try (var tasks=Executors.newVirtualThreadPerTaskExecutor()) {
            try {
                var write=tasks.submit(()->{
                    try (var out=process.getOutputStream()) { out.write(audio); }
                    return true;
                });
                var count=tasks.submit(()->{
                    var chunk=new byte[16384];
                    int length=0;
                    try (var decoded=process.getInputStream()) {
                        for (int n;(n=decoded.read(chunk))!=-1;) {
                            length+=n;
                            if (length>7200*16000) throw invalid();
                        }
                    } finally { Arrays.fill(chunk,(byte)0); }
                    return length;
                });
                int bytes=count.get(40,TimeUnit.SECONDS);
                if (bytes<=0 || bytes%2!=0 || !process.waitFor(2,TimeUnit.SECONDS) || process.exitValue()!=0
                        || !write.get(2,TimeUnit.SECONDS)) throw invalid();
                return (bytes+15999)/16000;
            } finally { process.destroyForcibly(); }
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw invalid();
        } catch (TimeoutException|ExecutionException ex) { throw invalid(); }
    }
}
