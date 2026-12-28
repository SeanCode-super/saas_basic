package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContext.BypassOperation;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.config.DeploymentProperties;
import com.saasbasics.platform.modules.real_estate.entity.ReProjectEntity;
import com.saasbasics.platform.modules.real_estate.entity.ReProjectPoiEntity;
import com.saasbasics.platform.modules.real_estate.entity.ReUnitEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReProjectMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReProjectPoiMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReUnitMapper;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 平台公共标准楼盘库服务（仅 SAAS 线上平台版启用）：
 * 允许个人版、团队版及新开通的企业空间浏览平台运营方维护的在售/待售脱敏标准楼盘目录，
 * 并一键克隆到自身隔离租户空间内开展选盘、带看与家庭选房单分享。
 * 严格剥离所有内部联系人、报备电话、收款法人、底价折扣上限、网签备案价及产权备注。
 */
@Service
public class RealEstatePublicCatalogService {

    private static final long PLATFORM_CATALOG_TENANT_ID = 1L;
    private static final List<String> CATALOG_SALE_STATUSES = List.of("PRE_SALE", "ON_SALE");
    private static final List<String> CLONABLE_UNIT_STATUSES = List.of("AVAILABLE", "ON_SALE", "LOCKED");
    private static final int MAX_CLONABLE_UNITS = 300;

    private final ReProjectMapper projectMapper;
    private final ReUnitMapper unitMapper;
    private final ReProjectPoiMapper poiMapper;

    @Autowired(required = false)
    private DeploymentProperties deploymentProperties;

    public RealEstatePublicCatalogService(
            ReProjectMapper projectMapper,
            ReUnitMapper unitMapper,
            ReProjectPoiMapper poiMapper) {
        this.projectMapper = projectMapper;
        this.unitMapper = unitMapper;
        this.poiMapper = poiMapper;
    }

    public record CatalogProjectItem(
            Long sourceProjectId,
            String projectCode,
            String projectName,
            String city,
            String district,
            String address,
            String developerName,
            String saleMode,
            String saleStatus,
            int unitCount,
            BigDecimal minTotalPrice,
            BigDecimal maxTotalPrice,
            boolean imported,
            Long localProjectId
    ) {}

    public record CatalogImportResult(
            Long localProjectId,
            String projectCode,
            String projectName,
            int importedUnits,
            int importedPois,
            boolean alreadyImported
    ) {}

    private boolean isPrivateDeployment() {
        return deploymentProperties != null && deploymentProperties.isPrivateMode();
    }

    public List<CatalogProjectItem> listCatalogProjects(String keyword, String city) {
        if (isPrivateDeployment()) {
            return List.of();
        }
        AuthPrincipal principal = AuthContext.requirePrincipal();
        long callerTenantId = principal.tenantId();
        String kw = keyword == null ? "" : keyword.trim().toLowerCase(Locale.ROOT);
        String cityFilter = city == null ? "" : city.trim();

        Map<String, Long> localByCode = new HashMap<>();
        List<ReProjectEntity> localProjects = projectMapper.selectList(
                new LambdaQueryWrapper<ReProjectEntity>()
                        .eq(ReProjectEntity::getTenantId, callerTenantId)
                        .eq(ReProjectEntity::getDeleted, 0));
        for (ReProjectEntity p : localProjects) {
            if (p.getProjectCode() != null && !p.getProjectCode().isBlank()) {
                localByCode.putIfAbsent(p.getProjectCode().trim().toLowerCase(Locale.ROOT), p.getId());
            }
        }

        List<ReProjectEntity> catalogProjects;
        Map<Long, List<ReUnitEntity>> unitsByProject = new HashMap<>();

        try (var ignored = TenantAccessContextHolder.openSystemBypass(
                BypassOperation.TENANT_BOOTSTRAP,
                "Read curated public real-estate project catalog")) {
            catalogProjects = projectMapper.selectList(
                    new LambdaQueryWrapper<ReProjectEntity>()
                            .eq(ReProjectEntity::getTenantId, PLATFORM_CATALOG_TENANT_ID)
                            .eq(ReProjectEntity::getDeleted, 0)
                            .in(ReProjectEntity::getSaleStatus, CATALOG_SALE_STATUSES)
                            .orderByDesc(ReProjectEntity::getId)
                            .last("LIMIT 100"));

            if (!catalogProjects.isEmpty()) {
                List<Long> ids = catalogProjects.stream().map(ReProjectEntity::getId).toList();
                List<ReUnitEntity> allUnits = unitMapper.selectList(
                        new LambdaQueryWrapper<ReUnitEntity>()
                                .eq(ReUnitEntity::getTenantId, PLATFORM_CATALOG_TENANT_ID)
                                .in(ReUnitEntity::getProjectId, ids)
                                .eq(ReUnitEntity::getDeleted, 0)
                                .in(ReUnitEntity::getUnitStatus, CLONABLE_UNIT_STATUSES));
                for (ReUnitEntity u : allUnits) {
                    List<ReUnitEntity> bucket = unitsByProject.computeIfAbsent(u.getProjectId(), k -> new ArrayList<>());
                    if (bucket.size() < MAX_CLONABLE_UNITS) {
                        bucket.add(u);
                    }
                }
            }
        }

        List<CatalogProjectItem> result = new ArrayList<>();
        for (ReProjectEntity p : catalogProjects) {
            if (!cityFilter.isBlank() && (p.getCity() == null || !p.getCity().contains(cityFilter))) {
                continue;
            }
            if (!kw.isBlank()) {
                String haystack = String.join(" ",
                        safe(p.getProjectName()),
                        safe(p.getProjectCode()),
                        safe(p.getCity()),
                        safe(p.getDistrict()),
                        safe(p.getDeveloperName()),
                        safe(p.getAddress())).toLowerCase(Locale.ROOT);
                if (!haystack.contains(kw)) {
                    continue;
                }
            }
            List<ReUnitEntity> units = unitsByProject.getOrDefault(p.getId(), List.of());
            BigDecimal minPrice = null;
            BigDecimal maxPrice = null;
            for (ReUnitEntity u : units) {
                BigDecimal price = u.getTotalPrice();
                if (price != null && price.compareTo(BigDecimal.ZERO) > 0) {
                    if (minPrice == null || price.compareTo(minPrice) < 0) minPrice = price;
                    if (maxPrice == null || price.compareTo(maxPrice) > 0) maxPrice = price;
                }
            }
            Long localId = findMatchingLocalProjectId(p.getProjectCode(), localByCode);
            boolean alreadyImported = callerTenantId == PLATFORM_CATALOG_TENANT_ID || localId != null;
            result.add(new CatalogProjectItem(
                    p.getId(),
                    p.getProjectCode(),
                    p.getProjectName(),
                    p.getCity(),
                    p.getDistrict(),
                    p.getAddress(),
                    p.getDeveloperName(),
                    p.getSaleMode(),
                    p.getSaleStatus(),
                    units.size(),
                    minPrice,
                    maxPrice,
                    alreadyImported,
                    callerTenantId == PLATFORM_CATALOG_TENANT_ID ? p.getId() : localId
            ));
        }
        return result;
    }

    @Transactional
    public CatalogImportResult importCatalogProject(Long sourceProjectId) {
        if (isPrivateDeployment()) {
            throw new BizException("PRIVATE_MODE_UNSUPPORTED", "企业私有化部署模式不使用 SaaS 公共标准盘库");
        }
        AuthPrincipal principal = AuthContext.requirePrincipal();
        long targetTenantId = principal.tenantId();
        long actorUserId = principal.userId();

        if (sourceProjectId == null || sourceProjectId <= 0) {
            throw new BizException("INVALID_CATALOG_PROJECT", "请选择有效的公共标准楼盘");
        }

        ReProjectEntity source;
        List<ReUnitEntity> sourceUnits;
        List<ReProjectPoiEntity> sourcePois;

        try (var ignored = TenantAccessContextHolder.openSystemBypass(
                BypassOperation.TENANT_BOOTSTRAP,
                "Clone curated public project into caller tenant workspace")) {
            source = projectMapper.selectOne(
                    new LambdaQueryWrapper<ReProjectEntity>()
                            .eq(ReProjectEntity::getTenantId, PLATFORM_CATALOG_TENANT_ID)
                            .eq(ReProjectEntity::getId, sourceProjectId)
                            .eq(ReProjectEntity::getDeleted, 0)
                            .in(ReProjectEntity::getSaleStatus, CATALOG_SALE_STATUSES)
                            .last("LIMIT 1"));
            if (source == null) {
                throw new BizException("CATALOG_PROJECT_NOT_FOUND", "该公共楼盘不存在或暂不可引用");
            }
            sourceUnits = unitMapper.selectList(
                    new LambdaQueryWrapper<ReUnitEntity>()
                            .eq(ReUnitEntity::getTenantId, PLATFORM_CATALOG_TENANT_ID)
                            .eq(ReUnitEntity::getProjectId, sourceProjectId)
                            .eq(ReUnitEntity::getDeleted, 0)
                            .in(ReUnitEntity::getUnitStatus, CLONABLE_UNIT_STATUSES)
                            .orderByAsc(ReUnitEntity::getId)
                            .last("LIMIT " + MAX_CLONABLE_UNITS));
            sourcePois = poiMapper.selectList(
                    new LambdaQueryWrapper<ReProjectPoiEntity>()
                            .eq(ReProjectPoiEntity::getTenantId, PLATFORM_CATALOG_TENANT_ID)
                            .eq(ReProjectPoiEntity::getProjectId, sourceProjectId)
                            .eq(ReProjectPoiEntity::getDeleted, 0)
                            .orderByAsc(ReProjectPoiEntity::getId)
                            .last("LIMIT 100"));
        }

        if (targetTenantId == PLATFORM_CATALOG_TENANT_ID) {
            return new CatalogImportResult(source.getId(), source.getProjectCode(), source.getProjectName(), 0, 0, true);
        }

        ReProjectEntity existingActive = findActiveLocalProject(targetTenantId, source.getProjectCode());
        if (existingActive != null) {
            return new CatalogImportResult(existingActive.getId(), existingActive.getProjectCode(), existingActive.getProjectName(), 0, 0, true);
        }

        // Handle previously soft-deleted row with same (tenant_id, project_code) to avoid uk_re_project_code violation
        ReProjectEntity existingDeleted = projectMapper.selectOne(
                new LambdaQueryWrapper<ReProjectEntity>()
                        .eq(ReProjectEntity::getTenantId, targetTenantId)
                        .eq(ReProjectEntity::getProjectCode, source.getProjectCode())
                        .eq(ReProjectEntity::getDeleted, 1)
                        .last("LIMIT 1"));
        String localCode = existingDeleted != null
                ? buildReimportCode(source.getProjectCode())
                : source.getProjectCode();

        LocalDateTime now = LocalDateTime.now();
        ReProjectEntity cloned = new ReProjectEntity();
        cloned.setTenantId(targetTenantId);
        cloned.setProjectCode(localCode);
        cloned.setProjectName(source.getProjectName());
        cloned.setRegisteredName(source.getRegisteredName());
        cloned.setCity(source.getCity());
        cloned.setDistrict(source.getDistrict());
        cloned.setAddress(source.getAddress());
        cloned.setSalesOfficeAddress(source.getSalesOfficeAddress());
        cloned.setLongitude(source.getLongitude());
        cloned.setLatitude(source.getLatitude());
        cloned.setCoordSystem(source.getCoordSystem());
        cloned.setPanoramaUrl(source.getPanoramaUrl());
        cloned.setBusinessHours(source.getBusinessHours());
        cloned.setDeveloperName(source.getDeveloperName());
        cloned.setAgencyName(null);
        // Strip all platform-internal contact/legal-entity fields
        cloned.setFilingContactName(null);
        cloned.setFilingContactPhone(null);
        cloned.setContactsJson(null);
        cloned.setReceivingLegalEntity(null);
        cloned.setPropertyCompany(source.getPropertyCompany());
        cloned.setSaleMode("AGENCY");
        cloned.setSaleStatus(source.getSaleStatus() == null ? "ON_SALE" : source.getSaleStatus());
        cloned.setInventoryFreshnessHours(source.getInventoryFreshnessHours());
        cloned.setLastInventoryVerifiedAt(now);
        cloned.setFaqWhitelistJson(source.getFaqWhitelistJson());
        cloned.setDossierJson(source.getDossierJson());
        cloned.setSandtableId(null);
        cloned.setVersion(1);
        cloned.setCreatedBy(actorUserId);
        cloned.setCreatedAt(now);
        cloned.setUpdatedBy(actorUserId);
        cloned.setUpdatedAt(now);
        cloned.setDeleted(0);
        try {
            projectMapper.insert(cloned);
        } catch (DuplicateKeyException concurrent) {
            ReProjectEntity winner = findActiveLocalProject(targetTenantId, source.getProjectCode());
            if (winner != null) {
                return new CatalogImportResult(winner.getId(), winner.getProjectCode(), winner.getProjectName(), 0, 0, true);
            }
            throw new BizException("CATALOG_IMPORT_CONFLICT", "楼盘引用并发冲突，请刷新后重试");
        }

        Long newProjectId = cloned.getId();
        int importedUnits = 0;
        Map<String, Boolean> seenUnitKeys = new LinkedHashMap<>();
        for (ReUnitEntity u : sourceUnits) {
            String dedupKey = safe(u.getBuildingCode()) + "|" + safe(u.getUnitNo()) + "|" + safe(u.getRoomNo());
            if (seenUnitKeys.putIfAbsent(dedupKey, Boolean.TRUE) != null) {
                continue;
            }
            ReUnitEntity copy = new ReUnitEntity();
            copy.setTenantId(targetTenantId);
            copy.setProjectId(newProjectId);
            copy.setPhaseCode(u.getPhaseCode());
            copy.setBuildingCode(u.getBuildingCode());
            copy.setUnitNo(u.getUnitNo());
            copy.setFloorNo(u.getFloorNo());
            copy.setRoomNo(u.getRoomNo());
            copy.setUnitLabel(u.getUnitLabel());
            copy.setProductType(u.getProductType());
            copy.setLayoutText(u.getLayoutText());
            copy.setOrientation(u.getOrientation());
            copy.setAreaSqm(u.getAreaSqm());
            copy.setAreaBasis(u.getAreaBasis());
            copy.setCurrency(u.getCurrency() == null ? "CNY" : u.getCurrency());
            copy.setUnitPrice(u.getUnitPrice());
            copy.setTotalPrice(u.getTotalPrice());
            // Strip commercial bottom-line discount & internal legal/filing metadata
            copy.setFiledPrice(null);
            copy.setMaxDiscountPct(null);
            copy.setPriceVersion(1);
            copy.setBatchCode(u.getBatchCode());
            copy.setUnitStatus("AVAILABLE");
            copy.setExternalConflictFlag(0);
            copy.setConflictNote(null);
            copy.setSourceType("PUBLIC_CATALOG");
            copy.setLastVerifiedAt(now);
            copy.setInteriorArea(u.getInteriorArea());
            copy.setSharedArea(u.getSharedArea());
            copy.setClearHeight(u.getClearHeight());
            copy.setRegistryNo(null);
            copy.setTitleRestriction(null);
            copy.setVersion(1);
            copy.setCreatedAt(now);
            copy.setUpdatedAt(now);
            copy.setDeleted(0);
            unitMapper.insert(copy);
            importedUnits++;
        }

        int importedPois = 0;
        for (ReProjectPoiEntity poi : sourcePois) {
            ReProjectPoiEntity copy = new ReProjectPoiEntity();
            copy.setTenantId(targetTenantId);
            copy.setProjectId(newProjectId);
            copy.setPoiType(poi.getPoiType());
            copy.setPoiName(poi.getPoiName());
            copy.setLongitude(poi.getLongitude());
            copy.setLatitude(poi.getLatitude());
            copy.setCoordSystem(poi.getCoordSystem());
            copy.setDistanceMeters(poi.getDistanceMeters());
            copy.setAdverseFlag(poi.getAdverseFlag());
            copy.setVerifyStatus(poi.getVerifyStatus());
            copy.setNote(null);
            copy.setCreatedBy(actorUserId);
            copy.setCreatedAt(now);
            copy.setDeleted(0);
            poiMapper.insert(copy);
            importedPois++;
        }

        return new CatalogImportResult(newProjectId, cloned.getProjectCode(), cloned.getProjectName(), importedUnits, importedPois, false);
    }

    private ReProjectEntity findActiveLocalProject(long tenantId, String sourceCode) {
        if (sourceCode == null || sourceCode.isBlank()) return null;
        return projectMapper.selectOne(
                new LambdaQueryWrapper<ReProjectEntity>()
                        .eq(ReProjectEntity::getTenantId, tenantId)
                        .eq(ReProjectEntity::getDeleted, 0)
                        .and(w -> w.eq(ReProjectEntity::getProjectCode, sourceCode)
                                .or().likeRight(ReProjectEntity::getProjectCode, sourceCode + "_R"))
                        .last("LIMIT 1"));
    }

    private static Long findMatchingLocalProjectId(String sourceCode, Map<String, Long> localByCode) {
        if (sourceCode == null || sourceCode.isBlank()) return null;
        String lower = sourceCode.trim().toLowerCase(Locale.ROOT);
        Long exact = localByCode.get(lower);
        if (exact != null) return exact;
        String prefix = lower + "_r";
        for (Map.Entry<String, Long> entry : localByCode.entrySet()) {
            if (entry.getKey().startsWith(prefix)) {
                return entry.getValue();
            }
        }
        return null;
    }

    private static String buildReimportCode(String baseCode) {
        String prefix = baseCode == null ? "CAT" : baseCode.trim();
        if (prefix.length() > 48) {
            prefix = prefix.substring(0, 48);
        }
        return prefix + "_R" + UUID.randomUUID().toString().replace("-", "").substring(0, 6).toUpperCase(Locale.ROOT);
    }

    private static String safe(String v) {
        return v == null ? "" : v;
    }
}
