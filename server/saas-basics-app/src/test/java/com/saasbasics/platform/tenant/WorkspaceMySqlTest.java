package com.saasbasics.platform.tenant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.SaasBasicsApplication;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.id.UuidV7Generator;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.iam.entity.UserEntity;
import com.saasbasics.platform.modules.iam.mapper.UserMapper;
import com.saasbasics.platform.modules.tenant.dto.TenantSaveRequest;
import com.saasbasics.platform.modules.tenant.service.TenantService;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mybatis.spring.MyBatisSystemException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Transactional;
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
class WorkspaceMySqlTest {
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

    @Autowired com.saasbasics.platform.modules.real_estate.service.RealEstateSmartReminderEngine reminders;
    @Autowired com.saasbasics.platform.modules.real_estate.service.RealEstatePublicCatalogService publicCatalog;
    @Autowired TenantService tenantAdmin;
    @Autowired WorkspaceService service;
    @Autowired WorkspaceAccess access;
    @Autowired MenuPermissionService menus;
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
    private Space personal(AuthLoginResponse s) { return as(s,()->service.home().workspaces().getFirst()); }
    private AuthLoginResponse change(AuthLoginResponse s,Space w) {
        return as(s,()->service.switchTo(new Switch(w.workspacePublicId(),w.version(),null),"127.0.0.1","workspace-tests"));
    }
    private int count(String query,Object... params) { return db.queryForObject(query,Integer.class,params); }

    @Test void trialUsesServerClockAndCannotGrantOfflineOrPublishingAfterExpiry() {
        var user=activate("PERSONAL");
        var area=personal(user);
        assertThat(area.serviceStatus()).isEqualTo("TRIAL");
        assertThat(area.serviceUntil()).isEqualTo(area.expiresAt());
        assertThat(area.canRenew()).isTrue();
        assertThat(count("""
                SELECT count(*) FROM plat_workspace w JOIN plat_tenant t ON w.local_tenant_id=t.id
                WHERE t.id=? AND t.expire_at=w.trial_ends_at
                AND TIMESTAMPDIFF(SECOND,t.created_at,t.expire_at) BETWEEN 1209599 AND 1209601
                """,area.tenantId())).isOne();
        var team=as(user,()->service.open(new Open("TEAM","成员试用期限",key())));
        assertThat(team.serviceStatus()).isEqualTo("TRIAL");
        assertThat(change(user,team).currentUser().tenantId()).isEqualTo(team.tenantId());
        db.update("UPDATE plat_tenant SET expire_at=NOW(3) WHERE id=?",area.tenantId());
        // Administrative change invalidates the previous session. New login is limited to reading.
        assertThat(auth.resolvePrincipal(user.accessToken())).isNull();
        var read=auth.issueSessionForVerifiedUser(area.tenantId(),user.currentUser().userId(),"PASSKEY","127.0.0.1","workspace-tests");
        var home=as(read,service::home);
        var restricted=home.workspaces().getFirst();
        assertThat(restricted.serviceStatus()).isEqualTo("READ_ONLY");
        assertThat(home.offlineUntil()).isEqualTo(home.serverTime());
        assertThat(home.canOpen()).isFalse();
        assertThat(read.currentUser().permissions()).containsExactly("biz_real_estate:query");
        assertThat(access.activePublisher(area.tenantId(),user.currentUser().userId(),true)).isFalse();
        assertThatThrownBy(()->as(read,()->{
            access.requireOffline(AuthContext.requirePrincipal(),restricted.workspacePublicId(),restricted.version());
            return true;
        })).isInstanceOf(BizException.class);
        var switched=change(read,home.workspaces().get(1));
        assertThat(switched.currentUser().permissions()).contains("biz_real_estate:followup");
        assertThat(personal(switched).expiresAt()).isEqualTo(team.serviceUntil());
        assertThat(personal(change(switched,restricted)).serviceStatus()).isEqualTo("READ_ONLY");
        db.update("UPDATE plat_tenant SET expire_at=DATE_ADD(NOW(3), INTERVAL 30 DAY),version=version+1 WHERE id=?",area.tenantId());
        var renewed=auth.issueSessionForVerifiedUser(area.tenantId(),user.currentUser().userId(),"PASSKEY","127.0.0.1","workspace-tests");
        assertThat(personal(renewed).serviceStatus()).isEqualTo("ACTIVE");
        assertThat(renewed.currentUser().permissions()).contains("biz_real_estate:followup");
        db.update("UPDATE plat_tenant SET status='DISABLED' WHERE id=?",area.tenantId());
        assertThat(auth.resolvePrincipal(renewed.accessToken())).isNull();
    }

    @Test void updatingContactOrPlanCannotReactivateOrReplaceAPilotTerm() {
        var pilot=personal(activate("PERSONAL"));
        var op=platform();
        long id=pilot.tenantId();
        for (String state:List.of("DISABLED","SUSPENDED")) {
            assertThatThrownBy(()->as(op,()->tenantAdmin.updateStatus(1L,
                    new com.saasbasics.platform.modules.tenant.dto.TenantStatusUpdateRequest(state))))
                    .isInstanceOf(BizException.class).hasMessageContaining("平台根租户");
        }
        var initial=as(op,()->tenantAdmin.getTenant(id));
        assertThat(initial.status()).isEqualTo("TRIAL");
        assertThat(initial.packageId()).isZero();
        var contact=new TenantSaveRequest(initial.tenantCode(),initial.tenantName(),1L,"ACTIVE",
                "SHARED_SCHEMA","2035-01-01 23:59:59","联系人",null,null,"档案更新");
        var saved=as(op,()->tenantAdmin.updateTenant(id,contact));
        assertThat(saved.expireAt()).isEqualTo(initial.expireAt());
        assertThat(saved.status()).isEqualTo("TRIAL");
        assertThat(saved.packageId()).isZero();
        as(op,()->tenantAdmin.updateStatus(id,new com.saasbasics.platform.modules.tenant.dto.TenantStatusUpdateRequest("DISABLED")));
        assertThat(as(op,()->tenantAdmin.updateTenant(id,contact)).status()).isEqualTo("DISABLED");
        var wrong=new com.saasbasics.platform.modules.tenant.dto.TenantPlanUpdateRequest(1L,"2035-01-01 23:59:59",null);
        assertThatThrownBy(()->as(op,()->tenantAdmin.updateTenantPlan(id,wrong))).isInstanceOf(BizException.class);
        var invalid=new com.saasbasics.platform.modules.tenant.dto.TenantPlanUpdateRequest(0L,"invalid",null);
        assertThatThrownBy(()->as(op,()->tenantAdmin.updateTenantPlan(id,invalid))).isInstanceOf(BizException.class);
        assertThat(as(op,()->tenantAdmin.getTenant(id)).expireAt()).isEqualTo(initial.expireAt());
        var plan=new com.saasbasics.platform.modules.tenant.dto.TenantPlanUpdateRequest(0L,"2035-01-01 23:59:59",null);
        assertThat(as(op,()->tenantAdmin.updateTenantPlan(id,plan)).status()).isEqualTo("DISABLED");
        assertThat(count("SELECT COUNT(*) FROM plat_tenant WHERE id=? AND status='DISABLED' AND package_id=0",id)).isOne();
        assertThat(count("SELECT quota_value FROM plat_tenant_quota WHERE tenant_id=? AND quota_code='USER_COUNT'",id)).isOne();
    }

    @Test void backgroundRemindersObserveTrialApplicationAndPrimaryEmployment() {
        var primary=activate("PERSONAL");
        var team=as(primary,()->service.open(new Open("TEAM","提醒验证",key())));
        var user=change(primary,team).currentUser();
        long tenant=team.tenantId();
        var total="SELECT count(*) FROM biz_re_notification_route WHERE tenant_id=? AND event_type='PLAN_DUE_TODAY'";
        Runnable enqueue=()->{
            db.update("""
                    INSERT INTO biz_re_work_plan (tenant_id,owner_user_id,task_type,title,plan_date)
                    VALUES(?,?,'FOLLOWUP','合成提醒',CURRENT_DATE)
                    """,tenant,user.userId());
            reminders.scheduledScanAllTenants();
        };
        enqueue.run();
        assertThat(count(total,tenant)).isOne();
        db.update("UPDATE plat_tenant SET expire_at=NOW(3) WHERE id=?",tenant);
        enqueue.run();
        assertThat(count(total,tenant)).isOne();
        db.update("UPDATE plat_tenant SET expire_at=DATE_ADD(NOW(3),INTERVAL 1 DAY) WHERE id=?",tenant);
        db.update("UPDATE plat_tenant_app SET status='DISABLED' WHERE tenant_id=? AND app_code='real_estate'",tenant);
        enqueue.run();
        assertThat(count(total,tenant)).isOne();
        db.update("UPDATE plat_tenant_app SET status='ENABLED' WHERE tenant_id=? AND app_code='real_estate'",tenant);
        db.update("UPDATE iam_user SET status='DISABLED' WHERE tenant_id=? AND id=?",
                primary.currentUser().tenantId(),primary.currentUser().userId());
        enqueue.run();
        assertThat(count(total,tenant)).isOne();
    }

    @Test void oneSeatRealMenusAndNoAdministrator() {
        var user=activate("PERSONAL");
        var area=personal(user);
        assertThat(area.seats()).isEqualTo(1);
        assertThat(area.occupied()).isEqualTo(1);
        assertThat(area.monthlyGiftFen()).isEqualTo(2000);
        var perms=user.currentUser().permissions();
        assertThat(perms).contains("biz_real_estate:ai","biz_real_estate:followup","biz_real_estate:unit",
                "biz_real_estate:share","biz_real_estate:visit","biz_real_estate:trade","biz_real_estate:commission_self","crm:customer:create")
                .doesNotContain("*","biz_real_estate:oa","biz_real_estate:team",
                        "biz_real_estate:pool","biz_real_estate:governance","tenant:write");
        assertThat(count("SELECT count(*) FROM iam_user WHERE tenant_id=?",area.tenantId())).isEqualTo(1);
        assertThat(count("SELECT count(*) FROM iam_role WHERE tenant_id=?",area.tenantId())).isEqualTo(1);
        assertThat(as(user,()->menus.listCurrentMenus(AuthContext.requirePrincipal(),"PC")).stream()
                .filter(i->"MENU".equals(i.menuType())).map(MenuResponse::routePath)).containsExactlyInAnyOrder(
                    "/apps/real_estate/work/today","/apps/real_estate/work/calendar",
                    "/apps/real_estate/customers/families","/apps/real_estate/customers/opportunities",
                    "/apps/real_estate/visits/followups","/apps/real_estate/visits/schedule","/apps/real_estate/visits/recordings",
                    "/apps/real_estate/projects/list","/apps/real_estate/projects/inventory","/apps/real_estate/projects/materials",
                    "/apps/real_estate/matching/selection","/apps/real_estate/matching/recommendations","/apps/real_estate/matching/compare","/apps/real_estate/matching/shares",
                    "/apps/real_estate/onsite/filings","/apps/real_estate/contracts/orders","/apps/real_estate/commissions/mine");
        assertThatThrownBy(()->as(user,service::team)).isInstanceOf(BizException.class);
    }

    @Test void signedSwitchKeepsSourceAndRefusesUnrelatedUsers() {
        var source=activate("PERSONAL");
        var offer=new Open("TEAM","东城新房团队",key());
        var target=as(source,()->service.open(offer));
        assertThat(as(source,()->service.open(offer))).isEqualTo(target);
        assertThat(target.seats()).isEqualTo(5);
        assertThat(target.monthlyGiftFen()).isEqualTo(5000);
        var next=change(source,target);
        assertThat(next.accessToken()).isNotEqualTo(source.accessToken());
        assertThat(next.currentUser().permissions()).contains("biz_real_estate:followup","biz_real_estate:pool",
                "biz_real_estate:lead_dispatch","biz_real_estate:share","biz_real_estate:team");
        assertThat(as(next,service::home).accountCode()).isEqualTo(as(source,service::home).accountCode());
        assertThat(as(next,service::team).members()).hasSize(1);
        assertThat(change(next,personal(source)).currentUser().userId()).isEqualTo(source.currentUser().userId());
        assertThatThrownBy(()->as(source,()->service.switchTo(new Switch(target.workspacePublicId(),"wrong",null),"127.0.0.1","test")))
                .isInstanceOf(BizException.class);
        var other=activate("PERSONAL");
        assertThatThrownBy(()->change(other,target)).isInstanceOf(BizException.class);
        assertThat(as(other,service::home).workspaces()).hasSize(1);
        var op=platform();
        assertThat(as(op,service::home).workspaces()).allMatch(w->"PLATFORM".equals(w.kind()));
        assertThatThrownBy(()->change(op,target)).isInstanceOf(BizException.class);
        assertThatThrownBy(()->as(other,()->service.issue(new Issue("TEAM",key())))).isInstanceOf(BizException.class);
    }

    private Invitation invite(AuthLoginResponse leader,AuthLoginResponse invitee) {
        String account=as(invitee,service::home).accountCode();
        var request=new SendInvite(account,key());
        var invitation=as(leader,()->service.send(request));
        assertThat(as(leader,()->service.send(request))).isEqualTo(invitation);
        assertThat(as(invitee,service::home).invitations()).contains(invitation);
        return invitation;
    }

    @Test void disablingFounderLoginStopsPendingDerivedTeamInvitations() {
        var founder=activate("PERSONAL");
        var team=as(founder,()->service.open(new Open("TEAM","派生团队",key())));
        var leader=change(founder,team);
        var invitee=activate("PERSONAL");
        var offer=invite(leader,invitee);
        db.update("UPDATE iam_user SET status='DISABLED' WHERE tenant_id=? AND id=?",
                founder.currentUser().tenantId(),founder.currentUser().userId());
        assertThatThrownBy(()->as(invitee,()->service.accept(offer.inviteId(),new Accept(key()))))
                .isInstanceOf(BizException.class);
        assertThat(count("SELECT COUNT(*) FROM plat_workspace_member WHERE local_tenant_id=?",team.tenantId())).isOne();
        assertThat(count("SELECT COUNT(*) FROM iam_user WHERE tenant_id=?",team.tenantId())).isOne();
        assertThat(auth.resolvePrincipal(leader.accessToken())).isNull();
    }

    @Test void invitationIsTargetedExpiredOrCancelledAndCannotBeResurrected() {
        var leader=activate("TEAM");
        var user=activate("PERSONAL");
        var outsider=activate("PERSONAL");
        var offer=invite(leader,user);
        assertThatThrownBy(()->as(outsider,()->service.accept(offer.inviteId(),new Accept(key()))))
                .isInstanceOf(BizException.class);
        assertThat(as(leader,()->service.cancel(offer.inviteId()))).isTrue();
        assertThatThrownBy(()->as(user,()->service.accept(offer.inviteId(),new Accept(key())))).isInstanceOf(BizException.class);
        var expired=invite(leader,user);
        db.update("UPDATE plat_workspace_invite SET expires_at=NOW(3) WHERE invite_id=?",expired.inviteId());
        assertThatThrownBy(()->as(user,()->service.accept(expired.inviteId(),new Accept(key())))).isInstanceOf(BizException.class);
        assertThat(as(user,service::home).invitations()).isEmpty();
        assertThat(as(leader,service::team).members()).hasSize(1);
        assertThat(as(leader,service::team).invitations()).isEmpty();
    }

    @Test void replayUsesOneSeatAndRevocationInvalidatesAccessRefreshAndOldVersion() {
        var leader=activate("TEAM");
        var user=activate("PERSONAL");
        var offer=invite(leader,user);
        var claim=new Accept(key());
        var area=as(user,()->service.accept(offer.inviteId(),claim));
        assertThat(as(user,()->service.accept(offer.inviteId(),claim))).isEqualTo(area);
        assertThat(area.occupied()).isEqualTo(2);
        var member=change(user,area);
        assertThat(member.currentUser().permissions()).contains("biz_real_estate:pool","biz_real_estate:followup",
                "biz_real_estate:share","biz_real_estate:trade","crm:customer:claim")
                .doesNotContain("biz_real_estate:lead_dispatch","biz_real_estate:oa","biz_real_estate:governance","tenant:write");
        assertThatThrownBy(()->as(member,service::team)).isInstanceOf(BizException.class);
        var person=as(leader,service::team).members().stream().filter(m->!m.owner()).findFirst().orElseThrow();
        as(leader,()->service.revoke(person.memberId()));
        assertThat(auth.resolvePrincipal(member.accessToken())).isNull();
        assertThatThrownBy(()->auth.refreshToken(new AuthRefreshTokenRequest(member.refreshToken()),"127.0.0.1","test"))
                .isInstanceOf(BizException.class);
        assertThatThrownBy(()->change(user,area)).isInstanceOf(BizException.class);
        assertThatThrownBy(()->as(user,()->service.accept(offer.inviteId(),claim))).isInstanceOf(BizException.class);
        assertThat(personal(leader).occupied()).isEqualTo(1);
        assertThat(as(user,service::home).workspaces()).hasSize(1);
        var again=invite(leader,user);
        var reincarnated=as(user,()->service.accept(again.inviteId(),new Accept(key())));
        assertThat(reincarnated.version()).isNotEqualTo(area.version());
        assertThatThrownBy(()->change(user,area)).isInstanceOf(BizException.class);
        var fresh=change(user,reincarnated);
        assertThat(fresh.currentUser().userId()).isNotEqualTo(member.currentUser().userId());
        assertThat(auth.resolvePrincipal(member.accessToken())).isNull();
    }

    @Test void twoClaimantsForLastSeatAndReplayCommitExactlyOneMembership() throws Exception {
        var leader=activate("TEAM");
        long tenant=leader.currentUser().tenantId();
        for (int i=0;i<3;i++) {
            var user=activate("PERSONAL");
            var o=invite(leader,user);
            as(user,()->service.accept(o.inviteId(),new Accept(key())));
        }
        var first=activate("PERSONAL");
        var second=activate("PERSONAL");
        var left=invite(leader,first);
        var right=invite(leader,second);
        var k1=new Accept(key());
        var k2=new Accept(key());
        var ready=new CyclicBarrier(4);
        var results=new java.util.ArrayList<Future<String>>();
        try (var executor=Executors.newFixedThreadPool(4)) {
            for (int i=0;i<4;i++) {
                boolean a=i%2==0;
                results.add(executor.submit(()->{
                    ready.await(10,TimeUnit.SECONDS);
                    try {
                        var target=as(a?first:second,()->service.accept(
                                (a?left:right).inviteId(),a?k1:k2));
                        return target.version();
                    } catch (BizException e) { return e.getCode(); }
                }));
            }
            var codes=new java.util.ArrayList<String>();
            for (var f:results) codes.add(f.get(30,TimeUnit.SECONDS));
            assertThat(codes.stream().filter("WORKSPACE_FULL"::equals)).hasSize(2);
            assertThat(codes.stream().filter(s->s.matches("[a-f0-9]{64}")).distinct()).hasSize(1);
        }
        assertThat(as(leader,service::team).members()).hasSize(5);
        assertThat(count("SELECT COUNT(*) FROM iam_user WHERE tenant_id=? AND deleted=0",tenant)).isEqualTo(5);
        assertThat(count("SELECT used_value FROM plat_tenant_quota WHERE tenant_id=? AND quota_code='USER_COUNT'",tenant)).isEqualTo(5);
        assertThat(count("SELECT COUNT(*) FROM plat_workspace_event WHERE local_tenant_id=? AND event_type='ACCEPT'",tenant)).isEqualTo(4);
    }

    @Test void positionAndVersionChangesBlockOnlineAndOfflineWithoutAffectingSource() {
        var source=activate("PERSONAL");
        var a=as(source,()->service.open(new Open("TEAM","新城销售",key())));
        var signed=change(source,a);
        as(signed,()->{
            var p=AuthContext.requirePrincipal();
            access.requireOffline(p,a.workspacePublicId(),a.version());
            assertThatThrownBy(()->access.requireOffline(p,a.workspacePublicId(),"wrong")).isInstanceOf(BizException.class);
            assertThatThrownBy(()->access.requireOffline(p,"wrong",a.version())).isInstanceOf(BizException.class);
            return true;
        });
        db.update("UPDATE iam_role SET version=version+1 WHERE role_code='re_store_manager' AND tenant_id=?",a.tenantId());
        assertThat(auth.resolvePrincipal(signed.accessToken())).isNull();
        assertThatThrownBy(()->change(source,a)).isInstanceOf(BizException.class);
        var fresh=as(source,service::home).workspaces().stream().filter(w->!w.current()).findFirst().orElseThrow();
        var second=change(source,fresh);
        db.update("UPDATE iam_position SET status='DISABLED' WHERE tenant_id=? AND position_code='re_store_manager'",a.tenantId());
        assertThat(auth.resolvePrincipal(second.accessToken())).isNull();
        assertThat(access.activePublisher(a.tenantId(),second.currentUser().userId())).isFalse();
        assertThatThrownBy(()->change(source,fresh)).isInstanceOf(BizException.class);
        assertThat(as(source,service::home).workspaces()).hasSize(1);
    }

    @Test void legacyLoginWithoutEmployeeIsCurrentOnlyAndCannotOccupySeats() {
        db.update("INSERT INTO plat_tenant(id,tenant_code,tenant_name) VALUES(10789,'legacy-test','旧公司')");
        db.update("INSERT INTO iam_user(tenant_id,user_code,username,nickname,employee_id,user_type) VALUES(10789,'old','old','旧邀请账号',0,'STAFF')");
        long user=db.queryForObject("SELECT id FROM iam_user WHERE tenant_id=10789",Long.class);
        var login=auth.issueSessionForVerifiedUser(10789L,user,"PASSKEY","127.0.0.1","workspace");
        var current=as(login,service::home);
        assertThat(current.canOpen()).isFalse();
        assertThat(current.accountCode()).isEmpty();
        assertThat(current.workspaces()).hasSize(1);
        assertThat(current.workspaces().getFirst().tenantId()).isEqualTo(10789L);
        assertThat(current.offlineUntil()).isEqualTo(current.serverTime());
        assertThatThrownBy(()->as(login,()->service.open(new Open("TEAM","越权开户",key())))).isInstanceOf(BizException.class);
        assertThat(count("SELECT COUNT(*) FROM plat_workspace_member WHERE local_tenant_id=10789")).isZero();
    }

    @Test void activationFailureRollsBackAndTheSameCodeCanBeRetried() {
        var issuer=platform();
        var issue=new Issue("PERSONAL",key());
        var issued=as(issuer,()->service.issue(issue));
        assertThat(as(issuer,()->service.issue(issue))).isEqualTo(issued);
        String suffix=key().substring(0,8);
        String name="重试验收"+suffix, username="qa"+suffix, request=key();
        db.execute("CREATE TRIGGER ws_abort BEFORE INSERT ON plat_workspace_event FOR EACH ROW "
                +"BEGIN IF NEW.reference_id='"+request+"' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='ws_rollback_test'; END IF; END");
        var req=new Activate(issued.code(),"PERSONAL",name,username,"Qa!9"+suffix+"Ze",request);
        try { assertThatThrownBy(()->service.activate(req)).hasStackTraceContaining("ws_rollback_test"); }
        finally { db.execute("DROP TRIGGER ws_abort"); }
        assertThat(count("SELECT COUNT(*) FROM plat_tenant WHERE tenant_name=?",name)).isZero();
        assertThat(count("SELECT COUNT(*) FROM iam_user WHERE username=?",username)).isZero();
        assertThat(count("SELECT COUNT(*) FROM plat_workspace WHERE request_id=?",request)).isZero();
        service.activate(req);
        assertThat(count("SELECT COUNT(*) FROM plat_tenant WHERE tenant_name=?",name)).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM iam_user WHERE username=?",username)).isEqualTo(1);
    }

    @Test void platformCanDirectlyProvisionPersonalWorkspaceWithPhoneUsernameAndTemporaryPassword() {
        var issuer=platform();
        String phone="18231712442";
        String requestId=key();
        var receipt=as(issuer,()->service.provision(new Provision("PERSONAL","顾问测试空间",phone,"张顾问",requestId)));
        assertThat(receipt.workspaceKind()).isEqualTo("PERSONAL");
        assertThat(receipt.packageName()).isEqualTo("房产个人版");
        assertThat(receipt.seats()).isEqualTo(1);
        assertThat(receipt.username()).isEqualTo(phone);
        assertThat(receipt.temporaryPassword()).hasSizeGreaterThanOrEqualTo(12);
        assertThat(count("SELECT COUNT(*) FROM iam_user WHERE tenant_id=? AND username=? AND mobile=? AND need_reset_password=1",
                receipt.id(),phone,phone)).isEqualTo(1);
        // Duplicate requestId must be rejected instead of creating a second workspace or leaking password
        assertThatThrownBy(()->as(issuer,()->service.provision(new Provision("PERSONAL","顾问测试空间",phone,"张顾问",requestId))))
                .isInstanceOf(BizException.class);
        // Direct login WITHOUT tenantCode must auto-resolve the newly provisioned personal workspace
        var login=auth.login(new AuthLoginRequest(null,null,null,null,null,null,phone,receipt.temporaryPassword()),
                "127.0.0.1","workspace-direct-provision");
        assertThat(login.currentUser().tenantId()).isEqualTo(receipt.id());
        assertThat(login.currentUser().needResetPassword()).isTrue();
        var home=as(login,service::home);
        assertThat(home.workspaces()).hasSize(1);
        assertThat(home.workspaces().getFirst().kind()).isEqualTo("PERSONAL");
        assertThat(home.workspaces().getFirst().serviceStatus()).isEqualTo("TRIAL");
    }

    @Test void personalWorkspaceCanImportPublicCatalogAndUpgradeInPlaceToTeamPreservingData() {
        var user=activate("PERSONAL");
        long tenantId=user.currentUser().tenantId();
        String code="CAT_"+key().substring(0,8).toUpperCase();
        db.update("""
                INSERT INTO biz_re_project(tenant_id,project_code,project_name,city,district,address,
                  developer_name,filing_contact_name,filing_contact_phone,receiving_legal_entity,
                  sale_mode,sale_status,version,deleted)
                VALUES(1,?,'星河府邸','北京','朝阳','朝阳北路88号','星河置地','内部联系人','13900009999','内部法人主体','SELF_MANAGED','ON_SALE',1,0)
                """,code);
        long sourceProjectId=db.queryForObject("SELECT id FROM biz_re_project WHERE tenant_id=1 AND project_code=?",Long.class,code);
        db.update("""
                INSERT INTO biz_re_unit(tenant_id,project_id,building_code,unit_no,floor_no,room_no,unit_label,
                  layout_text,area_sqm,currency,total_price,unit_status,source_type,version,deleted)
                VALUES(1,?,'1#','1','10','1001','1#-1-1001','三室两厅',120.5,'CNY',6800000,'AVAILABLE','MANUAL',1,0)
                """,sourceProjectId);

        var catalog=as(user,()->publicCatalog.listCatalogProjects("星河府邸","北京"));
        assertThat(catalog).anyMatch(c->c.sourceProjectId().equals(sourceProjectId) && !c.imported() && c.unitCount()==1);

        var imported=as(user,()->publicCatalog.importCatalogProject(sourceProjectId));
        assertThat(imported.alreadyImported()).isFalse();
        assertThat(imported.importedUnits()).isEqualTo(1);
        // Verify strict PII & commercial-field stripping on cloned project/units
        assertThat(db.queryForObject("SELECT filing_contact_phone FROM biz_re_project WHERE id=?",String.class,imported.localProjectId())).isNull();
        assertThat(db.queryForObject("SELECT receiving_legal_entity FROM biz_re_project WHERE id=?",String.class,imported.localProjectId())).isNull();
        assertThat(db.queryForObject("SELECT max_discount_pct FROM biz_re_unit WHERE project_id=? LIMIT 1",java.math.BigDecimal.class,imported.localProjectId())).isNull();
        // Verify idempotency
        var importedAgain=as(user,()->publicCatalog.importCatalogProject(sourceProjectId));
        assertThat(importedAgain.alreadyImported()).isTrue();
        assertThat(importedAgain.localProjectId()).isEqualTo(imported.localProjectId());

        // In-place upgrade PERSONAL -> TEAM on the SAME tenantId
        var upgradedSession=as(user,()->service.upgradeToTeam(new UpgradeToTeam("升级精英团队",key()),"127.0.0.1","upgrade-test"));
        assertThat(upgradedSession.currentUser().tenantId()).isEqualTo(tenantId);
        assertThat(upgradedSession.currentUser().permissions()).contains("biz_real_estate:pool","biz_real_estate:team","biz_real_estate:analytics");
        // Verify re_advisor role had personal-only biz_real_estate:unit revoked on upgrade
        assertThat(count("""
                SELECT COUNT(*) FROM iam_role r
                JOIN iam_role_api ra ON ra.tenant_id=r.tenant_id AND ra.role_id=r.id AND ra.deleted=0
                JOIN iam_api_resource a ON a.tenant_id=ra.tenant_id AND a.id=ra.api_resource_id AND a.deleted=0
                WHERE r.tenant_id=? AND r.role_code='re_advisor' AND a.resource_code='biz_real_estate:unit'
                """,tenantId)).isZero();
        var upgradedHome=as(upgradedSession,service::home);
        var teamSpace=upgradedHome.workspaces().getFirst();
        assertThat(teamSpace.tenantId()).isEqualTo(tenantId);
        assertThat(teamSpace.kind()).isEqualTo("TEAM");
        assertThat(teamSpace.seats()).isEqualTo(5);
        assertThat(teamSpace.monthlyGiftFen()).isEqualTo(5000);
        assertThat(teamSpace.canInvite()).isTrue();
        assertThat(teamSpace.tenantName()).isEqualTo("升级精英团队");
        // Verify all previously imported project & unit data remained intact on the same tenant
        assertThat(count("SELECT COUNT(*) FROM biz_re_project WHERE tenant_id=? AND id=? AND deleted=0",tenantId,imported.localProjectId())).isOne();
        assertThat(count("SELECT COUNT(*) FROM biz_re_unit WHERE tenant_id=? AND project_id=? AND deleted=0",tenantId,imported.localProjectId())).isOne();
    }
}
