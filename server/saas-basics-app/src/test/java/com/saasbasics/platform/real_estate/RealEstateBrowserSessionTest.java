package com.saasbasics.platform.real_estate;

import static org.assertj.core.api.Assertions.assertThat;

import com.saasbasics.platform.SaasBasicsApplication;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.iam.service.PasswordSecurityService;
import com.saasbasics.platform.modules.tenant.dto.TenantAppSubscribeRequest;
import com.saasbasics.platform.modules.tenant.service.TenantAppService;
import com.saasbasics.platform.modules.tenant.service.TenantService;
import com.saasbasics.platform.modules.tenant.dto.TenantSaveRequest;
import java.net.ServerSocket;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/** Set RE_BROWSER_ACCEPTANCE=1 to run with a disposable MySQL, redis-server, and local Chrome. */
@EnabledIfEnvironmentVariable(named="RE_BROWSER_ACCEPTANCE", matches="1")
@SpringBootTest(classes=SaasBasicsApplication.class,webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers(disabledWithoutDocker=true)
class RealEstateBrowserSessionTest {
    @TempDir static Path media;
    @Container static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.3.0")
            .withDatabaseName("saas_basics").withUsername("root").withPassword("root");
    private static Process redis;
    @DynamicPropertySource static void properties(DynamicPropertyRegistry registry) throws Exception {
        registry.add("spring.datasource.url",MYSQL::getJdbcUrl);
        registry.add("spring.datasource.username",MYSQL::getUsername);
        registry.add("spring.datasource.password",MYSQL::getPassword);
        int redisPort;
        try (var socket=new ServerSocket(0)) { redisPort=socket.getLocalPort(); }
        redis = new ProcessBuilder(System.getenv().getOrDefault("REDIS_SERVER", "redis-server"), "--bind", "127.0.0.1",
                "--port", String.valueOf(redisPort), "--save", "", "--appendonly", "no")
                .redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.DISCARD).start();
        boolean ready=false;
        for (int attempt=0;attempt<50 && redis.isAlive();attempt++) {
            try(var socket=new Socket()) { socket.connect(new InetSocketAddress("127.0.0.1",redisPort),100); ready=true; break; }
            catch(java.io.IOException waiting) { Thread.sleep(100); }
        }
        assertThat(ready).as("isolated redis-server listening").isTrue();
        registry.add("spring.data.redis.host",()->"127.0.0.1");
        registry.add("spring.data.redis.port",()->redisPort);
        registry.add("spring.data.redis.password",()->"");
        registry.add("saas.file.local-path",()->media.toString());
        String testKey=UUID.randomUUID().toString();
        registry.add("saas-basics.security.vault.master-key",()->testKey);
    }
    @AfterAll static void stopRedis() throws InterruptedException {
        if (redis!=null) { redis.destroy(); if(!redis.waitFor(3,TimeUnit.SECONDS)) redis.destroyForcibly(); }
    }
    @Autowired JdbcTemplate db;
    @Autowired TenantAppService apps;
    @Autowired TenantService tenants;
    @Autowired PasswordSecurityService passwords;
    @Value("${local.server.port}") int port;

    private Path buildBrowserAssets(Path root,String entry,String name) throws Exception {
        Path out=media.resolve("compiled-"+name);
        Path log=Path.of("target/surefire-reports","real-estate-"+name+"-build.log").toAbsolutePath();
        var build=new ProcessBuilder("node",entry,"build","--outDir",out.toString())
                .directory(root.toFile()).redirectErrorStream(true).redirectOutput(log.toFile()).start();
        try {
            assertThat(build.waitFor(4,TimeUnit.MINUTES)).as("%s compilation, see %s",name,log).isTrue();
            assertThat(build.exitValue()).as("%s compilation, see %s",name,log).isZero();
            assertThat(out.resolve("index.html")).exists();
            return out;
        } finally {if(build.isAlive())build.destroyForcibly();}
    }

    private void verifySubscriptionSwitch(HttpClient http,String origin,long tenantId,AuthPrincipal platform,String password) throws Exception {
        var json=new com.fasterxml.jackson.databind.ObjectMapper();
        var login=HttpRequest.newBuilder(URI.create(origin+"/api/auth/login")).header("Content-Type","application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(Map.of("tenantCode","nav_demo","username","nav_advisor","password",password)))).build();
        var reply=http.send(login,HttpResponse.BodyHandlers.ofString());
        var retry=reply.headers().firstValueAsLong("Retry-After");
        if(retry.isPresent() && retry.getAsLong()>0 && retry.getAsLong()<=60){
            Thread.sleep(retry.getAsLong()*1000+100);
            reply=http.send(login,HttpResponse.BodyHandlers.ofString());
        }
        var token=json.readTree(reply.body()).path("data").path("accessToken").textValue();
        assertThat(token!=null).isTrue();
        var api=HttpRequest.newBuilder(URI.create(origin+"/api/real-estate/opportunities?page=1&size=1")).header("Authorization","Bearer "+token).GET().build();
        var gate=HttpRequest.newBuilder(URI.create(origin+"/api/real-estate/access")).header("Authorization","Bearer "+token).GET().build();
        var menu=HttpRequest.newBuilder(URI.create(origin+"/api/iam/menus/current")).header("Authorization","Bearer "+token).GET().build();
        assertThat(json.readTree(http.send(api,HttpResponse.BodyHandlers.ofString()).body()).path("success").asBoolean()).isTrue();
        assertThat(http.send(HttpRequest.newBuilder(gate.uri()).GET().build(),HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(401);
        for(boolean enabled:List.of(false,true)) {
            AuthContext.set(platform);
            try(var access=TenantAccessContextHolder.openAuthenticated(platform)){
                apps.toggleAppAuthorization(tenantId,"real_estate",enabled,enabled?"试点恢复":"试点停用");
            } finally{AuthContext.clear();}
            var response=json.readTree(http.send(api,HttpResponse.BodyHandlers.ofString()).body());
            assertThat(response.path("success").asBoolean()).isEqualTo(enabled);
            var gateResponse=json.readTree(http.send(gate,HttpResponse.BodyHandlers.ofString()).body());
            assertThat(gateResponse.path("data").asBoolean()).isEqualTo(enabled);
            if (!enabled) assertThat(gateResponse.path("code").asText()).isEqualTo("TENANT_FEATURE_NOT_SUBSCRIBED");
            if(!enabled) assertThat(response.path("code").asText()).isEqualTo("TENANT_FEATURE_NOT_SUBSCRIBED");
            String menus=http.send(menu,HttpResponse.BodyHandlers.ofString()).body();
            assertThat(menus.contains("/apps/real_estate/customers/families")).isEqualTo(enabled);
        }
        int installed = db.queryForObject("SELECT installed_revision FROM plat_tenant_app WHERE tenant_id=? AND app_code='real_estate' AND deleted=0", Integer.class, tenantId);
        String update = "UPDATE plat_tenant_app SET installed_revision=? WHERE tenant_id=? AND app_code='real_estate' AND deleted=0";
        try {
            db.update(update, installed + 1, tenantId);
            for (var request : List.of(gate, api)) {
                var mismatch = http.send(request, HttpResponse.BodyHandlers.ofString());
                assertThat(mismatch.statusCode()).isEqualTo(503);
                assertThat(json.readTree(mismatch.body()).path("code").asText()).isEqualTo("TENANT_APP_VERSION_UNAVAILABLE");
            }
        } finally {
            db.update(update, installed, tenantId);
        }
    }

    @Test void opensRealChromeWithAssignedJobScopesAndTwoTabs() throws Exception {
        String password = "Browser-1!" + UUID.randomUUID();
        var platform = new AuthPrincipal(1L,1L,"platform",1L,"fixture","菜单验收","PLATFORM","ONLINE",
                LocalDateTime.now().plusHours(1),List.of("tenant:write","*"),List.of(),List.of(1L),List.of());
        AuthContext.set(platform);
        long tenantId;
        try (var ignored=TenantAccessContextHolder.openAuthenticated(platform)) {
            apps.subscribeApp(1L,new TenantAppSubscribeRequest("real_estate",null,null,3));
            tenantId = tenants.createTenant(new TenantSaveRequest("nav_demo","菜单验收企业",4L,"ACTIVE",
                    "SHARED_SCHEMA",null,null,null,null,null)).id();
            assertThat(db.queryForObject("SELECT COUNT(*) FROM iam_menu WHERE tenant_id=? AND app_code='real_estate'",Integer.class,tenantId)).isZero();
            apps.subscribeApp(tenantId,new TenantAppSubscribeRequest("real_estate",null,null,3));
        } finally { AuthContext.clear(); }
        var users = new java.util.HashMap<>(Map.of("nav_advisor",List.of("re_advisor"), "nav_cashier",List.of("re_cashier"),
                "nav_dual",List.of("re_advisor","re_cashier"), "nav_site",List.of("re_site_agent"),
                "nav_manager",List.of("re_store_manager"), "nav_commission",List.of("re_commission_finance"),
                "nav_service",List.of("re_after_service"), "nav_group",List.of("re_group_analyst"),
                "nav_reviewer",List.of("re_finance_reviewer"),"nav_governance",List.of("re_app_admin")));
        users.put("nav_east_manager",List.of("re_store_manager"));
        db.update("""
                UPDATE file_storage SET base_path=?,allowed_exts=CASE
                    WHEN COALESCE(allowed_exts,'')='' OR FIND_IN_SET('bin',allowed_exts) THEN allowed_exts
                    ELSE CONCAT(allowed_exts,',bin') END
                WHERE tenant_id=? AND storage_type='LOCAL'
                """,media.toString(),tenantId);
        db.update("""
                INSERT INTO plat_tenant_quota(tenant_id,quota_code,quota_name,quota_value)
                VALUES(?,'STORAGE_MB','验收文件容量',32) ON DUPLICATE KEY UPDATE quota_value=GREATEST(quota_value,32)
                """,tenantId);
        long department = db.queryForObject("SELECT MIN(id) FROM iam_department WHERE tenant_id=?",Long.class,tenantId);
        var hash=passwords.hash(password);
        for(var user:users.entrySet()) {
            db.update("INSERT INTO iam_employee(tenant_id,employee_no,employee_name,dept_id) VALUES(?,?,?,?)",tenantId,user.getKey(),user.getKey(),department);
            db.update("""
                    INSERT INTO iam_user(tenant_id,employee_id,user_code,username,nickname,password_hash)
                    SELECT tenant_id,id,employee_no,employee_no,employee_name,? FROM iam_employee WHERE tenant_id=? AND employee_no=?
                    """,hash,tenantId,user.getKey());
            for(var role:user.getValue()) {
                db.update("""
                        INSERT INTO iam_user_role(tenant_id,user_id,role_id)
                        SELECT u.tenant_id,u.id,r.id FROM iam_user u JOIN iam_role r ON r.tenant_id=u.tenant_id
                        WHERE u.tenant_id=? AND u.username=? AND r.role_code=?
                        """,tenantId,user.getKey(),role);
            }
        }
        long manager=db.queryForObject("SELECT id FROM iam_user WHERE tenant_id=? AND username='nav_manager'",Long.class,tenantId);
        long cashier=db.queryForObject("SELECT id FROM iam_user WHERE tenant_id=? AND username='nav_cashier'",Long.class,tenantId);
        db.update("INSERT INTO iam_department(tenant_id,parent_id,dept_code,dept_name) VALUES(?,?,'PW_WEST','西店')",tenantId,department);
        db.update("INSERT INTO iam_department(tenant_id,parent_id,dept_code,dept_name) VALUES(?,?,'PW_EAST','东店')",tenantId,department);
        long east=db.queryForObject("SELECT id FROM iam_department WHERE tenant_id=? AND dept_code='PW_EAST'",Long.class,tenantId);
        db.update("UPDATE iam_employee SET dept_id=? WHERE tenant_id=? AND employee_no='nav_east_manager'",east,tenantId);
        long partnerDept=db.queryForObject("SELECT id FROM iam_department WHERE tenant_id=? AND dept_code='PW_WEST'",Long.class,tenantId);
        db.update("UPDATE iam_employee SET dept_id=? WHERE tenant_id=? AND employee_no='nav_advisor'",partnerDept,tenantId);
        db.update("INSERT INTO biz_re_opportunity(tenant_id,opportunity_code,title,crm_business_id,primary_customer_id,owner_user_id,dept_id) VALUES(?,'PW-COOP','浏览器跨店家庭',71,71,?,?)",tenantId,manager,department);
        long opp=db.queryForObject("SELECT id FROM biz_re_opportunity WHERE tenant_id=? AND opportunity_code='PW-COOP'",Long.class,tenantId);
        db.update("INSERT INTO biz_re_project(tenant_id,project_code,project_name,city,receiving_legal_entity) VALUES(?,'PW-FIN','浏览器资金测试项目','苏州','测试法人')",tenantId);
        long project=db.queryForObject("SELECT id FROM biz_re_project WHERE tenant_id=? AND project_code='PW-FIN'",Long.class,tenantId);
        db.update("""
                INSERT INTO biz_re_order(tenant_id,order_no,opportunity_id,project_id,unit_id,quote_id,owner_user_id,owner_dept_id,sale_mode,
                     buyer_info_json,payment_method,order_status,agreed_total_price,receiving_legal_entity,signed_at)
                VALUES(?,'PW-ORDER',?,?,1,1,?,?,'SELF','[]','FULL','SIGNED',2300,'测试法人',NOW())
                """,tenantId,opp,project,cashier,department);
        long order=db.queryForObject("SELECT id FROM biz_re_order WHERE tenant_id=? AND order_no='PW-ORDER'",Long.class,tenantId);
        db.update("INSERT INTO biz_re_receipt_record(tenant_id,order_id,project_id,receipt_kind,sale_mode,receiving_legal_entity,settlement_channel,amount,currency,voucher_no,received_at,status,created_by) VALUES(?,?,?,'HOUSING_CASH','SELF','测试法人','BANK_TRANSFER',2300,'CNY','PW-IN',NOW(),'CONFIRMED',?)",tenantId,order,project,cashier);
        long receipt=db.queryForObject("SELECT id FROM biz_re_receipt_record WHERE tenant_id=? AND voucher_no='PW-IN'",Long.class,tenantId);
        db.update("""
                INSERT INTO biz_re_finance_document(tenant_id,order_id,project_id,legal_entity,document_kind,document_no,counterparty,amount,currency,due_date,source_receipt_id,status,evidence,created_by)
                VALUES(?,?,?,'测试法人','REFUND','PW-RF','退款回归户',300,'CNY',CURRENT_DATE,?,'PENDING','买方申请退款',?)
                """,tenantId,order,project,receipt,cashier);
        db.update("INSERT INTO biz_re_unit(tenant_id,project_id,building_code,unit_no,room_no,floor_no,unit_label,total_price,unit_status) VALUES(?,?,'核查楼','1','501',5,'核查楼501',1100000,'AVAILABLE')",tenantId,project);
        long room=db.queryForObject("SELECT id FROM biz_re_unit WHERE tenant_id=? AND unit_label='核查楼501'",Long.class,tenantId);
        db.update("""
                INSERT INTO biz_re_order(tenant_id,order_no,opportunity_id,project_id,unit_id,quote_id,owner_user_id,owner_dept_id,
                    sale_mode,buyer_info_json,payment_method,order_status,agreed_total_price,receiving_legal_entity,signed_at)
                VALUES(?,'PW-LEDGER-ORDER',?,?,?,900051,?,?,'SELF_MANAGED','[]','FULL','SIGNED',50000,'测试法人',NOW())
                """,tenantId,opp,project,room,manager,department);
        long ledgerOrder=db.queryForObject("SELECT id FROM biz_re_order WHERE tenant_id=? AND order_no='PW-LEDGER-ORDER'",Long.class,tenantId);
        db.update("INSERT INTO biz_re_payment_schedule(tenant_id,order_id,project_id,phase_no,phase_kind,due_date,due_amount) VALUES(?,?,?,1,'DEPOSIT',CURRENT_DATE,50000)",
                tenantId,ledgerOrder,project);
        db.update("INSERT INTO biz_re_commission_scheme(tenant_id,project_id,scheme_name,commission_rate_pct,developer_split_pct,visit_split_pct,closer_split_pct) VALUES(?,?,'实收流程验收方案',2,0,0,100)",tenantId,project);
        var visitAt=java.time.LocalDate.now().atStartOfDay();
        for(int sample=0;sample<4;sample++) {
            boolean walkIn=sample==3;
            var status=List.of("COMPLETED","NO_SHOW","CANCELLED","COMPLETED").get(sample);
            String key="REV-BROWSER-"+sample;
            db.update("INSERT INTO biz_re_appointment_chain(tenant_id,chain_code,opportunity_id) VALUES(?,?,?)",tenantId,key,opp);
            var chain=db.queryForObject("SELECT id FROM biz_re_appointment_chain WHERE tenant_id=? AND chain_code=?",Long.class,tenantId,key);
            Long invitation=null;
            if(!walkIn){
                db.update("INSERT INTO biz_re_invitation(tenant_id,opportunity_id,visit_kind,channel,candidate_time,host_user_id,status) VALUES(?,?,'VISIT','PHONE',?,?,'ACCEPTED')",tenantId,opp,visitAt,manager);
                invitation=db.queryForObject("SELECT MAX(id) FROM biz_re_invitation WHERE tenant_id=? AND opportunity_id=?",Long.class,tenantId,opp);
            }
            db.update("""
                INSERT INTO biz_re_visit_appointment(tenant_id,chain_id,opportunity_id,invitation_id,owner_user_id,host_user_id,project_code,
                scheduled_start_at,scheduled_end_at,visit_mode,status,actual_start_at,cancelled_at,unit_labels_json)
                VALUES(?,?,?,?,?,?,'PW-FIN',?,?,?,?,?,?,JSON_ARRAY('核查楼501'))
                """,tenantId,chain,opp,invitation,manager,manager,visitAt,visitAt.plusHours(1),walkIn?"WALK_IN":"ONSITE",status,
                    "COMPLETED".equals(status)?visitAt:null,sample==2?visitAt.minusHours(2):null);
            var visit=db.queryForObject("SELECT id FROM biz_re_visit_appointment WHERE tenant_id=? AND chain_id=?",Long.class,tenantId,chain);
            db.update("UPDATE biz_re_appointment_chain SET active_appointment_id=? WHERE tenant_id=? AND id=?",visit,tenantId,chain);
            if(sample==0)db.update("INSERT INTO biz_re_visit_unit_decision(tenant_id,appointment_id,unit_id,decision,reason_code,actor_id) VALUES(?,?,?,'PASS','PRICE',?)",tenantId,visit,room,manager);
        }
        db.update("INSERT INTO biz_re_project(tenant_id,project_code,project_name,city,sale_mode,sale_status,receiving_legal_entity) VALUES(?,'PW-TRADE','手机签约测试盘','苏州','SELF_MANAGED','ON_SALE','测试法人'),(?,'PW-AGENT','代理案场回执盘','苏州','AGENCY','ON_SALE','代理法人')",tenantId,tenantId);
        long tradeProject=db.queryForObject("SELECT id FROM biz_re_project WHERE tenant_id=? AND project_code='PW-TRADE'",Long.class,tenantId);
        long agentProject=db.queryForObject("SELECT id FROM biz_re_project WHERE tenant_id=? AND project_code='PW-AGENT'",Long.class,tenantId);
        db.update("""
                INSERT INTO biz_re_unit(tenant_id,project_id,building_code,unit_no,room_no,floor_no,unit_label,product_type,total_price,unit_status,last_verified_at)
                VALUES(?,?,'一栋','1','601',6,'一栋601','RESIDENTIAL',1200000,'AVAILABLE',NOW()),
                (?,?,'地库','1','P18',-1,'地库P18','PARKING',85000,'AVAILABLE',NOW()),
                (?,?,'三栋','1','101',1,'三栋101','RESIDENTIAL',900000,'AVAILABLE',NOW())
                """,tenantId,tradeProject,tenantId,tradeProject,tenantId,agentProject);
        long agencyRoom=db.queryForObject("SELECT id FROM biz_re_unit WHERE tenant_id=? AND project_id=?",Long.class,tenantId,agentProject);
        db.update("INSERT INTO biz_re_unit_hold_request(tenant_id,unit_id,project_id,opportunity_id,applicant_user_id,request_mode,request_status,requested_until,inventory_version_at_req) VALUES(?,?,?,?,?,'AGENCY_APPLY','PENDING_CONFIRMATION',DATE_ADD(NOW(),INTERVAL 1 DAY),1)",tenantId,agencyRoom,agentProject,opp,manager);
        // Exercise the sidebar layout from the reported two-tab issue; the other roles retain their portal defaults.
        db.update("UPDATE iam_user SET preferences_json=JSON_OBJECT('layoutMode','side','showBreadcrumbs',TRUE) WHERE tenant_id=? AND username='nav_advisor'",tenantId);
        Path web=Path.of("..","..","web").toRealPath();
        int vitePort;
        try(var socket=new ServerSocket(0)) { vitePort=socket.getLocalPort(); }
        String origin="http://127.0.0.1:"+vitePort;
        Path console=buildBrowserAssets(web,"node_modules/vite/bin/vite.js","pc");
        Path h5=buildBrowserAssets(web.resolveSibling("mobile"),"node_modules/@dcloudio/vite-plugin-uni/bin/uni.js","h5");
        var vite=new ProcessBuilder("node","node_modules/vite/bin/vite.js","preview","--outDir",console.toString(),"--host","127.0.0.1","--port",String.valueOf(vitePort),"--strictPort")
                .directory(web.toFile()).redirectErrorStream(true);
        var log=Files.createTempFile("re-nav-browser-vite-",".log");
        vite.redirectOutput(log.toFile());
        vite.environment().put("VITE_API_PROXY_TARGET","http://127.0.0.1:"+port);
        var server=vite.start();
        try {
            var client=HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(2)).build();
            var ready=HttpRequest.newBuilder(URI.create(origin)).timeout(Duration.ofSeconds(3)).GET().build();
            boolean started=false;
            for(int attempt=0;attempt<60 && server.isAlive();attempt++) {
                try { started=client.send(ready,HttpResponse.BodyHandlers.discarding()).statusCode()==200; }
                catch(java.io.IOException ignored) {}
                if(started) break;
                Thread.sleep(500);
            }
            assertThat(started).as("Vite (%s)",log).isTrue();
            var specs = new java.util.ArrayList<>(List.of("node","node_modules/@playwright/test/cli.js","test",
                    "real-estate-crm.spec.ts","real-estate-navigation.spec.ts","real-estate-project-creation.spec.ts","real-estate-cooperation.spec.ts","real-estate-mobile-trade.spec.ts","real-estate-invitation-replies.spec.ts","real-estate-personal-plan.spec.ts","real-estate-surroundings.spec.ts","real-estate-ledgers.spec.ts","real-estate-contract-desks.spec.ts","--workers=1"));
            String grep=System.getenv("RE_BROWSER_GREP");
            if(grep!=null && !grep.isBlank()) {
                specs.addAll(List.of("--grep",grep,"--output",Path.of("target/surefire-reports/focused-browser-artifacts").toAbsolutePath().toString()));
            }
            String reportName=grep==null || grep.isBlank() ? "real-estate-chrome.log" : "real-estate-chrome-focused.log";
            Path browserReport = Path.of("target/surefire-reports",reportName).toAbsolutePath();
            var pw=new ProcessBuilder(specs).directory(web.toFile()).redirectErrorStream(true).redirectOutput(browserReport.toFile());
            pw.environment().put("E2E_BASE_URL",origin);
            pw.environment().put("E2E_H5_BUILD_DIR",h5.toString());
            pw.environment().put("E2E_NAV_PASSWORD",password);
            var browser=pw.start();
            try {
                assertThat(browser.waitFor(8,TimeUnit.MINUTES)).as("Chrome tests finished").isTrue();
                assertThat(browser.exitValue()).as("Chrome scenarios, see %s",browserReport).isZero();
            } finally { if(browser.isAlive()) browser.destroyForcibly(); }
            verifySubscriptionSwitch(client,origin,tenantId,platform,password);
        } finally {
            server.destroy();
            if(!server.waitFor(5,TimeUnit.SECONDS)) server.destroyForcibly();
        }
    }
}
