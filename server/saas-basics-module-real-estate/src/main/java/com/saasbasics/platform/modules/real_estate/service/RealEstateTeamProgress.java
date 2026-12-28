package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReShareGrantEntity;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.auth.WorkspaceDepartureGuard;
import com.saasbasics.platform.common.auth.WorkspacePublisherGuard;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.real_estate.entity.ReOpportunityEntity;
import com.saasbasics.platform.modules.real_estate.entity.ReOpportunityAssignmentEntity;
import com.saasbasics.platform.modules.real_estate.entity.ReWorkPlanEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReOpportunityAssignmentMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReOpportunityMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReTeamProgressMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReTeamProgressMapper.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReWorkPlanMapper;
import jakarta.validation.constraints.*;
import java.time.LocalDateTime;
import java.time.LocalDate;
import java.util.Locale;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Selling teams only. The work queue and assignee change in the same transaction. */
@Service
public class RealEstateTeamProgress implements WorkspaceDepartureGuard {
    private static final Set<String> VIEWS=Set.of("OPEN","OVERDUE","AWAITING","SIGNED","LOST","UNVERIFIED","EXTERNAL");
    private static final Set<String> LOST=Set.of("LOST","CLOSED","CANCELLED","DROPPED","INVALID");
    private static final int PAGE=12;
    private final ReTeamProgressMapper mapper;
    private final ObjectMapper json;
    private final ReOpportunityMapper opportunities;
    private final ReOpportunityAssignmentMapper assignments;
    private final ReWorkPlanMapper plans;
    private final WorkspacePublisherGuard publisher;
    private final RealEstateOperationsService operations;
    private final RealEstateSecurityService security;

    public RealEstateTeamProgress(ReTeamProgressMapper mapper, ReOpportunityMapper opportunities,
            ReOpportunityAssignmentMapper assignments, ReWorkPlanMapper plans,
            WorkspacePublisherGuard publisher, RealEstateOperationsService operations, RealEstateSecurityService security, ObjectMapper json) {
        this.json=json;
        this.mapper=mapper;
        this.opportunities=opportunities;
        this.assignments=assignments;
        this.plans=plans;
        this.publisher=publisher;
        this.operations=operations;
        this.security=security;
    }

    public record Board(boolean leader,long viewer,List<Member> recipients,Totals totals,
                        List<Row> rows,int page,boolean more,List<Project> projects) {}
    public record Action(@NotNull UUID key,@NotBlank String kind,@Positive long opportunity,
                         @Positive int version,@Positive long target,@NotBlank @Size(max=300) String note,
                         LocalDateTime deadline,Long parent) {}
    public record Evidence(@NotNull UUID key,@NotBlank String kind,@Positive long opportunity,
                           @Positive int version,Long parent,Long project,String reference,
                           LocalDate signedOn,@NotBlank @Size(max=300) String note) {}
    public record Receipt(String kind,int plans,int visits,int invitations,int cards,int feedback) {}
    private record Team(AuthPrincipal actor,Member self,List<Member> roster) {
        long tenant(){return actor.tenantId();}
        Member recipient(long id) {
            return roster.stream().filter(m -> m.id()==id && m.dept()==self.dept()).findFirst()
                .orElseThrow(() -> new BizException("TEAM_RECIPIENT","接手人已不可用，请刷新后重新选择"));
        }
    }

    private static void require(boolean ok) {
        if (!ok) throw new BizException("TEAM_FORBIDDEN","当前空间、岗位或客户授权不允许此操作");
    }
    private static void current(boolean ok) {
        if (!ok) throw new BizException("TEAM_CHANGED","客户、负责人或待办已变化，请刷新后核对");
    }
    private static boolean readable(ReOpportunityEntity o) {
        return o!=null && Integer.valueOf(0).equals(o.getDeleted()) && !"SUMMARY_ONLY".equalsIgnoreCase(o.getVisibilityScope());
    }
    private static boolean terminal(String stage) {
        return LOST.contains(stage) || Set.of("SIGNED","DEAL","WON").contains(stage);
    }

    boolean managedTeam(AuthPrincipal actor) {
        return actor!=null && mapper.team(actor.tenantId())==1;
    }

    boolean checkDetail(AuthPrincipal actor,long id) {
        boolean managed=managedTeam(actor);
        if (managed) team(actor,false,false);
        security.requireOpportunityDetails(opportunities.selectById(id),actor);
        return managed;
    }

    List<Long> targets(AuthPrincipal actor) {
        return team(actor,false,true).roster.stream().map(Member::id).toList();
    }

    void checkPoolRead(AuthPrincipal actor) {
        if (managedTeam(actor)) team(actor,false,false);
    }

    boolean enabled(AuthPrincipal actor) {
        return actor!=null && RealEstateRoleAccess.has(actor,"pool") && RealEstateRoleAccess.has(actor,"followup")
            && RealEstateRoleAccess.has(actor,"query") && managedTeam(actor);
    }

    private Team team(AuthPrincipal actor,boolean write,boolean requireLeader) {
        require(actor!=null && Objects.equals(actor.tenantId(),TenantAccessContextHolder.requiredTenantId()));
        long tenant=actor.tenantId();
        if (write) require(mapper.lockTeam(tenant)!=null);
        require(enabled(actor));
        List<Member> available=mapper.members(tenant).stream()
            .filter(m -> publisher.activePublisher(tenant,m.id())).toList();
        Member self=available.stream().filter(m -> m.id()==actor.userId()).findFirst()
            .orElseThrow(()->new BizException("TEAM_CHANGED","团队任职已变化，请重新登录"));
        if (self.leader()) {
            RealEstateRoleAccess.require(actor,"team");
            RealEstateRoleAccess.require(actor,"assign");
            var scope=operations.scope(actor);
            require(scope.all() || scope.departments().contains(self.dept()));
        } else require(!requireLeader);
        return new Team(actor,self,available.stream().filter(m->m.dept()==self.dept()).toList());
    }

    @Transactional(readOnly=true)
    public Board board(String view,int page) {
        return board(view,page,null);
    }

    @Transactional(readOnly=true)
    public Board board(String view,int page,Long focus) {
        var team=team(AuthContext.requirePrincipal(),false,false);
        if (!VIEWS.contains(view) || page<1 || page>100000 || (focus!=null && focus<1))
            throw new BizException("TEAM_FILTER","请重新选择进展范围");
        boolean manager=team.self.leader();
        var c=new Criteria(team.tenant(),team.self.id(),team.self.dept(),manager,view,(page-1)*PAGE,PAGE+1,focus);
        var totals=mapper.totals(c);
        var rows=mapper.rows(c);
        return new Board(manager,team.self.id(),manager?team.roster:List.of(),totals,rows.stream().limit(PAGE).toList(),page,rows.size()>PAGE,manager?List.of():mapper.projects(team.tenant()));
    }

    static String description(String raw) {
        var note=raw==null?"":raw.trim();
        var digits=note.replaceAll("[^0-9]","");
        if (note.isEmpty() || note.length()>300 || digits.matches(".*1[3-9][0-9]{9}.*"))
            throw new BizException("TEAM_NOTE","请填写不含私人电话的说明，最多 300 字");
        return note;
    }

    private static boolean activeProof(String kind) {
        return "SUBMIT".equals(kind) || "VERIFIED".equals(kind);
    }

    private void logProof(Proof e) {
        current(mapper.logProof(e)==1);
        security.recordAudit(e.tenant(),AuthContext.requirePrincipal(),"TEAM_PROOF_"+e.kind(),"RE_OPPORTUNITY",
            String.valueOf(e.opportunity()),"{\"request\":\""+e.key()+"\",\"submitter\":"+e.submitter()+",\"parent\":"+e.parent()+"}");
    }

    private static Proof review(Proof source,String kind,long user,String key,String note) {
        return new Proof(0,source.tenant(),source.opportunity(),user,source.submitter(),key,kind,source.id(),
            source.project(),source.projectName(),source.reference(),source.signedOn(),note);
    }

    /** This records the channel's external receipt for internal review only. */
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public String evidence(Evidence request) {
        boolean submit="SUBMIT".equals(request.kind());
        boolean withdraw="WITHDRAW".equals(request.kind());
        boolean verify="VERIFIED".equals(request.kind());
        boolean revoke="VOID".equals(request.kind());
        require(submit || withdraw || verify || revoke || "RETURN".equals(request.kind()));
        var t=team(AuthContext.requirePrincipal(),true,!submit && !withdraw);
        long tenant=t.tenant(),user=t.self.id(),id=request.opportunity();
        var opp=opportunities.lockForNeeds(tenant,id);
        require(readable(opp) && Integer.valueOf(0).equals(opp.getInPool()) && Objects.equals(opp.getDeptId(),t.self.dept()));
        security.requireOpportunityDetails(opp,t.actor);
        String note=description(request.note()),key=request.key().toString();
        var code=request.reference()==null?null:request.reference().trim().toUpperCase(Locale.ROOT);
        require(submit ? request.parent()==null && request.project()!=null && code!=null && request.signedOn()!=null
            : request.parent()!=null && request.project()==null && code==null && request.signedOn()==null);
        var prior=mapper.findProof(tenant,user,key);
        if (prior!=null) {
            current(prior.opportunity()==id && prior.kind().equals(request.kind()) && prior.note().equals(note)
                && Objects.equals(prior.parent(),request.parent()) && (!submit || (prior.reference().equals(code)
                && prior.project()==request.project() && prior.signedOn().equals(request.signedOn()))));
            return prior.kind();
        }
        current(opp.getVersion()==request.version());
        var previous=mapper.latestProof(tenant,id);
        if (submit || verify) {
            current(!LOST.contains(opp.getStage()) && mapper.signed(tenant,id)==0);
            if (mapper.pending(tenant,id,opp.getOwnerUserId())!=null)
                throw new BizException("TEAM_REPORT_DUE","请先回报当前进展，再登记签约凭据");
        }
        if (submit) {
            require(!t.self.leader() && opp.getOwnerUserId()==user);
            current(previous==null || !activeProof(previous.kind()));
            if (request.signedOn().isAfter(LocalDate.now()) || request.signedOn().isBefore(opp.getCreatedAt().toLocalDate())
                || !code.matches("[A-Z0-9][A-Z0-9_-]{4,47}") || code.matches(".*[0-9]{11,}.*"))
                throw new BizException("TEAM_RECEIPT","请核对签约日期和凭据索引，勿填写完整合同号、证件或电话");
            var project=mapper.projects(tenant).stream().filter(p -> p.id()==request.project()).findFirst()
                .orElseThrow(()->new BizException("TEAM_PROJECT","请从当前工作区的在售楼盘中选择"));
            if (activeProof(mapper.used(tenant,project.id(),code)))
                throw new BizException("TEAM_DUPLICATE_RECEIPT","该楼盘的凭据索引已登记，请先核对");
            logProof(new Proof(0,tenant,id,user,user,key,"SUBMIT",null,project.id(),project.name(),code,request.signedOn(),note));
        } else {
            current(previous!=null && previous.id()==request.parent() && (revoke?"VERIFIED":"SUBMIT").equals(previous.kind()));
            if (withdraw) require(previous.submitter()==user && opp.getOwnerUserId()==user);
            else require(t.self.leader() && previous.submitter()!=user);
            if (verify) current(previous.submitter()==opp.getOwnerUserId());
            logProof(review(previous,request.kind(),user,key,note));
        }
        return request.kind();
    }

    private static Receipt receipt(Event e) {
        return new Receipt(e.kind(),e.plans(),e.visits(),e.invitations(),e.cards(),e.feedback());
    }

    private void save(Event e) {
        current(mapper.log(e)==1);
        security.recordAudit(e.tenant(),AuthContext.requirePrincipal(),"TEAM_"+e.kind(),"RE_OPPORTUNITY",
            String.valueOf(e.opportunity()),"{\"request\":\""+e.key()+"\",\"from\":"+e.source()+",\"to\":"+e.target()+"}");
    }

    @Transactional(isolation=Isolation.READ_COMMITTED)
    public Receipt submit(Action request) {
        boolean assign="ASSIGN".equals(request.kind());
        boolean direct="DIRECT".equals(request.kind());
        boolean reply="REPLY".equals(request.kind());
        boolean loss="LOSS".equals(request.kind());
        require(assign || direct || reply || loss);
        var t=team(AuthContext.requirePrincipal(),true,assign || direct);
        long tenant=t.tenant(),user=t.self.id(),id=request.opportunity();
        var note=description(request.note());
        String key=request.key().toString();
        LocalDateTime deadline=request.deadline()==null?null:request.deadline().withNano(0);
        require((direct==(deadline!=null)) && (reply==(request.parent()!=null)));
        var previous=mapper.prior(tenant,user,key);
        if (previous!=null) {
            current(previous.opportunity()==id && previous.kind().equals(request.kind())
                && previous.note().equals(note) && previous.target()==request.target()
                && Objects.equals(previous.deadline(),deadline) && previous.version()==request.version()
                && Objects.equals(previous.parent(),request.parent()));
            return receipt(previous);
        }
        var opp=opportunities.lockForNeeds(tenant,id);
        require(readable(opp) && Integer.valueOf(0).equals(opp.getInPool()) && Objects.equals(opp.getDeptId(),t.self.dept()));
        security.requireOpportunityDetails(opp,t.actor);
        current(opp.getVersion()==request.version() && (reply || mapper.signed(tenant,id)==0));
        long owner=opp.getOwnerUserId();
        var proof=mapper.latestProof(tenant,id);
        current(reply || proof==null || !activeProof(proof.kind()));
        if (loss) current(LOST.contains(opp.getStage()) && mapper.lossRecorded(tenant,id,request.version())==0);
        else current(reply || !terminal(opp.getStage()));
        var target=t.recipient(request.target());
        if (assign) return receipt(move(t,opp,target,"ASSIGN",note,key));
        current(target.id()==owner);
        Long pending=mapper.pending(tenant,id,owner),plan=null;
        if (direct) {
            require(owner!=user);
            current(pending==null);
            var now=LocalDateTime.now();
            if (!deadline.isAfter(now) || deadline.isAfter(now.plusDays(90)))
                throw new BizException("TEAM_DEADLINE","请填写未来 90 天内的回报时间，按工作区业务时间填写");
            var task=new ReWorkPlanEntity();
            task.setTenantId(tenant);
            task.setOpportunityId(id);
            task.setOwnerUserId(owner);
            task.setTaskType("TEAM_REPORT");
            task.setTitle("团队跟进回报 · "+opp.getOpportunityCode());
            task.setPlanDate(deadline.toLocalDate());
            task.setScheduledStartAt(deadline);
            task.setScheduledEndAt(deadline.plusMinutes(10));
            task.setPriority("HIGH");
            task.setReminderActive(1);
            task.setRemindAt(deadline);
            task.setAllDay(0);
            task.setStatus("TODO");
            task.setCreatedBy(user);
            task.setUpdatedBy(user);
            task.setCreatedAt(now);
            task.setUpdatedAt(now);
            task.setDeleted(0);
            task.setVersion(1);
            current(plans.insert(task)==1);
            plan=task.getId();
        } else {
            require(owner==user);
            if (reply) current(Objects.equals(pending,request.parent()));
            if (pending!=null) {
                plan=mapper.plan(tenant,id,pending);
                if (plan!=null) current(mapper.finishPlan(tenant,id,owner,plan,note)==1);
            }
        }
        var e=new Event(tenant,id,user,owner,owner,request.kind(),key,note,deadline,plan,request.parent(),
            request.version(),0,0,0,0,0);
        save(e);
        return receipt(e);
    }

    private static Change change(Team t,ReOpportunityEntity opp,long from,Member to) {
        return new Change(t.tenant(),t.self.id(),opp.getId(),from,to.id(),to.name(),to.dept(),opp.getVersion());
    }

    private Event move(Team t,ReOpportunityEntity opp,Member target,String kind,String note,String key) {
        require(readable(opp) && Objects.equals(opp.getDeptId(),t.self.dept()) && Integer.valueOf(0).equals(opp.getInPool()));
        var proof=mapper.latestProof(t.tenant(),opp.getId());
        if ("HANDOVER".equals(kind)) {
            if (proof!=null && "SUBMIT".equals(proof.kind()))
                logProof(review(proof,"RETURN",t.self.id(),UUID.randomUUID().toString(),"成员移出，待核凭据退回并保留记录"));
        } else current(proof==null || !activeProof(proof.kind()));
        var c=change(t,opp,opp.getOwnerUserId(),target);
        current(c.from()!=c.to() && mapper.changeOwner(c)==1);
        current(opportunities.syncBusinessOwner(c.tenant(),c.id())==1);
        var row=new ReOpportunityAssignmentEntity();
        row.setTenantId(c.tenant());
        row.setOpportunityId(c.id());
        row.setActionType("ASSIGN");
        row.setFromUserId(c.from());
        row.setToUserId(c.to());
        row.setStatus("ACCEPTED");
        row.setReason(note);
        row.setExcludePrevOwner(0);
        row.setCreatedBy(c.actor());
        row.setUpdatedBy(c.actor());
        var now=LocalDateTime.now();
        row.setRespondedAt(now);
        row.setCreatedAt(now);
        row.setUpdatedAt(now);
        current(assignments.insert(row)==1);
        return obligations(c,kind,note,key);
    }

    private boolean visibleFeedback(Feedback entry) {
        if (entry.approvedChannel()) return true;
        var card=new ReShareGrantEntity();
        card.setMemberFeedbackJson(entry.entries());
        card.setFeedbackScope(entry.scope());
        // Reuse guest visibility rules for both legacy notes and mixed-scope family responses.
        return !RealEstateShareFeedback.visible(json,card,true,null).isEmpty();
    }

    private Event obligations(Change c,String kind,String note,String key) {
        mapper.changeCustomer(c);
        int visits=mapper.changeVisits(c);
        int invitations=mapper.changeInvitations(c);
        int plansMoved=mapper.changePlans(c);
        int feedback=(int)mapper.feedback(c.tenant(),c.id()).stream().filter(this::visibleFeedback).count();
        int closedCards=mapper.closeCards(c.tenant(),c.id());
        mapper.cancelOffers(c.tenant(),c.id());
        Long pending=mapper.pending(c.tenant(),c.id(),c.from());
        Long plan=pending==null?null:mapper.plan(c.tenant(),c.id(),pending);
        var e=new Event(c.tenant(),c.id(),c.actor(),c.from(),c.to(),kind,key,note,null,plan,null,c.version(),
            plansMoved,visits,invitations,closedCards,feedback);
        save(e);
        return e;
    }

    // Existing assignment/claim actions must serialize with member removal as well.
    boolean checkTeamAction(AuthPrincipal actor,Long recipient,boolean manager) {
        if (mapper.team(actor.tenantId())==0) return false;
        var t=team(actor,true,manager);
        if (recipient!=null) t.recipient(recipient);
        return true;
    }

    void checkTransfer(AuthPrincipal actor, ReOpportunityEntity opp, long recipient) {
        require(readable(opp) && !terminal(opp.getStage()) && mapper.signed(actor.tenantId(),opp.getId())==0);
        current(!Objects.equals(opp.getOwnerUserId(),recipient));
        var proof=mapper.latestProof(actor.tenantId(),opp.getId());
        current(proof==null || !activeProof(proof.kind()));
    }

    void checkPool(AuthPrincipal actor,ReOpportunityEntity o,boolean dropping) {
        if (mapper.team(actor.tenantId())==0) return;
        require(readable(o) && !terminal(o.getStage()) && !"SUBSCRIBED".equals(o.getStage()) && mapper.signed(actor.tenantId(),o.getId())==0);
        var proof=mapper.latestProof(actor.tenantId(),o.getId());
        current(proof==null || !activeProof(proof.kind()));
        if (dropping) {
            if (mapper.blockingJobs(actor.tenantId(),o.getId())!=0)
                throw new BizException("TEAM_PENDING","客户还有待办或预约，请先履约或从经营复盘交接给其他顾问");
            mapper.closeCards(actor.tenantId(),o.getId());
            mapper.cancelOffers(actor.tenantId(),o.getId());
        }
    }

    void accepted(AuthPrincipal actor,ReOpportunityEntity opp,long source,String action) {
        if (mapper.team(actor.tenantId())==0) return;
        var t=team(actor,true,false);
        require(readable(opp) && Objects.equals(t.self.dept(),opp.getDeptId()));
        obligations(change(t,opp,source,t.self),action,"CLAIM".equals(action)?"公海认领":"签收转交",UUID.randomUUID().toString());
    }

    boolean dispatch(AuthPrincipal actor,List<Long> items,long target,String note) {
        if (mapper.team(actor.tenantId())==0) return false;
        var t=team(actor,true,true);
        var recipient=t.recipient(target);
        if (note!=null && !note.isBlank()) description(note);
        require(items!=null && !items.isEmpty() && items.size()<=200 && items.stream().allMatch(Objects::nonNull));
        for (long id:items.stream().distinct().sorted().toList()) {
            var opp=opportunities.lockForNeeds(t.tenant(),id);
            require(readable(opp) && !terminal(opp.getStage()) && mapper.signed(t.tenant(),id)==0);
            security.requireOpportunityDetails(opp,actor);
            if (!Objects.equals(opp.getOwnerUserId(),target))
                move(t,opp,recipient,"ASSIGN",note==null || note.isBlank()?"团队分派":note.trim(),UUID.randomUUID().toString());
        }
        return true;
    }

    void disallowLegacyTeam(AuthPrincipal actor) {
        if (mapper.team(actor.tenantId())!=0)
            throw new BizException("TEAM_WORKSPACE","请从「我的工作区」管理成员，从客户档案投放公海或在经营复盘分派");
    }

    private void holdPrivate(Team team,Exit exit,ProtectedCase item) {
        long tenant=team.tenant(),leader=team.self.id();
        mapper.cancelOffers(tenant,item.id());
        int closed=mapper.closeCards(tenant,item.id());
        mapper.protectPrivateTasks(tenant,item.id());
        mapper.protectPrivateVisits(tenant,item.id());
        if (item.due()==null) return;
        // This plan never grants customer access. Completing the review does not fulfil any customer promise.
        var now=LocalDateTime.now();
        var task=new ReWorkPlanEntity();
        task.setTenantId(tenant);
        task.setOwnerUserId(leader);
        task.setTaskType("PRIVATE_REVIEW");
        task.setTitle("受限交接 · 核实授权与履约安排（仅监管，不代表履约）");
        task.setPlanDate(item.due().toLocalDate());
        task.setScheduledStartAt(item.due());
        task.setScheduledEndAt(item.due().plusMinutes(10));
        task.setPriority("HIGH");
        task.setReminderActive(1);
        task.setRemindAt(item.due().isBefore(now)?now:item.due());
        task.setAllDay(0);
        task.setStatus("TODO");
        task.setCreatedBy(leader);
        task.setUpdatedBy(leader);
        task.setCreatedAt(now);
        task.setUpdatedAt(now);
        task.setDeleted(0);
        task.setVersion(1);
        current(plans.insert(task)==1);
        current(mapper.log(new Event(tenant,item.id(),leader,exit.from(),leader,"PRIVATE_REVIEW",UUID.randomUUID().toString(),
            "仅监管，待核实新的客户授权",item.due(),task.getId(),null,item.version(),item.tasks(),item.visits(),item.invitations(),closed,0))==1);
        security.recordAudit(tenant,team.actor,"TEAM_PRIVATE_REVIEW","WORK_PLAN",String.valueOf(task.getId()),"{}");
    }

    @Override
    @Transactional(propagation=Propagation.MANDATORY)
    public void handOver(long tenant,long departingUser,long leaderUser) {
        var t=team(AuthContext.requirePrincipal(),true,true);
        require(t.tenant()==tenant && t.self.id()==leaderUser && departingUser!=leaderUser);
        var exit=new Exit(tenant,departingUser,leaderUser);
        for (long id:mapper.remaining(exit)) {
            var opp=opportunities.lockForNeeds(tenant,id);
            current(opp!=null && Objects.equals(opp.getOwnerUserId(),departingUser));
            var proof=mapper.latestProof(tenant,id);
            // No live task to hand over on an archived case. Keep the original ownership for historical reports.
            if ((terminal(opp.getStage()) || mapper.signed(tenant,id)>0 || (proof!=null && "VERIFIED".equals(proof.kind())))
                    && (proof==null || !"SUBMIT".equals(proof.kind())) && mapper.blockingJobs(tenant,id)==0) {
                mapper.cancelOffers(tenant,id);
                continue;
            }
            move(t,opp,t.self,"HANDOVER","成员移出，负责人接手未办事项",UUID.randomUUID().toString());
        }
        for (var item:mapper.protectedCases(exit)) holdPrivate(t,exit,item);
        mapper.closeDepartedCards(exit);
        mapper.releaseInvitations(exit);
        mapper.cancelIncoming(exit);
        mapper.releaseVisitRoles(exit);
        int returned=mapper.returnTasks(exit,t.roster.stream().map(Member::id).filter(id->id!=departingUser).toList());
        if (returned>0) security.recordAudit(tenant,t.actor,"TEAM_RETURN_TASKS","WORKSPACE_MEMBER",
            String.valueOf(departingUser),"{\"returned\":"+returned+"}");
        mapper.releaseDelegation(exit);
    }
}
