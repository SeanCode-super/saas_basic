package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.entity.ReShareGrantEntity;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;

/** Applies the same disclosure rules to guest, advisor and old share endpoints. */
final class RealEstateShareFeedback {

    private RealEstateShareFeedback() {}

    static String deviceKey(String token, String device) {
        if (device == null || !device.matches("[A-Za-z0-9_-]{43}")) return null;
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest((token + ":" + device).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    static Map<String, Map<String, String>> entries(ObjectMapper json, ReShareGrantEntity grant) {
        String raw = grant.getMemberFeedbackJson();
        if (raw == null || raw.isBlank()) return new LinkedHashMap<>();
        try {
            Map<String, Map<String, String>> parsed = json.readValue(raw, new TypeReference<>() {});
            if (parsed == null) return new LinkedHashMap<>();
            parsed.entrySet().removeIf(e -> e.getValue() == null || !e.getValue().containsKey("scope") || !e.getValue().containsKey("payload"));
            return parsed;
        } catch (JsonProcessingException e) {
            // Early share forms stored a single note with its scope on the grant.
            String legacyScope = Objects.toString(grant.getFeedbackScope(), "ADVISOR_ONLY");
            Map<String, Map<String, String>> entries = new LinkedHashMap<>();
            entries.put("legacy", Map.of("scope", legacyScope, "payload", raw));
            return entries;
        }
    }

    static List<Map<String, String>> visible(ObjectMapper json, ReShareGrantEntity grant, boolean advisor, String deviceKey) {
        List<Map<String, String>> visible = new ArrayList<>();
        entries(json, grant).forEach((author, entry) -> {
            String scope = entry.get("scope");
            boolean mine = deviceKey != null && author.equals(deviceKey);
            if (!"GROUP".equals(scope) && !(advisor && "ADVISOR_ONLY".equals(scope)) && !mine) return;
            // The device digest, the matching mobile digits and raw author identity stay on the server.
            var note = new LinkedHashMap<String, String>();
            note.put("scope", scope);
            note.put("payload", entry.get("payload"));
            if (mine) note.put("mine", "true");
            visible.add(note);
        });
        return visible;
    }

    static String staffView(ObjectMapper json, ReShareGrantEntity grant) {
        return writeVisible(json, visible(json, grant, true, null));
    }

    static String writeVisible(ObjectMapper json, List<Map<String, String>> entries) {
        if (entries.isEmpty()) return null;
        try {
            return json.writeValueAsString(entries);
        } catch (JsonProcessingException e) {
            throw new BizException("SHARE_FEEDBACK_INVALID", "选房意见格式无效");
        }
    }
}
