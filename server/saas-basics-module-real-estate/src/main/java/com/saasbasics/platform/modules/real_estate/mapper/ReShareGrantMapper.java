package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReShareGrantEntity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import java.util.List;
import java.math.BigDecimal;

@Mapper
public interface ReShareGrantMapper extends BaseMapper<ReShareGrantEntity> {
    ReShareGrantEntity issued(@Param("tenant") long tenant, @Param("user") long user, @Param("key") String key);

    boolean changedSince(@Param("tenant") long tenant, @Param("ids") List<Long> ids,
                         @Param("issued") java.time.LocalDateTime issued);

    List<ReShareGrantEntity> currentPublished(@Param("tenant") long tenant,@Param("user") long user,
                                              @Param("opportunity") Long opportunity);

    com.saasbasics.platform.modules.real_estate.dto.ReCommercialSuiteDtos.LatestShareLinkResponse latestOwnedPublicShare(
            @Param("tenant") Long tenant, @Param("user") Long user, @Param("opportunity") Long opportunity);

    record SharedRoom(Long id, String projectName, String unitLabel) {}
    List<SharedRoom> sharedRooms(@Param("tenant") Long tenant, @Param("ids") List<Long> ids);

    record GuestNotice(String kind,String detail,String status,java.time.LocalDateTime time,String address,String room) {}
    List<GuestNotice> guestNotices(@Param("tenant") Long tenant,@Param("grant") Long grant,
            @Param("member") String member,@Param("request") String request);

    record Benefit(BigDecimal discountAmount,String benefitsJson) {}
    List<Benefit> approvedBenefits(@Param("tenant") Long tenant,@Param("opportunity") Long opportunity,@Param("unit") Long unit,@Param("version") Integer version);
}
