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
    @org.springframework.beans.factory.annotation.Autowired
    private RealEstateAudioPolicy audioPolicy;
    private static final Logger LOG=LoggerFactory.getLogger(RealEstateTranscriptionWorker.class);
    @org.springframework.beans.factory.annotation.Autowired
    private RealEstateUsage usage;
    private final ReVisitRecordingMapper queue;
    private final RealEstateTranscriptionGateway transcriber;
    private final RealEstateRecordingMedia media;
    private final RealEstateVisitRecordingService records;
    private final TenantAppAccess appAccess;
    private final RealEstateTranscriptionContext context;

    public RealEstateTranscriptionWorker(ReVisitRecordingMapper queue, RealEstateTranscriptionGateway transcriber,
            RealEstateRecordingMedia media, RealEstateVisitRecordingService records, TenantAppAccess appAccess,
            RealEstateTranscriptionContext context) {
        this.appAccess=appAccess;
        this.context=context;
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
        if (TenantAccessContextHolder.requiredTenantId() != tenant) {
            throw new BizException("ASR_TENANT_MISMATCH", "录音任务与当前空间不一致");
        }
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
        com.saasbasics.platform.modules.ai.api.WorkspaceAiMeter.Ticket ticket=null;
        boolean sent=false;
        try {
            var job=queue.selectById(id);
            if(job==null || !token.equals(job.getAttemptToken()) || !Objects.equals(job.getId(),id)
                    || !Objects.equals(job.getTenantId(),tenant) || !Integer.valueOf(0).equals(job.getConsentWithdrawn())) return;
            if (!transcriber.configured()) throw new BizException("ASR_NOT_CONFIGURED", "受控转写地址、型号或凭据未配置");
            authorize(job, false);
            audio=media.read(job);
            if (audioPolicy!=null) audioPolicy.verify(tenant,audio,job.getDurationSeconds());
            // Retrieving the object can take time. Re-read consent, IAM and current project status at dispatch.
            var vocabulary=authorize(job, transcriber.acceptsVocabulary());
            if (usage!=null) {
                ticket=usage.reserve(tenant,job.getRecorderUserId(),"LONG","visit-recording-"+id,
                        job.getDurationSeconds(),RealEstateUsage.digest(id+"|"+job.getAudioDigest()));
                vocabulary.requireStillVisibleIn(authorize(job,!vocabulary.isEmpty()));
                usage.dispatch(ticket);
            }
            sent=true;
            var segments=ticket==null || ticket.attemptId()==null
                    ?transcriber.transcribe(audio,job.getAudioMime(),job.getDurationSeconds(),vocabulary)
                    :transcriber.transcribe(audio,job.getAudioMime(),job.getDurationSeconds(),vocabulary,ticket.attemptId());
            vocabulary.requireStillVisibleIn(authorize(job, !vocabulary.isEmpty()));
            if (usage==null || ticket.jobId()==null) queue.finish(tenant,id,token,"AWAITING_REVIEW",records.write(segments),null);
            else usage.completeRecording(ticket,transcriber.modelId(),
                    ()->queue.finish(tenant,id,token,"AWAITING_REVIEW",records.write(segments),null));
        } catch(RuntimeException e) {
            if (ticket!=null && ticket.jobId()!=null && !sent) usage.failure(ticket);
            if (ticket!=null && ticket.jobId()!=null && sent) {
                if (e instanceof BizException b && Set.of("ASR_SEGMENTS_MISSING","ASR_SEGMENTS_INVALID",
                        "ASR_NOT_CONFIGURED","INVALID_AUDIO").contains(b.getCode())) usage.failure(ticket);
                else usage.unknown(ticket);
            }
            String message=e instanceof BizException ? e.getMessage() : "音频读取或转写失败，可检查存储和转写服务后重试";
            queue.finish(tenant,id,token,"FAILED","[]",message.substring(0,Math.min(180,message.length())));
        } finally {
            if(audio!=null) Arrays.fill(audio,(byte)0);
        }
    }

    private RealEstateTranscriptionContext.Vocabulary authorize(ReVisitRecordingEntity job, boolean requestHints) {
        if (audioPolicy!=null && !audioPolicy.allows(job.getTenantId(),"long"))
            throw new BizException("ASR_NOT_APPROVED","当前空间未批准长录音转写");
        if (!appAccess.isInstalled(job.getTenantId(), "real_estate", 1) || !records.enabled(job.getTenantId())) {
            throw new BizException("ASR_DISABLED", "租户已关闭现场录音处理");
        }
        return context.authorize(job, requestHints);
    }
}
