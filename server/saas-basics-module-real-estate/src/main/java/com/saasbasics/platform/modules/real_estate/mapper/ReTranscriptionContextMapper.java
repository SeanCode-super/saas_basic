package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.modules.real_estate.entity.ReVisitRecordingEntity;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** Read the current authorization and the two permitted vocabulary columns, never the CRM notes. */
@Mapper
public interface ReTranscriptionContextMapper {
    record Visit(Long ownerId, String visibility, String projectCode) {}
    record ProjectName(String projectName, String district) {}

    Visit activeVisit(@Param("job") ReVisitRecordingEntity job);

    List<String> recorderPermissions(@Param("tenant") long tenant, @Param("recorder") long recorder);

    List<ProjectName> onSaleNames(@Param("tenant") long tenant, @Param("opportunity") long opportunity,
                                  @Param("project") String project);
}
