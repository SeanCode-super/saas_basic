package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.modules.real_estate.dto.EstateHomeTask;
import com.saasbasics.platform.modules.real_estate.dto.ReOperationsDtos.*;
import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReOperationsMapper {
    @com.baomidou.mybatisplus.annotation.InterceptorIgnore(tenantLine = "true")
    List<EstateHomeTask> homeTasks(@Param("kind") String kind, @Param("tenant") Long tenant, @Param("actor") Long actor,
            @Param("depts") List<Long> departments, @Param("all") boolean all);
    record HoldDeadline(Long id,String room,java.time.LocalDate deadline) {}
    List<HoldDeadline> knownHolds(@Param("tenant") Long tenant,@Param("opportunity") Long opportunity,@Param("actor") Long actor);
    Map<String,Object> phonePolicy(@Param("tenant") Long tenantId);
    com.saasbasics.platform.modules.real_estate.entity.ReFinanceDocumentEntity lockDocument(@Param("tenant") Long tenant,@Param("id") Long id);
    int saveBudget(@Param("tenant") Long tenant,@Param("actor") Long actor,@Param("budget") Budget budget);
    int setPhonePolicy(@Param("tenant") Long tenantId,@Param("actor") Long actor,@Param("daily") int daily,@Param("hourly") int hourly);

    // Each work-page branch constrains its base tables and joins using the authenticated tenant.
    @com.baomidou.mybatisplus.annotation.InterceptorIgnore(tenantLine = "true")
    List<Map<String,Object>> rows(@Param("queue") String queue,@Param("tenant") Long tenant,@Param("actor") Long actor,
        @Param("depts") List<Long> depts,@Param("all") boolean all,@Param("mayManage") boolean mayManage,@Param("recordId") Long recordId,@Param("owner") Long owner,@Param("projectId") Long projectId,
        @Param("offset") int offset,@Param("limit") int limit);
    List<Member> members(@Param("tenant") Long tenant,@Param("actor") Long actor,@Param("dept") Long dept,
        @Param("all") boolean all,@Param("keyword") String keyword,@Param("id") Long id);
    @com.baomidou.mybatisplus.annotation.InterceptorIgnore(tenantLine = "true")
    List<Long> visibleDepartments(@Param("tenant") Long tenant,@Param("actor") Long actor,@Param("dept") Long dept);
    boolean companyScope(@Param("tenant") Long tenant,@Param("actor") Long actor);
    java.math.BigDecimal reservedRefund(@Param("tenant") Long tenant,@Param("receipt") Long receipt);
    int publishNotice(@Param("notice") Map<String,Object> notice);
    int sendNotice(@Param("tenant") Long tenant,@Param("noticeId") Long noticeId,@Param("user") Long user);
    int acknowledge(@Param("tenant") Long tenant,@Param("noticeId") Long noticeId,@Param("user") Long user);
    int saveTarget(@Param("tenant") Long tenant,@Param("dept") Long dept,@Param("actor") Long actor,@Param("target") Target target);
    int assignStore(@Param("tenant") Long tenant,@Param("id") Long id,@Param("dept") Long dept);
    int payLedger(@Param("tenant") Long tenant,@Param("id") Long id,@Param("actor") Long actor,@Param("voucher") String voucher,@Param("amount") java.math.BigDecimal amount);
    int resolveOffline(@Param("tenant") Long tenant,@Param("id") Long id,@Param("actor") Long actor,@Param("status") String status);
}
