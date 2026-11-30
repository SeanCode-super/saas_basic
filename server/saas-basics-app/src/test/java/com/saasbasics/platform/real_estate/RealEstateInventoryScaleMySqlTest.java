package com.saasbasics.platform.real_estate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.saasbasics.platform.SaasBasicsApplication;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.UnitHoldRequest;
import com.saasbasics.platform.modules.real_estate.service.RealEstateProjectAndInventoryService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/** MySQL locking and aggregation exercise. Data and credentials exist only inside the disposable container. */
@SpringBootTest(classes=SaasBasicsApplication.class)
@Testcontainers(disabledWithoutDocker=true)
class RealEstateInventoryScaleMySqlTest {
    private static final long TENANT=313;
    private static final int CONCURRENCY=16;
    private static final int UNITS_PER_PROJECT=3000;
    @Container static final MySQLContainer<?> MYSQL=new MySQLContainer<>("mysql:8.3.0")
            .withDatabaseName("saas_basics").withUsername("root").withPassword("root");

    @DynamicPropertySource static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url",MYSQL::getJdbcUrl);
        registry.add("spring.datasource.username",MYSQL::getUsername);
        registry.add("spring.datasource.password",MYSQL::getPassword);
    }
    @Autowired JdbcTemplate db;
    @Autowired RealEstateProjectAndInventoryService projects;
    @Autowired RealEstateOperationsService work;

    @Test void aggregatesTwelveThousandRealUnitsAndCommitsOneOfSixteenSimultaneousReservations() throws Exception {
        long seedStart=System.nanoTime();
        seed();
        long seeded=System.nanoTime();
        var admin=principal(3130L,List.of("*"));
        AuthContext.set(admin);
        long target,stale,stopped;
        try(var ignored=TenantAccessContextHolder.openAuthenticated(admin)) {
            var counts=work.rows("analytics/inventory",null,null,1,10).rows();
            assertThat(counts).hasSize(4);
            assertThat(counts.stream().mapToLong(row->((Number)row.get("total")).longValue()).sum()).isEqualTo(12000);
            assertThat(counts.stream().mapToLong(row->((Number)row.get("available")).longValue()).sum()).isEqualTo(4500);
            assertThat(counts).filteredOn(row->row.get("project").equals("测试项目3")).singleElement()
                    .satisfies(row->assertThat(((Number)row.get("available")).longValue()).isZero());
            target=unit(3130,0);stale=unit(3130,2);stopped=unit(3133,0);
            assertThatThrownBy(()->projects.requestHold(new UnitHoldRequest(stale,3130000L,null,null))).isInstanceOf(BizException.class)
                    .extracting(ex->((BizException)ex).getCode()).isEqualTo("INVENTORY_STALE");
            assertThatThrownBy(()->projects.requestHold(new UnitHoldRequest(stopped,3130000L,null,null))).isInstanceOf(BizException.class)
                    .extracting(ex->((BizException)ex).getCode()).isEqualTo("PROJECT_NOT_ON_SALE");
        } finally { AuthContext.clear(); }
        long counted=System.nanoTime();
        CountDownLatch ready=new CountDownLatch(CONCURRENCY),start=new CountDownLatch(1);
        var pool=Executors.newFixedThreadPool(CONCURRENCY);
        List<Future<Boolean>> attempts=new ArrayList<>();
        long raceStart;
        try {
            for(int actor=0;actor<CONCURRENCY;actor++) {
                final int participant=actor;
                attempts.add(pool.submit(()->{
                    var principal=principal(31310L+participant,List.of("biz_real_estate:query","biz_real_estate:trade"));
                    AuthContext.set(principal);
                    try(var ignored=TenantAccessContextHolder.openAuthenticated(principal)) {
                        ready.countDown();
                        if(!start.await(15,TimeUnit.SECONDS)) throw new IllegalStateException("Reservation barrier timed out");
                        try {projects.requestHold(new UnitHoldRequest(target,3130000L+participant,null,null));return true;}
                        catch(BizException conflict) {
                            if (!Set.of("UNIT_CONCURRENT_LOCKED","UNIT_NOT_AVAILABLE").contains(conflict.getCode())) throw conflict;
                            return false;
                        }
                    } finally {AuthContext.clear();}
                }));
            }
            assertThat(ready.await(15,TimeUnit.SECONDS)).isTrue();
            raceStart=System.nanoTime();start.countDown();
            int wins=0;
            for(var result:attempts) if(result.get(35,TimeUnit.SECONDS)) wins++;
            assertThat(wins).isEqualTo(1);
        } finally {start.countDown();pool.shutdownNow();}
        long finished=System.nanoTime();
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_unit_hold_request WHERE tenant_id=? AND unit_id=? AND request_status='CONFIRMED'",Integer.class,TENANT,target)).isEqualTo(1);
        assertThat(db.queryForObject("SELECT unit_status FROM biz_re_unit WHERE tenant_id=? AND id=?",String.class,TENANT,target)).isEqualTo("HELD");
        var holder=db.queryForMap("SELECT id,applicant_user_id,opportunity_id FROM biz_re_unit_hold_request WHERE tenant_id=? AND unit_id=?",TENANT,target);
        long winner=((Number)holder.get("applicant_user_id")).longValue();
        long opp=((Number)holder.get("opportunity_id")).longValue();
        long hold=((Number)holder.get("id")).longValue();
        var owner=principal(winner,List.of("biz_real_estate:query","biz_real_estate:trade"));
        long filing;
        AuthContext.set(owner);
        try(var ignored=TenantAccessContextHolder.openAuthenticated(owner)) {
            filing=projects.submitFiling(new com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.FilingSubmitRequest(opp,3130L,"无电话",LocalDateTime.now().plusDays(1),null)).id();
            assertThat(projects.listHolds(null,null,hold)).hasSize(1);
            assertThat(projects.listFilings(null,filing)).hasSize(1);
        }finally{AuthContext.clear();}
        var outsider=principal(31310+(winner-31310+1)%CONCURRENCY,List.of("biz_real_estate:query","biz_real_estate:trade"));
        AuthContext.set(outsider);
        try(var ignored=TenantAccessContextHolder.openAuthenticated(outsider)){
            assertThat(projects.listHolds(null,null,hold)).isEmpty();
            assertThat(projects.listFilings(null,filing)).isEmpty();
            assertThatThrownBy(()->projects.requestHold(new UnitHoldRequest(target,opp,null,null))).isInstanceOf(BizException.class)
                    .extracting(ex->((BizException)ex).getCode()).isEqualTo("FORBIDDEN");
        }finally{AuthContext.clear();}
        LoggerFactory.getLogger(getClass()).info("RE_MYSQL_SCALE units=12000 stores=4 advisors=16 eligibleBefore=4500 concurrentRequests=16 winners=1 seedMs={} queryAndTwoGuardsMs={} contentionMs={}",
                millis(seeded-seedStart),millis(counted-seeded),millis(finished-raceStart));
    }

    private long millis(long nanos){return TimeUnit.NANOSECONDS.toMillis(nanos);}
    private AuthPrincipal principal(long uid,List<String> permissions) {
        return new AuthPrincipal(TENANT,TENANT,"re_inventory_scale",uid,"actor"+uid,"验收顾问", "TENANT","ENABLED",
                LocalDateTime.now().plusHours(1),permissions,List.of(),List.of(),List.of());
    }
    private long unit(int project,int number) {
        return db.queryForObject("SELECT id FROM biz_re_unit WHERE tenant_id=? AND project_id=? AND room_no=?",Long.class,TENANT,project,String.valueOf(number));
    }
    private void seed() {
        db.update("INSERT INTO plat_tenant(id,tenant_code,tenant_name,package_id) VALUES(?,'re_scale','库存专项',4)",TENANT);
        for(int i=0;i<4;i++) {
            db.update("INSERT INTO iam_department(id,tenant_id,dept_code,dept_name) VALUES(?,?,?,?)",3130+i,TENANT,"D"+i,"门店"+i);
            db.update("INSERT INTO biz_re_project(id,tenant_id,project_code,project_name,city,sale_mode,sale_status,inventory_freshness_hours) VALUES(?,?,?,?,?,'SELF_MANAGED',?,24)",
                    3130+i,TENANT,"S"+i,"测试项目"+i,"苏州",i==3?"STOPPED":"ON_SALE");
            db.update("""
                INSERT INTO biz_re_unit(tenant_id,project_id,building_code,unit_no,room_no,unit_label,total_price,unit_status,external_conflict_flag,last_verified_at,version)
                WITH digits(n) AS (SELECT 0 UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9),
                local_numbers(n) AS (SELECT a.n*1000+b.n*100+c.n*10+d.n FROM digits a CROSS JOIN digits b CROSS JOIN digits c CROSS JOIN digits d)
                SELECT ?,?,CONCAT('B',n DIV 100),'1',CAST(n AS CHAR),CONCAT('房',n),2100000,'AVAILABLE',IF(MOD(n,4)=3,1,0),
                    IF(MOD(n,4)=2,NOW()-INTERVAL 3 DAY,NOW()),1 FROM local_numbers WHERE n < ?
                """,TENANT,3130+i,UNITS_PER_PROJECT);
        }
        for(int i=0;i<CONCURRENCY;i++) {
            long uid=31310+i;
            db.update("INSERT INTO iam_employee(id,tenant_id,employee_no,employee_name,dept_id) VALUES(?,?,?,?,?)",uid,TENANT,"E"+i,"顾问"+i,3130+i%4);
            db.update("INSERT INTO iam_user(id,tenant_id,user_code,username,nickname,employee_id) VALUES(?,?,?,?,?,?)",uid,TENANT,"U"+i,"scale"+i,"顾问"+i,uid);
            db.update("INSERT INTO biz_re_opportunity(id,tenant_id,opportunity_code,title,crm_business_id,primary_customer_id,owner_user_id,dept_id) VALUES(?,?,?,?,?,?,?,?)",
                    3130000+i,TENANT,"OP"+i,"家庭"+i,i+1,i+1,uid,3130+i%4);
        }
    }
}
