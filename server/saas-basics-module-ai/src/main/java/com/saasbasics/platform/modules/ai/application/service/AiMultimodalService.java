package com.saasbasics.platform.modules.ai.application.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;

/**
 * 统一多模态 AI 能力服务（视觉识图结构化提取 + 语音音频转写）。
 */
@Service
public class AiMultimodalService {

    private static final Pattern PHONE_PATTERN = Pattern.compile("(1[3-9]\\d{9})");
    private static final Pattern BUDGET_PATTERN = Pattern.compile("(\\d{2,4}(?:\\.\\d)?)\\s*万");

    private final AiChatGatewayService chatGatewayService;
    private final ObjectMapper objectMapper;

    public AiMultimodalService(AiChatGatewayService chatGatewayService, ObjectMapper objectMapper) {
        this.chatGatewayService = chatGatewayService;
        this.objectMapper = objectMapper;
    }

    public record VisionExtractRequest(
            String imageBase64,
            String mimeType,
            String preset,
            String customPrompt
    ) {}

    public record VisionExtractResponse(
            boolean success,
            String engineMode,
            String modelId,
            String preset,
            String summary,
            Map<String, Object> extractedFields,
            String rawText,
            String guidance
    ) {}

    public record AudioTranscribeRequest(
            String audioBase64,
            String format,
            String sceneHint
    ) {}

    public record AudioTranscribeResponse(
            boolean success,
            String modelId,
            String transcript,
            String message
    ) {}

    public VisionExtractResponse extractFromImage(VisionExtractRequest req) {
        if (req == null || req.imageBase64() == null || req.imageBase64().isBlank()) {
            return new VisionExtractResponse(false, "UNAVAILABLE", "", "GENERAL",
                    "请先上传或粘贴一张图片", Map.of(), "", "支持微信聊天截图、名片、楼盘价目表、户型图或费用票据。");
        }
        String preset = req.preset() != null && !req.preset().isBlank()
                ? req.preset().trim().toUpperCase(Locale.ROOT) : "AUTO";
        String mime = req.mimeType() != null && !req.mimeType().isBlank() ? req.mimeType().trim() : "image/png";
        String rawB64 = req.imageBase64().trim();
        int commaIdx = rawB64.indexOf(',');
        if (commaIdx > 0) {
            rawB64 = rawB64.substring(commaIdx + 1);
        }
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(rawB64);
        } catch (Exception e) {
            return new VisionExtractResponse(false, "ERROR", "", preset,
                    "图片 Base64 格式无效", Map.of(), "", "请重新选择 PNG/JPG/WebP 格式图片。");
        }

        String prompt = buildVisionPrompt(preset, req.customPrompt());
        AiGatewayFacade.VisionExtractionOutput out = chatGatewayService.extractFromImage(
                new AiGatewayFacade.VisionExtractionCommand(bytes, mime, prompt)
        );
        if (out != null && out.success() && out.content() != null && !out.content().isBlank()) {
            Map<String, Object> fields = parseStructuredFields(out.content());
            String summary = fields.containsKey("summary") ? String.valueOf(fields.get("summary")) : truncate(out.content(), 140);
            return new VisionExtractResponse(
                    true,
                    "LIVE_VISION_LLM",
                    out.modelId(),
                    preset,
                    summary,
                    fields,
                    out.content(),
                    "已通过视觉大模型完成结构化识别，可直接一键回填业务表单或发送至 AI 助手继续分析。"
            );
        }

        String err = out != null && out.errorMessage() != null && !out.errorMessage().isBlank()
                ? out.errorMessage()
                : "当前租户尚未配置支持视觉识图的大模型密钥（如通义千问 Qwen-VL / GPT-4o / Gemini）";
        return new VisionExtractResponse(
                false,
                "VISION_KEY_REQUIRED",
                "",
                preset,
                err,
                Map.of("imageBytes", bytes.length, "mimeType", mime, "preset", preset),
                "",
                "前往「系统设置 → AI 模型配置」，点击顶部「一键接入大模型」填入通义千问（百炼）/ Gemini / OpenAI API Key 即可立即激活图片识别。"
        );
    }

    public AudioTranscribeResponse transcribeAudio(AudioTranscribeRequest req) {
        if (req == null || req.audioBase64() == null || req.audioBase64().isBlank()) {
            return new AudioTranscribeResponse(false, "", "", "请先录制或上传音频内容");
        }
        String rawB64 = req.audioBase64().trim();
        int commaIdx = rawB64.indexOf(',');
        if (commaIdx > 0) {
            rawB64 = rawB64.substring(commaIdx + 1);
        }
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(rawB64);
        } catch (Exception e) {
            return new AudioTranscribeResponse(false, "", "", "音频解码失败");
        }
        String fmt = req.format() != null && !req.format().isBlank() ? req.format().trim() : "webm";
        String hint = req.sceneHint() != null ? req.sceneHint() : "企业办公与房产销售跟进语音";
        AiGatewayFacade.AudioTranscriptionOutput out = chatGatewayService.transcribeAudio(
                new AiGatewayFacade.AudioTranscriptionCommand(bytes, fmt, hint)
        );
        if (out != null && out.success()) {
            return new AudioTranscribeResponse(true, out.modelId(), out.transcript(), "语音转写成功");
        }
        String msg = out != null && out.errorMessage() != null && !out.errorMessage().isBlank()
                ? out.errorMessage()
                : "未配置云端语音转写密钥（浏览器端已支持免费实时语音识别，或配置百炼/OpenAI Key 启用云端转写）";
        return new AudioTranscribeResponse(false, "", "", msg);
    }

    private String buildVisionPrompt(String preset, String customPrompt) {
        String base = switch (preset) {
            case "AUTO" -> """
                    你是企业业务与房产销售多模态助手。请先自动识别这张图片的业务类型（微信聊天截图 / 名片 / 价目表或户型图 / 费用票据 / 通用文档），再提取全部关键业务字段，严格输出一个 JSON 对象（不要加多余解释）：
                    {"detectedType":"WECHAT_CHAT|BUSINESS_CARD|PRICE_LIST|RECEIPT_VOUCHER|GENERAL","detectedTypeLabel":"微信聊天截图/名片/价目户型/费用票据/通用资料","summary":"一句话核心总结","customerName":"客户或联系人姓名","phone":"手机号(无则空)","budget":"预算或金额","projectOrProduct":"涉及楼盘/项目/产品","intentLevel":"HIGH/MEDIUM/LOW(不适用则空)","objections":"关键顾虑或备注","nextAction":"建议下一步立即执行的动作"}
                    """;
            case "WECHAT_CHAT" -> """
                    你是资深销售与客户洞察专家。请分析这张微信聊天截图，严格输出一个 JSON 对象（不要加多余解释），字段包括：
                    {"summary":"一句话总结聊天进展","customerName":"客户称呼","phone":"手机号(没有则空)","budget":"预算范围","projectOrProduct":"关注的楼盘/产品","intentLevel":"HIGH/MEDIUM/LOW","objections":"客户顾虑或阻力","nextAction":"建议下一步跟进动作"}
                    """;
            case "BUSINESS_CARD" -> """
                    请识别这张名片，严格输出一个 JSON 对象：
                    {"summary":"名片人物简介","customerName":"姓名","title":"职务","company":"公司名称","phone":"手机号","email":"邮箱","address":"地址"}
                    """;
            case "PRICE_LIST" -> """
                    请识别这张楼盘价目表/户型图/竞品资料，严格输出一个 JSON 对象：
                    {"summary":"房源/户型核心卖点总结","projectOrProduct":"项目名称","layout":"户型描述","area":"面积","totalPrice":"总价","unitPrice":"单价","highlights":"核心亮点与抗性"}
                    """;
            case "RECEIPT_VOUCHER" -> """
                    请识别这张费用票据/发票/收款凭证，严格输出一个 JSON 对象：
                    {"summary":"单据核验摘要","voucherType":"票据类型","amount":"金额","date":"开票/发生日期","counterparty":"开票方/收款方","taxNo":"税号或单号"}
                    """;
            default -> """
                    请全面提取图片中的关键业务信息，严格输出一个 JSON 对象：
                    {"summary":"核心内容摘要","entities":"关键人名/项目/客户","numbers":"关键金额/面积/数量","nextAction":"建议后续操作"}
                    """;
        };
        if (customPrompt != null && !customPrompt.isBlank()) {
            return base + "\n用户额外要求：" + customPrompt.trim();
        }
        return base;
    }

    private Map<String, Object> parseStructuredFields(String raw) {
        Map<String, Object> map = new LinkedHashMap<>();
        try {
            int start = raw.indexOf('{');
            int end = raw.lastIndexOf('}');
            if (start >= 0 && end > start) {
                JsonNode node = objectMapper.readTree(raw.substring(start, end + 1));
                if (node.isObject()) {
                    node.fields().forEachRemaining(e -> map.put(e.getKey(), e.getValue().asText("")));
                    return map;
                }
            }
        } catch (Exception ignored) {
        }
        Matcher phoneM = PHONE_PATTERN.matcher(raw);
        if (phoneM.find()) map.put("phone", phoneM.group(1));
        Matcher budgetM = BUDGET_PATTERN.matcher(raw);
        if (budgetM.find()) map.put("budget", budgetM.group(1) + "万");
        map.put("summary", truncate(raw, 140));
        return map;
    }

    private static String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max) + "...";
    }
}
