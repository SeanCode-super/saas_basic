package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.*;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateReviewedNoteService.Request;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.FollowUpCreateRequest;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.*;
import org.mockito.ArgumentCaptor;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class RealEstateReviewedNoteTest {
    final ReOpportunityMapper opportunities = mock(ReOpportunityMapper.class);
    final ReFamilyMemberMapper members = mock(ReFamilyMemberMapper.class);
    final RealEstateSalesBriefService briefs = mock(RealEstateSalesBriefService.class);
    final RealEstateOpportunityService profiles = mock(RealEstateOpportunityService.class);
    final RealEstateFollowUpAndVisitService follow = mock(RealEstateFollowUpAndVisitService.class);
    final RealEstateSecurityService security = mock(RealEstateSecurityService.class);
    final RealEstateReviewedNoteService service = new RealEstateReviewedNoteService(opportunities,members,security,
            briefs,profiles,follow,mock(RealEstateV13CompletionService.class),new ObjectMapper());
    final ReOpportunityEntity opp = new ReOpportunityEntity();
    final LocalDateTime now = LocalDateTime.now().withNano(0);

    void login(boolean edit) {
        AuthContext.set(new AuthPrincipal(10L,10L,"t",1L,"a","a","TENANT","ENABLED",now.plusHours(2),
                List.of("biz_real_estate:query","biz_real_estate:followup",edit ? "biz_real_estate:update" : "other"),
                List.of(),List.of(),List.of()));
    }

    @BeforeEach void setup() {
        login(true);
        opp.setId(4L); opp.setTenantId(10L); opp.setVersion(5); opp.setBlockersText("采光");
        opp.setBudgetCurrency("CNY"); opp.setBudgetMin(new BigDecimal("1800000"));
        when(opportunities.lockForNeeds(10L,4L)).thenReturn(opp);
        when(opportunities.updateById(opp)).thenReturn(1);
        when(briefs.read(4L)).thenReturn(RealEstateSalesBriefService.build(opp,new RealEstateSalesBriefService.Facts(
                false,false,null,null,null,new RealEstateSalesBriefService.Feedback(false,false),null)));
    }
    @AfterEach void clear() { AuthContext.clear(); }

    Request note(Long member, LocalDateTime due) {
        return new Request(5,"CALL","客户希望增加车位",true,new BigDecimal("2300000"),"朝南三居",
                "车位不足",member,null,due==null?null:"发户型图",due,null,null);
    }

    @Test void appendsConcernAndBlocksReplayBeforeSecondFollowUp() {
        var request=note(null,now.plusDays(1));
        assertThat(service.save(4L,request)).isTrue();
        assertThat(opp.getBlockersText()).isEqualTo("采光；车位不足");
        assertThat(opp.getBudgetMax()).isEqualByComparingTo("2300000");
        assertThatThrownBy(()->service.save(4L,request)).isInstanceOf(BizException.class);
        verify(profiles).addPreference(eq(4L),any());
        var saved=ArgumentCaptor.forClass(FollowUpCreateRequest.class);
        verify(follow).addFollowUp(saved.capture());
        assertThat(saved.getValue().nextDueAt()).isEqualTo(now.plusDays(1));
        assertThat(saved.getValue().intentLevel()).isNull();
    }

    @Test void noEditPermissionCanOnlySavePlainContact() {
        login(false);
        assertThatThrownBy(()->service.save(4L,note(null,null))).isInstanceOf(BizException.class);
        verify(opportunities,never()).lockForNeeds(any(),any());
        service.save(4L,new Request(5,"WECHAT","确认需求",true,null,null,null,null,null,null,null,null,null));
        verify(follow).addFollowUp(any());
        verifyNoInteractions(profiles,members);
        assertThat(opp.getBlockersText()).isEqualTo("采光");
    }

    @Test void rejectsOtherFamilyAndPreservesPriorRoles() {
        assertThatThrownBy(()->service.save(4L,note(9L,null))).isInstanceOf(BizException.class).hasMessageContaining("本次购房");
        verifyNoInteractions(follow);
        var json=new ObjectMapper();
        String roles=RealEstateReviewedNoteService.withDecider(json,"[\"PAYER\",\"CONTACT\"]");
        assertThat(roles).isEqualTo("[\"PAYER\",\"CONTACT\",\"DECIDER\"]");
        assertThat(RealEstateReviewedNoteService.withDecider(json,roles)).isEqualTo(roles);
    }

    @Test void invalidTimesConflictingPlansAndCrossCurrencyFailBeforeWriting() {
        assertThatThrownBy(()->service.save(4L,note(null,now.minusDays(1)))).isInstanceOf(BizException.class);
        opp.setNextAction("已有安排");
        assertThatThrownBy(()->service.save(4L,note(null,now.plusDays(1)))).isInstanceOf(BizException.class);
        opp.setBudgetCurrency("USD");
        assertThatThrownBy(()->service.save(4L,note(null,null))).isInstanceOf(BizException.class);
        verify(opportunities,never()).updateById(opp);
        verifyNoInteractions(follow);
    }
}
