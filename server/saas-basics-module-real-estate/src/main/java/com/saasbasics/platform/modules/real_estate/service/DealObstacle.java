package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.FeedbackSignal;
import com.saasbasics.platform.modules.real_estate.entity.*;
import java.util.ArrayList;
import java.util.List;

public record DealObstacle(String code, String title, String evidence, String step, String question, String doneWhen) {
    private static boolean filled(String s) { return s != null && !s.isBlank(); }

    static boolean overBudget(ReOpportunityEntity o, ReQuoteEntity q) {
        return q != null && Boolean.TRUE.equals(q.getSubscribable()) && filled(q.getCurrency())
                && q.getCurrency().equals(o.getBudgetCurrency()) && o.getBudgetMax() != null
                && (o.getBudgetMin() == null || o.getBudgetMin().compareTo(o.getBudgetMax()) <= 0)
                && q.getPayableTotalPrice() != null && q.getPayableTotalPrice().compareTo(o.getBudgetMax()) > 0;
    }

    static List<DealObstacle> analyze(ReOpportunityEntity o, ReQuoteEntity q, FeedbackSignal signal,
            ReFollowUpEntity latest, ReVisitAppointmentEntity visit, List<String> pending) {
        if (q != null && !Boolean.TRUE.equals(q.getSubscribable()))
            return List.of(new DealObstacle("QUOTE","报价待复核","原报价未通过房态、价格或有效期校验",
                    "先核对房态和审批记录，停用旧金额。","", "房源可售且新报价通过校验，或已换备选房源。"));
        var items = new ArrayList<DealObstacle>();
        if (overBudget(o,q)) {
            var gap = q.getPayableTotalPrice().subtract(o.getBudgetMax()).stripTrailingZeros().toPlainString();
            items.add(new DealObstacle("BUDGET","总价超预算","最近有效报价超出档案上限 " + gap + " " + q.getCurrency(),
                    "准备一套预算内备选，列出总价差和需要舍弃的条件。",
                    "如果按原预算选，哪些条件一定要保留？","客户选出预算内方案，或明确调整预算上限。"));
        }
        if (signal != null && signal.conflicts() != null && !signal.conflicts().isEmpty())
            items.add(new DealObstacle("CONFLICT","选房意见分歧","同时被收藏和排除 · " + String.join("、",signal.conflicts()),
                    "分别记录保留和排除的理由，找出共同底线。","这套房有哪些优点想保留，哪一点最难接受？",
                    "共同确认保留或排除这套房，并明确备选条件。"));
        if (visit != null && visit.getActualEndAt() != null && !pending.isEmpty()
                && (latest == null || latest.getOccurredAt() == null || latest.getOccurredAt().isBefore(visit.getActualEndAt())))
            items.add(new DealObstacle("VISIT","带看问题待核实","带看时记录 · " + String.join("、",pending),
                    "先查是否已答复，未答复的逐项核实来源和回复时间。","上次看房提到的问题，还有哪一项需要我补充资料？",
                    "逐项记录答复依据和客户反馈。"));
        if (Integer.valueOf(1).equals(o.getOldHomeSaleDependent()))
            items.add(new DealObstacle("SALE","旧房回款","档案注明购房依赖旧房出售"
                    + (filled(o.getOldHomeNotes()) ? " · " + o.getOldHomeNotes() : ""),
                    "把旧房预计回款日和新房付款日放在一起核对。","旧房目前到哪一步了？哪笔款到账后才方便安排新房付款？",
                    "明确回款与付款能否衔接，未定时约好下次核实日期。"));
        String concern = o.getBlockersText();
        if (filled(concern))
            items.add(new DealObstacle("PROFILE","档案顾虑","客户档案 · " + concern.strip(),
                    "先确认记录是否仍有效，再约定需要补充的资料和答复时间。",
                    "上次提到的顾虑，现在还有哪一点会影响您做决定？","客户确认顾虑已消除，或给出可接受的具体条件。"));
        String note = latest == null ? null : latest.getInterestsAndObjections();
        if (filled(note) && !(filled(concern) && concern.strip().equals(note.strip())))
            items.add(new DealObstacle("CONTACT","沟通关注点","最近一次有效沟通 · " + note.strip(),
                    "分清个人偏好和不能接受的条件，再筛选房源。","这点是一定要满足的，还是其他条件合适也可以商量？",
                    "记录必须满足的条件和可接受的替代方案。"));
        return List.copyOf(items);
    }
}
