package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.modules.ai.api.WorkspaceAiMeter.Ticket;
import com.saasbasics.platform.modules.real_estate.mapper.ReManagementAiMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReUsageMapper;
import com.saasbasics.platform.modules.real_estate.service.RealEstateUsage.Receipt;
import com.saasbasics.platform.common.auth.WorkspacePublisherGuard;
import java.math.BigDecimal;
import java.time.*;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.net.InetSocketAddress;
import com.sun.net.httpserver.HttpServer;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade.*;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.transaction.PlatformTransactionManager;


import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.SaasBasicsApplication;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import java.util.List;
import java.util.UUID;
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
class RealEstateUsageMySqlTest {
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
    private Space personal(AuthLoginResponse s) { return as(s,()->service.home().workspaces().getFirst()); }
    private AuthLoginResponse change(AuthLoginResponse s,Space w) {
        return as(s,()->service.switchTo(new Switch(w.workspacePublicId(),w.version(),null),"127.0.0.1","workspace-tests"));
    }
    private int count(String query,Object... params) { return db.queryForObject(query,Integer.class,params); }

    @Autowired ReUsageMapper rows;
    @Autowired ReManagementAiMapper grants;
    @Autowired WorkspacePublisherGuard guard;
    @Autowired PlatformTransactionManager tx;
    @Autowired RealEstateUsage usage;

    private RealEstateUsage at(String instant) {
        return new RealEstateUsage(rows,grants,guard,tx,Clock.fixed(Instant.parse(instant),ZoneOffset.UTC));
    }
    private Ticket begin(RealEstateUsage usage,String scene,String request,int units) {
        return usage.begin(AuthContext.requirePrincipal(),scene,request,units,RealEstateUsage.digest(request));
    }
    private Ticket begin(String scene) { return begin(usage,scene,key(),1); }

    @Test void concurrentLastGiftAndLastFreeRequestNeverOverdraw() throws Exception {
        var s=activate("PERSONAL");
        String workspace=personal(s).workspacePublicId();
        as(s,()->{
            for(int i=0;i<29;i++) usage.success(begin("OCR"),"ocr");
            usage.success(begin(usage,"LONG",key(),7200),"speech");
            usage.success(begin(usage,"LONG",key(),4620),"speech");
            return true;
        });
        var principal=auth.resolvePrincipal(s.accessToken());
        for(String kind:List.of("DEEP","OCR")) {
            var start=new CyclicBarrier(20);
            try(var threads=Executors.newFixedThreadPool(20)) {
                var work=new ArrayList<Future<Integer>>();
                for(int i=0;i<20;i++) work.add(threads.submit(()->{
                    start.await(30,TimeUnit.SECONDS);
                    try(var scope=TenantAccessContextHolder.openAuthenticated(principal)) {
                        AuthContext.set(principal);
                        var t=begin(kind);
                        usage.success(t,"test");
                        return 1;
                    } catch(BizException ex) {
                        assertThat(ex.getCode()).isEqualTo("USAGE_LIMIT");
                        return 0;
                    } finally { AuthContext.clear(); }
                }));
                int wins=0;
                for(var result:work) wins+=result.get(60,TimeUnit.SECONDS);
                assertThat(wins).isOne();
            }
        }
        var result=as(s,()->usage.summary(null));
        assertThat(result.workspaceId()).isEqualTo(workspace);
        assertThat(result.giftTicks().remaining()).isZero();
        assertThat(result.giftTicks().used()).isEqualTo(12000);
        assertThat(result.ocr().used()).isEqualTo(30);
        assertThat(result.text().remaining()).isEqualTo(300);
    }

    @Test void monthBoundaryReaperAndLateProof() {
        var user=activate("PERSONAL");
        var workspace=personal(user).workspacePublicId();
        var before=at("2027-01-31T15:59:59Z");
        var after=at("2027-01-31T16:00:15Z");
        var late=at("2027-01-31T16:11:00Z");
        var sent=as(user,()->{
            var p=AuthContext.requirePrincipal();
            before.reserve(p.tenantId(),p.userId(),"TEXT",key(),1,RealEstateUsage.digest("unused"));
            var one=begin(before,"LONG",key(),1);
            after.success(one,"speech");
            after.success(one,"speech");
            before.failure(one);
            var unknown=begin(before,"DEEP",key(),1);
            assertThat(after.summary("2027-01").giftTicks().used()).isOne();
            assertThat(after.summary(null).giftTicks().used()).isZero();
            return unknown;
        });
        late.reap(); late.reap();
        as(user,()->{
            var jan=late.summary("2027-01");
            assertThat(jan.text().remaining()).isEqualTo(300);
            assertThat(jan.giftTicks().pending()).isEqualTo(180);
            assertThatThrownBy(()->late.success(sent,"late")).isInstanceOf(BizException.class);
            return true;
        });
        var op=platform();
        var settled=new Receipt(sent.jobId(),sent.attemptId(),key(),"SETTLED",null);
        var proof=key();
        var released=new Receipt(sent.jobId(),sent.attemptId(),proof,"FAILED",null);
        var extra=as(user,()->{
            var t=begin(before,"DEEP",key(),1);
            before.unknown(t);
            return t;
        });
        as(op,()->{
            assertThatThrownBy(()->late.reconcile(workspace,settled)).isInstanceOf(BizException.class);
            assertThat(late.reconcile(workspace,released)).isTrue();
            assertThat(late.reconcile(workspace,released)).isFalse();
            assertThatThrownBy(()->late.reconcile(workspace,new Receipt(extra.jobId(),extra.attemptId(),
                    proof,"FAILED",null))).isInstanceOf(BizException.class);
            return true;
        });
        assertThat(as(user,()->late.summary("2027-01")).giftTicks().pending()).isEqualTo(180);
        var tomorrow=at("2027-02-01T16:11:00Z");
        tomorrow.reap();
        assertThat(as(user,()->tomorrow.summary("2027-01")).giftTicks().pending()).isZero();
        assertThat(as(user,()->late.summary("2027-01")).giftTicks().remaining()).isEqualTo(11999);
    }

    @Test void supplierBillsDoNotChargeTwiceAndCannotBleedAcrossTenants() {
        var a=activate("PERSONAL");
        var b=activate("PERSONAL");
        String workspace=personal(a).workspacePublicId();
        String other=personal(b).workspacePublicId();
        String request=key();
        var failed=as(a,()->{
            var t=begin(usage,"MEMO",request,1);
            usage.failure(t);
            return t;
        });
        var paid=as(a,()->{
            var t=begin(usage,"MEMO",request,1);
            assertThat(t.jobId()).isEqualTo(failed.jobId());
            assertThat(t.attemptId()).isNotEqualTo(failed.attemptId());
            assertThatThrownBy(()->usage.success(failed,"stale")).isInstanceOf(BizException.class);
            usage.success(t,"local");
            assertThatThrownBy(()->begin(usage,"MEMO",request,1)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->begin(usage,"OCR",request,1)).isInstanceOf(BizException.class);
            return t;
        });
        var cost=new Receipt(failed.jobId(),failed.attemptId(),key(),"COST",new BigDecimal("0.0012315"));
        as(b,()->{
            assertThatThrownBy(()->usage.success(paid,"forged")).isInstanceOf(BizException.class);
            assertThatThrownBy(()->usage.reconcile(workspace,cost)).isInstanceOf(BizException.class);
            assertThat(usage.summary(null).recent()).isEmpty();
            return true;
        });
        as(platform(),()->{
            assertThat(usage.pending(workspace)).hasSize(2);
            assertThatThrownBy(()->usage.reconcile(other,cost)).isInstanceOf(BizException.class);
            assertThat(usage.reconcile(workspace,cost)).isTrue();
            assertThat(usage.reconcile(workspace,cost)).isFalse();
            assertThatThrownBy(()->usage.reconcile(workspace,new Receipt(paid.jobId(),paid.attemptId(),
                    cost.source(),"COST",BigDecimal.ONE))).isInstanceOf(BizException.class);
            assertThat(usage.pending(workspace)).hasSize(1);
            return true;
        });
        var bill=as(a,()->usage.summary(null));
        assertThat(bill.giftTicks().used()).isZero();
        assertThat(bill.memo().used()).isOne();
        assertThat(count("SELECT COUNT(*) FROM plat_estate_usage_event WHERE job_id=? AND state='SETTLED'",paid.jobId())).isOne();
    }

    @Test void sharedSeatsAndScopeRecheckedAtReturn() {
        var account=activate("TEAM");
        var team=personal(account);
        var first=as(account,()->usage.summary(null));
        assertThat(first.ocr().allowance()).isEqualTo(150);
        assertThat(first.giftTicks().allowance()).isEqualTo(30000);
        db.update("UPDATE plat_workspace SET seats=6 WHERE public_id=?",team.workspacePublicId());
        var sent=as(account,()->{
            assertThat(usage.summary(null).giftTicks().allowance()).isEqualTo(36000);
            assertThat(usage.summary(null).text().allowance()).isEqualTo(1800);
            return begin("MEMO");
        });
        var p=auth.resolvePrincipal(account.accessToken());
        db.update("UPDATE iam_user SET status='DISABLED' WHERE tenant_id=? AND id=?",sent.tenant(),sent.user());
        try(var ignored=TenantAccessContextHolder.openAuthenticated(p)) {
            assertThatThrownBy(()->usage.success(sent,"late")).isInstanceOf(BizException.class);
            usage.unknown(sent);
        }
        assertThat(count("SELECT COUNT(*) FROM plat_estate_usage_job WHERE job_id=? AND state='UNKNOWN'",sent.jobId())).isOne();
    }
    @Autowired RealEstateModelRoute route;

    @Test void missingEditionMarkersCannotExposeCompanyFeatures() {
        for (String kind:List.of("PERSONAL","TEAM")) {
            var account=activate(kind);
            as(account,()->{
                var principal=AuthContext.requirePrincipal();
                var generic=org.mockito.Mockito.mock(com.saasbasics.platform.common.tenant.TenantFeatureProvider.class);
                org.mockito.Mockito.when(generic.getEffectiveFeatures(principal.tenantId())).thenReturn(java.util.Set.of("real_estate"));
                assertThat(RealEstateManagerHelp.forUser(generic,principal,usage)).isEqualTo(RealEstateManagerHelp.NONE);
                return true;
            });
        }
    }

    @Test void revokedFollowupCannotUseTheOriginalGrantAndFailedWritesRefundTheReservation() {
        var user=activate("PERSONAL");
        as(user,()->{
            var actor=AuthContext.requirePrincipal();
            assertThat(usage.recapAllowed(actor)).isTrue();
            var ticket=begin("TEXT");
            var outer=new org.springframework.transaction.support.TransactionTemplate(tx);
            outer.executeWithoutResult(transaction->{
                usage.success(ticket,"test");
                transaction.setRollbackOnly();
            });
            assertThat(usage.summary(null).text().remaining()).isEqualTo(300);
            assertThat(usage.summary(null).recent().getFirst().state()).isEqualTo("FAILED");
            outer.executeWithoutResult(transaction->{
                assertThat(usage.recapAllowed(actor)).isTrue();
                var edit=new org.springframework.transaction.support.TransactionTemplate(tx);
                edit.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
                edit.executeWithoutResult(changed->{
                    db.update("UPDATE iam_api_resource SET status='DISABLED' WHERE tenant_id=? AND resource_code='biz_real_estate:followup'",actor.tenantId());
                    db.update("UPDATE iam_menu SET status='DISABLED' WHERE tenant_id=? AND permission_code='biz_real_estate:followup'",actor.tenantId());
                });
                assertThat(grants.aiEnabled(actor.tenantId(),actor.userId())).isTrue();
                assertThat(usage.recapAllowed(actor)).isFalse();
            });
            return true;
        });
    }

    @Autowired AiGatewayFacade gateway;
    @Autowired ConfigurableEnvironment environment;

    @Test void onlyApprovedRoutesDispatchAndUnknownUsageNeverStreamsOrDebits() throws Exception {
        var user=activate("PERSONAL");
        var other=activate("PERSONAL");
        var workspace=personal(user).workspacePublicId();
        var secret=key();
        var calls=new AtomicInteger();
        var server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        server.createContext("/reply",exchange->{
            try (exchange) {
                var h=exchange.getRequestHeaders();
                if (!("Bearer "+secret).equals(h.getFirst("Authorization"))
                        || h.getFirst("X-Request-Id")==null) {
                    exchange.sendResponseHeaders(401,-1);
                    return;
                }
                var content=new String(exchange.getRequestBody().readAllBytes(),java.nio.charset.StandardCharsets.UTF_8);
                calls.incrementAndGet();
                String answer="""
                        {"id":"test-usage","model":"loopback","choices":[{"message":{"content":"draft"}}],
                         "usage":{"prompt_tokens":12,"completion_tokens":7}}
                        """;
                if (content.contains("missing-usage")) answer=answer.replace("prompt_tokens","unknown");
                var body=answer.getBytes(java.nio.charset.StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200,body.length);
                exchange.getResponseBody().write(body);
            }
        });
        server.start();
        String prefix="saas.real-estate.inference.";
        var map=new HashMap<String,Object>();
        map.put(prefix+"region","local");
        for (var mode:List.of("text","deep","ocr")) {
            String root=prefix+mode+".";
            map.put(root+"region","local");
            map.put(root+"token",secret);
            map.put(root+"model","loopback");
            map.put(root+"endpoint","http://127.0.0.1:"+server.getAddress().getPort()+"/reply");
            map.put(root+"workspaces",workspace);
        }
        var props=environment.getPropertySources();
        props.addFirst(new MapPropertySource("usage-test",map));
        var deep=new ChatCompletionCommand(null,"RE_ADVISOR_DEEP",List.of(new ChatMessage("user","stage")),0.2,key());
        try {
            as(other,()->{
                assertThat(gateway.hasUsableModel()).isFalse();
                assertThatThrownBy(()->gateway.complete(deep)).isInstanceOf(BizException.class);
                return true;
            });
            as(user,()->{
                map.put(prefix+"deep.region","disallowed");
                assertThatThrownBy(()->gateway.complete(deep)).isInstanceOf(BizException.class);
                map.put(prefix+"deep.region","local");
                assertThat(calls.get()).isZero();
                assertThat(gateway.hasUsableModel()).isTrue();
                assertThat(gateway.complete(deep).reply()).isEqualTo("draft");
                assertThatThrownBy(()->gateway.complete(deep)).isInstanceOf(BizException.class);
                var ticket=begin("OCR");
                var image=new VisionExtractionCommand(new byte[]{1},"image/png","ocr",ticket.jobId());
                var out=gateway.extractFromImage(image);
                assertThat(out.success()).isTrue();
                usage.success(ticket,out.modelId());
                assertThat(gateway.extractFromImage(image).success()).isFalse();
                var stream=new ChatCompletionCommand(null,"RE_ADVISOR_DESK",
                        List.of(new ChatMessage("user","missing-usage")),0.2,key());
                var errors=new ArrayList<Throwable>();
                var chunks=new ArrayList<String>();
                gateway.streamComplete(stream,chunks::add,()->chunks.add("done"),errors::add);
                assertThat(errors).hasSize(1);
                assertThat(chunks).isEmpty();
                assertThat(calls.get()).isEqualTo(3);
                var structured=new ChatCompletionCommand(null,"RE_STUDIO_COPY",deep.messages(),0.2,key());
                assertThatThrownBy(()->route.textChecked(structured,outcome->{throw new IllegalArgumentException();}))
                        .isInstanceOf(BizException.class);
                assertThat(calls.get()).isEqualTo(4);
                var bill=usage.summary(null);
                assertThat(bill.giftTicks().used()).isEqualTo(180);
                assertThat(bill.ocr().used()).isOne();
                assertThat(bill.text().used()).isZero();
                assertThat(bill.text().pending()).isOne();
                return true;
            });
            var evidence=as(platform(),()->usage.pending(workspace));
            assertThat(evidence).hasSize(4);
            var verified=new AtomicInteger();
            var advice=new ChatCompletionCommand(null,"RE_ADVISOR_DEEP",deep.messages(),0.2,key());
            as(user,()->{
                assertThat(route.advisor(advice,72,verified::incrementAndGet)).isEqualTo("draft");
                assertThat(route.advisor(advice,72,verified::incrementAndGet)).isEqualTo("draft");
                assertThatThrownBy(()->route.advisor(advice,73,verified::incrementAndGet)).isInstanceOf(BizException.class);
                assertThatThrownBy(()->route.advisor(advice,72,()->{throw new BizException("DENIED","已交接");}))
                        .isInstanceOf(BizException.class);
                assertThat(calls.get()).isEqualTo(5);
                assertThat(usage.summary(null).giftTicks().used()).isEqualTo(360);
                return true;
            });
            var delivered=as(platform(),()->usage.pending(workspace)).stream()
                    .filter(e->e.scene().equals("DEEP") && evidence.stream().noneMatch(b->b.jobId().equals(e.jobId())))
                    .findFirst().orElseThrow();
            var reversal=new Receipt(delivered.jobId(),delivered.attemptId(),key(),"REVERSED",null);
            as(platform(),()->{
                assertThat(usage.reconcile(workspace,reversal)).isTrue();
                assertThat(usage.reconcile(workspace,reversal)).isFalse();
                return true;
            });
            assertThat(as(user,()->usage.summary(null)).giftTicks().used()).isEqualTo(180);
            assertThat(evidence.stream().filter(e->e.scene().equals("DEEP")).findFirst().orElseThrow().promptTokens()).isEqualTo(12);
        } finally {
            props.remove("usage-test");
            server.stop(0);
        }
    }
}
