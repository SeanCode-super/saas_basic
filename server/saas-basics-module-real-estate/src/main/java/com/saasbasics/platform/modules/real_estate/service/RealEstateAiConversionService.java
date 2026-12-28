package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.entity.ReNotificationRouteEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReDailyQueueMapper.RadarRow;
import com.saasbasics.platform.modules.real_estate.entity.ReWorkPlanEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReNotificationRouteMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReWorkPlanMapper;
import java.math.BigDecimal;
import java.math.RoundingMode;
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
import com.saasbasics.platform.modules.real_estate.mapper.ReConversionLookupMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 房产渠道 AI 赋能与促转化核心引擎：
 * 1. 微信/抖音聊天记录 & 语音文本 1 秒识客建档（自动提取预算、户型、家庭成员、匹配在售楼盘 + 生成破冰话术）；
 * 2. 各渠道实际达成节点及内部督办；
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

    private final ReConversionLookupMapper lookup;
    private final RealEstateSalesAccess salesAccess;
    private final ReWorkPlanMapper workPlanMapper;
    private final ReNotificationRouteMapper notificationMapper;
    private final ObjectProvider<AiGatewayFacade> aiGatewayProvider;
    private final ObjectMapper objectMapper;

    public RealEstateAiConversionService(
            ReConversionLookupMapper lookup,
            RealEstateSalesAccess salesAccess,
            ReWorkPlanMapper workPlanMapper,
            ReNotificationRouteMapper notificationMapper,
            ObjectProvider<AiGatewayFacade> aiGatewayProvider,
            ObjectMapper objectMapper) {
        this.lookup = lookup;
        this.salesAccess = salesAccess;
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
            boolean canNudge,
            boolean nudgePending,
            String previousAgreement,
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
        List<Map<String, Object>> projects = lookup.candidateProjects(tenantId);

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

        String icebreakerScript = "您好，想跟您核对一下购房需求。您最想先了解哪个区域、哪类户型？";


        String aiSource = "RULE_ENGINE";
        String modelId = "local-rules";

        AiGatewayFacade gateway = RealEstateRoleAccess.has(actor, "ai")
                && lookup.aiEnabled(actor.tenantId(), actor.userId()) ? aiGatewayProvider.getIfAvailable() : null;
        if (gateway != null) {
            try {
                // Keep free-form conversations, source hints and contact details local.
                String sys = """
                        仅根据已提取的购房需求生成一项待顾问核实的下一步建议。禁止编造报价、身份或承诺。
                        只返回 JSON 对象，键为 suggestedNextAction，值为中文建议。
                        """;
                String prompt = "购房用途=" + purpose + "，付款方式=" + paymentMethod
                        + "，有预算范围=" + (budgetMin != null || budgetMax != null)
                        + "，有可核实项目=" + !matchedProjects.isEmpty() + "，关注点=" + blockersText;
                AiGatewayFacade.ChatCompletionOutput out = gateway.complete(new AiGatewayFacade.ChatCompletionCommand(
                        null, "re-lead-extract-v1",
                        List.of(
                                new AiGatewayFacade.ChatMessage("system", sys),
                                new AiGatewayFacade.ChatMessage("user", prompt)
                        ),
                        0.25
                ));
                if (out != null && out.reply() != null && out.reply().contains("{")) {
                    int s = out.reply().indexOf('{');
                    int e = out.reply().lastIndexOf('}');
                    if (e > s) {
                        Map<String, Object> map = objectMapper.readValue(out.reply().substring(s, e + 1), new TypeReference<>() {});
                        String proposal = nonBlank(map.get("suggestedNextAction"), "");
                        if (proposal.isBlank()) throw new IllegalArgumentException("缺少跟进建议");
                        suggestedNextAction = proposal;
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

    static final class Milestones {
        int total, contacted, filed, visited, quoted, ordered;
        void add(RadarRow row) {
            total++;
            if (row.contactedAt != null) contacted++;
            if (row.filed) filed++;
            if (row.visited) visited++;
            if (row.quoted) quoted++;
            if (row.ordered) ordered++;
        }

        ChannelConversionStats channel(String key, String title) {
            return new ChannelConversionStats(key,title,total,contacted,filed,visited,quoted,ordered,
                    pct(visited,total),pct(ordered,total));
        }

        FunnelStageItem step(String key, String title, int count, String hint) {
            return new FunnelStageItem(key,title,count,pct(count,total),hint);
        }

        List<FunnelStageItem> steps() {
            return List.of(step("TOTAL","已分配客户",total,"当前可见且未入公海"),
                    step("CONTACTED","有效沟通",contacted,"排除暂缓与仅备注"),
                    step("FILED","项目报备",filed,"有非驳回的报备记录"),
                    step("VISITED","实际到访",visited,"已完成带看，含迟到完成"),
                    step("INTENT","报价获批",quoted,"曾获批，不代表已送达"),
                    step("ORDERED","认购或签约",ordered,"含换房处理中"));
        }
    }

    record Advice(String key, String label, String reason, String step, String question) {}

    static Advice advice(RadarRow row, LocalDateTime now) {
        if (!row.actionable || row.ordered || row.scheduled || row.promisePending || row.quotePending
                || row.getNextActionDueAt()!=null && row.getNextActionDueAt().isAfter(now)) return null;
        if (row.visited && !row.quoted)
            return new Advice("VISITED_NO_QUOTE","带看后待核实","有已完成带看，暂无获批报价",
                    "核实意向房号及遗留问题，再决定是否需要报价","上次看过的房子，您最希望再确认哪一项？");
        if (row.filed && !row.visited && !row.quoted)
            return new Advice("FILED_NOT_VISITED","报备后未到访","有报备记录，暂无已完成带看",
                    "核对报备有效期，了解客户是否方便到访","您想先了解哪些细节，再决定要不要现场看看？");
        if (row.contactedAt == null && !row.visited && !row.quoted)
            return new Advice("GOLDEN_24H_UNTOUCHED","待首联","未记录有效沟通",
                    "先核实联系方式和购房需求","您好，方便聊聊您目前最看重的选房条件吗？");
        if (row.getIntentLevel()!=null && row.getIntentLevel()>=4 && row.contactedAt!=null
                && !row.contactedAt.isAfter(now.minusDays(7)) && (row.visitedAt==null || !row.visitedAt.isAfter(now.minusDays(7))))
            return new Advice("HIGH_INTENT_DORMANT","高意向待复核","至少七天没有新的有效沟通记录",
                    "复核最近约定与客户意愿","您现在的购房安排有变化吗？还有哪些问题需要我帮您核实？");
        return null;
    }

    static String agreement(RadarRow row) {
        var date = row.getNextActionDueAt();
        String action = Objects.toString(row.getNextAction(),"").strip();
        if (date == null) return action;
        return date.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")) + (action.isEmpty() ? "" : " · " + action);
    }

    static boolean companyLead(RadarRow row) {
        String channel = Objects.toString(row.getOriginChannel(),"").toUpperCase(Locale.ROOT);
        String source = Objects.toString(row.getSourceType(),"").toUpperCase(Locale.ROOT);
        String original = Objects.toString(row.getOriginalSource(),"");
        return channel.startsWith("COMPANY") || channel.isBlank() && (source.startsWith("COMPANY")
                || "MARKETING_LEAD".equals(source) || original.contains("公司") || original.contains("派单"));
    }

    @Transactional(readOnly=true)
    public ConversionRadarResponse getConversionRadar(String sourceFilter) {
        var actor = requireActor();
        var now = LocalDateTime.now();
        String mode = Objects.toString(sourceFilter,"ALL").toUpperCase(Locale.ROOT);
        var total = new Milestones();
        var company = new Milestones();
        var other = new Milestones();
        Map<String,Integer> counts = new LinkedHashMap<>();
        List<StalledLeadActionItem> leads = new ArrayList<>();
        salesAccess.scan(actor,row -> {
            boolean dispatched = companyLead(row);
            if ("COMPANY".equals(mode) && !dispatched || "SELF".equals(mode) && dispatched) return;
            total.add(row);
            (dispatched ? company : other).add(row);
            var tip = advice(row,now);
            if (tip==null) return;
            counts.merge(tip.key,1,Integer::sum);
            var at = row.contactedAt == null ? row.getCreatedAt() : row.contactedAt;
            leads.add(new StalledLeadActionItem(row.getId(),row.getOpportunityCode(),row.getTitle(),row.getOwnerUserId(),
                    row.getOwnerUserName(),dispatched ? "公司资源":"其他来源",
                    "POOL_CLAIMED".equals(row.getSourceType()) ? "公海认领" : "",row.getStage(),
                    Objects.requireNonNullElse(row.getIntentLevel(),0),RealEstateSalesAccess.mayAssign(actor,row.getOwnerUserId()),
                    row.nudgePending,agreement(row),tip.key,tip.label,at==null ? 0 : Math.max(0,Duration.between(at,now).toHours()),
                    "",tip.reason,tip.step,tip.question));
        });
        leads.sort(Comparator.comparingLong(StalledLeadActionItem::stalledHours).reversed());
        return new ConversionRadarResponse(total.steps(),
                List.of(company.channel("COMPANY","公司资源"),other.channel("SELF","其他来源（含自拓）")),
                "当前可见 " + total.total + " 组，待核实 " + leads.size() + " 组",
                "各节点按购房机会去重，占比以当前筛选的全部已分配机会为分母。客户可以跳过某些节点。",
                List.of("督办仅生成内部计划，保留与客户的原约定"),leads,counts,"RECORDED_EVENTS",now);
    }

    @Transactional
    public ConversionNudgeResponse nudgeConversion(Long opportunityId, ConversionNudgeRequest req) {
        var actor = requireActor();
        var tenantId = actor.tenantId();
        var opp = salesAccess.lock(actor,opportunityId,false);
        var now = LocalDateTime.now();
        var current = advice(opp,now);
        if (current==null || opp.nudgePending)
            throw new BizException("REVIEW_CHANGED","客户状态已变化或已有督办，请刷新名单");
        var dueAt = now.plusHours(4);
        var actionTitle = "内部核实 · " + current.step;
        var targetUserId = opp.getOwnerUserId();

        ReWorkPlanEntity plan = new ReWorkPlanEntity();
        plan.setTenantId(tenantId);
        plan.setOwnerUserId(targetUserId);
        plan.setOpportunityId(opportunityId);
        plan.setTaskType("INTERNAL_REVIEW");
        plan.setTitle(actionTitle);
        plan.setPlanDate(now.toLocalDate());
        plan.setScheduledStartAt(now);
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
        if (workPlanMapper.insert(plan)!=1) throw new BizException("PLAN_FAILED","未能创建督办，请刷新重试");

        ReNotificationRouteEntity notif = new ReNotificationRouteEntity();
        notif.setTenantId(tenantId);
        notif.setEventType("AI_CONVERSION_NUDGE");
        notif.setTargetUserId(targetUserId);
        notif.setOpportunityId(opportunityId);
        notif.setBizVersion((int) (System.currentTimeMillis() / 1000));
        notif.setTitle("客户跟进 · 内部督办");
        notif.setSanitizedBody(actionTitle + "（请在 4 小时内内部反馈）");
        notif.setCriticalFlag(1);
        notif.setReadFlag(0);
        notif.setEscalated(0);
        notif.setCreatedAt(now);
        if (notificationMapper.insert(notif)!=1) throw new BizException("NOTIFY_FAILED","督办提醒未创建，请重试");

        return new ConversionNudgeResponse(
                opportunityId,
                plan.getId(),
                opp.getOwnerUserName() != null ? opp.getOwnerUserName() : actor.username(),
                actionTitle,
                dueAt.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")),
                current.question
        );
    }

    // ==================== 4. 实时 AI 防飞单 / 私单返佣红线监测 ====================

    public void inspectTextForBypassRisk(Long tenantId, Long opportunityId, String oppTitle, Long actorUserId, String actorName, String scene, String text) {
        if (tenantId == null || tenantId <= 0 || opportunityId == null || opportunityId <= 0 || text == null || text.isBlank()) return;
        String matched = null;
        for (String kw : BYPASS_KEYWORDS) {
            if (text.contains(kw)) {
                matched = kw;
                break;
            }
        }
        if (matched == null) return;

        try {
            List<Long> managerIds = lookup.alertRecipients(tenantId, opportunityId);
            if (managerIds.isEmpty()) {
                log.warn("No active risk recipient in tenant {}", tenantId);
                return;
            }

            LocalDateTime now = LocalDateTime.now();
            int ver = (int) (System.currentTimeMillis() / 1000);
            for (Long mgrId : managerIds) {
                ReNotificationRouteEntity alert = new ReNotificationRouteEntity();
                alert.setTenantId(tenantId);
                alert.setEventType("BYPASS_RISK_ALERT");
                alert.setTargetUserId(mgrId);
                alert.setOpportunityId(opportunityId);
                alert.setBizVersion(ver);
                alert.setTitle("防飞单风险提醒");
                alert.setSanitizedBody("跟进或报备记录中出现待核实的线索，请在授权范围内核查原始记录。");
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
        return lookup.unreadAlerts(tenantId, userId);
    }

    // ==================== Helpers ====================

    private static double pct(int num, int den) {
        if (den <= 0) return 0.0;
        return BigDecimal.valueOf(num * 100.0 / den).setScale(1, RoundingMode.HALF_UP).doubleValue();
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
