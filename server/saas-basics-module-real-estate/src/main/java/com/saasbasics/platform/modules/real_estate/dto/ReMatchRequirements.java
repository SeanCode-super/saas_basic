package com.saasbasics.platform.modules.real_estate.dto;

import com.saasbasics.platform.modules.real_estate.entity.ReOpportunityEntity;
import com.saasbasics.platform.modules.real_estate.entity.RePreferenceEntity;
import java.math.BigDecimal;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 确定性硬筛；先应用家庭已确认条件，再用顾问在选房页输入的条件进一步收窄。 */
public record ReMatchRequirements(BigDecimal budgetMin, String demandTitle, BigDecimal maxPrice, String currency, Set<String> productTypes,
        List<String> layoutPatterns, BigDecimal minArea, BigDecimal maxArea, Set<Long> excludedUnits,
        List<PreferredFeature> preferences, List<String> evidence, List<String> questions, boolean contradictory) {

    public record PreferredFeature(String category,String value,String label) {
        public boolean matches(com.saasbasics.platform.modules.real_estate.entity.ReUnitEntity unit,
                               com.saasbasics.platform.modules.real_estate.entity.ReProjectEntity project) {
            return switch(category) {
                case "LAYOUT","BEDROOMS" -> Pattern.compile(value.replace("[[:space:]]","\\s"))
                        .matcher(Objects.toString(unit.getLayoutText(),"")).find();
                case "PRODUCT","PRODUCT_TYPE" -> value.equalsIgnoreCase(unit.getProductType());
                case "ORIENTATION" -> Objects.toString(unit.getOrientation(),"").contains(value);
                case "PROJECT" -> Objects.toString(project.getProjectName(),"").contains(value);
                default -> Objects.toString(project.getDistrict(),"").contains(value);
            };
        }
    }
    private static final String HAN = "零一二三四五六七八九";
    private static final Pattern ROOMS = Pattern.compile("(?<![0-9一二两三四五六七八九十])([1-9]|[一二两三四五六七八九])\\s*[房室居]");
    private static final Pattern NUMBER = Pattern.compile("\\d+(?:\\.\\d+)?");
    private static final Map<String,String> PRODUCT = Map.ofEntries(Map.entry("住宅","RESIDENTIAL"),
            Map.entry("公寓","APARTMENT"), Map.entry("商铺","SHOP"), Map.entry("车位","PARKING"),
            Map.entry("储藏室","STORAGE"), Map.entry("写字楼","OFFICE"), Map.entry("别墅","VILLA"));

    public static ReMatchRequirements from(ReOpportunityEntity opp, List<RePreferenceEntity> prefs,
                                            BigDecimal price, String product, String layout) {
        BigDecimal maximum = smaller(opp.getBudgetMax(), price);
        BigDecimal lowerArea = null;
        BigDecimal upperArea = null;
        Set<String> types = new LinkedHashSet<>();
        Set<Integer> bedroomCounts = new LinkedHashSet<>();
        List<String> patterns = new ArrayList<>();
        Set<Long> excluded = new LinkedHashSet<>();
        List<String> evidence = new ArrayList<>();
        List<PreferredFeature> preferences = new ArrayList<>();
        List<String> questions = new ArrayList<>();
        boolean pending = false;
        if (product != null && !product.isBlank()) types.add(productCode(product));
        if (layout != null && !layout.isBlank()) patterns.add(layoutPattern(layout, bedroomCounts));

        // 标题仅提供排序线索，不能替代已确认的硬性条件。
        if ((layout == null || layout.isBlank()) && ROOMS.matcher(Objects.toString(opp.getTitle(), "")).find()) {
            preferences.add(new PreferredFeature("LAYOUT", layoutPattern(opp.getTitle(), new HashSet<>()), "户型与需求标题相符，待确认"));
        }
        for (RePreferenceEntity p : prefs) {
            if (p.getContent() == null || p.getContent().isBlank()) continue;
            if (Set.of("AI_DRAFT", "UNCONFIRMED", "TO_CONFIRM", "OBSERVATION", "FAMILY_RELAY").contains(Objects.toString(p.getSourceKind(), ""))) continue;
            String value = p.getContent().trim();
            String category = Objects.toString(p.getCategory(), "").toUpperCase(Locale.ROOT);
            String level=Objects.toString(p.getRequirementLevel(),"");
            if ("PREFERRED".equals(level)) {
                String normalized=switch(category) {
                    case "LAYOUT","BEDROOMS" -> layoutPattern(value,new HashSet<>());
                    case "PRODUCT","PRODUCT_TYPE" -> productCode(value);
                    case "ORIENTATION","DISTRICT","AREA_PREFERENCE","PROJECT" -> value;
                    default -> null;
                };
                if(normalized!=null && preferences.size()<30)
                    preferences.add(new PreferredFeature(category,normalized,Objects.toString(p.getProposerLabel(),"客户")+"偏好："+value));
                continue;
            }
            if (!Set.of("REQUIRED","MUST","HARD").contains(level)) continue;
            switch (category) {
                case "LAYOUT", "BEDROOMS" -> patterns.add(layoutPattern(value, bedroomCounts));
                case "PRODUCT", "PRODUCT_TYPE" -> types.add(productCode(value));
                case "AREA_MIN", "AREA_MAX", "AREA" -> {
                    Matcher matcher = NUMBER.matcher(value);
                    BigDecimal first = matcher.find() ? new BigDecimal(matcher.group()) : null;
                    BigDecimal second = matcher.find() ? new BigDecimal(matcher.group()) : null;
                    if (first == null || first.signum() <= 0) {
                        questions.add("请确认面积要求的最低或最高平方米数"); pending = true; continue;
                    }
                    if (second != null && category.equals("AREA")) {
                        lowerArea = larger(lowerArea, first); upperArea = smaller(upperArea, second);
                    } else if (category.equals("AREA_MAX") || value.matches(".*(以内|以下|至多|不超过|上限).*")) {
                        upperArea = smaller(upperArea, first);
                    } else if (category.equals("AREA_MIN") || value.matches(".*(以上|起|至少|不低于|下限).*")) {
                        lowerArea = larger(lowerArea, first);
                    } else { questions.add("请确认“" + value + "”是面积下限、上限还是区间"); pending = true; continue; }
                }
                case "EXCLUDED_UNIT_ID" -> {
                    try { excluded.add(Long.parseLong(value)); } catch (NumberFormatException e) { pending = true; }
                    continue;
                }
                default -> { questions.add("带看前核实：" + value); continue; }
            }
            evidence.add(Objects.toString(p.getProposerLabel(), "客户") + "确认：" + value);
        }
        if (types.size() > 1 || bedroomCounts.size() > 1 || (lowerArea != null && upperArea != null && lowerArea.compareTo(upperArea) > 0)) {
            questions.add("已确认的必要条件相互冲突，请与家庭成员核对"); pending = true;
        }
        return new ReMatchRequirements(opp.getBudgetMin(), Objects.toString(opp.getTitle(), ""), maximum, Objects.toString(opp.getBudgetCurrency(), "CNY"), types, patterns,
                lowerArea, upperArea, excluded, List.copyOf(preferences), List.copyOf(evidence), List.copyOf(questions), pending);
    }

    /** Apply the same hard filters as matchingInventory to a batch of changed rooms. */
    public boolean matchesChange(Long unitId, BigDecimal price, String priceCurrency,
                                 BigDecimal area, String productType, String layout) {
        return !contradictory && !excludedUnits.contains(unitId) && price != null && price.signum()>0
                && currency.equalsIgnoreCase(priceCurrency)
                && (maxPrice == null || price.compareTo(maxPrice)<=0)
                && (budgetMin == null || price.compareTo(budgetMin)>=0)
                && (minArea == null || area != null && area.compareTo(minArea)>=0)
                && (maxArea == null || area != null && area.compareTo(maxArea)<=0)
                && productTypes.stream().allMatch(t -> t.equalsIgnoreCase(productType))
                && layoutPatterns.stream().allMatch(pattern -> layout != null &&
                        Pattern.compile(pattern.replace("[[:space:]]","\\s"), Pattern.CASE_INSENSITIVE).matcher(layout).find());
    }

    private static String productCode(String value) {
        String v = value.trim();
        return PRODUCT.getOrDefault(v, v.toUpperCase(Locale.ROOT));
    }

    private static String layoutPattern(String value, Set<Integer> counts) {
        String text = value.strip();
        Matcher m = ROOMS.matcher(text.matches("[1-9]") ? text + "室" : text);
        if (m.find()) {
            String token = m.group(1).replace('两','二');
            int rooms = Character.isDigit(token.charAt(0)) ? Integer.parseInt(token) : HAN.indexOf(token);
            counts.add(rooms);
            return "(^|[^0-9一二两三四五六七八九十])[" + rooms + HAN.charAt(rooms) + (rooms == 2 ? "两" : "") + "][[:space:]]*[房室居]";
        }
        // MySQL ICU 正则的文字转义（输入的标点不得成为正则操作符）。
        return Pattern.quote(text);
    }

    private static BigDecimal smaller(BigDecimal a, BigDecimal b) { return a == null ? b : b == null ? a : a.min(b); }
    private static BigDecimal larger(BigDecimal a, BigDecimal b) { return a == null ? b : b == null ? a : a.max(b); }
}
