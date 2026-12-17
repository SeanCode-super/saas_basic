package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.modules.ai.api.AiKnowledgeFacade;
import com.saasbasics.platform.modules.ai.api.AiKnowledgeFacade.KnowledgeBaseStatus;
import com.saasbasics.platform.modules.ai.api.AiKnowledgeFacade.KnowledgeHit;
import com.saasbasics.platform.modules.ai.api.AiKnowledgeFacade.KnowledgeSeedDoc;
import com.saasbasics.platform.modules.ai.api.AiKnowledgeFacade.KnowledgeSyncSummary;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.KnowledgeStatusResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.RagCitationItem;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * 房产业务与平台「企业级 RAG V2 知识库」统一检索与 SHA-256 增量同步桥接服务。
 * 支持自动将实时在售楼盘、可售房源价格区间、户型讲盘库（全员可见）以及项目佣金分佣方案（仅管理层机密级）
 * 按内容哈希增量同步至知识库，并在顾问端与管理端自动应用文档级 ACL 预过滤与出处溯源。
 */
@Service
public class RealEstateKnowledgeRagBridge {

    private static final Logger log = LoggerFactory.getLogger(RealEstateKnowledgeRagBridge.class);

    public static final String RE_KB_CODE = "re-sales-knowledge-hub";
    public static final String RE_KB_NAME = "房产政策、竞品对比与销冠话术库";
    public static final String RE_KB_CATEGORY = "REAL_ESTATE";
    private static final String RE_KB_REMARK = "沉淀房产首付信贷与契税政策、实时在售楼盘户型、竞品拆解、销冠话术及管理层分佣红线";

    private final ObjectProvider<AiKnowledgeFacade> knowledgeFacadeProvider;
    private final ObjectProvider<JdbcTemplate> jdbcTemplateProvider;
    private final Set<Long> ensuredTenants = ConcurrentHashMap.newKeySet();

    public RealEstateKnowledgeRagBridge(ObjectProvider<AiKnowledgeFacade> knowledgeFacadeProvider) {
        this(knowledgeFacadeProvider, null);
    }

    @Autowired
    public RealEstateKnowledgeRagBridge(
            ObjectProvider<AiKnowledgeFacade> knowledgeFacadeProvider,
            ObjectProvider<JdbcTemplate> jdbcTemplateProvider
    ) {
        this.knowledgeFacadeProvider = knowledgeFacadeProvider;
        this.jdbcTemplateProvider = jdbcTemplateProvider;
    }

    public KnowledgeStatusResponse ensureDefaultKnowledgeBase(Long tenantId, Long operatorUserId, boolean forceSync) {
        AiKnowledgeFacade facade = knowledgeFacadeProvider.getIfAvailable();
        if (facade == null) {
            return new KnowledgeStatusResponse(false, null, RE_KB_CODE, RE_KB_NAME, 0, 0, "平台企业知识库模块未启用");
        }
        long safeTenant = tenantId != null && tenantId > 0 ? tenantId : 1L;
        if (!forceSync && ensuredTenants.contains(safeTenant)) {
            KnowledgeBaseStatus status = facade.ensureKnowledgeBaseWithDocs(
                    safeTenant, operatorUserId, RE_KB_CODE, RE_KB_NAME, RE_KB_CATEGORY, RE_KB_REMARK, List.of());
            return new KnowledgeStatusResponse(true, status.kbId(), status.kbCode(), status.kbName(),
                    status.docCount(), status.chunkCount(), "已挂载企业房产 RAG 知识库");
        }
        try {
            List<KnowledgeSeedDoc> docs = new ArrayList<>(defaultSeedDocs());
            if (forceSync) {
                docs.addAll(buildLiveBusinessDocs(safeTenant));
            }
            KnowledgeSyncSummary summary = facade.syncBusinessDocsIncremental(
                    safeTenant, operatorUserId, RE_KB_CODE, RE_KB_NAME, RE_KB_CATEGORY, RE_KB_REMARK, docs);
            ensuredTenants.add(safeTenant);
            String msg = forceSync
                    ? String.format("已完成 SHA-256 增量同步（新增 %d · 更新 %d · 无变更跳过 %d），共 %d 份文档 / %d 个切片",
                    summary.createdCount(), summary.updatedCount(), summary.skippedUnchangedCount(),
                    summary.totalDocs(), summary.totalChunks())
                    : "房产政策与销冠话术库已完成同步与向量索引";
            return new KnowledgeStatusResponse(true, summary.kbId(), summary.kbCode(), RE_KB_NAME,
                    summary.totalDocs(), summary.totalChunks(), msg);
        } catch (Exception ex) {
            log.warn("ensureDefaultKnowledgeBase failed for tenant {}: {}", safeTenant, ex.getMessage());
            return new KnowledgeStatusResponse(false, null, RE_KB_CODE, RE_KB_NAME, 0, 0, "知识库初始化失败：" + ex.getMessage());
        }
    }

    public List<RagCitationItem> retrieve(Long tenantId, Long operatorUserId, String query, int topK) {
        AiKnowledgeFacade facade = knowledgeFacadeProvider.getIfAvailable();
        if (facade == null || query == null || query.isBlank()) {
            return List.of();
        }
        long safeTenant = tenantId != null && tenantId > 0 ? tenantId : 1L;
        if (!ensuredTenants.contains(safeTenant)) {
            ensureDefaultKnowledgeBase(safeTenant, operatorUserId, false);
        }
        try {
            List<KnowledgeHit> hits = facade.search(
                    safeTenant,
                    query,
                    List.of(RE_KB_CATEGORY, RE_KB_CODE),
                    Math.min(Math.max(1, topK), 6)
            );
            return hits.stream()
                    .map(h -> new RagCitationItem(
                            h.citationNo(),
                            h.docName(),
                            h.kbName(),
                            h.pageNo(),
                            h.sectionTitle(),
                            h.excerpt(),
                            h.score()
                    ))
                    .toList();
        } catch (Exception ex) {
            log.warn("RAG retrieve failed for tenant {}: {}", safeTenant, ex.getMessage());
            return List.of();
        }
    }

    public String formatPromptContext(List<RagCitationItem> citations) {
        if (citations == null || citations.isEmpty()) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        sb.append("【企业房产知识库 RAG 权威引用片段（回答涉及首付/利率/税费/楼盘/竞品/合规时必须优先依据下列出处并在句末标注 [1][2]，严禁编造政策）】：\n");
        for (RagCitationItem c : citations) {
            sb.append("[").append(c.citationNo()).append("] 《").append(c.docName())
                    .append("》（第").append(c.pageNo()).append("页 · ").append(c.sectionTitle()).append("）：")
                    .append(c.excerpt()).append("\n");
        }
        return sb.toString();
    }

    private List<KnowledgeSeedDoc> buildLiveBusinessDocs(Long tenantId) {
        JdbcTemplate jdbc = jdbcTemplateProvider != null ? jdbcTemplateProvider.getIfAvailable() : null;
        if (jdbc == null) {
            return List.of();
        }
        List<KnowledgeSeedDoc> out = new ArrayList<>();

        // 1. Live On-Sale Projects & Available Unit Price Summary (ALL / INTERNAL)
        try {
            List<Map<String, Object>> projects = jdbc.queryForList("""
                    SELECT p.id, p.project_name, p.city, p.district, p.address, p.developer_name,
                           p.sale_mode, p.sale_status,
                           COUNT(u.id) AS total_units,
                           SUM(CASE WHEN u.unit_status IN ('AVAILABLE','FOR_SALE') THEN 1 ELSE 0 END) AS avail_units,
                           MIN(CASE WHEN u.unit_status IN ('AVAILABLE','FOR_SALE') THEN u.total_price END) AS min_price,
                           MAX(CASE WHEN u.unit_status IN ('AVAILABLE','FOR_SALE') THEN u.total_price END) AS max_price
                    FROM biz_re_project p
                    LEFT JOIN biz_re_unit u ON u.project_id = p.id AND u.tenant_id = p.tenant_id AND u.deleted = 0
                    WHERE p.tenant_id = ? AND p.deleted = 0
                    GROUP BY p.id, p.project_name, p.city, p.district, p.address, p.developer_name, p.sale_mode, p.sale_status
                    ORDER BY avail_units DESC, p.id ASC
                    LIMIT 40
                    """, tenantId);
            if (!projects.isEmpty()) {
                StringBuilder md = new StringBuilder();
                md.append("# 实时在售项目与可售房源总览\n\n");
                md.append("| 项目名称 | 城市区域 | 开发商 | 可售/总套数 | 参考总价区间(万) | 项目地址 |\n");
                md.append("| --- | --- | --- | --- | --- | --- |\n");
                for (Map<String, Object> r : projects) {
                    String name = str(r.get("project_name"));
                    String loc = str(r.get("city")) + " " + str(r.get("district"));
                    String dev = str(r.get("developer_name"));
                    long avail = num(r.get("avail_units"));
                    long total = num(r.get("total_units"));
                    String priceRange = formatWanRange(r.get("min_price"), r.get("max_price"));
                    String addr = str(r.get("address"));
                    md.append("| ").append(name).append(" | ").append(loc.trim()).append(" | ")
                            .append(dev.isEmpty() ? "-" : dev).append(" | ").append(avail).append("/").append(total)
                            .append(" | ").append(priceRange).append(" | ").append(addr.isEmpty() ? "-" : addr).append(" |\n");
                }
                out.add(new KnowledgeSeedDoc(
                        "实时在售项目台账与可售货值速查表",
                        "MD",
                        md.toString(),
                        "RE_LIVE_PROJECTS_OVERVIEW",
                        "ALL",
                        "INTERNAL"
                ));
            }
        } catch (Exception ex) {
            log.debug("Live project KB sync skipped: {}", ex.getMessage());
        }

        // 2. Live Floor Plans & AI Pitch Scripts (ALL / INTERNAL)
        try {
            List<Map<String, Object>> plans = jdbc.queryForList("""
                    SELECT p.project_name, f.layout_code, f.layout_name, f.room_structure,
                           f.area_sqm, f.orientation, f.efficiency_rate, f.price_min, f.price_max, f.ai_pitch_script
                    FROM biz_re_project_floor_plan f
                    JOIN biz_re_project p ON p.id = f.project_id AND p.tenant_id = f.tenant_id AND p.deleted = 0
                    WHERE f.tenant_id = ? AND f.deleted = 0
                    ORDER BY p.id ASC, f.sort_order ASC
                    LIMIT 60
                    """, tenantId);
            if (!plans.isEmpty()) {
                Map<String, List<Map<String, Object>>> grouped = new LinkedHashMap<>();
                for (Map<String, Object> row : plans) {
                    grouped.computeIfAbsent(str(row.get("project_name")), k -> new ArrayList<>()).add(row);
                }
                StringBuilder md = new StringBuilder();
                md.append("# 在售楼盘主力户型参数与讲盘要点\n\n");
                for (var entry : grouped.entrySet()) {
                    md.append("## ").append(entry.getKey()).append("\n");
                    md.append("| 户型编号 | 户型名称 | 居室结构 | 建面(㎡) | 朝向 | 得房率 | 参考总价(万) |\n");
                    md.append("| --- | --- | --- | --- | --- | --- | --- |\n");
                    for (Map<String, Object> f : entry.getValue()) {
                        md.append("| ").append(str(f.get("layout_code")))
                                .append(" | ").append(str(f.get("layout_name")))
                                .append(" | ").append(str(f.get("room_structure")))
                                .append(" | ").append(str(f.get("area_sqm")))
                                .append(" | ").append(str(f.get("orientation")))
                                .append(" | ").append(f.get("efficiency_rate") != null ? f.get("efficiency_rate") + "%" : "-")
                                .append(" | ").append(formatWanRange(f.get("price_min"), f.get("price_max"))).append(" |\n");
                    }
                    for (Map<String, Object> f : entry.getValue()) {
                        String pitch = str(f.get("ai_pitch_script"));
                        if (!pitch.isBlank()) {
                            md.append("- **").append(str(f.get("layout_name"))).append(" 讲盘要点**：").append(pitch).append("\n");
                        }
                    }
                    md.append("\n");
                }
                out.add(new KnowledgeSeedDoc(
                        "在售项目主力户型图参数与AI讲盘库",
                        "MD",
                        md.toString(),
                        "RE_LIVE_FLOOR_PLANS",
                        "ALL",
                        "INTERNAL"
                ));
            }
        } catch (Exception ex) {
            log.debug("Live floor plan KB sync skipped: {}", ex.getMessage());
        }

        // 3. Live Commission Schemes & Bottom-Price Rules (MANAGEMENT_ONLY / CONFIDENTIAL)
        try {
            List<Map<String, Object>> schemes = jdbc.queryForList("""
                    SELECT p.project_name, s.scheme_name, s.commission_rate_pct,
                           s.developer_split_pct, s.visit_split_pct, s.closer_split_pct,
                           s.collection_trigger_pct, s.barter_settle_mode
                    FROM biz_re_commission_scheme s
                    JOIN biz_re_project p ON p.id = s.project_id AND p.tenant_id = s.tenant_id AND p.deleted = 0
                    WHERE s.tenant_id = ? AND s.active = 1
                    ORDER BY s.id DESC
                    LIMIT 40
                    """, tenantId);
            StringBuilder md = new StringBuilder();
            md.append("# 集团项目分佣方案与渠道底价审批红线（管理层机密）\n\n");
            md.append("本文档仅限集团营销总监、城市总、案场经理等管理层检索查阅，普通置业顾问不可检索。\n\n");
            if (!schemes.isEmpty()) {
                md.append("## 当前生效项目分佣比例台账\n");
                md.append("| 项目名称 | 分佣方案 | 总佣金率 | 拓客/带看/成交占比 | 结佣回款触发线 | 抵房结算模式 |\n");
                md.append("| --- | --- | --- | --- | --- | --- |\n");
                for (Map<String, Object> s : schemes) {
                    md.append("| ").append(str(s.get("project_name")))
                            .append(" | ").append(str(s.get("scheme_name")))
                            .append(" | ").append(str(s.get("commission_rate_pct"))).append("%")
                            .append(" | ").append(str(s.get("developer_split_pct"))).append("% / ")
                            .append(str(s.get("visit_split_pct"))).append("% / ")
                            .append(str(s.get("closer_split_pct"))).append("%")
                            .append(" | ").append(str(s.get("collection_trigger_pct"))).append("%")
                            .append(" | ").append(str(s.get("barter_settle_mode"))).append(" |\n");
                }
            }
            md.append("\n## 内部底价特批与折上折权限矩阵\n");
            md.append("- 案场经理审批权限：备案表价基础最大特批让利 ≤ 1.5%。\n");
            md.append("- 城市总审批权限：备案表价基础最大特批让利 ≤ 3.0%，需同步核验项目利润红线。\n");
            md.append("- 集团营销总裁权限：超 3.0% 或工抵特价房须走 OA 书面特批并留痕归档，严禁向一线顾问口头公开底价底线。\n");

            out.add(new KnowledgeSeedDoc(
                    "内部项目分佣方案与底价审批红线（管理层机密）",
                    "MD",
                    md.toString(),
                    "RE_LIVE_COMMISSION_SCHEMES",
                    "MANAGEMENT_ONLY",
                    "CONFIDENTIAL"
            ));
        } catch (Exception ex) {
            log.debug("Live commission KB sync skipped: {}", ex.getMessage());
        }

        return out;
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static long num(Object o) {
        if (o instanceof Number n) return n.longValue();
        try { return o == null ? 0L : Long.parseLong(String.valueOf(o)); } catch (Exception e) { return 0L; }
    }

    private static String formatWanRange(Object minObj, Object maxObj) {
        if (minObj == null && maxObj == null) return "-";
        BigDecimal tenK = BigDecimal.valueOf(10000);
        String minStr = minObj instanceof Number n
                ? BigDecimal.valueOf(n.doubleValue()).divide(tenK, 0, RoundingMode.HALF_UP).toPlainString() : "-";
        String maxStr = maxObj instanceof Number n
                ? BigDecimal.valueOf(n.doubleValue()).divide(tenK, 0, RoundingMode.HALF_UP).toPlainString() : minStr;
        return minStr.equals(maxStr) ? (minStr + "万") : (minStr + "~" + maxStr + "万");
    }

    private static List<KnowledgeSeedDoc> defaultSeedDocs() {
        return List.of(
                new KnowledgeSeedDoc(
                        "2026购房信贷利率、首付比例与契税政策速查手册",
                        "MD",
                        """
                        # 首付比例与房贷利率政策
                        全国统一取消首套与二套住房商业性个人住房贷款利率政策下限。首套及二套住房商业贷款最低首付比例统一低至 15%，商业贷款 5 年期以上参考年利率区间约 3.0%~3.25%（具体以签约当月银行批复为准）。
                        住房公积金贷款 5 年以上首套利率参考 2.85%，二套参考 3.325%；支持商贷+公积金组合贷款与“带押过户”置换衔接，可显著降低改善客户首付压力。

                        # 契税、维修资金与置换税费口径
                        自 2024 年 12 月新政执行以来，家庭唯一住房或第二套改善住房，面积 140 平方米及以下统一按 1% 征收契税；面积 140 平方米以上首套按 1.5%、二套按 2% 征收契税。
                        住宅专项维修资金通常按建筑面积约 60~120 元/㎡（或购房款 2%）在交付前缴纳。
                        卖旧买新置换客户若满 2 年对外销售普通住房免征增值税；一年内在同一城市出售自有住房并新购住房，可按规定申请退还出售现住房已缴纳的个人所得税。
                        """,
                        "RE_SEED_POLICY", "ALL", "INTERNAL"
                ),
                new KnowledgeSeedDoc(
                        "周边核心竞品楼盘优劣势对比与价格抗性拆解白皮书",
                        "MD",
                        """
                        # 价格贵 20~30 万的抗性算账法
                        遇到客户反馈「隔壁竞品同面积便宜 20~30 万」时，禁止直接辩解或贬低竞品。标准三步拆解法：
                        1. 30 年月供摊薄法：总价差 20 万按 30 年 3.1% 等额本息折算，首付仅差 3 万、月供仅差约 726 元（每天约 24 元）。
                        2. 得房率与实得面积重算：我方主力三房/四房综合得房率 82%~85%（含飘窗与双联宽阳台赠送），对比竞品常规 76%~78% 得房率，同等建面实得多出 6~9㎡，按单价折算隐性价值已超 15~25 万元。
                        3. 十年居住硬成本：三玻两腔系统静音窗（关窗实测 ≤42 分贝）、双大堂精装入户、品牌物业高满意度与二手流通溢价，显著高于廉价刚需盘。

                        # 临路噪音、低楼层与学区划片应对
                        客户担忧靠主路或高架噪音时：主动展示门窗隔音检测报告与实景关窗分贝视频，并引导实地错峰（早晚高峰）复看同朝向样板楼层；同时备选小区中庭安静楼栋房源做 ABC 对比。
                        客户询问学区划片时：严禁口头“保底承诺某名校一定录取”，规范口径为“展示当年教育局官方划片公告与周边教育配套实景距离，以交付当年教育主管部门招生政策为准”。
                        """,
                        "RE_SEED_COMPETITOR", "ALL", "INTERNAL"
                ),
                new KnowledgeSeedDoc(
                        "销冠高成交逼定话术与异议处理实战手册",
                        "MD",
                        """
                        # 异议一：回家和家人/配偶商量一下
                        核心潜台词：客户自己没把握说服关键决策人（往往是太太或父母），或者担心回家被泼冷水。
                        销冠三板斧：先顺毛认可买房是全家大事 → 当场帮客户准备《家庭一页决策算价卡 + 户型优劣实话对比》方便他回家讲 → 用“15 天报备锁客权益 + 专车接配偶周末 30 分钟复看”锁定二次到访，绝不空手放走。

                        # 异议二：再等等看会不会降价或出新优惠
                        核心潜台词：怕买贵、怕踏空好楼层。
                        销冠反杀法：拆解“好楼层（中间层、中庭安静、南向无遮挡）永远是先卖完的，后期尾盘折扣多针对顶底或临路特价房”；当场拿出经理特批渠道折扣申请名额与一房一价实时销控表，制造“锁定稀缺好房源而非催促草率决定”的安全感。

                        # 异议三：首付或月供压力大
                        先核实真实首付缺口与可动用公积金余额，演示“15% 最低首付 + 组合贷 30 年”精确月供表；若涉及卖旧买新，同步规划 30~60 天置换回款节奏与分期首付特批方案。
                        """,
                        "RE_SEED_PLAYBOOK", "ALL", "INTERNAL"
                ),
                new KnowledgeSeedDoc(
                        "案场合规红线、防飞单防撞单与签约交付风控指南",
                        "MD",
                        """
                        # 销售合规红线（严禁触碰）
                        1. 严禁私下承诺未获书面审批的额外折扣、返现、物业费减免或学区保底入学。
                        2. 严禁引导客户绕开公司报备流程私下与开发商或外部渠道成交（飞单行为一经核实取消全部佣金并追责）。
                        3. 客户手机明文查看全程留痕，严禁批量导出或私发客户隐私资料。

                        # 报备锁客、认购转签约与回款纪律
                        1. 客户带看后需在 2 小时内补齐真实带看记录与异议跟进，超 7 天无有效推进自动触发团队预警，超保护期自动退回公海重新流转。
                        2. 认购锁房后标准转签约周期为 7 个自然日，超期未转签须由门店主管审批延期或释放房源，防止虚假占房影响项目去化。
                        3. 签约后按揭资料须在 15 日内齐件送审，回款计划逾期 3 日自动升级至店长与财务督办。
                        """,
                        "RE_SEED_COMPLIANCE", "ALL", "INTERNAL"
                )
        );
    }
}
