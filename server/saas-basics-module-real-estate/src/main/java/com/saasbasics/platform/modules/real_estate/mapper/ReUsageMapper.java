package com.saasbasics.platform.modules.real_estate.mapper;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReUsageMapper {
    record Space(String workspace, String kind, int seats, long giftFen) {}
    record Job(String id, String workspace, long tenant, long actor, String request, String input, String period,
               String scene, int units, long ticks, String state, String attempt, LocalDateTime start, LocalDateTime expires) {}
    record Total(String scene,String state,long units,long ticks) {}
    record Due(long tenant,String id,String attempt) {}
    record History(String jobId,String attemptId,String period,String scene,int units,long giftTicks,String state,
                   LocalDateTime created,LocalDateTime updated,String model,boolean reconciled) {}
    record Attempt(String job,String attempt,String state,BigDecimal cost,String receipt,String model,
                   Integer prompt,Integer completion,String reference) {}
    record Entry(long tenant,String job,String attempt,String state,long operator,String evidence,LocalDateTime now) {}

    Space space(@Param("tenant") long tenant,@Param("lock") boolean lock);
    void saveAllowance(@Param("tenant") long tenant,@Param("space") Space space,@Param("period") String period);
    Space allowance(@Param("tenant") long tenant,@Param("workspace") String workspace,@Param("period") String period);
    List<Total> totals(@Param("tenant") long tenant,@Param("workspace") String workspace,@Param("period") String period);
    Job byKey(@Param("tenant") long tenant,@Param("workspace") String workspace,@Param("request") String request);
    Job job(@Param("tenant") long tenant,@Param("id") String id,@Param("lock") boolean lock);
    void create(Job job);
    int retry(Job job);
    void createAttempt(Job job);
    void log(Entry entry);
    int change(Entry entry);
    int changeAttempt(@Param("entry") Entry entry,@Param("model") String model);
    int tokens(@Param("tenant") long tenant,@Param("job") String job,@Param("attempt") String attempt,
               @Param("model") String model,@Param("run") String run,@Param("prompt") Integer prompt,
               @Param("completion") Integer completion);
    int deliver(@Param("tenant") long tenant,@Param("job") String job,@Param("attempt") String attempt,
                @Param("scope") String scope,@Param("result") String result,@Param("until") LocalDateTime until);
    String result(@Param("tenant") long tenant,@Param("job") String job,@Param("scope") String scope,@Param("now") LocalDateTime now);
    int purge(@Param("tenant") long tenant,@Param("job") String job,@Param("now") LocalDateTime now);
    List<Due> expired(@Param("now") LocalDateTime now);
    List<History> history(@Param("tenant") long tenant,@Param("workspace") String workspace,
                          @Param("actor") Long actor,@Param("period") String period);
    Attempt attempt(@Param("tenant") long tenant,@Param("job") String job,@Param("attempt") String attempt);
    int reconcile(@Param("tenant") long tenant,@Param("job") String job,@Param("attempt") String attempt,
                  @Param("cost") BigDecimal cost,@Param("receipt") String receipt,@Param("now") LocalDateTime now);
    boolean recorded(Entry entry);
    Long tenantFor(@Param("workspace") String workspace);
    List<com.saasbasics.platform.modules.real_estate.service.RealEstateUsage.Evidence> unverified(
            @Param("tenant") long tenant,@Param("workspace") String workspace,@Param("jobId") String jobId);
}
