package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.common.auth.DataScope;
import com.saasbasics.platform.common.crm.CustomerPrivacyExtension.CustomerSummary;
import com.saasbasics.platform.modules.real_estate.entity.ReOpportunityEntity;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReOpportunityMapper extends BaseMapper<ReOpportunityEntity> {

    record VisibleCustomerLevel(String level, long cnt, long poolCount) {}

    long countSummaryOnlyOpportunities(@Param("tenantId") Long tenantId, @Param("customerId") Long customerId,
                                       @Param("viewerUserId") Long viewerUserId);

    @DataScope(resource = "crm:customer", tableAlias = "c", orgColumn = "", unitColumn = "dept_id", userColumn = "owner_user_id")
    List<CustomerSummary> searchVisibleCustomers(@Param("tenantId") Long tenantId,
                                                 @Param("viewerUserId") Long viewerUserId,
                                                 @Param("keyword") String keyword, @Param("limit") int limit);

    @DataScope(resource = "crm:customer", tableAlias = "c", orgColumn = "", unitColumn = "dept_id", userColumn = "owner_user_id")
    List<VisibleCustomerLevel> visibleCustomerLevels(@Param("tenantId") Long tenantId,
                                                     @Param("viewerUserId") Long viewerUserId);

    @DataScope(resource = "crm:customer", tableAlias = "c", orgColumn = "", unitColumn = "dept_id", userColumn = "owner_user_id")
    long countVisiblePoolCustomers(@Param("tenantId") Long tenantId, @Param("viewerUserId") Long viewerUserId);

    @com.saasbasics.platform.common.auth.DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id", unitColumn = "dept_id", userColumn = "owner_user_id")
    List<ReOpportunityEntity> searchOpportunitiesForViewer(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("managerView") boolean managerView,
            @Param("stage") String stage,
            @Param("keyword") String keyword,
            @Param("mobileHashes") List<String> mobileHashes,
            @Param("offset") int offset,
            @Param("limit") int limit, @Param("customerId") Long customerId
    );

    @com.saasbasics.platform.common.auth.DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id", unitColumn = "dept_id", userColumn = "owner_user_id")
    List<ReOpportunityEntity> searchOpportunitiesPaged(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("managerView") boolean managerView,
            @Param("stage") String stage,
            @Param("resourceType") String resourceType,
            @Param("keyword") String keyword,
            @Param("mobileHashes") List<String> mobileHashes,
            @Param("offset") int offset,
            @Param("limit") int limit,
            @Param("customerId") Long customerId
    );

    @com.saasbasics.platform.common.auth.DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id", unitColumn = "dept_id", userColumn = "owner_user_id")
    long countOpportunitiesPaged(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("managerView") boolean managerView,
            @Param("stage") String stage,
            @Param("resourceType") String resourceType,
            @Param("keyword") String keyword,
            @Param("mobileHashes") List<String> mobileHashes,
            @Param("customerId") Long customerId
    );

    @com.saasbasics.platform.common.auth.DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id", unitColumn = "dept_id", userColumn = "owner_user_id")
    int countVisibleForManager(@Param("tenantId") Long tenantId, @Param("id") Long id);

    int countSignedFamilyOrders(@Param("tenantId") Long tenantId,@Param("familyId") Long familyId);

    Long findDelegateContact(@Param("tenantId") Long tenantId,@Param("userId") Long userId,@Param("appointmentId") Long appointmentId);

    int countRestrictedShareRecipients(@Param("tenantId") Long tenantId,@Param("familyId") Long familyId,@Param("last4") String last4);

    boolean activeForVisitCallback(@Param("tenantId") Long tenantId, @Param("id") Long id);

    ReOpportunityEntity lockForNeeds(@Param("tenantId") Long tenantId, @Param("id") Long id);

    int updateWithVersion(
            @Param("tenantId") Long tenantId,
            @Param("id") Long id,
            @Param("expectedVersion") int expectedVersion,
            @Param("visibilityScope") String visibilityScope,
            @Param("stage") String stage,
            @Param("updatedBy") Long updatedBy
    );

    List<com.saasbasics.platform.common.crm.CustomerPrivacyExtension.Activity> customerActivities(
            @Param("tenant") long tenant, @Param("businesses") List<Long> businesses, @Param("limit") long limit);

    int updatePoolState(ReOpportunityEntity row);
    int syncBusinessOwner(@Param("tenantId") Long tenantId, @Param("id") Long id);
    Long lockRecipient(@Param("tenantId") Long tenantId, @Param("userId") Long userId);
    int delegateVisits(@Param("tenantId") Long tenantId, @Param("id") Long id, @Param("delegate") Long delegate);
    int closePoolEntry(@Param("tenantId") Long tenantId, @Param("id") Long id);
    com.saasbasics.platform.modules.real_estate.entity.ReOpportunityAssignmentEntity lockAssignment(
            @Param("tenantId") Long tenantId, @Param("id") Long id);
    List<com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.PoolOpportunityCardResponse> poolCards(
            @Param("tenantId") Long tenantId, @Param("pools") List<Long> pools, @Param("offset") long offset, @Param("size") int size);

    int claimFromPoolAtomic(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId,
            @Param("claimerUserId") Long claimerUserId,
            @Param("claimerUserName") String claimerUserName,
            @Param("claimerDeptId") Long claimerDeptId,
            @Param("protectionUntil") LocalDateTime protectionUntil,
            @Param("now") LocalDateTime now
    );
}
