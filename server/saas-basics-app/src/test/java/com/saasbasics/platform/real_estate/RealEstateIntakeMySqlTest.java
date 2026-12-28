package com.saasbasics.platform.real_estate;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.saasbasics.platform.SaasBasicsApplication;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade.VisionExtractionOutput;
import com.saasbasics.platform.modules.ai.application.service.AiChatGatewayService;
import com.saasbasics.platform.modules.real_estate.dto.ReIntakeDtos.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReSelectionMapper;
import com.saasbasics.platform.modules.real_estate.service.RealEstateIntake;
import com.saasbasics.platform.modules.real_estate.service.RealEstateProjectAndInventoryService;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.*;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest(classes = SaasBasicsApplication.class)
@Testcontainers(disabledWithoutDocker = true)
class RealEstateIntakeMySqlTest {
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
    @Autowired RealEstateIntake api;
    @Autowired RealEstateProjectAndInventoryService inventory;
    @Autowired ReSelectionMapper selection;
    @MockitoBean AiChatGatewayService vision;

    private static final List<String> actions=List.of("biz_real_estate:query","biz_real_estate:unit","biz_real_estate:ai");
    private static final String TEXT="""
            项目:江岸 城市:北京 项目编码:JA
            楼栋|单元|楼层|房号|建筑面积|户型|房款(万元)|必付费用(元)|房态
            2|1|8|801|92.23|三居|298.005|22000|可售
            2|1|8|802|92.23|三居|320|0|停售
            联系人电话 13012345678
            """;

    private static String key() { return UUID.randomUUID().toString(); }
    private static Parse parse(String text) { return new Parse(key(),text,null,true,false); }
    private static Room room(String label,String fee,String state,boolean checked) {
        return new Room("2","1","8",label,"三居","92.23","2980050",fee,"装修包",state,checked,true);
    }
    private static Form form(Room... rooms) { return new Form("JA","江岸","北京","案场原件 2026-12-27 第三版",List.of(rooms)); }
    private static Change publish(Draft d,Room... rooms) { return new Change("PUBLISH",d.revision(),form(rooms),true); }
    private interface Session extends AutoCloseable { void close(); }
    private Session as(long t,long u) {
        var a=new AuthPrincipal(t,t,"t"+t,u,"u"+u,"试点顾问","TENANT","ENABLED",LocalDateTime.now().plusHours(1),actions,List.of(),List.of(),List.of());
        AuthContext.set(a);
        var ctx=TenantAccessContextHolder.openAuthenticated(a);
        return ()->{ctx.close();AuthContext.clear();};
    }
    private int count(String table,long t) {
        return db.queryForObject("SELECT COUNT(*) FROM "+table+" WHERE tenant_id=?",Integer.class,t);
    }
    private long seed(long t) {
        long user=t*10;
        db.update("INSERT INTO plat_tenant(id,tenant_code,tenant_name,package_id) VALUES(?,?,?,4)",t,"t"+t,"新房试点"+t);
        db.update("INSERT INTO plat_tenant_app(tenant_id,app_code,app_name,installed_revision) VALUES(?,'real_estate','售楼',1)",t);
        db.update("INSERT INTO iam_role(id,tenant_id,role_code,role_name) VALUES(?,?,'owner','负责人')",user,t);
        for(long u:List.of(user,user+1)) {
            db.update("INSERT INTO iam_user(id,tenant_id,user_code,username,nickname) VALUES(?,?,?,?,?)",u,t,"u"+u,"u"+u,"顾问");
            db.update("INSERT INTO iam_user_role(tenant_id,user_id,role_id) VALUES(?,?,?)",t,u,user);
        }
        for(int i=0;i<actions.size();i++) {
            db.update("INSERT INTO iam_api_resource(id,tenant_id,resource_code,resource_name,http_method,url_pattern) VALUES(?,?,?,?,'POST',?)",
                    user+i,t,actions.get(i),"库存动作"+i,"/api/real-estate/test/"+i);
            db.update("INSERT INTO iam_role_api(tenant_id,role_id,api_resource_id) VALUES(?,?,?)",t,user,user+i);
        }
        return user;
    }
    @AfterEach void clear() {
        assertThat(AuthContext.get()).isNull();
        assertThat(TenantAccessContextHolder.current()).isNull();
    }

    @Test void emptyInventoryDraftApprovalFeeMathAndSaleableReadback() {
        long t=9651,u=seed(t);
        try (var ignored=as(t,u)) {
            var source=parse(TEXT);
            var d=api.parse(source);
            assertThat(api.parse(source)).isEqualTo(d);
            assertThat(api.get(d.ref())).isEqualTo(d);
            assertThat(api.recent(null)).hasSize(1);
            assertThat(d.data().form().rooms()).hasSize(2);
            var first=d.data().form().rooms().getFirst();
            assertThat(first.price()).isEqualTo("2980050");
            assertThat(first.fee()).isEqualTo("22000");
            assertThat(first.moneyChecked()).isFalse();
            assertThat(d.toString()).doesNotContain("13012345678");
            assertThat(count("biz_re_project",t)).isZero();
            assertThat(count("biz_re_unit",t)).isZero();
            assertThatThrownBy(()->api.change(d.ref(),new Change("PUBLISH",d.revision(),d.data().form(),true))).isInstanceOf(BizException.class);
            var a=room("801","22000","AVAILABLE",true);
            var b=room("802","0","OFF_SHELF",true);
            var change=publish(d,a,b);
            Draft result=api.change(d.ref(),change);
            assertThat(api.change(d.ref(),change)).isEqualTo(result);
            assertThat(result.state()).isEqualTo("PUBLISHED");
            assertThat(result.data().unitIds()).hasSize(2);
            assertThat(count("biz_re_project",t)).isOne();
            assertThat(count("biz_re_unit",t)).isEqualTo(2);
            long project=Long.parseLong(result.data().targetId());
            assertThat(inventory.listProjects(false)).singleElement().satisfies(p->assertThat(p.id()).isEqualTo(project));
            var live=selection.liveUnits(t,List.of(project),null,false);
            assertThat(live).singleElement().satisfies(item->{
                assertThat(item.getRoomNo()).isEqualTo("801");
                assertThat(item.getTotalPrice()).isEqualByComparingTo("3002050.00");
                assertThat(item.getPriceVersion()).isOne();
            });
            verifyNoInteractions(vision);
        }
    }

    @Test void manualChecksAreRequiredForEveryRoomAndMissingFeesNeverBecomeZero() {
        long t=9652,u=seed(t);
        try (var ignored=as(t,u)) {
            var d=api.parse(parse("楼盘：春江 城市：苏州 项目编码：JA\n2号楼1单元801室 8层 92㎡ 三居 报价 201.55 万元 可售"));
            assertThat(d.data().form().rooms()).singleElement().satisfies(r->{
                assertThat(r.price()).isEqualTo("2015500");
                assertThat(r.area()).isEqualTo("92");
                assertThat(r.fee()).isBlank();
                assertThat(r.room()).isEqualTo("801");
            });
            var a=room("801","0","AVAILABLE",true);
            for (var change:List.of(publish(d,a,room("802","","AVAILABLE",true)),publish(d,a,a),
                    publish(d,room("801","22000","AVAILABLE",false)),publish(d,room("801","0","SOLD",true)),
                    publish(d,room("801","-0.01","AVAILABLE",true)),publish(d,room("801","0.001","AVAILABLE",true)),
                    new Change("PUBLISH",d.revision(),form(a),false))) {
                assertThatThrownBy(()->api.change(d.ref(),change)).isInstanceOf(BizException.class);
            }
            assertThat(count("biz_re_project",t)).isZero();
            assertThat(count("biz_re_unit",t)).isZero();
            var allIn=api.parse(parse("2-1-801 含费总价 250 万元 必付费用 3 万元"));
            assertThat(allIn.data().form().rooms().getFirst().price()).isBlank();
        }
    }

    @Test void fingerprintsVersionsAndDuplicateRoomsNeverOverwrite() {
        long t=9653,u=seed(t);
        try(var ignored=as(t,u)) {
            var d=api.parse(parse(TEXT));
            assertThatThrownBy(()->api.parse(new Parse(d.ref(),TEXT+"变更",null,true,false))).isInstanceOf(BizException.class);
            var a=room("801","100","AVAILABLE",true);
            var b=room("803","200","AVAILABLE",true);
            var saved=api.change(d.ref(),new Change("SAVE",d.revision(),form(a),false));
            assertThatThrownBy(()->api.change(d.ref(),publish(d,a))).isInstanceOf(BizException.class);
            api.change(d.ref(),publish(saved,a));
            var append=api.parse(parse(TEXT));
            assertThat(append.data().targetId()).isNotNull();
            assertThatThrownBy(()->api.change(append.ref(),publish(append,b,room("801","99","OFF_SHELF",true)))).isInstanceOf(BizException.class);
            assertThat(count("biz_re_unit",t)).isOne();
            assertThat(db.queryForObject("SELECT total_price FROM biz_re_unit WHERE tenant_id=?",Long.class,t)).isEqualTo(2980150L);
            db.update("UPDATE biz_re_unit SET building_code='2栋',unit_no='1单元',unit_status='SOLD' WHERE tenant_id=?",t);
            assertThatThrownBy(()->api.change(append.ref(),publish(append,b,a))).isInstanceOf(BizException.class)
                    .extracting(ex->((BizException)ex).getCode()).isEqualTo("UNIT_ALREADY_EXISTS");
            assertThat(count("biz_re_unit",t)).isOne();
            assertThat(db.queryForObject("SELECT unit_status FROM biz_re_unit WHERE tenant_id=?",String.class,t)).isEqualTo("SOLD");
            assertThat(api.get(append.ref()).state()).isEqualTo("DRAFT");
            db.update("UPDATE biz_re_project SET version=version+1 WHERE tenant_id=?",t);
            assertThatThrownBy(()->api.change(append.ref(),publish(append,b))).isInstanceOf(BizException.class);
            var refreshed=api.change(append.ref(),new Change("SAVE",append.revision(),form(b),false));
            api.change(append.ref(),publish(refreshed,b));
            assertThat(count("biz_re_unit",t)).isEqualTo(2);
        }
    }

    @Test void ownerScopeRevocationAndDiscardAreEnforcedOnServer() {
        long t=9654,u=seed(t),other=seed(9655);
        Draft d;
        try(var ignored=as(t,u)) { d=api.parse(parse(TEXT)); }
        for (long viewer:List.of(other,u+1)) {
            try(var ignored=as(viewer==other?9655:t,viewer)) {
                assertThat(api.recent(null)).isEmpty();
                assertThatThrownBy(()->api.get(d.ref())).isInstanceOf(BizException.class);
                assertThatThrownBy(()->api.change(d.ref(),publish(d,room("801","0","AVAILABLE",true)))).isInstanceOf(BizException.class);
            }
        }
        try(var ignored=as(t,u)) {
            db.update("UPDATE iam_api_resource SET status='DISABLED' WHERE tenant_id=? AND resource_code='biz_real_estate:unit'",t);
            assertThatThrownBy(()->api.get(d.ref())).isInstanceOf(BizException.class);
            assertThatThrownBy(()->api.change(d.ref(),publish(d,room("801","0","AVAILABLE",true)))).isInstanceOf(BizException.class);
            db.update("UPDATE iam_api_resource SET status='ENABLED' WHERE tenant_id=?",t);
            var drop=new Change("DISCARD",d.revision(),null,false);
            assertThat(api.change(d.ref(),drop).state()).isEqualTo("DISCARDED");
            assertThat(api.change(d.ref(),drop).state()).isEqualTo("DISCARDED");
            assertThatThrownBy(()->api.get(d.ref())).isInstanceOf(BizException.class);
            assertThat(api.recent(null)).isEmpty();
            assertThat(count("biz_re_unit",t)).isZero();
        }
    }

    @Test void concurrentPublishReplaysOneReceipt() throws Exception {
        long t=9656,u=seed(t);
        Draft d;
        try(var ignored=as(t,u)) { d=api.parse(parse(TEXT)); }
        var job=publish(d,room("801","0","AVAILABLE",true));
        var start=new CountDownLatch(1);
        try(var pool=Executors.newFixedThreadPool(2)) {
            Callable<Draft> task=()->{
                try(var ignored=as(t,u)) { start.await(10,TimeUnit.SECONDS);return api.change(d.ref(),job); }
            };
            var x=pool.submit(task);var y=pool.submit(task);start.countDown();
            assertThat(x.get(20,TimeUnit.SECONDS)).isEqualTo(y.get(20,TimeUnit.SECONDS));
        }
        assertThat(count("biz_re_unit",t)).isOne();
        assertThat(count("biz_re_project",t)).isOne();
    }

    @Test void imageRequiresSeparateConsentLivePermissionsAndResultRecheck() throws Exception {
        long t=9657,u=seed(t);
        var bytes=new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(32,32,BufferedImage.TYPE_INT_RGB),"png",bytes);
        String png=Base64.getEncoder().encodeToString(bytes.toByteArray());
        try (var ignored=as(t,u)) {
            assertThatThrownBy(()->api.parse(new Parse(key(),null,png,false,true))).isInstanceOf(BizException.class);
            assertThatThrownBy(()->api.parse(new Parse(key(),null,png,true,false))).isInstanceOf(BizException.class);
            assertThatThrownBy(()->api.parse(new Parse(key(),null,"1234",true,true))).isInstanceOf(BizException.class);
            assertThatThrownBy(()->api.parse(new Parse(key(),null,png,true,true))).isInstanceOf(BizException.class);
            verifyNoInteractions(vision);
            String account=key();
            db.update("INSERT INTO plat_workspace(public_id,local_tenant_id,kind,founder,seats,monthly_gift_fen) VALUES(?,?,'PERSONAL',?,1,2000)",key(),t,account);
            db.update("INSERT INTO plat_workspace_member(member_id,account_code,local_tenant_id,local_user_id,role_code,primary_login) VALUES(?,?,?,?,'re_advisor',1)",key(),account,t,u);
            db.update("UPDATE iam_role SET role_code='re_advisor' WHERE tenant_id=?",t);
            db.update("UPDATE iam_user SET employee_id=? WHERE id=?",u,u);
            db.update("INSERT INTO iam_department(id,tenant_id,dept_code,dept_name) VALUES(?,?,'field','个人')",u,t);
            db.update("INSERT INTO iam_position(id,tenant_id,position_code,position_name,status) VALUES(?,?,'re_advisor','独立顾问','ENABLED')",u,t);
            db.update("INSERT INTO iam_employee(id,tenant_id,employee_no,employee_name,dept_id,position_id) VALUES(?,?,'staff','独立顾问',?,?)",u,t,u,u);
            db.update("INSERT INTO iam_menu(id,tenant_id,menu_code,menu_name,permission_code,app_code,menu_type,visible) VALUES(?,?,'work_today','工作','biz_real_estate:query','real_estate','MENU',1)",u,t);
            db.update("INSERT INTO iam_role_menu(tenant_id,role_id,menu_id) VALUES(?,?,?)",t,u,u);
            var response=new VisionExtractionOutput(true,"fixture",TEXT,null);
            when(vision.extractFromImage(any())).thenReturn(response).thenAnswer(inv->{
                db.update("UPDATE iam_api_resource SET status='DISABLED' WHERE tenant_id=? AND resource_code='biz_real_estate:ai'",t);
                return response;
            });
            var source=new Parse(key(),null,png,true,true);
            var d=api.parse(source);
            assertThat(api.parse(source)).isEqualTo(d);
            assertThat(d.kind()).isEqualTo("OCR");
            assertThat(d.state()).isEqualTo("DRAFT");
            assertThatThrownBy(()->api.parse(new Parse(key(),null,png,true,true))).isInstanceOf(BizException.class);
            assertThat(api.recent(null)).hasSize(1);
            assertThat(count("biz_re_unit",t)).isZero();
            verify(vision,times(2)).extractFromImage(any());
        }
    }
    @Test void tableFramingDatesAmbiguousTotalsAndHistoryAreConservative() {
        long t=9658,u=seed(t);
        try (var ignored=as(t,u)) {
            var first=api.parse(parse("项目:江岸 2026-12-27\n楼栋|单元|房号|总价(万元)|必付费用(元)|房态\n2|1|801|298|20000|"));
            assertThat(first.data().form().rooms()).singleElement().satisfies(room->{
                assertThat(room.room()).isEqualTo("801");
                assertThat(room.price()).isEmpty();
                assertThat(room.fee()).isEqualTo("20000");
                assertThat(room.status()).isEmpty();
            });
            var second=api.parse(parse("2026-12-27 2-1-801 总价 300 万元 必付费 2 万元"));
            assertThat(second.data().form().rooms().getFirst().price()).isEmpty();
            assertThat(api.recent(second.ref())).extracting(Entry::ref).containsExactly(first.ref());
            assertThat(api.recent(first.ref())).isEmpty();
        }
    }
}
