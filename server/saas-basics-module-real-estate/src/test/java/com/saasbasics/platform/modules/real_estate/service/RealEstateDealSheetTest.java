package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.modules.real_estate.dto.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReUnitMapper.RecapRoom;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class RealEstateDealSheetTest {
    private final ReOpportunityDetailResponse detail = mock(ReOpportunityDetailResponse.class);

    private ReFamilyMemberResponse person(String... roles) {
        return new ReFamilyMemberResponse(1L,2L,3L,"母亲","不应展示真实姓名",List.of(roles),true,true,
                "138****0000",true,"PHONE",null,false,null,null);
    }

    @Test void protectsRestrictedProfilesAndDoesNotAssumeTheMainContactDecides() {
        when(detail.summaryRestricted()).thenReturn(true,false);
        assertThat(RealEstateDealSheet.build(detail,List.of(),null,List.of())).isNull();
        when(detail.familyMembers()).thenReturn(List.of(person("CONTACT","DECISION_MAKER")));
        var sheet = RealEstateDealSheet.build(detail,List.of(),null,List.of());
        assertThat(sheet.sections()).hasSize(6);
        assertThat(sheet.sections().get(1).lines()).containsExactly("母亲 · 主联系人、决策角色待核实");
        assertThat(sheet.toString()).doesNotContain("真实姓名","138****","PHONE");
        assertThat(sheet.checks()).extracting("topic").contains("共同决策","出资安排","购房目的","付款方式","总价上限");
    }

    @Test void respectsExplicitRolesAndExactAmountsAndSeparatesCandidatesFromInterest() {
        when(detail.familyMembers()).thenReturn(List.of(person("DECIDER","PAYER")));
        when(detail.paymentMethod()).thenReturn("MORTGAGE");
        when(detail.budgetCurrency()).thenReturn("USD");
        when(detail.budgetMin()).thenReturn(new BigDecimal("1250000.35"));
        when(detail.budgetMax()).thenReturn(new BigDecimal("1500000.10"));
        when(detail.downPaymentMax()).thenReturn(new BigDecimal("500000"));
        var rooms = List.of(new RecapRoom("江岸","301",null,null,null,null,"INTERESTED",1L,2),
                new RecapRoom("江岸","302",null,null,null,null,null,2L,2));
        var sheet = RealEstateDealSheet.build(detail,List.of(),null,rooms);
        assertThat(sheet.sections().get(2).lines()).containsExactly("总价 1,250,000.35–1,500,000.1 USD","按揭","首付 不超过 500,000 USD");
        assertThat(sheet.sections().get(3).lines()).containsExactly("带看时感兴趣 · 江岸 301");
        assertThat(sheet.checks()).extracting("topic").contains("月供上限").doesNotContain("共同决策","出资安排","总价上限");
    }

    @Test void labelsPreviousPlansWithoutClaimingTheyAreOverdue() {
        var visit = new ReVisitAppointmentEntity();
        visit.setNextPromise("核实车位");
        var row = new ReFollowUpEntity();
        row.setNextAction("准备朝南户型图");
        row.setNextDueAt(LocalDateTime.of(2025,3,1,10,0));
        row.setInterestsAndObjections("关注采光");
        var postponed = new ReFollowUpEntity();
        postponed.setDeferred(1);
        postponed.setNextAction("暂缓时的记录");
        var sheet = RealEstateDealSheet.build(detail,List.of(row,postponed),visit,List.of());
        assertThat(sheet.sections().get(5).lines()).containsExactly("带看约定 · 核实车位","跟进计划 · 准备朝南户型图（原定 2025-03-01 10:00）");
        assertThat(sheet.sections().get(4).lines()).containsExactly("关注点与异议 · 关注采光");
        assertThat(sheet.toString()).doesNotContain("已逾期","暂缓时的记录");
    }
}
