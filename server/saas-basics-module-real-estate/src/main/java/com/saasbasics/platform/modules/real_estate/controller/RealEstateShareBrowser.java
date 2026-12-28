package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.service.RealEstateChannelFeedback;
import com.saasbasics.platform.security.vault.CredentialVaultService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

/** Card-scoped HttpOnly receipts. The raw device ID remains compatible with pre-existing feedback digests. */
@Component
final class RealEstateShareBrowser {
    static final String COOKIE = "re_family_feedback";
    private static final String BACKUP = COOKIE + "_";
    private static final SecureRandom RANDOM = new SecureRandom();
    private final CredentialVaultService vault;
    private final RealEstateChannelFeedback channel;

    RealEstateShareBrowser(CredentialVaultService vault, RealEstateChannelFeedback channel) {
        this.vault = vault;
        this.channel = channel;
    }

    record Receipt(String device, String proof) {}

    private static void add(Map<String,Receipt> candidates, String value) {
        if (value == null || !value.matches("[A-Za-z0-9_-]{43}([.][a-f0-9]{64})?")) return;
        String device = value.substring(0,43);
        if (value.length() > 43) candidates.put(device,new Receipt(device,value.substring(44)));
        else candidates.putIfAbsent(device,new Receipt(device,null));
    }

    Receipt read(String token, String suffix, String primary, HttpServletRequest request) {
        var candidates = new LinkedHashMap<String,Receipt>();
        add(candidates,primary);
        if (request != null && request.getCookies() != null) {
            for (var cookie : request.getCookies()) {
                if (COOKIE.equals(cookie.getName()) || cookie.getName().startsWith(BACKUP))
                    add(candidates,cookie.getValue());
            }
        }
        if (candidates.size() > 1) {
            // Two simultaneous first opens may set different cookies in either order. Keep the one
            // that actually granted consent, even if the second GET arrived after the first POST.
            var bound = channel.boundDevice(token,suffix,candidates.keySet());
            if (bound != null) return candidates.get(bound);
        }
        if (!candidates.isEmpty()) return candidates.firstEntry().getValue();
        byte[] entropy = new byte[32];
        RANDOM.nextBytes(entropy);
        return new Receipt(Base64.getUrlEncoder().withoutPadding().encodeToString(entropy),null);
    }

    private List<String> proofs(String token, String device) {
        return vault.blindIndexes("real-estate-share-browser:" + token,device).stream()
                .map(index -> index.substring(index.lastIndexOf(':') + 1)).toList();
    }

    void requireIssued(String token, String suffix, Receipt receipt) {
        if (receipt.proof() != null) {
            byte[] candidate = receipt.proof().getBytes(StandardCharsets.US_ASCII);
            if (proofs(token,receipt.device()).stream().anyMatch(expected ->
                    MessageDigest.isEqual(expected.getBytes(StandardCharsets.US_ASCII),candidate))) return;
        } else if (channel.boundDevice(token,suffix,List.of(receipt.device())) != null) {
            // A legacy browser may already hold the original consent receipt.
            return;
        }
        throw new BizException("SELECTION_DEVICE","请允许当前站点使用浏览器 Cookie，重新核验后再授权");
    }

    void write(String token, boolean channelCard, Receipt receipt, HttpServletRequest request, HttpServletResponse response) {
        String value = receipt.device();
        if (channelCard) value += "." + proofs(token,value).getFirst();
        boolean secure = request != null && request.isSecure();
        cookie(COOKIE, value, token, secure, response);
        if (channelCard && receipt.proof() == null) {
            // Independent names prevent a late first verification response from destroying the
            // browser's only copy. Unrelated cards never receive these cookies.
            cookie(BACKUP + UUID.randomUUID(),value,token,secure,response);
        }
    }

    private static void cookie(String name, String value, String token, boolean secure, HttpServletResponse response) {
        var cookie = ResponseCookie.from(name,value).httpOnly(true).secure(secure)
                .path("/api/public/real-estate/shares/" + token).sameSite("Strict").maxAge(Duration.ofDays(30)).build();
        response.addHeader(HttpHeaders.SET_COOKIE,cookie.toString());
    }
}
