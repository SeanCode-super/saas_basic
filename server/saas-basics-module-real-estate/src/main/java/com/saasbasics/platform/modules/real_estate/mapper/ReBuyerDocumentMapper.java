package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.modules.real_estate.dto.BuyerDocumentAccess;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.*;

@Mapper
public interface ReBuyerDocumentMapper {
    record Legacy(long tenantId,long id){}
    record Amend(long id,String proposal,String previous){}
    @com.baomidou.mybatisplus.annotation.InterceptorIgnore(tenantLine="true")
    List<Legacy> legacyTenants(@Param("after") long after);
    List<Amend> oldAmendments(@Param("tenant") Long tenant,@Param("order") Long order);
    void replaceAmendment(@Param("tenant") Long tenant,@Param("id") Long id,@Param("proposal") String proposal,@Param("previous") String previous);
    void updateLegacyDetails(@Param("tenant") Long tenant,@Param("id") Long id,@Param("buyers") String buyers,@Param("review") String review);
    record Review(String buyerRef,String qualification,String mortgageReview,String missingCipher){}
    List<Review> reviews(@Param("tenant") Long tenant,@Param("order") Long order);
    void saveReview(@Param("tenant") Long tenant,@Param("order") Long order,@Param("actor") Long actor,@Param("r") Review review);
    record Document(Long id,Long tenantId,Long orderId,String buyerRef,String documentKind,String mediaType,Integer fileBytes,String objectKey,String sealedKey,String fileDigest,String status,String requestId,Long createdBy,LocalDateTime createdAt){}
    List<BuyerDocumentAccess> inbox(@Param("tenant") Long tenant,@Param("actor") Long actor,@Param("purposes") List<String> purposes,@Param("scope") com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService.Scope scope);
    record Grant(Long id,Long userId,String staffName,String purpose,LocalDateTime allowedUntil){}
    List<Document> documents(@Param("tenant") Long tenant,@Param("order") Long order);
    void insert(@Param("doc") Map<String,Object> document);
    void updateLegacyBuyers(@Param("tenant") Long tenant,@Param("id") Long order,@Param("buyers") String buyers);
    void revoke(@Param("tenant") Long tenant,@Param("id") Long doc,@Param("actor") Long actor);
    List<Grant> grants(@Param("tenant") Long tenant,@Param("doc") Long doc);
    void grant(@Param("tenant") Long tenant,@Param("doc") Long doc,@Param("actor") Long actor,@Param("user") Long user,@Param("purpose") String purpose,@Param("until") LocalDateTime until);
    int withdraw(@Param("tenant") Long tenant,@Param("doc") Long doc,@Param("id") Long grant);
    boolean staffActive(@Param("tenant") Long tenant,@Param("actor") Long actor);
}
