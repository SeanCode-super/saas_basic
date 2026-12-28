package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.*;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.FollowUpCreateRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RealEstateVisitRecordingService {
    @org.springframework.beans.factory.annotation.Autowired
    private RealEstateAudioPolicy audioPolicy;
    private final ReVisitRecordingMapper recordings;
    private final ReVisitAppointmentMapper visits;
    private final ReOpportunityMapper opportunities;
    private final ReFamilyMemberMapper members;
    private final RePreferenceMapper preferences;
    private final ReTenantConfigMapper configs;
    private final ReUnitMapper units;
    private final ReProjectMapper projects;
    private final RealEstateSecurityService security;
    private final RealEstateTranscriptionGateway transcriber;
    private final RealEstateRecordingMedia media;
    private final RealEstateFollowUpAndVisitService followUps;
    private final ObjectProvider<RealEstateV13CompletionService> matching;
    private final ObjectMapper json;

    public RealEstateVisitRecordingService(ReVisitRecordingMapper recordings, ReVisitAppointmentMapper visits,
            ReOpportunityMapper opportunities, ReFamilyMemberMapper members, RePreferenceMapper preferences,
            ReTenantConfigMapper configs, ReUnitMapper units, ReProjectMapper projects, RealEstateSecurityService security,
            RealEstateTranscriptionGateway transcriber, RealEstateRecordingMedia media, RealEstateFollowUpAndVisitService followUps,
            ObjectProvider<RealEstateV13CompletionService> matching, ObjectMapper json) {
        this.recordings = recordings;
        this.visits = visits;
        this.opportunities = opportunities;
        this.members = members;
        this.preferences = preferences;
        this.configs = configs;
        this.units = units;
        this.projects = projects;
        this.security = security;
        this.transcriber = transcriber;
        this.media = media;
        this.followUps = followUps;
        this.matching = matching;
        this.json = json;
    }

    private AuthPrincipal actor() {
        AuthPrincipal a = AuthContext.get();
        if (a == null) throw new BizException("UNAUTHORIZED", "请先登录");
        return a;
    }

    public RecordingCapability capability(long opportunityId) {
        var actor = actor();
        opportunity(actor, opportunityId);
        String reason = unavailableReason(actor.tenantId());
        var choices = visits.selectList(new LambdaQueryWrapper<ReVisitAppointmentEntity>()
                .eq(ReVisitAppointmentEntity::getTenantId, actor.tenantId())
                .eq(ReVisitAppointmentEntity::getOpportunityId, opportunityId).eq(ReVisitAppointmentEntity::getDeleted, 0)
                .notIn(ReVisitAppointmentEntity::getStatus, List.of("CANCELLED","NO_SHOW","RESCHEDULED"))
                .orderByDesc(ReVisitAppointmentEntity::getScheduledStartAt).last("LIMIT 60"))
                .stream().map(v -> new CaptureVisit(v.getId(),v.getProjectCode(),v.getScheduledStartAt(),v.getStatus(),
                        list(v.getUnitLabelsJson(), new TypeReference<List<String>>() {}),
                        scheduledParticipants(v))).toList();
        return new RecordingCapability(reason == null, reason, choices);
    }

    boolean enabled(long tenantId) {
        var config = configs.selectOne(new LambdaQueryWrapper<ReTenantConfigEntity>()
                .eq(ReTenantConfigEntity::getTenantId,tenantId).eq(ReTenantConfigEntity::getDeleted,0));
        return config != null && Integer.valueOf(1).equals(config.getAudioRecordingEnabled());
    }

    String unavailableReason(long tenantId) {
        if (!enabled(tenantId)) return "本租户尚未启用现场录音，可填写带看手记";
        if (audioPolicy!=null && !audioPolicy.allows(tenantId,"long"))
            return "当前工作区尚未批准长录音与时长核验，可填写带看手记";
        if (!transcriber.configured()) return "尚未配置受控转写服务，可填写带看手记";
        if (!media.configured(tenantId)) return "尚未配置可用的录音文件存储，可填写带看手记";
        return null;
    }

    public Map<String,Object> configuration() {
        return Map.of("enabled",enabled(actor().tenantId()),"asrConfigured",transcriber.configured() && (audioPolicy==null || audioPolicy.allows(actor().tenantId(),"long")));
    }

    @Transactional
    public Map<String,Object> configure(boolean enabled) {
        var actor = actor();
        ReTenantConfigEntity cfg = configs.selectOne(new LambdaQueryWrapper<ReTenantConfigEntity>()
                .eq(ReTenantConfigEntity::getTenantId, actor.tenantId()).eq(ReTenantConfigEntity::getDeleted,0));
        if (cfg == null) { cfg = new ReTenantConfigEntity(); cfg.setTenantId(actor.tenantId()); cfg.setAudioRecordingEnabled(enabled ? 1 : 0); configs.insert(cfg); }
        else { cfg.setAudioRecordingEnabled(enabled ? 1 : 0); configs.updateById(cfg); }
        security.recordAudit(actor.tenantId(),actor,"RECORDING_CONFIG","RE_TENANT",actor.tenantId().toString(),"{\"enabled\":"+enabled+"}");
        return configuration();
    }

    private List<String> scheduledParticipants(ReVisitAppointmentEntity visit) {
        List<Long> ids = list(visit.getParticipantMemberIdsJson(), new TypeReference<List<Long>>() {});
        if (ids.isEmpty()) return List.of();
        return members.selectList(new LambdaQueryWrapper<ReFamilyMemberEntity>().eq(ReFamilyMemberEntity::getTenantId,visit.getTenantId())
                .eq(ReFamilyMemberEntity::getDeleted,0).in(ReFamilyMemberEntity::getId,ids))
                .stream().map(ReFamilyMemberEntity::getSalutation).filter(Objects::nonNull).distinct().toList();
    }

    @Transactional
    public VisitRecordingResponse start(VisitRecordingCreateRequest req) {
        var a = actor();
        if (!req.consentConfirmed() || !enabled(a.tenantId())) throw new BizException("RECORDING_CONSENT_REQUIRED","须启用租户录音，并取得在场所有人的告知同意");
        opportunity(a, req.opportunityId());
        var visit = visits.selectById(req.visitAppointmentId());
        if (visit == null || !Objects.equals(visit.getTenantId(),a.tenantId()) || !Objects.equals(visit.getOpportunityId(),req.opportunityId())
                || !Integer.valueOf(0).equals(visit.getDeleted()) || Set.of("CANCELLED","NO_SHOW","RESCHEDULED").contains(visit.getStatus()))
            throw new BizException("INVALID_RECORDING_VISIT","请选择本客户有效的带看记录");
        if (req.audioFileRef() != null || (req.segments() != null && !req.segments().isEmpty()))
            throw new BizException("RECORDING_SOURCE_REQUIRED","请通过本次带看上传音频，手记请使用跟进记录");
        if (req.captureKey() == null || !req.captureKey().matches("[A-Za-z0-9_-]{12,72}")
                || req.consentParticipants() == null || req.consentParticipants().isEmpty() || req.consentParticipants().size() > 80
                || req.consentParticipants().stream().anyMatch(p -> p == null || p.isBlank() || p.length() > 80))
            throw new BizException("RECORDING_CONSENT_REQUIRED","请登记每位在场参与人的称谓和同意");
        var participants = req.consentParticipants().stream().map(String::trim).distinct().sorted().toList();
        if (!participants.containsAll(scheduledParticipants(visit))) throw new BizException("RECORDING_PARTICIPANTS","请逐一确认参加本场带看的人员已同意");
        String reason = unavailableReason(a.tenantId());
        if (reason != null) throw new BizException("RECORDING_UNAVAILABLE",reason);
        // Serialize duplicate capture registrations for this opportunity, including device retries.
        opportunities.lockForNeeds(a.tenantId(),req.opportunityId());
        var previous = recordings.selectOne(new LambdaQueryWrapper<ReVisitRecordingEntity>().eq(ReVisitRecordingEntity::getTenantId,a.tenantId())
                .eq(ReVisitRecordingEntity::getRecorderUserId,a.userId()).eq(ReVisitRecordingEntity::getCaptureKey,req.captureKey()));
        if (previous != null) {
            if (!Objects.equals(previous.getVisitAppointmentId(),req.visitAppointmentId()) || !Objects.equals(previous.getConsentParticipantsJson(),write(participants)))
                throw new BizException("CAPTURE_CONFLICT","请为此次参与人和带看重新登记录音");
            return response(previous);
        }
        var rec = new ReVisitRecordingEntity();
        rec.setTenantId(a.tenantId()); rec.setOpportunityId(req.opportunityId()); rec.setVisitAppointmentId(visit.getId());
        rec.setCaptureKey(req.captureKey()); rec.setRecorderUserId(a.userId()); rec.setConsentConfirmed(1);
        rec.setConsentParticipantsJson(write(participants)); rec.setConsentWithdrawn(0); rec.setDurationSeconds(0);
        rec.setTranscriptionStatus("AWAITING_AUDIO"); rec.setTranscriptSegmentsJson("[]");
        rec.setCreatedAt(LocalDateTime.now()); rec.setUpdatedAt(rec.getCreatedAt());
        recordings.insert(rec);
        security.recordAudit(a.tenantId(),a,"RECORDING_CONSENT","RE_RECORDING",rec.getId().toString(),"{\"participants\":"+participants.size()+"}");
        return response(rec);
    }

    @Transactional
    public VisitRecordingResponse upload(long id, byte[] audio, int seconds) {
        var rec = requireRecord(id,true);
        assertActive(rec);
        if (!Objects.equals(rec.getRecorderUserId(),actor().userId())) throw new BizException("FORBIDDEN","请由本次录音人上传");
        if (!"AWAITING_AUDIO".equals(rec.getTranscriptionStatus())) {
            if (Objects.equals(rec.getAudioDigest(), RealEstateRecordingMedia.digest(audio))) return response(rec);
            throw new BizException("RECORDING_ALREADY_UPLOADED","本次录音已有其他音频");
        }
        String reason = unavailableReason(rec.getTenantId());
        if (reason != null) throw new BizException("RECORDING_UNAVAILABLE",reason);
        if (seconds <= 0 || seconds > 7200) throw new BizException("INVALID_AUDIO_DURATION","本段录音时长须在 1 秒至 2 小时内");
        if (audioPolicy!=null) audioPolicy.verify(rec.getTenantId(),audio,seconds);
        media.save(rec,audio); rec.setDurationSeconds(seconds); rec.setTranscriptionStatus("QUEUED");
        rec.setUpdatedAt(LocalDateTime.now()); recordings.updateById(rec);
        return response(rec);
    }

    @Transactional
    public VisitRecordingResponse retry(long id) {
        var rec = requireRecord(id,true); assertActive(rec);
        if (!"FAILED".equals(rec.getTranscriptionStatus())) return response(rec);
        String reason = unavailableReason(rec.getTenantId());
        if (reason != null) throw new BizException("RECORDING_UNAVAILABLE",reason);
        rec.setTranscriptionStatus("QUEUED"); rec.setFailureNote(""); rec.setUpdatedAt(LocalDateTime.now()); recordings.updateById(rec);
        return response(rec);
    }

    public record Playback(String mime,byte[] content) {}
    public Playback playback(long id) {
        var rec = requireRecord(id,false); assertActive(rec);
        return new Playback(rec.getAudioMime(),media.read(rec));
    }

    public List<VisitRecordingResponse> listFor(long opportunityId) {
        var a=actor(); opportunity(a,opportunityId);
        return recordings.selectList(new LambdaQueryWrapper<ReVisitRecordingEntity>().eq(ReVisitRecordingEntity::getTenantId,a.tenantId())
                .eq(ReVisitRecordingEntity::getOpportunityId,opportunityId).orderByDesc(ReVisitRecordingEntity::getId).last("LIMIT 100"))
                .stream().map(this::response).toList();
    }

    List<SituationEvidence> confirmedEvidence(Long opportunityId) {
        var a=actor();
        if (!RealEstateRoleAccess.has(a,"visit")) return List.of();
        var confirmed = recordings.selectList(new LambdaQueryWrapper<ReVisitRecordingEntity>()
                .eq(ReVisitRecordingEntity::getTenantId,a.tenantId()).eq(ReVisitRecordingEntity::getOpportunityId,opportunityId)
                .eq(ReVisitRecordingEntity::getConsentWithdrawn,0).eq(ReVisitRecordingEntity::getTranscriptionStatus,"CONFIRMED")
                .orderByDesc(ReVisitRecordingEntity::getId).last("LIMIT 100"));
        return confirmed.stream().flatMap(r -> list(r.getTranscriptSegmentsJson(), new TypeReference<List<RecordingSegmentItem>>() {}).stream()
                .filter(s -> s.reviewedUse() != null)
                .map(s -> new SituationEvidence(r.getId(),r.getVisitAppointmentId(),s.startSec(),s.endSec(),s.speakerLabel(),s.unitLabel(),
                        s.reviewedUse(),s.confirmedValue(),s.content(),r.getCreatedAt()))).toList();
    }

    @Transactional
    public VisitRecordingResponse withdraw(long id) {
        var rec = requireRecord(id,true);
        if (recordings.withdraw(rec.getTenantId(),id)>0)
            security.recordAudit(rec.getTenantId(),actor(),"WITHDRAW_RECORDING_CONSENT","RE_RECORDING",Long.toString(id),"{\"playbackRevoked\":true}");
        return response(recordings.selectById(id));
    }

    @Transactional
    public VisitRecordingResponse confirm(long id, RecordingReviewRequest req) {
        var rec = requireRecord(id,true); assertActive(rec);
        if ("CONFIRMED".equals(rec.getTranscriptionStatus())) return response(rec);
        if (!"AWAITING_REVIEW".equals(rec.getTranscriptionStatus())) throw new BizException("RECORDING_NOT_READY","请先等待真实转写完成");
        if (req.selections() == null || req.selections().isEmpty()) throw new BizException("NO_REVIEWED_SEGMENT","请至少选一条已核对语句");
        var a = actor();
        var opp = opportunities.lockForNeeds(a.tenantId(),rec.getOpportunityId());
        var visit=visits.selectById(rec.getVisitAppointmentId());
        if (req.expectedNeedVersion()==null || !Objects.equals(req.expectedNeedVersion(),opp.getVersion()))
            throw new BizException("NEEDS_CHANGED","客户需求已变化，请刷新核对后再确认");
        List<RecordingSegmentItem> segments = new ArrayList<>(list(rec.getTranscriptSegmentsJson(), new TypeReference<List<RecordingSegmentItem>>() {}));
        var seen = new HashSet<Integer>();
        var family = new LinkedHashSet<Long>();
        boolean needsChanged=false;
        for (ReviewedSegment item:req.selections()) {
            if (item == null || item.sourceIndex()<0 || item.sourceIndex()>=segments.size() || !seen.add(item.sourceIndex()))
                throw new BizException("INVALID_SEGMENT","选中的语句无效或重复");
            String role=Objects.toString(item.speakerRole(),"UNKNOWN");
            if (!Set.of("CUSTOMER","ADVISOR","UNKNOWN").contains(role)) throw new BizException("INVALID_SPEAKER","请选择说话人");
            String action=Objects.toString(item.useAs(),"NOTE");
            ReFamilyMemberEntity member=null;
            if (item.linkedMemberId()!=null) {
                member=members.selectById(item.linkedMemberId());
                if (!role.equals("CUSTOMER") || member==null || !a.tenantId().equals(member.getTenantId()) || !Objects.equals(opp.getFamilyId(),member.getFamilyId())
                        || !members.forDemand(a.tenantId(),opp.getId()).stream().anyMatch(m -> m.getId().equals(item.linkedMemberId()))
                        || !Integer.valueOf(0).equals(member.getDeleted())) throw new BizException("INVALID_MEMBER","说话人须属于本客户家庭");
                family.add(member.getId());
            }
            if (item.unitLabel()!=null && !item.unitLabel().isBlank() && !list(visit.getUnitLabelsJson(), new TypeReference<List<String>>() {}).contains(item.unitLabel()))
                throw new BizException("INVALID_VISIT_UNIT","请选择本次带看的房号");
            var evidence=segments.get(item.sourceIndex());
            String speaker=member!=null ? member.getSalutation() : role.equals("ADVISOR") ? "顾问" : "待辨认";
            segments.set(item.sourceIndex(),new RecordingSegmentItem(evidence.startSec(),evidence.endSec(),speaker,item.linkedMemberId(),item.unitLabel(),evidence.content(),action,item.confirmedValue()));
            if (action.equals("NOTE")) continue;
            if (member==null || !role.equals("CUSTOMER")) throw new BizException("CONFIRM_SPEAKER","归档需求前请先确认表达该意见的家庭成员");
            String value=item.confirmedValue()==null?"":item.confirmedValue().trim();
            if (action.equals("BUDGET_MAX")) {
                if (!value.matches("[0-9]{1,12}(\\.[0-9]{1,2})?") || new BigDecimal(value).signum()<=0)
                    throw new BizException("INVALID_BUDGET","请填写核对后的预算上限（元）");
                opp.setBudgetMax(new BigDecimal(value));
            } else {
                if (!Set.of("LAYOUT","PRODUCT_TYPE","AREA_MIN","AREA_MAX","PREFERRED","EXCLUDED_UNIT_ID").contains(action))
                    throw new BizException("INVALID_REQUIREMENT","请选择需求类型");
                if (action.equals("EXCLUDED_UNIT_ID")) {
                    ReUnitEntity u;
                    if (item.excludedUnitId() != null) {
                        u = units.selectById(item.excludedUnitId());
                    } else {
                        var project = projects.selectOne(new LambdaQueryWrapper<ReProjectEntity>()
                                .eq(ReProjectEntity::getTenantId, a.tenantId()).eq(ReProjectEntity::getDeleted, 0)
                                .eq(ReProjectEntity::getProjectCode, visit.getProjectCode()));
                        var candidates = project == null || item.unitLabel() == null ? List.<ReUnitEntity>of() :
                                units.selectList(new LambdaQueryWrapper<ReUnitEntity>().eq(ReUnitEntity::getTenantId, a.tenantId())
                                        .eq(ReUnitEntity::getDeleted, 0).eq(ReUnitEntity::getProjectId, project.getId())
                                        .eq(ReUnitEntity::getUnitLabel, item.unitLabel()).last("LIMIT 2"));
                        u = candidates.size() == 1 ? candidates.getFirst() : null;
                    }
                    var p=u==null?null:projects.selectById(u.getProjectId());
                    if (p==null || !a.tenantId().equals(u.getTenantId()) || !a.tenantId().equals(p.getTenantId())
                            || !Objects.equals(visit.getProjectCode(),p.getProjectCode()) || !Objects.equals(u.getUnitLabel(),item.unitLabel()))
                        throw new BizException("INVALID_VISIT_UNIT","请从本场带看的房号中选择明确排除的一套");
                    value=u.getId().toString();
                }
                if (value.isBlank() || value.length()>450) throw new BizException("INVALID_REQUIREMENT","请填写核实后的需求内容");
                var pref=new RePreferenceEntity();
                pref.setTenantId(a.tenantId()); pref.setOpportunityId(opp.getId()); pref.setProposerMemberId(member.getId());
                pref.setProposerLabel(member.getSalutation()); pref.setCategory(action.equals("PREFERRED")?"CUSTOM":action);
                pref.setRequirementLevel(action.equals("PREFERRED")?"PREFERRED":"REQUIRED"); pref.setSourceKind("REVIEWED_RECORDING");
                pref.setContent(value); pref.setConflictGroupKey("REC-"+id+"-"+item.sourceIndex()); pref.setIsJointRequirement(0);
                pref.setConfirmedJoint(0); pref.setCreatedBy(a.userId()); pref.setUpdatedBy(a.userId()); pref.setDeleted(0);
                preferences.insert(pref);
            }
            needsChanged=true;
        }
        if (needsChanged) { opp.setVersion(opp.getVersion()+1); opp.setUpdatedAt(LocalDateTime.now()); opportunities.updateById(opp); }
        String summary=Objects.toString(req.sharedSummary(),"").strip();
        if (summary.length()>800) throw new BizException("SUMMARY_TOO_LONG","共享摘要最多 800 字");
        if (summary.isEmpty()) summary="已核对本场带看 "+seen.size()+" 条语句，详见授权录音记录 #"+id;
        var follow=followUps.addFollowUp(new FollowUpCreateRequest(opp.getId(),rec.getCreatedAt(),List.copyOf(family),
                "ONSITE",visit.getProjectCode(),null,true,summary,null,null,null,null,null,null,null,false,null,false));
        rec.setConfirmedFollowUpId(follow.id()); rec.setTranscriptionStatus("CONFIRMED"); rec.setTranscriptSegmentsJson(write(segments));
        rec.setUpdatedAt(LocalDateTime.now()); recordings.updateById(rec);
        if (needsChanged) matching.getObject().autoRecommendTop3(opp.getId(),"RECORDING_CONFIRMED");
        return response(rec);
    }

    private ReOpportunityEntity opportunity(AuthPrincipal a,Long id) {
        var opp=opportunities.selectById(id);
        if (opp==null || !Integer.valueOf(0).equals(opp.getDeleted())) throw new BizException("OPPORTUNITY_NOT_FOUND","购房机会不存在");
        security.requireOpportunityDetails(opp,a); return opp;
    }
    private ReVisitRecordingEntity requireRecord(long id,boolean lock) {
        var a=actor(); var rec=lock?recordings.lockRecording(a.tenantId(),id):recordings.selectById(id);
        if (rec==null || !a.tenantId().equals(rec.getTenantId())) throw new BizException("RECORDING_NOT_FOUND","录音记录不存在");
        opportunity(a,rec.getOpportunityId()); return rec;
    }
    private void assertActive(ReVisitRecordingEntity r) {
        if (!Integer.valueOf(0).equals(r.getConsentWithdrawn())) throw new BizException("RECORDING_CONSENT_WITHDRAWN","参与人已撤回录音同意");
    }
    private VisitRecordingResponse response(ReVisitRecordingEntity r) {
        boolean withdrawn=Integer.valueOf(1).equals(r.getConsentWithdrawn());
        return new VisitRecordingResponse(r.getId(),r.getOpportunityId(),r.getVisitAppointmentId(),
                !withdrawn && r.getAudioKeyCipher()!=null ? "/api/real-estate/visit-recordings/"+r.getId()+"/audio" : null,
                Objects.requireNonNullElse(r.getDurationSeconds(),0),Integer.valueOf(1).equals(r.getConsentConfirmed()),withdrawn,r.getTranscriptionStatus(),
                withdrawn?List.of():list(r.getTranscriptSegmentsJson(),new TypeReference<List<RecordingSegmentItem>>() {}),r.getFailureNote(),r.getConfirmedFollowUpId());
    }
    private <T> List<T> list(String raw,TypeReference<List<T>> type) {
        if(raw==null || raw.isBlank()) return List.of();
        try { return json.readValue(raw,type); } catch(Exception e) { throw new IllegalStateException("带看关联资料格式无效",e); }
    }
    String write(Object value) {
        try { return json.writeValueAsString(value); } catch(Exception e) { throw new IllegalStateException("写入带看资料失败",e); }
    }
}
