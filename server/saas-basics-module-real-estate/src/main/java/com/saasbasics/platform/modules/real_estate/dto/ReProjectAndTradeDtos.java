package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * C01–C08 在售项目、3D 绑定、销控、报备锁房、认筹开盘与成交单 DTO。
 */
public final class ReProjectAndTradeDtos {

    private ReProjectAndTradeDtos() {
    }

    public record ProjectContactItem(
            String role,
            String name,
            String phone,
            boolean internalOnly
    ) {
    }

    public record FaqWhitelistItem(
            String topic,
            String question,
            String standardAnswer,
            String riskCategory,
            String approvedBy,
            String validUntil
    ) {
    }

    public record BuildingProfile(
            @NotBlank @jakarta.validation.constraints.Size(max = 64) String code,
            String phase, String useType, String status, String permit,
            @jakarta.validation.constraints.Min(1) @jakarta.validation.constraints.Max(200) Integer floors,
            @jakarta.validation.constraints.Min(0) @jakarta.validation.constraints.Max(30) Integer undergroundFloors,
            @jakarta.validation.constraints.Min(1) @jakarta.validation.constraints.Max(100) Integer unitCount,
            @jakarta.validation.constraints.Min(0) @jakarta.validation.constraints.Max(90) Integer elevators,
            @jakarta.validation.constraints.Min(1) @jakarta.validation.constraints.Max(200) Integer homesPerFloor,
            @DecimalMin("0.1") @jakarta.validation.constraints.DecimalMax("30") BigDecimal floorHeight,
            String structure, LocalDate deliveryDate, String notes
    ) {}

    public record ProjectDossier(
            @jakarta.validation.constraints.Size(max = 100) Map<String, String> facts,
            @jakarta.validation.constraints.Size(max = 500) List<@NotNull @jakarta.validation.Valid BuildingProfile> buildings
    ) {}

    public record ModelNode(
            @NotBlank @jakarta.validation.constraints.Size(max = 64) String key,
            @jakarta.validation.constraints.Size(max = 64) String buildingCode,
            double x, double z, double width, double depth, double angle,
            @jakarta.validation.constraints.Min(1) @jakarta.validation.constraints.Max(200) Integer floors,
            boolean verified
    ) {}

    public record SandtableSave(@NotNull Long assetId,
            @NotNull @jakarta.validation.constraints.Size(max = 500) List<@NotNull @jakarta.validation.Valid ModelNode> nodes) {}
    public record SandtableView(Long assetId, int width, int height, List<ModelNode> nodes) {}

    public record ProjectRegistration(boolean createOnly, Integer expectedVersion,
            @jakarta.validation.Valid ProjectDossier dossier, @jakarta.validation.Valid SandtableSave model,
            @jakarta.validation.constraints.Size(max = 500) List<@NotNull @jakarta.validation.Valid UnitUpsertItem> openingUnits) {}

    public record ProjectCreateRequest(
            @NotBlank String projectCode,
            @NotBlank String projectName,
            String registeredName,
            @NotBlank String city,
            String district,
            String address,
            String salesOfficeAddress,
            BigDecimal longitude,
            BigDecimal latitude,
            String coordSystem,
            String panoramaUrl,
            String businessHours,
            String developerName,
            String agencyName,
            String propertyCompany,
            String saleMode,
            String saleStatus,
            Integer inventoryFreshnessHours,
            String receivingLegalEntity,
            List<ProjectContactItem> contacts,
            List<FaqWhitelistItem> faqWhitelist,
            @jakarta.validation.Valid ProjectRegistration registration,
            String filingContactName,
            String filingContactPhone
    ) {
        public ProjectCreateRequest(
            @NotBlank String projectCode,
            @NotBlank String projectName,
            String registeredName,
            @NotBlank String city,
            String district,
            String address,
            String salesOfficeAddress,
            BigDecimal longitude,
            BigDecimal latitude,
            String coordSystem,
            String panoramaUrl,
            String businessHours,
            String developerName,
            String agencyName,
            String propertyCompany,
            String saleMode,
            String saleStatus,
            Integer inventoryFreshnessHours,
            String receivingLegalEntity,
            List<ProjectContactItem> contacts,
            List<FaqWhitelistItem> faqWhitelist
        ) {
            this(projectCode, projectName, registeredName, city, district, address, salesOfficeAddress, longitude, latitude,
                    coordSystem, panoramaUrl, businessHours, developerName, agencyName, propertyCompany, saleMode, saleStatus,
                    inventoryFreshnessHours, receivingLegalEntity, contacts, faqWhitelist, null, null, null);
        }

        public ProjectCreateRequest(
            @NotBlank String projectCode,
            @NotBlank String projectName,
            String registeredName,
            @NotBlank String city,
            String district,
            String address,
            String salesOfficeAddress,
            BigDecimal longitude,
            BigDecimal latitude,
            String coordSystem,
            String panoramaUrl,
            String businessHours,
            String developerName,
            String agencyName,
            String propertyCompany,
            String saleMode,
            String saleStatus,
            Integer inventoryFreshnessHours,
            String receivingLegalEntity,
            List<ProjectContactItem> contacts,
            List<FaqWhitelistItem> faqWhitelist,
            @jakarta.validation.Valid ProjectRegistration registration
        ) {
            this(projectCode, projectName, registeredName, city, district, address, salesOfficeAddress, longitude, latitude,
                    coordSystem, panoramaUrl, businessHours, developerName, agencyName, propertyCompany, saleMode, saleStatus,
                    inventoryFreshnessHours, receivingLegalEntity, contacts, faqWhitelist, registration, null, null);
        }
    }

    public record ProjectInfoLayerRequest(
            @NotBlank String scopeLevel,
            String scopeRefCode,
            @NotBlank String infoCategory,
            String deliveryStatus,
            LocalDate expectedDeliveryDate,
            LocalDate contractDeliveryDate,
            LocalDate actualDeliveryDate,
            String decorationType,
            String decorationChecklistJson,
            String landUsage,
            String rightNature,
            LocalDate termStartDate,
            LocalDate termEndDate,
            String certNo,
            String verifyStatus,
            String sourceRef
    ) {
    }

    public record ProjectInfoLayerResponse(
            Long id,
            Long projectId,
            String scopeLevel,
            String scopeRefCode,
            String infoCategory,
            String deliveryStatus,
            LocalDate expectedDeliveryDate,
            LocalDate contractDeliveryDate,
            LocalDate actualDeliveryDate,
            String decorationType,
            String decorationChecklistJson,
            String landUsage,
            String rightNature,
            LocalDate termStartDate,
            LocalDate termEndDate,
            String certNo,
            String verifyStatus,
            String sourceRef
    ) {
    }

    public record ProjectEffectiveInfoResponse(
            Long projectId,
            String buildingCode,
            String unitLabel,
            ProjectInfoLayerResponse delivery,
            ProjectInfoLayerResponse decoration,
            ProjectInfoLayerResponse propertyRight
    ) {
    }

    public record ModelBindingRequest(
            @NotBlank String assetVersion,
            String modelUrl,
            @NotBlank String buildingCode,
            @NotBlank String nodeId,
            String verifyStatus,
            Boolean published,
            String precisionNote
    ) {
    }

    public record ModelBindingResponse(
            Long id,
            Long projectId,
            String assetVersion,
            String modelUrl,
            String buildingCode,
            String nodeId,
            String verifyStatus,
            boolean published,
            String precisionNote
    ) {
    }

    public record InventorySummary(Long projectId, int totalUnits, int availableUnits, BigDecimal minPrice, BigDecimal maxPrice,
                                   long roomVersions, int projectVersion) {}

    public record InventoryContext(Integer freshnessHours, LocalDateTime observedAt) {}

    public record InventoryBuilding(String buildingCode, int totalUnits, int availableUnits) {}

    public record InventoryRoom(
            long id, String phaseCode, String buildingCode, String unitNo, Integer floorNo, String roomNo,
            String unitLabel, String productType, String layoutText, String orientation,
            BigDecimal areaSqm, String areaBasis, String currency, BigDecimal unitPrice, BigDecimal totalPrice,
            String unitStatus, String availability, LocalDateTime lastVerifiedAt, String batchCode) {}

    public record InventoryPage(
            long projectId, int totalUnits, int availableUnits, Integer inventoryFreshnessHours,
            List<InventoryBuilding> buildings, List<InventoryRoom> items, boolean hasMore, Long nextBeforeId) {}

    public record ProjectResponse(
            Long id,
            String projectCode,
            String projectName,
            String registeredName,
            String city,
            String district,
            String address,
            String salesOfficeAddress,
            BigDecimal longitude,
            BigDecimal latitude,
            String coordSystem,
            String panoramaUrl,
            String businessHours,
            String developerName,
            String agencyName,
            String filingContactName,
            String filingContactPhone,
            String propertyCompany,
            String saleMode,
            String saleStatus,
            Integer inventoryFreshnessHours,
            LocalDateTime lastInventoryVerifiedAt,
            boolean inventoryStale,
            String receivingLegalEntity,
            List<ProjectContactItem> contacts,
            List<FaqWhitelistItem> faqWhitelist,
            List<ModelBindingResponse> modelBindings,
            Integer version, ProjectDossier dossier, SandtableView sandtable, InventorySummary inventory
    ) {
    }

    public record UnitMeasurements(@DecimalMin("0.0") BigDecimal interiorArea, @DecimalMin("0.0") BigDecimal sharedArea,
            @DecimalMin("0.1") BigDecimal clearHeight, @jakarta.validation.constraints.Size(max=100) String registryNo,
            @jakarta.validation.constraints.Size(max=256) String titleRestriction) {}

    public record UnitUpsertItem(
            String phaseCode,
            @NotBlank @jakarta.validation.constraints.Size(max = 64) String buildingCode,
            @jakarta.validation.constraints.Size(max = 32) String unitNo,
            Integer floorNo,
            @NotBlank @jakarta.validation.constraints.Size(max = 32) String roomNo,
            String unitLabel,
            String productType,
            String layoutText,
            String orientation,
            BigDecimal areaSqm,
            String areaBasis,
            String currency,
            BigDecimal unitPrice,
            @NotNull @DecimalMin("0.01") BigDecimal totalPrice,
            BigDecimal filedPrice,
            BigDecimal maxDiscountPct,
            String batchCode,
            String unitStatus,
            String sourceType, @jakarta.validation.Valid UnitMeasurements measurements
    ) {
        public UnitUpsertItem(
            String phaseCode,
            @NotBlank String buildingCode,
            String unitNo,
            Integer floorNo,
            @NotBlank String roomNo,
            String unitLabel,
            String productType,
            String layoutText,
            String orientation,
            BigDecimal areaSqm,
            String areaBasis,
            String currency,
            BigDecimal unitPrice,
            @NotNull @DecimalMin("0.01") BigDecimal totalPrice,
            BigDecimal filedPrice,
            BigDecimal maxDiscountPct,
            String batchCode,
            String unitStatus,
            String sourceType
        ) {
            this(phaseCode, buildingCode, unitNo, floorNo, roomNo, unitLabel, productType, layoutText, orientation,
                    areaSqm, areaBasis, currency, unitPrice, totalPrice, filedPrice, maxDiscountPct, batchCode, unitStatus, sourceType, null);
        }
    }

    public record UnitBatchUpsertRequest(
            boolean previewOnly,
            List<UnitUpsertItem> units
    ) {
    }

    public record UnitStatusChangeRequest(
            @NotBlank String targetStatus,
            String reason
    ) {
    }

    public record ConflictResolution(@NotNull Integer expectedVersion,@NotBlank String verifiedStatus,
                                     @NotBlank @jakarta.validation.constraints.Size(max=200) String evidence) {}
    public record ExternalConflictSyncRequest(
            @NotBlank String externalStatus,
            String conflictNote
    ) {
    }

    public record UnitResponse(
            Long id,
            Long projectId,
            String phaseCode,
            String buildingCode,
            String unitNo,
            Integer floorNo,
            String roomNo,
            String unitLabel,
            String productType,
            String layoutText,
            String orientation,
            BigDecimal areaSqm,
            String areaBasis,
            String currency,
            BigDecimal unitPrice,
            BigDecimal totalPrice,
            BigDecimal filedPrice,
            BigDecimal maxDiscountPct,
            Integer priceVersion,
            String batchCode,
            String unitStatus,
            boolean externalConflictFlag,
            String conflictNote,
            String sourceType,
            LocalDateTime lastVerifiedAt,
            Integer version, UnitMeasurements measurements
    ) {
    }

    public record UnitBatchPreviewResponse(
            boolean previewOnly,
            int insertCount,
            int updateCount,
            List<UnitResponse> units
    ) {
    }

    public record FilingSubmitRequest(
            @NotNull Long opportunityId,
            @NotNull Long projectId,
            @NotBlank String maskedMobile,
            @NotNull LocalDateTime expectedVisitAt,
            String protectionRuleTemplate
    ) {
    }

    public record FilingVerifyRequest(
            String verificationCode,
            boolean nonPhoneArrival,
            String evidenceRef,
            boolean customerAlreadyInProtection
    ) {
    }

    public record FilingAdjudicateRequest(
            @NotBlank String filingStatus,
            @NotBlank String adjudicationBasis
    ) {
    }

    public record FilingResponse(
            Long id,
            Long opportunityId,
            Long projectId,
            Long submitterUserId,
            String maskedMobile,
            LocalDateTime expectedVisitAt,
            String verificationCode,
            String protectionRuleTemplate,
            LocalDateTime protectUntil,
            String filingStatus,
            String evidenceRef,
            String adjudicationBasis,
            Long adjudicatedBy, Integer protectionDays, Long appliedPolicyId
    ) {
    }

    public record UnitHoldRequest(
            @NotNull Long unitId,
            @NotNull Long opportunityId,
            Long quoteVersionId,
            LocalDateTime requestedUntil
    ) {
    }

    public record UnitHoldConfirmRequest(
            boolean approved,
            LocalDateTime confirmedUntil,
            String confirmEvidence
    ) {
    }

    public record UnitHoldResponse(
            Long id,
            Long unitId,
            Long projectId,
            Long opportunityId,
            Long quoteVersionId,
            Long applicantUserId,
            String requestMode,
            String requestStatus,
            LocalDateTime requestedUntil,
            LocalDateTime confirmedUntil,
            String confirmEvidence,
            Long confirmedBy,
            Integer inventoryVersionAtReq
    ) {
    }

    public record LotteryChipCreateRequest(
            @NotNull Long projectId,
            @NotBlank String batchCode,
            @NotNull Long opportunityId,
            @NotBlank String chipNo,
            String intentLayout,
            BigDecimal earnestAmount
    ) {
    }

    public record LotterySelectUnitRequest(
            @NotNull Long unitId
    ) {
    }

    public record LotteryChipResponse(
            Long id,
            Long projectId,
            String batchCode,
            Long opportunityId,
            String chipNo,
            String intentLayout,
            BigDecimal earnestAmount,
            String earnestStatus,
            Integer lotteryRank,
            String lotterySnapshotHash,
            String selectionStatus,
            Long selectedUnitId,
            LocalDateTime callExpiresAt
    ) {
    }

    public record QuoteCreateRequest(
            @NotNull Long opportunityId,
            @NotNull Long unitId,
            @NotNull @DecimalMin("0") BigDecimal discountAmount,
            String benefitsJson,
            BigDecimal storeSubsidyCost,
            String costBearer,
            LocalDateTime validUntil
    ) {
    }

    public record QuoteResponse(
            Long id,
            Long opportunityId,
            Long projectId,
            Long unitId,
            String currency,
            BigDecimal listTotalPrice,
            BigDecimal discountAmount,
            BigDecimal payableTotalPrice,
            String benefitsJson,
            BigDecimal storeSubsidyCost,
            String costBearer,
            String approvalStatus,
            String workflowInstanceId,
            LocalDateTime validUntil,
            Integer priceVersionAtQuote, String productType, String unitLabel, Boolean subscribable
    ) {
    }

    public record OrderSubscribeRequest(
            @NotNull Long opportunityId,
            @NotNull Long unitId,
            @NotNull Long quoteId,
            @NotBlank String paymentMethod,
            @NotBlank String buyerInfoJson,
            String complianceMaterialsJson,
            List<String> missingMaterials,
            LocalDate signDeadline,
            Map<String, Object> customFields
    ) {
    }

    public record SaleBundleRequest(@NotBlank @jakarta.validation.constraints.Size(max=80) String requestKey,
                                    @NotNull @jakarta.validation.Valid OrderSubscribeRequest main,
                                    @NotNull @jakarta.validation.Valid OrderSubscribeRequest parking) {}
    public record SaleBundleResponse(Long id,Long mainOrderId,Long parkingOrderId,Long mainQuoteId,Long parkingQuoteId) {}

    public record OrderSwapRequest(
            @NotNull Long targetUnitId,
            Long targetQuoteId
    ) {
    }

    public record OrderSwapDecisionRequest(
            boolean approved,
            String reason
    ) {
    }

    public record OrderModifyRequest(
            String buyerInfoJson,
            String paymentMethod,
            BigDecimal downPaymentRatio,
            String complianceMaterialsJson,
            List<String> missingMaterials,
            @jakarta.validation.constraints.Size(max=300) String reason,
            @jakarta.validation.constraints.Size(max=200) String signedAgreement,
            Long replacementQuoteId
    ) {
        public OrderModifyRequest(String buyerInfoJson,String paymentMethod,BigDecimal ratio) {
            this(buyerInfoJson,paymentMethod,ratio,null,null,null,null,null);
        }
    }

    public record AmendmentDecision(boolean approved,@NotBlank @jakarta.validation.constraints.Size(max=300) String evidence) {}
    public record AmendmentDetails(Long id,Long requestedBy,String reason,String proposalJson,String status,int orderVersion) {}

    public record OrderBreachRequest(
            @NotBlank String action,
            @jakarta.validation.constraints.Size(max=300) String reason,
            LocalDate newDeadline,String signedAgreement
    ) {
        public OrderBreachRequest(String action,String reason){this(action,reason,null,null);}
    }

    public record OrderMortgageRequest(
            @NotBlank String mortgageStage,
            String note
    ) {
    }

    public record PaymentScheduleResponse(
            Long id,
            Long orderId,
            Long projectId,
            Integer phaseNo,
            String phaseKind,
            BigDecimal dueAmount,
            BigDecimal paidAmount,
            BigDecimal externalReportedAmount,
            String currency,
            LocalDate dueDate,
            String status
    ) {
    }

    public record OrderResponse(
            Long id,
            String orderNo,
            Long opportunityId,
            Long projectId,
            Long unitId,
            Long quoteId,
            Long ownerUserId,
            String saleMode,
            String receivingLegalEntity,
            String buyerInfoJson,
            String complianceMaterialsJson,
            String complianceMissingJson,
            String paymentMethod,
            BigDecimal agreedTotalPrice,
            String currency,
            String orderStatus,
            LocalDate signDeadline,
            String mortgageStage,
            Long swapTargetUnitId,
            Long swapTargetHoldId,
            Long crmContractId,
            LocalDateTime subscribedAt,
            LocalDateTime signedAt,
            String customFieldsJson,
            Long pendingAmendmentId,
            List<PaymentScheduleResponse> paymentSchedules, String unitLabel
    ) {
    }

    public record AiMatchUnitRequest(
            @NotNull Long opportunityId,
            Long projectId,
            BigDecimal maxBudget,
            String productType,
            String layoutKeyword,
            Integer limit,
            BigDecimal minArea,
            BigDecimal maxArea,
            String orientation,
            String floorBand
    ) {
        public AiMatchUnitRequest(Long opportunityId, Long projectId, BigDecimal maxBudget,
                                  String productType, String layoutKeyword, Integer limit) {
            this(opportunityId, projectId, maxBudget, productType, layoutKeyword, limit, null, null, null, null);
        }
    }

    public record MatchRejectionRequest(
            @NotNull Long unitId,
            @NotBlank String reasonCode,
            String reasonNote
    ) {
    }

    public record MatchRejectionResponse(
            Long id,
            Long opportunityId,
            Long unitId,
            String unitLabel,
            String projectName,
            String reasonCode,
            String reasonNote,
            LocalDateTime createdAt
    ) {
    }

    public record AiMatchedUnitItem(
            UnitResponse unit,
            String projectName,
            String matchReason,
            List<String> tradeOffs,
            List<String> adverseFactorNotes
    ) {
    }

    public record AiMatchUnitResponse(
            Long opportunityId,
            String summary,
            String disclaimer,
            List<AiMatchedUnitItem> candidates
    ) {
    }
}
