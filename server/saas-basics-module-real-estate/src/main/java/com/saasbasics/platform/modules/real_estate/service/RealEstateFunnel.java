package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReCockpitDtos.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReCockpitMapper.CohortRow;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import java.util.function.Predicate;
import java.util.stream.Collectors;

final class RealEstateFunnel {
    enum Step {
        NEW("新客建档", r -> true, "核实联系方式和首访需求", "复盘首次联系是否及时"),
        FOLLOWED("有效沟通", r -> r.followed > 0, "确认预算和看房条件，再约时间", "核对需求与供应是否匹配"),
        INVITED("发出邀约", r -> r.invited > 0, "核对邀约结果及未到访原因", "复盘邀约、改期和到访记录"),
        VISITED("完成带看", r -> r.visits > 0, "核对带看承诺，确认哪些房源值得复看", "核对带看反馈和未解决的问题"),
        REVISITED("再次带看", r -> r.visits > 1, "确认最终备选和付款条件", "复盘家人分歧和房源取舍"),
        QUOTED("报价获批", r -> r.quoted > 0, "核实报价有效期和客户对总价的反馈", "复盘报价与预算、付款节点的差距"),
        SUBSCRIBED("认购锁定", r -> r.orderStep >= 1, "核对签约时间与待补材料", "核对认购变更记录"),
        SIGNED("正式签约", r -> r.orderStep == 2, "", "");

        final String label, action, review;
        final Predicate<CohortRow> reached;
        Step(String label, Predicate<CohortRow> reached, String action, String review) {
            this.label = label;
            this.reached = reached;
            this.action = action;
            this.review = review;
        }
    }

    private static final Set<String> CLOSED = Set.of("SIGNED","WON","DEAL","CLOSED","CANCELLED","DROPPED","INVALID");
    private static Step highest(CohortRow row) {
        Step highest = Step.NEW;
        for (var step : Step.values()) if (step.reached.test(row)) highest = step;
        return highest;
    }

    private static String status(CohortRow r) {
        String stage = Objects.toString(r.stage,"");
        if (r.orderStep == 2 || CLOSED.contains(stage)) return "CLOSED";
        if ("LOST".equals(stage)) return "LOST";
        if ("SUBSCRIBED".equals(stage) && r.orderStep == 0) return "CLOSED";
        return "OPEN";
    }

    static List<FunnelStageItem> summary(List<CohortRow> rows) {
        var counts = new long[Step.values().length];
        var open = new long[counts.length];
        var lost = new long[counts.length];
        for (var row : rows) {
            for (var step : Step.values()) if (step.reached.test(row)) counts[step.ordinal()]++;
            int index = highest(row).ordinal();
            switch (status(row)) {
                case "OPEN" -> open[index]++;
                case "LOST" -> lost[index]++;
            }
        }
        List<FunnelStageItem> result = new ArrayList<>();
        for (var step : Step.values()) {
            int i = step.ordinal();
            var share = rows.isEmpty() ? BigDecimal.ZERO : BigDecimal.valueOf(counts[i]*100)
                    .divide(BigDecimal.valueOf(rows.size()),2,RoundingMode.HALF_UP);
            result.add(new FunnelStageItem(step.name(),step.label,counts[i],share,open[i],lost[i]));
        }
        return result;
    }

    private static String advice(CohortRow row, Step step, boolean lost) {
        if (lost) return "仅复盘 · " + step.review;
        if (row.paused > 0) return "已暂缓或免打扰，暂停主动联系";
        if (step == Step.SUBSCRIBED) return step.action;
        if (row.scheduled > 0) return "已有预约，准备现场待确认事项";
        return step.action;
    }

    static FunnelPage page(List<CohortRow> rows, String stage, String status, Long owner, int page) {
        Step step = Arrays.stream(Step.values()).filter(s -> s.name().equals(stage)).findFirst()
                .orElseThrow(() -> new BizException("INVALID_STAGE","请选择有效的销售阶段"));
        if (!"OPEN".equals(status) && !"LOST".equals(status))
            throw new BizException("INVALID_STATUS","请选择推进中或已流失");
        var bucket = rows.stream().filter(r -> highest(r)==step && status.equals(status(r))).toList();
        var owners = bucket.stream().collect(Collectors.groupingBy(r -> r.ownerId)).entrySet().stream()
                .map(e -> new FunnelOwner(e.getKey(),e.getValue().getFirst().ownerName,e.getValue().size()))
                .sorted(Comparator.comparingInt(FunnelOwner::count).reversed().thenComparing(FunnelOwner::ownerId)).toList();
        var matches = bucket.stream().filter(r -> owner == null || owner.equals(r.ownerId)).toList();
        int pages = Math.max(1,(matches.size()+4)/5);
        int current = Math.clamp(page,1,pages);
        var items = matches.stream().skip((current-1)*5L).limit(5)
                .map(r -> new FunnelCustomer(r.id,r.title,r.ownerName,advice(r,step,"LOST".equals(status)))).toList();
        return new FunnelPage(owners,items,matches.size(),current,pages);
    }
}
