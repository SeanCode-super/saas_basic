package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.RecordingSegmentItem;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Deployment-owned endpoint. The tenant must also explicitly enable site recording. */
@Component
public class RealEstateTranscriptionGateway {
    private final URI endpoint;
    private final String model;
    private final String credential;
    private final boolean acceptPrompt;
    private final ObjectMapper json;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10))
            .followRedirects(HttpClient.Redirect.NEVER).build();

    public RealEstateTranscriptionGateway(String url, String model, String credential, ObjectMapper json) {
        this(url, model, credential, json, "auto");
    }

    @Autowired
    public RealEstateTranscriptionGateway(@Value("${saas.real-estate.asr.url:}") String url,
            @Value("${saas.real-estate.asr.model:whisper-1}") String model,
            @Value("${saas.real-estate.asr.token:}") String credential, ObjectMapper json,
            @Value("${saas.real-estate.asr.hotword-mode:auto}") String hotwordMode) {
        endpoint = url.isBlank() ? null : URI.create(url.trim());
        if (endpoint != null && (endpoint.getHost() == null || endpoint.getUserInfo() != null
                || endpoint.getFragment() != null || !("https".equals(endpoint.getScheme())
                || ("http".equals(endpoint.getScheme()) && Set.of("localhost","127.0.0.1","[::1]").contains(endpoint.getHost()))))) {
            throw new IllegalArgumentException("受控转写地址须为 HTTPS 或本机回环 HTTP 地址");
        }
        this.model = model;
        this.credential = credential;
        this.json = json;
        this.acceptPrompt = switch (hotwordMode.trim().toLowerCase(Locale.ROOT)) {
            case "auto" -> "whisper-1".equals(model);
            case "prompt" -> true;
            case "off" -> false;
            default -> throw new IllegalArgumentException("转写热词模式只支持 auto、prompt 或 off");
        };
    }

    String modelId() { return model; }
    boolean configured() { return endpoint != null && !model.isBlank() && credential != null && !credential.isBlank(); }
    boolean acceptsVocabulary() { return configured() && acceptPrompt; }

    List<RecordingSegmentItem> transcribe(byte[] audio, String mime, int durationSec) {
        return transcribe(audio, mime, durationSec, RealEstateTranscriptionContext.Vocabulary.EMPTY);
    }

    List<RecordingSegmentItem> transcribe(byte[] audio, String mime, int durationSec,
                                         RealEstateTranscriptionContext.Vocabulary vocabulary) {
        return transcribe(audio,mime,durationSec,vocabulary,null);
    }

    List<RecordingSegmentItem> transcribe(byte[] audio, String mime, int durationSec,
                                         RealEstateTranscriptionContext.Vocabulary vocabulary,String attemptId) {
        if (!configured()) throw new BizException("ASR_NOT_CONFIGURED", "管理员尚未配置受控转写服务");
        if (mime == null || !Set.of("audio/wav","audio/webm","audio/ogg","audio/mpeg","audio/mp4").contains(mime)) {
            throw new BizException("INVALID_AUDIO", "录音格式无效");
        }
        String boundary = "visit-" + UUID.randomUUID();
        var body = new ByteArrayOutputStream();
        for (var field : Map.of("model", model, "response_format", "verbose_json",
                "timestamp_granularities[]", "segment").entrySet()) {
            append(body, "--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + field.getKey() +
                    "\"\r\n\r\n" + field.getValue() + "\r\n");
        }
        if (acceptPrompt && !vocabulary.isEmpty()) {
            append(body, "--" + boundary + "\r\nContent-Disposition: form-data; name=\"prompt\"\r\n\r\n"
                    + vocabulary.text() + "\r\n");
        }
        append(body, "--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"visit."
                + RealEstateRecordingMedia.extension(mime) + "\"\r\nContent-Type: " + mime + "\r\n\r\n");
        body.writeBytes(audio);
        append(body, "\r\n--" + boundary + "--\r\n");
        try {
            var request = HttpRequest.newBuilder(endpoint).timeout(Duration.ofMinutes(2))
                    .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                    .POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray()));
            if (attemptId!=null) request.header("X-Request-Id",attemptId);
            request.header("Authorization", "Bearer " + credential);
            var result = http.send(request.build(), HttpResponse.BodyHandlers.ofString());
            if (result.statusCode() / 100 != 2) throw new BizException("ASR_UNAVAILABLE", "转写服务未完成，请稍后重试");
            var segments = json.readTree(result.body()).path("segments");
            if (!segments.isArray() || segments.isEmpty() || segments.size() > 5000) {
                throw new BizException("ASR_SEGMENTS_MISSING", "转写没有返回可定位的语句，请检查音频或服务设置");
            }
            List<RecordingSegmentItem> items = new ArrayList<>();
            double previous=-1;
            for (JsonNode row : segments) {
                double start = row.path("start").asDouble(-1);
                double end = row.path("end").asDouble(-1);
                String text = row.path("text").asText("").strip();
                if (!Double.isFinite(start) || !Double.isFinite(end) || start < 0 || start < previous || start >= durationSec
                        || end <= start || end > durationSec + 1 || text.isBlank() || text.length() > 12000)
                    throw new BizException("ASR_SEGMENTS_INVALID", "转写的语句或时间范围无效，请核查原音频");
                previous=start;
                items.add(new RecordingSegmentItem((int)Math.floor(start), Math.min(durationSec, (int)Math.ceil(end)),
                        row.path("speaker").asText("待辨认"), null, null, text));
            }
            return items;
        } catch (java.io.IOException e) {
            throw new BizException("ASR_UNAVAILABLE", "无法读取转写结果，请检查服务后重试");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new BizException("ASR_INTERRUPTED", "转写中断，可重新提交");
        }
    }
    private static void append(ByteArrayOutputStream body, String text) {
        body.writeBytes(text.getBytes(StandardCharsets.UTF_8));
    }
}
