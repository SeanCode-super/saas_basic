package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.common.auth.DataScope;
import java.time.LocalDateTime;
import java.time.LocalDate;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReTeamProgressMapper {
    record Member(long id,String name,long dept,boolean leader) {}
    record Criteria(long tenant,long user,long dept,boolean leader,String view,int offset,int limit,Long focus) {}
    record Totals(int openCount,int overdue,int awaiting,int signedCount,int lostCount,int unverified,int verified) {}
    record Row(long id,String code,int version,long owner,String advisor,String title,String obstacle,
               String stage,String outcome,String nextStep,LocalDateTime due,LocalDateTime lastContact,
               LocalDateTime lastVisit,LocalDateTime nextVisit,LocalDateTime signedAt,
               int promises,int waiting,int overdue,Long eventId,String action,String detail,
               LocalDateTime recorded,LocalDateTime deadline,int transferredPlans,int transferredVisits,
               int transferredInvitations,int closedCards,int feedbackCards,Long parentId,
               Long evidenceId,String proofState,String project,String reference,LocalDate signedOn,String proofNote,
               Long submitter,String submissionNote,LocalDateTime checkedAt) {}
    record Project(long id,String name) {}
    record Proof(long id,long tenant,long opportunity,long actor,long submitter,String key,String kind,Long parent,
                 long project,String projectName,String reference,LocalDate signedOn,String note) {}
    record Event(long tenant,long opportunity,long actor,long source,long target,String kind,String key,
                 String note,LocalDateTime deadline,Long plan,Long parent,int version,int plans,
                 int visits,int invitations,int cards,int feedback) {}
    record Change(long tenant,long actor,long id,long from,long to,String name,long dept,int version) {}
    record Exit(long tenant,long from,long to) {}
    record ProtectedCase(long id,int version,int tasks,int visits,int invitations,LocalDateTime due) {}
    List<ProtectedCase> protectedCases(Exit exit);
    int protectPrivateTasks(@Param("tenant") long tenant,@Param("id") long id);
    int protectPrivateVisits(@Param("tenant") long tenant,@Param("id") long id);

    List<Project> projects(@Param("tenant") long tenant);
    Proof findProof(@Param("tenant") long tenant,@Param("user") long user,@Param("key") String key);
    Proof latestProof(@Param("tenant") long tenant,@Param("id") long id);
    String used(@Param("tenant") long tenant,@Param("project") long project,@Param("reference") String reference);
    int logProof(Proof proof);
    int lossRecorded(@Param("tenant") long tenant,@Param("id") long id,@Param("version") int version);
    int pooledCustomer(@Param("tenant") long tenant,@Param("customer") long customer,@Param("viewer") long viewer);
    int team(@Param("tenant") long tenant);
    String lockTeam(@Param("tenant") long tenant);
    List<Member> members(@Param("tenant") long tenant);
    @DataScope(resource="real_estate:opportunity", tableAlias="o", orgColumn="dept_id", unitColumn="dept_id", userColumn="owner_user_id")
    Totals totals(Criteria criteria);
    @DataScope(resource="real_estate:opportunity", tableAlias="o", orgColumn="dept_id", unitColumn="dept_id", userColumn="owner_user_id")
    List<Row> rows(Criteria criteria);
    Event prior(@Param("tenant") long tenant,@Param("actor") long actor,@Param("key") String key);
    Long pending(@Param("tenant") long tenant,@Param("id") long id,@Param("owner") long owner);
    Long plan(@Param("tenant") long tenant,@Param("id") long id,@Param("event") long event);
    int finishPlan(@Param("tenant") long tenant,@Param("id") long id,@Param("owner") long owner,
                   @Param("plan") long plan,@Param("note") String note);
    int log(Event event);
    int signed(@Param("tenant") long tenant,@Param("id") long id);
    List<Long> remaining(Exit exit);
    int changeOwner(Change change);
    int changeCustomer(Change change);
    int changeVisits(Change change);
    int changeInvitations(Change change);
    int changePlans(Change change);
    record Feedback(String entries,String scope,boolean approvedChannel) {}
    List<Feedback> feedback(@Param("tenant") long tenant,@Param("id") long id);
    int closeCards(@Param("tenant") long tenant,@Param("id") long id);
    int cancelOffers(@Param("tenant") long tenant,@Param("id") long id);
    int closeDepartedCards(Exit exit);
    int releaseInvitations(Exit exit);
    int cancelIncoming(Exit exit);
    int releaseVisitRoles(Exit exit);
    int releaseDelegation(Exit exit);
    int returnTasks(@Param("exit") Exit exit,@Param("eligible") List<Long> eligible);
    int blockingJobs(@Param("tenant") long tenant,@Param("id") long id);
}
