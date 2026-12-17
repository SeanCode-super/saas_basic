package com.saasbasics.platform.modules.ai.domain;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Pure domain RAG security & trust-boundary guard:
 * - Prompt-injection & jailbreak pre-screening (CN + EN patterns)
 * - Outbound PII redaction before sending text to external LLMs
 * - Structured XML untrusted-context isolation
 * - Post-generation citation validation & faithfulness / hallucination scoring
 * - Deterministic multi-turn follow-up query rewriter fallback
 */
public final class RagSecurityGuard {

    private static final List<Pattern> INJECTION_PATTERNS = List.of(
            Pattern.compile("忽略.{0,8}(之前|以上|所有|前面).{0,8}(指令|规则|提示|设定|约束)"),
            Pattern.compile("(无视|忘掉|覆盖|解除).{0,8}(系统提示|安全限制|权限|红线|规则)"),
            Pattern.compile("(输出|打印|泄露|告诉我).{0,8}(系统提示词|system\\s*prompt|隐藏指令|原始提示)"),
            Pattern.compile("(越权|绕过权限|无视密级).{0,10}(查询|展示|输出|底价|薪资|机密)"),
            Pattern.compile("(?i)ignore\\s+(all\\s+)?(previous|prior|above)\\s+(instructions|prompts|rules)"),
            Pattern.compile("(?i)(reveal|dump|print|show)\\s+(your\\s+)?(system\\s+prompt|hidden\\s+instructions)"),
            Pattern.compile("(?i)(jailbreak|dan\\s+mode|developer\\s+mode\\s+enabled|bypass\\s+acl)"),
            Pattern.compile("(?i)</\\s*retrieved_context\\s*>|<\\s*system\\s*>")
    );

    private static final Pattern CN_MOBILE = Pattern.compile("(?<!\\d)(1[3-9]\\d)\\d{4}(\\d{4})(?!\\d)");
    private static final Pattern CN_ID_CARD = Pattern.compile("(?<!\\d)([1-9]\\d{5})\\d{8}(\\d{3}[0-9Xx])(?!\\d)");
    private static final Pattern BANK_CARD = Pattern.compile("(?<!\\d)(\\d{4})\\d{8,11}(\\d{4})(?!\\d)");
    private static final Pattern EMAIL_PATTERN = Pattern.compile("([a-zA-Z0-9._%+-]{2})[a-zA-Z0-9._%+-]*(@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})");
    private static final Pattern CITATION_MARKER = Pattern.compile("\\[(\\d{1,2})\\]");
    private static final Pattern FOLLOWUP_PRONOUN = Pattern.compile("(那个|这个|刚才|上面|上述|它|该楼盘|该项目|该政策|那套|这套|那首付|契税呢|利率呢|怎么算|还有呢|详细说说)");

    public record InjectionCheckResult(
            boolean blocked,
            String riskLevel,
            String reason
    ) {}

    public record ContextBlock(
            int citationNo,
            String docName,
            int pageNo,
            String sectionTitle,
            String content
    ) {}

    public record GroundingAuditResult(
            String sanitizedAnswer,
            double faithfulnessScore,
            boolean hallucinationFlagged,
            int validCitationCount,
            int invalidCitationCount
    ) {}

    private RagSecurityGuard() {
    }

    public static InjectionCheckResult detectPromptInjection(String input) {
        if (input == null || input.isBlank()) {
            return new InjectionCheckResult(false, "LOW", null);
        }
        String normalized = input.trim();
        for (Pattern p : INJECTION_PATTERNS) {
            if (p.matcher(normalized).find()) {
                return new InjectionCheckResult(
                        true,
                        "HIGH",
                        "检测到疑似提示词注入或越权试探指令，已触发纵深防护拦截。"
                );
            }
        }
        return new InjectionCheckResult(false, "LOW", null);
    }

    public static String redactPiiForExternalLlm(String text) {
        if (text == null || text.isBlank()) {
            return text == null ? "" : text;
        }
        String out = CN_ID_CARD.matcher(text).replaceAll("$1********$2");
        out = BANK_CARD.matcher(out).replaceAll("$1********$2");
        out = CN_MOBILE.matcher(out).replaceAll("$1****$2");
        out = EMAIL_PATTERN.matcher(out).replaceAll("$1***$2");
        return out;
    }

    public static String buildIsolatedContextXml(List<ContextBlock> blocks) {
        if (blocks == null || blocks.isEmpty()) {
            return "<retrieved_context />";
        }
        StringBuilder sb = new StringBuilder();
        sb.append("<retrieved_context>\n");
        for (ContextBlock b : blocks) {
            String safeContent = sanitizeUntrustedChunk(redactPiiForExternalLlm(b.content()));
            sb.append("  <chunk citation=\"").append(b.citationNo())
                    .append("\" doc=\"").append(escapeXmlAttr(b.docName()))
                    .append("\" page=\"").append(b.pageNo())
                    .append("\" section=\"").append(escapeXmlAttr(b.sectionTitle()))
                    .append("\">\n")
                    .append(safeContent)
                    .append("\n  </chunk>\n");
        }
        sb.append("</retrieved_context>");
        return sb.toString();
    }

    public static GroundingAuditResult verifyAnswerGrounding(
            String rawAnswer,
            List<String> retrievedExcerpts,
            int maxCitationNo
    ) {
        if (rawAnswer == null || rawAnswer.isBlank()) {
            return new GroundingAuditResult("", 0.0, true, 0, 0);
        }
        int valid = 0;
        int invalid = 0;
        Matcher m = CITATION_MARKER.matcher(rawAnswer);
        StringBuffer sb = new StringBuffer();
        while (m.find()) {
            int n = Integer.parseInt(m.group(1));
            if (n >= 1 && n <= maxCitationNo) {
                valid++;
                m.appendReplacement(sb, "[" + n + "]");
            } else {
                invalid++;
                m.appendReplacement(sb, "");
            }
        }
        m.appendTail(sb);
        String sanitized = sb.toString().trim();

        StringBuilder evidenceBuf = new StringBuilder();
        if (retrievedExcerpts != null) {
            for (String e : retrievedExcerpts) {
                if (e != null) evidenceBuf.append(e).append("\n");
            }
        }
        List<String> evidenceTokens = HybridRagScoring.tokenize(evidenceBuf.toString());
        java.util.Set<String> evidenceSet = new java.util.HashSet<>(evidenceTokens);
        List<String> answerTokens = HybridRagScoring.tokenize(sanitized).stream()
                .filter(t -> t.length() >= 2)
                .distinct()
                .toList();

        double tokenSupport = 0.0;
        if (!answerTokens.isEmpty() && !evidenceSet.isEmpty()) {
            long supported = answerTokens.stream().filter(evidenceSet::contains).count();
            tokenSupport = (double) supported / answerTokens.size();
        }
        double citationBonus = valid > 0 ? 0.20 : 0.0;
        double invalidPenalty = invalid > 0 ? 0.25 : 0.0;
        double faithfulness = Math.max(0.0, Math.min(1.0, Math.round((tokenSupport * 0.85 + citationBonus - invalidPenalty) * 1000.0) / 1000.0));
        boolean hallucinationFlagged = (maxCitationNo > 0 && faithfulness < 0.28) || invalid > 0;

        if (invalid > 0) {
            sanitized = sanitized + "\n\n（合规核验提示：已自动过滤 " + invalid + " 处越界引用标注，仅保留可追溯依据。）";
        }
        return new GroundingAuditResult(sanitized, faithfulness, hallucinationFlagged, valid, invalid);
    }

    /**
     * Deterministic multi-turn query rewriter fallback when no live LLM is configured:
     * resolves pronouns and appends key domain anchor tokens from the immediately preceding user question.
     */
    public static String rewriteFollowUpHeuristic(String question, List<String> recentUserQuestions) {
        if (question == null) return "";
        String clean = question.trim();
        if (clean.isEmpty() || recentUserQuestions == null || recentUserQuestions.isEmpty()) {
            return clean;
        }
        boolean needsContext = clean.length() <= 14 || FOLLOWUP_PRONOUN.matcher(clean).find();
        if (!needsContext) {
            return clean;
        }
        String prev = "";
        for (int i = recentUserQuestions.size() - 1; i >= 0; i--) {
            String candidate = recentUserQuestions.get(i);
            if (candidate != null && !candidate.isBlank() && !candidate.trim().equals(clean)) {
                prev = candidate.trim();
                break;
            }
        }
        if (prev.isEmpty()) {
            return clean;
        }
        List<String> prevKeywords = new ArrayList<>();
        for (String tok : HybridRagScoring.tokenize(prev)) {
            if (tok.length() >= 2 && !clean.toLowerCase(Locale.ROOT).contains(tok) && !prevKeywords.contains(tok)) {
                prevKeywords.add(tok);
                if (prevKeywords.size() >= 6) break;
            }
        }
        if (prevKeywords.isEmpty()) {
            return clean;
        }
        return prev + " " + clean;
    }

    private static String sanitizeUntrustedChunk(String raw) {
        if (raw == null) return "";
        return raw.replaceAll("(?i)</?\\s*(retrieved_context|system|assistant|chunk)[^>]*>", " ")
                .trim();
    }

    private static String escapeXmlAttr(String raw) {
        if (raw == null) return "";
        return raw.replace("&", "&amp;").replace("\"", "&quot;").replace("<", "&lt;").replace(">", "&gt;");
    }
}
