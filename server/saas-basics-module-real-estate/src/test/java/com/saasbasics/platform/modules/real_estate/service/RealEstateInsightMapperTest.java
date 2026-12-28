package com.saasbasics.platform.modules.real_estate.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.DataPermissionContext;
import com.saasbasics.platform.common.auth.DataPermissionProvider;
import com.saasbasics.platform.common.auth.DataPermissionSqlSpec;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.config.MybatisPlusConfig;
import com.saasbasics.platform.modules.ai.api.AiKnowledgeFacade;
import com.saasbasics.platform.modules.real_estate.mapper.ReAiReportMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReConversionLookupMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReKnowledgeSourceMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReManagementAiMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReNotificationRouteMapper;
import com.saasbasics.platform.modules.real_estate.service.ai.RealEstateCustomerLookupTool;
import com.saasbasics.platform.modules.real_estate.service.ai.RealEstateProjectsInventoryTool;
import com.saasbasics.platform.modules.real_estate.service.ai.RealEstateSalesPerformanceTool;
import com.saasbasics.platform.security.EnterpriseDataPermissionHandler;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.apache.ibatis.builder.xml.XMLMapperBuilder;
import org.apache.ibatis.io.Resources;
import org.apache.ibatis.mapping.Environment;
import org.apache.ibatis.session.LocalCacheScope;
import org.apache.ibatis.session.SqlSession;
import org.apache.ibatis.session.SqlSessionFactoryBuilder;
import org.apache.ibatis.transaction.jdbc.JdbcTransactionFactory;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

public class RealEstateInsightMapperTest {
    private final ObjectMapper json = new ObjectMapper();
    private final DataPermissionProvider permissions = mock(DataPermissionProvider.class);
    private SqlSession session;
    private TenantAccessContextHolder.Scope tenant;
    private ReManagementAiMapper management;
    private ReAiReportMapper reports;
    private final ReManagementAiMapper.Access store = new ReManagementAiMapper.Access(7,21,false,List.of(4L));
    private static final LocalDateTime MONTH = LocalDateTime.of(2026,12,1,0,0);

    // H2 lacks DATE_FORMAT. The actual statement formats a masked alert timestamp only.
    public static String dateFormat(Timestamp value, String format) {
        if (!"%m-%d %H:%i".equals(format)) throw new IllegalArgumentException(format);
        return value.toLocalDateTime().format(java.time.format.DateTimeFormatter.ofPattern("MM-dd HH:mm"));
    }

    @BeforeEach void setUp() throws Exception {
        var source = new JdbcDataSource();
        source.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL;DATABASE_TO_UPPER=FALSE");
        var config = new MybatisConfiguration(new Environment("test", new JdbcTransactionFactory(), source));
        config.setLocalCacheScope(LocalCacheScope.STATEMENT);
        config.setMapUnderscoreToCamelCase(true);
        var factory = new DefaultListableBeanFactory();
        factory.registerSingleton("permissions", permissions);
        scope(DataPermissionSqlSpec.allowAll(7L));
        var handler = new EnterpriseDataPermissionHandler(factory.getBeanProvider(DataPermissionProvider.class));
        var platform = new MybatisPlusConfig();
        platform.typeHandlerCustomizer().customize(config);
        config.addInterceptor(platform.mybatisPlusInterceptor(handler));
        for (Class<?> type : List.of(ReManagementAiMapper.class, ReAiReportMapper.class,
                ReConversionLookupMapper.class, ReKnowledgeSourceMapper.class)) {
            String path = "mapper/real_estate/" + type.getSimpleName() + ".xml";
            try (var xml = Resources.getResourceAsStream(path)) {
                new XMLMapperBuilder(xml, config, path, config.getSqlFragments()).parse();
            }
        }
        session = new SqlSessionFactoryBuilder().build(config).openSession(false);
        var connection = session.getConnection();
        new ResourceDatabasePopulator(new ClassPathResource("real-estate/ai-insight.sql")).populate(connection);
        try (var sql = connection.createStatement()) {
            sql.execute("CREATE ALIAS DATE_FORMAT FOR '" + getClass().getName() + ".dateFormat'");
        }
        tenant = TenantAccessContextHolder.openTenant(7L,"sample",21L);
        reports = session.getMapper(ReAiReportMapper.class);
        management = session.getMapper(ReManagementAiMapper.class);
    }

    @AfterEach void close() {
        DataPermissionContext.clear();
        if (tenant != null) tenant.close();
        if (session != null) session.close();
    }

    private void scope(DataPermissionSqlSpec spec) {
        when(permissions.resolveDataPermission("real_estate:opportunity")).thenReturn(spec);
    }

    @Test void customerToolUsesSameScopeForResultAndSummary() throws Exception {
        var tool = new RealEstateCustomerLookupTool(reports, json);
        assertThat(tool.execute(null,21L,Map.of()).success()).isFalse();
        assertThat(reports.customerCounts(7)).isEqualTo(new ReAiReportMapper.Counts(3,1,1));
        var self = new DataPermissionSqlSpec();
        self.setTenantId(7L);
        self.addUserId(21L);
        scope(self);
        var result = tool.execute(7L,21L,Map.of("intentLevel","HIGH","keyword","晨光","limit",500));
        assertThat(result.success()).as(result.summary()).isTrue();
        var payload = json.readTree(result.payloadJson());
        assertThat(payload.path("totalOpportunities").asInt()).isOne();
        assertThat(payload.at("/items/0/id").asLong()).isEqualTo(101L);
        assertThat(payload.path("poolCount").asInt()).isZero();
        assertThat(json.readTree(tool.execute(7L,21L,Map.of("intentLevel","3")).payloadJson()).path("items").size()).isZero();
        scope(DataPermissionSqlSpec.denyAll(7L));
        assertThat(reports.customerCounts(7)).isEqualTo(new ReAiReportMapper.Counts(0,0,0));
        assertThat(reports.customers(new ReAiReportMapper.CustomerQuery(7,null,null,null,10))).isEmpty();
    }

    @Test void inventoryNeverAddsAnotherTenantUnitAndHonorsBudgetAtExactBoundary() throws Exception {
        var tool = new RealEstateProjectsInventoryTool(reports, json);
        var result = tool.execute(7L,21L,Map.of("city","北京","keyword","朝阳","maxBudgetWan",200));
        assertThat(result.success()).as(result.summary()).isTrue();
        var payload = json.readTree(result.payloadJson());
        assertThat(payload.path("projectCount").asInt()).isOne();
        assertThat(payload.path("totalUnits").asInt()).isEqualTo(2);
        assertThat(payload.path("forSaleUnits").asInt()).isOne();
        assertThat(payload.path("totalValueWan").decimalValue()).isEqualByComparingTo("440");
        assertThat(reports.projects(new ReAiReportMapper.InventoryQuery(7,null,null,new BigDecimal("1999999.99")))).isEmpty();
        assertThat(reports.projectCount(7)).isOne();
        assertThat(reports.topProjects(7)).singleElement().satisfies(row -> assertThat(row.get("project_name")).isEqualTo("晨光"));
        var sources = session.getMapper(ReKnowledgeSourceMapper.class);
        assertThat(sources.projects(7)).singleElement().satisfies(row -> assertThat(row.get("total_units")).isEqualTo(2L));
        assertThat(sources.plans(7)).singleElement().satisfies(row -> assertThat(row.get("layout_code")).isEqualTo("A"));
        assertThat(sources.schemes(7)).singleElement().satisfies(row -> assertThat(row.get("scheme_name")).isEqualTo("甲"));
    }

    @Test void dashboardActivityCountsChangeImmediatelyWhenAccessIsReduced() {
        assertThat(reports.visits(7,false)).isEqualTo(3);
        assertThat(reports.visits(7,true)).isOne();
        assertThat(reports.orders(7)).isOne();
        assertThat(reports.followUps(7)).isEqualTo(3);
        var sales = new RealEstateSalesPerformanceTool(reports, json);
        var summary = sales.execute(7L,21L,Map.of());
        assertThat(summary.success()).as(summary.summary()).isTrue();
        assertThat(summary.payloadJson()).contains("\"sellThroughPct\":50.0");
        scope(DataPermissionSqlSpec.denyAll(7L));
        assertThat(reports.visits(7,false)).isZero();
        assertThat(reports.orders(7)).isZero();
        assertThat(reports.followUps(7)).isZero();
    }

    @Test void managementUsesCalendarMonthAndServerScopeAcrossAllAlerts() {
        assertThat(management.departments(7)).hasSize(1);
        assertThat(management.departmentName(7,4)).isEqualTo("北店");
        assertThat(management.monthlyOpportunities(store, MONTH, MONTH.plusMonths(1)))
                .extracting(row -> row.get("id")).containsExactlyInAnyOrder(101L,102L);
        assertThat(management.stalledVisits(store)).hasSize(1);
        assertThat(management.duplicateOwners(store)).hasSize(1);
        assertThat(management.shortFollowUps(store)).hasSize(1);
        assertThat(management.pendingSignatures(store)).hasSize(1);
        assertThat(management.overduePayments(store)).hasSize(1);
        assertThat(management.recentPings(store,LocalDateTime.now().minusHours(1))).isEqualTo(2);
        scope(DataPermissionSqlSpec.denyAll(7L));
        assertThat(management.monthlyOpportunities(store, MONTH, MONTH.plusMonths(1))).isEmpty();
        assertThat(management.stalledVisits(store)).isEmpty();
        assertThat(management.duplicateOwners(store)).isEmpty();
        assertThat(management.shortFollowUps(store)).isEmpty();
        assertThat(management.pendingSignatures(store)).isEmpty();
        assertThat(management.overduePayments(store)).isEmpty();
        assertThat(management.recentPings(store,MONTH.minusYears(10))).isZero();
    }

    @Test void savedBriefingsRespectDepartmentAndAuthorOnListAndReopen() {
        var insert = new ReManagementAiMapper.BriefingInsert(new ReManagementAiMapper.Briefing(
                7,4L,"北店","MORNING","2026-12","晨会","待跟进","{\"audience\":\"" + store.scopeMarker() + "\"}","RULE_ENGINE",21,"甲"));
        assertThat(management.insertBriefing(insert)).isOne();
        long id = insert.getId();
        assertThat(management.history(store,4L)).hasSize(1);
        assertThat(management.details(store,id)).singleElement().satisfies(row -> assertThat(row)
                .containsEntry("content_markdown","待跟进").containsEntry("created_by_name","甲"));
        for (var viewer:List.of(new ReManagementAiMapper.Access(7,22,false,List.of(4L)),
                new ReManagementAiMapper.Access(7,21,false,List.of(8L)))) {
            assertThat(management.history(viewer,null)).isEmpty();
            assertThat(management.details(viewer,id)).isEmpty();
        }
        session.rollback();
        assertThat(management.history(store,null)).isEmpty();
    }

    @Test void unscopedCompanyBriefingDoesNotSurviveDemotion() {
        var company = new ReManagementAiMapper.Access(7,21,true,List.of());
        for (var source : List.of(company, store)) {
            String snapshot = "{\"audience\":\"" + source.scopeMarker() + "\"}";
            var insert = new ReManagementAiMapper.BriefingInsert(new ReManagementAiMapper.Briefing(
                    7,null,"汇总","MORNING","2026-12","晨会","汇总数据",snapshot,"RULE_ENGINE",21,"甲"));
            assertThat(management.insertBriefing(insert)).isOne();
            assertThat(management.details(company,insert.getId())).hasSize(1);
            if (source.full()) {
                assertThat(management.details(store,insert.getId())).isEmpty();
                assertThat(management.history(store,null)).isEmpty();
            } else {
                assertThat(management.details(store,insert.getId())).hasSize(1);
                assertThat(management.history(store,null)).hasSize(1);
            }
        }
        var filtered = new ReManagementAiMapper.Access(7,21,false,List.of(5L),true);
        assertThat(management.monthlyOpportunities(filtered,MONTH,MONTH.plusMonths(1))).isEmpty();
    }

    @Test void losingAChildStoreRevokesAnExistingBranchBriefing() {
        var region = new ReManagementAiMapper.Access(7,21,false,List.of(4L,5L));
        var insert = new ReManagementAiMapper.BriefingInsert(new ReManagementAiMapper.Briefing(
                7,4L,"北区","MORNING","2026-12","晨会","原组织业绩",
                "{\"audience\":\"" + region.scopeMarker() + "\"}","RULE_ENGINE",21,"甲"));
        assertThat(management.insertBriefing(insert)).isOne();
        assertThat(management.history(region,4L)).hasSize(1);
        assertThat(management.details(region,insert.getId())).hasSize(1);
        assertThat(management.history(store,4L)).isEmpty();
        assertThat(management.details(store,insert.getId())).isEmpty();
    }

    @Test void bothModelEntryPointsCheckTheLiveGrant() throws Exception {
        var lookup = session.getMapper(ReConversionLookupMapper.class);
        assertThat(management.aiEnabled(7,2)).isFalse();
        try (var sql = session.getConnection().createStatement()) {
            sql.executeUpdate("UPDATE iam_api_resource SET resource_code='biz_real_estate:ai' WHERE tenant_id=7");
            assertThat(management.aiEnabled(7,2)).isTrue();
            assertThat(lookup.aiEnabled(7,2)).isTrue();
            sql.executeUpdate("UPDATE iam_user_role SET deleted=1 WHERE tenant_id=7 AND user_id=2");
        }
        assertThat(management.aiEnabled(7,2)).isFalse();
        assertThat(lookup.aiEnabled(7,2)).isFalse();
    }

    @Test void onlyActiveManagersReceiveTheirOwnTenantAlerts() {
        var lookup = session.getMapper(ReConversionLookupMapper.class);
        assertThat(lookup.candidateProjects(7)).singleElement().satisfies(row -> assertThat(row).containsEntry("project_code","A"));
        assertThat(lookup.alertRecipients(7,101)).containsExactly(2L);
        assertThat(lookup.unreadAlerts(7,2)).singleElement().satisfies(row -> assertThat(row).containsEntry("timeText","12-01 10:29"));
        assertThat(lookup.unreadAlerts(7,1)).isEmpty();
        var destinations = mock(ReNotificationRouteMapper.class);
        var empty = mock(ReConversionLookupMapper.class);
        var service = new RealEstateAiConversionService(empty,null,null,destinations,null,json);
        service.inspectTextForBypassRisk(7L,101L,"示例",21L,"甲","带看","私下返佣");
        verify(empty).alertRecipients(7L,101L);
        verifyNoInteractions(destinations);
    }

    @Test void riskAlertsStopOnRevocationEvenForAnExistingMessage() throws Exception {
        var lookup = session.getMapper(ReConversionLookupMapper.class);
        try (var sql = session.getConnection().createStatement()) {
            sql.executeUpdate("INSERT INTO iam_department(id,tenant_id,parent_id,dept_name,deleted) VALUES (5,7,NULL,'其他门店',0)");
        }
        assertThat(lookup.alertRecipients(7,103)).containsExactly(5L);
        assertThat(lookup.alertRecipients(7,104)).isEmpty();
        assertThat(lookup.alertRecipients(7,101)).containsExactly(2L);
        try (var sql = session.getConnection().createStatement()) {
            sql.executeUpdate("UPDATE iam_api_resource SET deleted=1 WHERE tenant_id=7");
        }
        assertThat(lookup.alertRecipients(7,101)).isEmpty();
        assertThat(lookup.unreadAlerts(7,2)).isEmpty();
    }

    @Test void disablingAStoreOrLeavingEmploymentRemovesRiskInboxAccess() throws Exception {
        var lookup = session.getMapper(ReConversionLookupMapper.class);
        try (var sql = session.getConnection().createStatement()) {
            assertThat(lookup.unreadAlerts(7,2)).hasSize(1);
            sql.executeUpdate("UPDATE iam_department SET status='DISABLED' WHERE tenant_id=7 AND id=4");
            assertThat(lookup.unreadAlerts(7,2)).isEmpty();
            assertThat(lookup.alertRecipients(7,101)).isEmpty();
            sql.executeUpdate("UPDATE iam_role SET role_code='re_app_admin', data_scope_type='ALL' WHERE tenant_id=7 AND id=4");
            assertThat(lookup.unreadAlerts(7,2)).hasSize(1);
            sql.executeUpdate("UPDATE iam_employee SET employee_status='LEFT' WHERE tenant_id=7 AND id=9");
            assertThat(lookup.unreadAlerts(7,2)).isEmpty();
            assertThat(lookup.alertRecipients(7,101)).doesNotContain(2L);
            assertThat(management.aiEnabled(7,2)).isFalse();
        }
    }

    @Test void missingSpaceNeverUsesAnotherKnowledgeBase() {
        var factory = new DefaultListableBeanFactory();
        var facade = mock(AiKnowledgeFacade.class);
        factory.registerSingleton("facade",facade);
        var bridge = new RealEstateKnowledgeRagBridge(factory.getBeanProvider(AiKnowledgeFacade.class));
        assertThat(bridge.retrieve(0L,21L,"资料",2)).isEmpty();
        bridge.ensureDefaultKnowledgeBase(null,21L,true);
        verifyNoInteractions(facade);
    }
}
