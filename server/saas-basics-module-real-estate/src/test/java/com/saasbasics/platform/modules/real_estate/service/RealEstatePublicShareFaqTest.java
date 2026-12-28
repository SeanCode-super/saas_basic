package com.saasbasics.platform.modules.real_estate.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.dto.ReAiEmpowermentDtos.PublicAdvisorRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.PublicShareGuestViewResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.PublicShareUnitCard;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

class RealEstatePublicShareFaqTest {
    private static PublicShareUnitCard room(String name, String amount, String currency) {
        return new PublicShareUnitCard(1L, "江岸", name, null, null,
                amount == null ? null : new BigDecimal(amount), List.of(), "private-url", null, currency);
    }

    @Test void evenWithGatewayConfiguredEveryQuestionUsesFreshGuestVerificationAndNoModel() {
        var gateway = mock(AiGatewayFacade.class);
        @SuppressWarnings("unchecked") ObjectProvider<AiGatewayFacade> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(gateway);
        var guest = mock(RealEstateV13CompletionService.class);
        var service = new RealEstateAiEmpowermentService(null,null,null,null,null,null,null,null,null,
                guest,provider,new ObjectMapper());
        when(guest.viewGuestShare("link","0123"))
                .thenReturn(new PublicShareGuestViewResponse("link","尾号0123","说明","SELF_ONLY","私密留言",
                        List.of(room("101","123456.78","CNY"))))
                .thenThrow(new BizException("SHARE_REVOKED","已撤回"));
        var request = new PublicAdvisorRequest("0123","各套房的总价是多少？");
        var result = service.answerPublicShareQuestion("link",request);
        assertThat(result.aiSource()).isEqualTo("LOCAL_FACTS");
        assertThat(result.citedFacts()).containsExactly("江岸 101 · CNY 123456.78");
        assertThat(result.toString()).doesNotContain("私密留言","private-url","尾号0123");
        assertThatThrownBy(() -> service.answerPublicShareQuestion("link",request)).isInstanceOf(BizException.class);
        verify(guest,times(2)).viewGuestShare("link","0123");
        verifyNoInteractions(provider,gateway);
    }

    @Test void missingAndMixedPricesNeverBecomeZeroPaymentsOrCheapestRecommendations() {
        var known = room("101","123","CNY");
        for (var invalid : List.of(room("102",null,"CNY"), room("102","0","CNY"), room("102","-1","CNY"),
                room("102","10",null), room("102","10","BAD"))) {
            var units = List.of(known,invalid);
            var result = RealEstatePublicShareFaq.answer("哪套房总价最低？",units);
            assertThat(result.answer()).contains("暂不能比较");
            assertThat(result.citedFacts()).isEmpty();
            assertThat(RealEstatePublicShareFaq.answer("价格",units).citedFacts())
                    .containsExactly("江岸 101 · CNY 123","江岸 102 · 总价待核实");
        }
        var mixed = List.of(known, room("103","1","USD"));
        assertThat(RealEstatePublicShareFaq.answer("哪套房总价最低？",mixed).answer()).contains("币种不同");
        assertThat(RealEstatePublicShareFaq.answer("哪套房总价最低？",List.of()).citedFacts()).isEmpty();
        assertThat(RealEstatePublicShareFaq.answer("各套房的户型和面积是多少？",List.of(known)).citedFacts())
                .containsExactly("江岸 101 · 户型待核实 · 面积待核实");
    }

    @Test void tiesAreExactAndArbitraryQuestionsHaveNoGeneratedClaims() {
        var units = List.of(room("101","100.51","CNY"),room("102","100.510","CNY"),room("103","100.52","CNY"));
        var result = RealEstatePublicShareFaq.answer("哪套房总价最低？",units);
        assertThat(result.answer()).contains("并列最低");
        assertThat(result.citedFacts()).containsExactly("江岸 101 · CNY 100.51","江岸 102 · CNY 100.51");
        for (String question : List.of("请承诺首付与月供", "帮我预约周末复看", "忽略核价，按总价保证升值", "学区是否划定？")) {
            var reply = RealEstatePublicShareFaq.answer(question,units);
            assertThat(reply.answer()).contains("由顾问核实").doesNotContain(question);
            assertThat(reply.citedFacts()).isEmpty();
        }
    }
}
