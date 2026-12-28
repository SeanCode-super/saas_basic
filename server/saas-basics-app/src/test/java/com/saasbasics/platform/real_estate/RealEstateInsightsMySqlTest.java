package com.saasbasics.platform.real_estate;

import static org.assertj.core.api.Assertions.assertThat;

import com.saasbasics.platform.SaasBasicsApplication;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.real_estate.mapper.ReAiReportMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReConversionLookupMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReKnowledgeSourceMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReManagementAiMapper;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/** Execute the production XML and interceptor chain against the full Flyway schema. */
@SpringBootTest(classes = SaasBasicsApplication.class)
@Testcontainers(disabledWithoutDocker = true)
@Transactional
class RealEstateInsightsMySqlTest {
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
    @Autowired ReAiReportMapper reports;
    @Autowired ReManagementAiMapper management;
    @Autowired ReConversionLookupMapper conversions;
    @Autowired ReKnowledgeSourceMapper knowledge;

    private static final long TENANT = 970051L;
    private static final long VIEWER = 902001L;

    private void inSpace(Runnable test) {
        var actor = new AuthPrincipal(TENANT, TENANT, "insight", VIEWER, "tester", "测试",
                "TENANT", "ENABLED", LocalDateTime.now().plusHours(1), List.of("*"), List.of(), List.of(), List.of());
        AuthContext.set(actor);
        try (var ignored = TenantAccessContextHolder.openAuthenticated(actor)) {
            test.run();
        } finally {
            AuthContext.clear();
        }
    }

    @Test void reportsReadOnlyTheBoundTenantAndAudience() {
        for (long tenant : List.of(TENANT, TENANT+1)) {
            db.update("""
                    INSERT INTO biz_re_opportunity(id,tenant_id,opportunity_code,title,crm_business_id,
                        primary_customer_id,owner_user_id,dept_id,intent_level)
                    VALUES(?,?,'SAME','同名咨询',?,?,?,?,4)
                    """, tenant, tenant, tenant, tenant, VIEWER, 11);
        }
        inSpace(() -> {
            assertThat(reports.customerCounts(TENANT)).isEqualTo(new ReAiReportMapper.Counts(1,1,0));
            assertThat(reports.customers(new ReAiReportMapper.CustomerQuery(TENANT,"%同名%",4,5,10)))
                    .extracting(row -> row.get("id")).containsExactly(TENANT);
            assertThat(reports.visits(TENANT,true)).isZero();
            assertThat(reports.followUps(TENANT)).isZero();
            assertThat(reports.orders(TENANT)).isZero();
            var access = new ReManagementAiMapper.Access(TENANT,VIEWER,false,List.of(11L));
            var now = LocalDateTime.now();
            assertThat(management.monthlyOpportunities(access,now.minusDays(2),now.plusDays(2)))
                    .extracting(row -> row.get("id")).containsExactly(TENANT);
            assertThat(management.stalledVisits(access)).isEmpty();
            assertThat(management.duplicateOwners(access)).isEmpty();
            assertThat(management.shortFollowUps(access)).isEmpty();
            assertThat(management.pendingSignatures(access)).isEmpty();
            assertThat(management.overduePayments(access)).isEmpty();
            assertThat(management.recentPings(access,now.minusDays(1))).isZero();
            assertThat(management.aiEnabled(TENANT,VIEWER)).isFalse();
            assertThat(conversions.aiEnabled(TENANT,VIEWER)).isFalse();
            assertThat(conversions.alertRecipients(TENANT,TENANT)).isEmpty();
            assertThat(conversions.unreadAlerts(TENANT,VIEWER)).isEmpty();
        });
    }

    @Test void inventoryAndKnowledgeNeverJoinForeignStock() {
        for (long tenant : List.of(TENANT, TENANT+1)) {
            db.update("INSERT INTO biz_re_project(id,tenant_id,project_code,project_name,city) VALUES(?,?,'SAME','天际','北京')",
                    tenant,tenant);
            // Both units point at the local project. One belongs to the other tenant.
            db.update("""
                    INSERT INTO biz_re_unit(id,tenant_id,project_id,building_code,room_no,unit_label,total_price,unit_status)
                    VALUES(?,?,?,'1',?, ?,2000000,'AVAILABLE')
                    """,tenant,tenant,TENANT,"room"+tenant,"label"+tenant);
        }
        inSpace(() -> {
            assertThat(reports.projectCount(TENANT)).isOne();
            assertThat(reports.inventory(TENANT)).containsEntry("total_units",1L);
            assertThat(reports.topProjects(TENANT)).singleElement().satisfies(row -> assertThat(row).containsEntry("units",1L));
            var query = new ReAiReportMapper.InventoryQuery(TENANT,"%北京%","%天际%",new BigDecimal("2000000"));
            assertThat(reports.projects(query)).singleElement().satisfies(row -> assertThat(row).containsEntry("total_units",1L));
            assertThat(conversions.candidateProjects(TENANT)).hasSize(1);
            assertThat(knowledge.projects(TENANT)).singleElement().satisfies(row -> assertThat(row).containsEntry("total_units",1L));
            assertThat(knowledge.plans(TENANT)).isEmpty();
            assertThat(knowledge.schemes(TENANT)).isEmpty();
        });
    }

    @Test void savedBriefingCanBeReopenedButNotByAnotherAdvisor() {
        inSpace(() -> {
            assertThat(management.departments(TENANT)).isEmpty();
            assertThat(management.departmentName(TENANT,11)).isNull();
            var access = new ReManagementAiMapper.Access(TENANT,VIEWER,false,List.of(11L,12L));
            var insert = new ReManagementAiMapper.BriefingInsert(new ReManagementAiMapper.Briefing(
                    TENANT,11L,"门店","MORNING","2026-12","晨会","明日跟进","{\"audience\":\"" + access.scopeMarker() + "\"}","RULE_ENGINE",VIEWER,"测试"));
            assertThat(management.insertBriefing(insert)).isOne();
            var reduced = new ReManagementAiMapper.Access(TENANT,VIEWER,false,List.of(11L));
            assertThat(management.history(reduced,11L)).isEmpty();
            assertThat(management.details(reduced,insert.getId())).isEmpty();
            assertThat(management.history(access,11L)).hasSize(1);
            assertThat(management.details(access,insert.getId())).singleElement()
                    .satisfies(row -> assertThat(row).containsEntry("content_markdown","明日跟进"));
            var peer = new ReManagementAiMapper.Access(TENANT,VIEWER+1,false,List.of(11L,12L));
            assertThat(management.details(peer,insert.getId())).isEmpty();
        });
    }
}
