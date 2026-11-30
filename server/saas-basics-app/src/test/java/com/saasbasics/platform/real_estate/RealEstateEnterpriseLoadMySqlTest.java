package com.saasbasics.platform.real_estate;

import static org.assertj.core.api.Assertions.assertThat;

import com.saasbasics.platform.SaasBasicsApplication;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.UnitHoldRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.LotterySelectUnitRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReEnterpriseAndGroupDtos.LegalEntityBatchRequest;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAccountingService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateTradeAndMatchService;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.FollowUpCreateRequest;
import com.saasbasics.platform.modules.real_estate.service.RealEstateFollowUpAndVisitService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateProjectAndInventoryService;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/** Opt in explicitly. The container has no persistent application data and is discarded after the run. */
@EnabledIfEnvironmentVariable(named = "RE_ENTERPRISE_SCALE", matches = "1")
@SpringBootTest(classes = SaasBasicsApplication.class)
@Testcontainers
class RealEstateEnterpriseLoadMySqlTest {
    private static final long TENANT = 419L;
    private static final int BASE = 2_100_000;
    private static final int STAFF = 10_000;
    private static final int CLIENTS = 1_000;
    @Container static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.3.0")
            .withDatabaseName("saas_basics").withUsername("root").withPassword("root")
            .withCommand("--innodb-buffer-pool-size=512M", "--skip-log-bin");
    @DynamicPropertySource static void database(DynamicPropertyRegistry r) {
        r.add("spring.datasource.url", MYSQL::getJdbcUrl);
        r.add("spring.datasource.username", MYSQL::getUsername);
        r.add("spring.datasource.password", MYSQL::getPassword);
        r.add("spring.datasource.hikari.maximum-pool-size", () -> 32);
    }
    @Autowired JdbcTemplate db;
    @Autowired RealEstateFollowUpAndVisitService visits;
    @Autowired RealEstateProjectAndInventoryService projects;
    @Autowired RealEstateOperationsService operations;
    @Autowired RealEstateAccountingService accounts;
    @Autowired RealEstateTradeAndMatchService trades;
    @Autowired com.fasterxml.jackson.databind.ObjectMapper json;
    private static final org.slf4j.Logger LOG = LoggerFactory.getLogger(RealEstateEnterpriseLoadMySqlTest.class);

    private void seed() {
        db.update("INSERT INTO plat_tenant(id,tenant_code,tenant_name,package_id) VALUES(?,'estate_scale','规模验收',4)", TENANT);
        db.execute("CREATE TABLE scale_digit(n INT PRIMARY KEY)");
        db.execute("INSERT INTO scale_digit VALUES (0),(1),(2),(3),(4),(5),(6),(7),(8),(9)");
        db.execute("CREATE TABLE scale_seq(n INT PRIMARY KEY)");
        db.execute("INSERT INTO scale_seq SELECT a.n+10*b.n+100*c.n+1000*d.n FROM scale_digit a CROSS JOIN scale_digit b CROSS JOIN scale_digit c CROSS JOIN scale_digit d ORDER BY 1");
        db.update("INSERT INTO iam_department(id,tenant_id,dept_code,dept_name) SELECT ?+n,?,CONCAT('D',n),CONCAT('门店',n) FROM scale_seq WHERE n<100",BASE,TENANT);
        db.update("INSERT INTO iam_employee(id,tenant_id,employee_no,employee_name,dept_id) SELECT ?+n,?,CONCAT('E',n),CONCAT('顾问',n),?+MOD(n,100) FROM scale_seq",BASE,TENANT,BASE);
        db.update("INSERT INTO iam_user(id,tenant_id,username,user_code,nickname,employee_id) SELECT id,tenant_id,employee_no,employee_no,employee_name,id FROM iam_employee WHERE tenant_id=?",TENANT);
        db.update("INSERT INTO biz_re_project(id,tenant_id,project_code,project_name,city,sale_mode,sale_status) VALUES(?,?, 'P','压测项目','杭州','SELF_MANAGED','ON_SALE')",BASE,TENANT);
        db.update("INSERT INTO biz_re_unit(id,tenant_id,project_id,building_code,unit_no,room_no,unit_label,total_price,unit_status,last_verified_at) VALUES(?,?,?,'17栋','1','1203','17栋-1-1203',1500000,'AVAILABLE',NOW())",BASE,TENANT,BASE);
        db.update("INSERT INTO biz_re_work_plan(tenant_id,owner_user_id,task_type,title,plan_date) SELECT ?,?+n,'PERSONAL','验收任务',CURRENT_DATE FROM scale_seq",TENANT,BASE);
        db.update("INSERT INTO biz_re_unit(id,tenant_id,project_id,building_code,unit_no,room_no,unit_label,total_price,unit_status,last_verified_at) SELECT ?+1000+n,?,?,'A','1',CONCAT('A',n),CONCAT('A-1-A',n),1700000,'SOLD',NOW() FROM scale_seq WHERE n<1000",BASE,TENANT,BASE);
        db.update("INSERT INTO biz_re_order(id,tenant_id,order_no,opportunity_id,project_id,unit_id,quote_id,owner_user_id,sale_mode,receiving_legal_entity,buyer_info_json,payment_method,agreed_total_price,order_status) SELECT ?+n,?,CONCAT('S',n),?+n,?,?+1000+n,?+n,?+n,'SELF_MANAGED','验收销售公司','[]','ALL_CASH',1700000,'SIGNED' FROM scale_seq WHERE n<1000",BASE,TENANT,BASE,BASE,BASE,BASE,BASE);
        db.update("INSERT INTO biz_re_receipt_record(tenant_id,order_id,project_id,receipt_kind,sale_mode,receiving_legal_entity,amount,voucher_no,received_at) SELECT ?,?+n,?,'HOUSING_CASH','SELF_MANAGED','验收销售公司',35000,CONCAT('V',n),NOW() FROM scale_seq WHERE n<1000",TENANT,BASE,BASE);
        for (int chunk=0;chunk<100;chunk++) {
            long offset=(long)chunk*STAFF+BASE;
            db.update("INSERT INTO crm_customer(id,tenant_id,customer_code,name,owner_user_id) SELECT ?+n,?,CONCAT('C',?+n),CONCAT('家庭',?+n),?+n FROM scale_seq",offset,TENANT,offset,offset,BASE);
            db.update("INSERT INTO crm_business(id,tenant_id,business_code,name,customer_id,owner_user_id) SELECT ?+n,?,CONCAT('B',?+n),CONCAT('购房',n),?+n,?+n FROM scale_seq",offset,TENANT,offset,offset,BASE);
            db.update("INSERT INTO biz_re_opportunity(id,tenant_id,opportunity_code,title,primary_customer_id,crm_business_id,owner_user_id,dept_id) SELECT ?+n,?,CONCAT('O',?+n),CONCAT('购房',n),?+n,?+n,?+n,?+MOD(n,100) FROM scale_seq",offset,TENANT,offset,offset,offset,BASE,BASE);
            db.update("""
                    INSERT INTO biz_re_follow_up(tenant_id,opportunity_id,occurred_at,recorded_at,operator_user_id,channel,quote_or_summary)
                    SELECT ?,?+s.n,NOW()-INTERVAL d.n DAY,NOW()-INTERVAL d.n DAY,?+s.n,'VISIT','验收历史跟进'
                    FROM scale_seq s CROSS JOIN scale_digit d ORDER BY s.n,d.n
                    """,TENANT,offset,BASE);
            if ((chunk+1)%10==0) LOG.info("RE_SCALE_SEED customers={} history={}",(chunk+1)*STAFF,(chunk+1)*STAFF*10);
        }
    }

    record Sample(String operation,long ms,boolean won) {}
    private Sample runUser(int index, String wave) {
        boolean warm = wave.equals("混合复测");
        String op = !wave.startsWith("混合") ? wave : index==3 ? "生成月结凭证" : switch (index%10) {
            case 0,1 -> "登记跟进"; case 2 -> "热门房号"; case 3 -> "项目核算查询"; case 4,5 -> "查客户跟进"; default -> "读日程";
        };
        long started=System.nanoTime(), user=BASE+index;
        var actor=new AuthPrincipal(TENANT,TENANT,"estate_scale",user,"E"+index,"验收员工","TENANT","ENABLED",
                LocalDateTime.now().plusHours(1),List.of("*"),List.of(),List.of(),List.of());
        AuthContext.set(actor);
        boolean won=false;
        try (var ignored=TenantAccessContextHolder.openAuthenticated(actor)) {
            switch (op) {
                case "登记跟进" -> visits.addFollowUp(json.convertValue(java.util.Map.of(
                        "opportunityId",user,"channel","VISIT","quoteOrSummary","并发带看后反馈","effectiveComm",true),
                        FollowUpCreateRequest.class));
                case "热门房号","集中锁房" -> {
                    long inventory = warm ? BASE+3L : wave.equals("集中锁房") ? BASE+1L : BASE;
                    try { projects.requestHold(new UnitHoldRequest(inventory,user,null,null)); won=true; }
                    catch (BizException error) { if (!List.of("UNIT_CONCURRENT_LOCKED","UNIT_NOT_AVAILABLE").contains(error.getCode())) throw error; }
                }
                case "读日程" -> visits.listWorkPlans(LocalDate.now(),null);
                case "查客户跟进" -> { if (visits.listFollowUps(user).size()<10) throw new AssertionError("缺少历史跟进"); }
                case "项目核算查询" -> operations.rows("analytics/revenue",null,null,1,20);
                case "生成月结凭证" -> {
                    var batch=accounts.generate(new LegalEntityBatchRequest("SCALE-ONE",java.time.YearMonth.now().toString()));
                    if(batch.size()!=1 || batch.getFirst().getTotalReceiptAmount().intValueExact()!=35_000_000) throw new AssertionError("月结应核对 1,000 笔实收，共 3,500 万元");
                }
                case "开盘排号选房" -> {
                    try {trades.selectLotteryUnit(user,new LotterySelectUnitRequest(BASE+2L));won=true;}
                    catch(BizException error){if(!List.of("NOT_CALLED","UNIT_CONCURRENT_LOCKED").contains(error.getCode())) throw error;}
                }
                default -> throw new IllegalStateException(op);
            }
        } finally { AuthContext.clear(); }
        return new Sample(op,TimeUnit.NANOSECONDS.toMillis(System.nanoTime()-started),won);
    }

    private List<Sample> wave(int users, String name) throws Exception {
        CountDownLatch ready=new CountDownLatch(users), start=new CountDownLatch(1);
        List<Future<Sample>> pending=new ArrayList<>();
        try(var pool=Executors.newVirtualThreadPerTaskExecutor()) {
            for(int i=0;i<users;i++) {
                int index=i;
                pending.add(pool.submit(()->{ready.countDown();start.await();return runUser(index,name);}));
            }
            boolean allReady=ready.await(45,TimeUnit.SECONDS);
            start.countDown();
            assertThat(allReady).isTrue();
            List<Sample> samples=new ArrayList<>();
            for(var job:pending)samples.add(job.get(180,TimeUnit.SECONDS));
            return samples;
        }
    }
    private void report(String wave,List<Sample> samples) {
        for(var op:samples.stream().map(Sample::operation).distinct().toList()) {
            var latencies=samples.stream().filter(s->s.operation().equals(op)).map(Sample::ms).sorted(Comparator.naturalOrder()).toList();
            LOG.info("RE_SCALE_RESULT wave={} action={} samples={} p95Ms={} maxMs={}",wave,op,latencies.size(),
                    latencies.get((int)Math.ceil(latencies.size()*.95)-1),latencies.getLast());
        }
    }

    @Test void runsMixedServiceTrafficOverTenantHistory() throws Exception {
        seed();
        assertThat(db.queryForObject("SELECT COUNT(*) FROM crm_customer WHERE tenant_id=?",Long.class,TENANT)).isEqualTo(1_000_000L);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_follow_up WHERE tenant_id=?",Long.class,TENANT)).isEqualTo(10_000_000L);
        var mixed=wave(CLIENTS,"混合");
        report("首轮混合",mixed);
        assertThat(mixed.stream().filter(Sample::won).count()).isOne();
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_follow_up WHERE tenant_id=? AND opportunity_id BETWEEN ? AND ? AND quote_or_summary='并发带看后反馈'",Integer.class,TENANT,BASE,BASE+CLIENTS-1)).isEqualTo(200);
        db.update("INSERT INTO biz_re_unit(id,tenant_id,project_id,building_code,unit_no,room_no,unit_label,total_price,unit_status,last_verified_at) VALUES(?,?,?,'17栋','1','1206','17栋-1-1206',1500000,'AVAILABLE',NOW())",BASE+3,TENANT,BASE);
        var warm=wave(CLIENTS,"混合复测");report("第二轮混合",warm);
        assertThat(warm.stream().filter(Sample::won).count()).isOne();
        db.update("INSERT INTO biz_re_unit(id,tenant_id,project_id,building_code,unit_no,room_no,unit_label,total_price,unit_status,last_verified_at) VALUES(?,?,?,'17栋','1','1204','17栋-1-1204',1500000,'AVAILABLE',NOW())",BASE+1,TENANT,BASE);
        var opening=wave(500,"集中锁房");
        report("同房锁定",opening);
        assertThat(opening.stream().filter(Sample::won).count()).isOne();
        db.update("INSERT INTO biz_re_unit(id,tenant_id,project_id,building_code,unit_no,room_no,unit_label,total_price,unit_status,last_verified_at) VALUES(?,?,?,'17栋','1','1205','17栋-1-1205',1500000,'AVAILABLE',NOW())",BASE+2,TENANT,BASE);
        db.update("INSERT INTO biz_re_lottery_chip(id,tenant_id,project_id,opportunity_id,batch_code,chip_no) SELECT ?+n,?,?,?+n,'OPEN-500',CONCAT('C',n) FROM scale_seq WHERE n<500",BASE,TENANT,BASE,BASE);
        var host=new AuthPrincipal(TENANT,TENANT,"estate_scale",(long)BASE,"E0","当班案场","TENANT","ENABLED",LocalDateTime.now().plusHours(1),List.of("biz_real_estate:lottery"),List.of(),List.of(),List.of());
        AuthContext.set(host);
        try(var ignored=TenantAccessContextHolder.openAuthenticated(host)){
            assertThat(trades.publishLotteryOrder((long)BASE,"OPEN-500")).hasSize(500);
        }finally{AuthContext.clear();}
        var published=wave(500,"开盘排号选房");
        report("顺位开盘",published);
        assertThat(published.stream().filter(Sample::won).count()).isOne();
        assertThat(db.queryForObject("SELECT COUNT(*) FROM biz_re_lottery_chip WHERE tenant_id=? AND selected_unit_id=? AND selection_status='SELECTED'",Integer.class,TENANT,BASE+2)).isOne();
    }
}
