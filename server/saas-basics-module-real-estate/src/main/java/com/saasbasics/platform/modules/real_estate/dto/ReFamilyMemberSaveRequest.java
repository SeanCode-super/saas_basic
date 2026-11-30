package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.NotBlank;
import java.time.LocalDateTime;
import java.util.List;

public record ReFamilyMemberSaveRequest(
        Long customerId,
        @NotBlank(message = "家庭成员称谓不能为空") String salutation,
        String fullName,
        List<String> roles,
        Boolean isResident,
        Boolean isPrimaryContact,
        String mobile,
        String preferredChannel,
        String contactWindow,
        Boolean dndEnabled,
        List<String> dndChannels,
        String dndScope,
        LocalDateTime dndEffectiveAt,
        LocalDateTime dndResumeAt,
        String sourceType,
        String contactConsentMethod
) {
    public ReFamilyMemberSaveRequest(Long customerId,String salutation,String fullName,List<String> roles,Boolean isResident,
            Boolean isPrimaryContact,String mobile,String preferredChannel,String contactWindow,Boolean dndEnabled,List<String> dndChannels,
            String dndScope,LocalDateTime dndEffectiveAt,LocalDateTime dndResumeAt,String sourceType) {
        this(customerId,salutation,fullName,roles,isResident,isPrimaryContact,mobile,preferredChannel,contactWindow,
                dndEnabled,dndChannels,dndScope,dndEffectiveAt,dndResumeAt,sourceType,null);
    }
}
