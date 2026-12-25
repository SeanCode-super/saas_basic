package com.saasbasics.platform.modules.real_estate.service.ai;

import com.saasbasics.platform.modules.ai.api.AiSchemaContributor;
import com.saasbasics.platform.modules.ai.application.dto.AiCommandDtos.Nl2SqlSchemaColumnDTO;
import com.saasbasics.platform.modules.ai.application.dto.AiCommandDtos.Nl2SqlSchemaTableDTO;
import com.saasbasics.platform.modules.ai.application.service.AiSchemaCatalogService;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import org.springframework.stereotype.Component;

/**
 * 房产行业版向平台 ChatBI (NL2SQL) 引擎注册房产业务数据表、专属推荐问数与语义分析模板。
 */
@Component
public class RealEstateAiSchemaContributor implements AiSchemaContributor {

    @Override
    public List<Nl2SqlSchemaTableDTO> contributeSchemas(Long tenantId) {
        return List.of(
                new Nl2SqlSchemaTableDTO("biz_re_project", "房产在售项目楼盘", "REAL_ESTATE", true, List.of(
                        col("id", "项目ID", "BIGINT"),
                        col("project_code", "项目编码", "VARCHAR"),
                        col("project_name", "项目名称", "VARCHAR"),
                        col("city", "城市", "VARCHAR"),
                        col("district", "行政区县", "VARCHAR"),
                        col("developer_name", "开发商", "VARCHAR"),
                        col("sale_mode", "合作模式(SELF/AGENCY)", "VARCHAR"),
                        col("sale_status", "销售状态", "VARCHAR"),
                        col("created_at", "创建时间", "DATETIME")
                )),
                new Nl2SqlSchemaTableDTO("biz_re_unit", "房产楼栋房源销控", "REAL_ESTATE", true, List.of(
                        col("id", "房源ID", "BIGINT"),
                        col("project_id", "所属项目ID", "BIGINT"),
                        col("building_code", "楼栋号", "VARCHAR"),
                        col("unit_label", "房号标签", "VARCHAR"),
                        col("layout_text", "户型描述", "VARCHAR"),
                        col("area_sqm", "建筑面积(㎡)", "DECIMAL"),
                        col("unit_price", "单价(元/㎡)", "DECIMAL"),
                        col("total_price", "总价(元)", "DECIMAL"),
                        col("unit_status", "销控状态(FOR_SALE/LOCKED/SUBSCRIBED/SIGNED)", "VARCHAR")
                )),
                new Nl2SqlSchemaTableDTO("biz_re_opportunity", "房产购房客户与家庭机会", "REAL_ESTATE", true, List.of(
                        col("id", "机会ID", "BIGINT"),
                        col("opportunity_code", "客户编码", "VARCHAR"),
                        col("title", "购房需求标题", "VARCHAR"),
                        col("owner_user_name", "跟进顾问", "VARCHAR"),
                        col("source_type", "获客渠道", "VARCHAR"),
                        col("stage", "商机阶段", "VARCHAR"),
                        col("intent_level", "意向星级(0-5,4-5为高意向)", "TINYINT"),
                        col("in_pool", "是否公海(1公海/0跟进中)", "TINYINT"),
                        col("budget_min", "最低预算(元)", "DECIMAL"),
                        col("budget_max", "最高预算(元)", "DECIMAL"),
                        col("created_at", "建档时间", "DATETIME")
                )),
                new Nl2SqlSchemaTableDTO("biz_re_follow_up", "房产客户跟进记录", "REAL_ESTATE", true, List.of(
                        col("id", "跟进ID", "BIGINT"),
                        col("opportunity_id", "机会ID", "BIGINT"),
                        col("operator_user_name", "跟进顾问", "VARCHAR"),
                        col("channel", "沟通方式", "VARCHAR"),
                        col("project_code", "涉及项目", "VARCHAR"),
                        col("effective_comm", "是否有效沟通", "TINYINT"),
                        col("intent_level", "跟进后意向", "VARCHAR"),
                        col("occurred_at", "发生时间", "DATETIME")
                )),
                new Nl2SqlSchemaTableDTO("biz_re_visit_appointment", "房产带看预约记录", "REAL_ESTATE", true, List.of(
                        col("id", "带看ID", "BIGINT"),
                        col("opportunity_id", "机会ID", "BIGINT"),
                        col("owner_user_name", "带看顾问", "VARCHAR"),
                        col("project_code", "带看项目编码", "VARCHAR"),
                        col("visit_mode", "带看方式", "VARCHAR"),
                        col("status", "带看状态", "VARCHAR"),
                        col("scheduled_start_at", "预约时间", "DATETIME")
                )),
                new Nl2SqlSchemaTableDTO("biz_re_order", "房产认购与签约订单", "REAL_ESTATE", true, List.of(
                        col("id", "订单ID", "BIGINT"),
                        col("order_no", "订单编号", "VARCHAR"),
                        col("project_id", "项目ID", "BIGINT"),
                        col("unit_id", "房源ID", "BIGINT"),
                        col("payment_method", "付款方式", "VARCHAR"),
                        col("agreed_total_price", "成交总价(元)", "DECIMAL"),
                        col("order_status", "订单状态", "VARCHAR"),
                        col("signed_at", "签约时间", "DATETIME")
                )),
                new Nl2SqlSchemaTableDTO("biz_re_commission_ledger", "房产业绩与结佣台账", "REAL_ESTATE", false, List.of(
                        col("id", "佣金ID", "BIGINT"),
                        col("order_id", "订单ID", "BIGINT"),
                        col("project_id", "项目ID", "BIGINT"),
                        col("contribution_role", "业绩角色", "VARCHAR"),
                        col("base_amount", "计佣基数", "DECIMAL"),
                        col("commission_amount", "应结佣金", "DECIMAL"),
                        col("settlement_month", "结算月份", "VARCHAR"),
                        col("settlement_status", "结算状态", "VARCHAR")
                ))
        );
    }

    @Override
    public List<String> contributeQuickPrompts(Long tenantId) {
        return List.of(
                "按在售楼盘汇总总货值(万元)、总套数与可售余量排行",
                "统计各城市在售项目数量与总可售房源分布",
                "按房源销控状态统计套数与货值占比",
                "按意向等级统计房产购房客户分布及平均最高预算",
                "按顾问统计客户跟进与有效沟通频次排行",
                "统计各项目带看预约量与完成情况"
        );
    }

    @Override
    public Optional<HeuristicSqlPlan> matchHeuristicPlan(String question, Long tenantId, int maxRows) {
        String q = question == null ? "" : question.toLowerCase(Locale.ROOT);

        // 1. 城市维度在售项目与房源统计
        if ((q.contains("城市") || q.contains("北京") || q.contains("秦皇岛"))
                && (q.contains("楼盘") || q.contains("项目") || q.contains("房源") || q.contains("库存") || q.contains("分布"))) {
            String sql = "SELECT p.city AS dimension, COUNT(DISTINCT p.id) AS project_count, "
                    + "COUNT(u.id) AS total_units, "
                    + "SUM(CASE WHEN u.unit_status IN ('AVAILABLE', 'FOR_SALE') THEN 1 ELSE 0 END) AS for_sale_units, "
                    + "ROUND(COALESCE(SUM(u.total_price), 0) / 10000, 2) AS total_value_wan "
                    + "FROM biz_re_project p LEFT JOIN biz_re_unit u ON u.project_id = p.id AND u.deleted = 0 "
                    + "WHERE p.tenant_id = " + tenantId + " AND p.deleted = 0 "
                    + "GROUP BY p.city ORDER BY total_value_wan DESC LIMIT " + maxRows;
            return Optional.of(new HeuristicSqlPlan(
                    sql, "BAR", "各城市在售楼盘数、房源余量与货值(万元)对比", "dimension", "total_value_wan",
                    List.of("已按城市聚合在售项目数、总套数、可售套数及总货值（万元）。"),
                    List.of("按在售楼盘汇总总货值排行", "按房源销控状态统计套数与货值占比")
            ));
        }

        // 2. 房源销控状态占比
        if ((q.contains("销控") || q.contains("房源")) && (q.contains("状态") || q.contains("占比") || q.contains("分布"))) {
            String sql = "SELECT u.unit_status AS dimension, COUNT(*) AS unit_count, "
                    + "ROUND(COALESCE(SUM(u.total_price), 0) / 10000, 2) AS total_value_wan, "
                    + "ROUND(AVG(u.area_sqm), 1) AS avg_area_sqm "
                    + "FROM biz_re_unit u WHERE u.tenant_id = " + tenantId + " AND u.deleted = 0 "
                    + "GROUP BY u.unit_status ORDER BY unit_count DESC LIMIT " + maxRows;
            return Optional.of(new HeuristicSqlPlan(
                    sql, "PIE", "房源销控状态分布与对应货值(万元)", "dimension", "unit_count",
                    List.of("已按销控状态（可售/锁房/认购/签约）聚合套数、均面积与货值规模。"),
                    List.of("按在售楼盘汇总总货值排行", "统计各城市在售项目数量与总可售房源分布")
            ));
        }

        // 3. 在售楼盘货值 / 去化 / 余量排行
        if (q.contains("楼盘") || q.contains("货值") || q.contains("去化") || q.contains("在售项目") || q.contains("项目排行")) {
            String sql = "SELECT p.project_name AS dimension, p.city, COUNT(u.id) AS total_units, "
                    + "SUM(CASE WHEN u.unit_status IN ('AVAILABLE', 'FOR_SALE') THEN 1 ELSE 0 END) AS for_sale_units, "
                    + "SUM(CASE WHEN u.unit_status IN ('SUBSCRIBED', 'SIGNED') THEN 1 ELSE 0 END) AS sold_units, "
                    + "ROUND(COALESCE(SUM(u.total_price), 0) / 10000, 2) AS total_value_wan "
                    + "FROM biz_re_project p LEFT JOIN biz_re_unit u ON u.project_id = p.id AND u.deleted = 0 "
                    + "WHERE p.tenant_id = " + tenantId + " AND p.deleted = 0 "
                    + "GROUP BY p.id, p.project_name, p.city ORDER BY total_value_wan DESC LIMIT " + maxRows;
            return Optional.of(new HeuristicSqlPlan(
                    sql, "BAR", "在售楼盘货值(万元)与去化库存排行", "dimension", "total_value_wan",
                    List.of("已按楼盘聚合总套数、可售套数、已售套数与总货值（万元），直观识别高货值重点盘。"),
                    List.of("统计各城市在售项目数量与总可售房源分布", "按意向等级统计房产购房客户分布及平均最高预算")
            ));
        }

        // 4. 购房客户意向与预算分析
        if ((q.contains("意向") || q.contains("预算") || q.contains("购房")) && (q.contains("客户") || q.contains("机会") || q.contains("分布") || q.contains("统计"))) {
            String sql = "SELECT CASE WHEN intent_level >= 4 THEN '高意向(4-5星)' "
                    + "WHEN intent_level = 3 THEN '中意向(3星)' "
                    + "ELSE '初筛/低意向(0-2星)' END AS dimension, "
                    + "COUNT(*) AS opp_count, "
                    + "SUM(CASE WHEN in_pool = 1 THEN 1 ELSE 0 END) AS pool_count, "
                    + "ROUND(AVG(COALESCE(budget_max, budget_min, 0)) / 10000, 1) AS avg_budget_wan "
                    + "FROM biz_re_opportunity WHERE tenant_id = " + tenantId + " AND deleted = 0 "
                    + "GROUP BY CASE WHEN intent_level >= 4 THEN '高意向(4-5星)' WHEN intent_level = 3 THEN '中意向(3星)' ELSE '初筛/低意向(0-2星)' END "
                    + "ORDER BY opp_count DESC LIMIT " + maxRows;
            return Optional.of(new HeuristicSqlPlan(
                    sql, "PIE", "房产购房客户意向等级与平均预算(万)分布", "dimension", "opp_count",
                    List.of("已按客户意向星级（高/中/初筛）统计购房机会数、公海占比及平均预算水平（万元）。"),
                    List.of("按顾问统计客户跟进与有效沟通频次排行", "统计各项目带看预约量与完成情况")
            ));
        }

        // 5. 顾问跟进与有效沟通排行
        if (q.contains("跟进") || (q.contains("顾问") && (q.contains("排行") || q.contains("沟通") || q.contains("统计")))) {
            String sql = "SELECT COALESCE(NULLIF(operator_user_name, ''), '未指派') AS dimension, COUNT(*) AS follow_up_count, "
                    + "SUM(CASE WHEN effective_comm = 1 THEN 1 ELSE 0 END) AS effective_count "
                    + "FROM biz_re_follow_up WHERE tenant_id = " + tenantId + " AND deleted = 0 "
                    + "GROUP BY COALESCE(NULLIF(operator_user_name, ''), '未指派') ORDER BY follow_up_count DESC LIMIT " + maxRows;
            return Optional.of(new HeuristicSqlPlan(
                    sql, "BAR", "置业顾问客户跟进与有效沟通频次排行", "dimension", "follow_up_count",
                    List.of("已统计各顾问累计跟进记录数与有效沟通达标次数。"),
                    List.of("统计各项目带看预约量与完成情况", "按在售楼盘汇总总货值排行")
            ));
        }

        // 6. 带看预约分析
        if (q.contains("带看") || q.contains("邀约")) {
            String sql = "SELECT COALESCE(NULLIF(project_code, ''), '未指定项目') AS dimension, COUNT(*) AS visit_count, "
                    + "SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed_count "
                    + "FROM biz_re_visit_appointment WHERE tenant_id = " + tenantId + " AND deleted = 0 "
                    + "GROUP BY COALESCE(NULLIF(project_code, ''), '未指定项目') ORDER BY visit_count DESC LIMIT " + maxRows;
            return Optional.of(new HeuristicSqlPlan(
                    sql, "BAR", "各项目带看预约量与到场完成分析", "dimension", "visit_count",
                    List.of("已按项目统计累计带看预约与已完成到场次数。"),
                    List.of("按顾问统计客户跟进与有效沟通频次排行", "按在售楼盘汇总总货值排行")
            ));
        }

        // 7. 房产佣金与认购成交
        if (q.contains("佣金") || q.contains("结佣") || q.contains("认购")) {
            String sql = "SELECT COALESCE(NULLIF(settlement_status, ''), 'PENDING') AS dimension, COUNT(*) AS ledger_count, "
                    + "ROUND(COALESCE(SUM(commission_amount), 0), 2) AS total_commission "
                    + "FROM biz_re_commission_ledger WHERE tenant_id = " + tenantId + " "
                    + "GROUP BY COALESCE(NULLIF(settlement_status, ''), 'PENDING') ORDER BY total_commission DESC LIMIT " + maxRows;
            return Optional.of(new HeuristicSqlPlan(
                    sql, "BAR", "房产佣金结算状态与金额汇总", "dimension", "total_commission",
                    List.of("已按结佣状态汇总佣金台账笔数与累计应结金额。"),
                    List.of("按在售楼盘汇总总货值排行")
            ));
        }

        return Optional.empty();
    }

    private static Nl2SqlSchemaColumnDTO col(String code, String label, String dataType) {
        return new Nl2SqlSchemaColumnDTO(code, label, dataType, AiSchemaCatalogService.isSensitiveColumn(code));
    }
}
