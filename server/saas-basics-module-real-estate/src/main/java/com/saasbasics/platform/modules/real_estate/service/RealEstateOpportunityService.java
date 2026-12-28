package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.auth.CurrentDepartmentResolver;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.crm.entity.CrmBusinessEntity;
import com.saasbasics.platform.modules.crm.entity.CrmCustomerEntity;
import com.saasbasics.platform.modules.crm.mapper.CrmBusinessMapper;
import com.saasbasics.platform.modules.crm.mapper.CrmCustomerMapper;
import com.saasbasics.platform.modules.real_estate.dto.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.outbox.PlatformOutboxService;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * B01 个人、家庭、购房机会、查重合并及隐私控制核心服务。
 */
@Service
public class RealEstateOpportunityService {
    @org.springframework.beans.factory.annotation.Autowired
    @org.springframework.context.annotation.Lazy
    private RealEstateTeamProgress teamProgress;

    private static final Set<String> VALID_VISIBILITY = Set.of("PUBLIC", "SUMMARY_ONLY");
    private static final Set<String> VALID_DEDUP_CHOICES = Set.of(
            "SAME_PERSON", "SAME_FAMILY_DIFFERENT_PERSON", "SAME_FAMILY_NEW_PURCHASE", "UNRELATED"
    );

    private final ReFamilyMapper familyMapper;
    @org.springframework.beans.factory.annotation.Autowired private ReSubjectPrivacyMapper subjectPrivacy;
    private final ReFamilyMemberMapper familyMemberMapper;
    private final ReOpportunityMapper opportunityMapper;
    private final ReCandidateProjectMapper candidateProjectMapper;
    private final RePreferenceMapper preferenceMapper;
    private final ReConsentRecordMapper consentRecordMapper;
    private final ReMergeHistoryMapper mergeHistoryMapper;
    private final ReIdempotencyRecordMapper idempotencyRecordMapper;
    private final CrmCustomerMapper crmCustomerMapper;
    private final CrmBusinessMapper crmBusinessMapper;
    private final RealEstateSecurityService securityService;
    private final ObjectProvider<CurrentDepartmentResolver> departmentResolverProvider;
    private final ObjectProvider<PlatformOutboxService> outboxServiceProvider;
    private final ObjectMapper objectMapper;
    @Autowired(required = false)
    private ObjectProvider<RealEstateV13CompletionService> v13CompletionProvider;

    public RealEstateOpportunityService(
            ReFamilyMapper familyMapper,
            ReFamilyMemberMapper familyMemberMapper,
            ReOpportunityMapper opportunityMapper,
            ReCandidateProjectMapper candidateProjectMapper,
            RePreferenceMapper preferenceMapper,
            ReConsentRecordMapper consentRecordMapper,
            ReMergeHistoryMapper mergeHistoryMapper,
            ReIdempotencyRecordMapper idempotencyRecordMapper,
            CrmCustomerMapper crmCustomerMapper,
            CrmBusinessMapper crmBusinessMapper,
            RealEstateSecurityService securityService,
            ObjectProvider<CurrentDepartmentResolver> departmentResolverProvider,
            ObjectProvider<PlatformOutboxService> outboxServiceProvider,
            ObjectMapper objectMapper) {
        this.familyMapper = familyMapper;
        this.familyMemberMapper = familyMemberMapper;
        this.opportunityMapper = opportunityMapper;
        this.candidateProjectMapper = candidateProjectMapper;
        this.preferenceMapper = preferenceMapper;
        this.consentRecordMapper = consentRecordMapper;
        this.mergeHistoryMapper = mergeHistoryMapper;
        this.idempotencyRecordMapper = idempotencyRecordMapper;
        this.crmCustomerMapper = crmCustomerMapper;
        this.crmBusinessMapper = crmBusinessMapper;
        this.securityService = securityService;
        this.departmentResolverProvider = departmentResolverProvider;
        this.outboxServiceProvider = outboxServiceProvider;
        this.objectMapper = objectMapper;
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public ReOpportunityDetailResponse createOpportunity(ReOpportunityCreateRequest req, String idempotencyKey) {
        AuthPrincipal actor = requirePrincipal();
        if (teamProgress!=null) teamProgress.checkTeamAction(actor,null,false);
        Long tenantId = actor.tenantId();
        Long userId = actor.userId();

        String requestHash = hashRequest(req);
        if (idempotencyKey != null && !idempotencyKey.isBlank()) {
            ReIdempotencyRecordEntity existing = idempotencyRecordMapper.selectOne(
                    new LambdaQueryWrapper<ReIdempotencyRecordEntity>()
                            .eq(ReIdempotencyRecordEntity::getTenantId, tenantId)
                            .eq(ReIdempotencyRecordEntity::getActorUserId, userId)
                            .eq(ReIdempotencyRecordEntity::getOperation, "CREATE_OPPORTUNITY")
                            .eq(ReIdempotencyRecordEntity::getIdempotencyKey, idempotencyKey.trim())
                            .last("LIMIT 1"));
            if (existing != null) {
                if (!Objects.equals(existing.getRequestHash(), requestHash)) {
                    throw new BizException("IDEMPOTENCY_CONFLICT", "幂等键已存在但请求参数不一致");
                }
                return getOpportunityDetail(deserialize(existing.getResponseJson(), ReOpportunityDetailResponse.class).id());
            }
        }

        validateRange("预算", req.budgetMin(), req.budgetMax());
        validateRange("首付承受区间", req.downPaymentMin(), req.downPaymentMax());
        validateRange("月供承受区间", req.monthlyPayMin(), req.monthlyPayMax());

        String visibility = normalizeVisibility(req.visibilityScope());
        String title = nonBlankOr(req.title(), req.customerSalutation().trim() + "购房计划");
        String sourceType = nonBlankOr(req.sourceType(), "SELF_DEVELOPED");
        String originalSource = nonBlankOr(req.originalSource(), sourceType);
        LocalDateTime now = LocalDateTime.now();
        Long deptId = resolveCurrentDeptId(tenantId, userId);

        // 1. 关联或创建通用 CRM 客户主档（共享客户 ID）
        CrmCustomerEntity crmCustomer = resolveOrCreateCrmCustomer(req, tenantId, userId, actor.username(), deptId, originalSource, now);

        // 2. 关联或创建家庭档案
        ReFamilyEntity family = resolveOrCreateFamily(req, tenantId, userId, crmCustomer.getId(), now);

        // 4. 创建映射的 CRM 商机（一对一绑定）
        CrmBusinessEntity crmBusiness = new CrmBusinessEntity();
        crmBusiness.setTenantId(tenantId);
        crmBusiness.setBusinessCode("BIZ-RE-" + DateTimeFormatter.ofPattern("yyyyMMdd").format(now) + "-" + shortUuid());
        crmBusiness.setName(title);
        crmBusiness.setCustomerId(crmCustomer.getId());
        crmBusiness.setCustomerName(crmCustomer.getName());
        crmBusiness.setTotalPrice(req.budgetMax() != null ? req.budgetMax() : BigDecimal.ZERO);
        crmBusiness.setDealDate(req.plannedDecisionDate());
        crmBusiness.setStage("INITIAL");
        crmBusiness.setWinRate(20);
        crmBusiness.setOwnerUserId(userId);
        crmBusiness.setDeptId(deptId);
        String ownerDisplayName = (actor.nickname() != null && !actor.nickname().isBlank()) ? actor.nickname() : actor.username();
        crmBusiness.setOwnerUserName(ownerDisplayName);
        crmBusiness.setRemark("由天枢房产销售机会联动创建");
        crmBusiness.setCreatedAt(now);
        crmBusiness.setCreatedBy(userId);
        crmBusiness.setUpdatedAt(now);
        crmBusiness.setUpdatedBy(userId);
        crmBusiness.setDeleted(0);
        crmBusinessMapper.insert(crmBusiness);

        // 5. 创建房产购房机会
        ReOpportunityEntity opp = new ReOpportunityEntity();
        opp.setTenantId(tenantId);
        opp.setOpportunityCode("REOPP-" + DateTimeFormatter.ofPattern("yyyyMMdd").format(now) + "-" + shortUuid());
        opp.setTitle(title);
        opp.setCrmBusinessId(crmBusiness.getId());
        opp.setPrimaryCustomerId(crmCustomer.getId());
        opp.setFamilyId(family.getId());
        opp.setOwnerUserId(userId);
        opp.setOwnerUserName(ownerDisplayName);
        opp.setDeptId(deptId);
        opp.setSourceType(sourceType);
        opp.setOriginChannel(Set.of("SELF_DEVELOPED","COMPANY_ASSIGNED","REFERRAL").contains(sourceType) ? sourceType : null);
        opp.setOriginalSource(originalSource);
        opp.setSourceEvidenceNo(req.sourceEvidenceNo());
        opp.setVisibilityScope(visibility);
        opp.setInPool(0);
        opp.setStage("NEW");
        opp.setIntentLevel(0);
        opp.setPurpose(req.purpose());
        opp.setPaymentMethod(req.paymentMethod());
        opp.setBudgetCurrency(nonBlankOr(req.budgetCurrency(), "CNY"));
        opp.setBudgetMin(req.budgetMin());
        opp.setBudgetMax(req.budgetMax());
        opp.setDownPaymentMin(req.downPaymentMin());
        opp.setDownPaymentMax(req.downPaymentMax());
        opp.setMonthlyPayMin(req.monthlyPayMin());
        opp.setMonthlyPayMax(req.monthlyPayMax());
        opp.setPlannedMoveInDate(req.plannedMoveInDate());
        opp.setPlannedDecisionDate(req.plannedDecisionDate());
        opp.setOldHomeSaleDependent(Boolean.TRUE.equals(req.oldHomeSaleDependent()) ? 1 : 0);
        opp.setOldHomeNotes(req.oldHomeNotes());
        opp.setCompetingProjectsJson(toJson(req.competingProjects()));
        opp.setBlockersText(req.blockersText());
        opp.setNextAction(req.nextAction());
        opp.setNextActionDueAt(req.nextActionDueAt());
        opp.setCustomFieldsJson(req.customFieldsJson());
        opp.setVersion(1);
        opp.setCreatedAt(now);
        opp.setCreatedBy(userId);
        opp.setUpdatedAt(now);
        opp.setUpdatedBy(userId);
        opp.setDeleted(0);
        opportunityMapper.insert(opp);

        // 3. 插入家庭成员（含主联系人及仅称谓成员如“母亲”）
        List<ReFamilyMemberEntity> createdMembers = new ArrayList<>();
        if (req.familyMembers() == null || req.familyMembers().isEmpty()) {
            ReFamilyMemberEntity primary = buildMemberEntity(
                    tenantId, family.getId(), crmCustomer.getId(), req.customerSalutation(),
                    req.customerFullName(), List.of("CONTACT"),
                    true, true, req.customerMobile(), req.preferredChannel(), req.contactWindow(),
                    false, null, null, null, null, sourceType, userId, now);
            primary.setOpportunityId(opp.getId());
            familyMemberMapper.insert(primary);
            createdMembers.add(primary);
        } else {
            for (int i = 0; i < req.familyMembers().size(); i++) {
                ReFamilyMemberSaveRequest m = req.familyMembers().get(i);
                Long memberCustId = m.customerId() != null ? m.customerId() : (i == 0 ? crmCustomer.getId() : null);
                String memberMobile = m.mobile() != null ? m.mobile() : (i == 0 ? req.customerMobile() : null);
                ReFamilyMemberEntity member = buildMemberEntity(
                        tenantId, family.getId(), memberCustId, m.salutation(), m.fullName(),
                        m.roles() != null && !m.roles().isEmpty() ? m.roles() : List.of("RESIDENT"),
                        !Boolean.FALSE.equals(m.isResident()),
                        Boolean.TRUE.equals(m.isPrimaryContact()) || i == 0,
                        memberMobile,
                        nonBlankOr(m.preferredChannel(), req.preferredChannel()),
                        nonBlankOr(m.contactWindow(), req.contactWindow()),
                        Boolean.TRUE.equals(m.dndEnabled()),
                        m.dndChannels(), m.dndScope(), m.dndEffectiveAt(), m.dndResumeAt(),
                        nonBlankOr(m.sourceType(), sourceType), userId, now);
                member.setOpportunityId(opp.getId());
                familyMemberMapper.insert(member);
                createdMembers.add(member);
            }
        }

        // 6. 保存候选项目（一次购房机会可比选多个在售项目）
        if (req.candidateProjects() != null) {
            for (ReCandidateProjectSaveRequest cp : req.candidateProjects()) {
                ReCandidateProjectEntity entity = new ReCandidateProjectEntity();
                entity.setTenantId(tenantId);
                entity.setOpportunityId(opp.getId());
                entity.setProjectCode(cp.projectCode().trim());
                entity.setProjectName(cp.projectName().trim());
                entity.setStatus(nonBlankOr(cp.status(), "CONSIDERING"));
                entity.setNotes(cp.notes());
                entity.setCreatedAt(now);
                entity.setCreatedBy(userId);
                entity.setUpdatedAt(now);
                entity.setUpdatedBy(userId);
                entity.setDeleted(0);
                candidateProjectMapper.insert(entity);
            }
        }

        // 7. 保存成员兴趣与共同需求
        if (req.preferences() != null) {
            for (RePreferenceSaveRequest p : req.preferences()) {
                Long memberId = p.proposerMemberId();
                String proposerLabel = p.proposerLabel();
                if (memberId == null && p.proposerMemberIndex() != null
                        && p.proposerMemberIndex() >= 0 && p.proposerMemberIndex() < createdMembers.size()) {
                    ReFamilyMemberEntity linked = createdMembers.get(p.proposerMemberIndex());
                    memberId = linked.getId();
                    if (proposerLabel == null || proposerLabel.isBlank()) {
                        proposerLabel = linked.getSalutation();
                    }
                }
                RePreferenceEntity pref = new RePreferenceEntity();
                pref.setTenantId(tenantId);
                pref.setOpportunityId(opp.getId());
                pref.setProposerMemberId(memberId);
                pref.setProposerLabel(proposerLabel);
                pref.setIsJointRequirement(Boolean.TRUE.equals(p.isJointRequirement()) ? 1 : 0);
                pref.setCategory(p.category().trim());
                pref.setRequirementLevel(nonBlankOr(p.requirementLevel(), "PREFERRED"));
                pref.setSourceKind(nonBlankOr(p.sourceKind(), "DIRECT_QUOTE"));
                pref.setContent(p.content().trim());
                pref.setConfirmedJoint(Boolean.TRUE.equals(p.confirmedJoint()) ? 1 : 0);
                pref.setConflictGroupKey(p.conflictGroupKey());
                pref.setCreatedAt(now);
                pref.setCreatedBy(userId);
                pref.setUpdatedAt(now);
                pref.setUpdatedBy(userId);
                pref.setDeleted(0);
                preferenceMapper.insert(pref);
            }
        }

        // The primary contact's explicit consent never implies another family member's consent.
        for (int i = 0; i < createdMembers.size(); i++) {
            var member = createdMembers.get(i);
            String method = req.familyMembers() == null || i >= req.familyMembers().size()
                    ? null : req.familyMembers().get(i).contactConsentMethod();
            if (method == null && Integer.valueOf(1).equals(member.getIsPrimaryContact())) method=req.consentMethod();
            recordContactConsent(member,method,req.consentVersion(),userId,now);
        }

        // 9. 同事务写入 Outbox 事件
        PlatformOutboxService outbox = outboxServiceProvider != null ? outboxServiceProvider.getIfAvailable() : null;
        if (outbox != null) {
            outbox.enqueue("RE_OPPORTUNITY_CREATED", "RE_OPPORTUNITY", String.valueOf(opp.getId()),
                    tenantId, Map.of("opportunityId", opp.getId(), "opportunityCode", opp.getOpportunityCode(),
                            "crmBusinessId", crmBusiness.getId(), "ownerUserId", userId));
        }

        RealEstateV13CompletionService v13 = v13CompletionProvider != null ? v13CompletionProvider.getIfAvailable() : null;
        if (v13 != null) {
            v13.autoRecommendTop3(opp.getId(), "ON_CREATE");
        }

        ReOpportunityDetailResponse response = loadDetailResponse(opp, actor);
        if (idempotencyKey != null && !idempotencyKey.isBlank()) {
            ReIdempotencyRecordEntity rec = new ReIdempotencyRecordEntity();
            rec.setTenantId(tenantId);
            rec.setActorUserId(userId);
            rec.setOperation("CREATE_OPPORTUNITY");
            rec.setIdempotencyKey(idempotencyKey.trim());
            rec.setRequestHash(requestHash);
            rec.setResponseJson(toJson(Map.of("id",opp.getId())));
            rec.setCreatedAt(now);
            idempotencyRecordMapper.insert(rec);
        }
        return response;
    }

    public record OpportunityPagedResponse(
            List<ReOpportunitySummaryResponse> items,
            long total,
            int page,
            int size,
            long allCount,
            long companyCount,
            long selfCount,
            long overdueCount
    ) {}

    public OpportunityPagedResponse listOpportunitiesPaged(
            String stage, String resourceType, String keyword, Integer page, Integer size, Long customerId) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        boolean managerView = securityService.isManagerViewer(actor);

        int safeSize = (size == null || size < 1) ? 20 : Math.min(size, 100);
        int safePage = (page == null || page < 1) ? 1 : page;
        int offset = (safePage - 1) * safeSize;

        String cleanStage = stage != null && !stage.isBlank() ? stage.trim() : null;
        String cleanRes = resourceType != null && !resourceType.isBlank() ? resourceType.trim().toUpperCase(Locale.ROOT) : "ALL";
        String cleanKeyword = keyword != null && !keyword.isBlank() ? keyword.trim() : null;
        List<String> mobileHashes = List.of();
        if (cleanKeyword != null && cleanKeyword.replaceAll("[^0-9]", "").length() >= 7) {
            mobileHashes = securityService.phoneLookupIndexes(tenantId, cleanKeyword);
        }

        long allCount = opportunityMapper.countOpportunitiesPaged(
                tenantId, actor.userId(), managerView, cleanStage, "ALL", cleanKeyword, mobileHashes, customerId);
        long companyCount = opportunityMapper.countOpportunitiesPaged(
                tenantId, actor.userId(), managerView, cleanStage, "COMPANY", cleanKeyword, mobileHashes, customerId);
        long selfCount = Math.max(0L, allCount - companyCount);
        long overdueCount = opportunityMapper.countOpportunitiesPaged(
                tenantId, actor.userId(), managerView, cleanStage, "OVERDUE", cleanKeyword, mobileHashes, customerId);

        long total = switch (cleanRes) {
            case "COMPANY" -> companyCount;
            case "SELF" -> selfCount;
            case "OVERDUE" -> overdueCount;
            default -> allCount;
        };

        List<ReOpportunityEntity> rows = opportunityMapper.searchOpportunitiesPaged(
                tenantId, actor.userId(), managerView, cleanStage, cleanRes,
                cleanKeyword, mobileHashes, offset, safeSize, customerId);

        Map<Long, ReFamilyMemberEntity> primaryByFamily = new LinkedHashMap<>();
        List<Long> familyIds = rows.stream()
                .map(ReOpportunityEntity::getFamilyId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        if (!familyIds.isEmpty()) {
            List<ReFamilyMemberEntity> members = familyMemberMapper.selectList(
                    new LambdaQueryWrapper<ReFamilyMemberEntity>()
                            .eq(ReFamilyMemberEntity::getTenantId, tenantId)
                            .in(ReFamilyMemberEntity::getFamilyId, familyIds)
                            .eq(ReFamilyMemberEntity::getDeleted, 0)
                            .orderByDesc(ReFamilyMemberEntity::getIsPrimaryContact)
                            .orderByAsc(ReFamilyMemberEntity::getId));
            for (ReFamilyMemberEntity m : members) {
                primaryByFamily.putIfAbsent(m.getFamilyId(), m);
            }
        }

        List<ReOpportunitySummaryResponse> summaries = rows.stream()
                .map(opp -> toSummaryResponse(opp, actor.userId(), primaryByFamily.get(opp.getFamilyId())))
                .toList();

        return new OpportunityPagedResponse(
                summaries, total, safePage, safeSize, allCount, companyCount, selfCount, overdueCount);
    }

    public List<ReOpportunitySummaryResponse> listOpportunities(String stage, String keyword, Integer page, Integer size) {
        return listOpportunities(stage, keyword, page, size, null);
    }

    public List<ReOpportunitySummaryResponse> listOpportunities(String stage, String keyword, Integer page, Integer size, Long customerId) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        boolean managerView = securityService.isManagerViewer(actor);

        int safeSize = (size == null || size < 1) ? 20 : Math.min(size, 100);
        int safePage = (page == null || page < 1) ? 1 : page;
        int offset = (safePage - 1) * safeSize;

        String cleanKeyword = keyword != null && !keyword.isBlank() ? keyword.trim() : null;
        List<String> mobileHashes = List.of();
        if (cleanKeyword != null && cleanKeyword.replaceAll("[^0-9]", "").length() >= 7) {
            mobileHashes = securityService.phoneLookupIndexes(tenantId, cleanKeyword);
        }

        List<ReOpportunityEntity> rows = opportunityMapper.searchOpportunitiesForViewer(
                tenantId, actor.userId(), managerView,
                stage != null && !stage.isBlank() ? stage.trim() : null,
                cleanKeyword, mobileHashes, offset, safeSize, customerId);

        Map<Long, ReFamilyMemberEntity> primaryByFamily = new LinkedHashMap<>();
        List<Long> familyIds = rows.stream()
                .map(ReOpportunityEntity::getFamilyId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        if (!familyIds.isEmpty()) {
            List<ReFamilyMemberEntity> members = familyMemberMapper.selectList(
                    new LambdaQueryWrapper<ReFamilyMemberEntity>()
                            .eq(ReFamilyMemberEntity::getTenantId, tenantId)
                            .in(ReFamilyMemberEntity::getFamilyId, familyIds)
                            .eq(ReFamilyMemberEntity::getDeleted, 0)
                            .orderByDesc(ReFamilyMemberEntity::getIsPrimaryContact)
                            .orderByAsc(ReFamilyMemberEntity::getId));
            for (ReFamilyMemberEntity m : members) {
                primaryByFamily.putIfAbsent(m.getFamilyId(), m);
            }
        }

        return rows.stream()
                .map(opp -> toSummaryResponse(opp, actor.userId(), primaryByFamily.get(opp.getFamilyId())))
                .toList();
    }

    public ReOpportunityDetailResponse getOpportunityDetail(Long opportunityId) {
        AuthPrincipal actor = requirePrincipal();
        ReOpportunityEntity opp = requireVisibleOpportunity(actor, opportunityId);
        return loadDetailResponse(opp, actor);
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public ReOpportunityDetailResponse updateOpportunity(Long opportunityId, ReOpportunityUpdateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        boolean team=teamProgress!=null && teamProgress.checkTeamAction(actor,null,false);
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = requireVisibleOpportunity(actor, opportunityId);
        if (team) securityService.requireOpportunityDetails(opp,actor);
        if (!securityService.mayViewOpportunity(opp, actor)) {
            throw new BizException("FORBIDDEN", "仅机会负责人或主管可编辑客户需求与购房档案");
        }
        if (req.expectedVersion() != null && opp.getVersion() != null && !req.expectedVersion().equals(opp.getVersion())) {
            throw new BizException("VERSION_CONFLICT", "客户档案已被更新，请刷新后重试");
        }
        if (req.title() != null && !req.title().isBlank()) {
            opp.setTitle(req.title().trim());
        }
        if (req.purpose() != null) opp.setPurpose(req.purpose().trim());
        if (req.paymentMethod() != null) opp.setPaymentMethod(req.paymentMethod().trim());
        if (req.budgetMin() != null) opp.setBudgetMin(req.budgetMin());
        if (req.budgetMax() != null) opp.setBudgetMax(req.budgetMax());
        if (req.intentLevel() != null) opp.setIntentLevel(req.intentLevel());
        if (req.stage() != null && !req.stage().isBlank()) {
            String requested=req.stage().trim().toUpperCase(Locale.ROOT);
            if (team && !requested.equals(opp.getStage()) && (!Set.of("NEW","CONTACTED","VISITING","NEGOTIATING","DEFERRED","LOST").contains(requested)
                    || Set.of("SIGNED","SUBSCRIBED","WON","DEAL").contains(opp.getStage()))) {
                throw new BizException("TRANSACTION_STAGE_PROTECTED","认购与签约须由交易单推动，渠道凭据请在经营复盘单独登记");
            }
            opp.setStage(requested);
        }
        if (req.oldHomeSaleDependent() != null) {
            opp.setOldHomeSaleDependent(Boolean.TRUE.equals(req.oldHomeSaleDependent()) ? 1 : 0);
        }
        if (req.oldHomeNotes() != null) opp.setOldHomeNotes(req.oldHomeNotes().trim());
        if (req.nextAction() != null) opp.setNextAction(req.nextAction().trim());

        opp.setVersion((opp.getVersion() == null ? 1 : opp.getVersion()) + 1);
        opp.setUpdatedAt(LocalDateTime.now());
        opp.setUpdatedBy(actor.userId());
        opportunityMapper.updateById(opp);

        securityService.recordAudit(tenantId, actor, "UPDATE_OPPORTUNITY",
                "RE_OPPORTUNITY", String.valueOf(opportunityId),
                "{\"stage\":\"" + opp.getStage() + "\",\"version\":" + opp.getVersion() + "}");

        RealEstateV13CompletionService v13 = v13CompletionProvider != null ? v13CompletionProvider.getIfAvailable() : null;
        if (v13 != null && (req.budgetMin() != null || req.budgetMax() != null)) {
            v13.autoRecommendTop3(opp.getId(), "ON_BUDGET_UPDATE");
        }
        return loadDetailResponse(opp, actor);
    }

    @Transactional
    public ReOpportunityDetailResponse updateVisibility(Long opportunityId, ReVisibilityUpdateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = requireVisibleOpportunity(actor, opportunityId);
        if (!securityService.isOwnerOrCreator(opp, actor.userId()) && !actor.isSuperAdmin()) {
            throw new BizException("FORBIDDEN", "仅机会负责人可切换客户隐私可见范围");
        }
        String targetScope = normalizeVisibility(req.visibilityScope());
        int affected = opportunityMapper.updateWithVersion(
                tenantId, opportunityId, req.expectedVersion(), targetScope, null, actor.userId());
        if (affected == 0) {
            throw new BizException("VERSION_CONFLICT", "机会版本已变化，请刷新后重试");
        }
        securityService.recordAudit(tenantId, actor, "UPDATE_OPPORTUNITY_VISIBILITY",
                "RE_OPPORTUNITY", String.valueOf(opportunityId),
                "{\"from\":\"" + opp.getVisibilityScope() + "\",\"to\":\"" + targetScope + "\"}");
        ReOpportunityEntity updated = opportunityMapper.selectById(opportunityId);
        return loadDetailResponse(updated, actor);
    }

    private List<ReOpportunityEntity> memberOpportunities(ReFamilyMemberEntity member) {
        var rows = opportunityMapper.selectList(new LambdaQueryWrapper<ReOpportunityEntity>()
                .eq(ReOpportunityEntity::getTenantId,member.getTenantId()).eq(ReOpportunityEntity::getFamilyId,member.getFamilyId())
                .eq(ReOpportunityEntity::getDeleted,0).eq(member.getOpportunityId()!=null,ReOpportunityEntity::getId,member.getOpportunityId())
                .last("LIMIT 2"));
        return rows.size()==1 ? rows : List.of();
    }

    @Transactional
    public RePlainPhoneViewResponse revealMemberPhone(Long memberId) { return revealMemberPhone(memberId,null); }

    @Transactional
    public RePlainPhoneViewResponse revealMemberPhone(Long memberId,String totpCode) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReFamilyMemberEntity member = familyMemberMapper.selectById(memberId);
        if (member == null || Integer.valueOf(1).equals(member.getDeleted()) || !tenantId.equals(member.getTenantId())) {
            throw new BizException("MEMBER_NOT_FOUND", "家庭成员记录不存在");
        }

        // 检查当前用户是否对归属机会有完整查看权
        var relatedOpps = memberOpportunities(member);
        boolean allowed = relatedOpps.stream()
                .anyMatch(o -> securityService.mayViewOpportunity(o,actor) && !securityService.isSummaryRestrictedFor(o, actor.userId()));
        if (!allowed) {
            throw new BizException("FORBIDDEN", "无权查看该私密客户的完整联系电话");
        }
        if (member.getMobileCipher() == null || member.getMobileCipher().isBlank()) {
            throw new BizException("NO_PHONE_RECORDED", "该家庭成员未登记联系电话");
        }

        String context="{\"familyId\":" + member.getFamilyId() + "}";
        long remaining = totpCode==null ? securityService.enforcePhoneRevealQuotaAndAudit(tenantId,actor,memberId,context)
                : securityService.verifyPhoneReveal(tenantId,actor,memberId,context,totpCode);
        String plain = securityService.decryptSensitive(member.getMobileCipher());
        String activeHash=securityService.hashPhoneForTenant(tenantId,plain);
        if (!Objects.equals(activeHash,member.getMobileHash()) || !member.getMobileCipher().startsWith("enc:")) {
            familyMemberMapper.update(null,new com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<ReFamilyMemberEntity>()
                    .eq(ReFamilyMemberEntity::getTenantId,tenantId).eq(ReFamilyMemberEntity::getId,memberId)
                    .eq(ReFamilyMemberEntity::getMobileCipher,member.getMobileCipher())
                    .set(ReFamilyMemberEntity::getMobileHash,activeHash).set(ReFamilyMemberEntity::getMobileCipher,securityService.encryptSensitive(plain)));
        }
        return new RePlainPhoneViewResponse(memberId, plain, remaining, false);
    }

    boolean hasPhoneForMigration(Long tenant,String mobile) {
        var hashes=securityService.phoneLookupIndexes(tenant,mobile);
        return !hashes.isEmpty() && !familyMemberMapper.findByMobileHash(tenant,hashes).isEmpty();
    }

    public List<ReDedupCandidateResponse> findDedupCandidates(String mobile) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        List<String> hashes = securityService.phoneLookupIndexes(tenantId, mobile);
        if (hashes.isEmpty()) {
            return List.of();
        }
        List<ReFamilyMemberEntity> matches = familyMemberMapper.findByMobileHash(tenantId, hashes);
        List<ReDedupCandidateResponse> result = new ArrayList<>();
        for (ReFamilyMemberEntity m : matches) {
            var opps = memberOpportunities(m);
            var visible = opps.stream().filter(o -> securityService.mayViewOpportunity(o,actor) && !securityService.isSummaryRestrictedFor(o, actor.userId())).findFirst();
            if (visible.isEmpty()) continue;
            String ownerHint = visible.get().getOwnerUserName();
            result.add(new ReDedupCandidateResponse(
                    m.getId(),
                    m.getFamilyId(),
                    m.getCustomerId(),
                    m.getSalutation(),
                    m.getMobileMasked(),
                    ownerHint,
                    true
            ));
        }
        return result;
    }

    @Transactional
    public ReMergeHistoryResponse mergeCustomers(ReMergeCustomersRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        if (!VALID_DEDUP_CHOICES.contains(req.relationChoice())) {
            throw new BizException("INVALID_DEDUP_CHOICE", "不支持的查重关系类型");
        }
        if (Objects.equals(req.sourceCustomerId(), req.targetCustomerId())) {
            throw new BizException("INVALID_MERGE", "源客户与目标客户不能相同");
        }
        CrmCustomerEntity source = crmCustomerMapper.selectById(req.sourceCustomerId());
        CrmCustomerEntity target = crmCustomerMapper.selectById(req.targetCustomerId());
        if (source == null || target == null
                || !tenantId.equals(source.getTenantId()) || !tenantId.equals(target.getTenantId())) {
            throw new BizException("CUSTOMER_NOT_FOUND", "待合并客户不存在");
        }

        List<ReOpportunityEntity> sourceOpps = opportunityMapper.selectList(new LambdaQueryWrapper<ReOpportunityEntity>()
                .eq(ReOpportunityEntity::getTenantId, tenantId)
                .eq(ReOpportunityEntity::getPrimaryCustomerId, source.getId())
                .eq(ReOpportunityEntity::getDeleted, 0));
        List<Long> movedOppIds = new ArrayList<>();
        if ("SAME_PERSON".equals(req.relationChoice())) {
            for (ReOpportunityEntity opp : sourceOpps) {
                opp.setPrimaryCustomerId(target.getId());
                opp.setUpdatedAt(LocalDateTime.now());
                opp.setUpdatedBy(actor.userId());
                opportunityMapper.updateById(opp);
                movedOppIds.add(opp.getId());
            }
        }

        ReMergeHistoryEntity history = new ReMergeHistoryEntity();
        history.setTenantId(tenantId);
        history.setSourceCustomerId(source.getId());
        history.setTargetCustomerId(target.getId());
        history.setRelationChoice(req.relationChoice());
        history.setStatus("MERGED");
        history.setSnapshotJson(toJson(Map.of(
                "movedOpportunityIds", movedOppIds,
                "sourceCustomerName", source.getName(),
                "targetCustomerName", target.getName()
        )));
        history.setOperatorUserId(actor.userId());
        history.setReason(req.reason());
        history.setCreatedAt(LocalDateTime.now());
        mergeHistoryMapper.insert(history);

        securityService.recordAudit(tenantId, actor, "MERGE_CUSTOMERS", "RE_MERGE",
                String.valueOf(history.getId()), history.getSnapshotJson());
        return toMergeResponse(history);
    }

    @Transactional
    public ReMergeHistoryResponse unmergeHistory(Long mergeId, ReUnmergeRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReMergeHistoryEntity history = mergeHistoryMapper.selectById(mergeId);
        if (history == null || !tenantId.equals(history.getTenantId())) {
            throw new BizException("MERGE_HISTORY_NOT_FOUND", "合并记录不存在");
        }
        if ("UNMERGED".equalsIgnoreCase(history.getStatus())) {
            return toMergeResponse(history);
        }

        // 保护边界：若目标客户或已迁移机会已进入认购/签约，禁止直接物理拆档
        Map<String, Object> snap = fromJsonMap(history.getSnapshotJson());
        List<Long> movedOppIds = extractLongList(snap.get("movedOpportunityIds"));
        for (Long oppId : movedOppIds) {
            ReOpportunityEntity opp = opportunityMapper.selectById(oppId);
            if (opp != null && List.of("SUBSCRIBED", "SIGNED").contains(opp.getStage())) {
                throw new BizException("UNMERGE_BLOCKED_AFTER_TRANSACTION",
                        "已产生认购或签约单据，禁止直接物理拆档，请发起跨单关联修正单");
            }
        }
        for (Long oppId : movedOppIds) {
            ReOpportunityEntity opp = opportunityMapper.selectById(oppId);
            if (opp != null && tenantId.equals(opp.getTenantId())) {
                opp.setPrimaryCustomerId(history.getSourceCustomerId());
                opp.setUpdatedAt(LocalDateTime.now());
                opp.setUpdatedBy(actor.userId());
                opportunityMapper.updateById(opp);
            }
        }

        history.setStatus("UNMERGED");
        history.setUnmergedBy(actor.userId());
        history.setUnmergedAt(LocalDateTime.now());
        history.setReason(req.reason());
        mergeHistoryMapper.updateById(history);

        securityService.recordAudit(tenantId, actor, "UNMERGE_CUSTOMERS", "RE_MERGE",
                String.valueOf(mergeId), "{\"reason\":\"" + req.reason() + "\"}");
        return toMergeResponse(history);
    }

    private ReMergeHistoryResponse toMergeResponse(ReMergeHistoryEntity history) {
        return new ReMergeHistoryResponse(
                history.getId(),
                history.getSourceCustomerId(),
                history.getTargetCustomerId(),
                history.getRelationChoice(),
                history.getStatus(),
                history.getCreatedAt(),
                history.getUnmergedAt(),
                history.getReason()
        );
    }

    public List<ReMergeHistoryResponse> listMergeHistories() {
        AuthPrincipal actor = requirePrincipal();
        return mergeHistoryMapper.selectList(new LambdaQueryWrapper<ReMergeHistoryEntity>()
                        .eq(ReMergeHistoryEntity::getTenantId, actor.tenantId())
                        .orderByDesc(ReMergeHistoryEntity::getId)
                        .last("LIMIT 100"))
                .stream().map(this::toMergeResponse).toList();
    }

    @Transactional
    public ReOpportunityDetailResponse addFamilyMember(Long opportunityId, ReFamilyMemberSaveRequest m) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = requireVisibleOpportunity(actor, opportunityId);
        securityService.requireOpportunityDetails(opp,actor);
        LocalDateTime now = LocalDateTime.now();
        ReFamilyEntity family = opp.getFamilyId() != null ? familyMapper.selectById(opp.getFamilyId()) : null;
        if (family == null) {
            family = new ReFamilyEntity();
            family.setTenantId(tenantId);
            family.setFamilyCode("FAM-" + DateTimeFormatter.ofPattern("yyyyMMdd").format(now) + "-" + shortUuid());
            family.setFamilyName(m.salutation().trim() + "家庭");
            family.setPrimaryCustomerId(opp.getPrimaryCustomerId());
            family.setVersion(1);
            family.setCreatedAt(now);
            family.setCreatedBy(actor.userId());
            family.setUpdatedAt(now);
            family.setUpdatedBy(actor.userId());
            family.setDeleted(0);
            familyMapper.insert(family);
            opp.setFamilyId(family.getId());
        }
        ReFamilyMemberEntity member = buildMemberEntity(
                tenantId, family.getId(), m.customerId(), m.salutation(), m.fullName(),
                m.roles() != null && !m.roles().isEmpty() ? m.roles() : List.of("RESIDENT"),
                !Boolean.FALSE.equals(m.isResident()), Boolean.TRUE.equals(m.isPrimaryContact()),
                m.mobile(), m.preferredChannel(), m.contactWindow(),
                Boolean.TRUE.equals(m.dndEnabled()), m.dndChannels(), m.dndScope(),
                m.dndEffectiveAt(), m.dndResumeAt(), nonBlankOr(m.sourceType(), opp.getSourceType()),
                actor.userId(), now);
        member.setOpportunityId(opp.getId());
        familyMemberMapper.insert(member);
        recordContactConsent(member,m.contactConsentMethod(),null,actor.userId(),now);
        opp.setVersion(opp.getVersion() + 1);
        opp.setUpdatedAt(now);
        opp.setUpdatedBy(actor.userId());
        opportunityMapper.updateById(opp);
        return loadDetailResponse(opp, actor);
    }

    @Transactional
    public ReOpportunityDetailResponse addPreference(Long opportunityId, RePreferenceSaveRequest p) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = requireVisibleOpportunity(actor, opportunityId);
        if (!securityService.mayViewOpportunity(opp, actor)) {
            throw new BizException("FORBIDDEN", "无权维护他人客户诉求");
        }
        LocalDateTime now = LocalDateTime.now();
        RePreferenceEntity pref = new RePreferenceEntity();
        pref.setTenantId(tenantId);
        pref.setOpportunityId(opp.getId());
        pref.setProposerMemberId(p.proposerMemberId());
        pref.setProposerLabel(p.proposerLabel());
        pref.setIsJointRequirement(Boolean.TRUE.equals(p.isJointRequirement()) ? 1 : 0);
        pref.setCategory(p.category().trim());
        pref.setRequirementLevel(nonBlankOr(p.requirementLevel(), "PREFERRED"));
        pref.setSourceKind(nonBlankOr(p.sourceKind(), "DIRECT_QUOTE"));
        pref.setContent(p.content().trim());
        pref.setConfirmedJoint(Boolean.TRUE.equals(p.confirmedJoint()) ? 1 : 0);
        pref.setConflictGroupKey(p.conflictGroupKey());
        pref.setCreatedAt(now);
        pref.setCreatedBy(actor.userId());
        pref.setUpdatedAt(now);
        pref.setUpdatedBy(actor.userId());
        pref.setDeleted(0);
        preferenceMapper.insert(pref);
        opp.setVersion(opp.getVersion() + 1);
        opp.setUpdatedAt(now);
        opp.setUpdatedBy(actor.userId());
        opportunityMapper.updateById(opp);
        var matching = v13CompletionProvider == null ? null : v13CompletionProvider.getIfAvailable();
        if (matching != null) matching.autoRecommendTop3(opp.getId(), "PREFERENCE_CONFIRMED");
        return loadDetailResponse(opp, actor);
    }

    @Transactional
    public void withdrawConsentAndAnonymize(Long memberId, ReConsentWithdrawRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReFamilyMemberEntity member = familyMemberMapper.selectById(memberId);
        if (member == null || Integer.valueOf(1).equals(member.getDeleted()) || !tenantId.equals(member.getTenantId())) {
            throw new BizException("MEMBER_NOT_FOUND", "家庭成员记录不存在");
        }
        LocalDateTime now = LocalDateTime.now();

        var related=memberOpportunities(member);
        if (related.stream().noneMatch(o->securityService.mayViewOpportunity(o,actor) && !securityService.isSummaryRestrictedFor(o, actor.userId())))
            throw new BizException("FORBIDDEN","该家庭不在当前经办范围");
        int signed=opportunityMapper.countSignedFamilyOrders(tenantId,member.getFamilyId());
        familyMemberMapper.update(null,new com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<ReFamilyMemberEntity>()
                .eq(ReFamilyMemberEntity::getTenantId,tenantId).eq(ReFamilyMemberEntity::getId,memberId)
                .set(ReFamilyMemberEntity::getSalutation,"已匿名成员").set(ReFamilyMemberEntity::getFullName,null)
                .set(ReFamilyMemberEntity::getMobileCipher,null).set(ReFamilyMemberEntity::getMobileHash,null).set(ReFamilyMemberEntity::getMobileMasked,null)
                .set(ReFamilyMemberEntity::getDndScope,"ALL").set(ReFamilyMemberEntity::getDndEnabled,1).set(ReFamilyMemberEntity::getDndEffectiveAt,now)
                .set(ReFamilyMemberEntity::getDndResumeAt,null).set(ReFamilyMemberEntity::getUpdatedAt,now).set(ReFamilyMemberEntity::getUpdatedBy,actor.userId()));
        if (member.getCustomerId()!=null) crmCustomerMapper.update(null,new com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<CrmCustomerEntity>()
                .eq(CrmCustomerEntity::getTenantId,tenantId).eq(CrmCustomerEntity::getId,member.getCustomerId()).eq(CrmCustomerEntity::getIndustry,"REAL_ESTATE")
                .set(CrmCustomerEntity::getName,"已匿名客户").set(CrmCustomerEntity::getMobile,null).set(CrmCustomerEntity::getUpdatedAt,now));
        var identifiers=new LinkedHashSet<String>();identifiers.add(member.getSalutation());identifiers.add(member.getFullName());
        identifiers.add(member.getMobileMasked());
        var studioHashes=new LinkedHashSet<String>();
        if(member.getMobileHash()!=null) studioHashes.add(member.getMobileHash());
        if(member.getMobileCipher()!=null) {
            String phone=securityService.decryptSensitive(member.getMobileCipher());
            identifiers.add(phone);
            studioHashes.addAll(securityService.phoneLookupIndexes(tenantId,phone));
        }
        if (!studioHashes.isEmpty()) {
            subjectPrivacy.scrubStudio(tenantId,List.copyOf(studioHashes));
            subjectPrivacy.forgetStudioGate(tenantId,List.copyOf(studioHashes));
        }
        for(String term:identifiers) {
            if(term==null || term.trim().length()<2 || "已匿名成员".equals(term)) continue;
            subjectPrivacy.familyText(tenantId,member.getFamilyId(),term);subjectPrivacy.opportunityText(tenantId,member.getFamilyId(),term);
            subjectPrivacy.businessText(tenantId,member.getFamilyId(),term);subjectPrivacy.subjectEvidence(tenantId,memberId,term);
        }
        subjectPrivacy.scrubReplay(tenantId,member.getFamilyId());
        String masked=member.getMobileMasked();
        if(masked!=null && masked.matches(".*[0-9]{4}$"))subjectPrivacy.revokeShares(tenantId,member.getFamilyId(),masked.substring(masked.length()-4));
        List<ReConsentRecordEntity> consents = consentRecordMapper.selectList(
                new LambdaQueryWrapper<ReConsentRecordEntity>()
                        .eq(ReConsentRecordEntity::getTenantId, tenantId)
                        .eq(ReConsentRecordEntity::getSubjectType, "FAMILY_MEMBER")
                        .eq(ReConsentRecordEntity::getSubjectId, memberId));
        for (ReConsentRecordEntity c : consents) {
            c.setWithdrawnAt(now);
            c.setAnonymizedAt(now);
            consentRecordMapper.updateById(c);
        }

        securityService.recordAudit(tenantId, actor, "PIPL_ANONYMIZE_MEMBER",
                "FAMILY_MEMBER", String.valueOf(memberId), toJson(Map.of("reason",Objects.toString(req.reason(),"本人申请"),
                        "retained",signed>0?"已签合同、资金原始凭证":"无已签合同","signedOrderCount",signed)));
    }

    private void recordContactConsent(ReFamilyMemberEntity member,String method,String version,long operator,LocalDateTime time) {
        if (method == null || method.isBlank()) return;
        if (!Set.of("ORAL_CONFIRMED","ORAL_RECORDED","SIGNED","ELECTRONIC").contains(method))
            throw new BizException("INVALID_CONTACT_CONSENT","请选择实际取得该成员同意的方式");
        var record = new ReConsentRecordEntity();
        record.setTenantId(member.getTenantId()); record.setSubjectType("FAMILY_MEMBER"); record.setSubjectId(member.getId());
        record.setConsentScope("CONTACT_AND_MATCH"); record.setConsentVersion(nonBlankOr(version,"v1.0")); record.setConsentMethod(method);
        record.setConsentedAt(time); record.setOperatorUserId(operator); record.setCreatedAt(time);
        consentRecordMapper.insert(record);
    }

    @Transactional
    public RePlainPhoneViewResponse revealVisitContact(long appointmentId) {
        var actor=requirePrincipal();
        Long memberId=opportunityMapper.findDelegateContact(actor.tenantId(),actor.userId(),appointmentId);
        if (memberId==null) throw new BizException("DELEGATE_CONTACT_UNAVAILABLE","本场代班联系方式已到期或未登记可联系的参与人");
        var member=familyMemberMapper.selectById(memberId);
        if (member==null || member.getMobileCipher()==null) throw new BizException("NO_PHONE_RECORDED","本场未登记联系电话");
        long quota=securityService.enforcePhoneRevealQuotaAndAudit(actor.tenantId(),actor,memberId,toJson(Map.of("visitId",appointmentId,"purpose","DELEGATE_VISIT")));
        return new RePlainPhoneViewResponse(memberId,securityService.decryptSensitive(member.getMobileCipher()),quota,false);
    }

    private CrmCustomerEntity resolveOrCreateCrmCustomer(ReOpportunityCreateRequest req, Long tenantId,
                                                         Long userId, String userName, Long deptId,
                                                         String originalSource, LocalDateTime now) {
        if (req.existingCustomerId() != null) {
            CrmCustomerEntity existing = crmCustomerMapper.selectOne(new LambdaQueryWrapper<CrmCustomerEntity>()
                    .eq(CrmCustomerEntity::getId,req.existingCustomerId()).eq(CrmCustomerEntity::getTenantId,tenantId)
                    .eq(CrmCustomerEntity::getDeleted,0).last("FOR UPDATE"));
            if (existing == null || Integer.valueOf(1).equals(existing.getDeleted())
                    || !tenantId.equals(existing.getTenantId())) {
                throw new BizException("CUSTOMER_NOT_FOUND", "所选 CRM 客户不存在或不属于当前租户");
            }
            if (Integer.valueOf(1).equals(existing.getIsPool()) || securityService.isSummaryOnlyForViewer(tenantId,existing.getId(),userId) ||
                    (!Objects.equals(existing.getOwnerUserId(),userId) && !securityService.isManagerViewer(requirePrincipal())))
                throw new BizException("CUSTOMER_NOT_FOUND","所选 CRM 客户不可关联");
            return existing;
        }
        CrmCustomerEntity customer = new CrmCustomerEntity();
        customer.setTenantId(tenantId);
        customer.setCustomerCode("CUST-RE-" + DateTimeFormatter.ofPattern("yyyyMMdd").format(now) + "-" + shortUuid());
        customer.setName(nonBlankOr(req.customerFullName(), req.customerSalutation().trim()));
        customer.setCustomerType("PERSON");
        customer.setIndustry("REAL_ESTATE");
        customer.setLevel("B");
        customer.setSource(originalSource);
        customer.setMobile(securityService.maskPhone(req.customerMobile()));
        customer.setDealStatus(0);
        customer.setIsPool(0);
        customer.setLockStatus(0);
        customer.setOwnerUserId(userId);
        customer.setDeptId(deptId);
        customer.setOwnerUserName(userName);
        customer.setLastContactTime(now);
        customer.setCreatedAt(now);
        customer.setCreatedBy(userId);
        customer.setUpdatedAt(now);
        customer.setUpdatedBy(userId);
        customer.setDeleted(0);
        crmCustomerMapper.insert(customer);
        return customer;
    }

    private ReFamilyEntity resolveOrCreateFamily(ReOpportunityCreateRequest req, Long tenantId,
                                                 Long userId, Long primaryCustomerId, LocalDateTime now) {
        if (req.existingFamilyId() != null || req.existingCustomerId() != null) {
            var actor=requirePrincipal();
            var opportunities = opportunityMapper.selectList(new LambdaQueryWrapper<ReOpportunityEntity>()
                    .eq(ReOpportunityEntity::getTenantId,tenantId).eq(ReOpportunityEntity::getPrimaryCustomerId,primaryCustomerId)
                    .eq(ReOpportunityEntity::getDeleted,0).isNotNull(ReOpportunityEntity::getFamilyId));
            var families=opportunities.stream().filter(o -> securityService.mayViewOpportunity(o,actor)
                    && !securityService.isSummaryRestrictedFor(o,actor.userId())).map(ReOpportunityEntity::getFamilyId).distinct().toList();
            Long selected=req.existingFamilyId();
            if (selected == null && families.size() == 1) selected=families.getFirst();
            if (selected == null && families.size() > 1) throw new BizException("FAMILY_SELECTION_REQUIRED","该客户关联多个家庭，请选择本次购房家庭");
            if (selected != null) {
                var family=familyMapper.selectById(selected);
                if (!families.contains(selected) || family == null || !tenantId.equals(family.getTenantId())
                        || !primaryCustomerId.equals(family.getPrimaryCustomerId()) || Integer.valueOf(1).equals(family.getDeleted())) {
                    throw new BizException("FAMILY_NOT_FOUND","所选家庭与该客户档案不符");
                }
                return family;
            }
        }
        ReFamilyEntity family = new ReFamilyEntity();
        family.setTenantId(tenantId);
        family.setFamilyCode("FAM-" + DateTimeFormatter.ofPattern("yyyyMMdd").format(now) + "-" + shortUuid());
        family.setFamilyName(req.customerSalutation().trim() + "家庭");
        family.setPrimaryCustomerId(primaryCustomerId);
        family.setVersion(1);
        family.setCreatedAt(now);
        family.setCreatedBy(userId);
        family.setUpdatedAt(now);
        family.setUpdatedBy(userId);
        family.setDeleted(0);
        familyMapper.insert(family);
        return family;
    }

    private ReFamilyMemberEntity buildMemberEntity(
            Long tenantId, Long familyId, Long customerId, String salutation, String fullName,
            List<String> roles, boolean isResident, boolean isPrimaryContact, String rawMobile,
            String preferredChannel, String contactWindow, boolean dndEnabled,
            List<String> dndChannels, String dndScope, LocalDateTime dndEffectiveAt,
            LocalDateTime dndResumeAt, String sourceType, Long userId, LocalDateTime now) {
        ReFamilyMemberEntity member = new ReFamilyMemberEntity();
        member.setTenantId(tenantId);
        member.setFamilyId(familyId);
        member.setCustomerId(customerId);
        member.setSalutation(salutation.trim());
        member.setFullName(fullName);
        member.setRolesJson(toJson(roles));
        member.setIsResident(isResident ? 1 : 0);
        member.setIsPrimaryContact(isPrimaryContact ? 1 : 0);
        String normalized = securityService.normalizePhone(rawMobile);
        if (normalized != null) {
            member.setMobileCipher(securityService.encryptSensitive(normalized));
            member.setMobileMasked(securityService.maskPhone(normalized));
            member.setMobileHash(securityService.hashPhoneForTenant(tenantId, normalized));
        }
        member.setPreferredChannel(preferredChannel);
        member.setContactWindow(contactWindow);
        member.setDndEnabled(dndEnabled ? 1 : 0);
        member.setDndChannelsJson(toJson(dndChannels));
        member.setDndScope(dndScope);
        member.setDndEffectiveAt(dndEffectiveAt);
        member.setDndResumeAt(dndResumeAt);
        member.setSourceType(sourceType);
        member.setLastVerifiedAt(now);
        member.setCreatedAt(now);
        member.setCreatedBy(userId);
        member.setUpdatedAt(now);
        member.setUpdatedBy(userId);
        member.setDeleted(0);
        return member;
    }

    private ReOpportunityEntity requireVisibleOpportunity(AuthPrincipal actor, Long opportunityId) {
        ReOpportunityEntity opp = opportunityMapper.selectById(opportunityId);
        if (opp == null || Integer.valueOf(1).equals(opp.getDeleted())
                || !Objects.equals(actor.tenantId(), opp.getTenantId())) {
            throw new BizException("OPPORTUNITY_NOT_FOUND", "购房机会不存在");
        }
        if (!securityService.mayViewOpportunity(opp, actor)) {
            throw new BizException("OPPORTUNITY_NOT_FOUND", "购房机会不存在");
        }
        return opp;
    }

    private ReOpportunitySummaryResponse toSummaryResponse(ReOpportunityEntity opp, Long viewerUserId, ReFamilyMemberEntity primary) {
        boolean restricted = securityService.isSummaryRestrictedFor(opp, viewerUserId);
        String primaryName = null;
        String primaryPhone = null;
        if (!restricted && primary != null) {
            if (primary.getSalutation() != null && !primary.getSalutation().isBlank()) {
                primaryName = primary.getSalutation().trim();
            } else if (primary.getFullName() != null && !primary.getFullName().isBlank()) {
                primaryName = primary.getFullName().trim();
            }
            primaryPhone = primary.getMobileMasked();
        }
        return new ReOpportunitySummaryResponse(
                opp.getId(),
                opp.getOpportunityCode(),
                restricted ? "私密购房机会(" + opp.getOpportunityCode() + ")" : opp.getTitle(),
                opp.getCrmBusinessId(),
                restricted ? null : opp.getPrimaryCustomerId(),
                restricted ? null : opp.getFamilyId(),
                opp.getOwnerUserId(),
                opp.getOwnerUserName(),
                opp.getSourceType(),
                restricted ? null : opp.getOriginalSource(),
                opp.getOriginChannel(),
                opp.getVisibilityScope(),
                restricted,
                opp.getStage(),
                opp.getIntentLevel(),
                restricted ? null : opp.getBudgetCurrency(),
                restricted ? null : opp.getBudgetMin(),
                restricted ? null : opp.getBudgetMax(),
                restricted ? "[仅共享摘要]" : opp.getNextAction(),
                opp.getNextActionDueAt(),
                opp.getVersion(),
                opp.getCreatedAt(),
                primaryName,
                primaryPhone
        );
    }

    ReOpportunityDetailResponse loadDetailResponse(ReOpportunityEntity opp, AuthPrincipal actor) {
        boolean restricted = securityService.isSummaryRestrictedFor(opp, actor.userId());
        if (restricted) {
            return new ReOpportunityDetailResponse(
                    opp.getId(),
                    opp.getOpportunityCode(),
                    "私密购房机会(" + opp.getOpportunityCode() + ")",
                    opp.getCrmBusinessId(),
                    null,
                    null,
                    opp.getOwnerUserId(),
                    opp.getOwnerUserName(),
                    opp.getSourceType(),
                    null,
                    opp.getOriginChannel(),
                    opp.getVisibilityScope(),
                    true,
                    opp.getStage(),
                    opp.getIntentLevel(),
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    false,
                    null,
                    null,
                    "[仅共享摘要]",
                    opp.getNextActionDueAt(),
                    null,
                    null,
                    opp.getVersion(),
                    List.of(),
                    List.of(),
                    List.of()
            );
        }

        List<ReFamilyMemberResponse> members = opp.getFamilyId() == null ? List.of() :
                familyMemberMapper.forDemand(opp.getTenantId(),opp.getId()).stream()
                        .map(m -> new ReFamilyMemberResponse(
                                m.getId(),
                                m.getFamilyId(),
                                m.getCustomerId(),
                                m.getSalutation(),
                                m.getFullName(),
                                parseStringList(m.getRolesJson()),
                                Integer.valueOf(1).equals(m.getIsResident()),
                                Integer.valueOf(1).equals(m.getIsPrimaryContact()),
                                m.getMobileMasked(),
                                m.getMobileCipher() != null && !m.getMobileCipher().isBlank(),
                                m.getPreferredChannel(),
                                m.getContactWindow(),
                                Integer.valueOf(1).equals(m.getDndEnabled()),
                                m.getDndScope(),
                                m.getLastVerifiedAt()
                        ))
                        .toList();

        List<ReCandidateProjectResponse> projects = candidateProjectMapper.selectList(
                        new LambdaQueryWrapper<ReCandidateProjectEntity>()
                                .eq(ReCandidateProjectEntity::getTenantId, opp.getTenantId())
                                .eq(ReCandidateProjectEntity::getOpportunityId, opp.getId())
                                .eq(ReCandidateProjectEntity::getDeleted, 0)
                                .orderByAsc(ReCandidateProjectEntity::getId))
                .stream()
                .map(p -> new ReCandidateProjectResponse(p.getId(), p.getProjectCode(), p.getProjectName(), p.getStatus(), p.getNotes()))
                .toList();

        List<RePreferenceResponse> prefs = preferenceMapper.selectList(
                        new LambdaQueryWrapper<RePreferenceEntity>()
                                .eq(RePreferenceEntity::getTenantId, opp.getTenantId())
                                .eq(RePreferenceEntity::getOpportunityId, opp.getId())
                                .eq(RePreferenceEntity::getDeleted, 0)
                                .orderByAsc(RePreferenceEntity::getId))
                .stream()
                .map(p -> new RePreferenceResponse(
                        p.getId(),
                        p.getProposerMemberId(),
                        p.getProposerLabel(),
                        Integer.valueOf(1).equals(p.getIsJointRequirement()),
                        p.getCategory(),
                        p.getRequirementLevel(),
                        p.getSourceKind(),
                        p.getContent(),
                        Integer.valueOf(1).equals(p.getConfirmedJoint()),
                        p.getConflictGroupKey()
                ))
                .toList();

        return new ReOpportunityDetailResponse(
                opp.getId(),
                opp.getOpportunityCode(),
                opp.getTitle(),
                opp.getCrmBusinessId(),
                opp.getPrimaryCustomerId(),
                opp.getFamilyId(),
                opp.getOwnerUserId(),
                opp.getOwnerUserName(),
                opp.getSourceType(),
                restricted ? null : opp.getOriginalSource(),
                opp.getOriginChannel(),
                opp.getVisibilityScope(),
                false,
                opp.getStage(),
                opp.getIntentLevel(),
                opp.getIntentBasis(),
                opp.getPurpose(),
                opp.getPaymentMethod(),
                opp.getBudgetCurrency(),
                opp.getBudgetMin(),
                opp.getBudgetMax(),
                opp.getDownPaymentMin(),
                opp.getDownPaymentMax(),
                opp.getMonthlyPayMin(),
                opp.getMonthlyPayMax(),
                opp.getPlannedMoveInDate(),
                opp.getPlannedDecisionDate(),
                Integer.valueOf(1).equals(opp.getOldHomeSaleDependent()),
                opp.getOldHomeNotes(),
                opp.getBlockersText(),
                opp.getNextAction(),
                opp.getNextActionDueAt(),
                opp.getDeferReason(),
                opp.getCustomFieldsJson(),
                opp.getVersion(),
                members,
                projects,
                prefs
        );
    }

    private AuthPrincipal requirePrincipal() {
        AuthPrincipal principal = AuthContext.get();
        if (principal == null || principal.tenantId() == null || principal.userId() == null) {
            throw new BizException("AUTH_UNAUTHORIZED", "缺少有效登录身份");
        }
        return principal;
    }

    private Long resolveCurrentDeptId(Long tenantId, Long userId) {
        CurrentDepartmentResolver resolver = departmentResolverProvider != null
                ? departmentResolverProvider.getIfAvailable() : null;
        return resolver != null ? resolver.resolveDepartmentId(tenantId, userId) : null;
    }

    private void validateRange(String label, BigDecimal min, BigDecimal max) {
        if (min != null && max != null && min.compareTo(max) > 0) {
            throw new BizException("INVALID_RANGE", label + "下限不能大于上限");
        }
    }

    private String normalizeVisibility(String scope) {
        if (scope == null || scope.isBlank()) {
            return "PUBLIC";
        }
        String upper = scope.trim().toUpperCase(Locale.ROOT);
        if (!VALID_VISIBILITY.contains(upper)) {
            throw new BizException("INVALID_VISIBILITY_SCOPE", "仅支持 PUBLIC 或 SUMMARY_ONLY");
        }
        return upper;
    }

    private String nonBlankOr(String val, String fallback) {
        return val != null && !val.isBlank() ? val.trim() : fallback;
    }

    private String shortUuid() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 8).toUpperCase(Locale.ROOT);
    }

    private String toJson(Object obj) {
        if (obj == null) {
            return null;
        }
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("JSON serialization failed", ex);
        }
    }

    private <T> T deserialize(String json, Class<T> clazz) {
        try {
            return objectMapper.readValue(json, clazz);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("JSON deserialization failed", ex);
        }
    }

    private List<String> parseStringList(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (JsonProcessingException ex) {
            return List.of();
        }
    }

    private Map<String, Object> fromJsonMap(String json) {
        if (json == null || json.isBlank()) {
            return Map.of();
        }
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (JsonProcessingException ex) {
            return Map.of();
        }
    }

    private List<Long> extractLongList(Object raw) {
        if (!(raw instanceof List<?> list)) {
            return List.of();
        }
        List<Long> ids = new ArrayList<>();
        for (Object o : list) {
            if (o instanceof Number n) {
                ids.add(n.longValue());
            }
        }
        return ids;
    }

    private String hashRequest(Object req) {
        try {
            byte[] bytes = MessageDigest.getInstance("SHA-256")
                    .digest(toJson(req).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(bytes);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }
}
