package com.saasbasics.platform.modules.ai.domain;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Pure domain Hybrid RAG retrieval, chunking, and local reranking engine:
 * - 4 chunking strategies: FIXED, LAYOUT_AWARE (tables/code/headings), SEMANTIC, PARENT_CHILD
 * - Bilingual CJK + alphanumeric tokenizer
 * - BM25 sparse retrieval + variable-dimension true dense vector cosine similarity (with local fallback)
 * - Reciprocal Rank Fusion (RRF), local Cross-Term Reranker, and Lost-in-the-Middle context ordering
 * <p>
 * Remains free of Spring/MyBatis/Vendor SDK dependencies per ArchUnit boundary rules.
 */
public final class HybridRagScoring {

    public static final int DEFAULT_VECTOR_DIMS = 128;
    private static final Pattern EN_TOKEN = Pattern.compile("[a-z0-9_\\-]{2,}");
    private static final Pattern SENTENCE_SPLIT = Pattern.compile("(?<=[。！？!?\\n])\\s*");

    public record TextChunk(
            int chunkIndex,
            int pageNo,
            String sectionTitle,
            String content,
            String keywords,
            double[] denseVector,
            Integer parentChunkIndex,
            String parentContent
    ) {
        public TextChunk(int chunkIndex, int pageNo, String sectionTitle, String content,
                         String keywords, double[] denseVector) {
            this(chunkIndex, pageNo, sectionTitle, content, keywords, denseVector, null, null);
        }
    }

    public record ChunkCandidate(
            Long chunkId,
            Long docId,
            String docName,
            int chunkIndex,
            int pageNo,
            String sectionTitle,
            String content,
            double[] denseVector,
            String parentContent
    ) {
        public ChunkCandidate(Long chunkId, Long docId, String docName, int chunkIndex, int pageNo,
                              String sectionTitle, String content, double[] denseVector) {
            this(chunkId, docId, docName, chunkIndex, pageNo, sectionTitle, content, denseVector, null);
        }

        public String effectiveContext() {
            return (parentContent != null && !parentContent.isBlank()) ? parentContent : content;
        }
    }

    public record RankedChunk(
            ChunkCandidate chunk,
            double bm25Score,
            double cosineScore,
            double rrfScore
    ) {}

    private HybridRagScoring() {
    }

    public static List<TextChunk> splitIntoChunks(String rawText, int chunkSize, int overlap) {
        return splitIntoChunks(rawText, chunkSize, overlap, "LAYOUT_AWARE");
    }

    public static List<TextChunk> splitIntoChunks(String rawText, int chunkSize, int overlap, String strategy) {
        if (rawText == null || rawText.isBlank()) {
            return List.of();
        }
        String mode = strategy == null ? "LAYOUT_AWARE" : strategy.trim().toUpperCase(Locale.ROOT);
        int safeSize = Math.min(Math.max(chunkSize, 120), 2000);
        int safeOverlap = Math.min(Math.max(overlap, 0), safeSize / 2);

        return switch (mode) {
            case "FIXED" -> splitFixed(rawText, safeSize, safeOverlap);
            case "SEMANTIC" -> splitSemantic(rawText, safeSize, safeOverlap);
            case "PARENT_CHILD" -> splitParentChild(rawText, safeSize, safeOverlap);
            default -> splitLayoutAware(rawText, safeSize, safeOverlap);
        };
    }

    private static List<TextChunk> splitFixed(String rawText, int safeSize, int safeOverlap) {
        String normalized = rawText.replace("\r\n", "\n").replace("\r", "\n").trim();
        List<TextChunk> chunks = new ArrayList<>();
        int step = Math.max(60, safeSize - safeOverlap);
        int idx = 0;
        for (int start = 0; start < normalized.length(); start += step) {
            int end = Math.min(normalized.length(), start + safeSize);
            String block = normalized.substring(start, end).trim();
            if (!block.isEmpty()) {
                chunks.add(buildChunk(idx++, "正文", block, null, null));
            }
            if (end >= normalized.length()) break;
        }
        return chunks;
    }

    /**
     * Layout-aware splitter: tracks H1 > H2 > H3 breadcrumbs, keeps Markdown tables and fenced code blocks atomic.
     */
    private static List<TextChunk> splitLayoutAware(String rawText, int safeSize, int safeOverlap) {
        String normalized = rawText.replace("\r\n", "\n").replace("\r", "\n").trim();
        String[] lines = normalized.split("\n");

        List<TextChunk> chunks = new ArrayList<>();
        StringBuilder buf = new StringBuilder();
        String h1 = "";
        String h2 = "";
        String h3 = "";
        String currentHeading = "正文";
        int chunkIdx = 0;
        boolean inCodeFence = false;
        StringBuilder atomicBlock = new StringBuilder();
        boolean inTable = false;

        for (String line : lines) {
            String trimmed = line.trim();

            // Fenced code blocks remain intact
            if (trimmed.startsWith("```")) {
                if (!inCodeFence) {
                    inCodeFence = true;
                    atomicBlock.setLength(0);
                    atomicBlock.append(trimmed).append("\n");
                } else {
                    atomicBlock.append(trimmed);
                    inCodeFence = false;
                    chunkIdx = appendAtomicUnit(chunks, buf, atomicBlock.toString(), currentHeading, safeSize, safeOverlap, chunkIdx);
                    atomicBlock.setLength(0);
                }
                continue;
            }
            if (inCodeFence) {
                atomicBlock.append(line).append("\n");
                continue;
            }

            // Markdown tables remain grouped together (never split across header + rows unless exceeding 2x chunkSize)
            boolean isTableLine = trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.length() >= 3;
            if (isTableLine) {
                if (!inTable) {
                    inTable = true;
                    atomicBlock.setLength(0);
                }
                if (atomicBlock.length() > 0) atomicBlock.append("\n");
                atomicBlock.append(trimmed);
                if (atomicBlock.length() >= safeSize * 2) {
                    chunkIdx = appendAtomicUnit(chunks, buf, atomicBlock.toString(), currentHeading, safeSize, safeOverlap, chunkIdx);
                    atomicBlock.setLength(0);
                }
                continue;
            } else if (inTable) {
                inTable = false;
                if (atomicBlock.length() > 0) {
                    chunkIdx = appendAtomicUnit(chunks, buf, atomicBlock.toString(), currentHeading, safeSize, safeOverlap, chunkIdx);
                    atomicBlock.setLength(0);
                }
            }

            if (trimmed.isEmpty()) {
                continue;
            }

            if (trimmed.startsWith("#")) {
                if (buf.length() > 0) {
                    chunks.add(buildChunk(chunkIdx++, currentHeading, buf.toString(), null, null));
                    buf.setLength(0);
                }
                int level = 0;
                while (level < trimmed.length() && trimmed.charAt(level) == '#') level++;
                String title = trimmed.substring(level).trim();
                if (level == 1) { h1 = title; h2 = ""; h3 = ""; }
                else if (level == 2) { h2 = title; h3 = ""; }
                else { h3 = title; }
                currentHeading = buildBreadcrumb(h1, h2, h3);
                continue;
            }

            if (buf.length() + trimmed.length() + 1 > safeSize && buf.length() > 0) {
                String block = buf.toString();
                chunks.add(buildChunk(chunkIdx++, currentHeading, block, null, null));
                String tail = safeOverlap > 0 && block.length() > safeOverlap
                        ? block.substring(block.length() - safeOverlap)
                        : "";
                buf.setLength(0);
                if (!tail.isEmpty()) {
                    buf.append(tail).append("\n");
                }
            }
            if (buf.length() > 0) {
                buf.append("\n");
            }
            buf.append(trimmed);
        }

        if (atomicBlock.length() > 0) {
            chunkIdx = appendAtomicUnit(chunks, buf, atomicBlock.toString(), currentHeading, safeSize, safeOverlap, chunkIdx);
        }
        if (buf.length() > 0) {
            chunks.add(buildChunk(chunkIdx, currentHeading, buf.toString(), null, null));
        }
        return chunks;
    }

    private static int appendAtomicUnit(
            List<TextChunk> chunks, StringBuilder buf, String atomic, String heading,
            int safeSize, int safeOverlap, int chunkIdx) {
        if (buf.length() + atomic.length() + 1 <= safeSize) {
            if (buf.length() > 0) buf.append("\n");
            buf.append(atomic);
            return chunkIdx;
        }
        if (buf.length() > 0) {
            chunks.add(buildChunk(chunkIdx++, heading, buf.toString(), null, null));
            buf.setLength(0);
        }
        chunks.add(buildChunk(chunkIdx++, heading, atomic, null, null));
        return chunkIdx;
    }

    /**
     * Semantic topic-shift splitter: splits along sentence boundaries whenever adjacent sentence similarity drops.
     */
    private static List<TextChunk> splitSemantic(String rawText, int safeSize, int safeOverlap) {
        String normalized = rawText.replace("\r\n", "\n").replace("\r", "\n").trim();
        String[] rawSentences = SENTENCE_SPLIT.split(normalized);
        List<String> sentences = new ArrayList<>();
        for (String s : rawSentences) {
            String t = s.trim();
            if (!t.isEmpty()) sentences.add(t);
        }
        if (sentences.isEmpty()) return List.of();

        List<TextChunk> chunks = new ArrayList<>();
        StringBuilder buf = new StringBuilder();
        double[] prevVec = null;
        String heading = "语义主题段";
        int idx = 0;

        for (String sent : sentences) {
            if (sent.startsWith("#")) {
                if (buf.length() > 0) {
                    chunks.add(buildChunk(idx++, heading, buf.toString(), null, null));
                    buf.setLength(0);
                }
                heading = sent.replaceFirst("^#+\\s*", "");
                prevVec = null;
                continue;
            }
            double[] curVec = computeDenseVector(sent, DEFAULT_VECTOR_DIMS);
            boolean topicShift = prevVec != null && buf.length() >= safeSize / 2
                    && cosineSimilarity(prevVec, curVec) < 0.52;
            boolean tooLong = buf.length() + sent.length() + 1 > safeSize && buf.length() > 0;
            if (topicShift || tooLong) {
                String block = buf.toString();
                chunks.add(buildChunk(idx++, heading, block, null, null));
                String tail = (!topicShift && safeOverlap > 0 && block.length() > safeOverlap)
                        ? block.substring(block.length() - safeOverlap) : "";
                buf.setLength(0);
                if (!tail.isEmpty()) buf.append(tail).append("\n");
            }
            if (buf.length() > 0) buf.append("\n");
            buf.append(sent);
            prevVec = curVec;
        }
        if (buf.length() > 0) {
            chunks.add(buildChunk(idx, heading, buf.toString(), null, null));
        }
        return chunks;
    }

    /**
     * Parent-child hierarchical chunking: creates large parent windows (1024-1800 chars) and
     * precise child chunks (240-420 chars) that carry parentContent for richer LLM grounding.
     */
    private static List<TextChunk> splitParentChild(String rawText, int safeSize, int safeOverlap) {
        int parentSize = Math.min(2000, Math.max(safeSize * 2, 1024));
        int childSize = Math.max(180, Math.min(safeSize, 360));
        int childOverlap = Math.min(safeOverlap, childSize / 3);

        List<TextChunk> parents = splitLayoutAware(rawText, parentSize, Math.min(120, parentSize / 8));
        List<TextChunk> children = new ArrayList<>();
        int childIdx = 0;

        for (int pIdx = 0; pIdx < parents.size(); pIdx++) {
            TextChunk parent = parents.get(pIdx);
            String pContent = parent.content();
            if (pContent.length() <= childSize + 60) {
                children.add(buildChunk(childIdx++, parent.sectionTitle(), pContent, pIdx, pContent));
                continue;
            }
            int step = Math.max(100, childSize - childOverlap);
            for (int start = 0; start < pContent.length(); start += step) {
                int end = Math.min(pContent.length(), start + childSize);
                String sub = pContent.substring(start, end).trim();
                if (!sub.isEmpty()) {
                    children.add(buildChunk(childIdx++, parent.sectionTitle(), sub, pIdx, pContent));
                }
                if (end >= pContent.length()) break;
            }
        }
        return children;
    }

    private static String buildBreadcrumb(String h1, String h2, String h3) {
        List<String> parts = new ArrayList<>(3);
        if (!h1.isBlank()) parts.add(h1);
        if (!h2.isBlank()) parts.add(h2);
        if (!h3.isBlank()) parts.add(h3);
        return parts.isEmpty() ? "正文" : String.join(" > ", parts);
    }

    private static TextChunk buildChunk(int idx, String sectionTitle, String content,
                                        Integer parentChunkIndex, String parentContent) {
        int pageNo = (idx / 2) + 1;
        List<String> tokens = tokenize(content);
        Map<String, Integer> freq = new LinkedHashMap<>();
        for (String t : tokens) {
            if (t.length() >= 2) {
                freq.merge(t, 1, Integer::sum);
            }
        }
        String keywords = freq.entrySet().stream()
                .sorted(Map.Entry.<String, Integer>comparingByValue().reversed())
                .limit(6)
                .map(Map.Entry::getKey)
                .collect(java.util.stream.Collectors.joining(","));
        return new TextChunk(idx, pageNo, sectionTitle, content, keywords,
                computeDenseVector(content, DEFAULT_VECTOR_DIMS), parentChunkIndex, parentContent);
    }

    public static List<String> tokenize(String text) {
        if (text == null || text.isBlank()) {
            return List.of();
        }
        String lower = text.toLowerCase(Locale.ROOT);
        List<String> tokens = new ArrayList<>();

        Matcher m = EN_TOKEN.matcher(lower);
        while (m.find()) {
            tokens.add(m.group());
        }

        List<Character> cjkRun = new ArrayList<>();
        for (int i = 0; i < lower.length(); i++) {
            char ch = lower.charAt(i);
            if (isCjk(ch)) {
                cjkRun.add(ch);
            } else {
                flushCjkRun(cjkRun, tokens);
            }
        }
        flushCjkRun(cjkRun, tokens);
        return tokens;
    }

    private static void flushCjkRun(List<Character> run, List<String> out) {
        if (run.isEmpty()) {
            return;
        }
        for (int i = 0; i < run.size(); i++) {
            out.add(String.valueOf(run.get(i)));
            if (i + 1 < run.size()) {
                out.add(run.get(i) + "" + run.get(i + 1));
            }
        }
        run.clear();
    }

    public static double[] computeDenseVector(String text, int dims) {
        double[] vec = new double[dims];
        List<String> tokens = tokenize(text);
        if (tokens.isEmpty()) {
            return vec;
        }
        for (String tok : tokens) {
            long h1 = fnv1a64(tok);
            int bucket = (int) Math.floorMod(h1, dims);
            double sign = ((h1 >>> 63) == 0) ? 1.0 : -1.0;
            double weight = tok.length() >= 2 ? 1.35 : 0.65;
            vec[bucket] += sign * weight;
        }
        return l2Normalize(vec);
    }

    public static double[] l2Normalize(double[] vec) {
        if (vec == null || vec.length == 0) return vec;
        double norm = 0.0;
        for (double v : vec) {
            norm += v * v;
        }
        norm = Math.sqrt(norm);
        if (norm > 1e-9) {
            double[] out = new double[vec.length];
            for (int i = 0; i < vec.length; i++) {
                out[i] = vec[i] / norm;
            }
            return out;
        }
        return vec;
    }

    public static double cosineSimilarity(double[] a, double[] b) {
        if (a == null || b == null || a.length == 0 || a.length != b.length) {
            return 0.0;
        }
        double dot = 0.0;
        double normA = 0.0;
        double normB = 0.0;
        for (int i = 0; i < a.length; i++) {
            dot += a[i] * b[i];
            normA += a[i] * a[i];
            normB += b[i] * b[i];
        }
        double denom = Math.sqrt(normA) * Math.sqrt(normB);
        if (denom <= 1e-9) {
            return 0.0;
        }
        double raw = dot / denom;
        return Math.max(0.0, Math.min(1.0, (raw + 1.0) / 2.0));
    }

    public static List<RankedChunk> rankHybrid(String query, List<ChunkCandidate> candidates, int topK) {
        return rankHybrid(query, null, candidates, topK);
    }

    public static List<RankedChunk> rankHybrid(
            String query, double[] externalQueryVector, List<ChunkCandidate> candidates, int topK) {
        if (query == null || query.isBlank() || candidates == null || candidates.isEmpty()) {
            return List.of();
        }
        List<String> qTokens = tokenize(query);
        double[] localQVec = computeDenseVector(query, DEFAULT_VECTOR_DIMS);

        int nDocs = candidates.size();
        Map<Long, List<String>> docTokensMap = new HashMap<>(nDocs);
        Map<String, Integer> docFreq = new HashMap<>();
        double totalLen = 0.0;

        for (ChunkCandidate c : candidates) {
            List<String> toks = tokenize(c.sectionTitle() + " " + c.content());
            docTokensMap.put(c.chunkId(), toks);
            totalLen += toks.size();
            Set<String> unique = new LinkedHashSet<>(toks);
            for (String t : unique) {
                docFreq.merge(t, 1, Integer::sum);
            }
        }
        double avgDocLen = Math.max(1.0, totalLen / nDocs);
        double k1 = 1.5;
        double b = 0.75;

        Map<Long, Double> bm25Scores = new HashMap<>(nDocs);
        Map<Long, Double> cosScores = new HashMap<>(nDocs);

        for (ChunkCandidate c : candidates) {
            List<String> toks = docTokensMap.getOrDefault(c.chunkId(), Collections.emptyList());
            Map<String, Integer> tfMap = new HashMap<>();
            for (String t : toks) {
                tfMap.merge(t, 1, Integer::sum);
            }
            double docLen = Math.max(1.0, toks.size());
            double bm25 = 0.0;
            for (String qt : qTokens) {
                int tf = tfMap.getOrDefault(qt, 0);
                if (tf == 0) continue;
                int df = docFreq.getOrDefault(qt, 0);
                double idf = Math.log(1.0 + (nDocs - df + 0.5) / (df + 0.5));
                double denom = tf + k1 * (1.0 - b + b * (docLen / avgDocLen));
                bm25 += idf * (tf * (k1 + 1.0)) / denom;
            }
            bm25Scores.put(c.chunkId(), bm25);

            double cos;
            if (externalQueryVector != null && c.denseVector() != null
                    && c.denseVector().length == externalQueryVector.length && externalQueryVector.length > 0) {
                cos = cosineSimilarity(externalQueryVector, c.denseVector());
            } else {
                double[] docVec = (c.denseVector() != null && c.denseVector().length == DEFAULT_VECTOR_DIMS)
                        ? c.denseVector()
                        : computeDenseVector(c.content(), DEFAULT_VECTOR_DIMS);
                cos = cosineSimilarity(localQVec, docVec);
            }
            cosScores.put(c.chunkId(), cos);
        }

        List<ChunkCandidate> byBm25 = new ArrayList<>(candidates);
        byBm25.sort(Comparator.comparingDouble((ChunkCandidate c) -> bm25Scores.getOrDefault(c.chunkId(), 0.0)).reversed());
        List<ChunkCandidate> byCos = new ArrayList<>(candidates);
        byCos.sort(Comparator.comparingDouble((ChunkCandidate c) -> cosScores.getOrDefault(c.chunkId(), 0.0)).reversed());

        Map<Long, Integer> bm25Rank = new HashMap<>();
        Map<Long, Integer> cosRank = new HashMap<>();
        for (int i = 0; i < byBm25.size(); i++) bm25Rank.put(byBm25.get(i).chunkId(), i + 1);
        for (int i = 0; i < byCos.size(); i++) cosRank.put(byCos.get(i).chunkId(), i + 1);

        List<RankedChunk> ranked = new ArrayList<>(candidates.size());
        for (ChunkCandidate c : candidates) {
            double rBm = bm25Rank.getOrDefault(c.chunkId(), nDocs);
            double rCs = cosRank.getOrDefault(c.chunkId(), nDocs);
            double bm = bm25Scores.getOrDefault(c.chunkId(), 0.0);
            double cs = cosScores.getOrDefault(c.chunkId(), 0.0);
            double rrf = (1.0 / (20.0 + rBm)) + (1.0 / (20.0 + rCs)) + (bm > 0 ? 0.15 : 0.0) + (0.35 * cs);
            ranked.add(new RankedChunk(c, bm, cs, rrf));
        }
        ranked.sort(Comparator.comparingDouble(RankedChunk::rrfScore).reversed());
        int limit = Math.min(Math.max(1, topK), ranked.size());
        return ranked.subList(0, limit);
    }

    /**
     * Local cross-term reranker fallback: combines query-term coverage, exact phrase hits,
     * section-heading alignment, and hybrid RRF prior.
     */
    public static List<RankedChunk> rerankLocal(String query, List<RankedChunk> candidates, int topK) {
        if (candidates == null || candidates.isEmpty()) {
            return List.of();
        }
        List<String> qTokens = tokenize(query).stream().filter(t -> t.length() >= 2).distinct().toList();
        String normQ = query == null ? "" : query.toLowerCase(Locale.ROOT).replaceAll("\\s+", "");
        List<RankedChunk> rescored = new ArrayList<>(candidates.size());

        for (RankedChunk rc : candidates) {
            String titleLow = (rc.chunk().sectionTitle() + " " + rc.chunk().docName()).toLowerCase(Locale.ROOT);
            String bodyLow = rc.chunk().content() != null ? rc.chunk().content().toLowerCase(Locale.ROOT) : "";
            double coverage = 0.0;
            double headingHits = 0.0;
            if (!qTokens.isEmpty()) {
                int bodyHit = 0;
                int headHit = 0;
                for (String t : qTokens) {
                    if (bodyLow.contains(t)) bodyHit++;
                    if (titleLow.contains(t)) headHit++;
                }
                coverage = (double) bodyHit / qTokens.size();
                headingHits = (double) headHit / qTokens.size();
            }
            double exactPhraseBoost = (!normQ.isEmpty() && normQ.length() >= 4
                    && bodyLow.replaceAll("\\s+", "").contains(normQ)) ? 0.18 : 0.0;
            double rerankScore = (0.55 * rc.rrfScore()) + (0.28 * coverage) + (0.14 * headingHits) + exactPhraseBoost;
            rescored.add(new RankedChunk(rc.chunk(), rc.bm25Score(), rc.cosineScore(), rerankScore));
        }
        rescored.sort(Comparator.comparingDouble(RankedChunk::rrfScore).reversed());
        int limit = Math.min(Math.max(1, topK), rescored.size());
        return rescored.subList(0, limit);
    }

    /**
     * Mitigates the "Lost in the Middle" LLM attention effect by placing highest-ranked chunks
     * at the beginning and end of the prompt context window.
     */
    public static <T> List<T> orderMitigatingLostInMiddle(List<T> ranked) {
        if (ranked == null || ranked.size() <= 2) {
            return ranked == null ? List.of() : new ArrayList<>(ranked);
        }
        List<T> head = new ArrayList<>();
        List<T> tail = new ArrayList<>();
        for (int i = 0; i < ranked.size(); i++) {
            if (i % 2 == 0) head.add(ranked.get(i));
            else tail.add(ranked.get(i));
        }
        Collections.reverse(tail);
        head.addAll(tail);
        return head;
    }

    public static String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest((input == null ? "" : input).getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            return Integer.toHexString((input == null ? "" : input).hashCode());
        }
    }

    private static boolean isCjk(char ch) {
        return (ch >= 0x4E00 && ch <= 0x9FFF) || (ch >= 0x3400 && ch <= 0x4DBF);
    }

    private static long fnv1a64(String input) {
        long hash = 0xcbf29ce484222325L;
        for (int i = 0; i < input.length(); i++) {
            hash ^= input.charAt(i);
            hash *= 0x100000001b3L;
        }
        return hash;
    }
}
