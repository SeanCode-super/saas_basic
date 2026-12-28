package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorMemoDtos.Quote;
import com.saasbasics.platform.modules.real_estate.entity.ReOpportunityEntity;
import java.math.BigDecimal;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/** Ground all suggested preferences in literal phrases, including after speech recognition. */
final class AdvisorMemoReview {
    private AdvisorMemoReview() {}
    // A comma between decimal digits belongs to the amount, including full-width thousands separators.
    private static final Pattern BREAK = Pattern.compile("[。；;！!\\r\\n]|(?<!\\p{Nd})[,，]|[,，](?!\\p{Nd})");
    private static final Pattern SPACING = Pattern.compile("[\\s\\p{Z}\\p{Cf}]+");
    private static final Pattern AMOUNT = Pattern.compile("(?<![\\d.,])(\\d{1,6}(?:\\.\\d{1,3})?)(?:万|萬|w|W)");
    private static final String NUMERAL = "[零〇幺一二两兩三四五六七八九十百千万壹贰貳叁參肆伍陆陸柒捌玖拾佰仟]";
    private static final Pattern KEY = Pattern.compile(
            "[\\p{N}\\p{Sc}万萬亿億元圓]|" + NUMERAL + "(?:" + NUMERAL + "|号楼|幢|栋|层|室|平|单元|成|年|月|天|块|塊|圆|角|[kKwW])"
            + "|月供|月付|月还|还款|还贷|按揭|房贷|贷款|利率|利息|付款|租金|税费|物业费|人民币|块钱|金额"
            + "|房号|平米|平方米|预算|总价|价格|房价|单价|报价|面积|首付|佣金|成交|已售|房态|可售|锁房"
            + "|保证|承诺|约定|已签|定金|合同|回访|电话|联系|发送|今天|明天|后天|星期|周[一二三四五六日天]");
    private static final Pattern UNCERTAIN = Pattern.compile(
            "可能|不确定|不知道|没定|再说|似乎|待核|大概|听说|还要问|好像|有点|也许|考虑一下|据说|[?？]");
    private static final Pattern EXCLUSIVE = Pattern.compile("只(?:能|要|考虑|接受|想要|看)|非.{1,16}不可|必须");
    private static final Pattern NEED = Pattern.compile(
            "希望|想要|要求|偏好|喜欢|优先|担心|顾虑|介意|看重|在意|需要|必须|倾向|在乎|接受");
    // Match the negator itself. Modifiers such as 太、怎么 or 特别 can separate it from the preference.
    private static final Pattern NEGATION = Pattern.compile(
            "[不没沒无無勿甭]|未必|拒绝|反对|讨厌|排斥|反感|抵触|排除|避开|放弃|担心|顾虑|介意");
    private static final List<String> TOPICS = List.of("一层", "顶楼", "低层", "高层", "采光", "学区",
            "电梯", "临街", "朝南", "车位", "地铁", "通勤", "装修", "阳台", "噪音");

    // Values in the same dimension are alternatives. Direction only has a
    // meaning in relation to the same object ("近地铁" can coexist with "远离高速").
    private static final List<List<String>> ALTERNATIVES = List.of(
            List.of("高层", "中层", "低层"), List.of("精装", "毛坯"),
            List.of("开放厨房", "封闭厨房"), List.of("现房", "期房"));
    private static final Pattern DISTANCE = Pattern.compile("(靠近|临近|离得近|近邻|紧邻|远离|避开)(?:小区旁的|附近的)?(.{2,})");

    private record Opinion(String literal, String text, boolean negative, String subject) {
        static Opinion parse(String literal) {
            // Compare a normalized copy only. Quotes and saved preferences always retain the original phrase.
            String text = SPACING.matcher(Normalizer.normalize(literal, Normalizer.Form.NFKC)).replaceAll("")
                    .replace("高楼层", "高层").replace("低楼层", "低层").replace("中楼层","中层")
                    .replace("底层", "低层").replace("顶层", "高层").replace("顶楼", "高层")
                    .replace("开放式厨房", "开放厨房").replace("封闭式厨房", "封闭厨房")
                    .replace("精装修", "精装").replace("清水房", "毛坯房");
            var cue = NEED.matcher(text);
            String subject = cue.find() ? text.substring(cue.end()) : "";
            if (subject.startsWith("有")) subject = subject.substring(1);
            return new Opinion(literal, text, NEGATION.matcher(text).find(), subject);
        }

        boolean needsClarification() {
            for (var alternatives : ALTERNATIVES) {
                int found = 0;
                for (var value : alternatives) if (text.contains(value) && ++found > 1) return true;
            }
            return text.contains("远离") && (text.contains("靠近") || text.contains("临近") || text.contains("紧邻"));
        }

        boolean conflictsWith(Opinion other) {
            // Two affirmative preferences can still point in opposite directions.
            if (this == other) return false;
            if (!negative && !other.negative) {
                for (var alternatives : ALTERNATIVES) {
                    for (var left : alternatives) if (text.contains(left))
                        for (var right : alternatives)
                            if (!left.equals(right) && other.text.contains(right)) return true;
                }
                var left = DISTANCE.matcher(text);
                var right = DISTANCE.matcher(other.text);
                if (left.find() && right.find() && left.group(1).equals("远离") != right.group(1).equals("远离")
                        && (left.group(2).startsWith(right.group(2)) || right.group(2).startsWith(left.group(2)))) return true;
            }
            if (negative == other.negative) return false;
            // A shared object (e.g. 储物间) may be absent from the list of common topics.
            if (subject.length() >= 2 && other.text.contains(subject)
                    || other.subject.length() >= 2 && text.contains(other.subject)) return true;
            return TOPICS.stream().anyMatch(topic -> text.contains(topic) && other.text.contains(topic));
        }
    }

    static List<Quote> quotes(String text, ReOpportunityEntity opp, Set<String> known) {
        var sentences = new LinkedHashSet<Opinion>();
        for (var fragment : BREAK.split(text)) {
            var literal = fragment.strip();
            if (literal.length() >= 2 && !known.contains(literal)) sentences.add(Opinion.parse(literal));
        }
        var existing = known.stream().map(Opinion::parse).toList();
        var result = new ArrayList<Quote>();
        for (var line : sentences) {
            // Longer phrases still participate in conflict checks even though they cannot become preferences.
            if (line.literal.length() > 200) continue;
            boolean important = KEY.matcher(line.text).find() || EXCLUSIVE.matcher(line.text).find();
            boolean unclear = UNCERTAIN.matcher(line.text).find() || line.needsClarification();
            if (!important && !unclear && !line.negative && !NEED.matcher(line.text).find()) continue;
            String reason = "NEW", hint = "新增需求";
            var match = AMOUNT.matcher(line.text);
            if (line.text.contains("预算") && match.find() && "CNY".equalsIgnoreCase(opp.getBudgetCurrency())
                    && opp.getBudgetMax() != null && new BigDecimal(match.group(1)).movePointRight(4).compareTo(opp.getBudgetMax()) != 0) {
                reason = "CONFLICT";
                hint = "与档案预算上限 " + opp.getBudgetMax().movePointLeft(4).stripTrailingZeros().toPlainString() + " 万不同";
            } else if (existing.stream().anyMatch(line::conflictsWith) || sentences.stream().anyMatch(line::conflictsWith)) {
                reason = "CONFLICT";
                hint = "与已有意见方向不同，先核对家庭分歧";
            } else if (important) {
                reason = "KEY";
                hint = "关键事实，逐项核对";
            } else if (unclear || line.negative) {
                reason = "CHECK";
                hint = line.needsClarification() ? "同一句中有多种选择，先核对各自意愿" : "含不确定或否定表述，逐项核对";
            }
            result.add(new Quote(result.size(), line.literal, reason, hint));
            if (result.size() == 20) break;
        }
        return List.copyOf(result);
    }

    // One canonical PCM envelope. Do not accept ancillary data chunks, claimed duration or trailing bytes.
    static int seconds(byte[] wav) {
        if (wav==null || wav.length<32044 || wav.length>3840044 || wav.length%2!=0) throw invalid();
        var b=ByteBuffer.wrap(wav);
        if (b.getInt(0)!=0x52494646 || b.getInt(8)!=0x57415645 || b.getInt(12)!=0x666d7420
                || b.getInt(36)!=0x64617461) throw invalid();
        b.order(ByteOrder.LITTLE_ENDIAN);
        if (b.getInt(4)!=wav.length-8 || b.getInt(16)!=16 || b.getShort(20)!=1 || b.getShort(22)!=1
                || b.getInt(24)!=16000 || b.getInt(28)!=32000 || b.getShort(32)!=2 || b.getShort(34)!=16
                || b.getInt(40)!=wav.length-44) throw invalid();
        return (wav.length-44+31999)/32000;
    }

    private static BizException invalid() {
        return new BizException("MEMO_AUDIO_INVALID","仅支持本人 1–120 秒单声道复盘，请重新录制或输入文字");
    }
}
