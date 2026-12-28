package com.saasbasics.platform.real_estate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.saasbasics.platform.SaasBasicsApplication;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.real_estate.dto.ReOpportunityCreateRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorMemoDtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateOpportunityService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAdvisorMemo;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest(classes = SaasBasicsApplication.class)
@Testcontainers(disabledWithoutDocker = true)
class RealEstateAdvisorMemoMySqlTest {
    @Container
    static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.3.0")
            .withDatabaseName("saas_basics").withUsername("root").withPassword("root");
    private static HttpServer fixture;
    private static final AtomicInteger calls=new AtomicInteger();
    private static final String token=key();
    private static volatile String response="OK";
    private static volatile Runnable beforeReturn=()->{};

    private static synchronized String url() {
        if (fixture==null) {
            try {
                fixture=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
                fixture.createContext("/memo",exchange->{
                    String request=new String(exchange.getRequestBody().readAllBytes(),StandardCharsets.ISO_8859_1);
                    boolean valid=("Bearer "+token).equals(exchange.getRequestHeaders().getFirst("Authorization"))
                            && request.contains("RIFF") && request.contains("verbose_json")
                            && !request.contains("1390000");
                    calls.incrementAndGet();
                    beforeReturn.run();
                    var content="EMPTY".equals(response) ? "{\"segments\":[]}" :
                        "{\"segments\":[{\"start\":0.1,\"end\":0.8,\"text\":\"希望采光好，预算150万\"}]}";
                    byte[] data=content.getBytes(StandardCharsets.UTF_8);
                    exchange.sendResponseHeaders(valid && !"UNKNOWN".equals(response)?200:503,data.length);
                    try(var out=exchange.getResponseBody()) { out.write(data); }
                });
                fixture.start();
            } catch(IOException e) { throw new IllegalStateException(e); }
        }
        return "http://127.0.0.1:"+fixture.getAddress().getPort()+"/memo";
    }

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
        registry.add("spring.datasource.username", MYSQL::getUsername);
        registry.add("spring.datasource.password", MYSQL::getPassword);
        registry.add("saas.real-estate.asr.url", RealEstateAdvisorMemoMySqlTest::url);
        registry.add("saas.real-estate.asr.token",()->token);
        registry.add("saas.real-estate.inference.region",()->"test");
        registry.add("saas.real-estate.asr.region",()->"test");
        registry.add("saas.real-estate.asr.memo.model",()->"whisper-1");
        registry.add("saas.real-estate.asr.memo.workspaces",()->java.util.stream.LongStream.rangeClosed(9511,9517)
                .mapToObj(RealEstateAdvisorMemoMySqlTest::spaceId).collect(java.util.stream.Collectors.joining(",")));
        registry.add("saas.real-estate.memo.approved-tenants",()->"9511,9512,9513,9514,9515,9516,9517");
    }

    private static String spaceId(long t) {return UUID.nameUUIDFromBytes(("test-"+t).getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();}
    @Autowired RealEstateAdvisorMemo memo;
    @Autowired RealEstateOpportunityService crm;
    @Autowired JdbcTemplate db;

    @AfterEach void reset() {
        assertThat(AuthContext.get()).isNull();
        assertThat(TenantAccessContextHolder.current()).isNull();
        beforeReturn=()->{};
        response="OK";
    }
    @AfterAll static void shutdown() { if (fixture!=null) fixture.stop(0); }

    private static String key(){ return UUID.randomUUID().toString(); }
    private static final List<String> ACTIONS=List.of("biz_real_estate:query","biz_real_estate:create",
            "biz_real_estate:ai","biz_real_estate:followup");
    private interface Session extends AutoCloseable { void close(); }
    private Session as(long t) {
        var actor=new AuthPrincipal(t,t,"tenant"+t,t*10,"memo"+t,"接待顾问","TENANT","ENABLED",
                LocalDateTime.now().plusHours(1),ACTIONS,List.of(),List.of(),List.of());
        AuthContext.set(actor);
        var context=TenantAccessContextHolder.openAuthenticated(actor);
        return ()->{context.close();AuthContext.clear();};
    }
    private int count(String sql,Object... args){return db.queryForObject(sql,Integer.class,args);}
    private long seed(long t){
        long u=t*10;
        String account=key();
        db.update("INSERT INTO plat_tenant(id,tenant_code,tenant_name,package_id) VALUES(?,?,?,4)",t,"tenant"+t,"试点空间"+t);
        db.update("INSERT INTO plat_tenant_app(tenant_id,app_code,app_name,installed_revision) VALUES(?,'real_estate','房产',1)",t);
        db.update("INSERT INTO plat_workspace(public_id,local_tenant_id,kind,founder,seats,monthly_gift_fen) VALUES(?,?,'PERSONAL',?,1,2000)",spaceId(t),t,account);
        db.update("INSERT INTO plat_workspace_member(member_id,account_code,local_tenant_id,local_user_id,role_code,primary_login) VALUES(?,?,?,?,'re_advisor',1)",key(),account,t,u);
        db.update("INSERT INTO iam_department(id,tenant_id,dept_code,dept_name) VALUES(?,?,'field','个人')",u,t);
        db.update("INSERT INTO iam_position(id,tenant_id,position_code,position_name,status) VALUES(?,?,'re_advisor','独立顾问','ENABLED')",u,t);
        db.update("INSERT INTO iam_employee(id,tenant_id,employee_no,employee_name,dept_id,position_id) VALUES(?,?,'staff','独立顾问',?,?)",u,t,u,u);
        db.update("INSERT INTO iam_user(id,tenant_id,user_code,username,nickname,employee_id) VALUES(?,?,?,?,?,?)",u,t,"u"+u,"memo"+t,"接待顾问",u);
        db.update("INSERT INTO iam_role(id,tenant_id,role_code,role_name) VALUES(?,?,'re_advisor','顾问')",u,t);
        db.update("INSERT INTO iam_user_role(tenant_id,user_id,role_id) VALUES(?,?,?)",t,u,u);
        db.update("INSERT INTO iam_menu(id,tenant_id,menu_code,menu_name,permission_code,app_code,menu_type,visible) VALUES(?,?,'work_today','工作','biz_real_estate:query','real_estate','MENU',1)",u,t);
        db.update("INSERT INTO iam_role_menu(tenant_id,role_id,menu_id) VALUES(?,?,?)",t,u,u);
        for (int i=1;i<ACTIONS.size();i++) {
            db.update("INSERT INTO iam_api_resource(id,tenant_id,resource_code,resource_name,http_method,url_pattern) VALUES(?,?,?,?,'POST','/api/real-estate/advisor-memos/**')",
                    u+i,t,ACTIONS.get(i),"动作"+i);
            db.update("INSERT INTO iam_role_api(tenant_id,role_id,api_resource_id) VALUES(?,?,?)",t,u,u+i);
        }
        try(var ignored=as(t)) {
            var request=new ReOpportunityCreateRequest(null,null,"顾客",null,"1390000"+t,"PHONE","下午",
                    "选盘客户","SELF_DEVELOPED","本人接待",key(),"PUBLIC",null,null,"CNY",null,
                    new BigDecimal("1600000"),null,null,null,null,null,null,null,null,null,
                    null,"跟进",LocalDateTime.now().plusDays(1),null,"contact-v1","ELECTRONIC",null,null,null);
            return crm.createOpportunity(request,key()).id();
        }
    }

    private static Submit voice(String id) {
        int samples=16000;
        var b=ByteBuffer.allocate(44+samples*2).order(ByteOrder.LITTLE_ENDIAN);
        b.put("RIFF".getBytes()).putInt(36+samples*2).put("WAVEfmt ".getBytes()).putInt(16)
                .putShort((short)1).putShort((short)1).putInt(16000).putInt(32000).putShort((short)2)
                .putShort((short)16).put("data".getBytes()).putInt(samples*2);
        for (int i=0;i<samples;i++) b.putShort((short)(600*Math.sin(2*Math.PI*440*i/16000)));
        return new Submit(id,null,b.array(),true,true);
    }

    private Review review(Memo m,List<Integer> checked) {
        return new Review(m.version(),"采光与预算需要核对",List.of(0,1),checked,
                "发核过的楼层对照",LocalDateTime.now().plusDays(2).withNano(0),true,true);
    }

    @Test void typedNoteIsPrivateAndConfirmedOnlyOnceWithOneRealFollowUpAndPlan() throws Exception {
        long t=9510, opp=seed(t);
        int before=calls.get();
        String nonce=key();
        var input=new Submit(nonce,"希望采光好，预算150万，可能想要车位",null,false,false);
        var draft=under(t,()->memo.submit(opp,input));
        Review confirmed=review(draft,List.of(1));
        try(var ignored=as(t)){
            assertThat(memo.read(opp).allowAudio()).isFalse();
            assertThatThrownBy(()->memo.submit(opp,voice(key()))).isInstanceOf(BizException.class);
            assertThat(memo.submit(opp,input).id()).isEqualTo(draft.id());
            assertThatThrownBy(()->memo.submit(opp,new Submit(nonce,"替换正文",null,false,false))).isInstanceOf(BizException.class);
            assertThat(memo.read(opp).recent().getFirst().quotes()).extracting(Quote::reason)
                    .containsExactly("NEW","CONFLICT","CHECK");
            assertThatThrownBy(()->memo.confirm(opp,draft.id(),review(draft,List.of()))).isInstanceOf(BizException.class);
            assertThat(db.queryForObject("SELECT content_cipher FROM biz_re_advisor_memo WHERE id=?",String.class,draft.id()))
                    .doesNotContain("采光","预算");
            assertThat(count("SELECT COUNT(*) FROM biz_re_follow_up WHERE opportunity_id=?",opp)).isZero();
        }
        try(var pool=Executors.newFixedThreadPool(2)){
            var go=new CyclicBarrier(2);
            Callable<Memo> work=()->{go.await(10,TimeUnit.SECONDS);return under(t,()->memo.confirm(opp,draft.id(),confirmed));};
            var a=pool.submit(work); var b=pool.submit(work);
            var first=a.get(20,TimeUnit.SECONDS); var second=b.get(20,TimeUnit.SECONDS);
            assertThat(first.followUp()).isNotNull().isEqualTo(second.followUp());
        }
        try(var ignored=as(t)){
            var receipt=memo.read(opp).recent().getFirst();
            assertThat(receipt.summary()).isEqualTo(confirmed.summary());
            assertThat(receipt.text()).isNull();
            assertThat(receipt.action()).isEqualTo(confirmed.action());
            assertThat(receipt.due()).isEqualTo(confirmed.due());
            assertThat(count("SELECT COUNT(*) FROM biz_re_follow_up WHERE opportunity_id=? AND effective_comm=0 AND renews_protection=0",opp)).isOne();
            assertThat(count("SELECT COUNT(*) FROM biz_re_work_plan WHERE opportunity_id=? AND title=?",opp,confirmed.action())).isOne();
            assertThat(count("SELECT COUNT(*) FROM biz_re_preference WHERE opportunity_id=? AND category='ADVISOR_MEMO'",opp)).isEqualTo(2);
            assertThat(db.queryForObject("SELECT budget_max FROM biz_re_opportunity WHERE id=?",BigDecimal.class,opp)).isEqualByComparingTo("1600000");
            assertThat(count("SELECT COUNT(*) FROM plat_estate_usage_job WHERE tenant_id=?",t)).isZero();
            assertThat(calls.get()).isEqualTo(before);
            var amounts=memo.submit(opp,new Submit(key(),"希望房号八零一室。需要九十平米。想要八十六平方米。",null,false,false));
            assertThat(amounts.quotes()).extracting(Quote::reason).containsExactly("KEY","KEY","KEY");
            assertThatThrownBy(()->memo.confirm(opp,amounts.id(),review(amounts,List.of()))).isInstanceOf(BizException.class);
            var contradictory=memo.submit(opp,new Submit(key(),"需要电梯。不需要电梯。",null,false,false));
            assertThat(contradictory.quotes()).extracting(Quote::reason).containsExactly("CONFLICT","CONFLICT");
            assertThatThrownBy(()->memo.confirm(opp,contradictory.id(),review(contradictory,List.of()))).isInstanceOf(BizException.class);
        }
    }
    private <T> T under(long t,java.util.function.Supplier<T> work) {try(var ignored=as(t)){return work.get();}}

    private static Review pick(Memo draft, List<Integer> accepted, List<Integer> checked) {
        return new Review(draft.version(), "仅记录已核实的偏好", accepted, checked, null, null, true, false);
    }

    private void reject(long opp, Memo draft, Review review, String code) {
        assertThatThrownBy(() -> memo.confirm(opp, draft.id(), review))
                .isInstanceOfSatisfying(BizException.class, e -> assertThat(e.getCode()).isEqualTo(code));
    }

    @Test void batchSelectionRechecksEachLiteralBeforeWritingAnyPreferenceOrFollowUp() {
        long t = 9518, opp = seed(t);
        String note = "希望月供不超过八千块。希望月供不超过８０００块。本人喜欢高楼层。配偶不太喜欢高楼层。喜欢安静。";
        try (var ignored = as(t)) {
            var draft = memo.submit(opp, new Submit(key(), note, null, false, false));
            var reopened = memo.read(opp).recent().getFirst();
            assertThat(reopened).isEqualTo(draft);
            assertThat(reopened.text()).isEqualTo(note);
            assertThat(reopened.quotes()).extracting(Quote::reason)
                    .containsExactly("KEY", "KEY", "CONFLICT", "CONFLICT", "NEW");
            var all = List.of(0, 1, 2, 3, 4);
            reject(opp, draft, pick(draft, all, List.of()), "MEMO_INVALID");
            reject(opp, draft, pick(draft, all, all), "MEMO_INVALID");
            reject(opp, draft, pick(draft, all, List.of(0, 1, 2, 2, 3)), "MEMO_INVALID");
            for (int omitted : List.of(0, 1, 2, 3)) {
                var partial = List.of(0, 1, 2, 3).stream().filter(i -> i != omitted).toList();
                reject(opp, draft, pick(draft, all, partial), "MEMO_INVALID");
            }
            assertThat(count("SELECT COUNT(*) FROM biz_re_preference WHERE opportunity_id=?",opp)).isZero();
            assertThat(count("SELECT COUNT(*) FROM biz_re_follow_up WHERE opportunity_id=?",opp)).isZero();
            assertThat(memo.read(opp).recent()).containsExactly(draft);
            var ordinary = reopened.quotes().stream().filter(q -> "NEW".equals(q.reason())).map(Quote::id).toList();
            var review = pick(reopened, ordinary, List.of());
            var saved = memo.confirm(opp, draft.id(), review);
            assertThat(memo.confirm(opp, draft.id(), review)).isEqualTo(saved);
            assertThat(db.queryForList("SELECT content FROM biz_re_preference WHERE opportunity_id=?", String.class, opp))
                    .containsExactly("喜欢安静");
            assertThat(count("SELECT COUNT(*) FROM biz_re_follow_up WHERE opportunity_id=?",opp)).isOne();
            assertThat(db.queryForObject("SELECT budget_max FROM biz_re_opportunity WHERE id=?",BigDecimal.class,opp))
                    .isEqualByComparingTo("1600000");
        }
    }

    @Test void earlierDraftIsReclassifiedWhenAnotherFamilyMemberDisagrees() {
        long t = 9519, opp = seed(t);
        try (var ignored = as(t)) {
            var original = memo.submit(opp, new Submit(key(), "本人喜欢高楼层。喜欢安静。", null, false, false));
            assertThat(original.quotes()).extracting(Quote::reason).containsExactly("NEW", "NEW");
            String negative = "配偶不 太喜欢高楼层";
            String amount = "希望月供不超过８，０００块";
            var later = memo.submit(opp, new Submit(key(), negative + "。" + amount + "。", null, false, false));
            assertThat(later.quotes()).extracting(Quote::reason).containsExactly("CHECK", "KEY");
            var both = List.of(0, 1);
            memo.confirm(opp, later.id(), pick(later, both, both));
            reject(opp, original, pick(original, both, List.of()), "MEMO_STALE");
            var reopened = memo.read(opp).recent().stream().filter(m -> m.id() == original.id()).findFirst().orElseThrow();
            assertThat(reopened.version()).isNotEqualTo(original.version());
            assertThat(reopened.quotes()).extracting(Quote::reason).containsExactly("CONFLICT", "NEW");
            reject(opp, reopened, pick(reopened, both, List.of()), "MEMO_INVALID");
            memo.confirm(opp, reopened.id(), pick(reopened, List.of(1), List.of()));
            assertThat(db.queryForList("SELECT content FROM biz_re_preference WHERE opportunity_id=? ORDER BY id",
                    String.class, opp)).containsExactly(negative, amount, "喜欢安静");
            assertThat(count("SELECT COUNT(*) FROM biz_re_follow_up WHERE opportunity_id=?",opp)).isEqualTo(2);
        }
    }

    @Test void dictationRequiresExplicitConsentAndCanonicalAudioAndOnlyMetersOnce(){
        long t=9511,opp=seed(t);
        String nonce=key(); int start=calls.get();
        try(var ignored=as(t)) {
            assertThat(memo.read(opp).allowAudio()).isTrue();
            assertThatThrownBy(()->memo.submit(opp,new Submit(key(),null,voice(key()).wav(),false,true))).isInstanceOf(BizException.class);
            assertThatThrownBy(()->memo.submit(opp,new Submit(key(),null,voice(key()).wav(),true,false))).isInstanceOf(BizException.class);
            var tampered=voice(key()); tampered.wav()[40]=1;
            assertThatThrownBy(()->memo.submit(opp,tampered)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->memo.submit(opp,new Submit(key(),null,new byte[3840046],true,true))).isInstanceOf(BizException.class);
            assertThat(calls.get()).isEqualTo(start);
            var first=memo.submit(opp,voice(nonce));
            assertThat(first.text()).contains("希望采光好");
            assertThat(memo.submit(opp,voice(nonce)).id()).isEqualTo(first.id());
            assertThat(calls.get()).isEqualTo(start+1);
            assertThat(count("SELECT COUNT(*) FROM plat_estate_usage_job WHERE tenant_id=? AND state='SETTLED' AND scene='MEMO'",t)).isOne();
            assertThat(count("SELECT COUNT(*) FROM biz_re_follow_up WHERE opportunity_id=?",opp)).isZero();
            assertThat(memo.discard(opp,first.id())).isTrue();
            assertThat(memo.read(opp).recent()).isEmpty();
            assertThat(count("SELECT COUNT(*) FROM biz_re_advisor_memo WHERE opportunity_id=? AND content_cipher IS NOT NULL",opp)).isZero();
        }
    }

    @Test void unknownDoesNotReplayAndDefinitiveErrorReleasesQuota() {
        long t=9512,opp=seed(t);
        int start=calls.get();
        try (var ignored=as(t)){
            response="UNKNOWN"; var k=key();
            assertThatThrownBy(()->memo.submit(opp,voice(k))).isInstanceOf(BizException.class);
            assertThat(memo.submit(opp,voice(k)).state()).isEqualTo("UNKNOWN");
            assertThat(calls.get()).isEqualTo(start+1);
            assertThat(count("SELECT COUNT(*) FROM plat_estate_usage_job WHERE tenant_id=? AND state='UNKNOWN'",t)).isOne();
            response="EMPTY";
            assertThatThrownBy(()->memo.submit(opp,voice(key()))).isInstanceOf(BizException.class);
            assertThat(count("SELECT COUNT(*) FROM plat_estate_usage_job WHERE tenant_id=? AND state='FAILED'",t)).isOne();
            assertThat(memo.submit(opp,new Submit(key(),"手工补记",null,false,false)).state()).isEqualTo("REVIEW");
        }
    }

    @Test void revocationDuringTranscriptionDiscardsReturnedText(){
        long t=9513,opp=seed(t);
        beforeReturn=()->db.update("UPDATE iam_api_resource SET status='DISABLED' WHERE tenant_id=? AND resource_code='biz_real_estate:ai'",t);
        try(var ignored=as(t)) {
            assertThatThrownBy(()->memo.submit(opp,voice(key()))).isInstanceOf(BizException.class);
            assertThat(memo.read(opp).allowAudio()).isFalse();
            assertThat(count("SELECT COUNT(*) FROM biz_re_advisor_memo WHERE opportunity_id=? AND content_cipher IS NOT NULL",opp)).isZero();
            assertThat(count("SELECT COUNT(*) FROM plat_estate_usage_job WHERE tenant_id=? AND state='UNKNOWN'",t)).isOne();
        }
    }

    @Test void versionsOwnershipAndTenantAreCheckedOnEveryAction(){
        long t=9514,opp=seed(t); long other=9515;
        seed(other);
        var draft=under(t,()->memo.submit(opp,new Submit(key(),"希望采光好，预算150万",null,false,false)));
        try(var ignored=as(other)){
            assertThatThrownBy(()->memo.read(opp)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->memo.discard(opp,draft.id())).isInstanceOf(BizException.class);
        }
        try(var ignored=as(t)){
            db.update("UPDATE biz_re_opportunity SET budget_max=1800000 WHERE id=?",opp);
            assertThatThrownBy(()->memo.confirm(opp,draft.id(),review(draft,List.of(1)))).isInstanceOf(BizException.class);
            db.update("UPDATE biz_re_opportunity SET in_pool=1 WHERE id=?",opp);
            assertThatThrownBy(()->memo.read(opp)).isInstanceOf(BizException.class);
            db.update("UPDATE biz_re_opportunity SET in_pool=0,owner_user_id=owner_user_id+1 WHERE id=?",opp);
            assertThatThrownBy(()->memo.confirm(opp,draft.id(),review(draft,List.of(1)))).isInstanceOf(BizException.class);
            assertThat(count("SELECT COUNT(*) FROM biz_re_follow_up WHERE opportunity_id=?",opp)).isZero();
        }
    }

    @Test void dndSuppressesPlansButAllowsANoteAndStaleDraftExpires(){
        long t=9516,opp=seed(t);
        try(var ignored=as(t)){
            db.update("UPDATE biz_re_family_member SET dnd_enabled=1 WHERE tenant_id=?",t);
            var draft=memo.submit(opp,new Submit(key(),"希望采光好，预算150万",null,false,false));
            assertThat(memo.read(opp).dnd()).isTrue();
            assertThatThrownBy(()->memo.confirm(opp,draft.id(),review(draft,List.of(1)))).isInstanceOf(BizException.class);
            var result=memo.confirm(opp,draft.id(),new Review(draft.version(),"仅整理资料",List.of(),List.of(),null,null,true,false));
            assertThat(result.action()).isNull();
            assertThat(count("SELECT COUNT(*) FROM biz_re_work_plan WHERE opportunity_id=?",opp)).isZero();
            var old=memo.submit(opp,new Submit(key(),"过期测试",null,false,false));
            db.update("UPDATE biz_re_advisor_memo SET created_at=DATE_SUB(NOW(),INTERVAL 8 DAY) WHERE id=?",old.id());
            assertThat(memo.read(opp).recent()).extracting(Memo::id).doesNotContain(old.id());
            assertThat(count("SELECT COUNT(*) FROM biz_re_advisor_memo WHERE id=? AND content_cipher IS NOT NULL",old.id())).isZero();
        }
    }
}
