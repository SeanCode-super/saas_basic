package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContext;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.dto.ReCommercialSuiteDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReOpportunityCreateRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReOpportunityDetailResponse;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/**
 * 房产商业化全量闭环核心服务：
 * 1. 在售项目户型图库管理 + 实时可售房号联动 + 百炼视觉 AI 户型识图讲盘
 * 2. 外客选房单访客雷达追踪与顾问实时通知
 * 3. 客户 CSV/Excel 批量导入 + 离职/调岗一键批量交接（防飞单审计）
 * 4. 外部线索 Webhook 自动入公海 + 企微/钉钉群机器人实时推送与一键模拟联调
 */
@Service
public class RealEstateCommercialSuiteService {

    private static final Logger log = LoggerFactory.getLogger(RealEstateCommercialSuiteService.class);
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final Duration POSTER_TTL = Duration.ofDays(7);
    private static final HttpClient HTTP_CLIENT = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(4))
            .build();

    @Value("${re.storage.floor-plan-dir:./data/uploads/real-estate/floor-plans}")
    private String floorPlanStorageDir;

    private final ReProjectFloorPlanMapper floorPlanMapper;
    private final ReProjectMapper projectMapper;
    private final ReUnitMapper unitMapper;
    private final ReShareGrantMapper shareGrantMapper;
    private final ReShareVisitLogMapper visitLogMapper;
    private final ReIntegrationChannelMapper channelMapper;
    private final ReHandoverLogMapper handoverLogMapper;
    private final ReOpportunityMapper opportunityMapper;
    private final ReWorkPlanMapper workPlanMapper;
    private final ReVisitAppointmentMapper visitAppointmentMapper;
    private final ReNotificationRouteMapper notificationMapper;
    private final RealEstateOpportunityService opportunityService;
    private final ObjectProvider<AiGatewayFacade> aiGatewayProvider;
    private final ReCommercialSuiteMapper commercial;
    private final ReAdvisorAgentMapper grants;
    private final ObjectMapper objectMapper;
    private final ObjectProvider<StringRedisTemplate> posterStore;

    public RealEstateCommercialSuiteService(
            ReProjectFloorPlanMapper floorPlanMapper,
            ReProjectMapper projectMapper,
            ReUnitMapper unitMapper,
            ReShareGrantMapper shareGrantMapper,
            ReShareVisitLogMapper visitLogMapper,
            ReIntegrationChannelMapper channelMapper,
            ReHandoverLogMapper handoverLogMapper,
            ReOpportunityMapper opportunityMapper,
            ReWorkPlanMapper workPlanMapper,
            ReVisitAppointmentMapper visitAppointmentMapper,
            ReNotificationRouteMapper notificationMapper,
            RealEstateOpportunityService opportunityService,
            ObjectProvider<AiGatewayFacade> aiGatewayProvider,
            ReCommercialSuiteMapper commercial,
            ReAdvisorAgentMapper grants,
            ObjectMapper objectMapper,
            ObjectProvider<StringRedisTemplate> posterStore) {
        this.floorPlanMapper = floorPlanMapper;
        this.projectMapper = projectMapper;
        this.unitMapper = unitMapper;
        this.shareGrantMapper = shareGrantMapper;
        this.visitLogMapper = visitLogMapper;
        this.channelMapper = channelMapper;
        this.handoverLogMapper = handoverLogMapper;
        this.opportunityMapper = opportunityMapper;
        this.workPlanMapper = workPlanMapper;
        this.visitAppointmentMapper = visitAppointmentMapper;
        this.notificationMapper = notificationMapper;
        this.opportunityService = opportunityService;
        this.aiGatewayProvider = aiGatewayProvider;
        this.commercial = commercial;
        this.grants = grants;
        this.objectMapper = objectMapper;
        this.posterStore = posterStore;
    }

    // ==================== 1. 在售项目户型图库 ====================

    public List<FloorPlanResponse> listProjectFloorPlans(Long projectId) {
        AuthPrincipal actor = requirePrincipal();
        ReProjectEntity project = requireProject(actor.tenantId(), projectId);
        List<ReProjectFloorPlanEntity> plans = floorPlanMapper.selectList(
                new LambdaQueryWrapper<ReProjectFloorPlanEntity>()
                        .select(
                                ReProjectFloorPlanEntity::getId,
                                ReProjectFloorPlanEntity::getTenantId,
                                ReProjectFloorPlanEntity::getProjectId,
                                ReProjectFloorPlanEntity::getLayoutCode,
                                ReProjectFloorPlanEntity::getLayoutName,
                                ReProjectFloorPlanEntity::getRoomStructure,
                                ReProjectFloorPlanEntity::getBedrooms,
                                ReProjectFloorPlanEntity::getAreaSqm,
                                ReProjectFloorPlanEntity::getOrientation,
                                ReProjectFloorPlanEntity::getEfficiencyRate,
                                ReProjectFloorPlanEntity::getBalconyCount,
                                ReProjectFloorPlanEntity::getPriceMin,
                                ReProjectFloorPlanEntity::getPriceMax,
                                ReProjectFloorPlanEntity::getHighlightsJson,
                                ReProjectFloorPlanEntity::getImageUrl,
                                ReProjectFloorPlanEntity::getAiPitchScript,
                                ReProjectFloorPlanEntity::getIsMainLayout,
                                ReProjectFloorPlanEntity::getSortOrder)
                        .eq(ReProjectFloorPlanEntity::getTenantId, actor.tenantId())
                        .eq(ReProjectFloorPlanEntity::getProjectId, projectId)
                        .eq(ReProjectFloorPlanEntity::getDeleted, 0)
                        .orderByDesc(ReProjectFloorPlanEntity::getIsMainLayout)
                        .orderByAsc(ReProjectFloorPlanEntity::getSortOrder)
                        .orderByAsc(ReProjectFloorPlanEntity::getId));

        List<ReUnitEntity> allUnits = unitMapper.selectList(
                new LambdaQueryWrapper<ReUnitEntity>()
                        .eq(ReUnitEntity::getTenantId, actor.tenantId())
                        .eq(ReUnitEntity::getProjectId, projectId)
                        .eq(ReUnitEntity::getDeleted, 0)
                        .orderByAsc(ReUnitEntity::getBuildingCode)
                        .orderByAsc(ReUnitEntity::getFloorNo)
                        .orderByAsc(ReUnitEntity::getRoomNo));

        Map<String, List<ReUnitEntity>> byLayout = new HashMap<>();
        for (ReUnitEntity u : allUnits) {
            if (u.getLayoutText() != null && !u.getLayoutText().isBlank()) {
                byLayout.computeIfAbsent(u.getLayoutText().trim(), k -> new ArrayList<>()).add(u);
            }
        }

        List<FloorPlanResponse> out = new ArrayList<>();
        for (ReProjectFloorPlanEntity fp : plans) {
            List<ReUnitEntity> matched = byLayout.getOrDefault(
                    fp.getRoomStructure() == null ? "" : fp.getRoomStructure().trim(), List.of());
            List<LinkedUnitBrief> available = matched.stream()
                    .filter(u -> "AVAILABLE".equalsIgnoreCase(u.getUnitStatus()))
                    .map(u -> new LinkedUnitBrief(
                            u.getId(), u.getBuildingCode(), u.getUnitLabel(), u.getFloorNo(),
                            u.getAreaSqm(), u.getTotalPrice(), u.getUnitStatus()))
                    .toList();
            out.add(toFloorPlanResponse(fp, project.getProjectName(), matched.size(), available));
        }
        return out;
    }

    @Transactional
    public FloorPlanResponse createFloorPlan(Long projectId, FloorPlanSaveRequest req) {
        AuthPrincipal actor = requirePrincipal();
        ReProjectEntity project = requireProject(actor.tenantId(), projectId);
        ReProjectFloorPlanEntity entity = new ReProjectFloorPlanEntity();
        entity.setTenantId(actor.tenantId());
        entity.setProjectId(projectId);
        applyFloorPlanRequest(entity, req);
        entity.setCreatedBy(actor.userId());
        entity.setCreatedAt(LocalDateTime.now());
        entity.setUpdatedAt(LocalDateTime.now());
        entity.setDeleted(0);
        floorPlanMapper.insert(entity);
        return listProjectFloorPlans(projectId).stream()
                .filter(item -> item.id().equals(entity.getId()))
                .findFirst()
                .orElseGet(() -> toFloorPlanResponse(entity, project.getProjectName(), 0, List.of()));
    }

    @Transactional
    public FloorPlanResponse updateFloorPlan(Long projectId, Long id, FloorPlanSaveRequest req) {
        AuthPrincipal actor = requirePrincipal();
        ReProjectEntity project = requireProject(actor.tenantId(), projectId);
        ReProjectFloorPlanEntity entity = requireFloorPlan(actor.tenantId(), projectId, id);
        applyFloorPlanRequest(entity, req);
        entity.setUpdatedAt(LocalDateTime.now());
        floorPlanMapper.updateById(entity);
        return listProjectFloorPlans(projectId).stream()
                .filter(item -> item.id().equals(entity.getId()))
                .findFirst()
                .orElseGet(() -> toFloorPlanResponse(entity, project.getProjectName(), 0, List.of()));
    }

    @Transactional
    public void deleteFloorPlan(Long projectId, Long id) {
        AuthPrincipal actor = requirePrincipal();
        ReProjectFloorPlanEntity entity = requireFloorPlan(actor.tenantId(), projectId, id);
        entity.setDeleted(1);
        entity.setUpdatedAt(LocalDateTime.now());
        floorPlanMapper.updateById(entity);
    }

    @Transactional
    public FloorPlanResponse uploadFloorPlanImage(Long projectId, Long id, MultipartFile file) {
        AuthPrincipal actor = requirePrincipal();
        requireProject(actor.tenantId(), projectId);
        ReProjectFloorPlanEntity entity = requireFloorPlan(actor.tenantId(), projectId, id);
        if (file == null || file.isEmpty() || file.getSize() > 10L * 1024 * 1024) {
            throw new BizException("INVALID_IMAGE", "请上传 10MB 以内的 JPG/PNG/WebP/SVG 户型图");
        }
        String ct = file.getContentType();
        if (ct == null || !ct.startsWith("image/")) {
            ct = "image/png";
        }
        String ext = switch (ct.toLowerCase(Locale.ROOT)) {
            case "image/jpeg", "image/jpg" -> "jpg";
            case "image/webp" -> "webp";
            case "image/svg+xml" -> "svg";
            default -> "png";
        };
        try {
            Path tenantDir = Paths.get(floorPlanStorageDir, "t" + actor.tenantId()).toAbsolutePath().normalize();
            Files.createDirectories(tenantDir);
            // 清理同 ID 旧扩展名文件
            for (String oldExt : List.of("png", "jpg", "webp", "svg")) {
                Files.deleteIfExists(tenantDir.resolve("fp_" + entity.getId() + "." + oldExt));
            }
            Path dest = tenantDir.resolve("fp_" + entity.getId() + "." + ext);
            Files.write(dest, file.getBytes());
        } catch (Exception e) {
            throw new BizException("IMAGE_WRITE_FAILED", "户型图写入文件存储失败");
        }
        // 大文件落盘存储，不再把二进制写入 MySQL BLOB
        entity.setImageBytes(null);
        entity.setImageContentType(ct);
        entity.setImageUrl("/api/public/real-estate/floor-plans/image/" + entity.getId() + "?v=" + System.currentTimeMillis());
        entity.setUpdatedAt(LocalDateTime.now());
        floorPlanMapper.updateById(entity);
        return listProjectFloorPlans(projectId).stream()
                .filter(item -> item.id().equals(entity.getId()))
                .findFirst()
                .orElseThrow();
    }

    public record ImagePayload(byte[] bytes, String contentType) {}

    public ImagePayload loadPublicFloorPlanImage(Long id) {
        ReProjectFloorPlanEntity reference;
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openSystemBypass(
                TenantAccessContext.BypassOperation.PUBLIC_PORTAL_RESOLUTION, "re-floor-plan-image")) {
            reference = floorPlanMapper.selectOne(new LambdaQueryWrapper<ReProjectFloorPlanEntity>()
                    .select(ReProjectFloorPlanEntity::getTenantId, ReProjectFloorPlanEntity::getProjectId)
                    .eq(ReProjectFloorPlanEntity::getId, id)
                    .eq(ReProjectFloorPlanEntity::getDeleted, 0)
                    .last("LIMIT 1"));
        }
        if (reference == null) throw new BizException("IMAGE_NOT_FOUND", "户型图片不存在");
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openTenant(
                reference.getTenantId(), "public_floor_plan_image", 0L)) {
            requireOnSaleProject(reference.getTenantId(), reference.getProjectId());
            ReProjectFloorPlanEntity fp = floorPlanMapper.selectOne(new LambdaQueryWrapper<ReProjectFloorPlanEntity>()
                    .select(ReProjectFloorPlanEntity::getId, ReProjectFloorPlanEntity::getTenantId,
                            ReProjectFloorPlanEntity::getImageBytes, ReProjectFloorPlanEntity::getImageContentType)
                    .eq(ReProjectFloorPlanEntity::getId, id)
                    .eq(ReProjectFloorPlanEntity::getTenantId, reference.getTenantId())
                    .eq(ReProjectFloorPlanEntity::getProjectId, reference.getProjectId())
                    .eq(ReProjectFloorPlanEntity::getDeleted, 0)
                    .last("LIMIT 1"));
            if (fp == null) {
                throw new BizException("IMAGE_NOT_FOUND", "户型图片不存在");
            }
            String ct = (fp.getImageContentType() != null && !fp.getImageContentType().isBlank())
                    ? fp.getImageContentType() : "image/png";
            // 优先从独立文件存储目录读取
            Path tenantDir = Paths.get(floorPlanStorageDir, "t" + fp.getTenantId()).toAbsolutePath().normalize();
            for (String ext : List.of("png", "jpg", "webp", "svg")) {
                Path candidate = tenantDir.resolve("fp_" + fp.getId() + "." + ext);
                if (Files.isRegularFile(candidate)) {
                    try {
                        return new ImagePayload(Files.readAllBytes(candidate), ct);
                    } catch (Exception ignoredRead) {
                        // fallback below
                    }
                }
            }
            // 兼容历史 BLOB 记录
            if (fp.getImageBytes() != null && fp.getImageBytes().length > 0) {
                return new ImagePayload(fp.getImageBytes(), ct);
            }
            throw new BizException("IMAGE_NOT_FOUND", "户型图片文件不存在");
        }
    }

    // ==================== 5. 公开免登录户型落地页、扫码预约留资 & 最新选房链接 ====================

    public FloorPlanPoster issueFloorPlanPoster(Long projectId, Long floorPlanId) {
        var actor = requirePrincipal();
        RealEstateRoleAccess.require(actor, "query");
        RealEstateRoleAccess.require(actor, "create");
        RealEstateRoleAccess.require(actor, "followup");
        if (commercial.activeAdvisorId(actor.tenantId(), actor.userId()) == null) {
            throw new BizException("FORBIDDEN", "当前账号无法接收户型预约，请核对岗位与在职状态");
        }
        requireOnSaleProject(actor.tenantId(), projectId);
        var plan = requireFloorPlan(actor.tenantId(), projectId, floorPlanId);
        var redis = posterStore.getIfAvailable();
        if (redis == null) throw posterUnavailable();
        var token = UUID.randomUUID().toString().replace("-", "");
        try {
            if (!Boolean.TRUE.equals(redis.opsForValue().setIfAbsent(
                    posterKey(plan, token), actor.userId().toString(), POSTER_TTL))) throw posterUnavailable();
        } catch (DataAccessException unavailable) {
            throw posterUnavailable();
        }
        return new FloorPlanPoster(token, LocalDateTime.now().plus(POSTER_TTL));
    }

    private static String posterKey(ReProjectFloorPlanEntity plan, String token) {
        return "re:floor-plan:poster:" + plan.getTenantId() + ":" + plan.getProjectId() + ":" + plan.getId() + ":" + token;
    }

    private static BizException posterUnavailable() {
        return new BizException("POSTER_UNAVAILABLE", "户型预约服务暂不可用，请稍后重试");
    }

    private Long posterAdvisor(ReProjectFloorPlanEntity plan, String token) {
        // Old links and expired posters remain viewable, but never authorize a personal assignment.
        if (token == null || !token.matches("[0-9a-f]{32}")) return null;
        var redis = posterStore.getIfAvailable();
        if (redis == null) throw posterUnavailable();
        String value;
        try {
            value = redis.opsForValue().get(posterKey(plan, token));
        } catch (DataAccessException unavailable) {
            throw posterUnavailable();
        }
        if (value == null) return null;
        try {
            return commercial.activeAdvisorId(plan.getTenantId(), Long.parseLong(value));
        } catch (NumberFormatException invalid) {
            throw posterUnavailable();
        }
    }

    private ReProjectEntity requireOnSaleProject(Long tenantId, Long projectId) {
        var project = requireProject(tenantId, projectId);
        if (!"ON_SALE".equals(project.getSaleStatus())) {
            throw new BizException("FLOOR_PLAN_NOT_FOUND", "该户型页面不存在或已下架");
        }
        return project;
    }

    public PublicFloorPlanViewResponse getPublicFloorPlan(Long floorPlanId, String posterToken) {
        ReProjectFloorPlanEntity fp;
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openSystemBypass(
                TenantAccessContext.BypassOperation.PUBLIC_PORTAL_RESOLUTION, "re-public-floor-plan-view")) {
            fp = floorPlanMapper.selectOne(new LambdaQueryWrapper<ReProjectFloorPlanEntity>()
                    .select(
                            ReProjectFloorPlanEntity::getId, ReProjectFloorPlanEntity::getTenantId,
                            ReProjectFloorPlanEntity::getProjectId, ReProjectFloorPlanEntity::getLayoutCode,
                            ReProjectFloorPlanEntity::getLayoutName, ReProjectFloorPlanEntity::getRoomStructure,
                            ReProjectFloorPlanEntity::getBedrooms, ReProjectFloorPlanEntity::getAreaSqm,
                            ReProjectFloorPlanEntity::getOrientation, ReProjectFloorPlanEntity::getEfficiencyRate,
                            ReProjectFloorPlanEntity::getBalconyCount, ReProjectFloorPlanEntity::getPriceMin,
                            ReProjectFloorPlanEntity::getPriceMax, ReProjectFloorPlanEntity::getHighlightsJson,
                            ReProjectFloorPlanEntity::getImageUrl, ReProjectFloorPlanEntity::getAiPitchScript)
                    .eq(ReProjectFloorPlanEntity::getId, floorPlanId)
                    .eq(ReProjectFloorPlanEntity::getDeleted, 0)
                    .last("LIMIT 1"));
        }
        if (fp == null) {
            throw new BizException("FLOOR_PLAN_NOT_FOUND", "该户型页面不存在或已下架");
        }
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openTenant(
                fp.getTenantId(), "public_floor_plan", 0L)) {
            ReProjectEntity project = requireOnSaleProject(fp.getTenantId(), fp.getProjectId());
            Long availCnt = unitMapper.selectCount(new LambdaQueryWrapper<ReUnitEntity>()
                    .eq(ReUnitEntity::getTenantId, fp.getTenantId())
                    .eq(ReUnitEntity::getProjectId, fp.getProjectId())
                    .eq(ReUnitEntity::getLayoutText, fp.getRoomStructure())
                    .eq(ReUnitEntity::getUnitStatus, "AVAILABLE")
                    .eq(ReUnitEntity::getDeleted, 0));
            Long validAdvisorId = posterAdvisor(fp, posterToken);
            String advisorName = validAdvisorId != null ? resolveUserDisplayName(fp.getTenantId(), validAdvisorId) : "案场接待团队";
            return new PublicFloorPlanViewResponse(
                    fp.getId(),
                    fp.getProjectId(),
                    project.getProjectName(),
                    project.getCity(),
                    project.getDistrict(),
                    project.getAddress(),
                    fp.getLayoutCode(),
                    fp.getLayoutName(),
                    fp.getRoomStructure(),
                    fp.getBedrooms(),
                    fp.getAreaSqm(),
                    fp.getOrientation(),
                    fp.getEfficiencyRate(),
                    fp.getBalconyCount(),
                    fp.getPriceMin(),
                    fp.getPriceMax(),
                    readStringList(fp.getHighlightsJson()),
                    floorPlanImage(fp.getImageUrl()),
                    fp.getAiPitchScript(),
                    availCnt == null ? 0 : availCnt.intValue(),
                    validAdvisorId,
                    advisorName,
                    "免责声明：本页面展示的户型面积、尺寸、参考价格与卖点说明仅供置业沟通参考，最终以商品房买卖合同及案场公示为准。"
            );
        }
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public PublicFloorPlanInquiryResponse submitPublicFloorPlanInquiry(Long floorPlanId, PublicFloorPlanInquiryRequest req) {
        String mobile = normalizePhone(req.mobile());
        if (mobile.length() < 7 || mobile.length() > 15) {
            throw new BizException("INVALID_MOBILE", "请输入有效的手机号码");
        }
        ReProjectFloorPlanEntity fp;
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openSystemBypass(
                TenantAccessContext.BypassOperation.PUBLIC_PORTAL_RESOLUTION, "re-public-fp-inquiry-resolve")) {
            fp = floorPlanMapper.selectOne(new LambdaQueryWrapper<ReProjectFloorPlanEntity>()
                    .select(ReProjectFloorPlanEntity::getId, ReProjectFloorPlanEntity::getTenantId,
                            ReProjectFloorPlanEntity::getProjectId, ReProjectFloorPlanEntity::getLayoutCode,
                            ReProjectFloorPlanEntity::getLayoutName, ReProjectFloorPlanEntity::getPriceMin,
                            ReProjectFloorPlanEntity::getPriceMax)
                    .eq(ReProjectFloorPlanEntity::getId, floorPlanId)
                    .eq(ReProjectFloorPlanEntity::getDeleted, 0)
                    .last("LIMIT 1"));
        }
        if (fp == null) {
            throw new BizException("FLOOR_PLAN_NOT_FOUND", "该户型已下架");
        }
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openTenant(
                fp.getTenantId(), "public_floor_plan_inquiry", 0L)) {
            String projName = requireOnSaleProject(fp.getTenantId(), fp.getProjectId()).getProjectName();
            Long validAdvisorId = posterAdvisor(fp, req.posterToken());
            Long actorUserId = validAdvisorId != null ? validAdvisorId : findDefaultActorUserId(fp.getTenantId());
            String advisorName = resolveUserDisplayName(fp.getTenantId(), actorUserId);

            String title = req.customerName().trim() + " · " + projName + " " + fp.getLayoutCode() + "预约看房";
            String note = "扫码户型海报预约看房（" + fp.getLayoutName() + "）"
                    + (req.visitDate() != null && !req.visitDate().isBlank() ? "；期望到访：" + req.visitDate().trim() : "")
                    + (req.remark() != null && !req.remark().isBlank() ? "；备注：" + req.remark().trim() : "");

            AuthPrincipal prev = AuthContext.get();
            try {
                AuthContext.set(new AuthPrincipal(
                        0L, fp.getTenantId(), "tenant_" + fp.getTenantId(), actorUserId,
                        "qr_poster_lead", advisorName, "TENANT_USER", "ACTIVE",
                        LocalDateTime.now().plusHours(1),
                        List.of("biz_real_estate:create", "biz_real_estate:query"),
                        List.of("real_estate"), List.of(), List.of()));
                ReOpportunityCreateRequest createReq = new ReOpportunityCreateRequest(
                        null, null,
                        req.customerName().trim(), req.customerName().trim(), mobile,
                        "WECHAT", null,
                        title,
                        "SELF_DEVELOPED", "REFERRAL", "QR_FLOOR_PLAN_" + fp.getId(),
                        "PUBLIC",
                        "海报扫码预约看房", null, "CNY",
                        fp.getPriceMin(), fp.getPriceMax(), null, null, null, null,
                        null, null, false, null, null,
                        note,
                        "30分钟内联系客户确认看房时间与一房一价",
                        LocalDateTime.now().plusHours(1),
                        null, "v1.0", "ELECTRONIC",
                        null, null, null
                );
                ReOpportunityDetailResponse created = opportunityService.createOpportunity(createReq, null);
                ReOpportunityEntity opp = opportunityMapper.selectById(created.id());
                if (opp == null || !fp.getTenantId().equals(opp.getTenantId())) throw posterUnavailable();
                if (validAdvisorId == null) {
                    opp.setInPool(1);
                    opp.setCurrentPoolId(resolveDefaultPoolId(fp.getTenantId()));
                } else {
                    if (!validAdvisorId.equals(posterAdvisor(fp, req.posterToken()))) {
                        throw new BizException("POSTER_CHANGED", "接待顾问已变更，请刷新后重新提交");
                    }
                    opp.setOwnerUserId(validAdvisorId);
                    opp.setOwnerUserName(advisorName);
                    opp.setInPool(0);
                }
                opp.setUpdatedAt(LocalDateTime.now());
                if (opportunityMapper.updateById(opp) != 1) throw posterUnavailable();

                // 自动为接手顾问建立今日跟进待办与实时通知
                if (validAdvisorId != null) {
                    ReWorkPlanEntity plan = new ReWorkPlanEntity();
                    plan.setTenantId(fp.getTenantId());
                    plan.setOwnerUserId(validAdvisorId);
                    plan.setOpportunityId(created.id());
                    plan.setTaskType("CALL");
                    plan.setTitle("海报扫码预约 · 立即联系 " + req.customerName().trim() + "（" + projName + " " + fp.getLayoutCode() + "）");
                    plan.setPlanDate(LocalDate.now());
                    plan.setScheduledStartAt(LocalDateTime.now().plusMinutes(30));
                    plan.setAllDay(0);
                    plan.setPriority("HIGH");
                    plan.setRemindAt(LocalDateTime.now().plusMinutes(10));
                    plan.setReminderActive(1);
                    plan.setStatus("TODO");
                    plan.setCreatedAt(LocalDateTime.now());
                    plan.setUpdatedAt(LocalDateTime.now());
                    plan.setDeleted(0);
                    if (workPlanMapper.insert(plan) != 1) throw posterUnavailable();

                    ReNotificationRouteEntity notif = new ReNotificationRouteEntity();
                    notif.setTenantId(fp.getTenantId());
                    notif.setEventType("FLOOR_PLAN_LEAD");
                    notif.setTargetUserId(validAdvisorId);
                    notif.setOpportunityId(created.id());
                    notif.setBizVersion((int) ((System.currentTimeMillis() / 1000L) & 0x7FFFFFFF));
                    notif.setTitle("收到新的户型看房预约");
                    notif.setSanitizedBody("请在工作台查看预约并联系客户。");
                    notif.setCriticalFlag(1);
                    notif.setReadFlag(0);
                    notif.setEscalated(0);
                    notif.setCreatedAt(LocalDateTime.now());
                    if (notificationMapper.insert(notif) != 1) throw posterUnavailable();
                    dispatchBotAlertAsync(fp.getTenantId(), "VISITOR_RADAR",
                            "收到新的户型看房预约", "请登录工作台核对本人名下预约。");
                }
                return new PublicFloorPlanInquiryResponse(
                        true,
                        validAdvisorId == null ? "预约已提交，案场接待团队将与您联系。" : "预约已提交，置业顾问 " + advisorName + " 将与您联系。",
                        created.opportunityCode(),
                        validAdvisorId == null ? null : advisorName
                );
            } finally {
                if (prev == null) AuthContext.clear();
                else AuthContext.set(prev);
            }
        }
    }

    public LatestShareLinkResponse getLatestActiveShare(Long opportunityId) {
        AuthPrincipal actor = requirePrincipal();
        RealEstateRoleAccess.require(actor, "query");
        RealEstateRoleAccess.require(actor, "share", "trade");
        // Check owner and original publisher together in the read that returns the link.
        return shareGrantMapper.latestOwnedPublicShare(actor.tenantId(), actor.userId(), opportunityId);
    }

    // Never hold a database snapshot across an upload or an external recognition call.
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public FloorPlanAiParseResponse aiParseFloorPlanImage(Long projectId, MultipartFile file) {
        AuthPrincipal actor = requirePrincipal();
        RealEstateAdvisorAgentService.requireAiAccess(grants, actor, "unit");
        ReProjectEntity project = requireProject(actor.tenantId(), projectId);
        if (file == null || file.isEmpty() || file.getSize() > 10L * 1024 * 1024) {
            throw new BizException("INVALID_IMAGE", "请上传 10MB 以内的户型图片");
        }
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (Exception e) {
            throw new BizException("IMAGE_READ_FAILED", "图片读取失败");
        }
        String mime = (file.getContentType() != null && file.getContentType().startsWith("image/"))
                ? file.getContentType() : "image/png";

        AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
        if (gateway == null) throw imageNotRecognized();
        String prompt = """
                只提取户型图中可确认的信息。项目为 %s。不要推测面积、居室数、朝向或卖点，缺失或模糊的字段请填 null。
                只输出 JSON 对象。字符串字段为 layoutCode、layoutName、roomStructure、orientation。
                数值字段为 bedrooms、areaSqm、efficiencyRate（百分数）、balconyCount，数值不附单位。
                highlights 是原图标明的卖点字符串数组，aiPitchScript 仅概括图中可确认的事实。
                """.formatted(project.getProjectName());
        // The original request may still be open after an assignment or grant was withdrawn.
        RealEstateAdvisorAgentService.requireAiAccess(grants, requirePrincipal(), "unit");
        AiGatewayFacade.VisionExtractionOutput out;
        try {
            out = gateway.extractFromImage(new AiGatewayFacade.VisionExtractionCommand(bytes, mime, prompt));
        } catch (RuntimeException failure) {
            log.warn("Floor plan extraction failed ({})", failure.getClass().getSimpleName());
            throw imageNotRecognized();
        }
        if (out == null || !out.success() || out.content() == null || out.content().isBlank()) throw imageNotRecognized();
        JsonNode node = parseLenientJson(out.content());
        if (node == null || !node.isObject()) throw imageNotRecognized();
        String code = recognizedText(node.path("layoutCode"));
        String name = recognizedText(node.path("layoutName"));
        String structure = recognizedText(node.path("roomStructure"));
        Integer bedrooms = recognizedCount(node.path("bedrooms"));
        BigDecimal area = positiveNumber(node.path("areaSqm"));
        String orientation = recognizedText(node.path("orientation"));
        BigDecimal efficiency = positiveNumber(node.path("efficiencyRate"));
        Integer balconies = recognizedCount(node.path("balconyCount"));
        if (code == null && name == null && structure == null && bedrooms == null && area == null
                && orientation == null && efficiency == null && balconies == null) throw imageNotRecognized();
        List<String> tags = new ArrayList<>();
        if (node.path("highlights").isArray()) {
            for (var item : node.path("highlights")) {
                String tag = recognizedText(item);
                if (tag != null) tags.add(tag);
            }
        }
        return new FloorPlanAiParseResponse(code, name, structure, bedrooms, area, orientation, efficiency,
                balconies, tags, recognizedText(node.path("aiPitchScript")), out.modelId());
    }

    private static BizException imageNotRecognized() {
        return new BizException("FLOOR_PLAN_NOT_RECOGNIZED", "未识别出有效户型资料，请核对原图后手工填写或重新识别");
    }

    private static String recognizedText(JsonNode node) {
        if (!node.isTextual()) return null;
        String value = node.textValue().trim();
        return value.isEmpty() || "null".equalsIgnoreCase(value) || Set.of("未知", "未标注", "待核实", "-").contains(value)
                ? null : value;
    }

    private static Integer recognizedCount(JsonNode node) {
        return node.isIntegralNumber() && node.canConvertToInt() && node.intValue() >= 0 ? node.intValue() : null;
    }

    private static BigDecimal positiveNumber(JsonNode node) {
        return node.isNumber() && Double.isFinite(node.doubleValue()) && node.decimalValue().signum() > 0
                ? node.decimalValue() : null;
    }

    // ==================== 2. 客户访客雷达 ====================

    @Transactional
    public void recordShareRadarPing(String token, ShareRadarPingRequest req, String clientIp) {
        if (token == null || token.isBlank() || req == null) return;
        ReShareGrantEntity share;
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openSystemBypass(
                TenantAccessContext.BypassOperation.PUBLIC_PORTAL_RESOLUTION, "re-share-radar-resolve")) {
            share = shareGrantMapper.selectOne(new LambdaQueryWrapper<ReShareGrantEntity>()
                    .eq(ReShareGrantEntity::getShareToken, token.trim())
                    .eq(ReShareGrantEntity::getRevoked, 0)
                    .last("LIMIT 1"));
        }
        // Family links now use verified, replaceable submissions. Ignore pings from cached old pages.
        if (share == null || share.getShareToken().startsWith("PUB-") || share.getExpiresAt()==null
                || !share.getExpiresAt().isAfter(LocalDateTime.now())) return;
        if (share.getRecipientPhoneLast4() != null
                && (req.phoneLast4()==null || !share.getRecipientPhoneLast4().equals(req.phoneLast4().trim()))) {
            return;
        }
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openTenant(
                share.getTenantId(), "public_radar", 0L)) {
            String eventType = (req.eventType() == null || req.eventType().isBlank())
                    ? "OPEN_SHARE" : req.eventType().trim().toUpperCase(Locale.ROOT);
            ReOpportunityEntity opp = opportunityMapper.selectById(share.getOpportunityId());
            Long advisorId = (opp != null && opp.getOwnerUserId() != null)
                    ? opp.getOwnerUserId() : share.getCreatorUserId();
            String visitorLabel = "尾号" + (share.getRecipientPhoneLast4() != null ? share.getRecipientPhoneLast4() : "****") + "客户";
            String oppTitle = opp != null ? opp.getTitle() : ("客户 #" + share.getOpportunityId());
            int staySec = req.staySeconds() != null ? Math.max(0, Math.min(req.staySeconds(), 3600)) : 0;

            ReShareVisitLogEntity entry = new ReShareVisitLogEntity();
            entry.setTenantId(share.getTenantId());
            entry.setShareGrantId(share.getId());
            entry.setShareToken(share.getShareToken());
            entry.setOpportunityId(share.getOpportunityId());
            entry.setAdvisorUserId(advisorId);
            entry.setVisitorLabel(visitorLabel);
            entry.setEventType(eventType);
            entry.setUnitId(req.unitId());
            entry.setUnitLabel(req.unitLabel());
            entry.setFloorPlanName(req.floorPlanName());
            entry.setStaySeconds(staySec);
            entry.setDetailText(buildRadarDetail(eventType, oppTitle, req.unitLabel(), req.floorPlanName(), staySec, req.detailText()));
            entry.setClientIp(clientIp);
            entry.setCreatedAt(LocalDateTime.now());
            visitLogMapper.insert(entry);

            // 高意向行为实时写入顾问智能提醒中心（2分钟内同类型去重避免刷屏）
            if (!"DURATION_PING".equals(eventType) || staySec >= 20) {
                Long recentDup = notificationMapper.selectCount(new LambdaQueryWrapper<ReNotificationRouteEntity>()
                        .eq(ReNotificationRouteEntity::getTenantId, share.getTenantId())
                        .eq(ReNotificationRouteEntity::getTargetUserId, advisorId)
                        .eq(ReNotificationRouteEntity::getOpportunityId, share.getOpportunityId())
                        .eq(ReNotificationRouteEntity::getEventType, "VISITOR_RADAR")
                        .ge(ReNotificationRouteEntity::getCreatedAt, LocalDateTime.now().minusMinutes(2)));
                if (recentDup == null || recentDup == 0) {
                    ReNotificationRouteEntity notif = new ReNotificationRouteEntity();
                    notif.setTenantId(share.getTenantId());
                    notif.setEventType("VISITOR_RADAR");
                    notif.setTargetUserId(advisorId);
                    notif.setOpportunityId(share.getOpportunityId());
                    notif.setBizVersion((int) ((System.currentTimeMillis() / 120_000L) & 0x7FFFFFFF));
                    notif.setTitle("访客雷达 · " + oppTitle + "正在看您的选房方案");
                    notif.setSanitizedBody(entry.getDetailText());
                    notif.setCriticalFlag(1);
                    notif.setReadFlag(0);
                    notif.setEscalated(0);
                    notif.setCreatedAt(LocalDateTime.now());
                    try {
                        notificationMapper.insert(notif);
                    } catch (Exception dupEx) {
                        // 2 分钟窗口内去重键冲突直接忽略，不影响访客雷达主日志写入
                    }

                    dispatchBotAlertAsync(share.getTenantId(), "VISITOR_RADAR",
                            "【客户访客雷达】" + oppTitle, entry.getDetailText());
                }
            }
        }
    }

    public List<ShareRadarItemResponse> listRecentRadar(Long opportunityId, int limit) {
        AuthPrincipal actor = requirePrincipal();
        int cap = Math.max(1, Math.min(limit <= 0 ? 15 : limit, 50));
        boolean canSeeAll = hasPerm(actor, "biz_real_estate:governance")
                || hasPerm(actor, "biz_real_estate:manage");
        LambdaQueryWrapper<ReShareVisitLogEntity> qw = new LambdaQueryWrapper<ReShareVisitLogEntity>()
                .eq(ReShareVisitLogEntity::getTenantId, actor.tenantId())
                .orderByDesc(ReShareVisitLogEntity::getCreatedAt)
                .last("LIMIT " + cap);
        if (opportunityId != null) {
            qw.eq(ReShareVisitLogEntity::getOpportunityId, opportunityId);
        }
        if (!canSeeAll) {
            qw.eq(ReShareVisitLogEntity::getAdvisorUserId, actor.userId());
        }
        List<ReShareVisitLogEntity> logs = visitLogMapper.selectList(qw);
        Map<Long, String> oppTitles = new HashMap<>();
        Set<Long> oppIds = new HashSet<>();
        logs.forEach(l -> oppIds.add(l.getOpportunityId()));
        if (!oppIds.isEmpty()) {
            opportunityMapper.selectBatchIds(oppIds).forEach(o -> oppTitles.put(o.getId(), o.getTitle()));
        }
        var items=new ArrayList<>(logs.stream().map(l -> new ShareRadarItemResponse(
                l.getId(),
                l.getShareToken(),
                l.getOpportunityId(),
                oppTitles.getOrDefault(l.getOpportunityId(), "购房客户 #" + l.getOpportunityId()),
                l.getAdvisorUserId(),
                l.getVisitorLabel(),
                l.getEventType(),
                l.getUnitId(),
                l.getUnitLabel(),
                l.getFloorPlanName(),
                l.getStaySeconds() == null ? 0 : l.getStaySeconds(),
                l.getDetailText(),
                l.getCreatedAt()
        )).toList());
        // Read the current grant rather than copying a guest's activity into an irreversible event log.
        if (RealEstateRoleAccess.has(actor,"query")) {
            var grants=commercial.ownedFeedback(actor.tenantId(),actor.userId(),opportunityId,LocalDateTime.now());
            if (!grants.isEmpty()) {
                var owned=opportunityMapper.selectList(new LambdaQueryWrapper<ReOpportunityEntity>()
                        .eq(ReOpportunityEntity::getTenantId,actor.tenantId()).eq(ReOpportunityEntity::getOwnerUserId,actor.userId())
                        .in(ReOpportunityEntity::getId,grants.stream().map(ReShareGrantEntity::getOpportunityId).distinct().toList()));
                Map<Long,String> names=new HashMap<>();
                owned.forEach(o->names.put(o.getId(),o.getTitle()));
                for (var g:grants) {
                    var id=g.getOpportunityId();
                    if (!names.containsKey(id)) continue;
                    Map<Long,Integer> likes=new HashMap<>(),excludes=new HashMap<>();
                    var family=RealEstateSelection.family(objectMapper,List.of(g),likes,excludes);
                    var newest=family.signals().stream().findFirst().orElse(null);
                    if (newest==null) continue;
                    List<String> lines=new ArrayList<>();
                    for (var signal:family.signals()) {
                        if (!signal.receivedAt().equals(newest.receivedAt())) break;
                        List<String> facts=new ArrayList<>();
                        if (signal.revisit()) facts.add("希望复看");
                        if (!signal.note().isBlank()) facts.add("有留言");
                        if (signal.unitId()!=null && likes.containsKey(signal.unitId())) facts.add("喜欢");
                        if (signal.unitId()!=null && excludes.containsKey(signal.unitId())) facts.add("排除");
                        if (signal.opens()>0) facts.add("查看户型图 "+signal.opens()+" 次 · "+signal.seconds()+" 秒");
                        if (signal.calculations()>0) facts.add("试算月供 "+signal.calculations()+" 次");
                        if (!facts.isEmpty()) lines.add(signal.room()+" · "+String.join("、",facts));
                    }
                    if (!lines.isEmpty()) items.add(new ShareRadarItemResponse(-g.getId(),"",id,names.get(id),actor.userId(),
                            "家庭选房单","GUEST_FEEDBACK",newest.unitId(),newest.room(),null,newest.seconds(),
                            String.join(" / ",lines),newest.receivedAt()));
                }
            }
        }
        return items.stream().sorted(Comparator.comparing(ShareRadarItemResponse::createdAt).reversed()).limit(cap).toList();
    }

    // ==================== 3. 批量客户导入 & 离职一键交接 ====================

    public OpportunityBatchImportResponse batchImportOpportunities(OpportunityBatchImportRequest req) {
        AuthPrincipal actor = requirePrincipal();
        List<OpportunityBatchImportRow> rows = req.rows() == null ? List.of() : req.rows();
        if (rows.isEmpty() || rows.size() > 200) {
            throw new BizException("INVALID_IMPORT_BATCH", "单次批量导入支持 1 ~ 200 条客户记录");
        }
        boolean skipDup = !Boolean.FALSE.equals(req.skipDuplicate());
        boolean defaultToPool = Boolean.TRUE.equals(req.defaultToPool());

        int imported = 0, skipped = 0, failed = 0;
        List<OpportunityBatchImportRowResult> results = new ArrayList<>();
        for (int i = 0; i < rows.size(); i++) {
            OpportunityBatchImportRow row = rows.get(i);
            String salutation = row.customerSalutation() == null ? "" : row.customerSalutation().trim();
            if (salutation.isBlank()) {
                failed++;
                results.add(new OpportunityBatchImportRowResult(i + 1, "", "FAILED", null, null, "客户称呼不能为空"));
                continue;
            }
            String mobile = normalizePhone(row.mobile());
            try {
                if (skipDup && !mobile.isBlank()) {
                    var dups = opportunityService.findDedupCandidates(mobile);
                    if (dups != null && !dups.isEmpty()) {
                        skipped++;
                        results.add(new OpportunityBatchImportRowResult(i + 1, salutation, "SKIPPED",
                                null, null, "手机号已存在撞单记录，已自动跳过"));
                        continue;
                    }
                }
                String origin = normalizeOriginChannel(row.originChannel());
                String title = (row.title() != null && !row.title().isBlank())
                        ? row.title().trim() : (salutation + "购房计划");
                ReOpportunityCreateRequest createReq = new ReOpportunityCreateRequest(
                        null, null,
                        salutation, salutation, mobile.isBlank() ? null : mobile,
                        "WECHAT", null,
                        title,
                        "SELF_DEVELOPED", origin, "CSV_BATCH_IMPORT",
                        "PUBLIC",
                        (row.purpose() != null && !row.purpose().isBlank()) ? row.purpose().trim() : "自住改善",
                        null, "CNY",
                        row.budgetMin(), row.budgetMax(),
                        null, null, null, null,
                        null, null, false, null,
                        null,
                        (row.notes() != null && !row.notes().isBlank()) ? row.notes().trim() : null,
                        "首次电话/微信建联核实意向",
                        LocalDateTime.now().plusDays(1),
                        null, "v1.0", "ELECTRONIC",
                        null, null, null
                );
                ReOpportunityDetailResponse created = opportunityService.createOpportunity(createReq, null);
                boolean putInPool = row.toPool() != null ? row.toPool() : defaultToPool;
                if (putInPool) {
                    ReOpportunityEntity opp = opportunityMapper.selectById(created.id());
                    if (opp != null) {
                        opp.setInPool(1);
                        opp.setCurrentPoolId(resolveDefaultPoolId(actor.tenantId()));
                        opp.setUpdatedAt(LocalDateTime.now());
                        opportunityMapper.updateById(opp);
                    }
                }
                imported++;
                results.add(new OpportunityBatchImportRowResult(
                        i + 1, salutation, "IMPORTED", created.id(), created.opportunityCode(),
                        putInPool ? "已导入并投入公海抢客池" : "已导入归属当前顾问"));
            } catch (Exception ex) {
                failed++;
                results.add(new OpportunityBatchImportRowResult(
                        i + 1, salutation, "FAILED", null, null,
                        ex.getMessage() != null ? ex.getMessage() : "导入失败"));
            }
        }
        return new OpportunityBatchImportResponse(rows.size(), imported, skipped, failed, results);
    }

    @Transactional
    public HandoverLogResponse batchHandover(BatchHandoverRequest req) {
        AuthPrincipal actor = requirePrincipal();
        if (Objects.equals(req.fromUserId(), req.toUserId())) {
            throw new BizException("INVALID_HANDOVER", "转出顾问与接手顾问不能为同一人");
        }
        String fromName = resolveUserDisplayName(actor.tenantId(), req.fromUserId());
        String toName = resolveUserDisplayName(actor.tenantId(), req.toUserId());

        LambdaQueryWrapper<ReOpportunityEntity> oppQuery = new LambdaQueryWrapper<ReOpportunityEntity>()
                .eq(ReOpportunityEntity::getTenantId, actor.tenantId())
                .eq(ReOpportunityEntity::getOwnerUserId, req.fromUserId())
                .eq(ReOpportunityEntity::getDeleted, 0)
                .eq(ReOpportunityEntity::getInPool, 0);
        if (req.opportunityIds() != null && !req.opportunityIds().isEmpty()) {
            oppQuery.in(ReOpportunityEntity::getId, req.opportunityIds());
        }
        List<ReOpportunityEntity> opps = opportunityMapper.selectList(oppQuery);
        List<Long> oppIds = new ArrayList<>();
        for (ReOpportunityEntity o : opps) {
            o.setOwnerUserId(req.toUserId());
            o.setOwnerUserName(toName);
            o.setUpdatedAt(LocalDateTime.now());
            o.setUpdatedBy(actor.userId());
            opportunityMapper.updateById(o);
            oppIds.add(o.getId());
        }

        int planCount = 0;
        if (!oppIds.isEmpty()) {
            List<ReWorkPlanEntity> plans = workPlanMapper.selectList(new LambdaQueryWrapper<ReWorkPlanEntity>()
                    .eq(ReWorkPlanEntity::getTenantId, actor.tenantId())
                    .eq(ReWorkPlanEntity::getOwnerUserId, req.fromUserId())
                    .eq(ReWorkPlanEntity::getStatus, "TODO")
                    .eq(ReWorkPlanEntity::getDeleted, 0)
                    .in(ReWorkPlanEntity::getOpportunityId, oppIds));
            for (ReWorkPlanEntity p : plans) {
                p.setOwnerUserId(req.toUserId());
                p.setUpdatedAt(LocalDateTime.now());
                workPlanMapper.updateById(p);
                planCount++;
            }
        }

        int visitCount = 0;
        if (!oppIds.isEmpty()) {
            List<ReVisitAppointmentEntity> visits = visitAppointmentMapper.selectList(new LambdaQueryWrapper<ReVisitAppointmentEntity>()
                    .eq(ReVisitAppointmentEntity::getTenantId, actor.tenantId())
                    .eq(ReVisitAppointmentEntity::getOwnerUserId, req.fromUserId())
                    .eq(ReVisitAppointmentEntity::getStatus, "SCHEDULED")
                    .eq(ReVisitAppointmentEntity::getDeleted, 0)
                    .in(ReVisitAppointmentEntity::getOpportunityId, oppIds));
            for (ReVisitAppointmentEntity v : visits) {
                v.setOwnerUserId(req.toUserId());
                v.setOwnerUserName(toName);
                v.setUpdatedAt(LocalDateTime.now());
                visitAppointmentMapper.updateById(v);
                visitCount++;
            }
        }

        ReHandoverLogEntity logRow = new ReHandoverLogEntity();
        logRow.setTenantId(actor.tenantId());
        logRow.setFromUserId(req.fromUserId());
        logRow.setFromUserName(fromName);
        logRow.setToUserId(req.toUserId());
        logRow.setToUserName(toName);
        logRow.setOperatorUserId(actor.userId());
        logRow.setReason(req.reason().trim());
        logRow.setOpportunityCount(oppIds.size());
        logRow.setPlanCount(planCount);
        logRow.setVisitCount(visitCount);
        logRow.setOpportunityIdsJson(writeJson(oppIds));
        logRow.setCreatedAt(LocalDateTime.now());
        handoverLogMapper.insert(logRow);

        if (!oppIds.isEmpty()) {
            ReNotificationRouteEntity notif = new ReNotificationRouteEntity();
            notif.setTenantId(actor.tenantId());
            notif.setEventType("ASSIGNMENT_HANDOVER");
            notif.setTargetUserId(req.toUserId());
            notif.setOpportunityId(oppIds.get(0));
            notif.setBizVersion((int) ((System.currentTimeMillis() / 1000L) & 0x7FFFFFFF));
            notif.setTitle("资产交接 · 已接收 " + fromName + " 名下 " + oppIds.size() + " 位客户");
            notif.setSanitizedBody("交接原因：" + req.reason().trim() + "；同步移交待办计划 " + planCount + " 条、预约带看 " + visitCount + " 场。");
            notif.setCriticalFlag(1);
            notif.setReadFlag(0);
            notif.setEscalated(0);
            notif.setCreatedAt(LocalDateTime.now());
            try {
                notificationMapper.insert(notif);
            } catch (Exception ignored) {}
        }

        return new HandoverLogResponse(
                logRow.getId(), logRow.getFromUserId(), logRow.getFromUserName(),
                logRow.getToUserId(), logRow.getToUserName(), logRow.getOperatorUserId(),
                logRow.getReason(), logRow.getOpportunityCount(), logRow.getPlanCount(),
                logRow.getVisitCount(), logRow.getCreatedAt());
    }

    public List<HandoverLogResponse> listHandoverLogs() {
        AuthPrincipal actor = requirePrincipal();
        return handoverLogMapper.selectList(new LambdaQueryWrapper<ReHandoverLogEntity>()
                        .eq(ReHandoverLogEntity::getTenantId, actor.tenantId())
                        .orderByDesc(ReHandoverLogEntity::getCreatedAt)
                        .last("LIMIT 30"))
                .stream()
                .map(r -> new HandoverLogResponse(
                        r.getId(), r.getFromUserId(), r.getFromUserName(),
                        r.getToUserId(), r.getToUserName(), r.getOperatorUserId(),
                        r.getReason(), r.getOpportunityCount(), r.getPlanCount(),
                        r.getVisitCount(), r.getCreatedAt()))
                .toList();
    }

    // ==================== 4. 外部管道与企微/钉钉推送 ====================

    public List<IntegrationChannelResponse> listIntegrationChannels() {
        AuthPrincipal actor = requirePrincipal();
        ensureDefaultChannelsForTenant(actor.tenantId(), actor.userId());
        boolean canSeeSecret = hasPerm(actor, "biz_real_estate:manage")
                || hasPerm(actor, "biz_real_estate:governance");
        List<ReIntegrationChannelEntity> rows = channelMapper.selectList(
                new LambdaQueryWrapper<ReIntegrationChannelEntity>()
                        .eq(ReIntegrationChannelEntity::getTenantId, actor.tenantId())
                        .orderByAsc(ReIntegrationChannelEntity::getId));
        return rows.stream().map(r -> new IntegrationChannelResponse(
                r.getId(),
                r.getChannelType(),
                r.getChannelName(),
                r.getWebhookUrl(),
                canSeeSecret ? r.getWebhookSecret() : maskSecret(r.getWebhookSecret()),
                Integer.valueOf(1).equals(r.getEnabled()),
                r.getAutoAssignMode(),
                readStringList(r.getNotifyEventsJson()),
                r.getLastTriggeredAt(),
                r.getLastStatus(),
                r.getLastMessage()
        )).toList();
    }

    @Transactional
    public IntegrationChannelResponse updateIntegrationChannel(String channelType, IntegrationChannelUpdateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        String normType = channelType.trim().toUpperCase(Locale.ROOT);
        ReIntegrationChannelEntity row = channelMapper.selectOne(new LambdaQueryWrapper<ReIntegrationChannelEntity>()
                .eq(ReIntegrationChannelEntity::getTenantId, actor.tenantId())
                .eq(ReIntegrationChannelEntity::getChannelType, normType)
                .last("LIMIT 1"));
        if (row == null) {
            row = new ReIntegrationChannelEntity();
            row.setTenantId(actor.tenantId());
            row.setChannelType(normType);
            row.setChannelName(req.channelName() != null ? req.channelName().trim() : normType);
            row.setCreatedBy(actor.userId());
            row.setCreatedAt(LocalDateTime.now());
            row.setWebhookSecret("whsec_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16));
            row.setAutoAssignMode("POOL");
            row.setEnabled(1);
            channelMapper.insert(row);
        }
        if (req.channelName() != null && !req.channelName().isBlank()) row.setChannelName(req.channelName().trim());
        if (req.webhookUrl() != null) row.setWebhookUrl(req.webhookUrl().trim());
        if (req.webhookSecret() != null && !req.webhookSecret().isBlank() && !req.webhookSecret().contains("****")) {
            row.setWebhookSecret(req.webhookSecret().trim());
        }
        if (req.enabled() != null) row.setEnabled(req.enabled() ? 1 : 0);
        if (req.autoAssignMode() != null && !req.autoAssignMode().isBlank()) row.setAutoAssignMode(req.autoAssignMode().trim());
        if (req.notifyEvents() != null) row.setNotifyEventsJson(writeJson(req.notifyEvents()));
        row.setUpdatedAt(LocalDateTime.now());
        channelMapper.updateById(row);
        return listIntegrationChannels().stream()
                .filter(c -> c.channelType().equals(normType))
                .findFirst()
                .orElseThrow();
    }

    @Transactional
    public IntegrationTestResult testIntegrationChannel(String channelType) {
        AuthPrincipal actor = requirePrincipal();
        String normType = channelType.trim().toUpperCase(Locale.ROOT);
        ReIntegrationChannelEntity row = channelMapper.selectOne(new LambdaQueryWrapper<ReIntegrationChannelEntity>()
                .eq(ReIntegrationChannelEntity::getTenantId, actor.tenantId())
                .eq(ReIntegrationChannelEntity::getChannelType, normType)
                .last("LIMIT 1"));
        if (row == null) {
            throw new BizException("CHANNEL_NOT_FOUND", "未找到对应外联渠道配置");
        }
        if ("LEAD_WEBHOOK".equals(normType)) {
            String suffix = String.valueOf(1000 + new Random().nextInt(8999));
            Map<String, Object> simPayload = new LinkedHashMap<>();
            simPayload.put("name", "抖音高意向客户·陈总" + suffix.substring(2));
            simPayload.put("mobile", "1390011" + suffix);
            simPayload.put("projectName", "颐海澐颂 · 118㎡三房两卫");
            simPayload.put("budgetMin", 9500000);
            simPayload.put("budgetMax", 12500000);
            simPayload.put("notes", "抖音信息流表单留资：本周六想看三居室样板间，关注学区与首付方案");
            Map<String, Object> res = ingestLeadForTenant(actor.tenantId(), actor.userId(), "DOUYIN", simPayload);
            row.setLastTriggeredAt(LocalDateTime.now());
            row.setLastStatus("SUCCESS");
            row.setLastMessage("已模拟接收抖音线索 " + res.get("opportunityCode") + " 并自动投入公海抢客池");
            channelMapper.updateById(row);
            return new IntegrationTestResult(
                    true, normType, row.getLastMessage(),
                    (Long) res.get("opportunityId"),
                    String.valueOf(res.get("opportunityCode")));
        }

        if (row.getWebhookUrl() == null || !row.getWebhookUrl().startsWith("http")) {
            row.setLastTriggeredAt(LocalDateTime.now());
            row.setLastStatus("FAILED");
            row.setLastMessage("请先填写有效的企微/钉钉群机器人 Webhook URL (https://...)");
            channelMapper.updateById(row);
            return new IntegrationTestResult(false, normType, row.getLastMessage(), null, null);
        }
        boolean sent = sendRobotHttp(row, "【天枢房产联调测试】案场实时推送通道已连通",
                "触发人：" + actor.username() + "\n订阅事件：" + String.join(" / ", readStringList(row.getNotifyEventsJson())));
        row.setLastTriggeredAt(LocalDateTime.now());
        row.setLastStatus(sent ? "SUCCESS" : "FAILED");
        row.setLastMessage(sent ? "测试消息已推送到群机器人" : "请求机器人 Webhook 失败，请核对地址与网络策略");
        channelMapper.updateById(row);
        return new IntegrationTestResult(sent, normType, row.getLastMessage(), null, null);
    }

    @Transactional
    public Map<String, Object> receivePublicLeadWebhook(String source, String secret, Map<String, Object> payload) {
        if (secret == null || secret.isBlank()) {
            throw new BizException("UNAUTHORIZED_WEBHOOK", "缺少 webhookSecret 鉴权密钥");
        }
        ReIntegrationChannelEntity cfg;
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openSystemBypass(
                TenantAccessContext.BypassOperation.PUBLIC_PORTAL_RESOLUTION, "re-lead-webhook-resolve")) {
            cfg = channelMapper.selectOne(new LambdaQueryWrapper<ReIntegrationChannelEntity>()
                    .eq(ReIntegrationChannelEntity::getChannelType, "LEAD_WEBHOOK")
                    .eq(ReIntegrationChannelEntity::getWebhookSecret, secret.trim())
                    .eq(ReIntegrationChannelEntity::getEnabled, 1)
                    .last("LIMIT 1"));
        }
        if (cfg == null) {
            throw new BizException("UNAUTHORIZED_WEBHOOK", "线索网关密钥无效或渠道未启用");
        }
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openTenant(
                cfg.getTenantId(), "lead_webhook", 0L)) {
            Long fallbackUserId = findDefaultActorUserId(cfg.getTenantId());
            Map<String, Object> result = ingestLeadForTenant(cfg.getTenantId(), fallbackUserId, source, payload);
            cfg.setLastTriggeredAt(LocalDateTime.now());
            cfg.setLastStatus("SUCCESS");
            cfg.setLastMessage("接收外部线索[" + source + "] -> " + result.get("opportunityCode"));
            channelMapper.updateById(cfg);
            return result;
        }
    }

    private Map<String, Object> ingestLeadForTenant(Long tenantId, Long creatorUserId, String source, Map<String, Object> payload) {
        Map<String, Object> safePayload = payload == null ? Map.of() : payload;
        String name = firstNonBlank(
                str(safePayload.get("name")),
                str(safePayload.get("customerName")),
                str(safePayload.get("customerSalutation")),
                "线上留资客户");
        String mobile = normalizePhone(firstNonBlank(
                str(safePayload.get("mobile")),
                str(safePayload.get("phone")),
                str(safePayload.get("tel")),
                ""));
        String projectHint = firstNonBlank(str(safePayload.get("projectName")), str(safePayload.get("intention")), "");
        String notes = firstNonBlank(str(safePayload.get("notes")), str(safePayload.get("remark")), "外部渠道自动留资");
        BigDecimal bMin = parseBigDecimal(safePayload.get("budgetMin"));
        BigDecimal bMax = parseBigDecimal(safePayload.get("budgetMax"));
        String normSource = (source == null || source.isBlank()) ? "ONLINE_AD" : source.trim().toUpperCase(Locale.ROOT);
        String title = projectHint.isBlank() ? (name + "购房线索") : (name + " · " + projectHint);

        // 在当前租户上下文下通过 AuthContext 临时注入创建者身份以复用标准建档逻辑
        AuthPrincipal prev = AuthContext.get();
        try {
            if (prev == null) {
                AuthContext.set(new AuthPrincipal(
                        0L, tenantId, "tenant_" + tenantId, creatorUserId,
                        "lead_gateway", "线上线索网关", "TENANT_USER", "ACTIVE",
                        LocalDateTime.now().plusHours(1),
                        List.of("biz_real_estate:create", "biz_real_estate:query"),
                        List.of("real_estate"), List.of(), List.of()));
            }
            ReOpportunityCreateRequest req = new ReOpportunityCreateRequest(
                    null, null,
                    name, name, mobile.isBlank() ? null : mobile,
                    "PHONE", null,
                    title,
                    "ONLINE_AD", normalizeOriginChannel(normSource), "WEBHOOK_" + normSource,
                    "PUBLIC",
                    "线上投流留资", null, "CNY",
                    bMin, bMax, null, null, null, null,
                    null, null, false, null, null,
                    notes,
                    "30分钟内首次电联响应",
                    LocalDateTime.now().plusHours(1),
                    null, "v1.0", "ELECTRONIC",
                    null, null, null
            );
            ReOpportunityDetailResponse created = opportunityService.createOpportunity(req, null);
            ReOpportunityEntity opp = opportunityMapper.selectById(created.id());
            if (opp != null) {
                opp.setInPool(1);
                opp.setCurrentPoolId(resolveDefaultPoolId(tenantId));
                opp.setExcludedReclaimUserId(null);
                opp.setExcludedReclaimUntil(null);
                opp.setUpdatedAt(LocalDateTime.now());
                opportunityMapper.updateById(opp);
            }
            // 给租户内顾问发公海热客抢单提醒
            List<Long> advisors = commercial.leadNotificationUsers(tenantId, created.id());
            for (Long uid : advisors) {
                ReNotificationRouteEntity notif = new ReNotificationRouteEntity();
                notif.setTenantId(tenantId);
                notif.setEventType("POOL_NEW_LEAD");
                notif.setTargetUserId(uid);
                notif.setOpportunityId(created.id());
                notif.setBizVersion(1);
                notif.setTitle("公海有新客户待认领");
                notif.setSanitizedBody("请在公海查看当前可认领的客户。");
                notif.setCriticalFlag(1);
                notif.setReadFlag(0);
                notif.setEscalated(0);
                notif.setCreatedAt(LocalDateTime.now());
                notificationMapper.insert(notif);
            }
            if (!advisors.isEmpty()) {
                dispatchBotAlertAsync(tenantId, "POOL_LEAD", "公海有新客户待认领", "请登录工作台查看有权认领的客户。");
            }
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("opportunityId", created.id());
            out.put("opportunityCode", created.opportunityCode());
            out.put("title", title);
            out.put("routedTo", "PUBLIC_POOL");
            return out;
        } finally {
            if (prev == null) {
                AuthContext.clear();
            }
        }
    }

    private void dispatchBotAlertAsync(Long tenantId, String eventCode, String title, String content) {
        try {
            List<ReIntegrationChannelEntity> bots = channelMapper.selectList(
                    new LambdaQueryWrapper<ReIntegrationChannelEntity>()
                            .eq(ReIntegrationChannelEntity::getTenantId, tenantId)
                            .in(ReIntegrationChannelEntity::getChannelType, List.of("WECOM_BOT", "DINGTALK_BOT"))
                            .eq(ReIntegrationChannelEntity::getEnabled, 1));
            for (ReIntegrationChannelEntity bot : bots) {
                if (bot.getWebhookUrl() == null || !bot.getWebhookUrl().startsWith("http")) continue;
                List<String> events = readStringList(bot.getNotifyEventsJson());
                if (!events.isEmpty() && !events.contains(eventCode)) continue;
                sendRobotHttp(bot, title, content);
            }
        } catch (Exception ex) {
            log.debug("Skip robot dispatch: {}", ex.getMessage());
        }
    }

    private boolean sendRobotHttp(ReIntegrationChannelEntity bot, String title, String content) {
        try {
            String bodyJson;
            if ("DINGTALK_BOT".equalsIgnoreCase(bot.getChannelType())) {
                bodyJson = objectMapper.writeValueAsString(Map.of(
                        "msgtype", "markdown",
                        "markdown", Map.of("title", title, "text", "### " + title + "\n" + content)
                ));
            } else {
                bodyJson = objectMapper.writeValueAsString(Map.of(
                        "msgtype", "markdown",
                        "markdown", Map.of("content", "### " + title + "\n" + content)
                ));
            }
            HttpRequest httpReq = HttpRequest.newBuilder()
                    .uri(URI.create(bot.getWebhookUrl()))
                    .timeout(Duration.ofSeconds(5))
                    .header("Content-Type", "application/json; charset=UTF-8")
                    .POST(HttpRequest.BodyPublishers.ofString(bodyJson, StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> resp = HTTP_CLIENT.send(httpReq, HttpResponse.BodyHandlers.ofString());
            return resp.statusCode() >= 200 && resp.statusCode() < 300;
        } catch (Exception ex) {
            log.warn("Robot webhook post failed [{}]: {}", bot.getChannelType(), ex.getMessage());
            return false;
        }
    }

    // ==================== 辅助方法 ====================

    private boolean hasPerm(AuthPrincipal actor, String code) {
        return actor != null && actor.permissions() != null && actor.permissions().contains(code);
    }

    private AuthPrincipal requirePrincipal() {
        AuthPrincipal actor = AuthContext.get();
        if (actor == null) throw new BizException("UNAUTHORIZED", "请先登录");
        return actor;
    }

    private ReProjectEntity requireProject(Long tenantId, Long projectId) {
        ReProjectEntity p = projectMapper.selectOne(new LambdaQueryWrapper<ReProjectEntity>()
                .eq(ReProjectEntity::getTenantId, tenantId)
                .eq(ReProjectEntity::getId, projectId)
                .eq(ReProjectEntity::getDeleted, 0)
                .last("LIMIT 1"));
        if (p == null) throw new BizException("PROJECT_NOT_FOUND", "项目不存在或已归档");
        return p;
    }

    private ReProjectFloorPlanEntity requireFloorPlan(Long tenantId, Long projectId, Long id) {
        ReProjectFloorPlanEntity fp = floorPlanMapper.selectOne(new LambdaQueryWrapper<ReProjectFloorPlanEntity>()
                .eq(ReProjectFloorPlanEntity::getTenantId, tenantId)
                .eq(ReProjectFloorPlanEntity::getProjectId, projectId)
                .eq(ReProjectFloorPlanEntity::getId, id)
                .eq(ReProjectFloorPlanEntity::getDeleted, 0)
                .last("LIMIT 1"));
        if (fp == null) throw new BizException("FLOOR_PLAN_NOT_FOUND", "户型图记录不存在");
        return fp;
    }

    private void applyFloorPlanRequest(ReProjectFloorPlanEntity e, FloorPlanSaveRequest req) {
        e.setLayoutCode(req.layoutCode().trim());
        e.setLayoutName(req.layoutName().trim());
        e.setRoomStructure(req.roomStructure().trim());
        Integer bedrooms = req.bedrooms() == null ? e.getBedrooms() : req.bedrooms();
        Integer balconies = req.balconyCount() == null ? e.getBalconyCount() : req.balconyCount();
        if (bedrooms == null || bedrooms < 0 || balconies == null || balconies < 0) {
            throw new BizException("FLOOR_PLAN_REQUIRED", "请核对原图并填写卧室数和阳台数，无阳台请填写 0");
        }
        e.setBedrooms(bedrooms);
        e.setAreaSqm(req.areaSqm());
        e.setOrientation(req.orientation() != null ? req.orientation().trim() : null);
        e.setEfficiencyRate(req.efficiencyRate());
        e.setBalconyCount(balconies);
        e.setPriceMin(req.priceMin());
        e.setPriceMax(req.priceMax());
        e.setHighlightsJson(writeJson(req.highlights() == null ? List.of() : req.highlights()));
        if (req.imageUrl() != null && !req.imageUrl().isBlank()) {
            e.setImageUrl(req.imageUrl().trim());
        }
        e.setAiPitchScript(req.aiPitchScript());
        e.setIsMainLayout(Boolean.TRUE.equals(req.isMainLayout()) ? 1 : 0);
        e.setSortOrder(req.sortOrder() != null ? req.sortOrder() : 50);
    }

    private FloorPlanResponse toFloorPlanResponse(
            ReProjectFloorPlanEntity fp, String projectName, int totalUnits, List<LinkedUnitBrief> availableUnits) {
        return new FloorPlanResponse(
                fp.getId(),
                fp.getProjectId(),
                projectName,
                fp.getLayoutCode(),
                fp.getLayoutName(),
                fp.getRoomStructure(),
                fp.getBedrooms(),
                fp.getAreaSqm(),
                fp.getOrientation(),
                fp.getEfficiencyRate(),
                fp.getBalconyCount(),
                fp.getPriceMin(),
                fp.getPriceMax(),
                readStringList(fp.getHighlightsJson()),
                floorPlanImage(fp.getImageUrl()),
                fp.getAiPitchScript(),
                Integer.valueOf(1).equals(fp.getIsMainLayout()),
                fp.getSortOrder() == null ? 0 : fp.getSortOrder(),
                totalUnits,
                availableUnits.size(),
                availableUnits
        );
    }

    // V158 seeded generic drawings. Never present them as the uploaded project plan.
    private static String floorPlanImage(String url) {
        if (url == null || url.isBlank() || url.startsWith("/floor-plans/layout-")
                || url.startsWith("/static/floor-plans/layout-")) return null;
        return url;
    }

    private String buildRadarDetail(String eventType, String oppTitle, String unitLabel, String fpName, int staySec, String extra) {
        return switch (eventType) {
            case "VIEW_FLOOR_PLAN" -> oppTitle + " 放大查看了户型图" + (fpName != null ? "「" + fpName + "」" : "")
                    + (unitLabel != null ? "（关联房号 " + unitLabel + "）" : "");
            case "FAVORITE_UNIT" -> oppTitle + " 收藏了房源 " + (unitLabel != null ? unitLabel : "") + "，成交意向升温！";
            case "ASK_AI" -> oppTitle + " 查看了房源问答";
            case "DURATION_PING" -> oppTitle + " 正在深度浏览选房单" + (unitLabel != null ? "（关注 " + unitLabel + "）" : "") + "，已停留 " + staySec + " 秒";
            default -> oppTitle + " 刚刚打开了您的专属选房单" + (unitLabel != null ? "，重点关注 " + unitLabel : "");
        };
    }

    private String resolveUserDisplayName(Long tenantId, Long userId) {
        return Objects.requireNonNullElse(commercial.userDisplayName(tenantId, userId), "用户#" + userId);
    }

    private void ensureDefaultChannelsForTenant(Long tenantId, Long actorUserId) {
        Long cnt = channelMapper.selectCount(new LambdaQueryWrapper<ReIntegrationChannelEntity>()
                .eq(ReIntegrationChannelEntity::getTenantId, tenantId));
        if (cnt != null && cnt > 0) return;
        String[][] defaults = {
                {"LEAD_WEBHOOK", "抖音/小红书/落地页线索自动入公海网关", "/api/public/real-estate/leads/webhook/douyin", generateStrongSecret(), "1", "[\"POOL_LEAD\",\"AUTO_DISPATCH\"]", "READY", "已就绪，支持抖音巨量/小红书/官网表单 JSON 实时写入公海池"},
                {"WECOM_BOT", "企业微信案场实时播报机器人", "", "", "0", "[\"POOL_LEAD\",\"VISITOR_RADAR\",\"APPROVAL_PENDING\"]", "NOT_CONFIGURED", "粘贴企微群机器人 Webhook 地址后即可开启实时推送"},
                {"DINGTALK_BOT", "钉钉销售战报与预警机器人", "", "", "0", "[\"POOL_LEAD\",\"VISITOR_RADAR\"]", "NOT_CONFIGURED", "粘贴钉钉群自定义机器人 Webhook 地址即可开启实时推送"}
        };
        LocalDateTime now = LocalDateTime.now();
        for (String[] def : defaults) {
            ReIntegrationChannelEntity e = new ReIntegrationChannelEntity();
            e.setTenantId(tenantId);
            e.setChannelType(def[0]);
            e.setChannelName(def[1]);
            e.setWebhookUrl(def[2]);
            e.setWebhookSecret(def[3]);
            e.setEnabled(Integer.parseInt(def[4]));
            e.setAutoAssignMode("POOL");
            e.setNotifyEventsJson(def[5]);
            e.setLastStatus(def[6]);
            e.setLastMessage(def[7]);
            e.setCreatedBy(actorUserId);
            e.setCreatedAt(now);
            e.setUpdatedAt(now);
            try {
                channelMapper.insert(e);
            } catch (Exception ignoredDup) {
                // concurrent init safe
            }
        }
    }

    private String generateStrongSecret() {
        byte[] buf = new byte[16];
        SECURE_RANDOM.nextBytes(buf);
        StringBuilder sb = new StringBuilder("whsec_");
        for (byte b : buf) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }

    private Long resolveDefaultPoolId(Long tenantId) {
        Long id = commercial.firstPoolId(tenantId);
        if (id == null) throw new BizException("POOL_UNAVAILABLE", "当前没有可用的公海，请联系门店确认");
        return id;
    }

    private Long findDefaultActorUserId(Long tenantId) {
        Long id = commercial.firstUserId(tenantId);
        if (id == null) throw new BizException("POOL_UNAVAILABLE", "当前没有可接收线索的顾问，请联系门店确认");
        return id;
    }

    private String normalizePhone(String raw) {
        if (raw == null) return "";
        return raw.replaceAll("[^0-9]", "");
    }

    private String normalizeOriginChannel(String raw) {
        if (raw == null || raw.isBlank()) return "SELF_DEVELOPED";
        String u = raw.trim().toUpperCase(Locale.ROOT);
        if (u.contains("抖音") || u.contains("DOUYIN")) return "ONLINE_AD";
        if (u.contains("小红书") || u.contains("XHS")) return "ONLINE_AD";
        if (u.contains("贝壳") || u.contains("安居客") || u.contains("渠道") || u.contains("分销")) return "CHANNEL_AGENCY";
        if (u.contains("转介") || u.contains("老带新")) return "REFERRAL";
        if (u.contains("来访") || u.contains("自然")) return "WALK_IN";
        if (Set.of("SELF_DEVELOPED", "ONLINE_AD", "CHANNEL_AGENCY", "REFERRAL", "WALK_IN", "COMPANY_ASSIGNED").contains(u)) return u;
        return "SELF_DEVELOPED";
    }

    private String maskSecret(String s) {
        if (s == null || s.length() <= 8) return "****";
        return s.substring(0, 6) + "****" + s.substring(s.length() - 4);
    }

    private List<String> readStringList(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    private String writeJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            return "[]";
        }
    }

    private JsonNode parseLenientJson(String raw) {
        try {
            String trimmed = raw.trim();
            Matcher m = Pattern.compile("\\{[\\s\\S]*\\}").matcher(trimmed);
            if (m.find()) {
                return objectMapper.readTree(m.group());
            }
            return objectMapper.readTree(trimmed);
        } catch (Exception e) {
            return null;
        }
    }

    private BigDecimal parseBigDecimal(Object val) {
        if (val == null) return null;
        if (val instanceof Number num) return BigDecimal.valueOf(num.doubleValue());
        try {
            String s = String.valueOf(val).replaceAll("[^0-9.]", "");
            return s.isBlank() ? null : new BigDecimal(s);
        } catch (Exception e) {
            return null;
        }
    }

    private String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private String firstNonBlank(String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) return v;
        }
        return "";
    }
}
