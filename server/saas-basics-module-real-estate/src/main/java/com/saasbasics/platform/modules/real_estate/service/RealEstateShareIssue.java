package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.PublicShareCreateRequest;
import com.saasbasics.platform.modules.real_estate.entity.ReShareGrantEntity;
import com.saasbasics.platform.modules.real_estate.entity.ReUnitEntity;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Objects;
import java.util.StringJoiner;

/** A retry identifies the original issue, never the current contents of a previously issued card. */
final class RealEstateShareIssue {
    private RealEstateShareIssue() {}

    static void identify(ReShareGrantEntity grant, PublicShareCreateRequest request) {
        String id = request.requestId();
        if (id != null && !id.matches("[A-Za-z0-9._:-]{1,96}")) {
            throw new BizException("SHARE_REQUEST_ID", "请核对发卡请求编号");
        }
        // The ordered room IDs also define the order of prices. Map order and decimal scale can vary on retry.
        var body = new StringJoiner("|").add("share-v1").add(request.opportunityId().toString())
                .add(request.recipientPhoneLast4()).add(Boolean.toString(request.includeTour()))
                .add(Objects.toString(request.expiresAt(), "default"))
                .add(Objects.toString(request.channel(), "-")).add(Objects.toString(request.selectionRevision(), "-"));
        for (long room : request.unitIds()) {
            body.add(Long.toString(room));
            if (request.prices() != null) body.add(request.prices().get(room).stripTrailingZeros().toString());
        }
        String hash = digest(body.toString());
        grant.setIssueHash(hash);
        grant.setIssueKey(digest(id == null ? "implicit:" + hash : "request:" + id));
    }

    static String stockHash(List<ReUnitEntity> rooms) {
        var snapshot = new StringJoiner("|").add("stock-v1");
        rooms.stream().sorted(Comparator.comparing(ReUnitEntity::getId)).forEach(unit -> snapshot
                .add(unit.getId().toString()).add(Objects.toString(unit.getVersion(), "-"))
                .add(Objects.toString(unit.getPriceVersion(), "-")).add(Objects.toString(unit.getCurrency(), "-"))
                .add(unit.getTotalPrice() == null ? "-" : unit.getTotalPrice().stripTrailingZeros().toString()));
        return digest(snapshot.toString());
    }

    private static String digest(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
