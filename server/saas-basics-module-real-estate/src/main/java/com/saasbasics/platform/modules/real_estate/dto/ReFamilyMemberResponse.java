package com.saasbasics.platform.modules.real_estate.dto;

import java.time.LocalDateTime;
import java.util.List;

public record ReFamilyMemberResponse(
        Long id,
        Long familyId,
        Long customerId,
        String salutation,
        String fullName,
        List<String> roles,
        boolean isResident,
        boolean isPrimaryContact,
        String mobileMasked,
        boolean hasMobile,
        String preferredChannel,
        String contactWindow,
        boolean dndEnabled,
        String dndScope,
        LocalDateTime lastVerifiedAt
) {}
