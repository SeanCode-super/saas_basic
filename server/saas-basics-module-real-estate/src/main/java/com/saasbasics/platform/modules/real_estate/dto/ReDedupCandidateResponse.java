package com.saasbasics.platform.modules.real_estate.dto;

public record ReDedupCandidateResponse(
        Long memberId,
        Long familyId,
        Long customerId,
        String salutation,
        String mobileMasked,
        String ownerHint,
        boolean accessibleToViewer
) {}
