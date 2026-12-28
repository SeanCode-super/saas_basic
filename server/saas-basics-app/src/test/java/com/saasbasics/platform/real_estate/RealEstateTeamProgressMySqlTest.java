package com.saasbasics.platform.real_estate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.SaasBasicsApplication;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import java.util.List;
import java.util.UUID;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.LocalDate;
import com.saasbasics.platform.modules.real_estate.service.RealEstateTeamProgress.Evidence;
import com.saasbasics.platform.modules.real_estate.dto.ReOpportunityCreateRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReOpportunityUpdateRequest;
import com.saasbasics.platform.modules.real_estate.service.RealEstateFollowUpAndVisitService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateLeadDispatchService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateEnterpriseService;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateTeamProgress;
import com.saasbasics.platform.modules.real_estate.service.RealEstateTeamProgress.Action;
import com.saasbasics.platform.modules.real_estate.service.RealEstateOpportunityService;
import com.saasbasics.platform.modules.real_estate.service.RealEstatePoolAndTransferService;
import com.saasbasics.platform.modules.real_estate.service.RealEstatePractice;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import com.saasbasics.platform.modules.iam.dto.*;
import com.saasbasics.platform.modules.iam.dto.WorkspaceDtos.*;
import com.saasbasics.platform.modules.iam.service.*;
import java.util.concurrent.*;
import java.util.function.Supplier;

@SpringBootTest(classes = SaasBasicsApplication.class)
@Testcontainers(disabledWithoutDocker = true)
class RealEstateTeamProgressMySqlTest {
    @Container
    static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.3.0")
            .withDatabaseName("saas_basics")
            .withUsername("root")
            .withPassword("root");

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
        registry.add("spring.datasource.username", MYSQL::getUsername);
        registry.add("spring.datasource.password", MYSQL::getPassword);
    }

    @Autowired WorkspaceService service;
    @Autowired AuthService auth;
    @Autowired JdbcTemplate db;

    private String key() { return UUID.randomUUID().toString(); }
    private AuthLoginResponse platform() {
        return auth.issueSessionForVerifiedUser(1L,1L,"PASSKEY","127.0.0.1","workspace-integration");
    }
    private <T> T as(AuthLoginResponse session,Supplier<T> action) {
        var p=auth.resolvePrincipal(session.accessToken());
        assertThat(p).isNotNull();
        try (var scope=TenantAccessContextHolder.openAuthenticated(p)) {
            AuthContext.set(p);
            return action.get();
        } finally { AuthContext.clear(); }
    }
    private AuthLoginResponse activate(String kind) {
        var issuer=platform();
        String code=as(issuer,()->service.issue(new Issue(kind,key())).code());
        String suffix=key().substring(0,8);
        var req=new Activate(code,kind,"顾问工作室"+suffix,"adviser"+suffix,"Tf!8"+suffix+"aX",key());
        var hint=service.activate(req);
        assertThat(service.activate(req)).isEqualTo(hint);
        assertThatThrownBy(()->service.activate(new Activate(code,kind,req.name(),req.username(),req.password(),key())))
                .isInstanceOf(BizException.class);
        return auth.login(new AuthLoginRequest(hint.tenantCode(),null,null,null,null,null,hint.username(),req.password()),
                "127.0.0.1","workspace-integration");
    }
    private AuthLoginResponse change(AuthLoginResponse s,Space w) {
        return as(s,()->service.switchTo(new Switch(w.workspacePublicId(),w.version(),null),"127.0.0.1","workspace-tests"));
    }
    private int count(String query,Object... params) { return db.queryForObject(query,Integer.class,params); }

    private Invitation invite(AuthLoginResponse leader,AuthLoginResponse invitee) {
        String account=as(invitee,service::home).accountCode();
        var request=new SendInvite(account,key());
        var invitation=as(leader,()->service.send(request));
        assertThat(as(leader,()->service.send(request))).isEqualTo(invitation);
        assertThat(as(invitee,service::home).invitations()).contains(invitation);
        return invitation;
    }

    @Autowired RealEstateTeamProgress progress;
    @Autowired RealEstateOpportunityService crm;
    @Autowired RealEstatePoolAndTransferService pools;
    @Autowired RealEstatePractice practice;
    @Autowired RealEstateLeadDispatchService leads;
    @Autowired RealEstateEnterpriseService shares;
    @Autowired RealEstateFollowUpAndVisitService work;
    private long id(AuthLoginResponse s){return s.currentUser().userId();}
    private long tenant(AuthLoginResponse s){return s.currentUser().tenantId();}
    private AuthLoginResponse join(AuthLoginResponse leader) {
        var primary=activate("PERSONAL");
        var invitation=invite(leader,primary);
        var space=as(primary,()->service.accept(invitation.inviteId(),new Accept(key())));
        return change(primary,space);
    }
    private long prospect(AuthLoginResponse member,String phone) {
        var req=new ReOpportunityCreateRequest(null,null,"顾客",null,phone,"PHONE","下午",
                "选盘客户","SELF_DEVELOPED","本人接待",key(),"PUBLIC",null,null,"CNY",null,
                new BigDecimal("1600000"),null,null,null,null,null,null,null,null,null,
                null,"跟进",LocalDateTime.now().plusDays(1),null,"contact-v1","ELECTRONIC",null,null,null);
        return as(member,()->crm.createOpportunity(req,key()).id());
    }
    private RealEstateTeamProgress.Board board(AuthLoginResponse s,String filter) {
        return as(s,()->progress.board(filter,1));
    }
    private int version(long id){return count("SELECT version FROM biz_re_opportunity WHERE id=?",id);}
    private void tasks(long t,long u,long o){
        db.update("""
            INSERT INTO biz_re_visit_appointment(tenant_id,chain_id,opportunity_id,owner_user_id,host_user_id,status,scheduled_start_at,scheduled_end_at)
            VALUES(?,1,?,?,?,'SCHEDULED',NOW()+INTERVAL 1 DAY,NOW()+INTERVAL 25 HOUR)
            """,t,o,u,u);
        db.update("""
            INSERT INTO biz_re_invitation(tenant_id,opportunity_id,visit_kind,channel,candidate_time,host_user_id,next_owner_user_id,status)
            VALUES(?,?,'ONSITE','PHONE',NOW()+INTERVAL 1 DAY,?,?,'PENDING')
            """,t,o,u,u);
        db.update("""
            INSERT INTO biz_re_work_plan(tenant_id,opportunity_id,owner_user_id,task_type,title,plan_date,status) VALUES
            (?,?,?,'PROMISE_ANSWER','回复学区问题',CURRENT_DATE-INTERVAL 1 DAY,'TODO'),(?,?,?,'PERSONAL','历史已完成',CURRENT_DATE,'DONE')
            """,t,o,u,t,o,u);
        db.update("""
            INSERT INTO biz_re_share_grant(tenant_id,opportunity_id,creator_user_id,share_token,unit_ids_json,member_feedback_json,expires_at)
            VALUES(?,?,?,?,'[]','[{}]',NOW()+INTERVAL 2 DAY)
            """,t,o,u,key());
    }
    private void assertTransferred(long o,long from,long to) {
        assertThat(count("SELECT COUNT(*) FROM biz_re_opportunity o JOIN crm_business b ON o.crm_business_id=b.id AND o.tenant_id=b.tenant_id JOIN crm_customer c ON o.primary_customer_id=c.id AND c.tenant_id=o.tenant_id WHERE o.id=? AND o.owner_user_id=? AND b.owner_user_id=? AND c.owner_user_id=?",o,to,to,to)).isOne();
        assertThat(count("SELECT COUNT(*) FROM biz_re_work_plan WHERE opportunity_id=? AND owner_user_id=? AND task_type LIKE 'PROMISE%' AND status='TODO'",o,to)).isOne();
        assertThat(count("SELECT COUNT(*) FROM biz_re_work_plan WHERE opportunity_id=? AND owner_user_id=? AND status='DONE'",o,from)).isOne();
        assertThat(count("SELECT COUNT(*) FROM biz_re_visit_appointment WHERE opportunity_id=? AND owner_user_id=? AND host_user_id=?",o,to,to)).isOne();
        assertThat(count("SELECT COUNT(*) FROM biz_re_invitation WHERE opportunity_id=? AND next_owner_user_id=? AND host_user_id=?",o,to,to)).isOne();
        assertThat(count("SELECT COUNT(*) FROM biz_re_share_grant WHERE opportunity_id=? AND revoked=1",o)).isOne();
    }
    @Test void managerMovesRealTasksAndAdvisorReportsWithoutInventingAnEffectiveContact() {
        var lead=activate("TEAM");
        var member=join(lead);
        long o=prospect(lead,"13900008701");
        tasks(tenant(lead),id(lead),o);
        assertThat(as(lead,practice::review).teamProgress()).isTrue();
        assertThat(board(lead,"OVERDUE").rows()).singleElement().satisfies(r->assertThat(r.promises()).isOne());
        assertThat(board(member,"OPEN").rows()).isEmpty();
        var dispatch=new Action(UUID.randomUUID(),"ASSIGN",o,version(o),id(member),"周末带看，先核对家庭成员",null,null);
        assertThatThrownBy(()->as(member,()->progress.submit(dispatch))).isInstanceOf(BizException.class);
        var receipt=as(lead,()->progress.submit(dispatch));
        assertThat(receipt).isEqualTo(new RealEstateTeamProgress.Receipt("ASSIGN",1,1,1,1,1));
        assertThat(as(lead,()->progress.submit(dispatch))).isEqualTo(receipt);
        assertTransferred(o,id(lead),id(member));
        var received=board(member,"AWAITING").rows().getFirst();
        assertThat(received.id()).isEqualTo(o);
        assertThat(received.transferredVisits()).isOne();
        var report=new Action(UUID.randomUUID(),"REPLY",o,version(o),id(member),"已接手，等待周末确认",null,received.eventId());
        as(member,()->progress.submit(report));
        as(member,()->progress.submit(report));
        var reviewed=board(lead,"OPEN").rows().getFirst();
        assertThat(reviewed.detail()).isEqualTo(report.note());
        assertThat(reviewed.lastContact()).isNull();
        assertThat(reviewed.waiting()).isZero();
        var nudge=new Action(UUID.randomUUID(),"DIRECT",o,version(o),id(member),"下午前答复",LocalDateTime.now().plusHours(1),null);
        as(lead,()->progress.submit(nudge));
        assertThatThrownBy(()->as(lead,()->progress.submit(new Action(UUID.randomUUID(),"DIRECT",o,version(o),id(member),"重复催办",nudge.deadline(),null)))).isInstanceOf(BizException.class);
        Long event=board(member,"AWAITING").rows().getFirst().eventId();
        assertThat(as(member,()->progress.board("AWAITING",1,o)).rows()).hasSize(1);
        assertThat(as(lead,()->progress.board("AWAITING",1,o)).rows()).isEmpty();
        long plan=db.queryForObject("SELECT task_id FROM biz_re_team_progress WHERE id=?",Long.class,event);
        assertThatThrownBy(()->as(member,()->work.createWorkPlan(new WorkPlanCreateRequest(o," team_report ","手工回报",LocalDate.now(),null,null,true,null,null))))
            .isInstanceOf(BizException.class);
        assertThatThrownBy(()->as(member,()->work.carryOverWorkPlan(plan,new WorkPlanCarryOverRequest(LocalDate.now().plusDays(1),"跳过回报"))))
            .isInstanceOf(BizException.class);
        assertThatThrownBy(()->as(member,()->work.completeWorkPlan(plan,null))).isInstanceOf(BizException.class);
        db.update("UPDATE biz_re_work_plan SET status='DEFERRED_NEXT_DAY' WHERE id=?",plan);
        assertThatThrownBy(()->as(member,()->progress.submit(new Action(UUID.randomUUID(),"REPLY",o,version(o),id(member),"不应成功",null,event))))
            .isInstanceOf(BizException.class);
        assertThat(board(member,"AWAITING").rows()).hasSize(1);
        db.update("UPDATE biz_re_work_plan SET status='TODO' WHERE id=?",plan);
        as(member,()->progress.submit(new Action(UUID.randomUUID(),"REPLY",o,version(o),id(member),"已核对资料",null,event)));
        assertThat(count("SELECT COUNT(*) FROM biz_re_work_plan WHERE opportunity_id=? AND owner_user_id=? AND task_type='TEAM_REPORT' AND status='DONE'",o,id(member))).isOne();
        assertThatThrownBy(()->as(member,()->work.reopenWorkPlan(plan))).isInstanceOf(BizException.class);
        assertThat(count("SELECT COUNT(*) FROM biz_re_team_progress WHERE opportunity_id=?",o)).isEqualTo(4);
    }

    @Test void simultaneousClaimsCommitOneOwnerAndOneReceipt() throws Exception {
        var lead=activate("TEAM");
        var a=join(lead);
        var b=join(lead);
        long o=prospect(lead,"13900008702");
        assertThat(as(lead,pools::poolChoices)).isNotEmpty();
        db.update("UPDATE biz_re_opportunity SET title='私人电话13900008702',next_action='微信秘密' WHERE id=?",o);
        as(lead,()->pools.dropToPool(o,new DropToPoolRequest(null,"另选负责顾问",true,List.of(),null)));
        var cards=as(a,()->pools.listPoolOpportunities(null,1,20));
        assertThat(cards).hasSize(1);
        assertThat(cards.toString()).doesNotContain("13900008702","微信秘密","另选负责顾问");
        var ready=new CyclicBarrier(2);
        try (var pool=Executors.newFixedThreadPool(2)) {
            var calls=List.of(a,b).stream().map(s->pool.submit(()->{
                ready.await(10,TimeUnit.SECONDS);
                try {as(s,()->pools.claimFromPool(o));return id(s);}
                catch(BizException e){assertThat(e.getCode()).isEqualTo("POOL_CLAIM_CONFLICT");return 0L;}
            })).toList();
            long x=calls.getFirst().get(40,TimeUnit.SECONDS);
            long y=calls.getLast().get(40,TimeUnit.SECONDS);
            assertThat((x==0)^(y==0)).isTrue();
            long winner=Math.max(x,y);
            assertThat(count("SELECT COUNT(*) FROM biz_re_opportunity WHERE id=? AND in_pool=0 AND owner_user_id=?",o,winner)).isOne();
            assertThat(count("SELECT COUNT(*) FROM biz_re_opportunity_assignment WHERE opportunity_id=? AND action_type='CLAIM'",o)).isOne();
            assertThat(count("SELECT COUNT(*) FROM biz_re_team_progress WHERE opportunity_id=? AND action_kind='CLAIM' AND to_advisor=?",o,winner)).isOne();
        }
    }

    @Test void removalRollsBackOnDamagedCrmAndRetriesWithAllObligations() {
        var lead=activate("TEAM");
        var member=join(lead);
        String person=as(lead,service::team).members().stream().filter(m->!m.owner()).findFirst().orElseThrow().memberId();
        long o=prospect(member,"13900008703");
        tasks(tenant(lead),id(member),o);
        db.update("UPDATE crm_business b JOIN biz_re_opportunity o ON o.crm_business_id=b.id SET b.deleted=1 WHERE o.id=?",o);
        assertThatThrownBy(()->as(lead,()->service.revoke(person))).isInstanceOf(BizException.class);
        assertThat(auth.resolvePrincipal(member.accessToken())).isNotNull();
        assertThat(count("SELECT COUNT(*) FROM biz_re_opportunity WHERE id=? AND owner_user_id=?",o,id(member))).isOne();
        db.update("UPDATE crm_business b JOIN biz_re_opportunity o ON o.crm_business_id=b.id SET b.deleted=0 WHERE o.id=?",o);
        assertThat(as(lead,()->service.revoke(person))).isTrue();
        assertThat(auth.resolvePrincipal(member.accessToken())).isNull();
        assertTransferred(o,id(member),id(lead));
        assertThat(board(lead,"AWAITING").rows().getFirst().action()).isEqualTo("HANDOVER");
    }

    @Test void samePhoneElsewhereAndSummaryOnlyStayOutOfViewEvenOnRemoval() {
        var lead=activate("TEAM");
        var member=join(lead);
        var personal=activate("PERSONAL");
        var other=activate("TEAM");
        assertThatThrownBy(()->board(personal,"OPEN")).isInstanceOf(BizException.class);
        long o=prospect(member,"13900008704");
        long foreign=prospect(other,"13900008704");
        assertThatThrownBy(()->as(lead,()->progress.submit(new Action(UUID.randomUUID(),"ASSIGN",foreign,version(foreign),id(member),"跨区",null,null)))).isInstanceOf(BizException.class);
        assertThatThrownBy(()->as(lead,()->progress.submit(new Action(UUID.randomUUID(),"ASSIGN",o,version(o),id(other),"跨区",null,null)))).isInstanceOf(BizException.class);
        db.update("UPDATE biz_re_opportunity SET visibility_scope='SUMMARY_ONLY' WHERE id=?",o);
        tasks(tenant(lead),id(member),o);
        assertThat(board(lead,"OPEN").rows()).isEmpty();
        assertThatThrownBy(()->as(lead,()->progress.submit(new Action(UUID.randomUUID(),"ASSIGN",o,version(o),id(lead),"未授权接手",null,null)))).isInstanceOf(BizException.class);
        String person=as(lead,service::team).members().stream().filter(m->!m.owner()).findFirst().orElseThrow().memberId();
        as(lead,()->service.revoke(person));
        assertThat(count("SELECT COUNT(*) FROM biz_re_opportunity WHERE id=? AND owner_user_id=?",o,id(member))).isOne();
        assertThat(board(lead,"OPEN").rows()).isEmpty();
        var schedule=as(lead,()->work.listWorkPlans(LocalDate.now().minusDays(2),LocalDate.now().plusDays(2)));
        assertThat(schedule).hasSize(1);
        var task=schedule.getFirst();
        assertThat(task.taskType()).isEqualTo("PRIVATE_REVIEW");
        assertThat(task.opportunityId()).isNull();
        assertThat(task.relatedAppointmentId()).isNull();
        assertThat(task.planDate()).isEqualTo(LocalDate.now().minusDays(1));
        assertThat(task.toString()).doesNotContain("13900008704","选盘客户","回复学区问题");
        assertThat(as(lead,()->crm.getOpportunityDetail(o)).summaryRestricted()).isTrue();
        var change=new ReOpportunityUpdateRequest("不可改",null,null,null,null,null,null,null,null,null,version(o));
        assertThatThrownBy(()->as(lead,()->crm.updateOpportunity(o,change))).isInstanceOf(BizException.class);
        assertThatThrownBy(()->as(lead,()->leads.getOpportunityTimeline(o))).isInstanceOf(BizException.class);
        assertThat(as(lead,()->work.completeWorkPlan(task.id(),null)).status()).isEqualTo("DONE");
        assertThat(count("SELECT COUNT(*) FROM biz_re_work_plan WHERE opportunity_id=? AND task_type LIKE 'PROMISE%' AND status='TODO' AND reminder_active=0",o)).isOne();
        assertThat(count("SELECT COUNT(*) FROM biz_re_share_grant WHERE opportunity_id=? AND revoked=1",o)).isOne();
    }

    @Test void unsignedIntentAndUnverifiedLossAreNeverClosedSales() {
        var lead=activate("TEAM");
        long o=prospect(lead,"13900008705");
        db.update("UPDATE biz_re_opportunity SET stage='SIGNED' WHERE id=?",o);
        assertThat(board(lead,"SIGNED").totals().signedCount()).isZero();
        assertThat(board(lead,"UNVERIFIED").rows()).hasSize(1);
        db.update("UPDATE biz_re_opportunity SET stage='LOST' WHERE id=?",o);
        assertThat(board(lead,"LOST").rows()).isEmpty();
        assertThat(as(lead,practice::review).losses()).isEmpty();
        as(lead,()->progress.submit(new Action(UUID.randomUUID(),"LOSS",o,version(o),id(lead),"对方已在另一项目网签",null,null)));
        assertThat(board(lead,"LOST").rows()).hasSize(1);
        assertThat(as(lead,practice::review).losses()).hasSize(1);
        assertThatThrownBy(()->as(lead,()->progress.submit(new Action(UUID.randomUUID(),"LOSS",o,version(o),id(lead),"重复填写",null,null)))).isInstanceOf(BizException.class);
        db.update("""
            INSERT INTO biz_re_order(tenant_id,order_no,opportunity_id,project_id,unit_id,quote_id,owner_user_id,sale_mode,buyer_info_json,payment_method,agreed_total_price,order_status,signed_at)
            VALUES(?,?,?,1,1,1,?,'DIRECT','{}','SELF',1280000,'SIGNED',NOW())
            """,tenant(lead),key(),o,id(lead));
        assertThat(board(lead,"SIGNED").rows()).hasSize(1);
        assertThat(board(lead,"LOST").rows()).isEmpty();
        db.update("UPDATE biz_re_order SET order_status='CANCELLED' WHERE opportunity_id=?",o);
        assertThat(board(lead,"SIGNED").rows()).isEmpty();
    }

    @Test void channelEvidenceNeedsDistinctReviewAndReversalNeverChangesOrders() {
        var lead=activate("TEAM");
        var member=join(lead);
        long t=tenant(lead);
        db.update("INSERT INTO biz_re_project(tenant_id,project_code,project_name,city) VALUES(?,'BJQA','试验楼盘','北京')",t);
        long project=board(member,"OPEN").projects().stream().filter(p->p.name().equals("试验楼盘")).findFirst().orElseThrow().id();
        long o=prospect(member,"13900008706");
        long another=prospect(member,"13900008707");
        var req=new Evidence(UUID.randomUUID(),"SUBMIT",o,version(o),null,project,"QZ-23181",LocalDate.now(),"开发商签约回执摘要已存门店");
        assertThatThrownBy(()->as(lead,()->progress.evidence(req))).isInstanceOf(BizException.class);
        assertThat(as(member,()->progress.evidence(req))).isEqualTo("SUBMIT");
        assertThat(as(member,()->progress.evidence(req))).isEqualTo("SUBMIT");
        assertThatThrownBy(()->as(member,()->progress.evidence(new Evidence(UUID.randomUUID(),"SUBMIT",another,version(another),null,
            project,"qz-23181",LocalDate.now(),"复用了原来的凭据")))).isInstanceOf(BizException.class);
        var pending=board(lead,"UNVERIFIED").rows().getFirst();
        assertThat(pending.project()).isEqualTo("试验楼盘");
        assertThat(pending.reference()).isEqualTo("QZ-23181");
        assertThat(board(lead,"SIGNED").rows()).isEmpty();
        var review=new Evidence(UUID.randomUUID(),"VERIFIED",o,version(o),pending.evidenceId(),null,null,null,"已按索引核对签约日期和项目");
        assertThatThrownBy(()->as(member,()->progress.evidence(review))).isInstanceOf(BizException.class);
        assertThat(as(lead,()->progress.evidence(review))).isEqualTo("VERIFIED");
        assertThat(as(lead,()->progress.evidence(review))).isEqualTo("VERIFIED");
        var external=board(member,"EXTERNAL").rows().getFirst();
        assertThat(external.submissionNote()).isEqualTo(req.note());
        assertThat(board(lead,"SIGNED").rows()).isEmpty();
        assertThat(board(lead,"OPEN").rows()).hasSize(1);
        assertThatThrownBy(()->as(lead,()->pools.dropToPool(o,new DropToPoolRequest(null,"已成交不能投入",true,List.of(),null)))).isInstanceOf(BizException.class);
        var cancel=new Evidence(UUID.randomUUID(),"VOID",o,version(o),external.evidenceId(),null,null,null,"渠道反馈撤销");
        assertThatThrownBy(()->as(member,()->progress.evidence(cancel))).isInstanceOf(BizException.class);
        as(lead,()->progress.evidence(cancel));
        assertThat(board(lead,"EXTERNAL").rows()).isEmpty();
        assertThat(board(lead,"OPEN").rows()).hasSize(2);
        assertThat(count("SELECT COUNT(*) FROM biz_re_team_evidence WHERE opportunity_id=?",o)).isEqualTo(3);
        assertThat(count("SELECT COUNT(*) FROM biz_re_order WHERE opportunity_id=?",o)).isZero();
    }

    @Test void pendingTransferRechecksEmploymentAndReceiptTransfersTheRealQueue() {
        var lead=activate("TEAM");
        var member=join(lead);
        long o=prospect(lead,"13900008708");
        tasks(tenant(lead),id(lead),o);
        var assignment=as(lead,()->pools.assignOrTransfer(o,new AssignOpportunityRequest(id(member),1,"先阅读客户需求",null,null)));
        assertThat(board(member,"OPEN").rows()).isEmpty();
        assertThatThrownBy(()->as(lead,()->pools.dropToPool(o,new DropToPoolRequest(null,"仍有预约",true,List.of(),id(member)))))
            .isInstanceOf(BizException.class);
        assertThat(as(member,()->pools.respondAssignment(assignment.id(),true,null,"伪造姓名")).status()).isEqualTo("ACCEPTED");
        assertTransferred(o,id(lead),id(member));
        var received=board(member,"AWAITING").rows().getFirst();
        assertThat(received.action()).isEqualTo("ACCEPT");
        assertThat(received.advisor()).isNotEqualTo("伪造姓名");
        var oldPrincipal=auth.resolvePrincipal(member.accessToken());
        String person=as(lead,service::team).members().stream().filter(m->!m.owner()).findFirst().orElseThrow().memberId();
        as(lead,()->service.revoke(person));
        try (var scope=TenantAccessContextHolder.openAuthenticated(oldPrincipal)) {
            AuthContext.set(oldPrincipal);
            assertThatThrownBy(()->progress.board("OPEN",1)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->crm.createOpportunity(null,key())).isInstanceOf(BizException.class);
        } finally { AuthContext.clear(); }
        assertThatThrownBy(()->as(lead,()->progress.submit(new Action(UUID.randomUUID(),"ASSIGN",o,version(o),id(member),"离职人员不可再接手",null,null)))).isInstanceOf(BizException.class);
    }

    @Test void keepingQueryAndPoolDoesNotDowngradeRedactionOnLossOfFollowup() {
        var lead=activate("TEAM");
        var member=join(lead);
        long o=prospect(lead,"13900008709");
        db.update("UPDATE biz_re_opportunity SET title='隐藏的实名13900008709',next_action='不可泄漏' WHERE id=?",o);
        as(lead,()->pools.dropToPool(o,new DropToPoolRequest(null,"主动释放公海",true,List.of(),null)));
        var active=auth.resolvePrincipal(member.accessToken());
        var reduced=new AuthPrincipal(active.sessionId(),active.tenantId(),active.tenantCode(),active.userId(),active.username(),
            active.nickname(),active.userType(),active.sessionStatus(),active.expireAt(),List.of("biz_real_estate:query","biz_real_estate:pool"),
            active.featureFlags(),active.roleIds(),active.buttonPermissions());
        try (var scope=TenantAccessContextHolder.openAuthenticated(reduced)) {
            AuthContext.set(reduced);
            assertThatThrownBy(()->pools.listPoolOpportunities(null,1,20)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->pools.countPoolOpportunities()).isInstanceOf(BizException.class);
            assertThatThrownBy(()->pools.claimFromPool(o)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->progress.board("OPEN",1)).isInstanceOf(BizException.class);
        } finally { AuthContext.clear(); }
        db.update("""
          UPDATE iam_role_api ra JOIN iam_role r ON r.id=ra.role_id AND r.tenant_id=ra.tenant_id
            JOIN iam_api_resource ar ON ar.id=ra.api_resource_id AND ar.tenant_id=ra.tenant_id
          SET ra.deleted=1 WHERE ra.tenant_id=? AND r.role_code='re_advisor' AND ar.resource_code='biz_real_estate:followup'
        """,tenant(lead));
        try (var scope=TenantAccessContextHolder.openAuthenticated(active)) {
            AuthContext.set(active);
            assertThatThrownBy(()->pools.listPoolOpportunities(null,1,20)).isInstanceOf(BizException.class);
        } finally { AuthContext.clear(); }
        assertThat(count("SELECT COUNT(*) FROM biz_re_opportunity WHERE id=? AND in_pool=1",o)).isOne();
    }

    private FollowUpCreateRequest follow(long o,Long assignee) {
        return new FollowUpCreateRequest(o,null,List.of(),"WECHAT",null,null,true,"已核对通勤路线",
            null,"CONTACTED",null,null,"预约周末实地考察",assignee,LocalDateTime.now().plusDays(1),false,null,false);
    }

    @Test void poolProvenanceNeverGrantsAccessToContactOrNotes() {
        var lead=activate("TEAM");
        var member=join(lead);
        long o=prospect(member,"13900008710");
        var update=new ReOpportunityUpdateRequest(null,null,null,null,null,null,"SIGNED",null,null,null,version(o));
        assertThatThrownBy(()->as(member,()->crm.updateOpportunity(o,update))).isInstanceOf(BizException.class);
        long person=db.queryForObject("SELECT id FROM biz_re_family_member WHERE opportunity_id=? AND deleted=0 LIMIT 1",Long.class,o);
        assertThat(as(member,()->crm.getOpportunityDetail(o)).id()).isEqualTo(o);
        db.update("UPDATE biz_re_opportunity SET source_type='COMPANY_ASSIGNED' WHERE id=?",o);
        assertThat(as(lead,leads::getDispatchLedger).items()).hasSize(1);
        as(lead,()->pools.dropToPool(o,new DropToPoolRequest(null,"主动释放公海",true,List.of(),null)));
        assertThat(as(lead,leads::getDispatchLedger).items()).isEmpty();
        for (var viewer:List.of(lead,member)) {
            assertThatThrownBy(()->as(viewer,()->leads.getOpportunityTimeline(o))).isInstanceOf(BizException.class);
            assertThatThrownBy(()->as(viewer,()->crm.getOpportunityDetail(o))).isInstanceOf(BizException.class);
            assertThatThrownBy(()->as(viewer,()->crm.revealMemberPhone(person))).isInstanceOf(BizException.class)
                .satisfies(e->assertThat(((BizException)e).getCode()).isEqualTo("FORBIDDEN"));
            assertThatThrownBy(()->as(viewer,()->work.addFollowUp(follow(o,id(member))))).isInstanceOf(BizException.class);
        }
        as(lead,()->pools.claimFromPool(o));
        assertThat(as(lead,()->crm.getOpportunityDetail(o)).ownerUserId()).isEqualTo(id(lead));
        assertThatThrownBy(()->as(member,()->leads.getOpportunityTimeline(o))).isInstanceOf(BizException.class);
        assertThatThrownBy(()->as(member,()->crm.getOpportunityDetail(o))).isInstanceOf(BizException.class);
    }

    @Test void departureReturnsCrossOwnerFollowupToTheActiveResponsibleAdvisor() {
        var lead=activate("TEAM");
        var member=join(lead);
        String person=as(lead,service::team).members().stream().filter(m->!m.owner()).findFirst().orElseThrow().memberId();
        var responsible=join(lead);
        long o=prospect(responsible,"13900008711");
        as(lead,()->work.addFollowUp(follow(o,id(member))));
        String open="SELECT COUNT(*) FROM biz_re_work_plan WHERE opportunity_id=? AND owner_user_id=? AND status='TODO'";
        assertThat(count(open,o,id(member))).isOne();
        as(lead,()->service.revoke(person));
        assertThat(count(open,o,id(member))).isZero();
        assertThat(count(open,o,id(responsible))).isOne();
        assertThat(count(open,o,id(lead))).isZero();
        assertThatThrownBy(()->as(lead,()->work.addFollowUp(follow(o,id(member))))).isInstanceOf(BizException.class);
    }

    @Test void unfilteredShareReadCannotRecoverTokensOrGuestFeedbackAfterHandover() {
        var lead=activate("TEAM");
        var a=join(lead);
        var b=join(lead);
        long o=prospect(a,"13900008712");
        for (String prefix:List.of("PUB-","SH-")) {
            db.update("""
                 INSERT INTO biz_re_share_grant(tenant_id,opportunity_id,creator_user_id,share_token,unit_ids_json,member_feedback_json,expires_at)
                 VALUES(?,?,?,?,'[]','[{"note":"仅原顾问可看"}]',NOW()+INTERVAL 1 DAY)
                 """,tenant(lead),o,id(a),prefix+key().replace("-",""));
        }
        var original=as(a,()->shares.listShareGrants(null));
        assertThat(original).hasSize(2);
        assertThat(as(lead,()->shares.listShareGrants(o))).isEmpty();
        var dispatch=new Action(UUID.randomUUID(),"ASSIGN",o,version(o),id(b),"请重新取得授权后再分享",null,null);
        assertThat(as(lead,()->progress.submit(dispatch)).cards()).isEqualTo(2);
        for (var viewer:List.of(lead,a,b)) assertThat(as(viewer,()->shares.listShareGrants(null))).isEmpty();
        assertThatThrownBy(()->as(a,()->shares.listShareGrants(o))).isInstanceOf(BizException.class);
        assertThat(as(b,()->shares.listShareGrants(o))).isEmpty();
        assertThat(board(b,"AWAITING").rows().getFirst().feedbackCards()).isEqualTo(2);
        for (var card:original) {
            assertThat(as(a,()->shares.revokeShareGrant(card.id())).revoked()).isTrue();
            assertThatThrownBy(()->as(b,()->shares.revokeShareGrant(card.id()))).isInstanceOf(BizException.class);
        }
    }

    @Test void aGuestsPrivateNotesDoNotEvenAffectHandoverCounts() {
        var lead=activate("TEAM");
        var member=join(lead);
        long o=prospect(member,"13900008713");
        String privateEntry="{\"one\":{\"scope\":\"SELF_ONLY\",\"payload\":\"个人意见\"}}";
        String mixedEntry="{\"one\":{\"scope\":\"SELF_ONLY\",\"payload\":\"给自己\"},\"two\":{\"scope\":\"GROUP\",\"payload\":\"家庭可见\"}}";
        for (String raw:List.of(privateEntry,mixedEntry,"老版私密意见")) {
            db.update("""
                INSERT INTO biz_re_share_grant(tenant_id,opportunity_id,creator_user_id,share_token,unit_ids_json,member_feedback_json,feedback_scope,expires_at)
                VALUES(?,?,?,?,'[]',?,?,NOW()+INTERVAL 1 DAY)
                """,tenant(lead),o,id(member),key(),raw,raw.equals(privateEntry)?"ADVISOR_ONLY":"SELF_ONLY");
        }
        var dispatch=new Action(UUID.randomUUID(),"ASSIGN",o,version(o),id(lead),"授权重新核对",null,null);
        var receipt=as(lead,()->progress.submit(dispatch));
        assertThat(receipt.cards()).isEqualTo(3);
        assertThat(receipt.feedback()).isOne();
        var received=board(lead,"AWAITING").rows().getFirst();
        assertThat(received.feedbackCards()).isOne();
        assertThat(received.toString()).doesNotContain("给自己","个人意见","老版私密意见","家庭可见");
    }
}
