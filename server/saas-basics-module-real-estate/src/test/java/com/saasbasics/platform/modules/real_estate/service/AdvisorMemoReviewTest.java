package com.saasbasics.platform.modules.real_estate.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorMemoDtos.Quote;
import com.saasbasics.platform.modules.real_estate.entity.ReOpportunityEntity;
import java.math.BigDecimal;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class AdvisorMemoReviewTest {
    private final ReOpportunityEntity customer = new ReOpportunityEntity();

    @ParameterizedTest
    @ValueSource(strings = {
            "希望月供不超过8000块", "希望月供不超过八千块", "希望月供不超过８０００块", "月供不超过八千块",
            "希望每月还八千五", "希望控制在八千以内", "希望总共八〇〇〇", "希望捌仟圓整", "希望付款两千多",
            "希望控制在八Ｋ", "希望按揭低一点", "想要降低月供", "想要八百块钱", "希望还贷不超过８，０００块",
            "希望压到8,000.50", "希望付８　０００", "希望付８\u200b０００", "希望贷款利率低"
    })
    void moneyAndSpokenNumbersRequireReviewWithoutRewritingTheSource(String amount) {
        var quotes = AdvisorMemoReview.quotes(amount + "。喜欢安静。", customer, Set.of());
        assertThat(quotes).extracting(Quote::text).containsExactly(amount, "喜欢安静");
        assertThat(quotes).extracting(Quote::reason).containsExactly("KEY", "NEW");
    }

    @ParameterizedTest
    @CsvSource({
            "本人喜欢高楼层,配偶不喜欢高楼层",
            "本人喜欢高楼层,配偶不太喜欢高楼层",
            "本人喜欢高楼层,家人不怎么喜欢高层",
            "本人喜欢高楼层,家人并不特别喜欢高楼层",
            "本人喜欢高楼层,家人不 太 喜欢高 楼 层",
            "本人喜欢高楼层,配偶不大能接受高楼层",
            "本人喜欢高楼层,爱人讨厌高楼层",
            "需要电梯,不需要电梯",
            "本人希望有露台,配偶没那么喜欢露台",
            "本人喜欢明厨,配偶反对明厨",
            "本人想要书房,家人不太喜欢书房",
            "本人希望有储物间,配偶不想要储物间"
    })
    void disagreementBlocksBothDirectionsIncludingPriorPreferences(String positive, String negative) {
        var quotes = AdvisorMemoReview.quotes(positive + "。" + negative + "。喜欢安静。", customer, Set.of());
        assertThat(quotes).extracting(Quote::text).containsExactly(positive, negative, "喜欢安静");
        assertThat(quotes).extracting(Quote::reason).containsExactly("CONFLICT", "CONFLICT", "NEW");
        assertThat(AdvisorMemoReview.quotes(positive, customer, Set.of(negative)))
                .extracting(Quote::reason).containsExactly("CONFLICT");
        assertThat(AdvisorMemoReview.quotes(negative, customer, Set.of(positive)))
                .extracting(Quote::reason).containsExactly("CONFLICT");
        assertThat(AdvisorMemoReview.quotes(negative, customer, Set.of()))
                .extracting(Quote::reason).containsExactly("CHECK");
    }

    @ParameterizedTest
    @CsvSource({"本人只接受高楼层,配偶只接受低楼层", "本人只要低层,配偶倾向高层", "家人喜欢高层,我希望低楼层",
            "本人希望靠近地铁,配偶希望远离地铁", "本人喜欢精装,配偶喜欢毛坯",
            "本人希望开放式厨房,配偶希望封闭式厨房", "本人喜欢底层,配偶喜欢高层",
            "本人偏好中楼层,配偶希望低层", "希望紧邻学校,家人想要远离学校"})
    void oppositePositivePreferencesRequireReview(String first, String second) {
        assertThat(AdvisorMemoReview.quotes(first + "。" + second + "。喜欢安静。", customer, Set.of()))
                .extracting(Quote::reason).containsExactly("CONFLICT", "CONFLICT", "NEW");
        assertThat(AdvisorMemoReview.quotes(first, customer, Set.of(second)))
                .extracting(Quote::reason).containsExactly("CONFLICT");
        assertThat(AdvisorMemoReview.quotes(second, customer, Set.of(first)))
                .extracting(Quote::reason).containsExactly("CONFLICT");
    }

    @ParameterizedTest
    @ValueSource(strings = {"本人喜欢高楼层而配偶更希望低楼层", "本人希望靠近地铁但配偶更希望远离地铁", "喜欢毛坯却又想要精装"})
    void unpunctuatedSpeechNeedsReview(String line) {
        assertThat(AdvisorMemoReview.quotes(line+"。喜欢安静。", customer, Set.of()))
                .extracting(Quote::reason).containsExactly("CHECK","NEW");
    }

    @Test
    void differentLocationsAndSameOpinionsDoNotCreateFalseConflicts() {
        var lines="本人希望靠近地铁。配偶希望远离高速。本人希望开放式厨房。配偶喜欢开放式厨房。喜欢安静。";
        assertThat(AdvisorMemoReview.quotes(lines, customer, Set.of())).hasSize(5)
                .extracting(Quote::reason).containsOnly("NEW");
    }

    @Test
    void positivePreferencesAreStillBatchableAndKnownPhrasesStayExcluded() {
        var quotes = AdvisorMemoReview.quotes("希望有露台。看重采光。喜欢明厨。喜欢三居。喜欢安静。看重采光。",
                customer, Set.of("喜欢明厨"));
        assertThat(quotes).extracting(Quote::text).containsExactly("希望有露台", "看重采光", "喜欢三居", "喜欢安静");
        assertThat(quotes).extracting(Quote::reason).containsOnly("NEW");
        assertThat(quotes).extracting(Quote::id).containsExactly(0, 1, 2, 3);
    }

    @Test
    void bothReportedUiSamplesOnlyOfferQuietForBatchAcceptance() {
        for (String amount : new String[]{"八千", "８０００"}) {
            String note = "希望月供不超过" + amount + "块。本人喜欢高楼层。配偶不太喜欢高楼层。喜欢安静。";
            var quotes = AdvisorMemoReview.quotes(note, customer, Set.of());
            assertThat(quotes).extracting(Quote::reason).containsExactly("KEY", "CONFLICT", "CONFLICT", "NEW");
            assertThat(quotes).filteredOn(q -> q.reason().equals("NEW")).extracting(Quote::text)
                    .containsExactly("喜欢安静");
        }
    }

    @Test
    void budgetComparisonUsesNormalizedDigitsButKeepsTheQuote() {
        customer.setBudgetCurrency("CNY");
        customer.setBudgetMax(new BigDecimal("6300000"));
        var quotes = AdvisorMemoReview.quotes("预算６５０万。喜欢采光。可能要顶楼。希望有阳台。不要阳台。",
                customer, Set.of());
        assertThat(quotes.getFirst().text()).isEqualTo("预算６５０万");
        assertThat(quotes).extracting(Quote::reason).containsExactly("CONFLICT", "NEW", "CHECK", "CONFLICT", "CONFLICT");
    }
}
