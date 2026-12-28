package com.saasbasics.platform.real_estate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verifyNoInteractions;

import com.saasbasics.platform.SaasBasicsApplication;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.ai.application.service.AiChatGatewayService;
import com.saasbasics.platform.modules.real_estate.controller.RealEstatePublicShareController;
import com.saasbasics.platform.modules.real_estate.controller.RealEstateV13Controller;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAdvisorDesk;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAcquisition;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAcquisition.Profile;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAcquisition.Publish;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAcquisition.Room;
import com.saasbasics.platform.modules.real_estate.service.RealEstatePublicStudio;
import com.saasbasics.platform.modules.real_estate.service.RealEstatePublicStudio.Ballot;
import com.saasbasics.platform.modules.real_estate.service.RealEstateStudioInbox;
import com.saasbasics.platform.modules.real_estate.service.RealEstateStudioSelection;
import com.saasbasics.platform.modules.real_estate.service.RealEstateChannelFeedback;
import com.saasbasics.platform.modules.real_estate.service.RealEstateChannelFeedback.Input;
import com.saasbasics.platform.modules.real_estate.service.RealEstateV13CompletionService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateEnterpriseService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateOpportunityService;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.PublicShareCreateRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.PublicShareGuestFeedbackRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReOpportunityCreateRequest;
import com.saasbasics.platform.modules.real_estate.service.RealEstateStudioSelection.Decision;
import com.saasbasics.platform.modules.real_estate.service.RealEstateStudioSelection.Draft;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSelection;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSelection.Needs;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSelection.Plan;
import com.saasbasics.platform.modules.real_estate.service.RealEstateStudioInbox.Inquiry;
import com.saasbasics.platform.modules.real_estate.service.RealEstateStudioInbox.Receipt;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/** Exercise the real grants, inventory, public link, phone gate and CRM services on a fresh migrated database. */
@SpringBootTest(classes = SaasBasicsApplication.class)
@Testcontainers(disabledWithoutDocker = true)
class RealEstateStudioMySqlTest {
    @Container
    static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.3.0")
            .withDatabaseName("saas_basics").withUsername("root").withPassword("root");

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
        registry.add("spring.datasource.username", MYSQL::getUsername);
        registry.add("spring.datasource.password", MYSQL::getPassword);
    }

    @Autowired JdbcTemplate db;
    @Autowired RealEstateAcquisition studio;
    @Autowired RealEstatePublicStudio guest;
    @Autowired RealEstateStudioInbox inbox;
    @Autowired RealEstateStudioSelection limited;
    @Autowired RealEstateSelection selection;
    @Autowired RealEstateChannelFeedback feedback;
    @Autowired RealEstateV13CompletionService cards;
    @Autowired RealEstateEnterpriseService enterprise;
    @Autowired RealEstateOpportunityService crm;
    @Autowired PlatformTransactionManager transactions;
    @MockitoBean AiChatGatewayService ai;

    private static final List<String> ADVISOR = List.of("biz_real_estate:query", "biz_real_estate:create",
            "biz_real_estate:trade", "biz_real_estate:followup");

    private interface Session extends AutoCloseable {
        void close();
    }

    private Session as(long tenant, long user, List<String> grants) {
        var actor = new AuthPrincipal(tenant, tenant, "s" + tenant, user, "u" + user, "顾问" + user,
                "TENANT", "ENABLED", LocalDateTime.now().plusHours(1), grants, List.of(), List.of(), List.of());
        AuthContext.set(actor);
        var context = TenantAccessContextHolder.openAuthenticated(actor);
        return () -> {
            context.close();
            AuthContext.clear();
        };
    }

    @AfterEach void noModelOrLeakedTenant() {
        verifyNoInteractions(ai);
        assertThat(TenantAccessContextHolder.current()).isNull();
        assertThat(AuthContext.get()).isNull();
    }

    private record Links(long tenant, long advisor, String profile, long id, String token, List<Room> rooms) {}

    private Links seed(long t) {
        long user = t * 10;
        db.update("INSERT INTO plat_tenant(id,tenant_code,tenant_name,package_id) VALUES(?,?,?,4)", t, "s"+t, "测试空间"+t);
        db.update("INSERT INTO plat_tenant_app(tenant_id,app_code,app_name,installed_revision) VALUES(?,'real_estate','房产',1)", t);
        db.update("INSERT INTO iam_role(id,tenant_id,role_code,role_name) VALUES(?,?,'advisor','顾问')", user, t);
        for (long id : List.of(user, user+1)) {
            db.update("INSERT INTO iam_user(id,tenant_id,user_code,username,nickname) VALUES(?,?,?,?,?)",
                    id, t, "u"+id, "u"+id, "顾问"+id);
            db.update("INSERT INTO iam_user_role(tenant_id,user_id,role_id) VALUES(?,?,?)", t, id, user);
        }
        db.update("""
                INSERT INTO iam_menu(id,tenant_id,menu_code,menu_name,permission_code)
                VALUES(?,?,'query','查询','biz_real_estate:query')
                """, user, t);
        db.update("INSERT INTO iam_role_menu(tenant_id,role_id,menu_id) VALUES(?,?,?)", t, user, user);
        for (int i = 1; i < ADVISOR.size(); i++) {
            db.update("""
                    INSERT INTO iam_api_resource(id,tenant_id,resource_code,resource_name,http_method,url_pattern)
                    VALUES(?,?,?,?,'POST','/api/real-estate/studio/**')
                    """, user+i, t, ADVISOR.get(i), "动作"+i);
            db.update("INSERT INTO iam_role_api(tenant_id,role_id,api_resource_id) VALUES(?,?,?)", t, user, user+i);
        }
        db.update("INSERT INTO biz_re_project(id,tenant_id,project_code,project_name,city) VALUES(?,?,'P','江岸','苏州')", t, t);
        for (int i = 0; i < 2; i++) {
            db.update("""
                    INSERT INTO biz_re_unit(id,tenant_id,project_id,building_code,room_no,unit_label,total_price,last_verified_at)
                    VALUES(?,?,?,'1',?,?,?,NOW())
                    """, user+i, t, t, "10"+i, "1-10"+i, 1000000+i);
        }
        return publish(t, user);
    }

    private Links publish(long t, long user) {
        try (var ignored = as(t, user, ADVISOR)) {
            assertThat(studio.studio().active()).isFalse();
            var profile = studio.save(new Profile("顾问"+user, null, true));
            assertThat(profile.intro()).isEmpty();
            assertThat(studio.save(new Profile("顾问"+user, "介绍", true)).token()).isEqualTo(profile.token());
            assertThat(studio.inventory("%_")).isEmpty();
            var rooms = studio.inventory("江岸");
            assertThat(studio.inventory(null)).isEqualTo(rooms);
            assertThat(rooms).hasSize(2).allSatisfy(room -> {
                assertThat(room.area()).isNull();
                assertThat(room.direction()).isNull();
                assertThat(room.layout()).isNull();
            });
            String token = studio.publish(work(rooms));
            var work = studio.works().getFirst();
            assertThat(work.active()).isTrue();
            assertThat(work.token()).isEqualTo(token);
            // MySQL JSON normalizes decimal scales. Compare exact values, as Room.matches does.
            assertThat(work.rooms()).usingRecursiveComparison()
                    .withComparatorForType(BigDecimal::compareTo, BigDecimal.class).isEqualTo(rooms);
            assertThat(work.opens()+work.comparisons()+work.requests()+work.acquired()+work.contacted()+work.visited()+work.signed()).isZero();
            return new Links(t, user, profile.token(), work.id(), token, rooms);
        }
    }

    private Publish work(List<Room> rooms) {
        return new Publish("户型对比", "顾问核验后的内容", "朋友圈", "户型动线", rooms, true);
    }

    private static String key() {
        return UUID.randomUUID().toString().replace("-", "");
    }

    private Inquiry inquiry(String key, String phone) {
        return new Inquiry(key, "顾客", phone, "帮我选房", "下午", "A", new BigDecimal("1600000.00"), "可以复看吗", true);
    }

    private static final String FIRST_DEVICE = "a".repeat(43);
    private static final String SECOND_DEVICE = "b".repeat(43);

    private List<String> enablePlans(Links link) {
        var grants = new ArrayList<>(ADVISOR);
        grants.add("biz_real_estate:ai");
        db.update("""
                INSERT INTO iam_api_resource(id,tenant_id,resource_code,resource_name,http_method,url_pattern)
                VALUES(?,?,'biz_real_estate:ai','选盘','GET','/api/real-estate/selection/**')
                """, link.advisor()+4, link.tenant());
        db.update("INSERT INTO iam_role_api(tenant_id,role_id,api_resource_id) VALUES(?,?,?)",
                link.tenant(), link.advisor(), link.advisor()+4);
        return grants;
    }

    private Decision decide(Links link, Inquiry q, String action) {
        return new Decision(q.requestKey(),action,"studio-selection-v1","顾问"+link.advisor(),null);
    }

    private Draft plan(Links link) {
        Room room = link.rooms().getFirst();
        var needs = new Needs("","",150,0,0,0,0,"","",Map.of());
        return new Draft(new Plan(0,needs,List.of(room.id()),Map.of()),Map.of(room.id(),room.price()));
    }

    @Test void privateStudioSelectionRequiresTheOriginalReceiptAndNeverWidensPrivacy() throws Exception {
        var link = seed(9120);
        var other = seed(9121);
        var roles = shareWithoutTrade(link);
        shareWithoutTrade(other);
        var q = inquiry(key(),"13900001200");
        var grant = decide(link,q,"GRANT");
        var revoke = decide(link,q,"REVOKE");
        long t=link.tenant(), owner=link.advisor();
        guest.inquire(link.token(),q,FIRST_DEVICE);
        assertThatThrownBy(()->limited.decide(link.token(),null,grant)).isInstanceOf(BizException.class);
        assertThatThrownBy(()->limited.decide(link.token(),SECOND_DEVICE,grant)).isInstanceOf(BizException.class);
        assertThatThrownBy(()->guest.cancel(link.token(),q.requestKey(),SECOND_DEVICE)).isInstanceOf(BizException.class);
        assertThatThrownBy(()->guest.inquire(link.token(),q,SECOND_DEVICE)).isInstanceOf(BizException.class);
        assertThatThrownBy(()->limited.decide(other.token(),FIRST_DEVICE,grant)).isInstanceOf(BizException.class);
        assertThatThrownBy(()->limited.decide(link.token(),FIRST_DEVICE,
                new Decision(q.requestKey(),"GRANT","studio-contact-v1",grant.advisor(),null))).isInstanceOf(BizException.class);
        long opportunity;
        try (var ignored = as(t,owner,roles)) {
            opportunity=inbox.claim(inbox.inbox().getFirst().id()).opportunityId();
            assertThat(inbox.inbox().getFirst().selectionRef()).isNull();
            assertThatThrownBy(()->limited.decide(link.token(),FIRST_DEVICE,grant)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->selection.catalog(opportunity,0)).isInstanceOf(BizException.class);
        }
        var active = race(3, () -> limited.decide(link.token(),FIRST_DEVICE,grant));
        assertThat(active).containsOnly(active.getFirst());
        assertThat(active.getFirst().state()).isEqualTo("ACTIVE");
        String ref;
        var input = plan(link);
        try (var ignored=as(t,owner,roles)) {
            ref=inbox.inbox().getFirst().selectionRef();
            assertThat(ref).hasSize(32).isNotEqualTo(q.requestKey());
            var options=limited.open(ref,0);
            assertThat(options.ceiling()).isEqualByComparingTo(q.budget());
            assertThat(options.projects()).hasSize(1);
            assertThat(options.saved()).isNull();
            assertThatThrownBy(()->selection.save(opportunity,input.plan())).isInstanceOf(BizException.class);
            assertThatThrownBy(()->cards.createPublicShare(new PublicShareCreateRequest(opportunity,
                    input.plan().shortlist(),"1200",null))).isInstanceOf(BizException.class);
            assertThatThrownBy(()->limited.save(ref,new Draft(input.plan(),Map.of(link.rooms().getFirst().id(),BigDecimal.TEN))))
                    .isInstanceOf(BizException.class);
        }
        assertThat(race(3,()->{
            try(var ignored=as(t,owner,roles)) {
                try { return limited.save(ref,input).plan().revision(); }
                catch (BizException ex) { assertThat(ex).hasMessageContaining("方案已更新"); return 0; }
            }
        })).containsExactlyInAnyOrder(1,0,0);
        try(var ignored=as(t,owner,roles)) {
            assertThat(limited.open(ref,0).saved().plan().shortlist()).isEqualTo(input.plan().shortlist());
            assertThat(limited.revision(ref)).isOne();
            assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_selection_plan WHERE tenant_id=?",Integer.class,t)).isZero();
            assertThat(db.queryForObject("SELECT visibility_scope FROM biz_re_opportunity WHERE tenant_id=?",String.class,t)).isEqualTo("SUMMARY_ONLY");
            db.update("UPDATE iam_user_role SET expire_at=NOW() WHERE tenant_id=?",t);
            assertThatThrownBy(()->limited.open(ref,0)).isInstanceOf(BizException.class);
            db.update("UPDATE iam_user_role SET expire_at=NULL WHERE tenant_id=?",t);
            db.update("UPDATE biz_re_family_member SET dnd_enabled=1 WHERE tenant_id=?",t);
            assertThatThrownBy(()->limited.open(ref,0)).isInstanceOf(BizException.class);
            db.update("UPDATE biz_re_family_member SET dnd_enabled=0 WHERE tenant_id=?",t);
        }
        try (var ignored=as(t,owner+1,roles)) {
            assertThatThrownBy(()->limited.open(ref,0)).isInstanceOf(BizException.class);
        }
        try (var ignored=as(other.tenant(),other.advisor(),roles)) {
            assertThatThrownBy(()->limited.open(ref,0)).isInstanceOf(BizException.class);
        }
        assertThatThrownBy(()->limited.decide(link.token(),SECOND_DEVICE,revoke)).isInstanceOf(BizException.class);
        assertThat(limited.decide(link.token(),FIRST_DEVICE,revoke).state()).isEqualTo("REVOKED");
        assertThat(limited.decide(link.token(),FIRST_DEVICE,revoke).state()).isEqualTo("REVOKED");
        assertThatThrownBy(()->limited.decide(link.token(),FIRST_DEVICE,grant)).isInstanceOf(BizException.class);
        try(var ignored=as(t,owner,roles)) {
            assertThat(inbox.inbox().getFirst().selectionRef()).isNull();
            assertThatThrownBy(()->limited.open(ref,0)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->limited.save(ref,input)).isInstanceOf(BizException.class);
            assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_studio_selection WHERE tenant_id=? AND payload IS NOT NULL",
                    Integer.class,t)).isZero();
        }
    }

    @Test void receiptUpgradeExpiryAndAnotherInquiryCannotUnlockAnExistingFile() {
        var link=seed(9122);
        var roles=enablePlans(link);
        var q=inquiry(key(),"13900001202");
        guest.inquire(link.token(),q);
        assertThat(limited.decide(link.token(),FIRST_DEVICE,decide(link,q,"STATUS")).state()).isEqualTo("VERIFY");
        assertThatThrownBy(()->limited.decide(link.token(),FIRST_DEVICE,decide(link,q,"GRANT"))).isInstanceOf(BizException.class);
        var upgrade=new Decision(q.requestKey(),"GRANT","studio-selection-v1","顾问"+link.advisor(),q.mobile());
        limited.decide(link.token(),FIRST_DEVICE,upgrade);
        String ref;
        try(var ignored=as(link.tenant(),link.advisor(),roles)) {
            inbox.claim(inbox.inbox().getFirst().id());
            ref=inbox.inbox().getFirst().selectionRef();
            assertThat(limited.revision(ref)).isZero();
        }
        db.update("UPDATE biz_re_studio_selection SET expires_at=UTC_TIMESTAMP() WHERE tenant_id=?",link.tenant());
        assertThatThrownBy(()->limited.decide(link.token(),FIRST_DEVICE,upgrade)).isInstanceOf(BizException.class);
        var another=inquiry(key(),q.mobile());
        guest.inquire(link.token(),another,SECOND_DEVICE);
        limited.decide(link.token(),SECOND_DEVICE,decide(link,another,"GRANT"));
        try(var ignored=as(link.tenant(),link.advisor(),roles)) {
            assertThat(inbox.claim(inbox.inbox().getFirst().id()).state()).isEqualTo("LINKED");
            assertThat(inbox.inbox()).allSatisfy(row->assertThat(row.selectionRef()).isNull());
            assertThatThrownBy(()->limited.open(ref,0)).isInstanceOf(BizException.class);
            studio.withdraw(link.id());
        }
        assertThat(limited.decide(link.token(),SECOND_DEVICE,decide(link,another,"REVOKE")).state()).isEqualTo("REVOKED");
    }

    private long newOpportunity(String phone) {
        var req=new ReOpportunityCreateRequest(null,null,"顾客",null,phone,"PHONE","下午",
                "选盘客户","SELF_DEVELOPED","本人接待",key(),"PUBLIC",null,null,"CNY",null,
                new BigDecimal("1600000"),null,null,null,null,null,null,null,null,null,
                null,"跟进",LocalDateTime.now().plusDays(1),null,"contact-v1","ELECTRONIC",null,null,null);
        return crm.createOpportunity(req,key()).id();
    }

    private List<String> shareWithoutTrade(Links link) {
        var roles=enablePlans(link);
        roles.remove("biz_real_estate:trade");
        roles.add("biz_real_estate:share");
        db.update("UPDATE iam_api_resource SET resource_code='biz_real_estate:share' WHERE tenant_id=? AND resource_code='biz_real_estate:trade'",
                link.tenant());
        return roles;
    }

    @Test void originalCardAndGuestPermissionControlEncryptedChannelFeedback() throws Exception {
        var link=seed(9123);
        var other=seed(9124);
        var roles=shareWithoutTrade(link);
        shareWithoutTrade(other);
        long tenant=link.tenant(), owner=link.advisor();
        var draft=plan(link);
        String first, second;
        long opportunity;
        var text=new Input("WECHAT","wx-1","TEXT","请帮忙核实二层的采光",true,true,UUID.randomUUID().toString());
        var speech=new Input("WECOM","wecom-1","VOICE_TRANSCRIPT","周末再约",true,true,UUID.randomUUID().toString());
        var allow=new PublicShareGuestFeedbackRequest("1203","ADVISOR_ONLY","{}",true);
        var revoke=new PublicShareGuestFeedbackRequest("1203","ADVISOR_ONLY","{}",false);
        assertThat(guest.page(link.token()).rooms()).hasSize(2);
        try (var ignored=as(tenant,owner,roles)) {
            assertThat(studio.publish(work(link.rooms()))).isNotBlank();
            opportunity=newOpportunity("13900001203");
            var plan=selection.save(opportunity,draft.plan());
            var bad=new PublicShareCreateRequest(opportunity,plan.shortlist(),"1203",null,false,"WECHAT",1,
                    Map.of(plan.shortlist().getFirst(),BigDecimal.ONE));
            assertThatThrownBy(()->cards.createPublicShare(bad)).isInstanceOf(BizException.class);
            first=cards.createPublicShare(new PublicShareCreateRequest(opportunity,plan.shortlist(),"1203",null,
                    false,"WECHAT",1,draft.prices())).shareToken();
            second=cards.createPublicShare(new PublicShareCreateRequest(opportunity,plan.shortlist(),"1203",null,
                    false,"WECOM",1,draft.prices())).shareToken();
            assertThat(enterprise.listShareGrants(opportunity)).allSatisfy(g->assertThat(g.canImportFeedback()).isFalse());
            assertThatThrownBy(()->feedback.record(first,text)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->cards.submitGuestFeedback(first,allow,FIRST_DEVICE)).isInstanceOf(BizException.class);
        }
        var customer=cards.submitGuestFeedback(first,allow,FIRST_DEVICE);
        assertThat(customer.channel()).isEqualTo("WECHAT");
        assertThat(customer.allowChannelFeedback()).isTrue();
        assertThat(cards.viewGuestShare(first,"1203",SECOND_DEVICE).allowChannelFeedback()).isFalse();
        assertThatThrownBy(()->cards.submitGuestFeedback(first,allow,SECOND_DEVICE)).isInstanceOf(BizException.class);
        assertThatThrownBy(()->cards.submitGuestFeedback(second,
                new PublicShareGuestFeedbackRequest("1203","GROUP","{}",true),FIRST_DEVICE)).isInstanceOf(BizException.class);
        try (var ignored=as(tenant,owner,roles)) {
            assertThat(enterprise.listShareGrants(opportunity).stream().filter(g->g.canImportFeedback()).map(g->g.shareToken()))
                    .containsExactly(first);
            assertThatThrownBy(()->feedback.record(second,speech)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->feedback.record(first,speech)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->feedback.record(first,new Input("WECHAT","missing","TEXT","内容",false,true,text.requestId())))
                    .isInstanceOf(BizException.class);
        }
        try (var ignored=as(other.tenant(),other.advisor(),roles)) {
            assertThatThrownBy(()->feedback.record(first,text)).isInstanceOf(BizException.class);
        }
        try (var ignored=as(tenant,owner+1,roles)) {
            assertThatThrownBy(()->feedback.record(first,text)).isInstanceOf(BizException.class);
        }
        var attempts=race(3,()->{
            try(var ignored=as(tenant,owner,roles)) { return feedback.record(first,text); }
        });
        assertThat(attempts.stream().filter(r->!r.duplicate())).hasSize(1);
        assertThat(attempts.stream().map(r->r.taskId()).distinct()).hasSize(1);
        cards.submitGuestFeedback(second,allow,SECOND_DEVICE);
        try (var ignored=as(tenant,owner,roles)) {
            assertThatThrownBy(()->feedback.record(first,new Input("WECHAT",text.messageId(),"TEXT","篡改",
                    true,true,UUID.randomUUID().toString()))).isInstanceOf(BizException.class);
            assertThat(feedback.record(second,speech).duplicate()).isFalse();
            assertThat(feedback.history(first)).singleElement().satisfies(r->assertThat(r.content()).isEqualTo(text.content()));
            assertThat(feedback.history(second)).singleElement().satisfies(r->assertThat(r.type()).isEqualTo("VOICE_TRANSCRIPT"));
            assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_work_plan WHERE tenant_id=? AND task_type='CHANNEL_FEEDBACK'",
                    Integer.class,tenant)).isEqualTo(2);
            assertThat(db.queryForObject("SELECT content_cipher FROM biz_re_channel_feedback WHERE tenant_id=? AND channel='WECHAT'",
                    String.class,tenant)).doesNotContain(text.content());
        }
        assertThat(cards.submitGuestFeedback(first,revoke,FIRST_DEVICE).allowChannelFeedback()).isFalse();
        assertThatThrownBy(()->cards.submitGuestFeedback(first,allow,FIRST_DEVICE)).isInstanceOf(BizException.class);
        try(var ignored=as(tenant,owner,roles)) {
            assertThatThrownBy(()->feedback.record(first,text)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->feedback.history(first)).isInstanceOf(BizException.class);
            assertThat(db.queryForObject("SELECT status FROM biz_re_work_plan WHERE tenant_id=? AND id=?",
                    String.class,tenant,attempts.getFirst().taskId())).isEqualTo("CANCELLED");
            db.update("UPDATE biz_re_unit SET total_price=total_price+1,price_version=price_version+1 WHERE tenant_id=?",tenant);
            assertThatThrownBy(()->feedback.record(second,speech)).isInstanceOf(BizException.class);
        }
        assertThatThrownBy(()->cards.viewGuestShare(second,"1203",SECOND_DEVICE)).isInstanceOf(BizException.class);
    }

    @Test void contactCancellationTombstonesPendingSelectionAndBlocksLateReplays() {
        var link=seed(9126);
        var roles=shareWithoutTrade(link);
        var q=inquiry(key(),"13900001206");
        assertThat(roles).doesNotContain("biz_real_estate:trade","biz_real_estate:pool");
        guest.inquire(link.token(),q,FIRST_DEVICE);
        limited.decide(link.token(),FIRST_DEVICE,decide(link,q,"GRANT"));
        assertThat(guest.cancel(link.token(),q.requestKey(),FIRST_DEVICE)).isTrue();
        assertThatThrownBy(()->limited.decide(link.token(),FIRST_DEVICE,decide(link,q,"GRANT"))).isInstanceOf(BizException.class);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_studio_selection WHERE tenant_id=? AND revoked_at IS NOT NULL",
                Integer.class,link.tenant())).isOne();
        try (var ignored=as(link.tenant(),link.advisor(),roles)) { assertThat(inbox.inbox()).isEmpty(); }
    }

    @Test void channelIsBoundToTheOriginalOwnerAndSavedRevision() {
        var link=seed(9125);
        var roles=shareWithoutTrade(link);
        var draft=plan(link);
        try (var ignored=as(link.tenant(),link.advisor(),roles)) {
            long opportunity=newOpportunity("13900001205");
            var req=new PublicShareCreateRequest(opportunity,draft.plan().shortlist(),"1205",null,false,"WECHAT",1,draft.prices());
            assertThatThrownBy(()->cards.createPublicShare(req)).isInstanceOf(BizException.class);
            var plan=selection.save(opportunity,draft.plan());
            var share=cards.createPublicShare(req);
            selection.save(opportunity,plan);
            assertThatThrownBy(()->cards.createPublicShare(req)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->cards.viewGuestShare(share.shareToken(),"1205")).isInstanceOf(BizException.class);
        }
        try (var ignored=as(link.tenant(),link.advisor(),List.of("biz_real_estate:query","biz_real_estate:create"))) {
            assertThatThrownBy(()->studio.publish(work(link.rooms()))).isInstanceOf(BizException.class);
            assertThatThrownBy(()->studio.withdraw(link.id())).isInstanceOf(BizException.class);
        }
    }

    @Test void revokedComposerCannotUseTheModelViaAStaleSession() {
        var link = seed(9114);
        var stale = new ArrayList<>(ADVISOR);
        stale.add("biz_real_estate:ai");
        try (var ignored = as(link.tenant(),link.advisor(),stale)) {
            var draft = new RealEstateAcquisition.Prompt("总价对比", link.rooms());
            assertThatThrownBy(() -> studio.compose(draft)).isInstanceOf(BizException.class)
                    .hasMessageContaining("权限已变更");
            verifyNoInteractions(ai);
        }
    }

    @Test void liveInventoryPollAndWithdrawal() {
        var link = seed(9101);
        assertThat(guest.page(link.profile()).cards()).extracting(RealEstatePublicStudio.Card::token).containsExactly(link.token());
        assertThat(guest.selection(link.profile())).hasSize(2);
        assertThat(guest.page(link.token()).body()).isEqualTo("顾问核验后的内容");
        guest.count(link.token(), "open");
        guest.count(link.token(), "compare");
        String poll = guest.poll(link.token(), "BA");
        String ballot = key();
        guest.vote(poll, new Ballot(ballot, "A"));
        guest.vote(poll, new Ballot(ballot, "B"));
        var result = guest.page(poll);
        assertThat(result.votes()).isEqualTo(Map.of("B", 1));
        assertThat(result.store()).isEmpty();
        assertThat(result.body()).isEmpty();
        assertThat(result.expires()).isNotEmpty();
        assertThatThrownBy(() -> guest.inquire(poll, inquiry(key(), "13900001001"))).isInstanceOf(BizException.class);
        db.update("UPDATE biz_re_studio_poll SET expires_at=NOW() WHERE token=?", poll);
        assertThatThrownBy(() -> guest.page(poll)).isInstanceOf(BizException.class);
        db.update("UPDATE biz_re_unit SET price_version=price_version+1,total_price=2000000 WHERE id=?", link.rooms().getFirst().id());
        var updated = guest.page(link.token());
        assertThat(updated.changed()).isTrue();
        assertThat(updated.body()).isEmpty();
        assertThat(updated.rooms().getFirst().price()).isEqualByComparingTo("2000000");
        assertThat(guest.selection(link.profile())).hasSize(1);
        try (var ignored = as(link.tenant(), link.advisor(), ADVISOR)) {
            assertThatThrownBy(() -> studio.publish(work(link.rooms()))).isInstanceOf(BizException.class);
            assertThat(studio.works()).singleElement().satisfies(w -> {
                assertThat(w.opens()).isOne();
                assertThat(w.comparisons()).isOne();
            });
            studio.withdraw(link.id());
            assertThat(studio.works().getFirst().active()).isFalse();
            assertThatThrownBy(() -> studio.withdraw(link.id())).isInstanceOf(BizException.class);
        }
        assertThatThrownBy(() -> guest.page(link.token())).isInstanceOf(BizException.class);
        assertThat(guest.selection(link.profile())).isEmpty();
    }

    private <T> List<T> race(int count, Callable<T> task) throws Exception {
        var barrier = new CountDownLatch(count);
        var tasks = new ArrayList<Future<T>>();
        var results = new ArrayList<T>();
        try (var pool = Executors.newFixedThreadPool(count)) {
            for (int i = 0; i < count; i++) {
                tasks.add(pool.submit(() -> {
                    barrier.countDown();
                    assertThat(barrier.await(15, TimeUnit.SECONDS)).isTrue();
                    return task.call();
                }));
            }
            for (var result : tasks) results.add(result.get(45, TimeUnit.SECONDS));
        }
        return results;
    }

    @Test void concurrentReplaysClaimOnceAndCreditOnlyTheFirstSource() throws Exception {
        var first = seed(9102);
        long t = first.tenant(), advisor = first.advisor();
        var second = publish(t, advisor+1);
        var request = inquiry(key(), "13900001002");
        assertThat(race(4, () -> guest.inquire(first.token(), request))).containsOnly(true);
        assertThatThrownBy(() -> guest.inquire(second.token(), request)).isInstanceOf(BizException.class);
        assertThatThrownBy(() -> guest.inquire(first.token(), inquiry(request.requestKey(), "13900001009")))
                .isInstanceOf(BizException.class);
        guest.inquire(second.token(), inquiry(key(), request.mobile()));
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_studio_request WHERE tenant_id=?", Integer.class, t)).isEqualTo(2);
        long id;
        try (var ignored = as(t, advisor, ADVISOR)) {
            assertThat(inbox.pending()).isOne();
            var rows = inbox.inbox();
            assertThat(rows).hasSize(1);
            id = rows.getFirst().id();
            assertThat(rows.getFirst().name()).isEmpty();
            assertThat(rows.getFirst().question()).isEmpty();
            assertThat(rows.getFirst().budget()).isNull();
            assertThat(rows.getFirst().opportunityId()).isNull();
            assertThat(studio.works().getFirst().requests()).isOne();
        }
        try (var ignored = as(t, advisor+1, ADVISOR)) {
            assertThat(inbox.pending()).isZero();
            assertThat(inbox.inbox()).isEmpty();
            assertThatThrownBy(() -> inbox.claim(id)).isInstanceOf(BizException.class);
            assertThatThrownBy(() -> studio.withdraw(first.id())).isInstanceOf(BizException.class);
        }
        try (var ignored = as(t, advisor, ADVISOR.subList(0,3))) {
            assertThatThrownBy(() -> inbox.claim(id)).isInstanceOf(BizException.class);
        }
        var receipts = race(4, () -> {
            try (var ignored = as(t, advisor, ADVISOR)) {
                return inbox.claim(id);
            }
        });
        var created = receipts.getFirst();
        assertThat(created.state()).isEqualTo("CREATED");
        assertThat(created.opportunityId()).isNotNull();
        assertThat(receipts).containsOnly(created);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_opportunity WHERE tenant_id=?", Integer.class, t)).isOne();
        assertThat(db.queryForObject("SELECT COUNT(*) FROM crm_customer WHERE tenant_id=?", Integer.class, t)).isOne();
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_studio_request WHERE tenant_id=? AND mobile_cipher IS NULL",
                Integer.class, t)).isEqualTo(2);
        try (var ignored = as(t, advisor, ADVISOR)) {
            assertThat(inbox.pending()).isZero();
            assertThat(inbox.inbox()).extracting(RealEstateStudioInbox.Row::state).containsExactly("LINKED","CREATED");
            assertThat(inbox.inbox()).allSatisfy(row -> {
                assertThat(row.opportunityId()).isEqualTo(created.opportunityId());
                assertThat(row.name()).isEqualTo(request.name());
                assertThat(row.budget()).isEqualByComparingTo(request.budget());
                assertThat(row.question()).isEqualTo(request.question());
            });
            assertThat(studio.works().getFirst().acquired()).isOne();
        }
        try (var ignored = as(t, advisor+1, ADVISOR)) {
            var work = studio.works().getFirst();
            assertThat(work.requests()).isOne();
            assertThat(work.acquired()).isZero();
        }
        db.update("UPDATE biz_re_opportunity SET owner_user_id=? WHERE tenant_id=? AND id=?", advisor+1,t,created.opportunityId());
        try (var ignored = as(t, advisor, ADVISOR)) {
            assertThat(inbox.inbox()).allSatisfy(row -> {
                assertThat(row.opportunityId()).isNull();
                assertThat(row.name()).isEmpty();
                assertThat(row.budget()).isNull();
                assertThat(row.question()).isEmpty();
            });
            assertThatThrownBy(() -> inbox.claim(id)).isInstanceOf(BizException.class);
        }
        guest.inquire(first.token(), inquiry(key(), request.mobile()));
        try (var ignored = as(t, advisor+1, ADVISOR)) {
            assertThat(inbox.pending()).isOne();
            assertThat(inbox.claim(inbox.inbox().getFirst().id())).isEqualTo(new Receipt("LINKED", created.opportunityId()));
        }
    }

    @Test void crossTenantSubmissionAndPostWithdrawalCancellation() {
        var a = seed(9103);
        var b = seed(9104);
        var request = inquiry(key(), "13900001003");
        try (var ignored = as(b.tenant(), b.advisor(), ADVISOR)) {
            assertThat(guest.inquire(a.token(), request)).isTrue();
            assertThat(TenantAccessContextHolder.requiredTenantId()).isEqualTo(b.tenant());
            assertThat(inbox.inbox()).isEmpty();
            assertThat(inbox.pending()).isZero();
            assertThatThrownBy(() -> studio.withdraw(a.id())).isInstanceOf(BizException.class);
            assertThatThrownBy(() -> guest.cancel(b.token(), request.requestKey())).isInstanceOf(BizException.class);
        }
        guest.inquire(b.token(), request);
        long id;
        try (var ignored = as(a.tenant(), a.advisor(), ADVISOR)) {
            id = inbox.inbox().getFirst().id();
            studio.withdraw(a.id());
            studio.save(new Profile("已停用", "", false));
        }
        try (var ignored = as(b.tenant(), b.advisor(), ADVISOR)) {
            assertThatThrownBy(() -> inbox.claim(id)).isInstanceOf(BizException.class);
            assertThat(inbox.pending()).isOne();
        }
        assertThatThrownBy(() -> guest.inquire(a.token(), request)).isInstanceOf(BizException.class);
        assertThat(guest.cancel(a.token(), request.requestKey())).isTrue();
        assertThatThrownBy(() -> guest.cancel(a.token(), request.requestKey())).isInstanceOf(BizException.class);
        assertThat(db.queryForObject("""
                SELECT COUNT(*) FROM biz_re_studio_request WHERE tenant_id=? AND id=? AND state='CANCELLED'
                  AND mobile_cipher IS NULL AND salutation='' AND question='' AND budget_max IS NULL
                """, Integer.class, a.tenant(), id)).isOne();
        try (var ignored = as(a.tenant(), a.advisor(), ADVISOR)) {
            assertThat(inbox.inbox()).isEmpty();
            assertThatThrownBy(() -> inbox.claim(id)).isInstanceOf(BizException.class);
            assertThat(studio.works().getFirst().requests()).isZero();
        }
        try (var ignored = as(b.tenant(), b.advisor(), ADVISOR)) {
            assertThat(inbox.pending()).isOne();
            assertThat(studio.works().getFirst().requests()).isOne();
        }
    }

    @Test void publicAccessEndsWithThePositionOrDepartment() {
        var link=seed(9162);
        long t=link.tenant(), u=link.advisor();
        db.update("INSERT INTO iam_department(id,tenant_id,dept_code,dept_name) VALUES(?,?,'branch','门店')",u,t);
        db.update("INSERT INTO iam_position(id,tenant_id,position_code,position_name) VALUES(?,?,'sales','顾问')",u,t);
        db.update("INSERT INTO iam_employee(id,tenant_id,employee_no,employee_name,employee_status,dept_id,position_id) VALUES(?,?,'A','顾问','ACTIVE',?,?)",u,t,u,u);
        db.update("UPDATE iam_user SET employee_id=? WHERE tenant_id=? AND id=?",u,t,u);
        assertThat(guest.page(link.token()).rooms()).isNotEmpty();
        db.update("UPDATE iam_position SET status='DISABLED' WHERE tenant_id=?",t);
        assertThatThrownBy(()->guest.page(link.token())).isInstanceOf(BizException.class);
        assertThatThrownBy(()->guest.inquire(link.token(),inquiry(key(),"13900001005"))).isInstanceOf(BizException.class);
        db.update("UPDATE iam_position SET status='ENABLED' WHERE tenant_id=?",t);
        db.update("UPDATE iam_department SET status='DISABLED' WHERE tenant_id=?",t);
        assertThatThrownBy(()->guest.page(link.profile())).isInstanceOf(BizException.class);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_studio_request WHERE tenant_id=?",Integer.class,t)).isZero();
    }

    @Test void revokedOrForeignGrantsCannotKeepAnOldLinkOpen() {
        var link = seed(9105);
        var other = seed(9106);
        long t = link.tenant();
        assertThat(guest.page(link.token()).rooms()).hasSize(2);
        db.update("UPDATE iam_role_api SET api_resource_id=? WHERE tenant_id=? AND api_resource_id=?",
                other.advisor()+2, t, link.advisor()+2);
        assertThatThrownBy(() -> guest.page(link.token())).isInstanceOf(BizException.class);
        db.update("UPDATE iam_role_api SET api_resource_id=? WHERE tenant_id=? AND api_resource_id=?",
                link.advisor()+2, t, other.advisor()+2);
        assertThat(guest.page(link.token()).rooms()).hasSize(2);
        db.update("UPDATE iam_user_role SET expire_at=NOW() WHERE tenant_id=?", t);
        assertThatThrownBy(() -> guest.inquire(link.token(), inquiry(key(), "13900001005"))).isInstanceOf(BizException.class);
        db.update("UPDATE iam_user_role SET expire_at=NULL WHERE tenant_id=?", t);
        db.update("UPDATE iam_user SET status='DISABLED' WHERE tenant_id=?", t);
        assertThatThrownBy(() -> guest.page(link.profile())).isInstanceOf(BizException.class);
        db.update("UPDATE iam_user SET status='ENABLED' WHERE tenant_id=?", t);
        db.update("UPDATE plat_tenant_app SET status='DISABLED' WHERE tenant_id=?", t);
        assertThatThrownBy(() -> guest.page(link.token())).isInstanceOf(BizException.class);
        db.update("UPDATE plat_tenant_app SET status='ENABLED' WHERE tenant_id=?", t);
        assertThat(guest.page(link.token()).rooms()).hasSize(2);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_studio_request WHERE tenant_id=?", Integer.class,t)).isZero();
    }

    @Test void rolledBackClaimCanRetryAndContactBanCannotBeOverridden() {
        var link = seed(9107);
        long t = link.tenant();
        var request = new Inquiry(key(), "顾客", "13900001007", "帮我选房", "上午", "A", null, null, true);
        guest.inquire(link.token(), request);
        try (var ignored = as(t, link.advisor(), ADVISOR)) {
            long id = inbox.inbox().getFirst().id();
            var transaction = new TransactionTemplate(transactions);
            transaction.setIsolationLevel(TransactionTemplate.ISOLATION_READ_COMMITTED);
            transaction.executeWithoutResult(status -> {
                assertThat(inbox.claim(id).state()).isEqualTo("CREATED");
                status.setRollbackOnly();
            });
            assertThat(inbox.pending()).isOne();
            assertThat(db.queryForObject("SELECT COUNT(*) FROM crm_customer WHERE tenant_id=?", Integer.class, t)).isZero();
            assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_opportunity WHERE tenant_id=?", Integer.class, t)).isZero();
            var created = inbox.claim(id);
            assertThat(created.state()).isEqualTo("CREATED");
            assertThat(inbox.inbox().getFirst().budget()).isNull();
            assertThat(inbox.inbox().getFirst().question()).isEmpty();
            db.update("UPDATE biz_re_family_member SET dnd_enabled=1 WHERE tenant_id=? AND opportunity_id=?", t, created.opportunityId());
            assertThatThrownBy(() -> inbox.claim(id)).isInstanceOf(BizException.class);
        }
        guest.inquire(link.token(), inquiry(key(), request.mobile()));
        try (var ignored = as(t, link.advisor(), ADVISOR)) {
            var pending = inbox.inbox().getFirst();
            assertThat(inbox.claim(pending.id())).isEqualTo(new Receipt("PROTECTED", null));
            assertThat(inbox.inbox().getFirst().name()).isEmpty();
            assertThat(inbox.inbox().getFirst().question()).isEmpty();
            assertThat(inbox.inbox().getFirst().budget()).isNull();
        }
        db.update("UPDATE biz_re_opportunity SET in_pool=1 WHERE tenant_id=?", t);
        guest.inquire(link.token(), inquiry(key(), request.mobile()));
        assertThat(db.queryForObject("""
                SELECT COUNT(*) FROM biz_re_studio_request WHERE tenant_id=? AND state='PROTECTED'
                AND mobile_cipher IS NULL AND salutation='' AND question='' AND budget_max IS NULL
                """, Integer.class, t)).isEqualTo(2);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_opportunity WHERE tenant_id=?", Integer.class, t)).isOne();
    }

    @Test void competingPhonesCannotReuseARequestKey() throws Exception {
        var link = seed(9108);
        var key = key();
        var sequence = new AtomicInteger();
        var result = race(4, () -> {
            try {
                return guest.inquire(link.token(), inquiry(key, "1390000101"+sequence.incrementAndGet()));
            } catch (BizException rejected) {
                assertThat(rejected.getCode()).isEqualTo("RE_STUDIO_INVALID");
                return false;
            }
        });
        assertThat(result).containsExactlyInAnyOrder(true, false, false, false);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_studio_request WHERE tenant_id=?", Integer.class,
                link.tenant())).isOne();
    }

    @Test void concurrentReplaysOfCompetingPhonesStayInsideEachTenant() throws Exception {
        var stores = List.of(seed(9115), seed(9116));
        String sharedKey = key();
        var sequence = new AtomicInteger();
        record Attempt(long tenant, int phone, boolean accepted) {}
        var results = race(8, () -> {
            int index = sequence.getAndIncrement();
            var store = stores.get(index % 2);
            int phone = (index / 2) % 2;
            try {
                boolean accepted = guest.inquire(store.token(),inquiry(sharedKey,"1390000110"+phone));
                return new Attempt(store.tenant(),phone,accepted);
            } catch (BizException rejected) {
                assertThat(rejected.getCode()).isEqualTo("RE_STUDIO_INVALID");
                assertThat(rejected.getMessage()).contains("原申请已经变更");
                return new Attempt(store.tenant(),phone,false);
            }
        });
        for (var store : stores) {
            var attempts = results.stream().filter(r -> r.tenant()==store.tenant()).toList();
            assertThat(attempts).hasSize(4);
            assertThat(attempts).filteredOn(Attempt::accepted).hasSize(2);
            assertThat(attempts.stream().filter(Attempt::accepted).map(Attempt::phone).distinct()).hasSize(1);
            assertThat(db.queryForObject("""
                    SELECT COUNT(*) FROM biz_re_studio_request WHERE tenant_id=? AND request_key=?
                    AND advisor_id=? AND publication_id=? AND state='PENDING'
                    """,Integer.class,store.tenant(),sharedKey,store.advisor(),store.id())).isOne();
            assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_studio_phone_gate WHERE tenant_id=?",
                    Integer.class,store.tenant())).isOne();
        }
        guest.cancel(stores.getFirst().token(),sharedKey);
        assertThat(db.queryForObject("SELECT state FROM biz_re_studio_request WHERE tenant_id=? AND request_key=?",
                String.class,stores.getLast().tenant(),sharedKey)).isEqualTo("PENDING");
    }

    @Test void retryOnlyConfirmedStandaloneRollbacksAndPropagateOtherFailures() {
        var link = seed(9117);
        // A nontransactional test counter records failed attempts too. Trigger a translated InnoDB deadlock
        // after the phone gate write, so a partial retry or missed rollback leaves observable extra state.
        db.execute("CREATE TABLE studio_retry_probe (attempts INT, fail_until INT, other_error INT) ENGINE=MEMORY");
        db.update("INSERT INTO studio_retry_probe VALUES (0,1,0)");
        db.execute("""
                CREATE TRIGGER studio_retry_probe_trigger BEFORE INSERT ON biz_re_studio_request FOR EACH ROW
                BEGIN
                    IF NEW.tenant_id=9117 THEN
                        UPDATE studio_retry_probe SET attempts=attempts+1;
                        IF (SELECT other_error FROM studio_retry_probe)=1 THEN
                            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fixture failure';
                        ELSEIF (SELECT attempts<=fail_until FROM studio_retry_probe) THEN
                            SIGNAL SQLSTATE '40001' SET MYSQL_ERRNO=1213, MESSAGE_TEXT='fixture deadlock';
                        END IF;
                    END IF;
                END
                """);
        try {
            var request = inquiry(key(),"13900001111");
            assertThat(guest.inquire(link.token(),request)).isTrue();
            assertThat(db.queryForObject("SELECT attempts FROM studio_retry_probe",Integer.class)).isEqualTo(2);
            assertThat(guest.inquire(link.token(),request)).isTrue();
            assertThat(db.queryForObject("SELECT attempts FROM studio_retry_probe",Integer.class)).isEqualTo(2);
            db.update("UPDATE studio_retry_probe SET attempts=0,fail_until=20");
            assertThatThrownBy(() -> guest.inquire(link.token(),inquiry(key(),"13900001112")))
                    .isInstanceOf(PessimisticLockingFailureException.class);
            assertThat(db.queryForObject("SELECT attempts FROM studio_retry_probe",Integer.class)).isEqualTo(3);
            db.update("UPDATE studio_retry_probe SET attempts=0");
            var outer = new TransactionTemplate(transactions);
            assertThatThrownBy(() -> outer.execute(status -> guest.inquire(link.token(),inquiry(key(),"13900001113"))))
                    .isInstanceOf(PessimisticLockingFailureException.class);
            assertThat(db.queryForObject("SELECT attempts FROM studio_retry_probe",Integer.class)).isOne();
            db.update("UPDATE studio_retry_probe SET attempts=0,other_error=1");
            assertThatThrownBy(() -> guest.inquire(link.token(),inquiry(key(),"13900001114")))
                    .isInstanceOf(DataAccessException.class).hasMessageContaining("fixture failure");
            assertThat(db.queryForObject("SELECT attempts FROM studio_retry_probe",Integer.class)).isOne();
            assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_studio_request WHERE tenant_id=9117",Integer.class)).isOne();
            assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_studio_phone_gate WHERE tenant_id=9117",Integer.class)).isOne();
        } finally {
            db.execute("DROP TRIGGER studio_retry_probe_trigger");
            db.execute("DROP TABLE studio_retry_probe");
        }
    }

    @Test void newestSnapshotWinsAndStatsUseOnlyPostInquiryActions() {
        var link = seed(9109);
        long t = link.tenant(), user = link.advisor();
        String latest;
        try (var ignored = as(t, user, ADVISOR)) {
            latest = studio.publish(work(link.rooms().reversed()));
        }
        assertThat(guest.selection(link.profile())).extracting(RealEstatePublicStudio.Published::token)
                .containsExactly(latest, latest);
        guest.inquire(link.token(), inquiry(key(), "13900001009"));
        try (var ignored = as(t, user, ADVISOR)) {
            long opp = inbox.claim(inbox.inbox().getFirst().id()).opportunityId();
            db.update("""
                    INSERT INTO biz_re_follow_up(tenant_id,opportunity_id,occurred_at,recorded_at,operator_user_id,channel,quote_or_summary)
                    VALUES(?,?,NOW(),NOW(),?,'NOTE_ONLY','记录'),(?,?,DATE_SUB(NOW(), INTERVAL 1 DAY),NOW(),?,'PHONE','较早记录')
                    """, t,opp,user,t,opp,user);
            assertThat(studio.works().getLast().contacted()).isZero();
            db.update("UPDATE biz_re_follow_up SET channel='PHONE' WHERE tenant_id=? AND channel='NOTE_ONLY'", t);
            db.update("""
                    INSERT INTO biz_re_visit_appointment(tenant_id,chain_id,opportunity_id,owner_user_id,host_user_id,
                        scheduled_start_at,scheduled_end_at,actual_end_at,status)
                    VALUES(?,1,?,?,?,NOW(),NOW(),NOW(),'COMPLETED')
                    """, t,opp,user,user);
            db.update("""
                    INSERT INTO biz_re_order(tenant_id,order_no,opportunity_id,project_id,unit_id,quote_id,owner_user_id,
                        sale_mode,buyer_info_json,payment_method,agreed_total_price,order_status,signed_at)
                    VALUES(?,'studio-order',?,?,?,?,?,'SELF_MANAGED','[]','ALL_CASH',1000000,'SIGNED',NOW())
                    """, t,opp,t,user,1,user);
            var works = studio.works();
            assertThat(works.getFirst().requests()).isZero();
            var credited = works.getLast();
            assertThat(credited.token()).isEqualTo(link.token());
            assertThat(credited.requests()).isOne();
            assertThat(credited.acquired()).isOne();
            assertThat(credited.contacted()).isOne();
            assertThat(credited.visited()).isOne();
            assertThat(credited.signed()).isOne();
        }
    }

    private String pricedWork(Links link) {
        try (var ignored = as(link.tenant(), link.advisor(), ADVISOR)) {
            return studio.publish(new Publish("总价100万可选", "100万方案，顾问已核验", "朋友圈", "总价与空间",
                    studio.inventory(null), true));
        }
    }

    private void assertPublicCopyInvalidated(Links link, String token) {
        var work = guest.page(token);
        assertThat(work.changed()).isTrue();
        assertThat(work.title()).isEqualTo("房源信息有更新");
        assertThat(work.body()).isEmpty();
        assertThat(guest.page(link.profile()).cards()).filteredOn(card -> card.token().equals(token))
                .extracting(RealEstatePublicStudio.Card::title).containsExactly(work.title());
    }

    @Test void priceChangeInvalidatesTheWholePublicationIncludingPollAndStoreTitles() {
        var link = seed(9110);
        db.update("""
                INSERT INTO biz_re_unit(id,tenant_id,project_id,building_code,room_no,unit_label,total_price,last_verified_at)
                VALUES(?,?,?,'1','102','1-102',1100000,NOW())
                """, link.advisor()+2,link.tenant(),link.tenant());
        String token = pricedWork(link);
        String poll = guest.poll(token,"AB");
        assertThat(guest.page(link.profile()).cards().getFirst().title()).isEqualTo("总价100万可选");
        assertThat(guest.page(token).body()).isEqualTo("100万方案，顾问已核验");
        // The poll references A and B, but its title belongs to the entire publication including C.
        db.update("UPDATE biz_re_unit SET total_price=1200000,price_version=price_version+1 WHERE id=?", link.advisor());
        assertPublicCopyInvalidated(link, token);
        var ballot = guest.page(poll);
        assertThat(ballot.changed()).isTrue();
        assertThat(ballot.title()).isEqualTo("房源信息有更新");
        assertThat(ballot.body()).isEmpty();
        assertThat(ballot.rooms()).hasSize(2);
        assertThat(guest.page(token).rooms()).extracting(RealEstatePublicStudio.Option::price)
                .noneMatch(p -> p.compareTo(new BigDecimal("1000000"))==0);
    }

    @Test void projectPauseAndUnitRemovalSuppressOnlyAffectedCopy() {
        var link = seed(9111);
        String priced = pricedWork(link);
        String other;
        try (var ignored = as(link.tenant(), link.advisor(), ADVISOR)) {
            other = studio.publish(new Publish("另一套", "核验记录", "朋友圈", "总价与空间",
                    List.of(link.rooms().getFirst()), true));
        }
        db.update("UPDATE biz_re_project SET sale_status='PAUSED' WHERE tenant_id=?", link.tenant());
        assertPublicCopyInvalidated(link, priced);
        assertPublicCopyInvalidated(link, other);
        assertThat(guest.page(priced).rooms()).isEmpty();
        assertThat(guest.selection(link.profile())).isEmpty();
        db.update("UPDATE biz_re_project SET sale_status='ON_SALE' WHERE tenant_id=?", link.tenant());
        db.update("UPDATE biz_re_unit SET deleted=1 WHERE id=?", link.rooms().getLast().id());
        assertPublicCopyInvalidated(link, priced);
        assertThat(guest.page(priced).rooms()).hasSize(1);
        assertThat(guest.page(link.profile()).cards().getFirst().title()).isEqualTo("另一套");
        assertThat(guest.page(other).body()).isEqualTo("核验记录");
    }

    private void assertHandoffOnly(Links publisher, Inquiry request) {
        assertThat(guest.inquire(publisher.token(), request)).isTrue();
        assertThat(guest.inquire(publisher.token(), request)).isTrue();
        try (var ignored = as(publisher.tenant(), publisher.advisor(), ADVISOR)) {
            assertThat(inbox.pending()).isZero();
            var rows = inbox.inbox();
            assertThat(rows).hasSize(1);
            var row = rows.getFirst();
            assertThat(row.state()).isEqualTo("PROTECTED");
            assertThat(row.selection()).contains("待授权交接");
            assertThat(inbox.claim(row.id())).isEqualTo(new Receipt("PROTECTED", null));
        }
        assertThat(db.queryForObject("""
                SELECT COUNT(*) FROM biz_re_studio_request WHERE tenant_id=? AND advisor_id=? AND request_key=?
                  AND state='PROTECTED' AND mobile_cipher IS NULL AND opportunity_id IS NULL
                  AND salutation='' AND question='' AND budget_max IS NULL AND new_customer=0
                  AND purpose!='帮我选房' AND contact_slot!='下午' AND selection NOT LIKE '%江岸%'
                """, Integer.class, publisher.tenant(),publisher.advisor(),request.requestKey())).isOne();
    }

    @Test void disabledOpportunityOwnerDoesNotReceiveOrDiscloseNewInquiries() {
        var link = seed(9112);
        var publisher = publish(link.tenant(), link.advisor()+1);
        String phone = "13900001012";
        guest.inquire(link.token(), inquiry(key(),phone));
        long opp;
        try (var ignored = as(link.tenant(),link.advisor(),ADVISOR)) {
            opp = inbox.claim(inbox.inbox().getFirst().id()).opportunityId();
        }
        db.update("UPDATE iam_user SET status='DISABLED' WHERE id=?", link.advisor());
        assertHandoffOnly(publisher, inquiry(key(),phone));
        assertThat(db.queryForObject("SELECT owner_user_id FROM biz_re_opportunity WHERE tenant_id=? AND id=?",
                Long.class, link.tenant(),opp)).isEqualTo(link.advisor());
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_studio_request WHERE tenant_id=? AND advisor_id=? AND state='CREATED'",
                Integer.class, link.tenant(),link.advisor())).isOne();
    }

    @Test void departedFirstAdvisorKeepsHistoryWithoutReceivingFreshCustomerDetails() {
        var link = seed(9113);
        var publisher = publish(link.tenant(), link.advisor()+1);
        String phone = "13900001013";
        var original = inquiry(key(),phone);
        guest.inquire(link.token(),original);
        db.update("""
                INSERT INTO iam_employee(id,tenant_id,employee_no,employee_name,employee_status)
                VALUES(?,?,'former','前顾问','RESIGNED')
                """, link.advisor(),link.tenant());
        db.update("UPDATE iam_user SET employee_id=? WHERE id=?", link.advisor(),link.advisor());
        assertHandoffOnly(publisher, inquiry(key(),phone));
        assertThatThrownBy(() -> guest.page(link.token())).isInstanceOf(BizException.class);
        long originalId = db.queryForObject("""
                SELECT id FROM biz_re_studio_request WHERE tenant_id=? AND advisor_id=? AND request_key=?
                  AND state='PENDING' AND mobile_cipher IS NOT NULL
                """, Long.class, link.tenant(),link.advisor(),original.requestKey());
        try (var ignored = as(link.tenant(),link.advisor(),ADVISOR)) {
            assertThatThrownBy(() -> inbox.claim(originalId)).isInstanceOf(BizException.class);
        }
        assertThat(guest.cancel(link.token(),original.requestKey())).isTrue();
    }

    @Test void regularShareRevalidatesAudienceAndCurrentShareRightsOnReadAndWrite() {
        var link=seed(9251);
        var roles=shareWithoutTrade(link);
        var draft=plan(link);
        String token;
        long opp;
        try (var ignored=as(link.tenant(),link.advisor(),roles)) {
            opp=newOpportunity("13900009251");
            var saved=selection.save(opp,draft.plan());
            token=cards.createPublicShare(new PublicShareCreateRequest(opp,saved.shortlist(),"9251",null)).shareToken();
        }
        var feedback=new PublicShareGuestFeedbackRequest("9251","ADVISOR_ONLY","{\"note\":\"想比较通勤\"}",false);
        assertThat(cards.viewGuestShare(token,"9251")).isNotNull();
        db.update("UPDATE plat_tenant SET status='TRIAL',expire_at=DATE_SUB(NOW(),INTERVAL 1 DAY) WHERE id=?",link.tenant());
        assertThatThrownBy(()->cards.viewGuestShare(token,"9251")).isInstanceOf(BizException.class);
        db.update("UPDATE plat_tenant SET expire_at=DATE_ADD(NOW(),INTERVAL 1 DAY) WHERE id=?",link.tenant());
        assertThat(cards.viewGuestShare(token,"9251")).isNotNull();
        String before=db.queryForObject("SELECT visibility_scope FROM biz_re_opportunity WHERE id=?",String.class,opp);
        db.update("UPDATE biz_re_opportunity SET visibility_scope='SUMMARY_ONLY' WHERE id=?",opp);
        assertThatThrownBy(()->cards.viewGuestShare(token,"9251")).isInstanceOf(BizException.class);
        assertThatThrownBy(()->cards.submitGuestFeedback(token,feedback,FIRST_DEVICE)).isInstanceOf(BizException.class);
        db.update("UPDATE biz_re_opportunity SET visibility_scope=? WHERE id=?",before,opp);
        assertThat(cards.viewGuestShare(token,"9251")).isNotNull();
        db.update("UPDATE iam_api_resource SET deleted=1 WHERE tenant_id=? AND resource_code='biz_real_estate:share'",link.tenant());
        assertThatThrownBy(()->cards.viewGuestShare(token,"9251")).isInstanceOf(BizException.class);
        assertThatThrownBy(()->cards.submitGuestFeedback(token,feedback,FIRST_DEVICE)).isInstanceOf(BizException.class);
    }

    @Test void guestQuestionsUseLiveInventoryWithoutSendingAnyDataToModels(
            @Autowired com.saasbasics.platform.modules.real_estate.controller.RealEstatePublicShareController publicShares) {
        var link = seed(9160);
        var roles = shareWithoutTrade(link);
        var draft = plan(link);
        String token;
        long id;
        try (var ignored = as(link.tenant(), link.advisor(), roles)) {
            var opportunity = newOpportunity("13900009160");
            var plan = selection.save(opportunity, draft.plan());
            var grant = cards.createPublicShare(new PublicShareCreateRequest(opportunity,plan.shortlist(),"9160",null,
                    false,"WECHAT",1,draft.prices()));
            token = grant.shareToken();
            id = grant.id();
        }
        var request = new com.saasbasics.platform.modules.real_estate.dto.ReAiEmpowermentDtos.PublicAdvisorRequest(
                "9160", "各套房的总价是多少？");
        var response = new org.springframework.mock.web.MockHttpServletResponse();
        var result = publicShares.askPublicAdvisor(token, request, response).data();
        assertThat(result.aiSource()).isEqualTo("LOCAL_FACTS");
        assertThat(response.getHeader("Cache-Control")).isEqualTo("no-store");
        assertThat(result.citedFacts()).containsExactly("江岸 " + link.rooms().getFirst().label() + " · CNY "
                + link.rooms().getFirst().price().stripTrailingZeros().toPlainString());
        assertThatThrownBy(() -> publicShares.askPublicAdvisor(token,
                new com.saasbasics.platform.modules.real_estate.dto.ReAiEmpowermentDtos.PublicAdvisorRequest("1111","价格"),
                response)).isInstanceOf(BizException.class);
        db.update("UPDATE biz_re_unit SET total_price=total_price+1 WHERE tenant_id=? AND id=?",
                link.tenant(),link.rooms().getFirst().id());
        assertThatThrownBy(() -> publicShares.askPublicAdvisor(token, request, response)).isInstanceOf(BizException.class);
        try (var ignored = as(link.tenant(), link.advisor(), roles)) {
            assertThat(enterprise.revokeShareGrant(id).revoked()).isTrue();
        }
        assertThatThrownBy(() -> publicShares.askPublicAdvisor(token, request, response))
                .isInstanceOf(BizException.class).hasMessageContaining("撤回");
        verifyNoInteractions(ai);
    }

    @Test void latestLinkAndRevocationSeparatePublisherFromNewOwner(
            @Autowired com.saasbasics.platform.modules.real_estate.service.RealEstateCommercialSuiteService commercial,
            @Autowired com.fasterxml.jackson.databind.ObjectMapper json) {
        var link = seed(9161);
        var other = seed(9178);
        var roles = shareWithoutTrade(link);
        shareWithoutTrade(other);
        var draft = plan(link);
        long opportunity, cardId, regularId;
        String token;
        try (var ignored = as(link.tenant(),link.advisor(),roles)) {
            opportunity = newOpportunity("13900009161");
            var plan = selection.save(opportunity,draft.plan());
            var regular = cards.createPublicShare(new PublicShareCreateRequest(opportunity,plan.shortlist(),"9161",null));
            regularId = regular.id();
            var card = cards.createPublicShare(new PublicShareCreateRequest(opportunity,plan.shortlist(),"9161",null,
                    false,"WECOM",1,draft.prices()));
            cardId = card.id();
            token = card.shareToken();
            var latest = commercial.getLatestActiveShare(opportunity);
            assertThat(latest.shareToken()).isEqualTo(regular.shareToken());
            assertThat(json.valueToTree(latest).size()).isEqualTo(2);
            assertThat(json.valueToTree(latest).has("recipientPhoneLast4")).isFalse();
            db.update("UPDATE biz_re_share_grant SET expires_at=DATE_SUB(NOW(),INTERVAL 1 MINUTE) WHERE id=?",regularId);
            assertThat(commercial.getLatestActiveShare(opportunity)).isNull();
            db.update("UPDATE biz_re_share_grant SET expires_at=DATE_ADD(NOW(),INTERVAL 1 DAY) WHERE id=?",regularId);
            db.update("UPDATE biz_re_opportunity SET in_pool=1 WHERE id=?",opportunity);
            assertThat(commercial.getLatestActiveShare(opportunity)).isNull();
            db.update("UPDATE biz_re_opportunity SET in_pool=0 WHERE id=?",opportunity);
        }
        cards.submitGuestFeedback(token,new PublicShareGuestFeedbackRequest("9161","ADVISOR_ONLY","{\"note\":\"周末看房\"}",true),FIRST_DEVICE);
        try (var ignored = as(link.tenant(),link.advisor(),List.of("biz_real_estate:query"))) {
            assertThatThrownBy(() -> commercial.getLatestActiveShare(opportunity)).isInstanceOf(BizException.class);
            assertThatThrownBy(() -> enterprise.revokeShareGrant(cardId)).isInstanceOf(BizException.class);
        }
        try (var ignored = as(other.tenant(),other.advisor(),roles)) {
            assertThat(commercial.getLatestActiveShare(opportunity)).isNull();
            assertThatThrownBy(() -> enterprise.revokeShareGrant(cardId)).isInstanceOf(BizException.class);
        }
        try (var ignored = as(link.tenant(),link.advisor()+1,roles)) {
            assertThat(commercial.getLatestActiveShare(opportunity)).isNull();
            assertThatThrownBy(() -> enterprise.revokeShareGrant(cardId)).isInstanceOf(BizException.class);
            db.update("UPDATE biz_re_opportunity SET owner_user_id=? WHERE id=?",link.advisor()+1,opportunity);
            assertThat(commercial.getLatestActiveShare(opportunity)).isNull();
            assertThatThrownBy(() -> enterprise.revokeShareGrant(cardId)).isInstanceOf(BizException.class);
            assertThatThrownBy(() -> enterprise.revokeShareGrant(regularId)).isInstanceOf(BizException.class);
        }
        try (var ignored = as(link.tenant(),link.advisor(),roles)) {
            assertThat(commercial.getLatestActiveShare(opportunity)).isNull();
            for (int attempt = 0; attempt < 2; attempt++) {
                assertThat(json.valueToTree(enterprise.revokeShareGrant(cardId)).toString()).isEqualTo("{\"revoked\":true}");
            }
            assertThat(enterprise.revokeShareGrant(regularId).revoked()).isTrue();
            db.update("UPDATE biz_re_opportunity SET owner_user_id=? WHERE id=?",link.advisor(),opportunity);
            assertThat(commercial.getLatestActiveShare(opportunity)).isNull();
        }
        assertThatThrownBy(() -> cards.viewGuestShare(token, "9161"))
                .isInstanceOf(BizException.class).hasMessageContaining("撤回");
    }

    private PublicShareCreateRequest channelCard(Links link, List<String> roles) {
        try (var ignored = as(link.tenant(),link.advisor(),roles)) {
            var draft = plan(link);
            String suffix = Long.toString(link.tenant());
            long id = newOpportunity("1390000" + suffix);
            var saved = selection.save(id,draft.plan());
            return new PublicShareCreateRequest(id,saved.shortlist(),suffix,null,true,"WECHAT",saved.revision(),draft.prices());
        }
    }

    @Test void concurrentImplicitCardRetryUsesOneGrant() throws Exception {
        var link = seed(9271);
        var roles = shareWithoutTrade(link);
        var form = channelCard(link,roles);
        var ids = race(4, () -> {
            try (var ignored = as(link.tenant(),link.advisor(),roles)) {
                return cards.createPublicShare(form).id();
            }
        });
        assertThat(ids.stream().distinct()).hasSize(1);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_share_grant WHERE tenant_id=? AND revoked=0",
                Integer.class,link.tenant())).isOne();
    }

    @Test void firstConsentRequiresAnIssuedReceiptAndSurvivesLostPostHeaders(
            @Autowired RealEstatePublicShareController portal) {
        var link = seed(9272);
        var roles = shareWithoutTrade(link);
        var form = channelCard(link,roles);
        String token;
        try (var ignored = as(link.tenant(),link.advisor(),roles)) {
            token = cards.createPublicShare(form).shareToken();
        }
        var request = new MockHttpServletRequest();
        var failed = new MockHttpServletResponse();
        assertThatThrownBy(() -> portal.viewGuestShare(token,"0000",null,failed)).isInstanceOf(BizException.class);
        assertThat(failed.getCookies()).isEmpty();
        var opened = new MockHttpServletResponse();
        assertThat(portal.viewGuestShare(token,"9272",null,opened).data().units()).hasSize(1);
        var receipt = opened.getCookie("re_family_feedback");
        assertThat(receipt).isNotNull();
        assertThat(receipt.isHttpOnly()).isTrue();
        assertThat(opened.getHeader("Set-Cookie")).contains("SameSite=Strict");
        assertThat(opened.getHeader("Cache-Control")).isEqualTo("no-store");
        var allow = new PublicShareGuestFeedbackRequest("9272","ADVISOR_ONLY","{\"note\":\"请确认采光\"}",true);
        for (String unknown : java.util.Arrays.asList(null,"broken",FIRST_DEVICE)) {
            assertThatThrownBy(() -> portal.submitGuestFeedback(token,allow,unknown,request,new MockHttpServletResponse()))
                    .isInstanceOf(BizException.class).hasMessageContaining("浏览器");
        }
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_share_grant WHERE tenant_id=? AND channel_granted_at IS NOT NULL",
                Integer.class,link.tenant())).isZero();
        String original = receipt.getValue();
        // Drop the complete POST response. The browser only retained its earlier GET cookie.
        portal.submitGuestFeedback(token,allow,original,request,new MockHttpServletResponse());
        String before = db.queryForObject("SELECT member_feedback_json FROM biz_re_share_grant WHERE share_token=?",String.class,token);
        assertThat(before).doesNotContain(original);
        assertThat(portal.viewGuestShare(token,"9272",original,new MockHttpServletResponse()).data().allowChannelFeedback()).isTrue();
        var retry = new MockHttpServletResponse();
        var view = portal.submitGuestFeedback(token,allow,original,request,retry).data();
        assertThat(view.allowChannelFeedback()).isTrue();
        assertThat(view.memberFeedbackJson()).contains("请确认采光").doesNotContain(original);
        assertThat(retry.getCookie("re_family_feedback").getValue()).isEqualTo(original);
        assertThat(db.queryForObject("SELECT member_feedback_json FROM biz_re_share_grant WHERE share_token=?",String.class,token))
                .isEqualTo(before);
        var other = new MockHttpServletResponse();
        assertThat(portal.viewGuestShare(token,"9272",null,other).data().memberFeedbackJson()).isNull();
        String stranger = other.getCookie("re_family_feedback").getValue();
        assertThat(stranger).isNotEqualTo(original);
        var revoke = new RealEstateChannelFeedback.Withdrawal("9272");
        assertThatThrownBy(() -> portal.submitGuestFeedback(token,allow,stranger,request,new MockHttpServletResponse()))
                .isInstanceOf(BizException.class);
        assertThatThrownBy(() -> portal.withdrawChannelConsent(token,revoke,stranger,new MockHttpServletResponse()))
                .isInstanceOf(BizException.class);
        assertThat(portal.withdrawChannelConsent(token,revoke,original,new MockHttpServletResponse()).data().revoked()).isTrue();
        assertThat(portal.withdrawChannelConsent(token,revoke,original,new MockHttpServletResponse()).data().revoked()).isTrue();
        assertThatThrownBy(() -> portal.submitGuestFeedback(token,allow,original,request,new MockHttpServletResponse()))
                .isInstanceOf(BizException.class);
        try (var ignored = as(link.tenant(),link.advisor(),roles)) {
            assertThat(enterprise.listShareGrants(form.opportunityId())).singleElement().satisfies(g ->
                    assertThat(g.canImportFeedback()).isFalse());
            assertThatThrownBy(() -> feedback.record(token,new Input("WECHAT","lost","TEXT","请确认采光",true,true,
                    UUID.randomUUID().toString()))).isInstanceOf(BizException.class);
        }
    }

    @Test void staleInventoryOrExpiredWorkspaceBlocksTheQuoteFeedbackAndImportButNotWithdrawal(
            @Autowired RealEstatePublicShareController portal) {
        var link = seed(9273);
        var roles = shareWithoutTrade(link);
        var form = channelCard(link,roles);
        String token;
        try (var ignored = as(link.tenant(),link.advisor(),roles)) {
            token = cards.createPublicShare(form).shareToken();
        }
        var allow = new PublicShareGuestFeedbackRequest("9273","ADVISOR_ONLY","{}",true);
        cards.submitGuestFeedback(token,allow,FIRST_DEVICE);
        var question = new com.saasbasics.platform.modules.real_estate.dto.ReAiEmpowermentDtos.PublicAdvisorRequest("9273","价格");
        var note = new Input("WECHAT","stale","TEXT","请核实",true,true,UUID.randomUUID().toString());
        for (String change : List.of("total_price=total_price+1","price_version=price_version+1",
                "unit_status='OFF_SHELF'","unit_status='AVAILABLE'")) {
            db.update("UPDATE biz_re_unit SET " + change + " WHERE tenant_id=?",link.tenant());
            if (change.contains("'AVAILABLE'")) {
                db.update("UPDATE plat_tenant SET status='TRIAL',expire_at=DATE_SUB(NOW(),INTERVAL 1 HOUR) WHERE id=?",link.tenant());
            }
            assertThatThrownBy(() -> cards.viewGuestShare(token,"9273",FIRST_DEVICE)).isInstanceOf(BizException.class);
            assertThatThrownBy(() -> cards.submitGuestFeedback(token,allow,FIRST_DEVICE)).isInstanceOf(BizException.class);
            assertThatThrownBy(() -> portal.askPublicAdvisor(token,question,new MockHttpServletResponse())).isInstanceOf(BizException.class);
            try (var ignored = as(link.tenant(),link.advisor(),roles)) {
                assertThatThrownBy(() -> cards.createPublicShare(form)).isInstanceOf(BizException.class);
                assertThatThrownBy(() -> feedback.record(token,note)).isInstanceOf(BizException.class);
                assertThat(enterprise.listShareGrants(form.opportunityId())).singleElement().satisfies(g ->
                        assertThat(g.canImportFeedback()).isFalse());
            }
            if (change.startsWith("total_price")) db.update("UPDATE biz_re_unit SET total_price=total_price-1 WHERE tenant_id=?",link.tenant());
            if (change.startsWith("price_version")) db.update("UPDATE biz_re_unit SET price_version=price_version-1 WHERE tenant_id=?",link.tenant());
        }
        assertThat(feedback.withdraw(token,new RealEstateChannelFeedback.Withdrawal("9273"),FIRST_DEVICE).revoked()).isTrue();
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_channel_feedback WHERE tenant_id=?",Integer.class,link.tenant())).isZero();
    }

    @Test void changingOnlySubmissionTimePreservesAdvisorAnswerWhileChangingTheNoteCreatesANewRequest(
            @Autowired RealEstateAdvisorDesk desk) {
        var link = seed(9274);
        var roles = shareWithoutTrade(link);
        var form = channelCard(link,roles);
        String token;
        try (var ignored = as(link.tenant(),link.advisor(),roles)) {
            token = cards.createPublicShare(form).shareToken();
        }
        var initial = new PublicShareGuestFeedbackRequest("9274","ADVISOR_ONLY",
                "{\"note\":\"采光如何\",\"reactions\":{\"1-100\":\"ASK\"},\"submittedAt\":\"2026-12-27T08:15:00Z\"}",true);
        var replay = new PublicShareGuestFeedbackRequest("9274","ADVISOR_ONLY",
                "{\"submittedAt\":\"2026-12-27T08:16:00Z\",\"reactions\":{\"1-100\":\"ASK\"},\"note\":\"采光如何\"}",true);
        cards.submitGuestFeedback(token,initial,FIRST_DEVICE);
        RealEstateAdvisorDesk.Guest question;
        try (var ignored = as(link.tenant(),link.advisor(),roles)) {
            question = desk.desk(form.opportunityId()).inbox().getFirst();
            var answer = new RealEstateAdvisorDesk.Action(UUID.randomUUID(),"ANSWER",null,"周末可到现场确认",
                    null,question.grant(),UUID.fromString(question.ref()),null,null,null,null,null,null,null,null);
            assertThat(desk.submit(form.opportunityId(),answer)).isTrue();
        }
        assertThat(cards.viewGuestShare(token,"9274",FIRST_DEVICE).notices()).hasSize(1);
        var retried = cards.submitGuestFeedback(token,replay,FIRST_DEVICE);
        assertThat(retried.notices()).singleElement().satisfies(n -> assertThat(n.detail()).isEqualTo("周末可到现场确认"));
        assertThat(cards.viewGuestShare(token,"9274",SECOND_DEVICE).notices()).isEmpty();
        try (var ignored = as(link.tenant(),link.advisor(),roles)) {
            assertThat(desk.desk(form.opportunityId()).inbox()).singleElement().satisfies(now -> {
                assertThat(now.ref()).isEqualTo(question.ref());
                assertThat(now.received()).isEqualTo(question.received());
                assertThat(now.answer()).isEqualTo("周末可到现场确认");
            });
        }
        var updated = new PublicShareGuestFeedbackRequest("9274","ADVISOR_ONLY",
                replay.memberFeedbackJson().replace("采光如何","请问交通情况"),true);
        assertThat(cards.submitGuestFeedback(token,updated,FIRST_DEVICE).notices()).isEmpty();
        try (var ignored = as(link.tenant(),link.advisor(),roles)) {
            assertThat(desk.desk(form.opportunityId()).inbox()).singleElement().satisfies(now -> {
                assertThat(now.ref()).isNotEqualTo(question.ref());
                assertThat(now.answer()).isEmpty();
            });
        }
    }

    @Test void issuanceSeparatesIntentAndWorkspaceAndCannotReplayRevokedOrChangedCards(
            @Autowired RealEstateV13Controller api) throws Exception {
        var link = seed(9275);
        var other = seed(9276);
        var roles = shareWithoutTrade(link);
        var otherRoles = shareWithoutTrade(other);
        var form = channelCard(link,roles);
        var otherForm = channelCard(other,otherRoles);
        String id = UUID.randomUUID().toString();
        var body = form.withRequestId(id);
        var results = race(3, () -> {
            try (var ignored = as(link.tenant(),link.advisor(),roles)) {
                return cards.createPublicShare(body);
            }
        });
        var first = results.getFirst();
        assertThat(results).containsOnly(first);
        try (var ignored = as(other.tenant(),other.advisor(),otherRoles)) {
            assertThat(cards.createPublicShare(otherForm.withRequestId(id)).id()).isNotEqualTo(first.id());
            assertThatThrownBy(() -> cards.createPublicShare(body)).isInstanceOf(BizException.class);
        }
        var update = new PublicShareCreateRequest(form.opportunityId(),form.unitIds(),"9275",null,false,
                form.channel(),form.selectionRevision(),form.prices(),id);
        var scaled = new PublicShareCreateRequest(form.opportunityId(),form.unitIds(),"9275",null,true,
                form.channel(),form.selectionRevision(),Map.of(form.unitIds().getFirst(),
                form.prices().get(form.unitIds().getFirst()).setScale(5)),id);
        try (var ignored = as(link.tenant(),link.advisor(),roles)) {
            assertThat(api.createPublicShare(form,id).data()).isEqualTo(first);
            assertThat(cards.createPublicShare(scaled)).isEqualTo(first);
            assertThatThrownBy(() -> api.createPublicShare(body,key())).isInstanceOf(BizException.class);
            assertThatThrownBy(() -> cards.createPublicShare(update)).isInstanceOf(BizException.class)
                    .hasMessageContaining("其他内容");
            assertThatThrownBy(() -> cards.createPublicShare(form.withRequestId(" "))).isInstanceOf(BizException.class);
            assertThat(cards.createPublicShare(form.withRequestId(key())).id()).isNotEqualTo(first.id());
            assertThat(cards.createPublicShare(update.withRequestId(null)).id()).isNotEqualTo(first.id());
            assertThat(enterprise.revokeShareGrant(first.id()).revoked()).isTrue();
            assertThatThrownBy(() -> cards.createPublicShare(body)).isInstanceOf(BizException.class);
            assertThat(enterprise.listShareGrants(form.opportunityId())).hasSize(3);
        }
    }

    @Test void legacyCardTimestampRoundedToNextSecondCannotMissAnImmediatePriceChange() {
        var link=seed(9279);
        var roles=shareWithoutTrade(link);
        var draft=channelCard(link,roles);
        String token;
        try (var ignored=as(link.tenant(),link.advisor(),roles)) {
            token=cards.createPublicShare(new PublicShareCreateRequest(
                    draft.opportunityId(),draft.unitIds(),"9279",null)).shareToken();
        }
        db.update("""
                UPDATE biz_re_share_grant SET public_stock_hash=NULL,created_at='2026-10-01 10:00:01'
                WHERE share_token=?
                """,token);
        db.update("UPDATE biz_re_unit SET total_price=total_price+1 WHERE tenant_id=?",link.tenant());
        // The original grant was issued at 10:00:00.500000, rounded to 10:00:01.
        assertThat(db.update("""
                UPDATE biz_re_unit_change SET changed_at='2026-10-01 10:00:00.501000'
                WHERE tenant_id=? AND unit_id=?
                """,link.tenant(),draft.unitIds().getFirst())).isPositive();
        assertThatThrownBy(()->cards.viewGuestShare(token,"9279")).isInstanceOf(BizException.class)
                .hasMessageContaining("房态或价格已变动");
    }

    @Test void ordinaryCardRetryCannotRepublishARevokedGrantOrReuseAChangedQuote() {
        var link = seed(9278);
        var roles = shareWithoutTrade(link);
        var draft = channelCard(link,roles);
        var form = new PublicShareCreateRequest(draft.opportunityId(),draft.unitIds(),"9278",null);
        String token;
        String legacy;
        try (var ignored = as(link.tenant(),link.advisor(),roles)) {
            var first = cards.createPublicShare(form);
            assertThat(cards.createPublicShare(form)).isEqualTo(first);
            assertThat(enterprise.revokeShareGrant(first.id()).revoked()).isTrue();
            assertThatThrownBy(() -> cards.createPublicShare(form)).isInstanceOf(BizException.class);
            var next = form.withRequestId(key());
            var fresh = cards.createPublicShare(next);
            assertThat(cards.createPublicShare(next)).isEqualTo(fresh);
            assertThat(fresh.id()).isNotEqualTo(first.id());
            token = fresh.shareToken();
            legacy = cards.createPublicShare(form.withRequestId(key())).shareToken();
        }
        db.update("UPDATE biz_re_share_grant SET public_stock_hash=NULL WHERE share_token=?",legacy);
        assertThat(cards.viewGuestShare(legacy,"9278").units()).isNotEmpty();
        assertThat(cards.viewGuestShare(token,"9278").units()).isNotEmpty();
        var opinion = new PublicShareGuestFeedbackRequest("9278","ADVISOR_ONLY","{\"note\":\"请再核实报价\"}",false);
        for (String change : List.of("total_price=total_price+1","total_price=total_price-1,unit_status='OFF_SHELF'")) {
            db.update("UPDATE biz_re_unit SET " + change + " WHERE tenant_id=?",link.tenant());
            for (var stale : List.of(token,legacy)) {
                assertThatThrownBy(() -> cards.viewGuestShare(stale,"9278")).isInstanceOf(BizException.class);
                assertThatThrownBy(() -> cards.submitGuestFeedback(stale,opinion,FIRST_DEVICE)).isInstanceOf(BizException.class);
                assertThat(db.queryForObject("SELECT member_feedback_json FROM biz_re_share_grant WHERE share_token=?",
                        String.class,stale)).isNull();
            }
        }
    }

    @Test void simultaneousFirstOpensKeepTheConsentingBrowserEvenWhenSecondGetArrivesLate(
            @Autowired RealEstatePublicShareController portal) {
        var link = seed(9277);
        var roles = shareWithoutTrade(link);
        var form = channelCard(link,roles);
        String token, other;
        try (var ignored = as(link.tenant(),link.advisor(),roles)) {
            token = cards.createPublicShare(form).shareToken();
            other = cards.createPublicShare(form.withRequestId(key())).shareToken();
        }
        var request = new MockHttpServletRequest();
        request.setSecure(true);
        var initial = new MockHttpServletResponse();
        var late = new MockHttpServletResponse();
        portal.viewGuestShare(token,"9277",null,request,initial);
        portal.viewGuestShare(token,"9277",null,request,late);
        assertThat(initial.getCookies()).allSatisfy(c -> {
            assertThat(c.isHttpOnly()).isTrue();
            assertThat(c.getSecure()).isTrue();
            assertThat(c.getPath()).isEqualTo("/api/public/real-estate/shares/"+token);
        });
        String first = initial.getCookie("re_family_feedback").getValue();
        String second = late.getCookie("re_family_feedback").getValue();
        assertThat(first).isNotEqualTo(second);
        var allow = new PublicShareGuestFeedbackRequest("9277","ADVISOR_ONLY","{\"note\":\"原浏览器\"}",true);
        assertThatThrownBy(() -> portal.submitGuestFeedback(other,allow,first,request,new MockHttpServletResponse()))
                .isInstanceOf(BizException.class);
        portal.submitGuestFeedback(token,allow,first,request,new MockHttpServletResponse());
        var saved = java.util.Arrays.stream(initial.getCookies()).filter(c -> !c.getName().equals("re_family_feedback"))
                .findFirst().orElseThrow();
        request.setCookies(late.getCookie("re_family_feedback"),saved);
        var reopened = portal.viewGuestShare(token,"9277",second,request,new MockHttpServletResponse()).data();
        assertThat(reopened.allowChannelFeedback()).isTrue();
        assertThat(reopened.memberFeedbackJson()).contains("原浏览器");
        assertThat(portal.submitGuestFeedback(token,allow,second,request,new MockHttpServletResponse()).data()
                .allowChannelFeedback()).isTrue();
        db.update("UPDATE biz_re_share_grant SET expires_at=DATE_SUB(NOW(),INTERVAL 1 DAY) WHERE share_token=?",token);
        var revoke = new RealEstateChannelFeedback.Withdrawal("9277");
        assertThat(portal.withdrawChannelConsent(token,revoke,second,request,new MockHttpServletResponse()).data().revoked()).isTrue();
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_share_grant WHERE tenant_id=? AND channel_revoked_at IS NOT NULL",
                Integer.class,link.tenant())).isOne();
    }

    @Test void onlyOriginalGuestCanWithdrawAfterPriceChangeJobSuspensionOrExpiry(
            @Autowired com.saasbasics.platform.modules.real_estate.controller.RealEstatePublicShareController publicShares,
            @Autowired com.fasterxml.jackson.databind.ObjectMapper json) throws Exception {
        var link = seed(9179);
        long tenant = link.tenant(), advisor = link.advisor();
        var roles = shareWithoutTrade(link);
        var draft = plan(link);
        String priceCard, jobCard, expiredCard;
        try (var ignored = as(tenant,advisor,roles)) {
            long opportunity = newOpportunity("13900009179");
            var plan = selection.save(opportunity,draft.plan());
            var request = new PublicShareCreateRequest(opportunity,plan.shortlist(),"9179",null,
                    false,"WECHAT",1,draft.prices());
            // Separate issues are needed to exercise the three independent withdrawals below.
            priceCard = cards.createPublicShare(request.withRequestId(key())).shareToken();
            jobCard = cards.createPublicShare(request.withRequestId(key())).shareToken();
            expiredCard = cards.createPublicShare(request.withRequestId(key())).shareToken();
        }
        var grant = new PublicShareGuestFeedbackRequest("9179","ADVISOR_ONLY","{\"note\":\"保留本条意见\"}",true);
        cards.submitGuestFeedback(priceCard,grant,FIRST_DEVICE);
        cards.submitGuestFeedback(jobCard,grant,SECOND_DEVICE);
        cards.submitGuestFeedback(expiredCard,grant,SECOND_DEVICE);
        var input = new RealEstateChannelFeedback.Withdrawal("9179");
        var wrong = new RealEstateChannelFeedback.Withdrawal("9170");
        assertThatThrownBy(() -> feedback.withdraw(priceCard,input,null)).isInstanceOf(BizException.class);
        assertThatThrownBy(() -> feedback.withdraw(priceCard,wrong,FIRST_DEVICE)).isInstanceOf(BizException.class);
        assertThatThrownBy(() -> feedback.withdraw(priceCard,input,SECOND_DEVICE)).isInstanceOf(BizException.class);
        assertThatThrownBy(() -> feedback.withdraw(jobCard,input,FIRST_DEVICE)).isInstanceOf(BizException.class);
        try (var ignored = as(tenant,advisor,roles)) {
            for (var card : List.of(priceCard,jobCard,expiredCard)) {
                assertThat(feedback.record(card, new Input("WECHAT",UUID.randomUUID().toString(),"TEXT",
                        "周末看房",true,true,UUID.randomUUID().toString())).duplicate()).isFalse();
            }
        }
        db.update("UPDATE biz_re_unit SET total_price=total_price+10 WHERE tenant_id=?",tenant);
        assertThatThrownBy(() -> cards.viewGuestShare(priceCard,"9179",FIRST_DEVICE)).isInstanceOf(BizException.class);
        var response = new org.springframework.mock.web.MockHttpServletResponse();
        var receipt = publicShares.withdrawChannelConsent(priceCard,input,FIRST_DEVICE,response).data();
        assertThat(json.valueToTree(receipt).toString()).isEqualTo("{\"revoked\":true}");
        assertThat(response.getHeader("Cache-Control")).isEqualTo("no-store");
        var originalTime = db.queryForObject("SELECT channel_revoked_at FROM biz_re_share_grant WHERE share_token=?",
                LocalDateTime.class,priceCard);
        assertThat(originalTime).isNotNull();
        assertThat(feedback.withdraw(priceCard,input,FIRST_DEVICE).revoked()).isTrue();
        assertThat(db.queryForObject("SELECT channel_revoked_at FROM biz_re_share_grant WHERE share_token=?",
                LocalDateTime.class,priceCard)).isEqualTo(originalTime);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_work_plan WHERE tenant_id=? AND status='CANCELLED'",
                Integer.class,tenant)).isOne();
        db.update("UPDATE biz_re_unit SET total_price=total_price-10 WHERE tenant_id=?",tenant);
        assertThat(cards.viewGuestShare(priceCard,"9179",FIRST_DEVICE).allowChannelFeedback()).isFalse();
        assertThat(cards.viewGuestShare(priceCard,"9179",FIRST_DEVICE).memberFeedbackJson()).contains("保留本条意见");
        assertThatThrownBy(() -> cards.submitGuestFeedback(priceCard,grant,FIRST_DEVICE)).isInstanceOf(BizException.class);
        assertThat(cards.viewGuestShare(jobCard,"9179",SECOND_DEVICE).allowChannelFeedback()).isTrue();
        db.update("INSERT INTO iam_position(id,tenant_id,position_code,position_name) VALUES(?,?,'sales','顾问')",advisor,tenant);
        db.update("INSERT INTO iam_employee(id,tenant_id,employee_no,employee_name,employee_status,position_id) VALUES(?,?,'A','顾问','ACTIVE',?)",
                advisor,tenant,advisor);
        db.update("UPDATE iam_user SET employee_id=? WHERE tenant_id=? AND id=?",advisor,tenant,advisor);
        db.update("UPDATE iam_position SET status='DISABLED' WHERE tenant_id=?",tenant);
        assertThatThrownBy(() -> cards.viewGuestShare(jobCard,"9179",SECOND_DEVICE)).isInstanceOf(BizException.class);
        assertThat(race(3,()->feedback.withdraw(jobCard,input,SECOND_DEVICE).revoked())).containsOnly(true);
        db.update("UPDATE iam_position SET status='ENABLED' WHERE tenant_id=?",tenant);
        assertThat(cards.viewGuestShare(jobCard,"9179",SECOND_DEVICE).allowChannelFeedback()).isFalse();
        db.update("UPDATE biz_re_share_grant SET expires_at=DATE_SUB(NOW(),INTERVAL 1 MINUTE) WHERE share_token=?",expiredCard);
        assertThatThrownBy(() -> cards.viewGuestShare(expiredCard,"9179",SECOND_DEVICE)).isInstanceOf(BizException.class);
        assertThat(feedback.withdraw(expiredCard,input,SECOND_DEVICE).revoked()).isTrue();
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_work_plan WHERE tenant_id=? AND status='CANCELLED'",
                Integer.class,tenant)).isEqualTo(3);
        try (var ignored = as(tenant,advisor,roles)) {
            for (var card : List.of(priceCard,jobCard,expiredCard)) {
                assertThatThrownBy(() -> feedback.history(card)).isInstanceOf(BizException.class);
                assertThatThrownBy(() -> feedback.record(card,new Input("WECHAT","new","TEXT","再次补录",
                        true,true,UUID.randomUUID().toString()))).isInstanceOf(BizException.class);
            }
        }
    }
}
