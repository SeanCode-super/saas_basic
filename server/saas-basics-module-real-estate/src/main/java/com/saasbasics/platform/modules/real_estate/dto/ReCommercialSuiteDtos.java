package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public class ReCommercialSuiteDtos {

    // ==================== 1. 在售项目户型图库 ====================

    public record LinkedUnitBrief(
            Long unitId,
            String buildingCode,
            String unitLabel,
            Integer floorNo,
            BigDecimal areaSqm,
            BigDecimal totalPrice,
            String unitStatus
    ) {}

    public record FloorPlanResponse(
            Long id,
            Long projectId,
            String projectName,
            String layoutCode,
            String layoutName,
            String roomStructure,
            Integer bedrooms,
            BigDecimal areaSqm,
            String orientation,
            BigDecimal efficiencyRate,
            Integer balconyCount,
            BigDecimal priceMin,
            BigDecimal priceMax,
            List<String> highlights,
            String imageUrl,
            String aiPitchScript,
            boolean isMainLayout,
            int sortOrder,
            int totalUnitCount,
            int availableUnitCount,
            List<LinkedUnitBrief> availableUnits
    ) {}

    public record FloorPlanSaveRequest(
            @NotBlank String layoutCode,
            @NotBlank String layoutName,
            @NotBlank String roomStructure,
            Integer bedrooms,
            BigDecimal areaSqm,
            String orientation,
            BigDecimal efficiencyRate,
            Integer balconyCount,
            BigDecimal priceMin,
            BigDecimal priceMax,
            List<String> highlights,
            String imageUrl,
            String aiPitchScript,
            Boolean isMainLayout,
            Integer sortOrder
    ) {}

    public record FloorPlanAiParseResponse(
            String layoutCode,
            String layoutName,
            String roomStructure,
            Integer bedrooms,
            BigDecimal areaSqm,
            String orientation,
            BigDecimal efficiencyRate,
            Integer balconyCount,
            List<String> highlights,
            String aiPitchScript,
            String modelUsed
    ) {}

    // ==================== 2. 客户访客雷达 ====================

    public record ShareRadarPingRequest(
            String phoneLast4,
            String eventType,
            Long unitId,
            String unitLabel,
            String floorPlanName,
            Integer staySeconds,
            String detailText
    ) {}

    public record ShareRadarItemResponse(
            Long id,
            String shareToken,
            Long opportunityId,
            String opportunityTitle,
            Long advisorUserId,
            String visitorLabel,
            String eventType,
            Long unitId,
            String unitLabel,
            String floorPlanName,
            int staySeconds,
            String detailText,
            LocalDateTime createdAt
    ) {}

    // ==================== 3. 批量客户导入 & 离职一键交接 ====================

    public record OpportunityBatchImportRow(
            String customerSalutation,
            String mobile,
            String title,
            BigDecimal budgetMin,
            BigDecimal budgetMax,
            String originChannel,
            String purpose,
            String notes,
            Boolean toPool
    ) {}

    public record OpportunityBatchImportRequest(
            @NotNull List<OpportunityBatchImportRow> rows,
            Boolean skipDuplicate,
            Boolean defaultToPool
    ) {}

    public record OpportunityBatchImportRowResult(
            int rowIndex,
            String customerSalutation,
            String status,
            Long opportunityId,
            String opportunityCode,
            String message
    ) {}

    public record OpportunityBatchImportResponse(
            int totalRows,
            int importedCount,
            int skippedCount,
            int failedCount,
            List<OpportunityBatchImportRowResult> results
    ) {}

    public record BatchHandoverRequest(
            @NotNull Long fromUserId,
            @NotNull Long toUserId,
            List<Long> opportunityIds,
            @NotBlank String reason
    ) {}

    public record HandoverLogResponse(
            Long id,
            Long fromUserId,
            String fromUserName,
            Long toUserId,
            String toUserName,
            Long operatorUserId,
            String reason,
            int opportunityCount,
            int planCount,
            int visitCount,
            LocalDateTime createdAt
    ) {}

    // ==================== 4. 外部管道与企微/钉钉机器人 ====================

    public record IntegrationChannelResponse(
            Long id,
            String channelType,
            String channelName,
            String webhookUrl,
            String webhookSecret,
            boolean enabled,
            String autoAssignMode,
            List<String> notifyEvents,
            LocalDateTime lastTriggeredAt,
            String lastStatus,
            String lastMessage
    ) {}

    public record IntegrationChannelUpdateRequest(
            String channelName,
            String webhookUrl,
            String webhookSecret,
            Boolean enabled,
            String autoAssignMode,
            List<String> notifyEvents
    ) {}

    public record IntegrationTestResult(
            boolean success,
            String channelType,
            String message,
            Long createdOpportunityId,
            String createdOpportunityCode
    ) {}

    // ==================== 5. 公开免登录户型落地页与预约留资 ====================

    public record PublicFloorPlanViewResponse(
            Long id,
            Long projectId,
            String projectName,
            String city,
            String district,
            String address,
            String layoutCode,
            String layoutName,
            String roomStructure,
            Integer bedrooms,
            BigDecimal areaSqm,
            String orientation,
            BigDecimal efficiencyRate,
            Integer balconyCount,
            BigDecimal priceMin,
            BigDecimal priceMax,
            List<String> highlights,
            String imageUrl,
            String aiPitchScript,
            int availableUnitCount,
            Long advisorUserId,
            String advisorName,
            String disclaimerText
    ) {}

    public record FloorPlanPoster(String posterToken, LocalDateTime expiresAt) {}

    public record PublicFloorPlanInquiryRequest(
            @NotBlank(message = "请填写您的称呼") String customerName,
            @NotBlank(message = "请填写您的联系电话") String mobile,
            String visitDate,
            String remark,
            Long advisorUserId, // Legacy clients may send this value. It is never used for assignment.
            String posterToken
    ) {}

    public record PublicFloorPlanInquiryResponse(
            boolean submitted,
            String message,
            String opportunityCode,
            String assignedAdvisorName
    ) {}

    public record LatestShareLinkResponse(
            String shareToken,
            LocalDateTime expiresAt
    ) {}
}
