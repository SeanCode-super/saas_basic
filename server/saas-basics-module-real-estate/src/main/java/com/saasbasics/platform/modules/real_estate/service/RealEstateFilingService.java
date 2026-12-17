package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.mapper.ReFilingMapper;
import jakarta.validation.constraints.NotNull;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RealEstateFilingService {

    private static final DateTimeFormatter DT_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");
    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd");

    private final ReFilingMapper filingMapper;

    public RealEstateFilingService(ReFilingMapper filingMapper) {
        this.filingMapper = filingMapper;
    }

    public record FilingCreateRequest(
            @NotNull Long projectId,
            LocalDateTime expectedVisitAt,
            Integer protectionDays,
            String remark
    ) {}

    public record FilingRenewRequest(
            Integer protectionDays
    ) {}

    public record FilingResponse(
            Long id,
            Long opportunityId,
            Long projectId,
            String projectName,
            String filingContactName,
            String filingContactPhone,
            String customerName,
            String customerPhoneMasked,
            Long advisorUserId,
            String advisorName,
            String advisorPhone,
            String expectedVisitAt,
            int protectionDays,
            String expiresAt,
            String effectiveStatus,
            String statusLabel,
            long remainingHours,
            String countdownText,
            String filingText,
            String remark,
            String createdAt
    ) {}

    public List<FilingResponse> listByOpportunity(Long opportunityId) {
        AuthPrincipal actor = requireActor();
        return filingMapper.listByOpportunity(actor.tenantId(), opportunityId)
                .stream()
                .map(this::toResponse)
                .toList();
    }

    public record FilingLedgerPagedResponse(
            int totalAll,
            int activeCount,
            int expiringCount,
            int expiredCount,
            int visitedCount,
            int total,
            int page,
            int size,
            List<FilingResponse> items
    ) {}

    public List<FilingResponse> listAll(String keyword, String status) {
        AuthPrincipal actor = requireActor();
        String kw = keyword != null && !keyword.isBlank() ? keyword.trim() : null;
        String st = status != null && !status.isBlank() ? status.trim().toUpperCase() : "ALL";
        return filingMapper.listAll(actor.tenantId(), kw)
                .stream()
                .map(this::toResponse)
                .filter(r -> "ALL".equals(st) || st.equals(r.effectiveStatus()))
                .toList();
    }

    public FilingLedgerPagedResponse listAllPaged(String keyword, String status, Long projectId, int page, int size) {
        AuthPrincipal actor = requireActor();
        String kw = keyword != null && !keyword.isBlank() ? keyword.trim() : null;
        String st = status != null && !status.isBlank() ? status.trim().toUpperCase() : "ALL";

        List<FilingResponse> allRows = filingMapper.listAll(actor.tenantId(), null)
                .stream()
                .map(this::toResponse)
                .toList();

        int activeCnt = 0, expiringCnt = 0, expiredCnt = 0, visitedCnt = 0;
        for (FilingResponse r : allRows) {
            switch (r.effectiveStatus()) {
                case "ACTIVE" -> activeCnt++;
                case "EXPIRING_SOON" -> { activeCnt++; expiringCnt++; }
                case "EXPIRED" -> expiredCnt++;
                case "VISITED" -> visitedCnt++;
                default -> {}
            }
        }

        List<FilingResponse> filtered = filingMapper.listAll(actor.tenantId(), kw)
                .stream()
                .map(this::toResponse)
                .filter(r -> projectId == null || projectId.equals(r.projectId()))
                .filter(r -> {
                    if ("ALL".equals(st)) return true;
                    if ("ACTIVE".equals(st)) return "ACTIVE".equals(r.effectiveStatus()) || "EXPIRING_SOON".equals(r.effectiveStatus());
                    return st.equals(r.effectiveStatus());
                })
                .toList();

        int safeSize = Math.min(100, Math.max(1, size));
        int safePage = Math.max(1, page);
        int from = Math.min(filtered.size(), (safePage - 1) * safeSize);
        int to = Math.min(filtered.size(), from + safeSize);

        return new FilingLedgerPagedResponse(
                allRows.size(), activeCnt, expiringCnt, expiredCnt, visitedCnt,
                filtered.size(), safePage, safeSize, filtered.subList(from, to)
        );
    }

    @Transactional
    public FilingResponse createFiling(Long opportunityId, FilingCreateRequest req) {
        AuthPrincipal actor = requireActor();
        Map<String, Object> opp = filingMapper.findOpportunityFilingMeta(actor.tenantId(), opportunityId);
        if (opp == null) {
            throw new BizException("OPPORTUNITY_NOT_FOUND", "客户购房机会不存在");
        }
        Map<String, Object> proj = filingMapper.findProjectFilingMeta(actor.tenantId(), req.projectId());
        if (proj == null) {
            throw new BizException("PROJECT_NOT_FOUND", "所选在售项目不存在");
        }
        Map<String, Object> user = filingMapper.findUserBasic(actor.tenantId(), actor.userId());

        String projectName = str(proj.get("projectName"));
        String contactName = str(proj.get("filingContactName"));
        String contactPhone = str(proj.get("filingContactPhone"));
        String customerName = str(opp.get("customerName"));
        String customerPhone = str(opp.get("customerPhoneMasked"));
        String advisorName = user != null && !str(user.get("displayName")).isBlank()
                ? str(user.get("displayName"))
                : str(opp.get("ownerUserName"));
        String advisorPhone = user != null ? str(user.get("phone")) : "";

        int days = req.protectionDays() != null && req.protectionDays() >= 1 && req.protectionDays() <= 90
                ? req.protectionDays()
                : 15;
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime expectedVisit = req.expectedVisitAt() != null ? req.expectedVisitAt() : now.plusHours(4);
        LocalDateTime expiresAt = now.plusDays(days);
        String remark = req.remark() != null ? req.remark().trim() : "";

        String verifyCode = "BB" + (System.currentTimeMillis() % 1000000L);

        filingMapper.insertFiling(
                actor.tenantId(), opportunityId, req.projectId(), projectName,
                contactName, contactPhone,
                customerName, customerPhone,
                actor.userId(), advisorName, advisorPhone,
                expectedVisit, days, expiresAt,
                verifyCode, remark, actor.userId()
        );
        Long id = filingMapper.lastInsertId();
        Map<String, Object> saved = filingMapper.findById(actor.tenantId(), id);
        return toResponse(saved);
    }

    @Transactional
    public FilingResponse renewFiling(Long filingId, FilingRenewRequest req) {
        AuthPrincipal actor = requireActor();
        Map<String, Object> row = filingMapper.findById(actor.tenantId(), filingId);
        if (row == null) {
            throw new BizException("FILING_NOT_FOUND", "报备记录不存在");
        }
        int days = req != null && req.protectionDays() != null && req.protectionDays() >= 1 && req.protectionDays() <= 90
                ? req.protectionDays()
                : Math.max(1, asInt(row.get("protectionDays"), 15));
        LocalDateTime expiresAt = LocalDateTime.now().plusDays(days);
        LocalDateTime expectedVisit = asDateTime(row.get("expectedVisitAt"));
        String filingText = buildFilingText(
                str(row.get("projectName")),
                str(row.get("customerName")),
                str(row.get("customerPhoneMasked")),
                expectedVisit,
                str(row.get("advisorName")),
                str(row.get("advisorPhone")),
                str(row.get("filingContactName")),
                str(row.get("filingContactPhone")),
                days,
                expiresAt,
                str(row.get("remark"))
        );
        filingMapper.renewFiling(actor.tenantId(), filingId, days, expiresAt, filingText);
        return toResponse(filingMapper.findById(actor.tenantId(), filingId));
    }

    @Transactional
    public FilingResponse markVisited(Long filingId) {
        AuthPrincipal actor = requireActor();
        Map<String, Object> row = filingMapper.findById(actor.tenantId(), filingId);
        if (row == null) {
            throw new BizException("FILING_NOT_FOUND", "报备记录不存在");
        }
        filingMapper.markVisited(actor.tenantId(), filingId);
        return toResponse(filingMapper.findById(actor.tenantId(), filingId));
    }

    private String buildFilingText(
            String projectName,
            String customerName,
            String customerPhone,
            LocalDateTime expectedVisit,
            String advisorName,
            String advisorPhone,
            String contactName,
            String contactPhone,
            int days,
            LocalDateTime expiresAt,
            String remark) {
        StringBuilder sb = new StringBuilder();
        sb.append("【新房报备】").append(projectName).append("\n");
        sb.append("客户称呼：").append(customerName.isBlank() ? "意向客户" : customerName).append("\n");
        sb.append("客户电话：").append(customerPhone.isBlank() ? "到访现场补录" : customerPhone).append("\n");
        if (expectedVisit != null) {
            sb.append("预计到访：").append(DT_FMT.format(expectedVisit)).append("\n");
        }
        sb.append("渠道顾问：").append(advisorName.isBlank() ? "-" : advisorName);
        if (!advisorPhone.isBlank()) {
            sb.append("（").append(advisorPhone).append("）");
        }
        sb.append("\n");
        if (!contactName.isBlank() || !contactPhone.isBlank()) {
            sb.append("报备对接：").append(contactName.isBlank() ? "-" : contactName);
            if (!contactPhone.isBlank()) {
                sb.append("（").append(contactPhone).append("）");
            }
            sb.append("\n");
        }
        sb.append("保护周期：").append(days).append("天（至 ").append(DATE_FMT.format(expiresAt)).append("）");
        if (!remark.isBlank()) {
            sb.append("\n备注说明：").append(remark);
        }
        return sb.toString();
    }

    private FilingResponse toResponse(Map<String, Object> r) {
        String rawStatus = str(r.get("filingStatus")).toUpperCase();
        LocalDateTime expires = asDateTime(r.get("expiresAt"));
        LocalDateTime expectedVisit = asDateTime(r.get("expectedVisitAt"));
        LocalDateTime now = LocalDateTime.now();
        long remainingHours = expires != null ? Duration.between(now, expires).toHours() : 0L;

        String effectiveStatus;
        String statusLabel;
        String countdownText;

        if ("VISITED".equals(rawStatus)) {
            effectiveStatus = "VISITED";
            statusLabel = "已到访确客";
            countdownText = "已完成到访确客";
        } else if (expires == null || !expires.isAfter(now)) {
            effectiveStatus = "EXPIRED";
            statusLabel = "已过期";
            countdownText = "保护期已过，请续报备";
            remainingHours = 0L;
        } else if (expectedVisit != null && expectedVisit.plusHours(24).isBefore(now)) {
            effectiveStatus = "EXPIRING_SOON";
            statusLabel = "已超预计到访";
            long remDays = Math.max(1, (remainingHours + 23) / 24);
            countdownText = "预计到访已超期 · 保护余 " + remDays + " 天";
        } else if (remainingHours <= 48) {
            effectiveStatus = "EXPIRING_SOON";
            statusLabel = "即将到期";
            countdownText = "仅剩 " + Math.max(1, remainingHours) + " 小时";
        } else {
            effectiveStatus = "ACTIVE";
            statusLabel = "保护中";
            long remDays = (remainingHours + 23) / 24;
            countdownText = "剩余 " + remDays + " 天";
        }

        String computedFilingText = buildFilingText(
                str(r.get("projectName")),
                str(r.get("customerName")),
                str(r.get("customerPhoneMasked")),
                asDateTime(r.get("expectedVisitAt")),
                str(r.get("advisorName")),
                str(r.get("advisorPhone")),
                str(r.get("filingContactName")),
                str(r.get("filingContactPhone")),
                asInt(r.get("protectionDays"), 15),
                expires != null ? expires : now.plusDays(15),
                str(r.get("remark"))
        );

        return new FilingResponse(
                asLong(r.get("id")),
                asLong(r.get("opportunityId")),
                asLong(r.get("projectId")),
                str(r.get("projectName")),
                str(r.get("filingContactName")),
                str(r.get("filingContactPhone")),
                str(r.get("customerName")),
                str(r.get("customerPhoneMasked")),
                asLong(r.get("advisorUserId")),
                str(r.get("advisorName")),
                str(r.get("advisorPhone")),
                formatDt(asDateTime(r.get("expectedVisitAt"))),
                asInt(r.get("protectionDays"), 15),
                formatDt(expires),
                effectiveStatus,
                statusLabel,
                remainingHours,
                countdownText,
                computedFilingText,
                str(r.get("remark")),
                formatDt(asDateTime(r.get("createdAt")))
        );
    }

    private AuthPrincipal requireActor() {
        AuthPrincipal a = AuthContext.get();
        if (a == null || a.tenantId() == null || a.userId() == null) {
            throw new BizException("UNAUTHORIZED", "请先登录");
        }
        return a;
    }

    private String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private Long asLong(Object o) {
        if (o == null) return 0L;
        if (o instanceof Number n) return n.longValue();
        try { return Long.parseLong(String.valueOf(o)); } catch (Exception e) { return 0L; }
    }

    private int asInt(Object o, int fallback) {
        if (o == null) return fallback;
        if (o instanceof Number n) return n.intValue();
        try { return Integer.parseInt(String.valueOf(o)); } catch (Exception e) { return fallback; }
    }

    private LocalDateTime asDateTime(Object o) {
        if (o == null) return null;
        if (o instanceof LocalDateTime ldt) return ldt;
        if (o instanceof Timestamp ts) return ts.toLocalDateTime();
        try { return LocalDateTime.parse(String.valueOf(o).replace(" ", "T")); } catch (Exception e) { return null; }
    }

    private String formatDt(LocalDateTime ldt) {
        return ldt == null ? "" : DT_FMT.format(ldt);
    }
}
