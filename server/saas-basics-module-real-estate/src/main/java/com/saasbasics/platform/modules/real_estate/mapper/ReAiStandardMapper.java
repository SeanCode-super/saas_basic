package com.saasbasics.platform.modules.real_estate.mapper;

import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReAiStandardMapper {

    Map<String, Object> findProfile(@Param("tenantId") Long tenantId);

    int upsertProfile(
            @Param("tenantId") Long tenantId,
            @Param("profileName") String profileName,
            @Param("activeModelHint") String activeModelHint,
            @Param("systemRolePrompt") String systemRolePrompt,
            @Param("sopWeightsJson") String sopWeightsJson,
            @Param("companyPlaybookJson") String companyPlaybookJson,
            @Param("forbiddenRedlinesJson") String forbiddenRedlinesJson,
            @Param("strictJsonSchemaEnabled") int strictJsonSchemaEnabled,
            @Param("updatedBy") Long updatedBy);

    Map<String, Object> findOpportunityFullMeta(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId);

    List<Map<String, Object>> listOpportunityCalls(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId);

    List<Map<String, Object>> listOpportunityWechats(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId);

    List<Map<String, Object>> listOpportunityFollowups(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId);

    List<Map<String, Object>> listOpportunityFilings(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId);

    List<Map<String, Object>> listOpportunityVisits(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId);

    Map<String, Object> countOpportunityTradeProgress(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId);

    Map<String, Object> findJourneySnapshot(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId);

    int upsertJourneySnapshot(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId,
            @Param("dataHash") String dataHash,
            @Param("aiSource") String aiSource,
            @Param("analysisJson") String analysisJson);
}
