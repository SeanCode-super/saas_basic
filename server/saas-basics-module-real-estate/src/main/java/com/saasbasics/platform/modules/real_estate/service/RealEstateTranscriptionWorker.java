package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.*;
import com.saasbasics.platform.modules.real_estate.entity.ReVisitRecordingEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReVisitRecordingMapper;
import java.util.*;
import org.slf4j.*;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class RealEstateTranscriptionWorker {
    private static final Logger LOG=LoggerFactory.getLogger(RealEstateTranscriptionWorker.class);
    private final ReVisitRecordingMapper queue;
    private final RealEstateTranscriptionGateway transcriber;
    private final RealEstateRecordingMedia media;
    private final RealEstateVisitRecordingService records;
    private final TenantAppAccess appAccess;

    public RealEstateTranscriptionWorker(ReVisitRecordingMapper queue, RealEstateTranscriptionGateway transcriber,
            RealEstateRecordingMedia media, RealEstateVisitRecordingService records, TenantAppAccess appAccess) {
        this.appAccess=appAccess;
        this.queue=queue; this.transcriber=transcriber; this.media=media; this.records=records;
    }

    @Scheduled(fixedDelayString="${saas.real-estate.asr.poll-ms:5000}")
    public void run() {
        List<ReVisitRecordingEntity> batch;
        try(var scope=TenantAccessContextHolder.openSystemBypass(TenantAccessContext.BypassOperation.SYSTEM_TASK_OR_ANNOTATION_IGNORE,
                "Enumerate pending property visit recordings by ID")) {
            batch=queue.queueHeads();
        }
        for (var head:batch) {
            try(var scope=TenantAccessContextHolder.openTenant(head.getTenantId(),"visit-recording-worker",0L)) {
                process(head);
            } catch (RuntimeException e) {
                LOG.warn("房产录音作业暂未完成 tenant={} recording={} error={}",head.getTenantId(),head.getId(),e.getClass().getSimpleName());
            }
        }
    }

    void process(ReVisitRecordingEntity head) {
        long tenant=head.getTenantId(), id=head.getId();
        if ("CONSENT_WITHDRAWN".equals(head.getTranscriptionStatus())) {
            var current=queue.selectById(id);
            if (current!=null && tenant==current.getTenantId() && Integer.valueOf(1).equals(current.getConsentWithdrawn())
                    && current.getAudioFileRef()!=null && current.getAudioDigest()!=null) {
                media.purge(current); queue.clearAudioReference(tenant,id);
            }
            return;
        }
        String token=UUID.randomUUID().toString();
        if (queue.claim(tenant,id,token)!=1) return;
        byte[] audio=null;
        try {
            var job=queue.selectById(id);
            if(job==null || !token.equals(job.getAttemptToken()) || !Integer.valueOf(0).equals(job.getConsentWithdrawn())) return;
            if(!appAccess.isInstalled(tenant,"real_estate",1) || !records.enabled(tenant)) throw new BizException("ASR_DISABLED","租户已关闭现场录音处理");
            audio=media.read(job);
            var segments=transcriber.transcribe(audio,job.getAudioMime(),job.getDurationSeconds());
            queue.finish(tenant,id,token,"AWAITING_REVIEW",records.write(segments),null);
        } catch(RuntimeException e) {
            String message=e instanceof BizException ? e.getMessage() : "音频读取或转写失败，可检查存储和转写服务后重试";
            queue.finish(tenant,id,token,"FAILED","[]",message.substring(0,Math.min(180,message.length())));
        } finally {
            if(audio!=null) Arrays.fill(audio,(byte)0);
        }
    }
}
