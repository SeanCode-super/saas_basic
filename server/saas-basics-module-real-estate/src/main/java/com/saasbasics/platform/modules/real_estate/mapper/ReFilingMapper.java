package com.saasbasics.platform.modules.real_estate.mapper;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReFilingMapper {

    List<Map<String, Object>> listByOpportunity(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId);

    List<Map<String, Object>> listAll(
            @Param("tenantId") Long tenantId,
            @Param("keyword") String keyword);

    Map<String, Object> findById(
            @Param("tenantId") Long tenantId,
            @Param("id") Long id);

    Map<String, Object> findProjectFilingMeta(
            @Param("tenantId") Long tenantId,
            @Param("projectId") Long projectId);

    Map<String, Object> findOpportunityFilingMeta(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId);

    Map<String, Object> findUserBasic(
            @Param("tenantId") Long tenantId,
            @Param("userId") Long userId);

    int insertFiling(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId,
            @Param("projectId") Long projectId,
            @Param("projectName") String projectName,
            @Param("filingContactName") String filingContactName,
            @Param("filingContactPhone") String filingContactPhone,
            @Param("customerName") String customerName,
            @Param("customerPhoneMasked") String customerPhoneMasked,
            @Param("advisorUserId") Long advisorUserId,
            @Param("advisorName") String advisorName,
            @Param("advisorPhone") String advisorPhone,
            @Param("expectedVisitAt") LocalDateTime expectedVisitAt,
            @Param("protectionDays") int protectionDays,
            @Param("expiresAt") LocalDateTime expiresAt,
            @Param("filingText") String filingText,
            @Param("remark") String remark,
            @Param("createdBy") Long createdBy);

    Long lastInsertId();

    int renewFiling(
            @Param("tenantId") Long tenantId,
            @Param("id") Long id,
            @Param("protectionDays") int protectionDays,
            @Param("expiresAt") LocalDateTime expiresAt,
            @Param("filingText") String filingText);

    int markVisited(
            @Param("tenantId") Long tenantId,
            @Param("id") Long id);
}
