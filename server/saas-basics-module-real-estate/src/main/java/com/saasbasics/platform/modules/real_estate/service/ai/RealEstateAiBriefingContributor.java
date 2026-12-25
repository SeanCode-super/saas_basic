package com.saasbasics.platform.modules.real_estate.service.ai;

import com.saasbasics.platform.modules.ai.api.AiBriefingContributor;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * 房产行业版向「今日 AI 行动简报」贡献千人千面指标与一键行动卡：
 * - 集团总裁 / 经营分析：在售货值、可售余量、城市分布与战略大屏入口；
 * - 店长 / 团队经理：公海待接、高意向转化、团队带看与客资派发；
 * - 置业顾问：今日高意向客户推进、公海临期保护与带看战前准备。
 */
@Component
public class RealEstateAiBriefingContributor implements AiBriefingContributor {

    private final JdbcTemplate jdbcTemplate;

    public RealEstateAiBriefingContributor(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @Override
    public BriefingContribution contribute(
            Long tenantId,
            Long userId,
            String username,
            List<String> roleCodes,
            List<String> permissions
    ) {
        boolean hasReAccess = permissions != null && permissions.stream().anyMatch(
                p -> "*".equals(p) || "*:*:*".equals(p) || p.startsWith("biz_real_estate:"));
        if (!hasReAccess) {
            return null;
        }

        Map<String, Object> inv = jdbcTemplate.queryForMap("""
                SELECT COUNT(DISTINCT p.id) AS project_count,
                       COUNT(u.id) AS total_units,
                       COALESCE(SUM(CASE WHEN u.unit_status IN ('AVAILABLE', 'FOR_SALE') THEN 1 ELSE 0 END), 0) AS for_sale_units,
                       COALESCE(SUM(CASE WHEN u.unit_status IN ('SUBSCRIBED', 'SIGNED') THEN 1 ELSE 0 END), 0) AS sold_units,
                       ROUND(COALESCE(SUM(u.total_price), 0) / 10000, 1) AS total_value_wan
                FROM biz_re_project p
                LEFT JOIN biz_re_unit u ON u.project_id = p.id AND u.deleted = 0
                WHERE p.tenant_id = ? AND p.deleted = 0
                """, tenantId);

        long projectCount = num(inv.get("project_count"));
        long forSaleUnits = num(inv.get("for_sale_units"));
        long totalUnits = num(inv.get("total_units"));
        long soldUnits = num(inv.get("sold_units"));
        double valueWan = inv.get("total_value_wan") instanceof Number n ? n.doubleValue() : 0.0;

        long highIntentOpps = countSafe("SELECT COUNT(*) FROM biz_re_opportunity WHERE tenant_id = ? AND deleted = 0 AND in_pool = 0 AND intent_level >= 4", tenantId);
        long poolOpps = countSafe("SELECT COUNT(*) FROM biz_re_opportunity WHERE tenant_id = ? AND deleted = 0 AND in_pool = 1", tenantId);
        long scheduledVisits = countSafe("SELECT COUNT(*) FROM biz_re_visit_appointment WHERE tenant_id = ? AND deleted = 0 AND status IN ('SCHEDULED', 'CONFIRMED')", tenantId);

        boolean isExecutive = roleCodes != null && (roleCodes.contains("platform_super_admin")
                || roleCodes.contains("re_group_analyst") || roleCodes.contains("platform_ops"));
        boolean isManager = roleCodes != null && (roleCodes.contains("re_store_manager") || roleCodes.contains("re_app_admin"));

        List<BriefingMetric> metrics = new ArrayList<>();
        metrics.add(new BriefingMetric("re_projects", "在售楼盘 / 可售", projectCount + "盘 / " + forSaleUnits + "套",
                "总货值 ¥" + String.format("%.1f万", valueWan), "blue"));
        metrics.add(new BriefingMetric("re_high_intent", "高意向购房客", String.valueOf(highIntentOpps),
                "公海待接 " + poolOpps + " 组", highIntentOpps > 0 ? "violet" : "slate"));
        metrics.add(new BriefingMetric("re_visits", "待执行带看", String.valueOf(scheduledVisits),
                "已售 " + soldUnits + "/" + totalUnits + " 套", scheduledVisits > 0 ? "emerald" : "slate"));

        List<BriefingActionCard> cards = new ArrayList<>();
        if (isExecutive) {
            cards.add(new BriefingActionCard(
                    "re-exec-sellthrough",
                    soldUnits == 0 && forSaleUnits > 0 ? "URGENT" : "HIGH",
                    "去化诊断",
                    "在售 " + projectCount + " 盘总货值 " + String.format("%.1f万", valueWan) + "，可立即推售 " + forSaleUnits + " 套",
                    "AI 建议优先聚焦北京与秦皇岛高货值盘开展重点蓄客与去化冲刺，一键进入战略大屏查看项目对比。",
                    "进入战略大屏",
                    "/apps/real_estate/analytics/executive",
                    "/pages/real-estate/projects",
                    "按在售楼盘汇总总货值(万元)、总套数与可售余量排行，并给出重点去化建议",
                    Map.of("projectCount", projectCount, "forSaleUnits", forSaleUnits)
            ));
        }
        if (poolOpps > 0 && (isExecutive || isManager)) {
            cards.add(new BriefingActionCard(
                    "re-pool-dispatch",
                    "HIGH",
                    "客资派单",
                    "房产公海池有 " + poolOpps + " 组待接购房客户",
                    "超时未认领将导致线索流失，建议按片区与顾问转化率立即智能分派。",
                    "立即派单激活",
                    "/apps/real_estate/customers/dispatch",
                    "/pages/real-estate/dispatch",
                    "查看当前房产购房客户与公海池待接清单，给出优先分配建议",
                    Map.of("poolOpps", poolOpps)
            ));
        }
        if (highIntentOpps > 0) {
            cards.add(new BriefingActionCard(
                    "re-high-intent-push",
                    "HIGH",
                    "高意向推进",
                    "重点关注 " + highIntentOpps + " 组高意向购房家庭",
                    "建议结合 AI 战前简报与户型推荐话术推进二次带看或锁定房源。",
                    "打开客户工作台",
                    "/apps/real_estate/work/today",
                    "/pages/real-estate/workbench",
                    "梳理高意向房产客户的预算、阻力与今日推进话术",
                    Map.of("highIntentOpps", highIntentOpps)
            ));
        } else {
            cards.add(new BriefingActionCard(
                    "re-ai-agent-quick",
                    "NORMAL",
                    "语音/一句话建客",
                    "用一句话让 AI 自动建客、改预算、约带看",
                    "试试告诉 AI：「帮张先生建档，预算 680 万，约明天下 2 点看中海·寰宇未来」。",
                    "呼出 AI 规划",
                    "/apps/real_estate/work/today",
                    "/pages/real-estate/workbench",
                    "帮我查看北京在售楼盘及适合 650 万预算的房源推荐",
                    Map.of()
            ));
        }

        String headline = String.format(
                "房产全盘在售 %d 盘（可售 %d 套，总货值 %.1f 万元），高意向客户 %d 组、公海待接 %d 组",
                projectCount, forSaleUnits, valueWan, highIntentOpps, poolOpps
        );
        return new BriefingContribution("real_estate", "房产销售经营", headline, metrics, cards);
    }

    private long countSafe(String sql, Object... args) {
        try {
            Long v = jdbcTemplate.queryForObject(sql, Long.class, args);
            return v != null ? v : 0L;
        } catch (Exception e) {
            return 0L;
        }
    }

    private static long num(Object v) {
        return v instanceof Number n ? n.longValue() : 0L;
    }
}
