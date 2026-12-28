package com.saasbasics.platform.modules.real_estate.service;

import static com.saasbasics.platform.modules.real_estate.service.RealEstateSalesBriefService.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.ObjectProvider;

class RealEstateSalesBriefTest {
    final ReOpportunityEntity customer = new ReOpportunityEntity();
    final Feedback none = new Feedback(false, false);

    @Test void distinguishesVerifiedBudgetGapFromUnavailableOrInvalidQuotes() {
        customer.setBudgetCurrency("CNY");
        customer.setBudgetMax(new BigDecimal("950000"));
        var q = new ReQuoteEntity();
        q.setCurrency("CNY");
        q.setPayableTotalPrice(new BigDecimal("1000000.25"));
        var stale = DealObstacle.analyze(customer,q,null,null,null,List.of());
        assertThat(stale).extracting(DealObstacle::code).containsExactly("QUOTE");
        assertThat(stale.getFirst().question()).isEmpty();
        assertThat(stale.toString()).doesNotContain("1000000");
        q.setSubscribable(true);
        assertThat(DealObstacle.analyze(customer,q,null,null,null,List.of()).getFirst().evidence())
                .contains("50000.25 CNY");
        q.setCurrency("USD");
        assertThat(DealObstacle.analyze(customer,q,null,null,null,List.of())).isEmpty();
        q.setCurrency("CNY");
        customer.setBudgetMin(new BigDecimal("1200000"));
        assertThat(DealObstacle.analyze(customer,q,null,null,null,List.of())).isEmpty();
        assertThat(DealObstacle.analyze(customer,null,null,null,null,List.of())).isEmpty();
    }

    @Test void separatesDisagreementsAndSaleDependencyFromUnverifiedConcerns() {
        var signal = new com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.FeedbackSignal(
                LocalDateTime.now(),false,List.of(),List.of(),List.of("春江里 301"),false,List.of());
        customer.setOldHomeSaleDependent(1);
        customer.setBlockersText("通勤时间");
        var latest = new ReFollowUpEntity();
        latest.setInterestsAndObjections(" 通勤时间 ");
        var visit = new ReVisitAppointmentEntity();
        visit.setActualEndAt(LocalDateTime.of(2026,12,25,16,0));
        var pending = List.of("车位是否可租");
        var items = DealObstacle.analyze(customer,null,signal,latest,visit,pending);
        assertThat(items).extracting(DealObstacle::code).containsExactly("CONFLICT","VISIT","SALE","PROFILE");
        assertThat(items.getFirst().evidence()).contains("春江里 301");
        assertThat(items.get(1).evidence()).contains("车位是否可租");
        latest.setOccurredAt(visit.getActualEndAt().plusHours(1));
        assertThat(DealObstacle.analyze(customer,null,null,latest,visit,pending))
                .extracting(DealObstacle::code).containsExactly("SALE","PROFILE");
    }

    @Test void comparesOnlyValidQuotesInBudgetCurrency() {
        customer.setBudgetCurrency("CNY");
        customer.setBudgetMax(new BigDecimal("1250000"));
        var q = new ReQuoteEntity();
        q.setCurrency("CNY");
        q.setPayableTotalPrice(new BigDecimal("1300000.00"));
        var facts = new Facts(false,false,null,null,null,none,q);
        assertThat(build(customer,facts).plan().action()).isEqualTo("TRADE");
        q.setSubscribable(true);
        assertThat(build(customer,facts).plan().action()).isEqualTo("MATCH");
        assertThat(build(customer,facts).evidence()).contains("最近报价比预算上限高 50000 CNY");
        q.setCurrency("USD");
        assertThat(build(customer,facts).plan().action()).isEqualTo("FOLLOW");
    }

    @Test void doesNotSuggestOutreachWhenPausedOrConverted() {
        customer.setNextAction("明天打电话");
        for (var facts : List.of(new Facts(true,false,null,null,null,none,null),
                new Facts(false,true,null,null,null,none,null))) {
            var b = build(customer,facts);
            assertThat(b.plan().action()).isEqualTo("STOP");
            assertThat(b.plan().question()).isNull();
            assertThat(b.commitment()).isNull();
        }
        customer.setStage("LOST");
        assertThat(build(customer,new Facts(false,false,null,null,null,none,null)).plan().action()).isEqualTo("STOP");
    }

    @Test void checksOnlyVisibleReactionsOnSameShare() throws Exception {
        var json = new ObjectMapper();
        var grant = new ReShareGrantEntity();
        var yes = Map.of("scope","GROUP","payload","{\"reactions\":{\"301\":\"FAVORITE\"}}");
        var no = "{\"reactions\":{\"301\":\"EXCLUDE\"},\"revisit\":true}";
        grant.setMemberFeedbackJson(json.writeValueAsString(Map.of("a",yes,"b",Map.of("scope","PRIVATE","payload",no))));
        assertThat(feedback(json,List.of(grant))).isEqualTo(none);
        grant.setMemberFeedbackJson(json.writeValueAsString(Map.of("b",Map.of("scope","ADVISOR_ONLY","payload",no))));
        assertThat(feedback(json,List.of(grant))).isEqualTo(new Feedback(false,true));
        grant.setMemberFeedbackJson(json.writeValueAsString(Map.of("a",yes,"b",Map.of("scope","GROUP","payload",no))));
        var votes = feedback(json,List.of(grant));
        assertThat(votes).isEqualTo(new Feedback(true,true));
        assertThat(build(customer,new Facts(false,false,null,null,null,votes,null)).plan().action()).isEqualTo("FOLLOW");
    }

    @Test void deferralSuppressesOutstandingRevisitRequests() {
        var follow = new ReFollowUpEntity();
        follow.setDeferred(1);
        follow.setDeferReason("等出差回来");
        var b = build(customer,new Facts(false,false,follow,null,null,new Feedback(false,true),null));
        assertThat(b.plan().action()).isEqualTo("STOP");
        assertThat(b.plan().question()).isNull();
        assertThat(b.evidence()).contains("已暂缓跟进 · 等出差回来");
    }

    @Test void honorsAppointmentsAndCommunication() {
        var again = new Feedback(false,true);
        var visit = new ReVisitAppointmentEntity();
        visit.setNextPromise("核实车位");
        var follow = new ReFollowUpEntity();
        follow.setQuoteOrSummary("希望看三居");
        var b = build(customer,new Facts(false,false,follow,visit,null,again,null));
        assertThat(b.evidence()).contains("有效沟通 · 希望看三居","已带看 · 核实车位");
        assertThat(b.plan().action()).isEqualTo("VISIT");
        assertThat(build(customer,new Facts(false,false,follow,visit,visit,again,null)).plan().action()).isEqualTo("FOLLOW");
    }

    @Test void checksAccessBeforeReadingAdditionalFacts() {
        var security = mock(RealEstateSecurityService.class);
        var opportunities = mock(ReOpportunityMapper.class);
        var follow = mock(RealEstateFollowUpAndVisitService.class);
        var service = new RealEstateSalesBriefService(opportunities,security,null,null,null,null,null,follow,null,null,null,null,null,null);
        var actor = new AuthPrincipal(10L,10L,"t",101L,"a","a","TENANT","ENABLED",LocalDateTime.now().plusHours(1),
                List.of("biz_real_estate:query"),List.of(),List.of(),List.of());
        AuthContext.set(actor);
        try {
            when(opportunities.selectById(12L)).thenReturn(customer);
            doThrow(new BizException("FORBIDDEN","拒绝")).when(security).requireOpportunityDetails(customer,actor);
            assertThatThrownBy(() -> service.read(12L)).isInstanceOf(BizException.class);
            var standard = mock(ReAiStandardMapper.class);
            var journey = new RealEstateAiStandardService(standard, opportunities, security, null, null);
            assertThatThrownBy(() -> journey.analyzeCustomerFullJourney(12L)).isInstanceOf(BizException.class);
            verifyNoInteractions(follow, standard);
        } finally { AuthContext.clear(); }
    }

    @Test @SuppressWarnings("unchecked")
    void modelNeverSeesFreeTextAndCannotReturnQuotedPrices() {
        var gateway = mock(AiGatewayFacade.class);
        ObjectProvider<AiGatewayFacade> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(gateway);
        customer.setBlockersText("个人记录");
        customer.setNextAction("联系客户");
        var service = spy(new RealEstateSalesBriefService(null,null,null,null,null,null,null,null,null,provider,null,null,null,null));
        doReturn(build(customer,new Facts(false,false,null,null,null,none,null))).when(service).read(1L);
        var command = ArgumentCaptor.forClass(AiGatewayFacade.ChatCompletionCommand.class);
        when(gateway.complete(command.capture())).thenReturn(new AiGatewayFacade.ChatCompletionOutput("r","m","100万可以吗？",1,2,3));
        assertThatThrownBy(() -> service.question(1L)).isInstanceOf(BizException.class);
        assertThat(command.getValue().messages().toString()).doesNotContain("个人记录","联系客户");
    }

    @Test void comparesFreshRoomsAgainstFirstAndDoesNotInventAnOffer() {
        var a = new ReUnitMapper.RecapRoom("示例项目","301","三居",null,new BigDecimal("1200000"),"CNY","INTERESTED",1L,1);
        var b = new ReUnitMapper.RecapRoom("示例项目","302","两居",null,new BigDecimal("1150000"),"CNY",null,2L,1);
        assertThat(compare(List.of(a,b))).anyMatch(line -> line.contains("感兴趣 301"))
                .anyMatch(line -> line.contains("备选 302") && line.contains("低 50000"));
        assertThat(compare(List.of())).hasSize(1).first().asString().contains("暂无");
    }
}
