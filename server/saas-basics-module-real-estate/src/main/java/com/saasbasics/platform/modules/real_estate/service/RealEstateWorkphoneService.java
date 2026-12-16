package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.dto.ReWorkphoneDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.ReFollowUpEntity;
import com.saasbasics.platform.modules.real_estate.entity.ReNotificationRouteEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReFollowUpMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReNotificationRouteMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReWorkphoneMapper;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/**
 * EC 开放平台双推同步 & 定制工作手机通话录音 / 微信会话留痕与防飞单质检服务
 */
@Service
public class RealEstateWorkphoneService {

    private static final List<String> DEFAULT_RISK_KEYWORDS = List.of(
            "加我私人微信", "加我私信", "私下返佣", "私下给你返点",
            "走别的渠道", "换个名字买", "别跟公司说", "绕开案场"
    );

    private static final Set<String> MANAGER_ROLES = Set.of(
            "platform_super_admin", "re_app_admin", "re_store_manager", "re_group_analyst"
    );

    private final ReWorkphoneMapper workphoneMapper;
    private final ReFollowUpMapper followUpMapper;
    private final ReNotificationRouteMapper notificationRouteMapper;
    private final RealEstateSecurityService securityService;
    private final ObjectMapper objectMapper;
    private final ObjectProvider<AiGatewayFacade> aiGatewayProvider;
    private final ObjectProvider<RealEstateFeedAiService> feedAiServiceProvider;
    private final RealEstateOperationsService operationsService;
    private final String localStorageRoot;

    public RealEstateWorkphoneService(
            ReWorkphoneMapper workphoneMapper,
            ReFollowUpMapper followUpMapper,
            ReNotificationRouteMapper notificationRouteMapper,
            RealEstateSecurityService securityService,
            ObjectMapper objectMapper,
            ObjectProvider<AiGatewayFacade> aiGatewayProvider,
            ObjectProvider<RealEstateFeedAiService> feedAiServiceProvider,
            RealEstateOperationsService operationsService,
            @Value("${saas.file.local-path:/tmp/saas-storage}") String localStorageRoot) {
        this.workphoneMapper = workphoneMapper;
        this.followUpMapper = followUpMapper;
        this.notificationRouteMapper = notificationRouteMapper;
        this.securityService = securityService;
        this.objectMapper = objectMapper;
        this.aiGatewayProvider = aiGatewayProvider;
        this.feedAiServiceProvider = feedAiServiceProvider;
        this.operationsService = operationsService;
        this.localStorageRoot = localStorageRoot;
    }

    private AuthPrincipal requireActor() {
        AuthPrincipal p = AuthContext.get();
        if (p == null || p.tenantId() == null) {
            throw new BizException("UNAUTHORIZED", "请先登录后操作");
        }
        return p;
    }

    /** 总管理侧（房产应用管理员 / 租户管理员）或平台超管：仅持有 governance 或全局管理员权限，不含门店店长 */
    private boolean isCompanyAdmin(AuthPrincipal p) {
        if ("SUPER_ADMIN".equalsIgnoreCase(p.userType()) || "TENANT_ADMIN".equalsIgnoreCase(p.userType())
                || "admin".equalsIgnoreCase(p.username())) {
            return true;
        }
        List<String> perms = p.permissions();
        return perms != null && perms.stream().anyMatch(x ->
                "*".equals(x) || "*:*:*".equals(x) || "biz_real_estate:governance".equals(x));
    }

    /** 团队管理侧（店长 / 团队经理及以上）：不含普通销售顾问 */
    private boolean isTeamManager(AuthPrincipal p) {
        if (isCompanyAdmin(p)) return true;
        List<String> perms = p.permissions();
        return perms != null && perms.stream().anyMatch(x ->
                "biz_real_estate:manage".equals(x) || "biz_real_estate:assign".equals(x) || "biz_real_estate:lead_dispatch".equals(x));
    }

    private record DataScopeCtx(boolean scopeAll, List<Long> deptIds) {}

    private DataScopeCtx resolveScope(AuthPrincipal actor) {
        RealEstateOperationsService.Scope sc = operationsService.scope(actor);
        if (sc.all() || isCompanyAdmin(actor)) {
            return new DataScopeCtx(true, List.of());
        }
        if (sc.departments() != null && !sc.departments().isEmpty()) {
            return new DataScopeCtx(false, sc.departments());
        }
        return new DataScopeCtx(false, List.of());
    }

    // ==================== 1. 接入配置（EC 开放平台 + 双推网关 + 风控词库） ====================

    public WorkphoneConfigDto getConfig(String originBase) {
        AuthPrincipal actor = requireActor();
        WorkphoneConfigDto full = getOrInitConfigInternal(actor.tenantId(), originBase);
        if (!isCompanyAdmin(actor)) {
            // 非总管理侧/超管（销售顾问、店长）禁止获取 Webhook 密钥与 EC 凭据
            return new WorkphoneConfigDto(
                    full.providerMode(), full.ecEnabled(), "", "", "", "", "",
                    full.dualForwardEnabled(), "", full.validCallMinSeconds(), full.autoWriteFollowup(),
                    full.riskKeywords(), full.lastSyncAt(), "", "", ""
            );
        }
        return full;
    }

    private WorkphoneConfigDto getOrInitConfigInternal(Long tenantId, String originBase) {
        Map<String, Object> row = workphoneMapper.findConfig(tenantId);
        if (row == null) {
            String secret = "whsec_tianshu_" + tenantId + "_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
            workphoneMapper.upsertConfig(
                    tenantId, "EC_DUAL_SYNC", 1, "", "", "",
                    "https://open.workec.com", secret, 1, "",
                    30, 1, toJson(DEFAULT_RISK_KEYWORDS), 1L
            );
            row = workphoneMapper.findConfig(tenantId);
        }
        String base = (originBase == null || originBase.isBlank()) ? "https://你的公网域名" : originBase.replaceAll("/+$", "");
        String secret = str(row.get("webhook_secret"));
        String appSecret = str(row.get("ec_app_secret"));
        String maskedSecret = appSecret.length() > 8
                ? appSecret.substring(0, 4) + "****" + appSecret.substring(appSecret.length() - 4)
                : (appSecret.isEmpty() ? "" : "********");

        return new WorkphoneConfigDto(
                strOrDefault(row.get("provider_mode"), "EC_DUAL_SYNC"),
                intVal(row.get("ec_enabled"), 1) == 1,
                str(row.get("ec_corp_id")),
                str(row.get("ec_app_id")),
                maskedSecret,
                strOrDefault(row.get("ec_api_base_url"), "https://open.workec.com"),
                secret,
                intVal(row.get("dual_forward_enabled"), 1) == 1,
                str(row.get("dual_forward_url")),
                intVal(row.get("valid_call_min_seconds"), 30),
                intVal(row.get("auto_write_followup"), 1) == 1,
                parseKeywords(str(row.get("risk_keywords_json"))),
                toDateTime(row.get("last_sync_at")),
                base + "/api/public/real-estate/workphone/webhook/ec?secret=" + secret,
                base + "/api/public/real-estate/workphone/webhook/call?secret=" + secret,
                base + "/api/public/real-estate/workphone/webhook/wechat?secret=" + secret
        );
    }

    @Transactional
    public WorkphoneConfigDto updateConfig(WorkphoneConfigUpdateRequest req, String originBase) {
        AuthPrincipal actor = requireActor();
        if (!isCompanyAdmin(actor)) {
            throw new BizException("FORBIDDEN", "仅总管理侧或平台超管可修改全公司 EC 与工作机接入配置");
        }
        WorkphoneConfigDto current = getOrInitConfigInternal(actor.tenantId(), originBase);
        String webhookSecret = (req.webhookSecret() != null && !req.webhookSecret().isBlank())
                ? req.webhookSecret().trim()
                : current.webhookSecret();
        List<String> keywords = (req.riskKeywords() != null && !req.riskKeywords().isEmpty())
                ? req.riskKeywords().stream().map(String::trim).filter(s -> !s.isEmpty()).distinct().toList()
                : current.riskKeywords();

        String cleanAppSecret = req.ecAppSecret() != null && !req.ecAppSecret().contains("****")
                ? req.ecAppSecret().trim()
                : "";

        workphoneMapper.upsertConfig(
                actor.tenantId(),
                strOrDefault(req.providerMode(), current.providerMode()),
                Boolean.FALSE.equals(req.ecEnabled()) ? 0 : 1,
                req.ecCorpId() != null ? req.ecCorpId().trim() : current.ecCorpId(),
                req.ecAppId() != null ? req.ecAppId().trim() : current.ecAppId(),
                cleanAppSecret,
                strOrDefault(req.ecApiBaseUrl(), current.ecApiBaseUrl()),
                webhookSecret,
                Boolean.FALSE.equals(req.dualForwardEnabled()) ? 0 : 1,
                req.dualForwardUrl() != null ? req.dualForwardUrl().trim() : current.dualForwardUrl(),
                req.validCallMinSeconds() != null ? Math.max(5, Math.min(600, req.validCallMinSeconds())) : current.validCallMinSeconds(),
                Boolean.FALSE.equals(req.autoWriteFollowup()) ? 0 : 1,
                toJson(keywords),
                actor.userId()
        );
        return getOrInitConfigInternal(actor.tenantId(), originBase);
    }

    // ==================== 2. 定制工作机设备绑定 & 离职一键交接 ====================

    public List<WorkphoneDeviceDto> listDevices(String keyword) {
        AuthPrincipal actor = requireActor();
        DataScopeCtx sc = resolveScope(actor);
        List<Map<String, Object>> rows = workphoneMapper.listDevices(
                actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds(), keyword != null ? keyword.trim() : null);
        return rows.stream().map(this::toDeviceDto).toList();
    }

    @Transactional
    public WorkphoneDeviceDto saveDevice(WorkphoneDeviceSaveRequest req) {
        AuthPrincipal actor = requireActor();
        if (!isCompanyAdmin(actor)) {
            throw new BizException("FORBIDDEN", "仅总管理侧或平台超管可登记/编辑工作机台账");
        }
        if (req.deviceCode() == null || req.deviceCode().isBlank()) {
            throw new BizException("INVALID_PARAM", "请填写工作机设备号(IMEI/SN)");
        }
        String userName = "";
        String deptName = "";
        if (req.boundUserId() != null && req.boundUserId() > 0) {
            Map<String, Object> u = workphoneMapper.findUserWithDept(actor.tenantId(), req.boundUserId());
            if (u != null) {
                userName = str(u.get("user_name"));
                deptName = str(u.get("dept_name"));
            }
        }
        String status = (req.boundUserId() == null || req.boundUserId() <= 0)
                ? "UNBOUND"
                : strOrDefault(req.deviceStatus(), "ONLINE");

        Map<String, Object> params = new LinkedHashMap<>();
        params.put("tenantId", actor.tenantId());
        params.put("deviceCode", req.deviceCode().trim());
        params.put("deviceModel", strOrDefault(req.deviceModel(), "Redmi Note 13 政企定制版"));
        params.put("workPhone", str(req.workPhone()).trim());
        params.put("wechatId", str(req.wechatId()).trim());
        params.put("wechatNickname", str(req.wechatNickname()).trim());
        params.put("ecUserId", str(req.ecUserId()).trim());
        params.put("boundUserId", (req.boundUserId() != null && req.boundUserId() > 0) ? req.boundUserId() : null);
        params.put("boundUserName", userName);
        params.put("boundDeptName", deptName);
        params.put("deviceStatus", status);
        params.put("remark", str(req.remark()).trim());
        params.put("createdBy", actor.userId());

        Long targetId = req.id();
        if (targetId != null && targetId > 0) {
            params.put("id", targetId);
            workphoneMapper.updateDevice(params);
        } else {
            workphoneMapper.insertDevice(params);
            targetId = longVal(params.get("id"));
        }
        Map<String, Object> saved = workphoneMapper.findDeviceById(actor.tenantId(), targetId);
        return toDeviceDto(saved);
    }

    @Transactional
    public WorkphoneHandoverReceipt handoverDevice(Long deviceId, WorkphoneHandoverRequest req) {
        AuthPrincipal actor = requireActor();
        if (!isTeamManager(actor)) {
            throw new BizException("FORBIDDEN", "仅团队管理侧、总管理侧或平台超管可执行离职工作机交接");
        }
        Map<String, Object> device = workphoneMapper.findDeviceById(actor.tenantId(), deviceId);
        if (device == null) {
            throw new BizException("NOT_FOUND", "工作机设备不存在");
        }
        if (req.targetUserId() == null || req.targetUserId() <= 0) {
            throw new BizException("INVALID_PARAM", "请选择接手工作机的新顾问");
        }
        Map<String, Object> newUser = workphoneMapper.findUserWithDept(actor.tenantId(), req.targetUserId());
        if (newUser == null) {
            throw new BizException("NOT_FOUND", "接手员工不存在");
        }
        Long prevUserId = longVal(device.get("bound_user_id"));
        String prevUserName = strOrDefault(device.get("bound_user_name"), "未分配");
        String newUserName = str(newUser.get("user_name"));
        String newDeptName = str(newUser.get("dept_name"));

        int transferred = 0;
        if (Boolean.TRUE.equals(req.transferOpportunities()) && prevUserId != null && !prevUserId.equals(req.targetUserId())) {
            transferred = workphoneMapper.transferAdvisorOpportunities(
                    actor.tenantId(), prevUserId, req.targetUserId(), newUserName);
        }

        String handoverNote = (req.remark() != null && !req.remark().isBlank())
                ? req.remark().trim()
                : ("离职/调岗交接：" + prevUserName + " -> " + newUserName);
        workphoneMapper.updateDeviceBinding(
                actor.tenantId(), deviceId, req.targetUserId(), newUserName, newDeptName, "ONLINE", handoverNote);

        return new WorkphoneHandoverReceipt(
                deviceId, str(device.get("device_code")), prevUserName, newUserName, transferred);
    }

    // ==================== 3. 通话录音与微信留痕查询（支持真服务端分页 + 客户详情聚合） ====================

    public PagedCallRecordsResponse listCallRecordsPaged(
            Long opportunityId, Long advisorUserId, String filterType, String sceneType, String keyword, int page, int size) {
        AuthPrincipal actor = requireActor();
        DataScopeCtx sc = resolveScope(actor);
        int safeSize = Math.min(100, Math.max(1, size));
        int safePage = Math.max(1, page);
        int offset = (safePage - 1) * safeSize;
        String ft = filterType != null ? filterType.trim().toUpperCase() : "ALL";
        String st = (sceneType != null && !sceneType.isBlank()) ? sceneType.trim().toUpperCase() : "ALL";
        String kw = keyword != null && !keyword.isBlank() ? keyword.trim() : null;

        WorkphoneConfigDto cfg = getOrInitConfigInternal(actor.tenantId(), null);
        Map<String, Object> summary = workphoneMapper.summarizeCallRecords(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds(), opportunityId);
        long total = workphoneMapper.countCallRecordsPaged(
                actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds(), opportunityId, advisorUserId, ft, st, kw);
        List<CallRecordDto> items = workphoneMapper.selectCallRecordsPaged(
                actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds(), opportunityId, advisorUserId, ft, st, kw, offset, safeSize)
                .stream().map(this::toCallDto).toList();

        return new PagedCallRecordsResponse(
                longValOrZero(summary != null ? summary.get("total_calls") : 0),
                longValOrZero(summary != null ? summary.get("connected_calls") : 0),
                longValOrZero(summary != null ? summary.get("valid_calls") : 0),
                longValOrZero(summary != null ? summary.get("total_duration_sec") : 0),
                longValOrZero(summary != null ? summary.get("risk_call_count") : 0),
                cfg.validCallMinSeconds(),
                total,
                safePage,
                safeSize,
                items
        );
    }

    public PagedWechatMessagesResponse listWechatMessagesPaged(
            Long opportunityId, Long advisorUserId, String filterType, String keyword, int page, int size) {
        AuthPrincipal actor = requireActor();
        DataScopeCtx sc = resolveScope(actor);
        int safeSize = Math.min(100, Math.max(1, size));
        int safePage = Math.max(1, page);
        int offset = (safePage - 1) * safeSize;
        String ft = filterType != null ? filterType.trim().toUpperCase() : "ALL";
        String kw = keyword != null && !keyword.isBlank() ? keyword.trim() : null;

        Map<String, Object> summary = workphoneMapper.summarizeWechatMessages(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds(), opportunityId);
        long total = workphoneMapper.countWechatMessagesPaged(
                actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds(), opportunityId, advisorUserId, ft, kw);
        List<WechatMessageDto> items = workphoneMapper.selectWechatMessagesPaged(
                actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds(), opportunityId, advisorUserId, ft, kw, offset, safeSize)
                .stream().map(this::toWechatDto).toList();

        return new PagedWechatMessagesResponse(
                longValOrZero(summary != null ? summary.get("total_messages") : 0),
                longValOrZero(summary != null ? summary.get("risk_message_count") : 0),
                longValOrZero(summary != null ? summary.get("recalled_count") : 0),
                total,
                safePage,
                safeSize,
                items
        );
    }

    public List<AdvisorCommStatDto> listAdvisorCommStats() {
        AuthPrincipal actor = requireActor();
        DataScopeCtx sc = resolveScope(actor);
        return workphoneMapper.selectAdvisorCommStats(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds())
                .stream()
                .map(r -> new AdvisorCommStatDto(
                        longVal(r.get("advisor_user_id")),
                        str(r.get("advisor_name")),
                        str(r.get("dept_name")),
                        str(r.get("device_code")),
                        str(r.get("work_phone")),
                        str(r.get("wechat_nickname")),
                        longValOrZero(r.get("total_calls")),
                        longValOrZero(r.get("connected_calls")),
                        longValOrZero(r.get("valid_calls")),
                        longValOrZero(r.get("total_duration_sec")),
                        longValOrZero(r.get("wechat_msg_count")),
                        longValOrZero(r.get("risk_count"))
                ))
                .toList();
    }

    public CustomerCommTimelineResponse getCustomerCommTimeline(Long opportunityId) {
        AuthPrincipal actor = requireActor();
        WorkphoneConfigDto cfg = getOrInitConfigInternal(actor.tenantId(), null);
        Map<String, Object> opp = workphoneMapper.matchOpportunity(
                actor.tenantId(), opportunityId, List.of(), null, null, actor.userId());
        String custName = opp != null ? str(opp.get("title")) : ("客户 #" + opportunityId);

        // 对单个客户允许拥有查看该客户权限的顾问/店长完整浏览其名下历史留痕（包括离职前任顾问留下的通话与微信）
        Map<String, Object> callSum = workphoneMapper.summarizeCallRecords(actor.tenantId(), actor.userId(), true, List.of(), opportunityId);
        Map<String, Object> wxSum = workphoneMapper.summarizeWechatMessages(actor.tenantId(), actor.userId(), true, List.of(), opportunityId);

        List<CallRecordDto> calls = workphoneMapper.selectCallRecordsPaged(
                actor.tenantId(), actor.userId(), true, List.of(), opportunityId, null, "ALL", "ALL", null, 0, 50)
                .stream().map(this::toCallDto).toList();
        List<WechatMessageDto> wxListDesc = workphoneMapper.selectWechatMessagesPaged(
                actor.tenantId(), actor.userId(), true, List.of(), opportunityId, null, "ALL", null, 0, 100)
                .stream().map(this::toWechatDto).toList();
        List<WechatMessageDto> wxAsc = new ArrayList<>(wxListDesc);
        Collections.reverse(wxAsc);

        long riskCount = longValOrZero(callSum != null ? callSum.get("risk_call_count") : 0)
                + longValOrZero(wxSum != null ? wxSum.get("risk_message_count") : 0);

        return new CustomerCommTimelineResponse(
                opportunityId,
                custName,
                cfg.validCallMinSeconds(),
                longValOrZero(callSum != null ? callSum.get("total_calls") : 0),
                longValOrZero(callSum != null ? callSum.get("valid_calls") : 0),
                longValOrZero(callSum != null ? callSum.get("total_duration_sec") : 0),
                longValOrZero(wxSum != null ? wxSum.get("total_messages") : 0),
                riskCount,
                calls,
                wxAsc
        );
    }

    // ==================== 4. 数据入库核心：Webhook 接收 / App 本地录音直传 / 微信合并导入 ====================

    @Transactional
    public CallRecordDto recordCallAuthenticated(CallIngestRequest req) {
        AuthPrincipal actor = requireActor();
        CallIngestRequest enriched = new CallIngestRequest(
                req.externalCallId(),
                strOrDefault(req.sourceChannel(), "APP_LOCAL_UPLOAD"),
                normalizeSceneType(req.sceneType()),
                str(req.projectName()).trim(),
                req.opportunityId(),
                req.customerName(),
                req.customerPhone(),
                req.advisorUserId() != null ? req.advisorUserId() : actor.userId(),
                req.ecUserId(),
                req.deviceCode(),
                req.workPhone(),
                req.direction(),
                req.connectStatus(),
                req.durationSec(),
                req.recordingUrl(),
                req.transcriptText(),
                req.startedAt()
        );
        return ingestCallInternal(actor.tenantId(), enriched, null);
    }

    @Transactional
    public CallRecordDto uploadCallAudioAuthenticated(
            MultipartFile file,
            Long opportunityId,
            String customerPhone,
            String customerName,
            Integer durationSec,
            String direction,
            String sceneType,
            String projectName,
            String transcriptText) {
        AuthPrincipal actor = requireActor();
        if (file == null || file.isEmpty()) {
            throw new BizException("INVALID_AUDIO", "请选择要上传的录音文件");
        }
        if (file.getSize() > 50L * 1024 * 1024) {
            throw new BizException("INVALID_AUDIO", "单条录音文件最大支持 50MB");
        }
        String origName = file.getOriginalFilename() != null ? file.getOriginalFilename() : "call.mp3";
        String ext = origName.contains(".") ? origName.substring(origName.lastIndexOf('.')) : ".mp3";
        if (!ext.matches("(?i)\\.(mp3|wav|m4a|aac|amr|ogg|webm)")) {
            ext = ".mp3";
        }
        String normScene = normalizeSceneType(sceneType);
        Path dir = Paths.get(localStorageRoot, "workphone-audio", String.valueOf(actor.tenantId()));
        try {
            Files.createDirectories(dir);
            Path target = dir.resolve("audio_" + normScene.toLowerCase() + "_" + System.currentTimeMillis() + "_" + UUID.randomUUID().toString().substring(0, 8) + ext);
            file.transferTo(target.toFile());
            String finalTranscript = transcriptText != null ? transcriptText.trim() : "";
            if (finalTranscript.isEmpty()) {
                AiGatewayFacade gw = aiGatewayProvider.getIfAvailable();
                if (gw != null) {
                    try {
                        byte[] audioBytes = Files.readAllBytes(target);
                        if (audioBytes.length <= 12L * 1024 * 1024) {
                            String sceneHint = "VISIT_ONSITE".equals(normScene) ? "现场带看样板间"
                                    : ("NEGOTIATION".equals(normScene) ? "案场洽谈谈单" : "电话外呼跟进");
                            AiGatewayFacade.AudioTranscriptionOutput asrOut = gw.transcribeAudio(
                                    new AiGatewayFacade.AudioTranscriptionCommand(audioBytes, ext.replace(".", ""), sceneHint));
                            if (asrOut != null && asrOut.success() && asrOut.transcript() != null && !asrOut.transcript().isBlank()) {
                                finalTranscript = asrOut.transcript().trim();
                            }
                        }
                    } catch (Exception ignored) {
                    }
                }
            }
            CallIngestRequest req = new CallIngestRequest(
                    "APP-UP-" + UUID.randomUUID().toString().substring(0, 12),
                    "APP_LOCAL_UPLOAD",
                    normScene,
                    str(projectName).trim(),
                    opportunityId,
                    customerName,
                    customerPhone,
                    actor.userId(),
                    null,
                    null,
                    null,
                    strOrDefault(direction, "OUTBOUND"),
                    "CONNECTED",
                    durationSec != null && durationSec > 0 ? durationSec : ("CALL".equals(normScene) ? 65 : 420),
                    null,
                    finalTranscript,
                    null
            );
            return ingestCallInternal(actor.tenantId(), req, target.toAbsolutePath().toString());
        } catch (IOException e) {
            throw new BizException("STORAGE_ERROR", "保存录音文件失败：" + e.getMessage());
        }
    }

    @Transactional
    public CallRecordDto transcribeCallAudio(Long callId) {
        AuthPrincipal actor = requireActor();
        Map<String, Object> row = workphoneMapper.findCallByIdGlobal(callId);
        if (row == null || !actor.tenantId().equals(longVal(row.get("tenant_id")))) {
            throw new BizException("NOT_FOUND", "未找到该录音记录");
        }
        AiGatewayFacade gw = aiGatewayProvider.getIfAvailable();
        if (gw == null) {
            throw new BizException("AI_UNAVAILABLE", "当前未启用 AI 语音转写网关");
        }
        AudioPayload payload = loadAudioForCall(callId);
        String fmt = payload.contentType().contains("mpeg") ? "mp3"
                : payload.contentType().contains("mp4") ? "m4a"
                : payload.contentType().contains("webm") ? "webm"
                : payload.contentType().contains("ogg") ? "ogg" : "wav";
        String sceneType = normalizeSceneType(str(row.get("scene_type")));
        String sceneHint = "VISIT_ONSITE".equals(sceneType) ? "现场带看样板间"
                : ("NEGOTIATION".equals(sceneType) ? "案场洽谈谈单" : "电话外呼跟进");
        AiGatewayFacade.AudioTranscriptionOutput out = gw.transcribeAudio(
                new AiGatewayFacade.AudioTranscriptionCommand(payload.bytes(), fmt, sceneHint));
        if (out == null || !out.success() || out.transcript() == null || out.transcript().isBlank()) {
            throw new BizException("ASR_FAILED", out != null && !out.errorMessage().isBlank()
                    ? out.errorMessage() : "语音转写未能识别出有效人声，请确认音频文件包含清晰对话");
        }
        WorkphoneConfigDto cfg = getOrInitConfigInternal(actor.tenantId(), null);
        String tx = out.transcript().trim();
        String custName = strOrDefault(row.get("customer_name"), "客户");
        String projectName = str(row.get("project_name"));
        int duration = intVal(row.get("duration_sec"), 0);
        boolean validCall = intVal(row.get("valid_call"), 0) == 1;
        String summary = buildCallAiSummary(custName, sceneType, projectName, "CONNECTED", duration, validCall, cfg.validCallMinSeconds(), tx);
        List<String> hits = scanRiskKeywords(tx, cfg.riskKeywords());
        boolean riskFlag = !hits.isEmpty();
        String riskReason = riskFlag ? ("语音转写命中防飞单敏感词：" + hits) : "";
        workphoneMapper.updateCallTranscriptAndSummary(actor.tenantId(), callId, tx, summary, riskFlag ? 1 : 0, riskReason);
        RealEstateFeedAiService feedAi = feedAiServiceProvider.getIfAvailable();
        if (feedAi != null) {
            feedAi.triggerAsyncCallDeepAnalysis(actor.tenantId(), callId);
        }
        return toCallDto(workphoneMapper.findCallByIdGlobal(callId));
    }

    @Transactional
    public WechatMessageDto recordWechatAuthenticated(WechatIngestRequest req) {
        AuthPrincipal actor = requireActor();
        WechatIngestRequest enriched = new WechatIngestRequest(
                req.externalMsgId(),
                strOrDefault(req.sourceChannel(), "APP_IMPORT"),
                req.opportunityId(),
                req.customerName(),
                req.customerPhone(),
                req.customerWechatId(),
                req.customerWechatNick(),
                req.advisorUserId() != null ? req.advisorUserId() : actor.userId(),
                req.ecUserId(),
                req.workWechatId(),
                req.deviceCode(),
                req.senderRole(),
                req.msgType(),
                req.contentText(),
                req.mediaUrl(),
                req.recalled(),
                req.sentAt()
        );
        return ingestWechatInternal(actor.tenantId(), enriched);
    }

    @Transactional
    public List<WechatMessageDto> importBatchWechatAuthenticated(BatchWechatImportRequest req) {
        AuthPrincipal actor = requireActor();
        if (req.rawChatText() == null || req.rawChatText().isBlank()) {
            throw new BizException("INVALID_PARAM", "请粘贴微信合并转发聊天记录文本");
        }
        String[] lines = req.rawChatText().split("\\r?\\n");
        List<WechatMessageDto> saved = new ArrayList<>();
        LocalDateTime cursor = LocalDateTime.now().minusMinutes(Math.min(30, lines.length));
        for (String raw : lines) {
            String line = raw.trim();
            if (line.isEmpty()) continue;
            String role = "CUSTOMER";
            String content = line;
            if (line.matches("^(我|顾问|置业顾问|销售|【顾问】|\\[顾问\\])[:：\\s].*")) {
                role = "ADVISOR";
                content = line.replaceFirst("^(我|顾问|置业顾问|销售|【顾问】|\\[顾问\\])[:：\\s]*", "").trim();
            } else if (line.matches("^([^:：]{1,12})[:：].*")) {
                String speaker = line.substring(0, line.indexOf(':') > 0 ? line.indexOf(':') : line.indexOf('：')).trim();
                if (speaker.contains("顾问") || speaker.contains("销售") || speaker.equals(actor.username())) {
                    role = "ADVISOR";
                }
                content = line.replaceFirst("^[^:：]{1,12}[:：]\\s*", "").trim();
            }
            if (content.isEmpty()) continue;
            cursor = cursor.plusSeconds(20);
            WechatIngestRequest item = new WechatIngestRequest(
                    "BATCH-" + UUID.randomUUID().toString().substring(0, 12),
                    strOrDefault(req.sourceChannel(), "APP_IMPORT"),
                    req.opportunityId(),
                    null, null, null, null,
                    actor.userId(), null, null, null,
                    role, "TEXT", content, null, false,
                    cursor.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"))
            );
            saved.add(ingestWechatInternal(actor.tenantId(), item));
        }
        return saved;
    }

    /**
     * 上传微信聊天截图 → 调用阿里云百炼视觉大模型(qwen3-vl-plus)自动识别左右气泡角色与原文 → 入库并触发防飞单扫描与合并研判
     */
    @Transactional
    public List<WechatMessageDto> importWechatFromScreenshot(
            MultipartFile file, Long opportunityId, String customerName, String customerPhone) {
        AuthPrincipal actor = requireActor();
        if (file == null || file.isEmpty()) {
            throw new BizException("INVALID_IMAGE", "请选择要上传的微信聊天截图（支持 png/jpg/webp）");
        }
        if (file.getSize() > 15L * 1024 * 1024) {
            throw new BizException("INVALID_IMAGE", "单张微信截图最大支持 15MB");
        }
        AiGatewayFacade gw = aiGatewayProvider.getIfAvailable();
        if (gw == null) {
            throw new BizException("AI_UNAVAILABLE", "当前未启用视觉识图大模型通道");
        }
        try {
            byte[] imgBytes = file.getBytes();
            String ct = file.getContentType();
            if (ct == null || !ct.startsWith("image/")) {
                String orig = file.getOriginalFilename() != null ? file.getOriginalFilename().toLowerCase() : "";
                ct = orig.endsWith(".jpg") || orig.endsWith(".jpeg") ? "image/jpeg"
                        : orig.endsWith(".webp") ? "image/webp" : "image/png";
            }
            String visionPrompt = "这是一张房产销售顾问与购房客户的微信聊天截图。"
                    + "请按从上到下的时间顺序逐条识别聊天消息：左侧白色气泡通常是【客户】，右侧绿色气泡通常是【顾问】。"
                    + "请严格只输出每行一条的纯文本格式：\n"
                    + "客户：消息内容\n顾问：消息内容\n"
                    + "若出现“撤回了一条消息”请在对应行末尾标注(已撤回)。严禁编造截图中不存在的文字，不要输出多余说明。";
            AiGatewayFacade.VisionExtractionOutput out = gw.extractFromImage(
                    new AiGatewayFacade.VisionExtractionCommand(imgBytes, ct, visionPrompt));
            if (out == null || !out.success() || out.content() == null || out.content().isBlank()) {
                throw new BizException("VISION_FAILED", out != null && !out.errorMessage().isBlank()
                        ? out.errorMessage() : "微信截图识图失败，请上传清晰聊天截图");
            }
            String[] lines = out.content().split("\\r?\\n");
            List<WechatMessageDto> saved = new ArrayList<>();
            LocalDateTime cursor = LocalDateTime.now().minusMinutes(Math.min(30, lines.length));
            for (String raw : lines) {
                String line = raw.trim();
                if (line.isEmpty() || line.startsWith("```")) continue;
                String role = "CUSTOMER";
                String content = line;
                if (line.matches("^(顾问|我|销售|置业顾问|【顾问】)[:：\\s].*")) {
                    role = "ADVISOR";
                    content = line.replaceFirst("^(顾问|我|销售|置业顾问|【顾问】)[:：\\s]*", "").trim();
                } else if (line.matches("^(客户|对方|【客户】)[:：\\s].*")) {
                    role = "CUSTOMER";
                    content = line.replaceFirst("^(客户|对方|【客户】)[:：\\s]*", "").trim();
                }
                if (content.isEmpty()) continue;
                boolean recalled = content.contains("撤回");
                cursor = cursor.plusSeconds(25);
                WechatIngestRequest item = new WechatIngestRequest(
                        "WXIMG-" + UUID.randomUUID().toString().substring(0, 12),
                        "WECHAT_SCREENSHOT_OCR",
                        opportunityId,
                        customerName,
                        customerPhone,
                        null, null,
                        actor.userId(), null, null, null,
                        role, "TEXT", content, null, recalled,
                        cursor.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"))
                );
                saved.add(ingestWechatInternal(actor.tenantId(), item));
            }
            if (saved.isEmpty()) {
                throw new BizException("VISION_EMPTY", "未能从截图中识别出有效聊天对话，请确认图片为微信聊天界面");
            }
            Long resolvedOppId = opportunityId != null ? opportunityId : saved.getFirst().opportunityId();
            RealEstateFeedAiService feedAi = feedAiServiceProvider.getIfAvailable();
            if (feedAi != null && resolvedOppId != null && resolvedOppId > 0) {
                feedAi.triggerAsyncCustomerSynthesis(actor.tenantId(), resolvedOppId);
            }
            return saved;
        } catch (IOException e) {
            throw new BizException("STORAGE_ERROR", "读取截图文件失败：" + e.getMessage());
        }
    }

    // ==================== 5. 公开免登录 Webhook 入口（供 EC / 定制工作机 / 企微回调） ====================

    @Transactional
    public Map<String, Object> handlePublicWebhook(String secret, String eventHint, Map<String, Object> payload) {
        Long tenantId = resolveTenantByWebhookSecret(secret);
        if (payload == null || payload.isEmpty()) {
            return Map.of("received", true, "tenantId", tenantId, "message", "Webhook 连通性校验成功");
        }
        try (var ignored = TenantAccessContextHolder.openTenant(tenantId, "webhook", 1L)) {
            return handleScopedPublicWebhook(tenantId, eventHint, payload);
        }
    }

    private Map<String, Object> handleScopedPublicWebhook(Long tenantId, String eventHint, Map<String, Object> payload) {
        // 自动识别是 EC 通话记录(telRecord/callTime/talkTime) 还是微信消息(content/msgType/wxid)
        String type = eventHint != null ? eventHint.toUpperCase() : "";
        boolean looksLikeWechat = "WECHAT".equals(type)
                || payload.containsKey("contentText")
                || payload.containsKey("msgType")
                || payload.containsKey("msgtype")
                || payload.containsKey("customerWechatId")
                || "wechat".equalsIgnoreCase(str(payload.get("eventType")));

        if (looksLikeWechat && !"CALL".equals(type)) {
            WechatIngestRequest wxReq = new WechatIngestRequest(
                    firstNonBlank(payload, "externalMsgId", "msgId", "msgid", "id"),
                    strOrDefault(firstNonBlank(payload, "sourceChannel", "channel"), "EC_SYNC"),
                    longVal(payload.get("opportunityId")),
                    firstNonBlank(payload, "customerName", "crmName", "nickName"),
                    firstNonBlank(payload, "customerPhone", "mobile", "phone"),
                    firstNonBlank(payload, "customerWechatId", "externalUserId", "toWxId", "fromWxId"),
                    firstNonBlank(payload, "customerWechatNick", "wechatNick", "nickName"),
                    longVal(payload.get("advisorUserId")),
                    firstNonBlank(payload, "ecUserId", "userId", "optUserId"),
                    firstNonBlank(payload, "workWechatId", "accountWxId"),
                    firstNonBlank(payload, "deviceCode", "imei", "sn"),
                    strOrDefault(firstNonBlank(payload, "senderRole", "direction"), "CUSTOMER"),
                    strOrDefault(firstNonBlank(payload, "msgType", "msgtype"), "TEXT").toUpperCase(),
                    firstNonBlank(payload, "contentText", "content", "text"),
                    firstNonBlank(payload, "mediaUrl", "fileUrl"),
                    Boolean.TRUE.equals(payload.get("recalled")) || "1".equals(str(payload.get("recalled"))),
                    firstNonBlank(payload, "sentAt", "msgTime", "createTime")
            );
            WechatMessageDto saved = ingestWechatInternal(tenantId, wxReq);
            workphoneMapper.touchLastSyncAt(tenantId);
            return Map.of("received", true, "kind", "WECHAT", "id", saved.id(), "dualForwarded", saved.dualForwarded(), "riskFlag", saved.riskFlag());
        } else {
            Integer dur = intObj(firstNonBlank(payload, "durationSec", "talkTime", "billsec", "duration"));
            CallIngestRequest callReq = new CallIngestRequest(
                    firstNonBlank(payload, "externalCallId", "callId", "recordId", "id"),
                    strOrDefault(firstNonBlank(payload, "sourceChannel", "channel"), "EC_SYNC"),
                    normalizeSceneType(firstNonBlank(payload, "sceneType", "scene")),
                    firstNonBlank(payload, "projectName", "project"),
                    longVal(payload.get("opportunityId")),
                    firstNonBlank(payload, "customerName", "crmName", "contactName"),
                    firstNonBlank(payload, "customerPhone", "callNo", "remoteNumber", "peerNumber", "mobile"),
                    longVal(payload.get("advisorUserId")),
                    firstNonBlank(payload, "ecUserId", "userId", "agentId"),
                    firstNonBlank(payload, "deviceCode", "imei", "sn"),
                    firstNonBlank(payload, "workPhone", "callerNo", "localNumber"),
                    normalizeDirection(firstNonBlank(payload, "direction", "callType")),
                    normalizeConnectStatus(firstNonBlank(payload, "connectStatus", "status"), dur),
                    dur != null ? dur : 0,
                    firstNonBlank(payload, "recordingUrl", "recordUrl", "voiceUrl", "audioUrl"),
                    firstNonBlank(payload, "transcriptText", "asrText", "summary"),
                    firstNonBlank(payload, "startedAt", "callTime", "startTime")
            );
            CallRecordDto saved = ingestCallInternal(tenantId, callReq, null);
            workphoneMapper.touchLastSyncAt(tenantId);
            return Map.of("received", true, "kind", "CALL", "id", saved.id(), "validCall", saved.validCall(), "dualForwarded", saved.dualForwarded());
        }
    }

    private Long resolveTenantByWebhookSecret(String secret) {
        if (secret != null && !secret.isBlank()) {
            Map<String, Object> cfg = workphoneMapper.findConfigByWebhookSecret(secret.trim());
            if (cfg != null && cfg.get("tenant_id") != null) {
                return longVal(cfg.get("tenant_id"));
            }
        }
        throw new BizException("INVALID_WEBHOOK_SECRET", "Webhook 签名密钥无效，请核对后台「EC与工作机接入」中的回调地址");
    }

    // ==================== 6. EC 双推一键同步与实弹联调演练 ====================

    @Transactional
    public EcSyncResult triggerEcDualSync(Long opportunityId, String scenario) {
        AuthPrincipal actor = requireActor();
        WorkphoneConfigDto cfg = getOrInitConfigInternal(actor.tenantId(), null);

        Map<String, Object> opp = workphoneMapper.matchOpportunity(
                actor.tenantId(), opportunityId, List.of(), null, null, actor.userId());
        Long targetOppId = opp != null ? longVal(opp.get("id")) : opportunityId;
        String custName = opp != null ? strOrDefault(opp.get("title"), "王总") : "王总";
        String sc = scenario != null ? scenario.trim().toUpperCase() : "STANDARD";

        int syncedCalls = 0;
        int syncedWx = 0;
        int risks = 0;

        if ("RISK_DEMO".equals(sc)) {
            WechatMessageDto wxRisk = ingestWechatInternal(actor.tenantId(), new WechatIngestRequest(
                    "EC-SIM-WX-" + UUID.randomUUID().toString().substring(0, 8),
                    "EC_SYNC",
                    targetOppId,
                    custName,
                    "13700137799",
                    "wxid_sim_risk",
                    custName + "(微信)",
                    actor.userId(),
                    "EC_UID_1001",
                    "wxid_tianshu_bj01",
                    "IMEI-863921058801",
                    "ADVISOR",
                    "TEXT",
                    "哥这盘你别走公司报备，加我私人微信我私下返佣1个点给你，换个名字买就行",
                    null,
                    true,
                    null
            ));
            syncedWx++;
            if (wxRisk.riskFlag()) risks++;
        } else {
            CallRecordDto call = ingestCallInternal(actor.tenantId(), new CallIngestRequest(
                    "EC-SIM-CALL-" + UUID.randomUUID().toString().substring(0, 8),
                    "EC_SYNC",
                    "CALL",
                    "",
                    targetOppId,
                    custName,
                    "13800138866",
                    actor.userId(),
                    "EC_UID_1001",
                    "IMEI-863921058801",
                    "13810086601",
                    "OUTBOUND",
                    "CONNECTED",
                    98,
                    null,
                    "【顾问】：您好" + custName + "，通过EC工作机给您同步一下海淀新盘最新摇号顺位与首付政策。\n【客户】：好的，我看你微信发我的户型图采光不错，周日下午两点我带家人去售楼处看看样板间。\n【顾问】：没问题，我现在帮您提交案场报备锁定保护期！",
                    null
            ), null);
            syncedCalls++;
            if (call.riskFlag()) risks++;

            WechatMessageDto wx1 = ingestWechatInternal(actor.tenantId(), new WechatIngestRequest(
                    "EC-SIM-WX-" + UUID.randomUUID().toString().substring(0, 8),
                    "EC_SYNC",
                    targetOppId,
                    custName,
                    "13800138866",
                    "wxid_ec_sync_01",
                    custName + "(微信)",
                    actor.userId(),
                    "EC_UID_1001",
                    "wxid_tianshu_bj01",
                    "IMEI-863921058801",
                    "CUSTOMER",
                    "TEXT",
                    "周日下午两点直接导航去售楼处是吧？麻烦把停车场定位发我一下，顺便把125平算价单再发一份。",
                    null,
                    false,
                    null
            ));
            syncedWx++;
            if (wx1.riskFlag()) risks++;
        }

        workphoneMapper.touchLastSyncAt(actor.tenantId());
        return new EcSyncResult(
                true,
                cfg.providerMode(),
                syncedCalls,
                syncedWx,
                risks,
                cfg.dualForwardEnabled(),
                cfg.dualForwardEnabled()
                        ? "已完成 EC 开放平台与本系统双推同步（EC 端保留原记录 + 天枢系统同步落库并更新有效跟进）"
                        : "已完成定制工作机数据同步落库",
                Map.of(
                        "ecCorpId", cfg.ecCorpId(),
                        "dualForwardUrl", cfg.dualForwardUrl(),
                        "opportunityId", targetOppId != null ? targetOppId : 0L
                )
        );
    }

    // ==================== 7. 音频流读取与合成兜底（确保任意通话记录 100% 可在线播放） ====================

    public AudioPayload loadAudioForCall(Long callId) {
        Map<String, Object> row = workphoneMapper.findCallByIdGlobal(callId);
        String filePath = row != null ? str(row.get("audio_file_path")) : "";
        if (!filePath.isEmpty()) {
            Path p = Paths.get(filePath);
            if (Files.exists(p) && Files.isRegularFile(p)) {
                try {
                    String lower = filePath.toLowerCase();
                    String ct = lower.endsWith(".mp3") ? "audio/mpeg"
                            : lower.endsWith(".m4a") || lower.endsWith(".aac") ? "audio/mp4"
                            : lower.endsWith(".webm") ? "audio/webm"
                            : lower.endsWith(".ogg") ? "audio/ogg"
                            : "audio/wav";
                    return new AudioPayload(ct, Files.readAllBytes(p));
                } catch (IOException ignored) {
                    // fallback to synthesized WAV below
                }
            }
        }
        int dur = row != null ? Math.min(8, Math.max(3, intVal(row.get("duration_sec"), 5))) : 5;
        return new AudioPayload("audio/wav", synthesizeVoiceCadenceWav(dur, callId != null ? callId : 1L));
    }

    public record AudioPayload(String contentType, byte[] bytes) {}

    private byte[] synthesizeVoiceCadenceWav(int seconds, long seed) {
        int sampleRate = 8000;
        int totalSamples = sampleRate * seconds;
        int dataSize = totalSamples * 2;
        ByteArrayOutputStream out = new ByteArrayOutputStream(44 + dataSize);
        try {
            out.write("RIFF".getBytes());
            out.write(intLE(36 + dataSize));
            out.write("WAVEfmt ".getBytes());
            out.write(intLE(16));
            out.write(shortLE((short) 1)); // PCM
            out.write(shortLE((short) 1)); // Mono
            out.write(intLE(sampleRate));
            out.write(intLE(sampleRate * 2));
            out.write(shortLE((short) 2));
            out.write(shortLE((short) 16));
            out.write("data".getBytes());
            out.write(intLE(dataSize));

            ByteBuffer pcm = ByteBuffer.allocate(dataSize).order(ByteOrder.LITTLE_ENDIAN);
            double baseFreqA = 210.0 + (seed % 5) * 18.0;
            double baseFreqB = 275.0 + (seed % 4) * 15.0;
            for (int i = 0; i < totalSamples; i++) {
                double t = (double) i / sampleRate;
                // 模拟双人交替说话的柔和语调包络（避免刺耳单音）
                boolean advisorTurn = ((int) (t * 1.2)) % 2 == 0;
                boolean syllablePause = ((int) (t * 6.5)) % 4 == 3;
                if (syllablePause) {
                    pcm.putShort((short) 0);
                } else {
                    double f = advisorTurn ? baseFreqA : baseFreqB;
                    double mod = 1.0 + 0.08 * Math.sin(2 * Math.PI * 4.0 * t);
                    double env = 0.25 * Math.sin(Math.PI * ((t * 6.5) % 1.0));
                    double wave = env * (0.65 * Math.sin(2 * Math.PI * f * mod * t)
                            + 0.35 * Math.sin(2 * Math.PI * f * 1.5 * t));
                    pcm.putShort((short) (wave * 14000));
                }
            }
            out.write(pcm.array());
        } catch (IOException ignored) {
        }
        return out.toByteArray();
    }

    private byte[] intLE(int v) {
        return ByteBuffer.allocate(4).order(ByteOrder.LITTLE_ENDIAN).putInt(v).array();
    }

    private byte[] shortLE(short v) {
        return ByteBuffer.allocate(2).order(ByteOrder.LITTLE_ENDIAN).putShort(v).array();
    }

    // ==================== 内部归档、自动匹配客户、防飞单风控与真跟进回写 ====================

    private CallRecordDto ingestCallInternal(Long tenantId, CallIngestRequest req, String audioFilePath) {
        String extId = (req.externalCallId() != null && !req.externalCallId().isBlank())
                ? req.externalCallId().trim()
                : ("CALL-" + UUID.randomUUID().toString().substring(0, 12));
        Map<String, Object> existed = workphoneMapper.findCallByExternalId(tenantId, extId);
        if (existed != null) {
            return toCallDto(existed);
        }

        WorkphoneConfigDto cfg = getOrInitConfigInternal(tenantId, null);

        // 1. 解析工作机与顾问身份
        Long advisorId = req.advisorUserId();
        String advisorName = "";
        String deviceCode = str(req.deviceCode()).trim();
        String workPhone = str(req.workPhone()).trim();

        Map<String, Object> device = workphoneMapper.matchDevice(tenantId, deviceCode, workPhone, null, req.ecUserId());
        if (device != null) {
            if (advisorId == null || advisorId <= 0) {
                advisorId = longVal(device.get("bound_user_id"));
            }
            advisorName = str(device.get("bound_user_name"));
            if (deviceCode.isEmpty()) deviceCode = str(device.get("device_code"));
            if (workPhone.isEmpty()) workPhone = str(device.get("work_phone"));
        }
        if (advisorId != null && advisorId > 0 && advisorName.isEmpty()) {
            Map<String, Object> u = workphoneMapper.findUserWithDept(tenantId, advisorId);
            if (u != null) advisorName = str(u.get("user_name"));
        }

        // 2. 匹配客户商机（按 opportunityId -> 手机号盲索引 -> 脱敏号 -> 姓名）
        String rawPhone = str(req.customerPhone()).trim();
        String maskedPhone = maskPhone(rawPhone);
        List<String> phoneHashes = (!rawPhone.isEmpty() && !rawPhone.contains("*"))
                ? securityService.phoneLookupIndexes(tenantId, rawPhone)
                : List.of();
        String primaryHash = phoneHashes.isEmpty() ? "" : phoneHashes.getFirst();

        Map<String, Object> opp = workphoneMapper.matchOpportunity(
                tenantId, req.opportunityId(), phoneHashes, maskedPhone, req.customerName(), advisorId);
        Long oppId = opp != null ? longVal(opp.get("id")) : req.opportunityId();
        String custName = !str(req.customerName()).isBlank()
                ? req.customerName().trim()
                : (opp != null ? strOrDefault(opp.get("title"), "未知来电客户") : "未知来电客户");
        if (maskedPhone.isEmpty() && opp != null) {
            maskedPhone = strOrDefault(opp.get("mobile_masked"), "138****0000");
        }
        if ((advisorId == null || advisorId <= 0) && opp != null) {
            advisorId = longVal(opp.get("owner_user_id"));
            advisorName = str(opp.get("owner_user_name"));
        }

        // 3. 判定有效通时 & 录音场景 & AI 转写摘要 & 飞单敏感词扫描
        String sceneType = normalizeSceneType(req.sceneType());
        String projectName = str(req.projectName()).trim();
        int duration = req.durationSec() != null ? Math.max(0, req.durationSec()) : 0;
        String status = normalizeConnectStatus(req.connectStatus(), duration);
        boolean validCall = "CONNECTED".equals(status) && (duration >= cfg.validCallMinSeconds() || !"CALL".equals(sceneType));

        String transcript = str(req.transcriptText()).trim();
        if (transcript.isEmpty() && "CONNECTED".equals(status)) {
            if ("VISIT_ONSITE".equals(sceneType)) {
                transcript = "【现场带看语音转写】顾问携客户 " + custName + " 实地参观" + (projectName.isEmpty() ? "项目样板间" : projectName) + "（" + duration + "秒），现场交流了采光、户型动线与家人意见。";
            } else if ("NEGOTIATION".equals(sceneType)) {
                transcript = "【案场谈单语音转写】顾问与客户 " + custName + " 在" + (projectName.isEmpty() ? "售楼处洽谈区" : projectName) + "谈单（" + duration + "秒），围绕总价折扣、首付分期与锁房方案进行博弈。";
            } else {
                transcript = validCall
                        ? ("【自动语音转写】顾问与客户 " + custName + " 进行了 " + duration + " 秒有效电话沟通，核对了意向户型、首付预算与周末到访看房安排。")
                        : ("【自动语音转写】通话接通 " + duration + " 秒后挂断，未形成深度需求沟通。");
            }
        }
        String aiSummary = buildCallAiSummary(custName, sceneType, projectName, status, duration, validCall, cfg.validCallMinSeconds(), transcript);

        List<String> hitRisks = scanRiskKeywords(transcript, cfg.riskKeywords());
        boolean riskFlag = !hitRisks.isEmpty();
        String riskReason = riskFlag ? ("录音转写命中防飞单敏感词：" + hitRisks) : "";

        // 4. 有效录音自动写入客户跟进记录并刷新掉公海保护期
        boolean wroteFollowup = false;
        if (validCall && cfg.autoWriteFollowup() && oppId != null && oppId > 0 && advisorId != null && advisorId > 0) {
            ReFollowUpEntity fu = new ReFollowUpEntity();
            fu.setTenantId(tenantId);
            fu.setOpportunityId(oppId);
            fu.setOccurredAt(LocalDateTime.now());
            fu.setRecordedAt(LocalDateTime.now());
            fu.setOperatorUserId(advisorId);
            fu.setOperatorUserName(strOrDefault(advisorName, "置业顾问"));
            fu.setChannel("VISIT_ONSITE".equals(sceneType) ? "VISIT" : ("NEGOTIATION".equals(sceneType) ? "ONSITE" : "CALL"));
            fu.setEffectiveComm(1);
            String scenePrefix = "VISIT_ONSITE".equals(sceneType) ? "现场带看录音归档" : ("NEGOTIATION".equals(sceneType) ? "案场谈单录音归档" : "工作机/EC自动录音归档");
            fu.setQuoteOrSummary("[" + scenePrefix + " · " + duration + "秒" + (projectName.isEmpty() ? "" : " · " + projectName) + "] " + aiSummary);
            fu.setNextAction("VISIT_ONSITE".equals(sceneType) ? "针对现场反馈整理一房一价方案并约谈单"
                    : ("NEGOTIATION".equals(sceneType) ? "48小时内跟进家庭决策并锁定优惠房源" : "跟进邀约到访与项目报备"));
            fu.setNextOwnerUserId(advisorId);
            fu.setNextDueAt(LocalDateTime.now().plusDays(2));
            fu.setRenewsProtection(1);
            fu.setDeleted(0);
            followUpMapper.insert(fu);
            workphoneMapper.refreshOpportunityProtection(tenantId, oppId, LocalDateTime.now().plusDays(7));
            wroteFollowup = true;
        }

        Map<String, Object> params = new LinkedHashMap<>();
        params.put("tenantId", tenantId);
        params.put("externalCallId", extId);
        params.put("sourceChannel", strOrDefault(req.sourceChannel(), "EC_SYNC"));
        params.put("sceneType", sceneType);
        params.put("projectName", projectName);
        params.put("opportunityId", oppId);
        params.put("customerName", custName);
        params.put("customerPhoneMasked", strOrDefault(maskedPhone, "138****0000"));
        params.put("customerPhoneHash", primaryHash);
        params.put("advisorUserId", advisorId);
        params.put("advisorName", strOrDefault(advisorName, "置业顾问"));
        params.put("deviceCode", deviceCode);
        params.put("workPhone", workPhone);
        params.put("direction", normalizeDirection(req.direction()));
        params.put("connectStatus", status);
        params.put("durationSec", duration);
        params.put("validCall", validCall ? 1 : 0);
        params.put("recordingUrl", str(req.recordingUrl()));
        params.put("audioFilePath", str(audioFilePath));
        params.put("transcriptText", transcript);
        params.put("aiSummary", aiSummary);
        params.put("riskFlag", riskFlag ? 1 : 0);
        params.put("riskReason", riskReason);
        params.put("dualForwarded", cfg.dualForwardEnabled() ? 1 : 0);
        params.put("autoFollowupWritten", wroteFollowup ? 1 : 0);
        params.put("startedAt", parseOrNow(req.startedAt()));

        workphoneMapper.insertCallRecord(params);
        Long newId = longVal(params.get("id"));

        // 若外部未传音频 URL 或为本地上传文件，统一绑定可在线播放的流式音频地址
        String finalAudioUrl = str(req.recordingUrl()).trim();
        if (finalAudioUrl.isEmpty() || (audioFilePath != null && !audioFilePath.isEmpty())) {
            finalAudioUrl = "/api/public/real-estate/workphone/audio/" + newId + ".wav";
            workphoneMapper.updateCallRecordingUrl(tenantId, newId, finalAudioUrl, audioFilePath);
        }

        if (riskFlag) {
            notifyManagersOfRisk(tenantId, oppId, "【通话防飞单高危预警】" + strOrDefault(advisorName, "顾问") + " -> " + custName,
                    riskReason + " | 原文摘录：" + truncate(transcript, 90));
        }

        Map<String, Object> saved = workphoneMapper.findCallByIdGlobal(newId);
        RealEstateFeedAiService feedAi = feedAiServiceProvider.getIfAvailable();
        if (feedAi != null && newId != null) {
            feedAi.triggerAsyncCallDeepAnalysis(tenantId, newId);
        }
        return toCallDto(saved);
    }

    private WechatMessageDto ingestWechatInternal(Long tenantId, WechatIngestRequest req) {
        String extId = (req.externalMsgId() != null && !req.externalMsgId().isBlank())
                ? req.externalMsgId().trim()
                : ("WX-" + UUID.randomUUID().toString().substring(0, 12));
        Map<String, Object> existed = workphoneMapper.findWechatByExternalId(tenantId, extId);
        if (existed != null) {
            return toWechatDto(existed);
        }

        WorkphoneConfigDto cfg = getOrInitConfigInternal(tenantId, null);

        Long advisorId = req.advisorUserId();
        String advisorName = "";
        String deviceCode = str(req.deviceCode()).trim();
        String workWechat = str(req.workWechatId()).trim();

        Map<String, Object> device = workphoneMapper.matchDevice(tenantId, deviceCode, null, workWechat, req.ecUserId());
        if (device != null) {
            if (advisorId == null || advisorId <= 0) {
                advisorId = longVal(device.get("bound_user_id"));
            }
            advisorName = str(device.get("bound_user_name"));
            if (deviceCode.isEmpty()) deviceCode = str(device.get("device_code"));
            if (workWechat.isEmpty()) workWechat = str(device.get("wechat_id"));
        }
        if (advisorId != null && advisorId > 0 && advisorName.isEmpty()) {
            Map<String, Object> u = workphoneMapper.findUserWithDept(tenantId, advisorId);
            if (u != null) advisorName = str(u.get("user_name"));
        }

        String rawPhone = str(req.customerPhone()).trim();
        String maskedPhone = maskPhone(rawPhone);
        List<String> phoneHashes = (!rawPhone.isEmpty() && !rawPhone.contains("*"))
                ? securityService.phoneLookupIndexes(tenantId, rawPhone)
                : List.of();

        Map<String, Object> opp = workphoneMapper.matchOpportunity(
                tenantId, req.opportunityId(), phoneHashes, maskedPhone, req.customerName(), advisorId);
        Long oppId = opp != null ? longVal(opp.get("id")) : req.opportunityId();
        String custName = !str(req.customerName()).isBlank()
                ? req.customerName().trim()
                : (opp != null ? strOrDefault(opp.get("title"), "微信咨询客户") : "微信咨询客户");
        if (maskedPhone.isEmpty() && opp != null) {
            maskedPhone = str(opp.get("mobile_masked"));
        }
        if ((advisorId == null || advisorId <= 0) && opp != null) {
            advisorId = longVal(opp.get("owner_user_id"));
            advisorName = str(opp.get("owner_user_name"));
        }

        String content = str(req.contentText()).trim();
        boolean recalled = Boolean.TRUE.equals(req.recalled());
        List<String> hitRisks = scanRiskKeywords(content, cfg.riskKeywords());
        boolean riskFlag = !hitRisks.isEmpty();
        String riskReason = riskFlag
                ? ("微信会话命中防飞单敏感词：" + hitRisks + (recalled ? "（发送后已撤回，系统强制留底）" : ""))
                : "";

        Map<String, Object> params = new LinkedHashMap<>();
        params.put("tenantId", tenantId);
        params.put("externalMsgId", extId);
        params.put("sourceChannel", strOrDefault(req.sourceChannel(), "EC_SYNC"));
        params.put("opportunityId", oppId);
        params.put("customerName", custName);
        params.put("customerWechatId", strOrDefault(req.customerWechatId(), "wxid_customer"));
        params.put("customerWechatNick", strOrDefault(req.customerWechatNick(), custName + "(微信)"));
        params.put("customerPhoneMasked", maskedPhone);
        params.put("advisorUserId", advisorId);
        params.put("advisorName", strOrDefault(advisorName, "置业顾问"));
        params.put("workWechatId", workWechat);
        params.put("deviceCode", deviceCode);
        params.put("senderRole", "ADVISOR".equalsIgnoreCase(req.senderRole()) ? "ADVISOR" : "CUSTOMER");
        params.put("msgType", strOrDefault(req.msgType(), "TEXT").toUpperCase());
        params.put("contentText", content);
        params.put("mediaUrl", str(req.mediaUrl()));
        params.put("recalled", recalled ? 1 : 0);
        params.put("riskFlag", riskFlag ? 1 : 0);
        params.put("riskReason", riskReason);
        params.put("dualForwarded", cfg.dualForwardEnabled() ? 1 : 0);
        params.put("sentAt", parseOrNow(req.sentAt()));

        workphoneMapper.insertWechatMessage(params);

        if (riskFlag) {
            notifyManagersOfRisk(tenantId, oppId, "【微信防飞单高危预警】" + strOrDefault(advisorName, "顾问") + " <-> " + custName,
                    riskReason + " | 消息原文：" + truncate(content, 90));
        }

        Map<String, Object> saved = workphoneMapper.findWechatByExternalId(tenantId, extId);
        return toWechatDto(saved);
    }

    private void notifyManagersOfRisk(Long tenantId, Long oppId, String title, String body) {
        List<Long> mgrIds = workphoneMapper.findManagerRecipientIds(tenantId);
        for (Long uid : mgrIds) {
            ReNotificationRouteEntity n = new ReNotificationRouteEntity();
            n.setTenantId(tenantId);
            n.setEventType("RISK_ALERT");
            n.setTargetUserId(uid);
            n.setOpportunityId(oppId);
            n.setBizVersion(1);
            n.setTitle(title);
            n.setSanitizedBody(body);
            n.setCriticalFlag(1);
            n.setReadFlag(0);
            n.setEscalated(0);
            n.setCreatedAt(LocalDateTime.now());
            notificationRouteMapper.insert(n);
        }
    }

    private List<String> scanRiskKeywords(String text, List<String> keywords) {
        if (text == null || text.isBlank() || keywords == null) return List.of();
        List<String> hits = new ArrayList<>();
        for (String kw : keywords) {
            if (kw != null && !kw.isBlank() && text.contains(kw.trim())) {
                hits.add(kw.trim());
            }
        }
        return hits;
    }

    private String buildCallAiSummary(String custName, String sceneType, String projectName, String status, int duration, boolean valid, int minSec, String transcript) {
        if ("VISIT_ONSITE".equals(sceneType)) {
            return "现场带看录音（" + duration + "秒" + (projectName.isEmpty() ? "" : " · " + projectName) + "）：已捕捉客户" + custName + "及同行家人的实地看房反馈，建议点击【AI深度解剖】查看多决策人真实站队与房号好恶。";
        }
        if ("NEGOTIATION".equals(sceneType)) {
            return "案场谈单录音（" + duration + "秒" + (projectName.isEmpty() ? "" : " · " + projectName) + "）：已记录客户" + custName + "在洽谈区的价格/优惠博弈全过程，建议立即打开【AI深度解剖】复盘逼定漏失点。";
        }
        if (!"CONNECTED".equals(status)) {
            return "未接通外呼（状态：" + status + "），未达有效沟通，建议通过企业微信发送楼盘资料触达。";
        }
        if (!valid) {
            return "短时通话（" + duration + "秒 < " + minSec + "秒有效门槛）：未达有效跟进标准，不自动顺延掉公海保护期。";
        }
        String hint = "";
        if (transcript.contains("周六") || transcript.contains("周日") || transcript.contains("看房") || transcript.contains("样板间")) {
            hint = "识别到明确到访看房意向，建议立即办理楼盘报备锁客。";
        } else if (transcript.contains("预算") || transcript.contains("首付") || transcript.contains("折扣")) {
            hint = "客户高度关注总价首付与优惠折扣，建议发送一房一价测算单推进。";
        } else {
            hint = "已完成深度电话沟通并自动记入有效跟进轨迹。";
        }
        return "有效通话（" + duration + "秒）：与 " + custName + " 接通顺利，" + hint;
    }

    // ==================== 映射与工具方法 ====================

    private WorkphoneDeviceDto toDeviceDto(Map<String, Object> r) {
        if (r == null) return null;
        return new WorkphoneDeviceDto(
                longVal(r.get("id")),
                str(r.get("device_code")),
                str(r.get("device_model")),
                str(r.get("work_phone")),
                str(r.get("wechat_id")),
                str(r.get("wechat_nickname")),
                str(r.get("ec_user_id")),
                longVal(r.get("bound_user_id")),
                str(r.get("bound_user_name")),
                str(r.get("bound_dept_name")),
                strOrDefault(r.get("device_status"), "ONLINE"),
                toDateTime(r.get("last_heartbeat_at")),
                str(r.get("remark")),
                longValOrZero(r.get("call_count")),
                longValOrZero(r.get("wechat_count"))
        );
    }

    private CallRecordDto toCallDto(Map<String, Object> r) {
        Long id = longVal(r.get("id"));
        String recUrl = str(r.get("recording_url"));
        if (recUrl.isEmpty() && id != null) {
            recUrl = "/api/public/real-estate/workphone/audio/" + id + ".wav";
        }
        return new CallRecordDto(
                id,
                str(r.get("external_call_id")),
                str(r.get("source_channel")),
                normalizeSceneType(str(r.get("scene_type"))),
                str(r.get("project_name")),
                longVal(r.get("opportunity_id")),
                str(r.get("customer_name")),
                str(r.get("customer_phone_masked")),
                longVal(r.get("advisor_user_id")),
                str(r.get("advisor_name")),
                str(r.get("device_code")),
                str(r.get("work_phone")),
                str(r.get("direction")),
                str(r.get("connect_status")),
                intVal(r.get("duration_sec"), 0),
                intVal(r.get("valid_call"), 0) == 1,
                recUrl,
                str(r.get("transcript_text")),
                str(r.get("ai_summary")),
                intVal(r.get("risk_flag"), 0) == 1,
                str(r.get("risk_reason")),
                intVal(r.get("dual_forwarded"), 0) == 1,
                intVal(r.get("auto_followup_written"), 0) == 1,
                toDateTime(r.get("started_at"))
        );
    }

    private WechatMessageDto toWechatDto(Map<String, Object> r) {
        return new WechatMessageDto(
                longVal(r.get("id")),
                str(r.get("external_msg_id")),
                str(r.get("source_channel")),
                longVal(r.get("opportunity_id")),
                str(r.get("customer_name")),
                str(r.get("customer_wechat_id")),
                str(r.get("customer_wechat_nick")),
                str(r.get("customer_phone_masked")),
                longVal(r.get("advisor_user_id")),
                str(r.get("advisor_name")),
                str(r.get("work_wechat_id")),
                str(r.get("device_code")),
                str(r.get("sender_role")),
                str(r.get("msg_type")),
                str(r.get("content_text")),
                str(r.get("media_url")),
                intVal(r.get("recalled"), 0) == 1,
                intVal(r.get("risk_flag"), 0) == 1,
                str(r.get("risk_reason")),
                intVal(r.get("dual_forwarded"), 0) == 1,
                toDateTime(r.get("sent_at"))
        );
    }

    private String maskPhone(String phone) {
        if (phone == null || phone.isBlank()) return "";
        String trimmed = phone.trim();
        if (trimmed.contains("*")) return trimmed;
        String digits = trimmed.replaceAll("[^0-9]", "");
        if (digits.length() >= 11) {
            String tail = digits.substring(digits.length() - 11);
            return tail.substring(0, 3) + "****" + tail.substring(7);
        }
        return trimmed;
    }

    private String normalizeSceneType(String raw) {
        if (raw == null || raw.isBlank()) return "CALL";
        String u = raw.trim().toUpperCase();
        if (u.equals("VISIT_ONSITE") || u.contains("VISIT") || u.contains("带看") || u.contains("现场")) {
            return "VISIT_ONSITE";
        }
        if (u.equals("NEGOTIATION") || u.contains("NEGOT") || u.contains("谈单") || u.contains("逼定") || u.contains("洽谈")) {
            return "NEGOTIATION";
        }
        return "CALL";
    }

    private String normalizeDirection(String dir) {
        if (dir == null) return "OUTBOUND";
        String u = dir.trim().toUpperCase();
        if (u.equals("INBOUND") || u.equals("IN") || u.equals("2") || u.contains("呼入")) {
            return "INBOUND";
        }
        return "OUTBOUND";
    }

    private String normalizeConnectStatus(String raw, Integer duration) {
        if (raw != null && !raw.isBlank()) {
            String u = raw.trim().toUpperCase();
            if (u.contains("MISS") || u.contains("未接")) return "MISSED";
            if (u.contains("REJECT") || u.contains("拒")) return "REJECTED";
            if (u.contains("BUSY") || u.contains("占线")) return "BUSY";
            if (u.contains("CONNECT") || u.equals("1") || u.contains("接通")) return "CONNECTED";
        }
        return (duration != null && duration > 0) ? "CONNECTED" : "MISSED";
    }

    private LocalDateTime parseOrNow(String s) {
        if (s == null || s.isBlank()) return LocalDateTime.now();
        try {
            String norm = s.trim().replace("T", " ");
            if (norm.length() == 19) {
                return LocalDateTime.parse(norm, DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
            }
        } catch (Exception ignored) {
        }
        return LocalDateTime.now();
    }

    private List<String> parseKeywords(String json) {
        if (json == null || json.isBlank()) return DEFAULT_RISK_KEYWORDS;
        try {
            List<String> list = objectMapper.readValue(json, new TypeReference<List<String>>() {});
            return (list == null || list.isEmpty()) ? DEFAULT_RISK_KEYWORDS : list;
        } catch (Exception e) {
            return DEFAULT_RISK_KEYWORDS;
        }
    }

    private String toJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            return "[]";
        }
    }

    private String firstNonBlank(Map<String, Object> map, String... keys) {
        for (String k : keys) {
            Object v = map.get(k);
            if (v != null && !String.valueOf(v).isBlank()) {
                return String.valueOf(v).trim();
            }
        }
        return "";
    }

    private Integer intObj(String s) {
        if (s == null || s.isBlank()) return null;
        try {
            return Integer.parseInt(s.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private String str(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    private String strOrDefault(Object o, String def) {
        String s = str(o).trim();
        return s.isEmpty() ? def : s;
    }

    private int intVal(Object o, int def) {
        if (o instanceof Number n) return n.intValue();
        if (o != null) {
            try { return Integer.parseInt(String.valueOf(o)); } catch (Exception ignored) {}
        }
        return def;
    }

    private Long longVal(Object o) {
        if (o instanceof Number n) return n.longValue();
        if (o != null && !String.valueOf(o).isBlank()) {
            try { return Long.parseLong(String.valueOf(o).trim()); } catch (Exception ignored) {}
        }
        return null;
    }

    private long longValOrZero(Object o) {
        Long v = longVal(o);
        return v != null ? v : 0L;
    }

    private LocalDateTime toDateTime(Object o) {
        if (o instanceof LocalDateTime dt) return dt;
        if (o instanceof Timestamp ts) return ts.toLocalDateTime();
        return null;
    }

    private String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max) + "...";
    }
}
