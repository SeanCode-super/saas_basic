package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.modules.real_estate.dto.ReOpportunityDetailResponse;
import com.saasbasics.platform.modules.real_estate.entity.ReFollowUpEntity;
import com.saasbasics.platform.modules.real_estate.entity.ReVisitAppointmentEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReUnitMapper.RecapRoom;
import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;

public record RealEstateDealSheet(List<Section> sections, List<Check> checks, List<DealObstacle> obstacles,
        RealEstateCustomerPromises.Book promises, RealEstateSalesSignals.Book signals) {
    RealEstateDealSheet withActions(List<DealObstacle> items, RealEstateCustomerPromises.Book book,
                                    RealEstateSalesSignals.Book signals) {
        return new RealEstateDealSheet(sections, checks, items, book, signals);
    }

    public record Section(String title, List<String> lines, String emptyHint) {}
    public record Check(String topic, String question) {}

    private static boolean filled(String value) { return value != null && !value.isBlank(); }
    private static String date(LocalDateTime value) {
        return value == null ? "" : value.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")) + " ";
    }

    private static void range(List<String> target, String label, BigDecimal low, BigDecimal high, String currency) {
        if (low == null && high == null) return;
        if (low != null && high != null && low.compareTo(high) > 0) {
            target.add(label + "上下限有误，请核对档案");
            return;
        }
        var fmt = NumberFormat.getNumberInstance(Locale.CHINA);
        fmt.setMaximumFractionDigits(20);
        String amount = low == null ? "不超过 " + fmt.format(high)
                : high == null ? "至少 " + fmt.format(low)
                : low.compareTo(high) == 0 ? fmt.format(low) : fmt.format(low) + "–" + fmt.format(high);
        target.add(label + " " + amount + ("CNY".equals(currency) ? " 元" : filled(currency) ? " " + currency : "（币种待核实）"));
    }

    static RealEstateDealSheet build(ReOpportunityDetailResponse d, List<ReFollowUpEntity> history,
            ReVisitAppointmentEntity visit, List<RecapRoom> rooms) {
        if (d.summaryRestricted()) return null;
        var goal = new ArrayList<String>();
        var people = new ArrayList<String>();
        var finance = new ArrayList<String>();
        var units = new ArrayList<String>();
        var risks = new ArrayList<String>();
        var promises = new LinkedHashSet<String>();
        var checks = new ArrayList<Check>();

        if (filled(d.purpose())) goal.add(switch (d.purpose()) {
            case "SELF_USE" -> "自住";
            case "IMPROVE" -> "改善置换";
            case "INVEST" -> "投资";
            default -> d.purpose();
        });
        if (d.plannedDecisionDate() != null) goal.add("计划决定 " + d.plannedDecisionDate());
        if (d.plannedMoveInDate() != null) goal.add("预计入住 " + d.plannedMoveInDate());
        if (filled(d.intentBasis())) goal.add("意向依据 · " + d.intentBasis());
        for (var p : d.preferences()) {
            if (!filled(p.content())) continue;
            String text = (p.confirmedJoint() ? "家庭已确认 · " : "") + p.content();
            switch (Objects.toString(p.requirementLevel(),"")) {
                case "EXCLUDED" -> risks.add("明确排除 · " + text);
                case "REQUIRED" -> goal.add("必须满足 · " + text);
                case "PREFERRED" -> goal.add("优先考虑 · " + text);
                default -> goal.add("需求记录 · " + text);
            }
        }

        boolean decider = false, payer = false;
        for (var m : d.familyMembers()) {
            var roles = m.roles() == null ? List.<String>of() : m.roles();
            var labels = new ArrayList<String>();
            if (m.isPrimaryContact()) labels.add("主联系人");
            if (roles.contains("DECIDER") || (roles.contains("DECISION_MAKER")
                    && !(m.isPrimaryContact() && roles.contains("CONTACT")))) {
                labels.add("决策人");
                decider = true;
            } else if (roles.contains("DECISION_MAKER")) {
                // Legacy records could automatically assign this role to the first contact.
                labels.add("决策角色待核实");
            }
            if (roles.contains("PAYER")) { labels.add("出资人"); payer = true; }
            if (roles.contains("CO_BUYER")) labels.add("共同买受人");
            if (labels.isEmpty()) continue;
            String name = filled(m.salutation()) ? m.salutation() : "家庭成员";
            people.add(name + " · " + String.join("、",labels));
        }

        range(finance,"总价",d.budgetMin(),d.budgetMax(),d.budgetCurrency());
        if (filled(d.paymentMethod())) finance.add(switch(d.paymentMethod()) {
            case "MORTGAGE" -> "按揭";
            case "FULL" -> "全款";
            case "INSTALLMENT" -> "首付分期";
            default -> d.paymentMethod();
        });
        range(finance,"首付",d.downPaymentMin(),d.downPaymentMax(),d.budgetCurrency());
        range(finance,"月供",d.monthlyPayMin(),d.monthlyPayMax(),d.budgetCurrency());

        for (var room : rooms) {
            if ("INTERESTED".equals(room.decision()) || "CONSIDERING".equals(room.decision())) {
                units.add(("INTERESTED".equals(room.decision()) ? "带看时感兴趣" : "带看时考虑中")
                        + " · " + room.projectName() + " " + room.unitLabel());
            }
        }
        for (var p : d.candidateProjects()) {
            if (filled(p.projectName()) && "CONSIDERING".equals(p.status())) units.add("候选项目 · " + p.projectName());
        }

        if (filled(d.blockersText())) risks.addFirst("档案 · " + d.blockersText());
        if (d.oldHomeSaleDependent()) risks.addFirst("依赖旧房出售" + (filled(d.oldHomeNotes()) ? " · " + d.oldHomeNotes() : ""));
        if (visit != null && filled(visit.getNextPromise()))
            promises.add(date(visit.getActualEndAt() == null ? visit.getScheduledStartAt() : visit.getActualEndAt())
                    + "带看约定 · " + visit.getNextPromise());
        for (var row : history) {
            if (Integer.valueOf(1).equals(row.getDeferred())) continue;
            if (filled(row.getInterestsAndObjections()))
                risks.add(date(row.getOccurredAt()) + "关注点与异议 · " + row.getInterestsAndObjections());
            if (filled(row.getNextAction()))
                promises.add(date(row.getOccurredAt()) + "跟进计划 · " + row.getNextAction()
                        + (row.getNextDueAt() == null ? "" : "（原定 " + date(row.getNextDueAt()).trim() + "）"));
        }

        if (!filled(d.purpose())) checks.add(new Check("购房目的","这次考虑买房，最想解决现在住房的哪个问题？"));
        if (!decider) checks.add(new Check("共同决策","最后选定房子前，您还想和谁一起商量？"));
        if (d.budgetMax() == null) checks.add(new Check("总价上限","把装修和其他支出留出来后，您希望房款控制在多少以内？"));
        if (!filled(d.paymentMethod())) checks.add(new Check("付款方式","您倾向怎么安排房款？"));
        if ("MORTGAGE".equals(d.paymentMethod()) && d.monthlyPayMax() == null)
            checks.add(new Check("月供上限","每月还款控制在多少，生活开支会比较宽松？"));
        if (!payer) checks.add(new Check("出资安排","准备房款时，还有哪位家人需要一起确认付款安排？"));
        if (d.plannedDecisionDate() == null) checks.add(new Check("决策时间","您希望什么时候定下来？"));

        return new RealEstateDealSheet(List.of(
                new Section("购房打算",goal,"尚未记录购房目的或需求"),
                new Section("家庭分工",people,"尚未记录决策或出资角色"),
                new Section("资金安排",finance,"尚未记录预算及付款方式"),
                new Section("意向房源",units,"暂无已记录的候选项目或带看意向"),
                new Section("成交顾虑",risks,"尚未记录影响决定的因素"),
                new Section("历史约定",List.copyOf(promises),"近期跟进与带看未记录约定")),checks,List.of(),null,null);
    }
}
