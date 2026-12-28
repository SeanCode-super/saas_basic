package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.modules.real_estate.dto.TradeUnitChoice;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.outbox.PlatformOutboxService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * C01–C04 在售项目档案、分层交付/装修/产权、3D 节点绑定、房源销控与报备锁房服务。
 */
@Service
public class RealEstateProjectAndInventoryService {

    private static final Set<String> VALID_SALE_MODES = Set.of("SELF_MANAGED", "AGENCY");
    private static final Set<String> VALID_SALE_STATUSES = Set.of("PRE_SALE", "ON_SALE", "PAUSED", "SOLD_OUT");
    private static final Set<String> VALID_SCOPE_LEVELS = Set.of("PROJECT", "PHASE", "PLOT", "BUILDING", "UNIT");
    private static final Set<String> VALID_INFO_CATEGORIES = Set.of("DELIVERY", "DECORATION", "PROPERTY_RIGHT");
    private static final List<String> SCOPE_PRIORITY = List.of("UNIT", "BUILDING", "PHASE", "PLOT", "PROJECT");

    @org.springframework.beans.factory.annotation.Autowired private RealEstateSalesReviewService priceReview;
    @org.springframework.beans.factory.annotation.Autowired private ObjectProvider<RealEstateEnterpriseService> groupPolicies;
    private final ReProjectMapper projectMapper;
    private final ReProjectInfoLayerMapper infoLayerMapper;
    private final ReModelBindingMapper modelBindingMapper;
    private final ReUnitMapper unitMapper;
    private final ReUnitHoldRequestMapper holdRequestMapper;
    private final ReProjectFilingMapper filingMapper;
    private final ReOpportunityMapper opportunityMapper;
    private final ReOrderMapper orderMapper;
    private final RealEstateFollowUpAndVisitService followUpAndVisitService;
    private final RealEstateSecurityService securityService;
    private final ObjectProvider<PlatformOutboxService> outboxServiceProvider;
    private final ObjectMapper objectMapper;
    private final RealEstateProjectDossierService dossierService;
    @org.springframework.beans.factory.annotation.Autowired private ObjectProvider<RealEstateOperationsService> operationsForInventory;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private ObjectProvider<RealEstateV13CompletionService> v13CompletionServiceProvider;

    public RealEstateProjectAndInventoryService(
            ReProjectMapper projectMapper,
            ReProjectInfoLayerMapper infoLayerMapper,
            ReModelBindingMapper modelBindingMapper,
            ReUnitMapper unitMapper,
            ReUnitHoldRequestMapper holdRequestMapper,
            ReProjectFilingMapper filingMapper,
            ReOpportunityMapper opportunityMapper,
            ReOrderMapper orderMapper,
            RealEstateFollowUpAndVisitService followUpAndVisitService,
            RealEstateSecurityService securityService,
            ObjectProvider<PlatformOutboxService> outboxServiceProvider,
            ObjectMapper objectMapper, RealEstateProjectDossierService dossierService) {
        this.dossierService = dossierService;
        this.projectMapper = projectMapper;
        this.infoLayerMapper = infoLayerMapper;
        this.modelBindingMapper = modelBindingMapper;
        this.unitMapper = unitMapper;
        this.holdRequestMapper = holdRequestMapper;
        this.filingMapper = filingMapper;
        this.opportunityMapper = opportunityMapper;
        this.orderMapper = orderMapper;
        this.followUpAndVisitService = followUpAndVisitService;
        this.securityService = securityService;
        this.outboxServiceProvider = outboxServiceProvider;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public ProjectResponse createOrUpdateProject(ProjectCreateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        String saleMode = normalizeEnum(req.saleMode(), "SELF_MANAGED", VALID_SALE_MODES, "SALE_MODE");
        String saleStatus = normalizeEnum(req.saleStatus(), "ON_SALE", VALID_SALE_STATUSES, "SALE_STATUS");
        int freshness = req.inventoryFreshnessHours() != null && req.inventoryFreshnessHours() > 0
                ? req.inventoryFreshnessHours() : 24;

        ReProjectEntity entity = projectMapper.selectOne(new LambdaQueryWrapper<ReProjectEntity>()
                .eq(ReProjectEntity::getTenantId, tenantId)
                .eq(ReProjectEntity::getProjectCode, req.projectCode().trim())
                .eq(ReProjectEntity::getDeleted, 0)
                .last("FOR UPDATE"));
        ProjectRegistration registration = req.registration();
        if (registration != null && entity != null && registration.createOnly()) {
            throw new BizException("PROJECT_CODE_EXISTS", "项目编码已存在，请换一个编码");
        }
        if (registration != null && registration.expectedVersion() != null
                && (entity == null || !registration.expectedVersion().equals(entity.getVersion()))) {
            throw new BizException("PROJECT_VERSION_CONFLICT", "项目资料已被其他人更新，请重新打开后核对");
        }
        LocalDateTime now = LocalDateTime.now();
        boolean created = entity == null;
        if (created) {
            entity = new ReProjectEntity();
            entity.setTenantId(tenantId);
            entity.setProjectCode(req.projectCode().trim());
            entity.setVersion(1);
            entity.setCreatedAt(now);
            entity.setCreatedBy(actor.userId());
            entity.setDeleted(0);
        } else {
            entity.setVersion((entity.getVersion() == null ? 1 : entity.getVersion()) + 1);
        }
        entity.setProjectName(req.projectName().trim());
        entity.setRegisteredName(req.registeredName());
        entity.setCity(req.city().trim());
        entity.setDistrict(req.district());
        entity.setAddress(req.address());
        entity.setSalesOfficeAddress(req.salesOfficeAddress());
        entity.setLongitude(req.longitude());
        entity.setLatitude(req.latitude());
        entity.setCoordSystem(req.coordSystem() != null && !req.coordSystem().isBlank()
                ? req.coordSystem().trim().toUpperCase(Locale.ROOT) : "GCJ02");
        entity.setPanoramaUrl(req.panoramaUrl());
        entity.setBusinessHours(req.businessHours());
        entity.setDeveloperName(req.developerName());
        entity.setAgencyName(req.agencyName());
        entity.setFilingContactName(req.filingContactName() != null && !req.filingContactName().isBlank() ? req.filingContactName().trim() : null);
        entity.setFilingContactPhone(req.filingContactPhone() != null && !req.filingContactPhone().isBlank() ? req.filingContactPhone().trim() : null);
        entity.setPropertyCompany(req.propertyCompany());
        entity.setSaleMode(saleMode);
        entity.setSaleStatus(saleStatus);
        entity.setInventoryFreshnessHours(freshness);
        // 房态核验时间仅由真实房源维护更新。
        entity.setReceivingLegalEntity(req.receivingLegalEntity());
        if (req.contacts() != null || created) entity.setContactsJson(toJson(req.contacts() != null ? req.contacts() : List.of()));
        if (req.faqWhitelist() != null || created) entity.setFaqWhitelistJson(toJson(req.faqWhitelist() != null ? req.faqWhitelist() : List.of()));
        if (registration != null && registration.dossier() != null) entity.setDossierJson(dossierService.validateDossier(registration.dossier()));
        Long previousModel = entity.getSandtableId();
        if (registration != null && registration.model() != null) entity.setSandtableId(registration.model().assetId());
        entity.setUpdatedAt(now);
        entity.setUpdatedBy(actor.userId());
        if (created) {
            projectMapper.insert(entity);
        } else {
            projectMapper.updateById(entity);
        }
        if (registration != null && registration.model() != null) {
            dossierService.bind(entity.getId(), previousModel, registration.model());
        }
        if (registration != null && registration.openingUnits()!=null && !registration.openingUnits().isEmpty()) {
            if (!created) throw new BizException("PROJECT_UNITS_ALREADY_REGISTERED", "已建楼盘请在房源销控维护房号");
            upsertUnits(entity.getId(), new UnitBatchUpsertRequest(false, registration.openingUnits()));
            entity = requireProject(tenantId, entity.getId());
        }
        securityService.recordAudit(tenantId, actor, "PROJECT_UPSERT", "RE_PROJECT",
                String.valueOf(entity.getId()), "{\"saleMode\":\"" + saleMode + "\"}");
        return toProjectResponse(entity, false);
    }

    public List<ProjectResponse> listProjects(boolean includeInternalContacts) {
        return listProjects(includeInternalContacts, null, null, 100);
    }

    public List<ProjectResponse> listProjects(boolean includeInternalContacts, Long beforeId, String keyword, int size) {
        AuthPrincipal actor = requirePrincipal();
        boolean canSeeInternal = includeInternalContacts
                && (securityService.isManagerViewer(actor) || hasPerm(actor, "biz_real_estate:unit") || hasPerm(actor, "biz_real_estate:manage"));
        List<ReProjectEntity> page = projectMapper.selectList(new LambdaQueryWrapper<ReProjectEntity>()
                        .eq(ReProjectEntity::getTenantId, actor.tenantId())
                        .eq(ReProjectEntity::getDeleted, 0)
                        .lt(beforeId != null, ReProjectEntity::getId, beforeId)
                        .and(keyword != null && !keyword.isBlank(), q -> q.like(ReProjectEntity::getProjectName, keyword)
                                .or().like(ReProjectEntity::getProjectCode, keyword).or().like(ReProjectEntity::getCity, keyword)
                                .or().like(ReProjectEntity::getDistrict, keyword))
                        .orderByDesc(ReProjectEntity::getId)
                        .last("LIMIT " + Math.max(1, Math.min(200, size))));
        if (page.isEmpty()) return List.of();
        Map<Long, InventorySummary> counts = new HashMap<>();
        projectMapper.inventorySummaries(actor.tenantId(), page.stream().map(ReProjectEntity::getId).toList())
                .forEach(row -> counts.put(row.projectId(), row));
        return page.stream().map(p -> toProjectResponse(p, canSeeInternal, counts.get(p.getId()))).toList();
    }

    public List<InventorySummary> inventorySummaries(List<Long> projectIds) {
        var actor = requirePrincipal();
        if (projectIds == null || projectIds.isEmpty()) return List.of();
        var ids = projectIds.stream().filter(Objects::nonNull).distinct().toList();
        if (ids.size() > 200) throw new BizException("TOO_MANY_PROJECTS", "每次最多查询 200 个项目的房态");
        return ids.isEmpty() ? List.of() : projectMapper.inventorySummaries(actor.tenantId(), ids);
    }

    public ProjectResponse getProjectDetail(Long projectId, boolean externalView) {
        AuthPrincipal actor = requirePrincipal();
        ReProjectEntity p = requireProject(actor.tenantId(), projectId);
        boolean canSeeInternal = !externalView && (securityService.isManagerViewer(actor) || hasPerm(actor, "biz_real_estate:unit"));
        return toProjectResponse(p, canSeeInternal);
    }

    @Transactional
    public ProjectInfoLayerResponse upsertInfoLayer(Long projectId, ProjectInfoLayerRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        requireProject(tenantId, projectId);
        String scope = normalizeEnum(req.scopeLevel(), null, VALID_SCOPE_LEVELS, "SCOPE_LEVEL");
        String category = normalizeEnum(req.infoCategory(), null, VALID_INFO_CATEGORIES, "INFO_CATEGORY");
        String verification = normalizeEnum(req.verifyStatus(), "PENDING_VERIFY",
                Set.of("PENDING_VERIFY", "DRAFT", "VERIFIED"), "VERIFY_STATUS");
        if (!"PROJECT".equals(scope) && (req.scopeRefCode() == null || req.scopeRefCode().isBlank())) {
            throw new BizException("SCOPE_REFERENCE_REQUIRED", "请选择资料对应的分期、楼栋或房号");
        }
        if ("VERIFIED".equals(verification) && (req.sourceRef() == null || req.sourceRef().isBlank())) {
            throw new BizException("EVIDENCE_REQUIRED", "已核对的资料需要登记文件或单号");
        }

        ReProjectInfoLayerEntity e = new ReProjectInfoLayerEntity();
        e.setTenantId(tenantId);
        e.setProjectId(projectId);
        e.setScopeLevel(scope);
        e.setScopeRefCode("PROJECT".equals(scope) ? null : req.scopeRefCode().trim());
        e.setInfoCategory(category);
        e.setDeliveryStatus(req.deliveryStatus());
        e.setExpectedDeliveryDate(req.expectedDeliveryDate());
        e.setContractDeliveryDate(req.contractDeliveryDate());
        e.setActualDeliveryDate(req.actualDeliveryDate());
        e.setDecorationType(req.decorationType());
        e.setDecorationChecklistJson(req.decorationChecklistJson());
        e.setLandUsage(req.landUsage());
        e.setRightNature(req.rightNature());
        e.setTermStartDate(req.termStartDate());
        e.setTermEndDate(req.termEndDate());
        e.setCertNo(req.certNo());
        e.setVerifyStatus(verification);
        if ("VERIFIED".equals(verification)) {
            e.setVerifiedBy(actor.userId());
            e.setVerifiedAt(LocalDateTime.now());
        }
        e.setSourceRef(req.sourceRef());
        e.setVersion(1);
        e.setCreatedAt(LocalDateTime.now());
        e.setDeleted(0);
        infoLayerMapper.insert(e);
        return toInfoLayerResponse(e);
    }

    /**
     * 按 房号(UNIT) > 楼栋(BUILDING) > 分期/地块(PHASE/PLOT) > 项目(PROJECT) 解析生效口径。
     */
    public ProjectEffectiveInfoResponse resolveEffectiveInfo(Long projectId, String phaseCode, String buildingCode, String unitLabel) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        requireProject(tenantId, projectId);
        List<ReProjectInfoLayerEntity> layers = infoLayerMapper.selectList(new LambdaQueryWrapper<ReProjectInfoLayerEntity>()
                .eq(ReProjectInfoLayerEntity::getTenantId, tenantId)
                .eq(ReProjectInfoLayerEntity::getProjectId, projectId)
                .eq(ReProjectInfoLayerEntity::getDeleted, 0)
                .orderByDesc(ReProjectInfoLayerEntity::getId));

        return new ProjectEffectiveInfoResponse(
                projectId,
                buildingCode,
                unitLabel,
                pickLayer(layers, "DELIVERY", phaseCode, buildingCode, unitLabel),
                pickLayer(layers, "DECORATION", phaseCode, buildingCode, unitLabel),
                pickLayer(layers, "PROPERTY_RIGHT", phaseCode, buildingCode, unitLabel)
        );
    }

    public List<ProjectInfoLayerResponse> listInfoLayers(Long projectId) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        requireProject(tenantId, projectId);
        return infoLayerMapper.selectList(new LambdaQueryWrapper<ReProjectInfoLayerEntity>()
                        .eq(ReProjectInfoLayerEntity::getTenantId, tenantId)
                        .eq(ReProjectInfoLayerEntity::getProjectId, projectId)
                        .eq(ReProjectInfoLayerEntity::getDeleted, 0)
                        .orderByDesc(ReProjectInfoLayerEntity::getId)
                        .last("LIMIT 100"))
                .stream().map(this::toInfoLayerResponse).toList();
    }

    public List<FilingResponse> listFilings(Long projectId) {
        return listFilings(projectId, null);
    }

    public List<FilingResponse> listFilings(Long projectId, Long recordId) {
        AuthPrincipal actor = requirePrincipal();
        return filingMapper.scopedFilings(actor.tenantId(), siteScope(actor), projectId, recordId)
                .stream().map(this::toFilingResponse).toList();
    }

    @Transactional
    public ModelBindingResponse saveModelBinding(Long projectId, ModelBindingRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        requireProject(tenantId, projectId);
        String verifyStatus = req.verifyStatus() != null
                ? req.verifyStatus().trim().toUpperCase(Locale.ROOT) : "PENDING_VERIFY";
        boolean wantPublish = Boolean.TRUE.equals(req.published());
        if (wantPublish && !"VERIFIED".equals(verifyStatus)) {
            throw new BizException("MODEL_BINDING_UNVERIFIED", "未完成楼栋核验的 3D 节点绑定禁止发布");
        }
        ReModelBindingEntity existing = modelBindingMapper.selectOne(new LambdaQueryWrapper<ReModelBindingEntity>()
                .eq(ReModelBindingEntity::getTenantId, tenantId)
                .eq(ReModelBindingEntity::getProjectId, projectId)
                .eq(ReModelBindingEntity::getAssetVersion, req.assetVersion().trim())
                .eq(ReModelBindingEntity::getNodeId, req.nodeId().trim())
                .last("LIMIT 1"));
        if (existing == null) {
            existing = new ReModelBindingEntity();
            existing.setTenantId(tenantId);
            existing.setProjectId(projectId);
            existing.setAssetVersion(req.assetVersion().trim());
            existing.setNodeId(req.nodeId().trim());
            existing.setCreatedAt(LocalDateTime.now());
        }
        existing.setModelUrl(req.modelUrl());
        existing.setBuildingCode(req.buildingCode().trim());
        existing.setVerifyStatus(verifyStatus);
        existing.setVerifiedBy("VERIFIED".equals(verifyStatus) ? actor.userId() : null);
        existing.setPublished(wantPublish ? 1 : 0);
        existing.setPrecisionNote(req.precisionNote());
        if (existing.getId() == null) {
            modelBindingMapper.insert(existing);
        } else {
            modelBindingMapper.updateById(existing);
        }
        return toModelBindingResponse(existing);
    }

    /**
     * 3D 节点点选解析对应楼栋单元，严格禁止 PENDING_VERIFY 静默映射到其他楼栋。
     */
    public List<UnitResponse> listUnitsByModelNode(Long projectId, String nodeId) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        requireProject(tenantId, projectId);
        ReModelBindingEntity binding = modelBindingMapper.selectOne(new LambdaQueryWrapper<ReModelBindingEntity>()
                .eq(ReModelBindingEntity::getTenantId, tenantId)
                .eq(ReModelBindingEntity::getProjectId, projectId)
                .eq(ReModelBindingEntity::getNodeId, nodeId.trim())
                .orderByDesc(ReModelBindingEntity::getId)
                .last("LIMIT 1"));
        if (binding == null || !"VERIFIED".equals(binding.getVerifyStatus()) || !Integer.valueOf(1).equals(binding.getPublished())) {
            throw new BizException("MODEL_NODE_PENDING_VERIFY", "该 3D 楼栋节点尚未完成核验或未发布，请在平面清单中选择楼栋");
        }
        return listUnits(projectId, binding.getBuildingCode(), null);
    }

    @Transactional
    public ProjectResponse createBuilding(Long projectId, BuildingProfile building) {
        AuthPrincipal actor = requirePrincipal();
        var project = projectMapper.selectOne(new LambdaQueryWrapper<ReProjectEntity>()
                .eq(ReProjectEntity::getTenantId, actor.tenantId()).eq(ReProjectEntity::getId, projectId)
                .eq(ReProjectEntity::getDeleted, 0).last("FOR UPDATE"));
        if (project == null) throw new BizException("PROJECT_NOT_FOUND", "项目不存在或无权查看");
        ProjectDossier dossier = dossierService.dossier(project.getDossierJson());
        var buildings = new ArrayList<>(Objects.requireNonNullElse(dossier.buildings(), List.<BuildingProfile>of()));
        if (buildings.stream().anyMatch(existing -> existing.code().equalsIgnoreCase(building.code().trim()))) {
            throw new BizException("BUILDING_ALREADY_EXISTS", "该项目已有这个楼栋编号，请核对楼栋资料");
        }
        if (buildings.size() >= 500) throw new BizException("BUILDING_LIMIT", "该项目最多登记 500 栋楼");
        buildings.add(building);
        project.setDossierJson(dossierService.validateDossier(new ProjectDossier(dossier.facts(), buildings)));
        project.setVersion(project.getVersion() + 1);
        project.setUpdatedBy(actor.userId());
        project.setUpdatedAt(LocalDateTime.now());
        projectMapper.updateById(project);
        securityService.recordAudit(actor.tenantId(), actor, "BUILDING_CREATE", "RE_PROJECT",
                String.valueOf(projectId), toJson(Map.of("buildingCode", building.code())));
        return toProjectResponse(project, false);
    }

    @Transactional
    public UnitResponse createUnit(Long projectId, UnitUpsertItem unit) {
        return createUnits(projectId,List.of(unit)).getFirst();
    }

    @Transactional
    public List<UnitResponse> createUnits(Long projectId,List<UnitUpsertItem> units) {
        for (var unit:units) {
            if (unit.unitStatus()!=null && !unit.unitStatus().isBlank()
                    && !Set.of("AVAILABLE","OFF_SHELF").contains(unit.unitStatus().trim().toUpperCase(Locale.ROOT))) {
                throw new BizException("INVALID_INITIAL_UNIT_STATUS","新增房源请选择可售或停售，交易状态由锁房或签约单更新");
            }
        }
        var created=writeUnits(projectId,new UnitBatchUpsertRequest(false,units),true).units();
        var actor=requirePrincipal();
        for (var item:created) securityService.recordAudit(actor.tenantId(),actor,"UNIT_CREATE","RE_UNIT",
                String.valueOf(item.id()),toJson(Map.of("projectId",projectId)));
        return created;
    }

    // Preserve the published address. Normalize only for detecting aliases between manual, file and OCR input.
    private static String addressPart(String input,String suffix) {
        String plain=java.text.Normalizer.normalize(input==null?"":input,java.text.Normalizer.Form.NFKC)
                .toLowerCase(Locale.ROOT).replaceAll("[\\p{Z}\\s]+","");
        String shortName=plain.replaceFirst(suffix+"$","");
        return shortName.isEmpty()?plain:shortName.replaceFirst("^0+(?=[0-9]+$)","");
    }
    private static List<String> addressKey(String building,String unit,String room) {
        return List.of(addressPart(building,"(?:号楼|号栋|栋|幢|#楼|#|楼)"),
                addressPart(unit==null||unit.isBlank()?"1":unit,"单元"),addressPart(room,"(?:室|号房|号)"));
    }

    @Transactional
    public UnitBatchPreviewResponse upsertUnits(Long projectId, UnitBatchUpsertRequest req) {
        return writeUnits(projectId, req, false);
    }

    private UnitBatchPreviewResponse writeUnits(Long projectId, UnitBatchUpsertRequest req, boolean createOnly) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReProjectEntity project = requireProject(tenantId, projectId);
        List<UnitUpsertItem> items = req.units() != null ? req.units() : List.of();
        int inserts = 0;
        int updates = 0;
        List<UnitResponse> result = new ArrayList<>();
        LocalDateTime now = LocalDateTime.now();

        // Serialize all writers on this project before reading the latest committed room labels.
        if (!req.previewOnly()) {
            var locked=projectMapper.selectOne(new LambdaQueryWrapper<ReProjectEntity>()
                    .select(ReProjectEntity::getId).eq(ReProjectEntity::getTenantId,tenantId)
                    .eq(ReProjectEntity::getId,projectId).eq(ReProjectEntity::getDeleted,0).last("FOR UPDATE"));
            if (locked==null) throw new BizException("PROJECT_NOT_FOUND","项目已变更，请刷新");
        }
        var addresses=new java.util.HashMap<List<String>,Long>();
        var labels=unitMapper.selectList(new LambdaQueryWrapper<ReUnitEntity>()
                .select(ReUnitEntity::getId,ReUnitEntity::getBuildingCode,ReUnitEntity::getUnitNo,ReUnitEntity::getRoomNo)
                .eq(ReUnitEntity::getTenantId,tenantId).eq(ReUnitEntity::getProjectId,projectId)
                .eq(ReUnitEntity::getDeleted,0).last(!req.previewOnly(),"FOR UPDATE"));
        for (var label:labels) addresses.merge(addressKey(label.getBuildingCode(),label.getUnitNo(),label.getRoomNo()),
                label.getId(),(first,second)->-1L);
        Set<List<String>> rooms = new HashSet<>();
        for (UnitUpsertItem item : items) {
            var identity = List.of(item.buildingCode().trim().toLowerCase(Locale.ROOT),
                    item.unitNo() == null || item.unitNo().isBlank() ? "1" : item.unitNo().trim(), item.roomNo().trim());
            var canonical=addressKey(item.buildingCode(),item.unitNo(),item.roomNo());
            if (!rooms.add(canonical)) throw new BizException("DUPLICATE_ROOM", "同批房源重复：" + String.join("-", identity));
            if (item.totalPrice() == null || item.totalPrice().signum() <= 0) throw new BizException("INVALID_UNIT_PRICE", "在售总价必须大于零");
            validateFiledPrice(item.totalPrice(), item.filedPrice());
            // Only exact existing labels may enter the update flow.
            ReUnitEntity existing = createOnly ? null : unitMapper.selectOne(new LambdaQueryWrapper<ReUnitEntity>()
                    .eq(ReUnitEntity::getTenantId, tenantId)
                    .eq(ReUnitEntity::getProjectId, projectId)
                    .eq(ReUnitEntity::getBuildingCode, item.buildingCode().trim())
                    .eq(ReUnitEntity::getUnitNo, identity.get(1))
                    .eq(ReUnitEntity::getRoomNo, item.roomNo().trim())
                    .eq(ReUnitEntity::getDeleted, 0)
                    .last(!req.previewOnly(), "FOR UPDATE"));
            var sameAddress=addresses.get(canonical);
            if (sameAddress!=null && (existing==null || !sameAddress.equals(existing.getId())))
                throw new BizException("UNIT_ALREADY_EXISTS","已存在同一楼栋、单元及房号，请核对原房源："+String.join("-",identity));
            boolean isNew = existing == null;
            String currency = item.currency();
            if (currency == null || currency.isBlank()) currency = isNew ? "CNY" : existing.getCurrency();
            if (!isNew && !Objects.equals(currency, existing.getCurrency())) {
                throw new BizException("PRICE_CURRENCY", "已公布房源的币种不能通过导入变更");
            }
            String status = item.unitStatus() == null || item.unitStatus().isBlank() ?
                    (isNew ? "AVAILABLE" : existing.getUnitStatus()) : item.unitStatus().trim().toUpperCase(Locale.ROOT);
            if (!isNew && !status.equals(existing.getUnitStatus()) &&
                    Set.of("HELD","LOCKED","SUBSCRIBED","SIGNED","SOLD").contains(existing.getUnitStatus())) {
                throw new BizException("UNIT_IN_TRANSACTION", "该房号已进入交易，请在原交易单处理换退：" + item.roomNo());
            }
            if (isNew) {
                inserts++;
            } else {
                updates++;
            }
            if (req.previewOnly()) {
                result.add(new UnitResponse(
                        isNew ? null : existing.getId(), projectId, item.phaseCode(), item.buildingCode().trim(),
                        identity.get(1), item.floorNo(), item.roomNo().trim(),
                        resolveUnitLabel(item), item.productType() != null ? item.productType() : "RESIDENTIAL",
                        item.layoutText(), item.orientation(), item.areaSqm(),
                        item.areaBasis() != null ? item.areaBasis() : "GROSS",
                        currency,
                        item.unitPrice(), item.totalPrice(), item.filedPrice(), item.maxDiscountPct(),
                        isNew ? 1 : existing.getPriceVersion(), item.batchCode(),
                        status,
                        false, null, item.sourceType() != null ? item.sourceType() : "MANUAL", now, 1, item.measurements()));
                continue;
            }
            boolean inventoryChanged=!isNew && (!Objects.equals(existing.getUnitStatus(),status) || !samePrice(existing.getAreaSqm(),item.areaSqm())
                    || !Objects.equals(existing.getLayoutText(),item.layoutText()) || !Objects.equals(existing.getOrientation(),item.orientation())
                    || !Objects.equals(existing.getProductType(),item.productType()==null?"RESIDENTIAL":item.productType()));
            ReUnitEntity target = isNew ? new ReUnitEntity() : existing;
            if (isNew) {
                target.setTenantId(tenantId);
                target.setProjectId(projectId);
                target.setVersion(1);
                target.setPriceVersion(1);
                target.setCreatedAt(now);
                target.setDeleted(0);
                target.setExternalConflictFlag(0);
            } else {
                if (!samePrice(target.getTotalPrice(),item.totalPrice()) || !samePrice(target.getUnitPrice(),item.unitPrice())
                        || !samePrice(target.getFiledPrice(),item.filedPrice()) || !samePrice(target.getMaxDiscountPct(),item.maxDiscountPct())) {
                    priceReview.propose(tenantId,actor.userId(),target,item);
                }
                target.setVersion((target.getVersion() == null ? 1 : target.getVersion()) + 1);
            }
            if (item.measurements() != null) {
                UnitMeasurements sizes = item.measurements();
                target.setInteriorArea(sizes.interiorArea());
                target.setSharedArea(sizes.sharedArea());
                target.setClearHeight(sizes.clearHeight());
                target.setRegistryNo(sizes.registryNo());
                target.setTitleRestriction(sizes.titleRestriction());
            }
            target.setPhaseCode(item.phaseCode());
            target.setBuildingCode(item.buildingCode().trim());
            target.setUnitNo(identity.get(1));
            target.setFloorNo(item.floorNo());
            target.setRoomNo(item.roomNo().trim());
            target.setUnitLabel(resolveUnitLabel(item));
            target.setProductType(item.productType() != null ? item.productType() : "RESIDENTIAL");
            target.setLayoutText(item.layoutText());
            target.setOrientation(item.orientation());
            target.setAreaSqm(item.areaSqm());
            target.setAreaBasis(item.areaBasis() != null ? item.areaBasis() : "GROSS");
            target.setCurrency(currency);
            if (isNew) {
                target.setUnitPrice(item.unitPrice());
                target.setTotalPrice(item.totalPrice());
                target.setFiledPrice(item.filedPrice());
                target.setMaxDiscountPct(item.maxDiscountPct());
            }
            target.setBatchCode(item.batchCode());
            target.setUnitStatus(status);
            target.setSourceType(item.sourceType() != null ? item.sourceType() : "MANUAL");
            target.setLastVerifiedAt(now);
            target.setUpdatedAt(now);
            if (isNew) {
                try {
                    unitMapper.insert(target);
                } catch (org.springframework.dao.DuplicateKeyException duplicate) {
                    if (createOnly) throw new BizException("UNIT_ALREADY_EXISTS", "该项目已登记相同的楼栋、单元和房号，请核对原房源");
                    throw duplicate;
                }
            } else {
                unitMapper.updateById(target);
                if (inventoryChanged && v13CompletionServiceProvider != null) {
                    RealEstateV13CompletionService v13 = v13CompletionServiceProvider.getIfAvailable();
                    if (v13 != null) {
                        v13.invalidateRecommendationsForUnit(tenantId, target.getId(),
                                "房源 " + target.getUnitLabel() + " 价格或销控信息已更新");
                    }
                }
            }
            result.add(toUnitResponse(target));
        }

        if (!req.previewOnly() && !items.isEmpty()) {
            projectMapper.update(null, new com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<ReProjectEntity>()
                    .eq(ReProjectEntity::getTenantId, tenantId).eq(ReProjectEntity::getId, projectId)
                    .set(ReProjectEntity::getLastInventoryVerifiedAt, now));
        }
        return new UnitBatchPreviewResponse(req.previewOnly(), inserts, updates, result);
    }

    public List<TradeUnitChoice> tradeUnitChoices(long project,String keyword,Long before,List<Long> ids,int size){
        var tenant=requirePrincipal().tenantId();
        if(ids!=null && (ids.isEmpty() || ids.size()>100))throw new BizException("ROOM_SELECTION","每次最多核对 100 个房号");
        return unitMapper.tradeChoices(tenant,project,keyword==null?null:keyword.trim(),before,ids,ids==null?Math.min(100,Math.max(1,size)):ids.size());
    }
    @Transactional(readOnly = true)
    public InventoryPage inventoryPage(long projectId, String buildingCode, String keyword, boolean saleableOnly, Long beforeId, int size) {
        long tenantId = requirePrincipal().tenantId();
        InventoryContext context = unitMapper.inventoryContext(tenantId, projectId);
        if (context == null) throw new BizException("PROJECT_NOT_FOUND", "项目不存在或无权查看");
        int pageSize = Math.clamp(size, 1, 100);
        List<InventoryBuilding> buildings = unitMapper.inventoryBuildings(tenantId, projectId, context.observedAt());
        List<InventoryRoom> rows = unitMapper.browseInventory(tenantId, projectId,
                buildingCode == null ? "" : buildingCode.trim(), keyword == null ? "" : keyword.trim(),
                saleableOnly, beforeId, pageSize + 1, context.observedAt());
        boolean more = rows.size() > pageSize;
        List<InventoryRoom> items = more ? rows.subList(0, pageSize) : rows;
        return new InventoryPage(projectId, buildings.stream().mapToInt(InventoryBuilding::totalUnits).sum(),
                buildings.stream().mapToInt(InventoryBuilding::availableUnits).sum(), context.freshnessHours(),
                buildings, items, more, more ? items.getLast().id() : null);
    }

    public List<UnitResponse> listUnits(Long projectId, String buildingCode, String unitStatus) {
        return listUnits(projectId,buildingCode,unitStatus,null);
    }

    public List<UnitResponse> listUnits(Long projectId, String buildingCode, String unitStatus,Long unitId) {
        AuthPrincipal actor = requirePrincipal();
        requireProject(actor.tenantId(), projectId);
        LambdaQueryWrapper<ReUnitEntity> qw = new LambdaQueryWrapper<ReUnitEntity>()
                .eq(ReUnitEntity::getTenantId, actor.tenantId())
                .eq(ReUnitEntity::getProjectId, projectId)
                .eq(unitId!=null,ReUnitEntity::getId,unitId)
                .eq(ReUnitEntity::getDeleted, 0);
        if (buildingCode != null && !buildingCode.isBlank()) {
            qw.eq(ReUnitEntity::getBuildingCode, buildingCode.trim());
        }
        if (unitStatus != null && !unitStatus.isBlank()) {
            qw.eq(ReUnitEntity::getUnitStatus, unitStatus.trim().toUpperCase(Locale.ROOT));
        }
        return unitMapper.selectList(qw.orderByAsc(ReUnitEntity::getBuildingCode, ReUnitEntity::getFloorNo, ReUnitEntity::getRoomNo))
                .stream().map(this::toUnitResponse).toList();
    }

    /**
     * 房源停售或调价：为受影响在途持有人/订单负责人生成工作计划代办通知。
     */
    @Transactional
    public UnitResponse changeUnitStatus(Long unitId, UnitStatusChangeRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        unitMapper.lockRecord(tenantId,unitId);
        ReUnitEntity unit = requireUnit(tenantId, unitId);
        String target = req.targetStatus().trim().toUpperCase(Locale.ROOT);
        if (Set.of("PAUSED","OFF_MARKET").contains(target)) target="OFF_SHELF";
        if (unit.getUnitStatus().equals(target) || ("OFF_SHELF".equals(target) && Set.of("OFF_MARKET","PAUSED").contains(unit.getUnitStatus()))) return toUnitResponse(unit);
        if (Set.of("AVAILABLE","OFF_SHELF").contains(target) && Set.of("HELD","LOCKED","SIGNED","SUBSCRIBED","SOLD").contains(unit.getUnitStatus())) {
            throw new BizException("UNIT_IN_TRANSACTION", "请通过原交易单解除该房号的占用");
        }
        LocalDateTime now = LocalDateTime.now();
        int updated = unitMapper.updateUnitStatusWithVersion(tenantId, unitId, unit.getVersion(), target, now);
        if (updated == 0) {
            throw new BizException("UNIT_VERSION_CONFLICT", "房态已被并发更新，请刷新重试");
        }
        unit.setUnitStatus(target);
        unit.setVersion(unit.getVersion() + 1);
        unit.setUpdatedAt(now);

        if ("OFF_SHELF".equals(target)) {
            for (var visit:unitMapper.affectedVisits(tenantId,unit.getProjectId(),unit.getUnitLabel())) {
                followUpAndVisitService.createPlanInternal(tenantId,visit.owner(),visit.opportunity(),visit.id(),"RESCHEDULE_VISIT",
                    unit.getUnitLabel()+"已停售，请与客户确认改看房号或调整时间",LocalDate.now(),now,now.plusMinutes(30),false,"HIGH",now,actor.userId(),now);
            }
            notifyAffectedHoldersAndOrders(tenantId, unit, "房源" + target + "提醒：" + unit.getUnitLabel()
                    + (req.reason() != null ? "（" + req.reason() + "）" : ""), actor.userId(), now);
        }
        if (v13CompletionServiceProvider != null) {
            RealEstateV13CompletionService v13 = v13CompletionServiceProvider.getIfAvailable();
            if (v13 != null) {
                v13.invalidateRecommendationsForUnit(tenantId, unitId, "房源状态变更为 " + target);
            }
        }
        securityService.recordAudit(tenantId, actor, "UNIT_STATUS_CHANGE", "RE_UNIT",
                String.valueOf(unitId), "{\"status\":\"" + target + "\"}");
        return toUnitResponse(unit);
    }

    /**
     * 外联案场房态冲突三级处置：
     * 1) 在途无锁 -> PENDING_VERIFY
     * 2) 仅锁房(HELD) -> 冻结转认购 + 高优提醒
     * 3) 已认购/签约 -> 保留原成交单 + 阻断签约 + 高优冲突任务
     */
    @Transactional
    public UnitResponse reportExternalConflict(Long unitId, ExternalConflictSyncRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        unitMapper.lockRecord(tenantId,unitId);
        ReUnitEntity unit = requireUnit(tenantId, unitId);
        LocalDateTime now = LocalDateTime.now();
        String note=req.conflictNote()!=null?req.conflictNote():"外部状态冲突："+req.externalStatus();
        if (Integer.valueOf(1).equals(unit.getExternalConflictFlag()) && note.equals(unit.getConflictNote())) return toUnitResponse(unit);
        unit.setExternalConflictFlag(1);
        unit.setConflictNote(note);
        if ("AVAILABLE".equals(unit.getUnitStatus())) {
            unit.setUnitStatus("PENDING_VERIFY");
        }
        unit.setVersion((unit.getVersion() == null ? 1 : unit.getVersion()) + 1);
        unit.setUpdatedAt(now);
        unitMapper.updateById(unit);

        notifyAffectedHoldersAndOrders(tenantId, unit,
                "[高优冲突] " + unit.getUnitLabel() + " 与外联状态(" + req.externalStatus() + ")冲突，请核实处置",
                actor.userId(), now);
        securityService.recordAudit(tenantId, actor, "EXTERNAL_INVENTORY_CONFLICT", "RE_UNIT",
                String.valueOf(unitId), "{\"externalStatus\":\"" + req.externalStatus() + "\"}");
        return toUnitResponse(unit);
    }

    @Transactional
    public UnitResponse resolveConflict(Long unitId,ConflictResolution req) {
        AuthPrincipal actor=requirePrincipal();unitMapper.lockRecord(actor.tenantId(),unitId);
        var unit=requireUnit(actor.tenantId(),unitId);
        if (!Integer.valueOf(1).equals(unit.getExternalConflictFlag())) {
            var project=requireProject(actor.tenantId(),unit.getProjectId());
            if (!"AVAILABLE".equals(unit.getUnitStatus()) || (unit.getLastVerifiedAt()!=null && project.getInventoryFreshnessHours()!=null &&
                    !unit.getLastVerifiedAt().isBefore(LocalDateTime.now().minusHours(project.getInventoryFreshnessHours()))))
                throw new BizException("VERIFY_STALE","库存已经核验，无待处理事项");
        }
        String target=req.verifiedStatus().trim().toUpperCase(Locale.ROOT);
        if ("OFF_MARKET".equals(target)) target="OFF_SHELF";
        if (Set.of("HELD","LOCKED","SUBSCRIBED","SIGNED","SOLD").contains(unit.getUnitStatus()) && !unit.getUnitStatus().equals(target))
            throw new BizException("UNIT_IN_TRANSACTION","交易中的房号须保留原状态，请另从原单办理换退");
        if (req.evidence()==null || req.evidence().isBlank() || !Set.of("AVAILABLE","OFF_SHELF","HELD","LOCKED","SUBSCRIBED","SIGNED","SOLD").contains(target)
                || (!unit.getUnitStatus().equals(target) && !Set.of("AVAILABLE","OFF_SHELF").contains(target))) throw new BizException("VERIFY_EVIDENCE","请核对售控状态与书面回执");
        if(unitMapper.resolveConflict(actor.tenantId(),unitId,req.expectedVersion(),target,req.evidence().trim())!=1)
            throw new BizException("VERIFY_STALE","房态版本已变化或冲突已处理，请刷新核验");
        securityService.recordAudit(actor.tenantId(),actor,"RESOLVE_INVENTORY_CONFLICT","RE_UNIT",unitId.toString(),req.evidence().trim());
        return toUnitResponse(requireUnit(actor.tenantId(),unitId));
    }

    @Transactional
    public FilingResponse submitFiling(FilingSubmitRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        filingMapper.lockProject(tenantId,req.projectId());
        requireProject(tenantId, req.projectId());
        ReOpportunityEntity opp = requireOpportunity(tenantId, req.opportunityId());
        requireSiteOpportunity(actor,opp);

        String code = "V-" + String.format("%06d",java.util.concurrent.ThreadLocalRandom.current().nextInt(1_000_000));
        ReProjectFilingEntity filing = new ReProjectFilingEntity();
        filing.setTenantId(tenantId);
        filing.setOpportunityId(opp.getId());
        filing.setProjectId(req.projectId());
        filing.setSubmitterUserId(actor.userId());
        filing.setMaskedMobile(req.maskedMobile().trim());
        filing.setExpectedVisitAt(req.expectedVisitAt());
        filing.setVerificationCode(code);
        filing.setProtectionRuleTemplate(req.protectionRuleTemplate() != null
                ? req.protectionRuleTemplate().trim().toUpperCase(Locale.ROOT)
                : "FIRST_FILING_FIRST_VISIT");
        var policy=groupPolicies.getObject().applicablePolicy("FILING_PROTECTION_DAYS",null,opp.getDeptId(),req.projectId(),LocalDate.now());
        if(policy.isPresent()){
            var applied=policy.get();
            try {
                var days=objectMapper.readTree(applied.policyJson()).path("days");
                if(!days.isIntegralNumber() || days.asInt()<1 || days.asInt()>365)throw new IllegalArgumentException();
                filing.setProtectionDays(days.asInt());
            } catch(Exception malformed){throw new BizException("POLICY_FILING_DAYS","报备保护期配置有误，请核对已发布政策 #"+applied.id());}
            filing.setAppliedPolicyId(applied.id());
        } else filing.setProtectionDays(7);
        filing.setProtectUntil(req.expectedVisitAt().plusDays(1));
        filing.setFilingStatus("PENDING");
        filing.setVersion(1);
        filing.setCreatedAt(LocalDateTime.now());
        filing.setUpdatedAt(LocalDateTime.now());
        var claims=protectedFilings(filing);
        var previous=claims.stream().filter(row->Objects.equals(row.getSubmitterUserId(),actor.userId()) && Objects.equals(row.getOpportunityId(),opp.getId())
                && Objects.equals(row.getExpectedVisitAt(),req.expectedVisitAt().withNano(0))).findFirst();
        if (previous.isPresent()) return toFilingResponse(previous.get());
        if (claims.stream().anyMatch(row->!Objects.equals(row.getSubmitterUserId(),actor.userId()))) {
            filing.setFilingStatus("COLLISION_PENDING");filing.setAdjudicationBasis("相同项目已有有效报备，待经理核验归属");
        }
        filingMapper.insert(filing);return toFilingResponse(filing);
    }

    /**
     * 现场报备核销：支持无电话自然到访仅核销称呼与核销码；若客户仍在带看保护期则发出保护期提示。
     */
    @Transactional
    public FilingResponse verifyFiling(Long filingId, FilingVerifyRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        filingMapper.lockFilingProject(tenantId,filingId);
        ReProjectFilingEntity filing = filingMapper.selectById(filingId);
        if (filing == null || !tenantId.equals(filing.getTenantId())) {
            throw new BizException("FILING_NOT_FOUND", "报备记录不存在");
        }
        if (!Objects.equals(actor.userId(),filing.getSubmitterUserId())) requireSiteOpportunity(actor,requireOpportunity(tenantId,filing.getOpportunityId()));
        if (!req.nonPhoneArrival() && (req.verificationCode() == null || !req.verificationCode().equals(filing.getVerificationCode()))) {
            throw new BizException("FILING_CODE_MISMATCH", "核销码不匹配，可改走无电话自然到访通道");
        }
        if (Set.of("VERIFIED","PROTECTED").contains(filing.getFilingStatus())) return toFilingResponse(filing);
        if ("REJECTED".equals(filing.getFilingStatus())) throw new BizException("FILING_FINAL","报备已裁决无效");
        var original=protectedFilings(filing).stream().filter(record->!Objects.equals(record.getSubmitterUserId(),filing.getSubmitterUserId())).toList();
        LocalDateTime now=LocalDateTime.now();
        if ("COLLISION_PENDING".equals(filing.getFilingStatus()) && Objects.equals(filing.getEvidenceRef(),req.evidenceRef()) && filing.getEvidenceRef()!=null) return toFilingResponse(filing);
        filing.setEvidenceRef(req.evidenceRef());
        if (!original.isEmpty() || req.customerAlreadyInProtection() || "COLLISION_PENDING".equals(filing.getFilingStatus())) {
            filing.setFilingStatus("COLLISION_PENDING");filing.setAdjudicationBasis("保护期内到访，原归属保留，待经理核验");
            var notified=new HashSet<Long>();
            for(var owner:original) if(notified.add(owner.getSubmitterUserId()))
                followUpAndVisitService.createPlanInternal(tenantId,owner.getSubmitterUserId(),owner.getOpportunityId(),null,"FILING_PROTECTION",
                        "已登记保护期内到访，请核实报备 #"+filing.getId(),LocalDate.now(),now,now.plusMinutes(30),false,"HIGH",now,actor.userId(),now);
            filingMapper.protectShares(tenantId,filing.getProjectId(),filing.getOpportunityId(),filing.getSubmitterUserId(),true);
        } else {
            filing.setFilingStatus("VERIFIED");
            filing.setProtectUntil(now.plusDays(filing.getProtectionDays()==null ? 7 : filing.getProtectionDays()));
        }
        filing.setVersion(filing.getVersion() + 1);
        filing.setUpdatedAt(now);
        filingMapper.updateById(filing);
        return toFilingResponse(filing);
    }

    private List<ReProjectFilingEntity> protectedFilings(ReProjectFilingEntity filing) {
        var query=new LambdaQueryWrapper<ReProjectFilingEntity>().eq(ReProjectFilingEntity::getTenantId,filing.getTenantId())
                .eq(ReProjectFilingEntity::getProjectId,filing.getProjectId())
                .in(ReProjectFilingEntity::getFilingStatus,List.of("PENDING","VERIFIED","PROTECTED"))
                .gt(ReProjectFilingEntity::getProtectUntil,LocalDateTime.now())
                .ne(filing.getId()!=null,ReProjectFilingEntity::getId,filing.getId());
        // Customers without a number can only collide on the same recorded opportunity.
        if (filing.getMaskedMobile()!=null && filing.getMaskedMobile().replaceAll("[^0-9]","").length()>=7)
            query.and(q->q.eq(ReProjectFilingEntity::getOpportunityId,filing.getOpportunityId()).or().eq(ReProjectFilingEntity::getMaskedMobile,filing.getMaskedMobile()));
        else query.eq(ReProjectFilingEntity::getOpportunityId,filing.getOpportunityId());
        return filingMapper.selectList(query);
    }

    @Transactional
    public FilingResponse adjudicateFiling(Long filingId, FilingAdjudicateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        filingMapper.lockFilingProject(tenantId,filingId);
        ReProjectFilingEntity filing = filingMapper.selectById(filingId);
        if (filing == null || !tenantId.equals(filing.getTenantId())) {
            throw new BizException("FILING_NOT_FOUND", "报备记录不存在");
        }
        if (!Objects.equals(actor.userId(),filing.getSubmitterUserId())) requireSiteOpportunity(actor,requireOpportunity(tenantId,filing.getOpportunityId()));
        String ruling=req.filingStatus().trim().toUpperCase(Locale.ROOT);
        if(!Set.of("PROTECTED","REJECTED").contains(ruling) || req.adjudicationBasis()==null || req.adjudicationBasis().isBlank())
            throw new BizException("FILING_RULING","请选择裁决结果并填写依据");
        if (ruling.equals(filing.getFilingStatus())) return toFilingResponse(filing);
        if (!"COLLISION_PENDING".equals(filing.getFilingStatus())) throw new BizException("FILING_FINAL","仅待裁决报备可处理");
        boolean wins="PROTECTED".equals(ruling);
        if(wins) {
            for(var earlier:protectedFilings(filing)) {
                if(Objects.equals(earlier.getSubmitterUserId(),filing.getSubmitterUserId())) continue;
                earlier.setFilingStatus("REJECTED");earlier.setAdjudicationBasis(req.adjudicationBasis());earlier.setAdjudicatedBy(actor.userId());
                earlier.setUpdatedAt(LocalDateTime.now());earlier.setVersion(earlier.getVersion()+1);filingMapper.updateById(earlier);
                filingMapper.protectShares(tenantId,earlier.getProjectId(),earlier.getOpportunityId(),earlier.getSubmitterUserId(),true);
            }
            filing.setProtectUntil(LocalDateTime.now().plusDays(filing.getProtectionDays()==null ? 7 : filing.getProtectionDays()));
        }
        filingMapper.protectShares(tenantId,filing.getProjectId(),filing.getOpportunityId(),filing.getSubmitterUserId(),!wins);
        filing.setFilingStatus(ruling);
        filing.setAdjudicationBasis(req.adjudicationBasis());
        filing.setAdjudicatedBy(actor.userId());
        filing.setVersion(filing.getVersion() + 1);
        filing.setUpdatedAt(LocalDateTime.now());
        filingMapper.updateById(filing);
        securityService.recordAudit(tenantId, actor, "FILING_ADJUDICATE", "RE_FILING",
                String.valueOf(filingId), "{\"status\":\"" + filing.getFilingStatus() + "\"}");
        return toFilingResponse(filing);
    }

    /**
     * 锁房申请：自营项目直接并发原子锁定（只有首请求成功），代理项目进入 PENDING_CONFIRMATION。
     */
    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public UnitHoldResponse requestHold(UnitHoldRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReUnitEntity unit = requireUnit(tenantId, req.unitId());
        ReProjectEntity project = requireProject(tenantId, unit.getProjectId());
        requireSiteOpportunity(actor, requireOpportunity(tenantId, req.opportunityId()));

        if ("AGENCY".equals(project.getSaleMode())) {
            // Agency applications leave the unit available. Serialize these requests so retries reuse their receipt.
            unitMapper.lockRecord(tenantId, req.unitId());
            unit = requireUnit(tenantId, req.unitId());
            var active=holdRequestMapper.selectList(new LambdaQueryWrapper<ReUnitHoldRequestEntity>()
                    .eq(ReUnitHoldRequestEntity::getTenantId,tenantId).eq(ReUnitHoldRequestEntity::getUnitId,req.unitId())
                    .eq(ReUnitHoldRequestEntity::getOpportunityId,req.opportunityId()).eq(ReUnitHoldRequestEntity::getApplicantUserId,actor.userId())
                    .in(ReUnitHoldRequestEntity::getRequestStatus,List.of("PENDING_CONFIRMATION","CONFIRMED"))
                    .gt(ReUnitHoldRequestEntity::getRequestedUntil,LocalDateTime.now()).orderByDesc(ReUnitHoldRequestEntity::getId).last("LIMIT 1"));
            if (!active.isEmpty()) {
                var prior=active.getFirst();
                if ("CONFIRMED".equals(prior.getRequestStatus()) || Objects.equals(prior.getInventoryVersionAtReq(),unit.getVersion())) return toHoldResponse(prior);
                prior.setRequestStatus("STALE");prior.setUpdatedAt(LocalDateTime.now());prior.setVersion(prior.getVersion()+1);holdRequestMapper.updateById(prior);
            }
        }

        if (Integer.valueOf(1).equals(unit.getExternalConflictFlag())) {
            throw new BizException("UNIT_EXTERNAL_CONFLICT", "该房源存在外联冲突，禁止发起锁房");
        }
        if (!"AVAILABLE".equals(unit.getUnitStatus())) {
            throw new BizException("UNIT_NOT_AVAILABLE", "房源当前不可锁定，状态：" + unit.getUnitStatus());
        }

        LocalDateTime now = LocalDateTime.now();
        if (!"ON_SALE".equals(project.getSaleStatus())) throw new BizException("PROJECT_NOT_ON_SALE","项目当前未在售");
        if (project.getInventoryFreshnessHours()==null || unit.getLastVerifiedAt()==null ||
                unit.getLastVerifiedAt().isBefore(now.minusHours(project.getInventoryFreshnessHours()))) {
            throw new BizException("INVENTORY_STALE","房号库存未核实或已过期，请核实后重试");
        }

        LocalDateTime until = req.requestedUntil() != null ? req.requestedUntil() : now.plusHours(48);
        boolean isSelfManaged = "SELF_MANAGED".equals(project.getSaleMode());

        ReUnitHoldRequestEntity hold = new ReUnitHoldRequestEntity();
        hold.setTenantId(tenantId);
        hold.setUnitId(unit.getId());
        hold.setProjectId(project.getId());
        hold.setOpportunityId(req.opportunityId());
        hold.setQuoteVersionId(req.quoteVersionId());
        hold.setApplicantUserId(actor.userId());
        hold.setInventoryVersionAtReq(unit.getVersion());
        hold.setRequestedUntil(until);
        hold.setVersion(1);
        hold.setCreatedAt(now);
        hold.setUpdatedAt(now);

        if (isSelfManaged) {
            int locked = unitMapper.lockUnitAtomic(tenantId, unit.getId(), unit.getVersion(), "HELD", now);
            if (locked == 0) {
                throw new BizException("UNIT_CONCURRENT_LOCKED", "手慢了，该房源已被其他顾问锁定或状态变化");
            }
            hold.setRequestMode("SELF_DIRECT");
            hold.setRequestStatus("CONFIRMED");
            hold.setConfirmedUntil(until);
            hold.setConfirmedBy(actor.userId());
            hold.setConfirmEvidence("SELF_MANAGED_ATOMIC_LOCK");
        } else {
            hold.setRequestMode("AGENCY_APPLY");
            hold.setRequestStatus("PENDING_CONFIRMATION");
        }
        holdRequestMapper.insert(hold);
        return toHoldResponse(hold);
    }

    /**
     * 代理项目案场回执确认锁房。
     */
    private static final class StaleHoldCallback extends BizException {
        private StaleHoldCallback() {super("HOLD_RECEIPT_STALE","回执已过期，已登记异常并保留原交易状态");}
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED,noRollbackFor=StaleHoldCallback.class)
    public UnitHoldResponse confirmAgencyHold(Long holdId, UnitHoldConfirmRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReUnitHoldRequestEntity hold = holdRequestMapper.selectById(holdId);
        if (hold == null || !tenantId.equals(hold.getTenantId())) {
            throw new BizException("HOLD_NOT_FOUND", "锁房申请不存在");
        }
        if (!Objects.equals(actor.userId(),hold.getApplicantUserId())) requireSiteOpportunity(actor,requireOpportunity(tenantId,hold.getOpportunityId()));
        unitMapper.lockRecord(tenantId,hold.getUnitId());
        hold=holdRequestMapper.selectById(holdId);
        if(!"AGENCY_APPLY".equals(hold.getRequestMode())) throw new BizException("HOLD_MODE","仅代理锁房可登记案场回执");
        String expected=req.approved()?"CONFIRMED":"REJECTED";
        if(expected.equals(hold.getRequestStatus()) && Objects.equals(hold.getConfirmEvidence(),req.confirmEvidence())) return toHoldResponse(hold);
        LocalDateTime now=LocalDateTime.now();
        ReUnitEntity unit=requireUnit(tenantId,hold.getUnitId());
        boolean stale=!"PENDING_CONFIRMATION".equals(hold.getRequestStatus()) || hold.getRequestedUntil().isBefore(now) ||
                !Objects.equals(hold.getInventoryVersionAtReq(),unit.getVersion());
        if (stale) {
            if ("PENDING_CONFIRMATION".equals(hold.getRequestStatus())) {
                hold.setRequestStatus("STALE");hold.setUpdatedAt(now);hold.setVersion(hold.getVersion()+1);holdRequestMapper.updateById(hold);
            }
            if (Set.of("SUBSCRIBED","SIGNED").contains(unit.getUnitStatus()))
                reportExternalConflict(hold.getUnitId(),new ExternalConflictSyncRequest("STALE_AGENCY_CALLBACK","已认购房号收到过期锁房回执 #"+holdId));
            throw new StaleHoldCallback();
        }
        if (!req.approved()) {
            hold.setRequestStatus("REJECTED");
            hold.setConfirmEvidence(req.confirmEvidence());
            hold.setConfirmedBy(actor.userId());
            hold.setVersion(hold.getVersion() + 1);
            hold.setUpdatedAt(now);
            holdRequestMapper.updateById(hold);
            return toHoldResponse(hold);
        }
        int locked = unitMapper.lockUnitAtomic(tenantId, unit.getId(), unit.getVersion(), "HELD", now);
        if (locked == 0) {
            throw new BizException("UNIT_CONCURRENT_LOCKED", "房源已被占用或存在外联冲突，无法确认锁定");
        }
        hold.setRequestStatus("CONFIRMED");
        hold.setConfirmedUntil(req.confirmedUntil() != null ? req.confirmedUntil() : hold.getRequestedUntil());
        hold.setConfirmEvidence(req.confirmEvidence());
        hold.setConfirmedBy(actor.userId());
        hold.setVersion(hold.getVersion() + 1);
        hold.setUpdatedAt(now);
        holdRequestMapper.updateById(hold);
        return toHoldResponse(hold);
    }

    public List<UnitHoldResponse> listHolds(Long projectId, Long opportunityId) {
        return listHolds(projectId, opportunityId, null);
    }

    public List<UnitHoldResponse> listHolds(Long projectId, Long opportunityId, Long recordId) {
        AuthPrincipal actor = requirePrincipal();
        return holdRequestMapper.scopedHolds(actor.tenantId(), siteScope(actor), projectId, opportunityId, recordId)
                .stream().map(this::toHoldResponse).toList();
    }

    private RealEstateOperationsService.Scope siteScope(AuthPrincipal actor) {
        if (RealEstateRoleAccess.has(actor,"unit","lottery","team")) return operationsForInventory.getObject().scope(actor);
        return new RealEstateOperationsService.Scope(false,actor.userId(),List.of(-1L));
    }

    private void requireSiteOpportunity(AuthPrincipal actor,ReOpportunityEntity opportunity) {
        if (Objects.equals(opportunity.getOwnerUserId(),actor.userId())) return;
        var scope=siteScope(actor);
        if (!securityService.isSummaryRestrictedFor(opportunity,actor.userId()) &&
                (scope.all() || opportunity.getDeptId()!=null && scope.departments().contains(opportunity.getDeptId()))) return;
        throw new BizException("FORBIDDEN", "此客户不在当前岗位的办理范围");
    }

    private void notifyAffectedHoldersAndOrders(Long tenantId, ReUnitEntity unit, String title, Long actorUserId, LocalDateTime now) {
        List<ReUnitHoldRequestEntity> activeHolds = holdRequestMapper.selectList(new LambdaQueryWrapper<ReUnitHoldRequestEntity>()
                .eq(ReUnitHoldRequestEntity::getTenantId, tenantId)
                .eq(ReUnitHoldRequestEntity::getUnitId, unit.getId())
                .in(ReUnitHoldRequestEntity::getRequestStatus, List.of("PENDING_CONFIRMATION", "CONFIRMED")));
        for (ReUnitHoldRequestEntity hold : activeHolds) {
            followUpAndVisitService.createPlanInternal(
                    tenantId, hold.getApplicantUserId(), hold.getOpportunityId(), null,
                    "UNIT_CONFLICT", title, LocalDate.now(), now, now.plusMinutes(30),
                    false, "HIGH", now, actorUserId, now);
        }
        List<ReOrderEntity> orders=orderMapper.selectList(new LambdaQueryWrapper<ReOrderEntity>()
                .eq(ReOrderEntity::getTenantId,tenantId).eq(ReOrderEntity::getUnitId,unit.getId()).eq(ReOrderEntity::getDeleted,0)
                .in(ReOrderEntity::getOrderStatus,List.of("SUBSCRIBED","SIGNED")));
        for (ReOrderEntity order : orders) {
            if (Objects.equals(unit.getId(), order.getUnitId())
                    && ("SUBSCRIBED".equals(order.getOrderStatus()) || "SIGNED".equals(order.getOrderStatus()))) {
                followUpAndVisitService.createPlanInternal(
                        tenantId, order.getOwnerUserId(), order.getOpportunityId(), null,
                        "ORDER_CONFLICT", title + "（成交单 " + order.getOrderNo() + "）",
                        LocalDate.now(), now, now.plusMinutes(30), false, "HIGH", now, actorUserId, now);
            }
        }
        PlatformOutboxService outbox = outboxServiceProvider != null ? outboxServiceProvider.getIfAvailable() : null;
        if (outbox != null) {
            outbox.enqueue("RE_UNIT_ALERT", "RE_UNIT", String.valueOf(unit.getId()), tenantId,
                    java.util.Map.of("unitId",unit.getId(),"revision",unit.getVersion(),"title",title));
        }
    }

    private boolean samePrice(BigDecimal a,BigDecimal b) {return a==null ? b==null : b!=null && a.compareTo(b)==0;}

    private ProjectInfoLayerResponse pickLayer(
            List<ReProjectInfoLayerEntity> layers, String category,
            String phaseCode, String buildingCode, String unitLabel) {
        for (String scope : SCOPE_PRIORITY) {
            for (ReProjectInfoLayerEntity l : layers) {
                if (!category.equals(l.getInfoCategory()) || !scope.equals(l.getScopeLevel())) {
                    continue;
                }
                boolean matched = switch (scope) {
                    case "UNIT" -> unitLabel != null && unitLabel.equals(l.getScopeRefCode());
                    case "BUILDING" -> buildingCode != null && buildingCode.equals(l.getScopeRefCode());
                    case "PHASE", "PLOT" -> phaseCode != null && phaseCode.equals(l.getScopeRefCode());
                    default -> true;
                };
                if (matched) {
                    return toInfoLayerResponse(l);
                }
            }
        }
        return null;
    }

    public void validateFiledPrice(BigDecimal totalPrice, BigDecimal filedPrice) {
        if (filedPrice != null && filedPrice.compareTo(BigDecimal.ZERO) > 0 && totalPrice.compareTo(filedPrice) > 0) {
            throw new BizException("EXCEEDS_FILED_PRICE", "销售总价不得超过住建一房一价备案价");
        }
    }

    public void validateQuoteDiscount(ReUnitEntity unit, BigDecimal discountAmount) {
        if (discountAmount==null || discountAmount.signum()<0) throw new BizException("INVALID_DISCOUNT","优惠金额不能为负数");
        if (unit.getMaxDiscountPct()==null || unit.getTotalPrice()==null) return;
        BigDecimal reference=unit.getFiledPrice()!=null && unit.getFiledPrice().signum()>0 ? unit.getFiledPrice():unit.getTotalPrice();
        BigDecimal payable=unit.getTotalPrice().subtract(discountAmount);
        BigDecimal floor=reference.multiply(BigDecimal.ONE.subtract(unit.getMaxDiscountPct().movePointLeft(2)));
        if (payable.compareTo(floor)<0)
            throw new BizException("DISCOUNT_EXCEEDS_LIMIT","折后总价低于允许下浮 "+unit.getMaxDiscountPct().stripTrailingZeros().toPlainString()+"% 的下限 "+floor.setScale(2,java.math.RoundingMode.CEILING).toPlainString()+" 元");
    }

    public ReProjectEntity requireProject(Long tenantId, Long projectId) {
        ReProjectEntity p = projectMapper.selectById(projectId);
        if (p == null || Integer.valueOf(1).equals(p.getDeleted()) || !tenantId.equals(p.getTenantId())) {
            throw new BizException("PROJECT_NOT_FOUND", "在售项目不存在");
        }
        return p;
    }

    public ReUnitEntity requireUnit(Long tenantId, Long unitId) {
        ReUnitEntity u = unitMapper.selectById(unitId);
        if (u == null || Integer.valueOf(1).equals(u.getDeleted()) || !tenantId.equals(u.getTenantId())) {
            throw new BizException("UNIT_NOT_FOUND", "房源不存在");
        }
        return u;
    }

    public ReOpportunityEntity requireOpportunity(Long tenantId, Long oppId) {
        ReOpportunityEntity o = opportunityMapper.selectById(oppId);
        if (o == null || Integer.valueOf(1).equals(o.getDeleted()) || !tenantId.equals(o.getTenantId())) {
            throw new BizException("OPPORTUNITY_NOT_FOUND", "购房机会不存在");
        }
        return o;
    }

    private ProjectResponse toProjectResponse(ReProjectEntity p, boolean includeInternalContacts) {
        var rows = projectMapper.inventorySummaries(p.getTenantId(), List.of(p.getId()));
        return toProjectResponse(p, includeInternalContacts, rows.isEmpty() ? null : rows.get(0));
    }

    private ProjectResponse toProjectResponse(ReProjectEntity p, boolean includeInternalContacts, InventorySummary inventory) {
        List<ProjectContactItem> contacts = fromJsonList(p.getContactsJson(), new TypeReference<>() {});
        List<ProjectContactItem> visibleContacts = includeInternalContacts ? contacts
                : contacts.stream().filter(c -> !c.internalOnly()).toList();
        List<FaqWhitelistItem> faqs = fromJsonList(p.getFaqWhitelistJson(), new TypeReference<>() {});
        List<ModelBindingResponse> bindings = modelBindingMapper.selectList(new LambdaQueryWrapper<ReModelBindingEntity>()
                        .eq(ReModelBindingEntity::getTenantId, p.getTenantId())
                        .eq(ReModelBindingEntity::getProjectId, p.getId()))
                .stream().map(this::toModelBindingResponse).toList();
        int freshness = p.getInventoryFreshnessHours() != null ? p.getInventoryFreshnessHours() : 24;
        boolean stale = p.getLastInventoryVerifiedAt() == null
                || p.getLastInventoryVerifiedAt().plusHours(freshness).isBefore(LocalDateTime.now());
        return new ProjectResponse(
                p.getId(), p.getProjectCode(), p.getProjectName(), p.getRegisteredName(),
                p.getCity(), p.getDistrict(), p.getAddress(), p.getSalesOfficeAddress(),
                p.getLongitude(), p.getLatitude(), p.getCoordSystem(), p.getPanoramaUrl(),
                p.getBusinessHours(), p.getDeveloperName(), p.getAgencyName(),
                p.getFilingContactName(), p.getFilingContactPhone(), p.getPropertyCompany(),
                p.getSaleMode(), p.getSaleStatus(), freshness, p.getLastInventoryVerifiedAt(), stale,
                p.getReceivingLegalEntity(), visibleContacts, faqs, bindings, p.getVersion(),
                dossierService.dossier(p.getDossierJson()), dossierService.find(p.getTenantId(),p.getSandtableId()), inventory);
    }

    private ProjectInfoLayerResponse toInfoLayerResponse(ReProjectInfoLayerEntity e) {
        return new ProjectInfoLayerResponse(
                e.getId(), e.getProjectId(), e.getScopeLevel(), e.getScopeRefCode(), e.getInfoCategory(),
                e.getDeliveryStatus(), e.getExpectedDeliveryDate(), e.getContractDeliveryDate(), e.getActualDeliveryDate(),
                e.getDecorationType(), e.getDecorationChecklistJson(), e.getLandUsage(), e.getRightNature(),
                e.getTermStartDate(), e.getTermEndDate(), e.getCertNo(), e.getVerifyStatus(), e.getSourceRef());
    }

    private ModelBindingResponse toModelBindingResponse(ReModelBindingEntity b) {
        return new ModelBindingResponse(
                b.getId(), b.getProjectId(), b.getAssetVersion(), b.getModelUrl(), b.getBuildingCode(),
                b.getNodeId(), b.getVerifyStatus(), Integer.valueOf(1).equals(b.getPublished()), b.getPrecisionNote());
    }

    public UnitResponse toUnitResponse(ReUnitEntity u) {
        return new UnitResponse(
                u.getId(), u.getProjectId(), u.getPhaseCode(), u.getBuildingCode(), u.getUnitNo(),
                u.getFloorNo(), u.getRoomNo(), u.getUnitLabel(), u.getProductType(), u.getLayoutText(),
                u.getOrientation(), u.getAreaSqm(), u.getAreaBasis(), u.getCurrency(),
                u.getUnitPrice(), u.getTotalPrice(), u.getFiledPrice(), u.getMaxDiscountPct(),
                u.getPriceVersion(), u.getBatchCode(), u.getUnitStatus(),
                Integer.valueOf(1).equals(u.getExternalConflictFlag()), u.getConflictNote(),
                u.getSourceType(), u.getLastVerifiedAt(), u.getVersion(),
                new UnitMeasurements(u.getInteriorArea(), u.getSharedArea(), u.getClearHeight(), u.getRegistryNo(), u.getTitleRestriction()));
    }

    private FilingResponse toFilingResponse(ReProjectFilingEntity f) {
        return new FilingResponse(
                f.getId(), f.getOpportunityId(), f.getProjectId(), f.getSubmitterUserId(),
                f.getMaskedMobile(), f.getExpectedVisitAt(), f.getVerificationCode(),
                f.getProtectionRuleTemplate(), f.getProtectUntil(), f.getFilingStatus(),
                f.getEvidenceRef(), f.getAdjudicationBasis(), f.getAdjudicatedBy(),f.getProtectionDays(),f.getAppliedPolicyId());
    }

    private UnitHoldResponse toHoldResponse(ReUnitHoldRequestEntity h) {
        return new UnitHoldResponse(
                h.getId(), h.getUnitId(), h.getProjectId(), h.getOpportunityId(), h.getQuoteVersionId(),
                h.getApplicantUserId(), h.getRequestMode(), h.getRequestStatus(),
                h.getRequestedUntil(), h.getConfirmedUntil(), h.getConfirmEvidence(),
                h.getConfirmedBy(), h.getInventoryVersionAtReq());
    }

    private String resolveUnitLabel(UnitUpsertItem item) {
        if (item.unitLabel() != null && !item.unitLabel().isBlank()) {
            return item.unitLabel().trim();
        }
        String unit = item.unitNo() == null || item.unitNo().isBlank() ? "1" : item.unitNo().trim();
        return item.buildingCode().trim() + "-" + unit + "-" + item.roomNo().trim();
    }

    private String normalizeEnum(String raw, String defaultVal, Set<String> allowed, String field) {
        String val = raw == null || raw.isBlank() ? defaultVal : raw.trim().toUpperCase(Locale.ROOT);
        if (val == null || !allowed.contains(val)) {
            throw new BizException("INVALID_" + field, "非法参数: " + field);
        }
        return val;
    }

    private boolean hasPerm(AuthPrincipal actor, String perm) {
        return actor.isSuperAdmin() || (actor.permissions() != null
                && actor.permissions().stream().anyMatch(p -> p != null && p.equalsIgnoreCase(perm)));
    }

    private AuthPrincipal requirePrincipal() {
        AuthPrincipal p = AuthContext.get();
        if (p == null) {
            throw new BizException("UNAUTHORIZED", "未登录或上下文缺失");
        }
        return p;
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new BizException("JSON_SERIALIZE_ERROR", "序列化失败");
        }
    }

    private <T> List<T> fromJsonList(String json, TypeReference<List<T>> typeRef) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            return objectMapper.readValue(json, typeRef);
        } catch (JsonProcessingException e) {
            return List.of();
        }
    }
}
