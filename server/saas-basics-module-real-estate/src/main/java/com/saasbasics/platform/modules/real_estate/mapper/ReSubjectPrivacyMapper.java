package com.saasbasics.platform.modules.real_estate.mapper;
import org.apache.ibatis.annotations.*;
@Mapper
public interface ReSubjectPrivacyMapper {
    void familyText(@Param("t") Long tenant,@Param("family") Long family,@Param("term") String term);
    void opportunityText(@Param("t") Long tenant,@Param("family") Long family,@Param("term") String term);
    void businessText(@Param("t") Long tenant,@Param("family") Long family,@Param("term") String term);
    void subjectEvidence(@Param("t") Long tenant,@Param("member") Long member,@Param("term") String term);
    void scrubStudio(@Param("t") Long tenant,@Param("hashes") java.util.List<String> hashes);
    void forgetStudioGate(@Param("t") Long tenant,@Param("hashes") java.util.List<String> hashes);
    void scrubReplay(@Param("t") Long tenant,@Param("family") Long family);
    void revokeShares(@Param("t") Long tenant,@Param("family") Long family,@Param("last4") String last4);
}
