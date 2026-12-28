package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReFinanceAndServiceDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * D03–D06 签约后服务与办证跟踪、离职接手、小公司历史导入、离线冲突草稿箱（B07）与统一异常预警（FR-19）。
 */
@Service
public class RealEstateAfterSalesAndGovernanceService {

    @org.springframework.beans.factory.annotation.Autowired private RealEstateFieldDraftService fieldDrafts;
    @org.springframework.beans.factory.annotation.Autowired private RealEstateLegacyImportService legacyImport;
    private static final Set<String> VALID_DEED_STAGES = Set.of("PENDING","WEB_FILED","DOCS_SUBMITTED","MORTGAGE_REGISTERED","BANK_DISBURSED","TAX_PAID","DEED_APPLIED","DEED_ISSUED","COMPLETED");

    private final ReAfterSalesTicketMapper ticketMapper;
    private final ReOrderMapper orderMapper;
    private final RePaymentScheduleMapper scheduleMapper;
    private final ReUnitHoldRequestMapper holdRequestMapper;
    private final ReUnitMapper unitMapper;
    private final ReAuditLogMapper auditLogMapper;
    private final ReLegacyImportBatchMapper importBatchMapper;
    private final ReOfflineDraftConflictMapper offlineConflictMapper;
    private final ReOpportunityMapper opportunityMapper;
    private final RealEstateSecurityService securityService;
    public RealEstateAfterSalesAndGovernanceService(
            ReAfterSalesTicketMapper ticketMapper,
            ReOrderMapper orderMapper,
            RePaymentScheduleMapper scheduleMapper,
            ReUnitHoldRequestMapper holdRequestMapper,
            ReUnitMapper unitMapper,
            ReAuditLogMapper auditLogMapper,
            ReLegacyImportBatchMapper importBatchMapper,
            ReOfflineDraftConflictMapper offlineConflictMapper,
            ReOpportunityMapper opportunityMapper,
            RealEstateSecurityService securityService) {
        this.ticketMapper = ticketMapper;
        this.orderMapper = orderMapper;
        this.scheduleMapper = scheduleMapper;
        this.holdRequestMapper = holdRequestMapper;
        this.unitMapper = unitMapper;
        this.auditLogMapper = auditLogMapper;
        this.importBatchMapper = importBatchMapper;
        this.offlineConflictMapper = offlineConflictMapper;
        this.opportunityMapper = opportunityMapper;
        this.securityService = securityService;
    }

    @Transactional
    public AfterSalesTicketResponse createTicket(AfterSalesTicketCreateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReOrderEntity order = requireOrder(tenantId, req.orderId());
        LocalDateTime now = LocalDateTime.now();

        ReAfterSalesTicketEntity ticket = new ReAfterSalesTicketEntity();
        ticket.setTenantId(tenantId);
        ticket.setOrderId(order.getId());
        ticket.setOpportunityId(order.getOpportunityId());
        ticket.setProjectId(order.getProjectId());
        ticket.setTicketType(req.ticketType().trim().toUpperCase(Locale.ROOT));
        ticket.setTitle(req.title().trim());
        ticket.setCommitmentText(req.commitmentText());
        ticket.setHandlerUserId(req.handlerUserId() != null ? req.handlerUserId() : order.getOwnerUserId());
        ticket.setDeedStage(req.deedStage() != null ? req.deedStage().trim().toUpperCase(Locale.ROOT) : "PENDING");
        ticket.setPriority(req.priority() != null ? req.priority().trim().toUpperCase(Locale.ROOT) : "MEDIUM");
        ticket.setSlaDueAt(req.slaDueAt() != null ? req.slaDueAt() : now.plusDays(3));
        ticket.setTicketStatus("OPEN");
        ticket.setVersion(1);
        ticket.setCreatedAt(now);
        ticket.setUpdatedAt(now);
        ticketMapper.insert(ticket);
        return toTicketResponse(ticket);
    }

    @Transactional
    public AfterSalesTicketResponse updateTicket(Long ticketId, AfterSalesTicketUpdateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReAfterSalesTicketEntity ticket = ticketMapper.selectById(ticketId);
        if (ticket == null || !tenantId.equals(ticket.getTenantId())) {
            throw new BizException("TICKET_NOT_FOUND", "售后工单不存在");
        }
        if (req.deedStage() != null && !req.deedStage().isBlank()) {
            String stage = req.deedStage().trim().toUpperCase(Locale.ROOT);
            if (!VALID_DEED_STAGES.contains(stage)) {
                throw new BizException("INVALID_DEED_STAGE", "无效的办证节点");
            }
            ticket.setDeedStage(stage);
        }
        if (req.ticketStatus() != null && !req.ticketStatus().isBlank()) {
            String target=req.ticketStatus().trim().toUpperCase(Locale.ROOT);
            if(!Set.of("OPEN","IN_PROGRESS","DEVELOPER_FOLLOWUP","RESOLVED","CLOSED","REOPENED").contains(target))
                throw new BizException("TICKET_STATUS","请选择有效工单状态");
            if (Set.of("DEVELOPER_FOLLOWUP","CLOSED","REOPENED").contains(target) && (req.resolutionNote()==null || req.resolutionNote().isBlank()))
                throw new BizException("TICKET_NOTE","请记录开发商受理回执、回访结果或重开原因");
            if ("REOPENED".equals(target)) {
                if(!Set.of("CLOSED","RESOLVED").contains(ticket.getTicketStatus())) throw new BizException("TICKET_ACTIVE","工单尚在处理中");
                ticket.setSlaDueAt(LocalDateTime.now().plusDays(1));
            }
            ticket.setTicketStatus(target);
        }
        if (req.newHandlerUserId() != null) {
            ticket.setHandlerUserId(req.newHandlerUserId());
        }
        if (req.resolutionNote() != null) {
            ticket.setResolutionNote(req.resolutionNote());
        }
        if (req.referralOpportunityId() != null) {
            ticket.setReferralOpportunityId(req.referralOpportunityId());
        }
        int expectedVersion = ticket.getVersion() == null ? 0 : ticket.getVersion();
        ticket.setVersion(expectedVersion + 1);
        ticket.setUpdatedAt(LocalDateTime.now());
        int updated = ticketMapper.update(ticket, new LambdaQueryWrapper<ReAfterSalesTicketEntity>()
                .eq(ReAfterSalesTicketEntity::getId, ticketId)
                .eq(ReAfterSalesTicketEntity::getTenantId, tenantId)
                .eq(ReAfterSalesTicketEntity::getVersion, expectedVersion));
        if (updated != 1) {
            throw new BizException("TICKET_CONFLICT", "售后工单已被他人更新，请刷新后重试");
        }
        securityService.recordAudit(tenantId,actor,"UPDATE_AFTER_SALES_TICKET","RE_TICKET",ticketId.toString(),req.resolutionNote());
        return toTicketResponse(ticket);
    }

    /**
     * 员工离职批量移交在途售后/办证/投诉工单，防止悬空无人处理。
     */
    @Transactional
    public int reassignDepartedTickets(Long fromUserId, Long toUserId) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        List<ReAfterSalesTicketEntity> openTickets = ticketMapper.selectList(new LambdaQueryWrapper<ReAfterSalesTicketEntity>()
                .eq(ReAfterSalesTicketEntity::getTenantId, tenantId)
                .eq(ReAfterSalesTicketEntity::getHandlerUserId, fromUserId)
                .ne(ReAfterSalesTicketEntity::getTicketStatus, "CLOSED"));
        LocalDateTime now = LocalDateTime.now();
        for (ReAfterSalesTicketEntity t : openTickets) {
            t.setHandlerUserId(toUserId);
            t.setVersion(t.getVersion() + 1);
            t.setUpdatedAt(now);
            ticketMapper.updateById(t);
        }
        securityService.recordAudit(tenantId, actor, "REASSIGN_AFTER_SALES_TICKETS", "USER",
                String.valueOf(fromUserId), "{\"toUserId\":" + toUserId + ",\"count\":" + openTickets.size() + "}");
        return openTickets.size();
    }

    public List<AfterSalesTicketResponse> listTickets(Long orderId) {
        return listTickets(orderId, null, null);
    }

    public List<AfterSalesTicketResponse> listTickets(Long orderId, Long recordId, String ticketType) {
        AuthPrincipal actor = requirePrincipal();
        LambdaQueryWrapper<ReAfterSalesTicketEntity> qw = new LambdaQueryWrapper<ReAfterSalesTicketEntity>()
                .eq(ReAfterSalesTicketEntity::getTenantId, actor.tenantId())
                .eq(recordId != null, ReAfterSalesTicketEntity::getId,recordId)
                .eq(ticketType != null,ReAfterSalesTicketEntity::getTicketType,ticketType);
        if (orderId != null) {
            qw.eq(ReAfterSalesTicketEntity::getOrderId, orderId);
        }
        return ticketMapper.selectList(qw.orderByDesc(ReAfterSalesTicketEntity::getId).last("LIMIT 100"))
                .stream().map(this::toTicketResponse).toList();
    }

    /**
     * D04 小公司历史在途客户/预约/未结佣单批量导入（预览校验 + 幂等落库）。
     */
    public LegacyImportResponse importLegacyData(LegacyImportRequest req) {
        return legacyImport.execute(req);
    }

    /**
     * B07 地下室离线弱网同步冲突检测：客户端 version 落后于服务端 version 时写入冲突草稿箱，绝不静默覆盖。
     */
    public OfflineConflictResponse syncOfflineDraft(OfflineSyncRequest req, Integer ignoredServerVersion) {
        return fieldDrafts.sync(req);
    }
    public List<OfflineConflictResponse> listOfflineConflicts() { return fieldDrafts.list(); }
    public OfflineConflictResponse resolveOfflineConflict(Long id,boolean accept) { return fieldDrafts.resolve(id,accept); }

    /**
     * FR-19 统一异常预警汇总：房源外联冲突、待确认代理锁房、分期逾期、售后 SLA 超时及高频明文取号告警。
     */
    public List<AlertItemResponse> listUnifiedAlerts() {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        LocalDateTime now = LocalDateTime.now();
        List<AlertItemResponse> alerts = new ArrayList<>();

        unitMapper.selectList(new LambdaQueryWrapper<ReUnitEntity>()
                        .eq(ReUnitEntity::getTenantId, tenantId)
                        .eq(ReUnitEntity::getExternalConflictFlag, 1)
                        .eq(ReUnitEntity::getDeleted, 0)
                        .last("LIMIT 20"))
                .forEach(u -> alerts.add(new AlertItemResponse(
                        "INVENTORY_CONFLICT", "HIGH",
                        "外联冲突阻断：" + u.getUnitLabel() + (u.getConflictNote() != null ? " - " + u.getConflictNote() : ""),
                        "RE_UNIT", u.getId(), now)));

        holdRequestMapper.selectList(new LambdaQueryWrapper<ReUnitHoldRequestEntity>()
                        .eq(ReUnitHoldRequestEntity::getTenantId, tenantId)
                        .eq(ReUnitHoldRequestEntity::getRequestStatus, "PENDING_CONFIRMATION")
                        .last("LIMIT 20"))
                .forEach(h -> alerts.add(new AlertItemResponse(
                        "AGENCY_HOLD_PENDING", "MEDIUM",
                        "代理锁房待案场回执：锁单 #" + h.getId(),
                        "RE_HOLD", h.getId(), h.getRequestedUntil())));

        scheduleMapper.selectList(new LambdaQueryWrapper<RePaymentScheduleEntity>()
                        .eq(RePaymentScheduleEntity::getTenantId, tenantId)
                        .eq(RePaymentScheduleEntity::getStatus, "PENDING")
                        .lt(RePaymentScheduleEntity::getDueDate, LocalDate.now())
                        .last("LIMIT 20"))
                .forEach(s -> alerts.add(new AlertItemResponse(
                        "PAYMENT_OVERDUE", "HIGH",
                        "分期应收逾期未结清：成交单 #" + s.getOrderId() + " 期次 " + s.getPhaseNo(),
                        "RE_ORDER", s.getOrderId(), s.getDueDate().atStartOfDay())));

        ticketMapper.selectList(new LambdaQueryWrapper<ReAfterSalesTicketEntity>()
                        .eq(ReAfterSalesTicketEntity::getTenantId, tenantId)
                        .ne(ReAfterSalesTicketEntity::getTicketStatus, "CLOSED")
                        .lt(ReAfterSalesTicketEntity::getSlaDueAt, now)
                        .last("LIMIT 20"))
                .forEach(t -> alerts.add(new AlertItemResponse(
                        "AFTER_SALES_SLA_OVERDUE", "HIGH",
                        "售后/办证 SLA 超时未闭环：" + t.getTitle(),
                        "RE_TICKET", t.getId(), t.getSlaDueAt())));

        auditLogMapper.selectList(new LambdaQueryWrapper<ReAuditLogEntity>()
                        .eq(ReAuditLogEntity::getTenantId, tenantId)
                        .eq(ReAuditLogEntity::getActionType, "PLAIN_PHONE_RATE_ALERT")
                        .orderByDesc(ReAuditLogEntity::getId)
                        .last("LIMIT 10"))
                .forEach(a -> alerts.add(new AlertItemResponse(
                        "SECURITY_PHONE_RATE", "HIGH",
                        "高频查看明文号码异常审计（操作人 #" + a.getActorUserId() + "）",
                        "RE_AUDIT", a.getId(), a.getCreatedAt())));

        return alerts;
    }

    private ReOrderEntity requireOrder(Long tenantId, Long orderId) {
        ReOrderEntity o = orderMapper.selectById(orderId);
        if (o == null || Integer.valueOf(1).equals(o.getDeleted()) || !tenantId.equals(o.getTenantId())) {
            throw new BizException("ORDER_NOT_FOUND", "成交单不存在");
        }
        return o;
    }

    private AfterSalesTicketResponse toTicketResponse(ReAfterSalesTicketEntity t) {
        return new AfterSalesTicketResponse(
                t.getId(), t.getOrderId(), t.getOpportunityId(), t.getProjectId(),
                t.getTicketType(), t.getTitle(), t.getCommitmentText(), t.getHandlerUserId(),
                t.getDeedStage(), t.getPriority(), t.getSlaDueAt(), t.getTicketStatus(),
                t.getResolutionNote(), t.getReferralOpportunityId());
    }

    private AuthPrincipal requirePrincipal() {
        AuthPrincipal p = AuthContext.get();
        if (p == null) {
            throw new BizException("UNAUTHORIZED", "未登录或上下文缺失");
        }
        return p;
    }
}
