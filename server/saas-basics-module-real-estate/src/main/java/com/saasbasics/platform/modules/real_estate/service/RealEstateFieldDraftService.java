package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReFinanceAndServiceDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.util.*;
import java.time.LocalDateTime;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RealEstateFieldDraftService {
    private final ReOfflineDraftConflictMapper drafts;
    private final ReVisitAppointmentMapper visits;
    private final ReOpportunityMapper opportunities;
    private final RealEstateFollowUpAndVisitService work;
    private final ObjectMapper json;
    private final RealEstateTradeAndMatchService matching;
    public RealEstateFieldDraftService(ReOfflineDraftConflictMapper drafts,ReVisitAppointmentMapper visits,
            ReOpportunityMapper opportunities,RealEstateFollowUpAndVisitService work,ObjectMapper json,RealEstateTradeAndMatchService matching) {
        this.drafts=drafts; this.visits=visits; this.opportunities=opportunities; this.work=work; this.json=json;this.matching=matching;
    }

    @Transactional
    public OfflineConflictResponse sync(OfflineSyncRequest request) {
        var actor=AuthContext.requirePrincipal();
        String kind=Objects.toString(request.draftType(),"");
        if (!Set.of("FOLLOW_UP","VISIT_FEEDBACK").contains(kind)) throw new BizException("OFFLINE_DRAFT_TYPE","离线仅支持跟进或带看反馈");
        requireDraftAccess(kind);
        if (request.draftKey()==null || !request.draftKey().matches("[A-Za-z0-9_-]{12,80}"))
            throw new BizException("DRAFT_KEY_REQUIRED","请保留本机草稿编号后重新提交");
        if (request.localPayloadJson()==null || request.localPayloadJson().length()>16_000) throw new BizException("DRAFT_TOO_LARGE","草稿内容过长");
        var visit=kind.equals("VISIT_FEEDBACK") ? visits.lockForWork(actor.tenantId(),request.targetId()) : null;
        if (kind.equals("VISIT_FEEDBACK") && visit==null) throw new BizException("VISIT_NOT_FOUND","带看已删除或不在本租户");
        var opp=opportunities.lockForNeeds(actor.tenantId(),visit==null?request.targetId():visit.getOpportunityId());
        if (opp==null) throw new BizException("OPPORTUNITY_NOT_FOUND","购房机会已删除或不在本租户");
        var previous=drafts.selectOne(new LambdaQueryWrapper<ReOfflineDraftConflictEntity>().eq(ReOfflineDraftConflictEntity::getTenantId,actor.tenantId())
                .eq(ReOfflineDraftConflictEntity::getUserId,actor.userId()).eq(ReOfflineDraftConflictEntity::getClientDraftKey,request.draftKey()));
        if (previous!=null) {
            if (!previous.getTargetId().equals(request.targetId()) || !previous.getDraftType().equals(kind)
                    || !Objects.equals(previous.getLocalPayloadJson(),request.localPayloadJson()))
                throw new BizException("DRAFT_KEY_CONFLICT","同一草稿编号的内容已更改，请重新保存");
            return view(previous);
        }
        boolean owns=Objects.equals(opp.getOwnerUserId(),actor.userId());
        boolean delegate=visit!=null && Objects.equals(visit.getDelegateUserId(),actor.userId()) && visit.getRecapGraceUntil()!=null
                && visit.getRecapGraceUntil().isAfter(LocalDateTime.now()) && Objects.equals(opp.getOwnerUserId(),visit.getOwnerUserId());
        if (!owns && !delegate && !Objects.equals(opp.getCreatedBy(),actor.userId()) && (visit==null || !Objects.equals(visit.getOwnerUserId(),actor.userId()))
                && drafts.formerAdvisor(actor.tenantId(),opp.getId(),actor.userId())==0)
            throw new BizException("FORBIDDEN","该草稿不属于经办过的客户");
        var record=new ReOfflineDraftConflictEntity();
        record.setTenantId(actor.tenantId());record.setUserId(actor.userId());record.setDraftType(kind);record.setTargetId(request.targetId());
        record.setOpportunityId(opp.getId());record.setClientVersion(request.clientVersion());record.setServerVersion(visit==null?opp.getVersion():visit.getVersion());
        record.setClientDraftKey(request.draftKey());record.setLocalPayloadJson(request.localPayloadJson());record.setCreatedAt(LocalDateTime.now());
        checkConflict(record, owns || delegate, opp.getOwnerUserId());
        if (record.getConflictReason()==null && visit!=null && visit.getUnitLabelsJson()!=null) {
            try {
                List<String> rooms=json.readValue(visit.getUnitLabelsJson(),new com.fasterxml.jackson.core.type.TypeReference<>(){});
                matching.verifyVisitRooms(opp,visit.getProjectCode(),rooms);
            } catch (BizException inventoryChanged) {
                if (!Set.of("VISIT_ROOMS_CHANGED","VISIT_ROOMS_INVALID").contains(inventoryChanged.getCode())) throw inventoryChanged;
                record.setConflictReason("关联房号已变更或停售，请核对历史带看反馈后入档");
            } catch(com.fasterxml.jackson.core.JsonProcessingException invalid){record.setConflictReason("原带看房号记录待核对，已保留反馈");}
        }
        if (visit != null) {
            var form = visitForm(record);
            if (form.followUpAt() != null && (record.getConflictReason()!=null || !owns
                    || !form.followUpAt().isAfter(LocalDateTime.now())
                    || !Objects.equals(visit.getOwnerUserId(),actor.userId())
                    || !RealEstateRoleAccess.has(actor,"followup")
                    || Set.of("COMPLETED","LATE_COMPLETED").contains(visit.getStatus())
                    || !opportunities.activeForVisitCallback(actor.tenantId(),opp.getId()))) {
                String reason = Objects.toString(record.getConflictReason(),"回访时间已过或客户状态已变化");
                record.setConflictReason(reason + "。采用草稿仅保存复盘，不创建回访，请另行核对日程。");
            }
        }
        if (record.getConflictReason()==null) {
            record.setAppliedRecordId(apply(record));record.setResolutionStatus("SYNCED");record.setResolvedAt(LocalDateTime.now());
        } else {
            record.setResolutionStatus("CONFLICT_PENDING");
            if (owns && !Integer.valueOf(1).equals(opp.getInPool())) {
                var fields=new LinkedHashMap<String,Object>();
                fields.put("version",record.getServerVersion());
                if (visit==null) {
                    fields.put("stage",opp.getStage());
                    fields.put("nextActionDueAt",Objects.toString(opp.getNextActionDueAt(),null));
                    fields.put("updatedAt",Objects.toString(opp.getUpdatedAt(),null));
                } else {
                    fields.put("status",visit.getStatus());
                    fields.put("scheduledStartAt",Objects.toString(visit.getScheduledStartAt(),null));
                    fields.put("updatedAt",Objects.toString(visit.getUpdatedAt(),null));
                }
                try { record.setServerPayloadJson(json.writeValueAsString(fields)); }
                catch (com.fasterxml.jackson.core.JsonProcessingException e) {
                    throw new BizException("DRAFT_SNAPSHOT","无法保存冲突对照，请保留本机草稿再试");
                }
            }
        }
        drafts.insert(record);
        return view(record);
    }

    private void checkConflict(ReOfflineDraftConflictEntity record,boolean permitted,Long currentOwner) {
        if (!permitted) {
            record.setAssignedNewOwnerId(currentOwner);record.setConflictReason("客户已转交，请由现任负责人核对本场反馈");
        } else if (!Objects.equals(record.getClientVersion(),record.getServerVersion()) || record.getClientVersion()==null) {
            record.setConflictReason("离线版本 v"+record.getClientVersion()+" 与服务器 v"+record.getServerVersion()+" 不同，请核对后入档");
        }
    }

    public List<OfflineConflictResponse> list() {
        var actor=AuthContext.requirePrincipal();
        return drafts.visible(actor.tenantId(),actor.userId()).stream()
                .filter(row->canAccess(row.getDraftType())).map(this::view).toList();
    }

    private boolean canAccess(String kind) {
        var p=AuthContext.requirePrincipal();
        return RealEstateRoleAccess.has(p,"followup") && ("FOLLOW_UP".equals(kind)
                || ("VISIT_FEEDBACK".equals(kind) && RealEstateRoleAccess.has(p,"visit")));
    }

    private void requireDraftAccess(String kind) {
        if (!canAccess(kind)) throw new BizException("FORBIDDEN","当前岗位无权处理该类型草稿");
    }

    @Transactional
    public OfflineConflictResponse resolve(long id,boolean accept) {
        var actor=AuthContext.requirePrincipal();
        var row=drafts.lockDraft(actor.tenantId(),id);
        if (row==null) throw new BizException("DRAFT_NOT_FOUND","找不到本人经办的草稿");
        requireDraftAccess(row.getDraftType());
        var opportunity=row.getOpportunityId()!=null?opportunities.lockForNeeds(actor.tenantId(),row.getOpportunityId()):null;
        boolean owner=opportunity!=null && Objects.equals(opportunity.getOwnerUserId(),actor.userId());
        if (!owner && !Objects.equals(row.getUserId(),actor.userId())) throw new BizException("DRAFT_NOT_FOUND","找不到本人经办的草稿");
        if (!"CONFLICT_PENDING".equals(row.getResolutionStatus())) return view(row);
        if (row.getOpportunityId()!=null && !owner) throw new BizException("HANDOVER_REQUIRED","已保留原文，请由现任负责人处理");
        if (accept) {
            if (!owner) throw new BizException("DRAFT_TARGET_UNKNOWN","旧草稿缺少可核对的业务对象");
            row.setAppliedRecordId(apply(row));
        }
        row.setResolutionStatus(accept?"RESOLVED_LOCAL":"DISCARDED_SERVER_KEPT");
        row.setResolvedAt(LocalDateTime.now()); drafts.updateById(row);return view(row);
    }

    private VisitCompletionRequest visitForm(ReOfflineDraftConflictEntity row) {
        try {
            return json.readValue(row.getLocalPayloadJson(),VisitCompletionRequest.class);
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new BizException("DRAFT_CONTENT","带看草稿格式不正确，请核对内容");
        }
    }

    private Long apply(ReOfflineDraftConflictEntity row) {
        try {
            if ("VISIT_FEEDBACK".equals(row.getDraftType())) {
                var form=visitForm(row);
                if (form.followUpAt()!=null && "CONFLICT_PENDING".equals(row.getResolutionStatus())) {
                    form = new VisitCompletionRequest(form.outcome(),form.actualStartAt(),form.actualEndAt(),
                            form.actualAttendeeCount(),form.unitFeedbacks(),form.pendingQuestions(),form.nextPromise(),
                            form.cancelOrNoShowReason(),form.roomDecisions());
                }
                if (form.outcome()==null || form.outcome().isBlank()) throw new BizException("DRAFT_CONTENT","请填写带看结果");
                return work.completeVisit(row.getTargetId(),form).id();
            }
            var form=json.readValue(row.getLocalPayloadJson(),FollowUpCreateRequest.class);
            if (!Objects.equals(form.opportunityId(),row.getOpportunityId()) || form.quoteOrSummary()==null || form.quoteOrSummary().isBlank())
                throw new BizException("DRAFT_CONTENT","请核对客户与跟进内容");
            return work.addFollowUp(form).id();
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {throw new BizException("DRAFT_CONTENT","草稿格式与当前业务表单不符");}
    }
    private OfflineConflictResponse view(ReOfflineDraftConflictEntity r) {
        return new OfflineConflictResponse(r.getId(),r.getDraftType(),r.getTargetId(),r.getClientVersion(),r.getServerVersion(),
                r.getLocalPayloadJson(),r.getConflictReason(),visibleSnapshot(r),r.getResolutionStatus());
    }

    private String visibleSnapshot(ReOfflineDraftConflictEntity row) {
        if (row.getServerPayloadJson()==null || row.getOpportunityId()==null) return null;
        var actor=AuthContext.requirePrincipal();
        var current=opportunities.selectById(row.getOpportunityId());
        return current!=null && actor.tenantId().equals(current.getTenantId())
                && actor.userId().equals(current.getOwnerUserId()) && !Integer.valueOf(1).equals(current.getInPool())
                && !Integer.valueOf(1).equals(current.getDeleted()) ? row.getServerPayloadJson() : null;
    }
}
