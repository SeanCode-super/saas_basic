package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.modules.real_estate.dto.ReAiEmpowermentDtos.PublicAdvisorResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.PublicShareUnitCard;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Currency;
import java.util.List;
import java.util.Objects;

/** Uses only the guest-visible, live inventory projection. No prompts, stored questions or model access. */
final class RealEstatePublicShareFaq {
    private static final String PRICES = "各套房的总价是多少？";
    private static final String MINIMUM = "哪套房总价最低？";
    private static final String DETAILS = "各套房的户型和面积是多少？";
    private static final List<String> QUESTIONS = List.of(PRICES, MINIMUM, DETAILS);

    private RealEstatePublicShareFaq() {}

    static PublicAdvisorResponse answer(String question, List<PublicShareUnitCard> units) {
        if (units == null || units.isEmpty()) return reply("当前没有可核验的房源，请联系顾问更新清单。", List.of());
        return switch (question) {
            case PRICES, "总价", "价格" -> reply("以下是当前清单的公示总价，成交价请向顾问核实。",
                    units.stream().map(RealEstatePublicShareFaq::price).toList());
            case MINIMUM, "几套方案里哪套总价门槛最低？" -> lowest(units);
            case DETAILS -> reply("当前可查看的户型和面积如下。", units.stream().map(unit ->
                    room(unit) + " · " + text(unit.layoutText(), "户型待核实") + " · "
                            + (positive(unit.areaSqm()) ? number(unit.areaSqm()) + "㎡" : "面积待核实")).toList());
            default -> reply("这里只核对清单内的房源信息。其他问题请在选房意见中留言，由顾问核实。", List.of());
        };
    }

    private static PublicAdvisorResponse lowest(List<PublicShareUnitCard> units) {
        if (units.stream().anyMatch(unit -> !priced(unit)))
            return reply("有房源的总价或币种待核实，暂不能比较。", List.of());
        if (units.stream().map(PublicShareUnitCard::currency).distinct().count() != 1)
            return reply("清单内币种不同，暂不能比较总价。", List.of());
        var min = units.stream().map(PublicShareUnitCard::totalPrice).min(BigDecimal::compareTo).orElseThrow();
        var matches = units.stream().filter(unit -> unit.totalPrice().compareTo(min) == 0)
                .map(RealEstatePublicShareFaq::price).toList();
        String label = units.size() == 1 ? "当前清单只有一套房源。" :
                matches.size() > 1 ? "当前清单中以下房源的公示总价并列最低。" : "当前清单中公示总价最低的房源如下。";
        return reply(label, matches);
    }

    private static boolean priced(PublicShareUnitCard unit) {
        if (!positive(unit.totalPrice()) || unit.currency() == null) return false;
        try {
            return Currency.getInstance(unit.currency()).getDefaultFractionDigits() >= 0;
        } catch (IllegalArgumentException ignored) {
            return false;
        }
    }

    private static String price(PublicShareUnitCard unit) {
        return room(unit) + " · " + (priced(unit) ? unit.currency() + " " + number(unit.totalPrice()) : "总价待核实");
    }

    private static String room(PublicShareUnitCard unit) {
        return (Objects.toString(unit.projectName(), "").trim() + " " + text(unit.unitLabel(), "房号待核实")).trim();
    }

    private static String text(String value, String missing) {
        return value == null || value.isBlank() ? missing : value.trim();
    }

    private static boolean positive(BigDecimal value) { return value != null && value.signum() > 0; }
    private static String number(BigDecimal value) { return value.stripTrailingZeros().toPlainString(); }

    private static PublicAdvisorResponse reply(String answer, List<String> facts) {
        return new PublicAdvisorResponse(answer, facts, QUESTIONS, "LOCAL_FACTS", LocalDateTime.now());
    }
}
