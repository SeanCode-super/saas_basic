package com.saasbasics.platform.modules.ai.application.service;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.apache.poi.xslf.usermodel.XMLSlideShow;
import org.apache.poi.xslf.usermodel.XSLFNotes;
import org.apache.poi.xslf.usermodel.XSLFShape;
import org.apache.poi.xslf.usermodel.XSLFSlide;
import org.apache.poi.xslf.usermodel.XSLFTable;
import org.apache.poi.xslf.usermodel.XSLFTableCell;
import org.apache.poi.xslf.usermodel.XSLFTableRow;
import org.apache.poi.xslf.usermodel.XSLFTextParagraph;
import org.apache.poi.xslf.usermodel.XSLFTextShape;
import org.apache.poi.xwpf.usermodel.IBodyElement;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFTable;
import org.apache.poi.xwpf.usermodel.XWPFTableCell;
import org.apache.poi.xwpf.usermodel.XWPFTableRow;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

/**
 * Multimodal Enterprise Document Parser:
 * - DOCX (heading hierarchy + Markdown tables)
 * - PPTX (slides, shapes, tables, speaker notes)
 * - XLSX / XLS (multi-sheet Markdown tables)
 * - PDF (pdftotext -layout preserving tables & page breaks + scanned PDF OCR fallback)
 * - Images PNG/JPG/JPEG/WEBP/BMP/TIFF (Tesseract OCR chi_sim+eng)
 * - MD / TXT / CSV / JSON / HTML
 */
@Service
public class DocumentParserService {

    private static final Logger log = LoggerFactory.getLogger(DocumentParserService.class);
    private static final Pattern PDF_TEXT_LITERAL = Pattern.compile("\\(([^()\\\\]{3,200})\\)\\s*Tj");

    public record ParsedDocument(
            String fileName,
            String fileType,
            long fileSize,
            String textContent,
            String summary,
            String parseMode
    ) {
        public ParsedDocument(String fileName, String fileType, long fileSize, String textContent, String summary) {
            this(fileName, fileType, fileSize, textContent, summary, "TEXT");
        }
    }

    public ParsedDocument parseUpload(MultipartFile file) throws IOException {
        return parseUpload(file, true);
    }

    public ParsedDocument parseUpload(MultipartFile file, boolean enableOcr) throws IOException {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("上传文档不能为空");
        }
        String original = file.getOriginalFilename() != null ? file.getOriginalFilename() : "document.txt";
        String ext = extractExt(original);
        byte[] bytes = file.getBytes();

        String parseMode = "TEXT";
        String text;
        switch (ext) {
            case "DOCX" -> {
                ParsedRaw raw = parseDocx(bytes);
                text = raw.text();
                parseMode = raw.mode();
            }
            case "PPTX" -> {
                text = parsePptx(bytes);
                parseMode = "LAYOUT_PPTX";
            }
            case "XLSX", "XLS" -> {
                text = parseSpreadsheet(bytes);
                parseMode = "TABLE_MARKDOWN";
            }
            case "PDF" -> {
                ParsedRaw raw = parsePdf(bytes, enableOcr);
                text = raw.text();
                parseMode = raw.mode();
            }
            case "PNG", "JPG", "JPEG", "WEBP", "BMP", "TIFF", "TIF" -> {
                if (!enableOcr) {
                    throw new IllegalArgumentException("当前知识库未开启 OCR 识别，无法直接解析图片文件");
                }
                text = runTesseractOcr(bytes, ext.toLowerCase(Locale.ROOT));
                parseMode = "OCR_LOCAL";
            }
            case "HTML", "HTM" -> {
                text = stripHtmlTags(new String(bytes, StandardCharsets.UTF_8));
                parseMode = "HTML_CLEAN";
            }
            default -> text = new String(bytes, StandardCharsets.UTF_8);
        }

        String cleaned = text == null ? "" : text.replace("\u0000", "").trim();
        if (cleaned.isBlank()) {
            throw new IllegalArgumentException("未能从文档中解析出有效文本内容（如为纯扫描件请确认已开启 OCR 识别）");
        }
        String summary = cleaned.replaceAll("\\s+", " ");
        if (summary.length() > 160) {
            summary = summary.substring(0, 160) + "…";
        }
        return new ParsedDocument(original, ext, bytes.length, cleaned, summary, parseMode);
    }

    private record ParsedRaw(String text, String mode) {}

    private ParsedRaw parseDocx(byte[] bytes) throws IOException {
        StringBuilder sb = new StringBuilder();
        boolean hasTable = false;
        try (XWPFDocument doc = new XWPFDocument(new ByteArrayInputStream(bytes))) {
            for (IBodyElement el : doc.getBodyElements()) {
                if (el instanceof XWPFParagraph p) {
                    String txt = p.getText();
                    if (txt == null || txt.isBlank()) continue;
                    String style = p.getStyle() != null ? p.getStyle().toLowerCase(Locale.ROOT) : "";
                    if (style.contains("heading1") || style.equals("1") || style.contains("标题 1")) {
                        sb.append("# ").append(txt.trim()).append("\n");
                    } else if (style.contains("heading2") || style.equals("2") || style.contains("标题 2")) {
                        sb.append("## ").append(txt.trim()).append("\n");
                    } else if (style.contains("heading3") || style.equals("3") || style.contains("标题 3")) {
                        sb.append("### ").append(txt.trim()).append("\n");
                    } else {
                        sb.append(txt.trim()).append("\n");
                    }
                } else if (el instanceof XWPFTable table) {
                    hasTable = true;
                    appendMarkdownTable(sb, extractDocxTableRows(table));
                }
            }
        }
        return new ParsedRaw(sb.toString(), hasTable ? "TABLE_MARKDOWN" : "TEXT");
    }

    private List<List<String>> extractDocxTableRows(XWPFTable table) {
        List<List<String>> rows = new ArrayList<>();
        for (XWPFTableRow row : table.getRows()) {
            List<String> cells = new ArrayList<>();
            for (XWPFTableCell cell : row.getTableCells()) {
                cells.add(sanitizeCell(cell.getText()));
            }
            if (cells.stream().anyMatch(c -> !c.isEmpty())) {
                rows.add(cells);
            }
        }
        return rows;
    }

    private String parsePptx(byte[] bytes) throws IOException {
        StringBuilder sb = new StringBuilder();
        try (XMLSlideShow ppt = new XMLSlideShow(new ByteArrayInputStream(bytes))) {
            int slideIdx = 0;
            for (XSLFSlide slide : ppt.getSlides()) {
                slideIdx++;
                String title = slide.getTitle() != null && !slide.getTitle().isBlank()
                        ? slide.getTitle().trim()
                        : ("幻灯片第 " + slideIdx + " 页");
                sb.append("# 第 ").append(slideIdx).append(" 页：").append(title).append("\n");
                for (XSLFShape shape : slide.getShapes()) {
                    if (shape instanceof XSLFTextShape textShape) {
                        String txt = textShape.getText();
                        if (txt != null && !txt.isBlank() && !txt.trim().equals(title)) {
                            sb.append(txt.trim()).append("\n");
                        }
                    } else if (shape instanceof XSLFTable table) {
                        List<List<String>> rows = new ArrayList<>();
                        for (XSLFTableRow row : table.getRows()) {
                            List<String> cells = new ArrayList<>();
                            for (XSLFTableCell cell : row.getCells()) {
                                cells.add(sanitizeCell(cell.getText()));
                            }
                            if (cells.stream().anyMatch(c -> !c.isEmpty())) {
                                rows.add(cells);
                            }
                        }
                        appendMarkdownTable(sb, rows);
                    }
                }
                XSLFNotes notes = slide.getNotes();
                if (notes != null) {
                    StringBuilder noteBuf = new StringBuilder();
                    for (List<XSLFTextParagraph> paras : notes.getTextParagraphs()) {
                        for (XSLFTextParagraph p : paras) {
                            if (p.getText() != null && !p.getText().isBlank()) {
                                noteBuf.append(p.getText().trim()).append(" ");
                            }
                        }
                    }
                    if (!noteBuf.isEmpty()) {
                        sb.append("## 演讲者备注\n").append(noteBuf.toString().trim()).append("\n");
                    }
                }
                sb.append("\n");
            }
        }
        return sb.toString();
    }

    private String parseSpreadsheet(byte[] bytes) throws IOException {
        StringBuilder sb = new StringBuilder();
        DataFormatter formatter = new DataFormatter();
        try (Workbook wb = WorkbookFactory.create(new ByteArrayInputStream(bytes))) {
            for (int s = 0; s < Math.min(wb.getNumberOfSheets(), 8); s++) {
                Sheet sheet = wb.getSheetAt(s);
                sb.append("# ").append(sheet.getSheetName()).append("\n");
                List<List<String>> rows = new ArrayList<>();
                int rowCount = 0;
                int maxCols = 0;
                for (Row row : sheet) {
                    if (++rowCount > 400) break;
                    List<String> cells = new ArrayList<>();
                    int lastCell = Math.min(row.getLastCellNum(), 32);
                    for (int c = 0; c < lastCell; c++) {
                        Cell cell = row.getCell(c);
                        cells.add(cell != null ? sanitizeCell(formatter.formatCellValue(cell)) : "");
                    }
                    if (cells.stream().anyMatch(v -> !v.isEmpty())) {
                        maxCols = Math.max(maxCols, cells.size());
                        rows.add(cells);
                    }
                }
                for (List<String> r : rows) {
                    while (r.size() < maxCols) r.add("");
                }
                appendMarkdownTable(sb, rows);
                sb.append("\n");
            }
        }
        return sb.toString();
    }

    private ParsedRaw parsePdf(byte[] bytes, boolean enableOcr) {
        Path tmpPdf = null;
        try {
            tmpPdf = Files.createTempFile("rag-upload-", ".pdf");
            Files.write(tmpPdf, bytes);

            String extracted = runExternalTextCommand(
                    List.of(resolveBinary("pdftotext"), "-layout", "-enc", "UTF-8", tmpPdf.toString(), "-"), 15);
            if (extracted != null && extracted.trim().length() >= 40) {
                return new ParsedRaw(formatPdfPages(extracted), "PDF_LAYOUT");
            }

            // Scanned PDF OCR fallback via pdftoppm + tesseract (first 6 pages)
            if (enableOcr) {
                String ocrText = tryOcrPdfPages(tmpPdf);
                if (ocrText != null && ocrText.trim().length() >= 10) {
                    return new ParsedRaw(ocrText, "OCR_LOCAL");
                }
            }

            // Pure-Java lightweight fallback for basic uncompressed PDF text objects
            String fallback = extractPdfBasicText(bytes);
            if (!fallback.isBlank()) {
                return new ParsedRaw(fallback, "PDF_BASIC");
            }
            return new ParsedRaw("", "PDF_EMPTY");
        } catch (Exception ex) {
            log.warn("PDF parse fallback triggered: {}", ex.getMessage());
            return new ParsedRaw(extractPdfBasicText(bytes), "PDF_BASIC");
        } finally {
            if (tmpPdf != null) {
                try { Files.deleteIfExists(tmpPdf); } catch (IOException ignored) {}
            }
        }
    }

    private String tryOcrPdfPages(Path pdfPath) {
        Path tmpDir = null;
        try {
            tmpDir = Files.createTempDirectory("rag-pdf-ocr-");
            Path prefix = tmpDir.resolve("page");
            runExternalTextCommand(
                    List.of(resolveBinary("pdftoppm"), "-png", "-r", "150", "-f", "1", "-l", "6",
                            pdfPath.toString(), prefix.toString()), 25);
            List<Path> images = new ArrayList<>();
            try (var stream = Files.list(tmpDir)) {
                stream.filter(p -> p.toString().endsWith(".png")).sorted().forEach(images::add);
            }
            StringBuilder sb = new StringBuilder();
            int pNo = 0;
            for (Path img : images) {
                pNo++;
                String pageText = runTesseractFile(img);
                if (pageText != null && !pageText.isBlank()) {
                    sb.append("# 第 ").append(pNo).append(" 页 (OCR)\n").append(pageText.trim()).append("\n\n");
                }
            }
            return sb.toString();
        } catch (Exception ex) {
            log.debug("Scanned PDF OCR skipped: {}", ex.getMessage());
            return "";
        } finally {
            if (tmpDir != null) {
                try (var walk = Files.walk(tmpDir)) {
                    walk.sorted(java.util.Comparator.reverseOrder()).forEach(p -> {
                        try { Files.deleteIfExists(p); } catch (IOException ignored) {}
                    });
                } catch (IOException ignored) {}
            }
        }
    }

    private String runTesseractOcr(byte[] imageBytes, String ext) throws IOException {
        Path tmpImg = Files.createTempFile("rag-ocr-", "." + ext);
        try {
            Files.write(tmpImg, imageBytes);
            String out = runTesseractFile(tmpImg);
            return out != null ? out : "";
        } finally {
            try { Files.deleteIfExists(tmpImg); } catch (IOException ignored) {}
        }
    }

    private String runTesseractFile(Path imgPath) {
        String bin = resolveBinary("tesseract");
        String out = runExternalTextCommand(List.of(bin, imgPath.toString(), "stdout", "-l", "chi_sim+eng"), 20);
        if (out == null || out.isBlank()) {
            out = runExternalTextCommand(List.of(bin, imgPath.toString(), "stdout"), 20);
        }
        return out == null ? "" : out.trim();
    }

    private String runExternalTextCommand(List<String> cmd, int timeoutSec) {
        try {
            ProcessBuilder pb = new ProcessBuilder(cmd);
            pb.environment().put("PATH", "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:" + System.getenv().getOrDefault("PATH", ""));
            pb.redirectErrorStream(false);
            Process p = pb.start();
            byte[] stdout = p.getInputStream().readAllBytes();
            boolean finished = p.waitFor(timeoutSec, TimeUnit.SECONDS);
            if (!finished) {
                p.destroyForcibly();
                return "";
            }
            if (p.exitValue() != 0) {
                return "";
            }
            return new String(stdout, StandardCharsets.UTF_8);
        } catch (Exception ex) {
            return "";
        }
    }

    private static String resolveBinary(String name) {
        for (String prefix : List.of("/opt/homebrew/bin/", "/usr/local/bin/", "/usr/bin/")) {
            Path p = Path.of(prefix + name);
            if (Files.isExecutable(p)) {
                return p.toString();
            }
        }
        return name;
    }

    private static String formatPdfPages(String raw) {
        String[] pages = raw.split("\f");
        StringBuilder sb = new StringBuilder();
        int idx = 0;
        for (String page : pages) {
            String trimmed = page.trim();
            if (trimmed.isEmpty()) continue;
            idx++;
            sb.append("# 第 ").append(idx).append(" 页\n").append(trimmed).append("\n\n");
        }
        return sb.toString();
    }

    private static String extractPdfBasicText(byte[] bytes) {
        String latin = new String(bytes, StandardCharsets.ISO_8859_1);
        Matcher m = PDF_TEXT_LITERAL.matcher(latin);
        StringBuilder sb = new StringBuilder();
        while (m.find() && sb.length() < 120_000) {
            String s = m.group(1).trim();
            if (!s.isEmpty()) sb.append(s).append("\n");
        }
        return sb.toString();
    }

    private static void appendMarkdownTable(StringBuilder sb, List<List<String>> rows) {
        if (rows == null || rows.isEmpty()) return;
        int cols = rows.get(0).size();
        if (cols == 0) return;
        sb.append("| ").append(String.join(" | ", rows.get(0))).append(" |\n");
        sb.append("|");
        for (int i = 0; i < cols; i++) sb.append(" --- |");
        sb.append("\n");
        for (int r = 1; r < rows.size(); r++) {
            List<String> row = rows.get(r);
            sb.append("| ").append(String.join(" | ", row)).append(" |\n");
        }
    }

    private static String sanitizeCell(String raw) {
        if (raw == null) return "";
        return raw.replace("|", "\\|").replace("\r", " ").replace("\n", " ").trim();
    }

    private static String stripHtmlTags(String html) {
        return html.replaceAll("(?s)<script.*?</script>", " ")
                .replaceAll("(?s)<style.*?</style>", " ")
                .replaceAll("<[^>]+>", " ")
                .replace("&nbsp;", " ")
                .replaceAll("[ \\t]+", " ");
    }

    private static String extractExt(String fileName) {
        int idx = fileName.lastIndexOf('.');
        if (idx < 0 || idx == fileName.length() - 1) {
            return "TXT";
        }
        return fileName.substring(idx + 1).trim().toUpperCase(Locale.ROOT);
    }
}
