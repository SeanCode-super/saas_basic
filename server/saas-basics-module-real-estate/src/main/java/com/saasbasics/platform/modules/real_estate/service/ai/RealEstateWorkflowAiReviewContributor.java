package com.saasbasics.platform.modules.real_estate.service.ai;

import com.saasbasics.platform.modules.ai.api.WorkflowAiReviewContributor;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import com.saasbasics.platform.modules.real_estate.mapper.ReAiReportMapper;
import org.springframework.stereotype.Component;

/**
 * 房产领域审批流 AI 风控校验贡献器：
 * 针对房产特批折扣、退房退佣、代理费结算、报价变更等单据，自动核验备案价/最大折扣红线与在售项目基线。
 */
@Component
public class RealEstateWorkflowAiReviewContributor implements WorkflowAiReviewContributor {

    private final ReAiReportMapper reports;

    public RealEstateWorkflowAiReviewContributor(ReAiReportMapper reports) {
        this.reports = reports;
    }

    @Override
    public ReviewContribution review(
            Long tenantId,
            Long instanceId,
            String processCode,
            String processName,
            String title,
            String initiatorName,
            Map<String, Object> formData
    ) {
        String combined = (processCode + " " + processName + " " + title).toLowerCase(Locale.ROOT);
        boolean isRealEstate = combined.contains("re_") || combined.contains("real_estate")
                || combined.contains("折扣") || combined.contains("特批") || combined.contains("退房")
                || combined.contains("退佣") || combined.contains("结佣") || combined.contains("房源")
                || combined.contains("认购") || combined.contains("楼盘") || combined.contains("报价");
        if (!isRealEstate) {
            return null;
        }

        List<ReviewCheckItem> items = new ArrayList<>();
        List<String> signals = new ArrayList<>();

        // Check discount percentage against real-estate baseline (e.g., max 5% standard threshold)
        BigDecimal discountPct = extractPercent(formData);
        if (discountPct != null) {
            if (discountPct.compareTo(BigDecimal.valueOf(5)) > 0) {
                items.add(new ReviewCheckItem("RE_DISCOUNT_REDLINE", "房产特批折扣底价红线", "FAIL",
                        "申请折扣幅度 " + discountPct.stripTrailingZeros().toPlainString() + "% 超过常规 5% 授权红线，需核验项目备案价与集团特批利润测算。"));
                signals.add("折扣超过5%底价红线(" + discountPct.stripTrailingZeros().toPlainString() + "%)");
            } else {
                items.add(new ReviewCheckItem("RE_DISCOUNT_REDLINE", "房产特批折扣底价红线", "PASS",
                        "申请折扣幅度 " + discountPct.stripTrailingZeros().toPlainString() + "% 处于项目授权折扣区间内。"));
            }
        }

        if (combined.contains("退房") || combined.contains("退佣") || combined.contains("违约")) {
            items.add(new ReviewCheckItem("RE_REFUND_AUDIT", "退房/退佣合规与佣金追回校验", "WARN",
                    "涉及退换房或退佣流程，请核验原认购书解除协议、已结佣金冲红单及财务收据回收状态。"));
            signals.add("退房/退佣须同步冲红已结佣金");
        }

        String projectCount = "待核对";
        if (tenantId != null && tenantId > 0) {
            try {
                projectCount = String.valueOf(reports.projectCount(tenantId));
            } catch (RuntimeException unavailable) {
                // General review advice remains useful when current inventory cannot be confirmed.
            }
        }

        return new ReviewContribution(
                items,
                signals,
                "已关联房产业务风控基线（当前在售项目 " + projectCount + "）"
        );
    }

    private BigDecimal extractPercent(Map<String, Object> form) {
        if (form == null || form.isEmpty()) return null;
        for (Map.Entry<String, Object> e : form.entrySet()) {
            String k = e.getKey() == null ? "" : e.getKey().toLowerCase(Locale.ROOT);
            if (k.contains("discount") || k.contains("折扣") || k.contains("让利")) {
                Object v = e.getValue();
                if (v instanceof Number n) return BigDecimal.valueOf(n.doubleValue());
                if (v instanceof String s) {
                    String cleaned = s.replaceAll("[^0-9.]", "");
                    if (!cleaned.isBlank()) {
                        try {
                            return new BigDecimal(cleaned);
                        } catch (NumberFormatException ignored) {
                        }
                    }
                }
            }
        }
        return null;
    }
}
