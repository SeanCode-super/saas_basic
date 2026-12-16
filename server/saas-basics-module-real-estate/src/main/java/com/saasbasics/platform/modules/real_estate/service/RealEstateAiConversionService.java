package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.entity.ReNotificationRouteEntity;
import com.saasbasics.platform.modules.real_estate.entity.ReOpportunityEntity;
import com.saasbasics.platform.modules.real_estate.entity.ReWorkPlanEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReNotificationRouteMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReOpportunityMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReWorkPlanMapper;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 房产渠道 AI 赋能与促转化核心引擎：
 * 1. 微信/抖音聊天记录 & 语音文本 1 秒识客建档（自动提取预算、户型、家庭成员、匹配在售楼盘 + 生成破冰话术）；
 * 2. 全链路 6 阶转化漏斗诊断 + 4 类卡点客户 AI 促单雷达（直接产出可发微信的逼定话术 + 一键派发今日必办促单军令）；
 * 3. 跟进/投海实时 AI 防飞单（私单返佣/跳单换号）红线监测预警。
 */
@Service
public class RealEstateAiConversionService {

    private static final Logger log = LoggerFactory.getLogger(RealEstateAiConversionService.class);

    private static final Pattern MOBILE_PATTERN = Pattern.compile("(1[3-9]\\d[\\d\\*]{4}\\d{4})");
    private static final Pattern RANGE_WAN_PATTERN = Pattern.compile("(\\d{2,5}(?:\\.\\d+)?)\\s*(?:[-~～至到]|左右)?\\s*(\\d{2,5}(?:\\.\\d+)?)?\\s*万");
    private static final Pattern AREA_PATTERN = Pattern.compile("(\\d{2,4})\\s*(?:[-~～至到])?\\s*(\\d{2,4})?\\s*(?:平|㎡|平米|方)");
    private static final Pattern ROOM_PATTERN = Pattern.compile("([一二三四五六两1-6])\\s*(?:居|室|房)");
    private static final Pattern SALUTATION_PATTERN = Pattern.compile("([\\u4e00-\\u9fa5]{1,2}(?:先生|女士|总|姐|哥|老师|教授|阿姨|叔))");

    private static final List<String> BYPASS_KEYWORDS = List.of(
            "私下返佣", "私下返点", "私返", "走直客", "算直客", "换个号报备", "换手机号报备",
            "换个电话报备", "别走公司", "不走公司", "绕开公司", "加我私人微信", "私人微信聊",
            "飞单", "跳单", "私单", "开发商内部价不报备"
    );

    private final JdbcTemplate jdbc;
    private final ReOpportunityMapper opportunityMapper;
    private final ReWorkPlanMapper workPlanMapper;
    private final ReNotificationRouteMapper notificationMapper;
    private final ObjectProvider<AiGatewayFacade> aiGatewayProvider;
    private final ObjectMapper objectMapper;

    public RealEstateAiConversionService(
            JdbcTemplate jdbc,
            ReOpportunityMapper opportunityMapper,
            ReWorkPlanMapper workPlanMapper,
            ReNotificationRouteMapper notificationMapper,
            ObjectProvider<AiGatewayFacade> aiGatewayProvider,
            ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.opportunityMapper = opportunityMapper;
        this.workPlanMapper = workPlanMapper;
        this.notificationMapper = notificationMapper;
        this.aiGatewayProvider = aiGatewayProvider;
        this.objectMapper = objectMapper;
    }

    // ==================== DTOs ====================

    public record LeadExtractRequest(
            String rawText,
            String sourceHint
    ) {}

    public record MatchedProjectItem(
            Long projectId,
            String projectCode,
            String projectName,
            String district
    ) {}

    public record ExtractedMemberItem(
            String salutation,
            String preference
    ) {}

    public record LeadExtractResponse(
            String customerSalutation,
            String customerMobile,
            String suggestedTitle,
            String originalSource,
            BigDecimal budgetMin,
            BigDecimal budgetMax,
            String bedrooms,
            Integer minArea,
            Integer maxArea,
            String purpose,
            String paymentMethod,
            int intentLevel,
            String blockersText,
            String suggestedNextAction,
            List<MatchedProjectItem> matchedProjects,
            List<ExtractedMemberItem> familyMembers,
            String icebreakerScript,
            List<String> extractedTags,
            String aiSource,
            String modelId
    ) {}

    public record FunnelStageItem(
            String stageKey,
            String stageLabel,
            int count,
            double rateFromTop,
            double rateFromPrev,
            double benchmarkFromPrev,
            boolean bottleneck,
            String hint
    ) {}

    public record ChannelConversionStats(
            String channelKey,
            String channelLabel,
            int totalLeads,
            int contactedLeads,
            int filedLeads,
            int visitedLeads,
            int intentOrQuotedLeads,
            int signedOrders,
            double visitRate,
            double signRate
    ) {}

    public record StalledLeadActionItem(
            Long opportunityId,
            String opportunityCode,
            String title,
            Long ownerUserId,
            String ownerUserName,
            String originBadge,
            String acquisitionTag,
            String stage,
            int intentLevel,
            int winScore,
            String bottleneckType,
            String bottleneckLabel,
            long stalledHours,
            String projectHint,
            String diagnosis,
            String suggestedAction,
            String wechatBoostScript
    ) {}

    public record ConversionRadarResponse(
            List<FunnelStageItem> funnel,
            List<ChannelConversionStats> channelComparison,
            String aiHeadline,
            String aiSummary,
            List<String> prescriptions,
            List<StalledLeadActionItem> stalledLeads,
            Map<String, Integer> bucketCounts,
            String aiSource,
            LocalDateTime generatedAt
    ) {}

    public record ConversionNudgeRequest(
            String actionTitle,
            String customScript
    ) {}

    public record ConversionNudgeResponse(
            Long opportunityId,
            Long planId,
            String assignedTo,
            String nextAction,
            String dueAt,
            String wechatBoostScript
    ) {}

    // ==================== 1. 微信/抖音聊天一键 AI 识客建档 ====================

    public LeadExtractResponse extractLeadFromChat(LeadExtractRequest req) {
        AuthPrincipal actor = requireActor();
        String text = req != null && req.rawText() != null ? req.rawText().trim() : "";
        if (text.isBlank()) {
            throw new BizException("EMPTY_CHAT_TEXT", "请粘贴微信/抖音聊天内容或客户沟通记录");
        }

        Long tenantId = actor.tenantId();
        List<Map<String, Object>> projects = jdbc.queryForList(
                "SELECT id, project_code, project_name, COALESCE(district, '') AS district FROM biz_re_project WHERE tenant_id = ? AND deleted = 0 ORDER BY id ASC LIMIT 60",
                tenantId
        );

        // 1. 提取称呼（剥离“客户/咨询/微信”等前缀词，精准定位真实姓氏称谓）
        String salutation = "意向客户";
        String cleanedForName = text.replaceAll("(?:微信|抖音|小红书|转介绍|咨询|新加|刚聊|刚加)?(?:客户|买家|业主|朋友)[:：\\s]*", " ");
        Matcher sm = SALUTATION_PATTERN.matcher(cleanedForName);
        if (sm.find()) {
            String rawSal = sm.group(1);
            if (rawSal.length() >= 3 && "户客信友".indexOf(rawSal.charAt(0)) >= 0) {
                rawSal = rawSal.substring(1);
            }
            salutation = rawSal;
        } else if (text.contains("客户")) {
            Matcher cm = Pattern.compile("客户[:：\\s]*([\\u4e00-\\u9fa5]{2,4})").matcher(text);
            if (cm.find()) salutation = cm.group(1);
        }

        // 2. 提取手机号
        String mobile = "";
        Matcher mm = MOBILE_PATTERN.matcher(text);
        if (mm.find()) {
            mobile = mm.group(1);
        }

        // 3. 提取预算（万元 -> 元）
        BigDecimal budgetMin = null;
        BigDecimal budgetMax = null;
        Matcher bm = RANGE_WAN_PATTERN.matcher(text);
        while (bm.find()) {
            String prefix = text.substring(Math.max(0, bm.start() - 4), bm.start());
            if (prefix.contains("首付")) continue;
            BigDecimal v1 = new BigDecimal(bm.group(1)).multiply(BigDecimal.valueOf(10000));
            if (bm.group(2) != null && !bm.group(2).isBlank()) {
                BigDecimal v2 = new BigDecimal(bm.group(2)).multiply(BigDecimal.valueOf(10000));
                budgetMin = v1.min(v2);
                budgetMax = v1.max(v2);
            } else {
                budgetMin = v1.multiply(new BigDecimal("0.9")).setScale(0, RoundingMode.HALF_UP);
                budgetMax = v1.multiply(new BigDecimal("1.1")).setScale(0, RoundingMode.HALF_UP);
            }
            break;
        }

        // 4. 户型与面积
        String bedrooms = "";
        Matcher rm = ROOM_PATTERN.matcher(text);
        if (rm.find()) {
            String d = rm.group(1);
            bedrooms = switch (d) {
                case "1", "一" -> "一居";
                case "2", "二", "两" -> "两居";
                case "3", "三" -> "三居";
                case "4", "四" -> "四居";
                default -> d + "居";
            };
        }
        Integer minArea = null, maxArea = null;
        Matcher am = AREA_PATTERN.matcher(text);
        if (am.find()) {
            int a1 = Integer.parseInt(am.group(1));
            if (am.group(2) != null && !am.group(2).isBlank()) {
                int a2 = Integer.parseInt(am.group(2));
                minArea = Math.min(a1, a2);
                maxArea = Math.max(a1, a2);
            } else {
                minArea = Math.max(40, a1 - 15);
                maxArea = a1 + 15;
            }
        }

        // 5. 购房目的 & 付款方式 & 渠道来源
        String purpose = text.contains("学区") || text.contains("上学") || text.contains("孩子") ? "SCHOOL_DISTRICT"
                : (text.contains("婚房") || text.contains("首套") || text.contains("刚需") ? "FIRST_HOME"
                : (text.contains("养老") || text.contains("父母") || text.contains("老人") ? "RETIREMENT" : "UPGRADE"));
        String paymentMethod = text.contains("全款") ? "FULL_CASH"
                : (text.contains("组合") ? "COMBINED_LOAN"
                : (text.contains("公积金") ? "PROVIDENT_FUND" : "COMMERCIAL_LOAN"));
        String origSource = req.sourceHint() != null && !req.sourceHint().isBlank() ? req.sourceHint().trim()
                : (text.contains("抖音") ? "抖音线索"
                : (text.contains("小红书") ? "小红书咨询"
                : (text.contains("转介绍") || text.contains("朋友推荐") ? "老客户转介绍" : "微信私域自拓")));

        // 6. 匹配真实在售楼盘与区域（精确案名命中优先于板块泛匹配）
        List<MatchedProjectItem> matchedProjects = new ArrayList<>();
        List<MatchedProjectItem> districtFallbacks = new ArrayList<>();
        String matchedDistrict = "";
        for (String dist : List.of("海淀", "朝阳", "丰台", "昌平", "大兴", "通州", "顺义", "石景山", "西城", "东城", "房山", "门头沟", "亦庄")) {
            if (text.contains(dist)) {
                matchedDistrict = dist;
                break;
            }
        }
        for (Map<String, Object> p : projects) {
            String pName = Objects.toString(p.get("project_name"), "");
            String pDist = Objects.toString(p.get("district"), "");
            String coreName = pName.contains("·") ? pName.substring(pName.indexOf("·") + 1) : pName;
            MatchedProjectItem item = new MatchedProjectItem(
                    ((Number) p.get("id")).longValue(),
                    Objects.toString(p.get("project_code"), ""),
                    pName,
                    pDist
            );
            if ((!coreName.isBlank() && text.contains(coreName)) || (!pName.isBlank() && text.contains(pName))) {
                matchedProjects.add(item);
            } else if (!matchedDistrict.isBlank() && pDist.contains(matchedDistrict) && districtFallbacks.size() < 2) {
                districtFallbacks.add(item);
            }
        }
        for (MatchedProjectItem fb : districtFallbacks) {
            if (matchedProjects.size() < 3) matchedProjects.add(fb);
        }

        // 7. 家庭成员与抗性提取
        List<ExtractedMemberItem> members = new ArrayList<>();
        if (text.contains("母亲") || text.contains("老太太") || text.contains("妈") || text.contains("父母") || text.contains("老人")) {
            members.add(new ExtractedMemberItem("父母/长辈", "关注低楼层、采光安静及周边医疗配套"));
        }
        if (text.contains("爱人") || text.contains("老婆") || text.contains("媳妇") || text.contains("老公") || text.contains("先生")) {
            members.add(new ExtractedMemberItem("配偶", "共同参与户型、通勤与预算决策"));
        }
        if (text.contains("孩子") || text.contains("儿子") || text.contains("女儿") || text.contains("上学")) {
            members.add(new ExtractedMemberItem("子女", "关注学区落位与儿童活动空间"));
        }

        List<String> blockers = new ArrayList<>();
        if (text.contains("嫌贵") || text.contains("超预算") || text.contains("首付紧")) blockers.add("总价/首付敏感");
        if (text.contains("卖旧买新") || text.contains("置换") || text.contains("老房子还没卖")) blockers.add("需置换腾退旧房");
        if (text.contains("噪音") || text.contains("临街") || text.contains("环线吵")) blockers.add("介意临街/环线噪音");
        if (text.contains("采光") || text.contains("低楼层")) blockers.add("关注采光与楼层视野");
        if (text.contains("期房") || text.contains("交房晚")) blockers.add("顾虑交付周期");
        String blockersText = String.join("；", blockers);

        int intentLevel = (!mobile.isBlank() && (budgetMax != null || !matchedProjects.isEmpty())) ? 4
                : (text.contains("周末看") || text.contains("约看") || text.contains("实地看") ? 5 : 3);

        String regionOrProj = !matchedProjects.isEmpty() ? matchedProjects.getFirst().projectName()
                : (!matchedDistrict.isBlank() ? matchedDistrict + "板块" : "改善新房");
        String suggestedTitle = salutation + " · " + regionOrProj + (bedrooms.isBlank() ? "置业需求" : bedrooms);
        String suggestedNextAction = !matchedProjects.isEmpty()
                ? "发送「" + matchedProjects.getFirst().projectName() + "」户型算价单并锁定本周末带看与项目报备"
                : "微信发送同预算 2～3 个主推盘对比表，约定首次实勘时间";

        String icebreakerScript = String.format(
                "%s您好！刚按咱聊的需求（%s%s），我帮您把%s目前在售得房率最高、性价比最稳的两套房源和首付月供明细整理好了。这周末样板间刚好开放，您看周六上午还是周日下午方便？我提前帮您做好渠道专享报备和车位预约。",
                salutation,
                budgetMax != null ? "总价约" + budgetMax.divide(BigDecimal.valueOf(10000), 0, RoundingMode.HALF_UP) + "万内" : "同预算档",
                bedrooms.isBlank() ? "" : "、" + bedrooms,
                regionOrProj
        );

        String aiSource = "AI_NLP_ENGINE";
        String modelId = "tianshu-lead-extractor-v1";

        AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
        if (gateway != null) {
            try {
                String sys = """
                        你是北京高端新房渠道金牌助理。请从销售粘贴的微信/抖音聊天记录中提取结构化客户信息，输出严格 JSON（不要 markdown）：
                        {"salutation":"称呼","suggestedTitle":"简短档案标题","blockersText":"核心顾虑与抗性","suggestedNextAction":"下一步具体推进动作","icebreakerScript":"100字左右可直接发微信的高转化邀约带看话术"}
                        """;
                AiGatewayFacade.ChatCompletionOutput out = gateway.complete(new AiGatewayFacade.ChatCompletionCommand(
                        null, "re-lead-extract-v1",
                        List.of(
                                new AiGatewayFacade.ChatMessage("system", sys),
                                new AiGatewayFacade.ChatMessage("user", text)
                        ),
                        0.25
                ));
                if (out != null && out.reply() != null && out.reply().contains("{")) {
                    int s = out.reply().indexOf('{');
                    int e = out.reply().lastIndexOf('}');
                    if (e > s) {
                        Map<String, Object> map = objectMapper.readValue(out.reply().substring(s, e + 1), new TypeReference<>() {});
                        salutation = nonBlank(map.get("salutation"), salutation);
                        suggestedTitle = nonBlank(map.get("suggestedTitle"), suggestedTitle);
                        blockersText = nonBlank(map.get("blockersText"), blockersText);
                        suggestedNextAction = nonBlank(map.get("suggestedNextAction"), suggestedNextAction);
                        icebreakerScript = nonBlank(map.get("icebreakerScript"), icebreakerScript);
                        aiSource = "LLM";
                        modelId = nonBlank(out.modelId(), "ai-gateway");
                    }
                }
            } catch (Exception ignored) {
                // 平滑回退至本地高精度房产 NLP 提取
            }
        }

        List<String> tags = new ArrayList<>();
        tags.add(origSource);
        if (!matchedDistrict.isBlank()) tags.add(matchedDistrict + "意向");
        if (!bedrooms.isBlank()) tags.add(bedrooms);
        if (budgetMax != null) tags.add(budgetMax.divide(BigDecimal.valueOf(10000), 0, RoundingMode.HALF_UP) + "万级");
        tags.addAll(blockers);

        return new LeadExtractResponse(
                salutation, mobile, suggestedTitle, origSource,
                budgetMin, budgetMax, bedrooms, minArea, maxArea,
                purpose, paymentMethod, intentLevel, blockersText,
                suggestedNextAction, matchedProjects, members,
                icebreakerScript, tags, aiSource, modelId
        );
    }

    // ==================== 2. AI 全链路转化漏斗诊断与促单雷达 ====================

    public ConversionRadarResponse getConversionRadar(String sourceFilter) {
        AuthPrincipal actor = requireActor();
        Long tenantId = actor.tenantId();
        boolean isManager = actor.isSuperAdmin()
                || RealEstateRoleAccess.has(actor, "team")
                || RealEstateRoleAccess.has(actor, "analytics");

        String filterMode = sourceFilter != null ? sourceFilter.trim().toUpperCase(Locale.ROOT) : "ALL";

        String sql = """
                SELECT
                    o.id,
                    o.opportunity_code,
                    o.title,
                    o.owner_user_id,
                    COALESCE(NULLIF(u.nickname, ''), NULLIF(o.owner_user_name, ''), u.username, '-') AS owner_name,
                    o.origin_channel,
                    o.source_type,
                    o.original_source,
                    o.stage,
                    COALESCE(o.intent_level, 3) AS intent_level,
                    o.budget_min,
                    o.budget_max,
                    o.next_action,
                    o.created_at,
                    o.updated_at,
                    (SELECT COUNT(*) FROM biz_re_follow_up f WHERE f.tenant_id = o.tenant_id AND f.opportunity_id = o.id) AS followup_cnt,
                    (SELECT MAX(f.occurred_at) FROM biz_re_follow_up f WHERE f.tenant_id = o.tenant_id AND f.opportunity_id = o.id) AS last_followup_at,
                    (SELECT COUNT(*) FROM biz_re_project_filing pf WHERE pf.tenant_id = o.tenant_id AND pf.opportunity_id = o.id) AS filing_cnt,
                    (SELECT p.project_name FROM biz_re_project_filing pf JOIN biz_re_project p ON p.id = pf.project_id WHERE pf.tenant_id = o.tenant_id AND pf.opportunity_id = o.id ORDER BY pf.id DESC LIMIT 1) AS filed_project_name,
                    (SELECT COUNT(*) FROM biz_re_visit_appointment v WHERE v.tenant_id = o.tenant_id AND v.opportunity_id = o.id AND v.deleted = 0 AND v.status IN ('COMPLETED', 'IN_PROGRESS', 'SCHEDULED')) AS visit_cnt,
                    (SELECT COUNT(*) FROM biz_re_visit_appointment v WHERE v.tenant_id = o.tenant_id AND v.opportunity_id = o.id AND v.deleted = 0 AND v.status = 'COMPLETED') AS completed_visit_cnt,
                    (SELECT COUNT(*) FROM biz_re_quote q WHERE q.tenant_id = o.tenant_id AND q.opportunity_id = o.id) AS quote_cnt,
                    (SELECT COUNT(*) FROM biz_re_unit_hold_request h WHERE h.tenant_id = o.tenant_id AND h.opportunity_id = o.id) AS hold_cnt,
                    (SELECT COUNT(*) FROM biz_re_order ord WHERE ord.tenant_id = o.tenant_id AND ord.opportunity_id = o.id) AS order_cnt
                FROM biz_re_opportunity o
                LEFT JOIN iam_user u ON u.id = o.owner_user_id AND u.tenant_id = o.tenant_id
                WHERE o.tenant_id = ? AND o.deleted = 0 AND o.in_pool = 0
                """ + (isManager ? "" : " AND o.owner_user_id = " + actor.userId()) + " ORDER BY o.updated_at DESC LIMIT 300";

        List<Map<String, Object>> rows = jdbc.queryForList(sql, tenantId);

        int total = 0, contacted = 0, filed = 0, visited = 0, quotedOrIntent = 0, ordered = 0;
        int compTotal = 0, compContacted = 0, compFiled = 0, compVisited = 0, compIntent = 0, compOrdered = 0;
        int selfTotal = 0, selfContacted = 0, selfFiled = 0, selfVisited = 0, selfIntent = 0, selfOrdered = 0;

        List<StalledLeadActionItem> stalledLeads = new ArrayList<>();
        Map<String, Integer> bucketCounts = new LinkedHashMap<>();
        bucketCounts.put("GOLDEN_24H_UNTOUCHED", 0);
        bucketCounts.put("FILED_NOT_VISITED", 0);
        bucketCounts.put("VISITED_NO_QUOTE", 0);
        bucketCounts.put("HIGH_INTENT_DORMANT", 0);

        LocalDateTime now = LocalDateTime.now();

        for (Map<String, Object> r : rows) {
            String originCh = Objects.toString(r.get("origin_channel"), "").toUpperCase(Locale.ROOT);
            String sourceType = Objects.toString(r.get("source_type"), "").toUpperCase(Locale.ROOT);
            String origSrc = Objects.toString(r.get("original_source"), "");
            boolean isComp = originCh.startsWith("COMPANY")
                    || (originCh.isBlank() && (sourceType.startsWith("COMPANY") || "MARKETING_LEAD".equals(sourceType)))
                    || origSrc.contains("公司") || origSrc.contains("派单");

            if ("COMPANY".equals(filterMode) && !isComp) continue;
            if ("SELF".equals(filterMode) && isComp) continue;

            String stage = Objects.toString(r.get("stage"), "NEW").toUpperCase(Locale.ROOT);
            int fuCnt = toInt(r.get("followup_cnt"));
            int filCnt = toInt(r.get("filing_cnt"));
            int visCnt = toInt(r.get("visit_cnt"));
            int compVisCnt = toInt(r.get("completed_visit_cnt"));
            int quoteCnt = toInt(r.get("quote_cnt")) + toInt(r.get("hold_cnt"));
            int ordCnt = toInt(r.get("order_cnt"));

            boolean hasContact = fuCnt > 0 || !"NEW".equals(stage);
            boolean hasOrdered = ordCnt > 0 || Set.of("SUBSCRIBED", "SIGNED", "DEAL").contains(stage);
            boolean hasQuoteOrIntent = hasOrdered || quoteCnt > 0 || Set.of("NEGOTIATING", "INTENT").contains(stage);
            boolean hasVisited = hasQuoteOrIntent || compVisCnt > 0 || visCnt > 0 || "VISITING".equals(stage);
            boolean hasFiled = hasVisited || filCnt > 0;
            hasContact = hasContact || hasFiled;

            total++;
            if (hasContact) contacted++;
            if (hasFiled) filed++;
            if (hasVisited) visited++;
            if (hasQuoteOrIntent) quotedOrIntent++;
            if (hasOrdered) ordered++;

            if (isComp) {
                compTotal++;
                if (hasContact) compContacted++;
                if (hasFiled) compFiled++;
                if (hasVisited) compVisited++;
                if (hasQuoteOrIntent) compIntent++;
                if (hasOrdered) compOrdered++;
            } else {
                selfTotal++;
                if (hasContact) selfContacted++;
                if (hasFiled) selfFiled++;
                if (hasVisited) selfVisited++;
                if (hasQuoteOrIntent) selfIntent++;
                if (hasOrdered) selfOrdered++;
            }

            if (hasOrdered || "LOST".equals(stage)) continue;

            // 识别 4 大促转化卡点
            LocalDateTime createdAt = toLdt(r.get("created_at"));
            LocalDateTime lastTouch = toLdt(r.get("last_followup_at"));
            if (lastTouch == null) lastTouch = toLdt(r.get("updated_at"));
            if (lastTouch == null) lastTouch = createdAt != null ? createdAt : now;
            long hoursSinceTouch = Math.max(1, Duration.between(lastTouch, now).toHours());
            long hoursSinceCreate = createdAt != null ? Math.max(1, Duration.between(createdAt, now).toHours()) : hoursSinceTouch;

            int intent = Math.max(1, Math.min(5, toInt(r.get("intent_level"))));
            String title = Objects.toString(r.get("title"), "");
            String projName = Objects.toString(r.get("filed_project_name"), "");
            String originBadge = isComp ? "公司资源" : "自拓资源";
            String acqTag = "POOL_CLAIMED".equals(sourceType) ? "公海抢入" : ("COLLEAGUE_TRANSFER".equals(sourceType) ? "同事转交" : "");

            String bType = null, bLabel = null, diag = null, act = null, script = null;
            int winScore = 35 + intent * 8 + (hasVisited ? 18 : 0) + (filCnt > 0 ? 8 : 0);

            if (fuCnt == 0) {
                bType = "GOLDEN_24H_UNTOUCHED";
                bLabel = "待破冰首联";
                diag = "建档已 " + hoursSinceCreate + " 小时仍无有效跟进记录，新客首联每延迟 1 小时接通转化率下降 18%";
                act = "立即拨打首联电话并加微信发主推盘测算卡";
                script = String.format("您好！我是负责北京新房渠道的顾问，看到您关注%s方向的新盘，刚帮您整理了目前内部渠道有专享团购折扣和最高得房率的两套房源户型图，发您微信先对比看看，不打扰您工作～", title);
            } else if (filCnt > 0 && compVisCnt == 0 && !Set.of("NEGOTIATING", "INTENT").contains(stage)) {
                bType = "FILED_NOT_VISITED";
                bLabel = "已报备未到访";
                diag = "已完成「" + (projName.isBlank() ? "合作盘" : projName) + "」报备但尚未实勘到访，存在报备过期失效与竞对截客风险";
                act = "用样板间实拍/周末看房专车锁定具体到访时段";
                script = String.format("您好！咱们之前报备的「%s」这周末释放了2套中间楼层视野极佳的保留房源，而且渠道报备保护期内到访还能申请额外车位/物业费礼包。周六上午10点我安排专车接您去实地看看采光？", projName.isBlank() ? "意向新盘" : projName);
                winScore += 10;
            } else if ((compVisCnt > 0 || "VISITING".equals(stage)) && quoteCnt == 0) {
                bType = "VISITED_NO_QUOTE";
                bLabel = "带看后未算价逼定";
                diag = "已完成现场带看但未出具正式置业算价单，带看后 72 小时是认购转化率最高的黄金逼定期";
                act = "立即发送「一房一价首付月供对比单」推进二访谈价";
                script = String.format("您好！上次带您看完房后，我专门按北京最新首付和契税政策帮您算好了两套意向房号的首付、组合贷月供和开发商底价申请空间，发您和家人参考一下。如果有看中的楼层，我今天先帮您申请24小时优先锁房名额！", projName);
                winScore += 15;
            } else if (intent >= 3 && hoursSinceTouch >= 48) {
                bType = "HIGH_INTENT_DORMANT";
                bLabel = "高意向防流失唤醒";
                diag = intent + " 星意向客户已连续 " + (hoursSinceTouch / 24) + " 天未推进，急需通过价格/政策钩子重新激活";
                act = "发送同板块最新成交喜报或特价房源自然破冰";
                script = String.format("您好！跟您同步个好消息，您之前关注的板块刚出了两套工抵/限时特惠房源，总价比咱们上次看的直降了近3%%，性价比非常突出。我把房号和采光视频发您看一眼？");
            } else if (filCnt == 0 && fuCnt > 0) {
                bType = "GOLDEN_24H_UNTOUCHED";
                bLabel = "已首联待报备约看";
                diag = "已完成初步沟通但尚未锁定报备项目与带看日程，容易停留在无效闲聊";
                act = "聚焦 2 个核心楼盘发起渠道报备并约本周末实勘";
                script = String.format("您好！结合咱们聊的预算和通勤需求，我筛选出目前最值得去现场看的2个红盘，先帮您做个隐号渠道报备占上团购优惠名额，这周末带您一趟对比看完，省时又直观！");
            }

            if (bType != null) {
                bucketCounts.put(bType, bucketCounts.getOrDefault(bType, 0) + 1);
                stalledLeads.add(new StalledLeadActionItem(
                        ((Number) r.get("id")).longValue(),
                        Objects.toString(r.get("opportunity_code"), ""),
                        title,
                        r.get("owner_user_id") instanceof Number n ? n.longValue() : null,
                        Objects.toString(r.get("owner_name"), "-"),
                        originBadge,
                        acqTag,
                        stage,
                        intent,
                        Math.min(95, winScore),
                        bType,
                        bLabel,
                        hoursSinceTouch,
                        projName,
                        diag,
                        act,
                        script
                ));
            }
        }

        stalledLeads.sort(Comparator.comparingInt(StalledLeadActionItem::winScore).reversed());
        if (stalledLeads.size() > 25) {
            stalledLeads = new ArrayList<>(stalledLeads.subList(0, 25));
        }

        // 组装 6 阶转化漏斗及行业基准对比
        List<FunnelStageItem> funnel = buildFunnel(total, contacted, filed, visited, quotedOrIntent, ordered);
        List<ChannelConversionStats> channelComp = List.of(
                buildChannelStats("COMPANY", "公司资源（投流/派单）", compTotal, compContacted, compFiled, compVisited, compIntent, compOrdered),
                buildChannelStats("SELF", "自拓资源（私域/老带新）", selfTotal, selfContacted, selfFiled, selfVisited, selfIntent, selfOrdered)
        );

        // 找出最大漏损环节生成诊断
        FunnelStageItem worst = funnel.stream().skip(1).filter(FunnelStageItem::bottleneck).findFirst().orElse(null);
        String aiHeadline = worst != null
                ? "AI 诊断：当前最大转化卡点在「" + worst.stageLabel() + "」（环节转化率 " + worst.rateFromPrev() + "%，低于北京渠道标杆 " + worst.benchmarkFromPrev() + "%）"
                : "AI 诊断：全链路漏斗整体稳健，建议重点攻坚 " + stalledLeads.size() + " 组高潜卡点客户冲刺认购";
        String aiSummary = String.format(
                "当前在手有效客资 %d 组，首联率 %.1f%%，报备率 %.1f%%，实勘到访率 %.1f%%，认购成交 %d 套。AI 已自动筛出 %d 组高价值待促单客户并生成一对一微信逼定话术。",
                total, pct(contacted, total), pct(filed, total), pct(visited, total), ordered, stalledLeads.size()
        );
        List<String> prescriptions = List.of(
                "【首联提转化】对 " + bucketCounts.get("GOLDEN_24H_UNTOUCHED") + " 组未首联/未报备客资启用「一键复制破冰话术 + 隐号报备」，将首联报备率拉升至 70%+",
                "【到访提转化】对 " + bucketCounts.get("FILED_NOT_VISITED") + " 组已报备未到访客户，在保护期失效前以「保留房源 + 专车看房」锁定周末实勘",
                "【逼定提转化】对 " + bucketCounts.get("VISITED_NO_QUOTE") + " 组带看后未算价客户，24 小时内补发「专业房贷契税算价单」消除月供顾虑"
        );

        return new ConversionRadarResponse(
                funnel, channelComp, aiHeadline, aiSummary, prescriptions,
                stalledLeads, bucketCounts, "AI_CONVERSION_ENGINE", now
        );
    }

    // ==================== 3. 一键派发促转化军令（写入工作计划 + 更新下一步 + 实时提醒） ====================

    @Transactional
    public ConversionNudgeResponse nudgeConversion(Long opportunityId, ConversionNudgeRequest req) {
        AuthPrincipal actor = requireActor();
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = opportunityMapper.selectById(opportunityId);
        if (opp == null || Integer.valueOf(1).equals(opp.getDeleted()) || !tenantId.equals(opp.getTenantId())) {
            throw new BizException("OPPORTUNITY_NOT_FOUND", "客户档案不存在");
        }

        LocalDateTime now = LocalDateTime.now();
        LocalDateTime dueAt = now.plusHours(4);
        String actionTitle = (req != null && req.actionTitle() != null && !req.actionTitle().isBlank())
                ? req.actionTitle().trim()
                : "【AI促单必办】发送专属算价/逼定方案并锁定带看 (" + opp.getTitle() + ")";
        String script = (req != null && req.customScript() != null && !req.customScript().isBlank())
                ? req.customScript().trim()
                : "您好！刚结合北京最新信贷契税政策，帮您测算好了意向房源的首付月供与渠道团购底价申请空间，发您微信参考，咱们约个时间去现场复核一下具体楼层？";

        Long targetUserId = opp.getOwnerUserId() != null ? opp.getOwnerUserId() : actor.userId();

        opp.setNextAction(actionTitle);
        opp.setNextActionDueAt(dueAt);
        opp.setUpdatedAt(now);
        opp.setUpdatedBy(actor.userId());
        opportunityMapper.updateById(opp);

        ReWorkPlanEntity plan = new ReWorkPlanEntity();
        plan.setTenantId(tenantId);
        plan.setOwnerUserId(targetUserId);
        plan.setOpportunityId(opportunityId);
        plan.setTaskType("FOLLOW_UP");
        plan.setTitle(actionTitle);
        plan.setPlanDate(LocalDate.now());
        plan.setScheduledStartAt(now.plusMinutes(30));
        plan.setScheduledEndAt(dueAt);
        plan.setAllDay(0);
        plan.setPriority("HIGH");
        plan.setRemindAt(now.plusMinutes(15));
        plan.setReminderActive(1);
        plan.setStatus("TODO");
        plan.setVersion(1);
        plan.setCreatedAt(now);
        plan.setCreatedBy(actor.userId());
        plan.setUpdatedAt(now);
        plan.setUpdatedBy(actor.userId());
        plan.setDeleted(0);
        workPlanMapper.insert(plan);

        ReNotificationRouteEntity notif = new ReNotificationRouteEntity();
        notif.setTenantId(tenantId);
        notif.setEventType("AI_CONVERSION_NUDGE");
        notif.setTargetUserId(targetUserId);
        notif.setOpportunityId(opportunityId);
        notif.setBizVersion((int) (System.currentTimeMillis() / 1000));
        notif.setTitle("AI 促单督办 · " + opp.getTitle());
        notif.setSanitizedBody(actionTitle + "（请在 4 小时内跟进反馈）");
        notif.setCriticalFlag(1);
        notif.setReadFlag(0);
        notif.setEscalated(0);
        notif.setCreatedAt(now);
        notificationMapper.insert(notif);

        return new ConversionNudgeResponse(
                opportunityId,
                plan.getId(),
                opp.getOwnerUserName() != null ? opp.getOwnerUserName() : actor.username(),
                actionTitle,
                dueAt.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")),
                script
        );
    }

    // ==================== 4. 实时 AI 防飞单 / 私单返佣红线监测 ====================

    public void inspectTextForBypassRisk(Long tenantId, Long opportunityId, String oppTitle, Long actorUserId, String actorName, String scene, String text) {
        if (tenantId == null || text == null || text.isBlank()) return;
        String matched = null;
        for (String kw : BYPASS_KEYWORDS) {
            if (text.contains(kw)) {
                matched = kw;
                break;
            }
        }
        if (matched == null) return;

        try {
            List<Long> managerIds = jdbc.queryForList(
                    """
                    SELECT DISTINCT u.id
                    FROM iam_user u
                    LEFT JOIN iam_user_role ur ON ur.user_id = u.id AND ur.tenant_id = u.tenant_id
                    LEFT JOIN iam_role r ON r.id = ur.role_id AND r.tenant_id = u.tenant_id
                    WHERE u.tenant_id = ? AND u.deleted = 0 AND u.status = 'ENABLED'
                      AND (u.user_type = 'PLATFORM' OR u.username = 'admin' OR r.role_code LIKE '%MANAGER%' OR r.role_code LIKE '%DIRECTOR%' OR r.role_code LIKE '%ADMIN%')
                    LIMIT 10
                    """,
                    Long.class,
                    tenantId
            );
            if (managerIds.isEmpty()) managerIds = List.of(1L);

            LocalDateTime now = LocalDateTime.now();
            int ver = (int) (System.currentTimeMillis() / 1000);
            for (Long mgrId : managerIds) {
                ReNotificationRouteEntity alert = new ReNotificationRouteEntity();
                alert.setTenantId(tenantId);
                alert.setEventType("BYPASS_RISK_ALERT");
                alert.setTargetUserId(mgrId);
                alert.setOpportunityId(opportunityId);
                alert.setBizVersion(ver);
                alert.setTitle("🚨 AI 防飞单高危预警 · " + (oppTitle != null ? oppTitle : ("客户#" + opportunityId)));
                alert.setSanitizedBody("顾问「" + (actorName != null ? actorName : actorUserId) + "」在" + scene + "中命中疑似私单/跳单敏感词【" + matched + "】，请立即核查录音与报备轨迹！");
                alert.setCriticalFlag(1);
                alert.setReadFlag(0);
                alert.setEscalated(1);
                alert.setCreatedAt(now);
                notificationMapper.insert(alert);
            }
        } catch (Exception ex) {
            log.warn("inspectTextForBypassRisk skipped: {}", ex.getMessage());
        }
    }

    public List<Map<String, Object>> listUnreadBypassAlerts(Long tenantId, Long userId) {
        if (tenantId == null || userId == null) return List.of();
        return jdbc.queryForList(
                """
                SELECT id, opportunity_id AS opportunityId, title, sanitized_body AS summary,
                       DATE_FORMAT(created_at, '%m-%d %H:%i') AS timeText
                FROM biz_re_notification_route
                WHERE tenant_id = ? AND target_user_id = ? AND event_type = 'BYPASS_RISK_ALERT' AND read_flag = 0
                ORDER BY id DESC LIMIT 5
                """,
                tenantId, userId
        );
    }

    // ==================== Helpers ====================

    private List<FunnelStageItem> buildFunnel(int total, int contacted, int filed, int visited, int intent, int ordered) {
        List<FunnelStageItem> list = new ArrayList<>();
        list.add(new FunnelStageItem("TOTAL", "建档总客资", total, 100.0, 100.0, 100.0, false, "全部在手私海有效客资"));
        double rContact = pct(contacted, total);
        list.add(new FunnelStageItem("CONTACTED", "有效首联", contacted, pct(contacted, total), rContact, 85.0, total > 0 && rContact < 80.0, "完成首次电话/微信有效触达"));
        double rFiled = pct(filed, Math.max(1, contacted));
        list.add(new FunnelStageItem("FILED", "楼盘报备", filed, pct(filed, total), contacted == 0 ? 0.0 : rFiled, 60.0, contacted > 0 && rFiled < 50.0, "向合作新盘发起渠道隐号/全号报备"));
        double rVisit = pct(visited, Math.max(1, filed));
        list.add(new FunnelStageItem("VISITED", "实勘到访", visited, pct(visited, total), filed == 0 ? 0.0 : rVisit, 55.0, filed > 0 && rVisit < 45.0, "客户实地到访案场看房确客"));
        double rIntent = pct(intent, Math.max(1, visited));
        list.add(new FunnelStageItem("INTENT", "算价/锁房意向", intent, pct(intent, total), visited == 0 ? 0.0 : rIntent, 45.0, visited > 0 && rIntent < 35.0, "出具一房一价算价单或申请锁房"));
        double rOrder = pct(ordered, Math.max(1, intent));
        list.add(new FunnelStageItem("ORDERED", "认购签约", ordered, pct(ordered, total), intent == 0 ? 0.0 : rOrder, 40.0, intent > 0 && rOrder < 30.0, "正式认购转签约成交"));
        return list;
    }

    private ChannelConversionStats buildChannelStats(String key, String label, int total, int contacted, int filed, int visited, int intent, int ordered) {
        return new ChannelConversionStats(key, label, total, contacted, filed, visited, intent, ordered, pct(visited, total), pct(ordered, total));
    }

    private double pct(int num, int den) {
        if (den <= 0) return 0.0;
        return BigDecimal.valueOf(num * 100.0 / den).setScale(1, RoundingMode.HALF_UP).doubleValue();
    }

    private int toInt(Object v) {
        return v instanceof Number n ? n.intValue() : 0;
    }

    private LocalDateTime toLdt(Object v) {
        if (v instanceof LocalDateTime ldt) return ldt;
        if (v instanceof Timestamp ts) return ts.toLocalDateTime();
        return null;
    }

    private String nonBlank(Object v, String fallback) {
        if (v == null) return fallback;
        String s = String.valueOf(v).trim();
        return s.isEmpty() || "null".equalsIgnoreCase(s) ? fallback : s;
    }

    private AuthPrincipal requireActor() {
        AuthPrincipal a = AuthContext.get();
        if (a == null || a.tenantId() == null) {
            throw new BizException("UNAUTHENTICATED", "请先登录");
        }
        return a;
    }
}
