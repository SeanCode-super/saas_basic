package com.saasbasics.platform.modules.real_estate.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.auth.DataPermissionContext;
import com.saasbasics.platform.common.auth.DataPermissionProvider;
import com.saasbasics.platform.common.auth.DataPermissionSqlSpec;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.config.MybatisPlusConfig;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.AgentActionExecuteItem;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.AgentExecuteRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.AgentPlanRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.AgentPlanResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReCommercialSuiteDtos.PublicFloorPlanInquiryRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReOpportunityDetailResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.WorkPlanResponse;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReAdvisorAgentMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReAdvisorAgentMapper.Scope;
import com.saasbasics.platform.modules.real_estate.mapper.ReCommercialSuiteMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReDailyQueueMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReIntegrationChannelMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReNotificationRouteMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReOpportunityMapper;
import com.saasbasics.platform.modules.real_estate.mapper.RePreferenceMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReProjectFloorPlanMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReProjectMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReSelectionMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReSelectionResultsMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReUnitMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReWorkPlanMapper;
import com.saasbasics.platform.security.EnterpriseDataPermissionHandler;
import java.io.IOException;
import java.math.BigDecimal;
import java.sql.Connection;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.apache.ibatis.builder.xml.XMLMapperBuilder;
import org.apache.ibatis.exceptions.PersistenceException;
import org.apache.ibatis.io.Resources;
import org.apache.ibatis.mapping.Environment;
import org.apache.ibatis.session.LocalCacheScope;
import org.apache.ibatis.session.SqlSession;
import org.apache.ibatis.session.SqlSessionFactory;
import org.apache.ibatis.session.SqlSessionFactoryBuilder;
import org.apache.ibatis.transaction.jdbc.JdbcTransactionFactory;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mybatis.spring.SqlSessionTemplate;
import org.mybatis.spring.transaction.SpringManagedTransactionFactory;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

public class RealEstateSelectionMapperTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private final DataPermissionProvider permissions = mock(DataPermissionProvider.class);
    private final RealEstateOperationsService operations = mock(RealEstateOperationsService.class);
    private Connection fixture;
    private SqlSessionFactory factory;
    private SqlSession session;
    private ReSelectionMapper selection;
    private ReSelectionResultsMapper results;
    private ReAdvisorAgentMapper agent;
    private ReCommercialSuiteMapper commercial;
    private TenantAccessContextHolder.Scope tenant;

    // H2 lacks the MySQL functions for matching a unit label within the appointment's JSON array.
    public static String jsonQuote(String label) throws IOException {
        return label == null ? null : JSON.writeValueAsString(label);
    }

    public static boolean jsonContains(String labels, String quoted) throws IOException {
        if (labels == null || quoted == null) return false;
        var match = JSON.readTree(quoted);
        for (var label : JSON.readTree(labels)) if (label.equals(match)) return true;
        return false;
    }

    @BeforeEach void setup() throws Exception {
        var db = new JdbcDataSource();
        db.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL;DATABASE_TO_UPPER=FALSE");
        fixture = db.getConnection();
        new ResourceDatabasePopulator(new ClassPathResource("real-estate/selection-mapper.sql")).populate(fixture);
        var config = new MybatisConfiguration(new Environment("test", new JdbcTransactionFactory(), db));
        config.setLocalCacheScope(LocalCacheScope.STATEMENT);
        config.setMapUnderscoreToCamelCase(true);
        var beans = new DefaultListableBeanFactory();
        beans.registerSingleton("permissions", permissions);
        when(permissions.resolveDataPermission("real_estate:opportunity")).thenReturn(DataPermissionSqlSpec.allowAll(7L));
        var handler = new EnterpriseDataPermissionHandler(beans.getBeanProvider(DataPermissionProvider.class));
        var platform = new MybatisPlusConfig();
        platform.typeHandlerCustomizer().customize(config);
        config.addInterceptor(platform.mybatisPlusInterceptor(handler));
        for (var type : List.of(ReSelectionMapper.class, ReSelectionResultsMapper.class,
                ReAdvisorAgentMapper.class, ReCommercialSuiteMapper.class)) {
            String path = "mapper/real_estate/" + type.getSimpleName() + ".xml";
            try (var in = Resources.getResourceAsStream(path)) {
                new XMLMapperBuilder(in, config, path, config.getSqlFragments()).parse();
            }
            for (var method : type.getDeclaredMethods()) {
                assertThat(config.hasStatement(type.getName() + "." + method.getName())).as(method.getName()).isTrue();
            }
        }
        factory = new SqlSessionFactoryBuilder().build(config);
        session = factory.openSession(false);
        selection = session.getMapper(ReSelectionMapper.class);
        results = session.getMapper(ReSelectionResultsMapper.class);
        agent = session.getMapper(ReAdvisorAgentMapper.class);
        commercial = session.getMapper(ReCommercialSuiteMapper.class);
        tenant = TenantAccessContextHolder.openTenant(7L, "home", 21L);
    }

    @AfterEach void close() throws Exception {
        AuthContext.clear();
        DataPermissionContext.clear();
        if (tenant != null) tenant.close();
        if (session != null) session.close();
        if (fixture != null) fixture.close();
    }

    private void login(boolean full, List<Long> departments, String... actions) {
        var actor = new AuthPrincipal(1L, 7L, "home", 21L, "advisor", "advisor", "TENANT", "ENABLED",
                LocalDateTime.now().plusDays(1), Arrays.stream(actions).map(s -> "biz_real_estate:" + s).toList(),
                List.of(), List.of(), List.of());
        AuthContext.set(actor);
        when(operations.scope(actor)).thenReturn(new RealEstateOperationsService.Scope(full, 21L, departments));
    }

    @Test void liveInventoryAndOrderedPriceChangesExcludeStaleConflictsAndOtherTenants() {
        assertThat(selection.liveUnits(7, List.of(5L, 6L, 7L), null, false))
                .extracting(ReUnitEntity::getId).containsExactly(59L, 51L, 52L);
        assertThat(selection.liveUnits(7, List.of(5L, 6L), null, true))
                .extracting(ReUnitEntity::getId).containsExactly(59L, 51L);
        assertThat(selection.liveUnits(7, List.of(5L), 51L, true)).singleElement()
                .satisfies(row -> assertThat(row.getTotalPrice()).isEqualByComparingTo("6300000"));
        assertThat(selection.liveUnits(8, List.of(5L), null, false)).isEmpty();
        assertThat(selection.liveUnits(7, List.of(), null, false)).isEmpty();
        var changes = new ArrayList<ReSelectionMapper.Change>();
        selection.recentChanges(7, row -> changes.add(row.getResultObject()));
        assertThat(changes).extracting(ReSelectionMapper.Change::reopened).containsExactly(false, true);
        assertThat(changes.getFirst().previousPrice()).isEqualByComparingTo("6500000");
        assertThat(changes.getFirst().currentPrice()).isEqualByComparingTo("6300000");
        assertThat(changes.getFirst().changedAt()).isBefore(selection.databaseTime());
    }

    @Test void validFeedbackDecisionsAndOutstandingTasksAreScoped() {
        var ids = List.of(101L, 102L, 103L);
        assertThat(selection.completedActions(7, ids)).containsExactly(new ReSelectionMapper.FeedbackAction("valid", "ANSWER"));
        assertThat(selection.rejectedUnits(7, ids)).containsExactlyInAnyOrder(
                new ReSelectionMapper.Rejection(101, 55), new ReSelectionMapper.Rejection(102, 52));
        assertThat(selection.pendingTasks(7, 21, ids)).containsExactly(101L);
        assertThat(selection.stalledDeliveries(7, 21, ids)).singleElement().satisfies(row -> {
            assertThat(row.opportunityId()).isEqualTo(101);
            assertThat(row.lastShown()).isAfter(selection.databaseTime().minusDays(9));
        });
        assertThat(selection.rejectedUnits(7, List.of())).isEmpty();
        assertThat(selection.completedActions(7, List.of())).isEmpty();
        assertThat(selection.pendingTasks(7, 21, List.of())).isEmpty();
        assertThat(selection.stalledDeliveries(7, 21, List.of())).isEmpty();
    }

    @Test void planVersionAndDeliveryAreAtomicAndRollBackOnDuplicate() {
        var ids = List.of(101L);
        assertThat(selection.insertPlan(7, 101, "{\"revision\":1}", 21)).isOne();
        assertThat(selection.revisePlan(7, 101, 1, "{\"revision\":2}", 21)).isOne();
        assertThat(selection.revisePlan(7, 101, 1, "{}", 21)).isZero();
        assertThat(selection.recordNeeds(7, 101, 21, "{}", "save", selection.databaseTime())).isOne();
        assertThat(selection.plans(7, ids)).singleElement().satisfies(plan -> {
            assertThat(plan.payload()).isEqualTo("{\"revision\":2}");
            assertThat(plan.updatedAt()).isNotNull();
        });
        assertThat(selection.plans(7, List.of())).isEmpty();
        assertThat(selection.plans(8, ids)).isEmpty();
        var unit = selection.lockUnit(7, 51);
        assertThat(unit.live).isTrue();
        assertThat(unit.getTotalPrice()).isEqualByComparingTo("6300000");
        assertThat(unit.project.getId()).isEqualTo(5L);
        assertThat(unit.project.getDistrict()).isEqualTo("东区");
        assertThat(selection.lockUnit(7, 53).live).isFalse();
        assertThat(selection.lockUnit(7, 56)).isNull();
        assertThat(selection.lockUnit(8, 51)).isNull();
        var delivery = new ReSelectionMapper.Delivery(7, 101, 21, null, 5, 51, 3, 1, "", BigDecimal.TEN);
        assertThat(selection.insertDelivery(delivery)).isOne();
        assertThat(selection.deliveryCount(7, 101, 3)).isOne();
        assertThatThrownBy(() -> selection.insertDelivery(delivery)).isInstanceOf(PersistenceException.class);
        session.rollback();
        assertThat(selection.deliveryCount(7, 101, 3)).isZero();
        assertThat(selection.plans(7, ids)).isEmpty();
        assertThat(selection.recordNeeds(7, 101, 21, "{}", "save", selection.databaseTime())).isOne();
    }

    @Test void summaryOnlyCannotSaveOrPresentEvenForTheOwner() {
        login(false, List.of(4L), "query", "ai", "followup");
        var row = new ReDailyQueueMapper.RadarRow();
        row.setId(101L);
        row.setVisibilityScope("SUMMARY_ONLY");
        var access = mock(RealEstateSalesAccess.class);
        when(access.lock(AuthContext.get(), 101L, true)).thenReturn(row);
        var preferences = mock(RePreferenceMapper.class);
        var queue = mock(ReDailyQueueMapper.class);
        var service = new RealEstateSelection(null, null, null, preferences, null, null, queue,
                access, null, null, JSON, selection, agent, null, null);
        var needs = new RealEstateSelection.Needs("", "", 0, 0, 0, 0, 0, "", "", Map.of());
        var draft = new RealEstateSelection.Plan(0, needs, List.of(), Map.of());
        var shown = new RealEstateSelection.Presented(3, Map.of(51L, new BigDecimal("6300000")));
        assertThatThrownBy(() -> service.save(101L, draft)).isInstanceOf(BizException.class).hasMessageContaining("不可跟进");
        assertThatThrownBy(() -> service.present(101L, shown)).isInstanceOf(BizException.class).hasMessageContaining("不可跟进");
        verifyNoInteractions(preferences, queue);
        assertThat(selection.plans(7, List.of(101L))).isEmpty();
        assertThat(selection.deliveryCount(7, 101, 3)).isZero();
    }

    @Test void concurrentPlanEditsAdmitOnlyOneWriterForTheInitialRevision() throws Exception {
        selection.insertPlan(7, 101, "{}", 21);
        session.commit();
        var ready = new CountDownLatch(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var edits = List.of(21L, 22L).stream().map(user -> pool.submit(() -> {
                try (var context = TenantAccessContextHolder.openTenant(7L, "home", user);
                     var other = factory.openSession(false)) {
                    var mapper = other.getMapper(ReSelectionMapper.class);
                    ready.countDown();
                    assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
                    int written = mapper.revisePlan(7, 101, 1, "{\"user\":" + user + "}", user);
                    other.commit();
                    return written;
                }
            })).toList();
            assertThat(List.of(edits.getFirst().get(10, TimeUnit.SECONDS), edits.getLast().get(10, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(0, 1);
        }
        assertThat(selection.revisePlan(7, 101, 2, "{}", 21)).isOne();
    }

    @Test void reportCountsFirstDeliveriesNetReceiptsAndOwnPaidCommissionOnce() {
        login(true, List.of(), "query", "ai", "team", "cash_review", "commission_review");
        var service = new RealEstateSelectionResults(results, operations);
        var report = service.report(30, true);
        var total = report.total();
        assertThat(total.presented()).isEqualTo(4);
        assertThat(total.customers()).isEqualTo(3);
        assertThat(total.visits()).isEqualTo(2);
        assertThat(total.orders()).isOne();
        assertThat(total.quotes()).isOne();
        assertThat(total.signed()).isOne();
        assertThat(total.passed()).isOne();
        assertThat(total.inactive()).isEqualTo(2);
        assertThat(total.daysToSign()).isEqualTo(3.0);
        assertThat(total.cash()).isEqualByComparingTo("120.50");
        assertThat(total.commission()).isEqualByComparingTo("12.25");
        assertThat(report.groups()).filteredOn(row -> row.name().equals("户型待核")).singleElement()
                .satisfies(row -> assertThat(row.presented()).isEqualTo(2));
        assertThat(service.report(30, false).total().presented()).isEqualTo(2);
    }

    @Test void reportIntersectsTeamDepartmentResourceAndFinanceVisibility() {
        var service = new RealEstateSelectionResults(results, operations);
        login(false, List.of(4L), "query", "ai", "team", "cash_review", "commission_self");
        var team = service.report(30, true).total();
        assertThat(team.presented()).isEqualTo(3);
        assertThat(team.cash()).isNull();
        assertThat(team.commission()).isNull();
        var own = service.report(30, false).total();
        assertThat(own.presented()).isEqualTo(2);
        assertThat(own.commission()).isEqualByComparingTo("12.25");
        login(false, List.of(), "query", "ai", "team");
        assertThat(service.report(30, true).total().presented()).isEqualTo(2);
        var self = new DataPermissionSqlSpec();
        self.setTenantId(7L);
        self.addUserId(22L);
        when(permissions.resolveDataPermission("real_estate:opportunity")).thenReturn(self);
        login(true, List.of(), "query", "ai", "team");
        assertThat(service.report(30, true).total().presented()).isOne();
        when(permissions.resolveDataPermission("real_estate:opportunity")).thenReturn(DataPermissionSqlSpec.denyAll(7L));
        assertThat(service.report(30, true).groups()).isEmpty();
    }

    @Test void agentMatchesOnlyPermittedCustomersAndRechecksBeforeEditing() {
        var own = new Scope(7, 21, false, true, List.of(4L));
        var team = new Scope(7, 21, true, false, List.of(4L));
        var all = new Scope(7, 21, true, true, List.of());
        assertThat(agent.visibleOpportunities(own, null)).singleElement().satisfies(row -> {
            assertThat(row.id()).isEqualTo(101L);
            assertThat(row.customerName()).isEqualTo("测试甲");
        });
        assertThat(agent.visibleOpportunities(team, null)).extracting(ReAdvisorAgentMapper.Opportunity::id)
                .containsExactly(101L, 102L);
        assertThat(agent.visibleOpportunities(all, null)).extracting(ReAdvisorAgentMapper.Opportunity::id)
                .containsExactly(101L, 102L, 103L);
        assertThat(agent.visibleOpportunities(all, 104L)).isEmpty();
        assertThat(agent.visibleOpportunities(new Scope(8, 21, true, true, List.of()), 101L)).isEmpty();
        assertThat(agent.lockOpportunity(team, 102L)).isEqualTo(102L);
        assertThat(agent.lockOpportunity(team, 103L)).isNull();
        assertThat(agent.lockOpportunity(all, 104L)).isNull();
        when(permissions.resolveDataPermission("real_estate:opportunity")).thenReturn(DataPermissionSqlSpec.denyAll(7L));
        assertThat(agent.visibleOpportunities(all, 101L)).isEmpty();
        assertThat(agent.lockOpportunity(all, 101L)).isNull();
    }

    @Test void advisorPlanRejectsAnExplicitOtherStoreCustomerBeforeAnyRetrievalOrAuditWrite() {
        login(false, List.of(4L), "query", "ai");
        var knowledge = mock(RealEstateKnowledgeRagBridge.class);
        var service = new RealEstateAdvisorAgentService(agent, null, operations, null, null, knowledge,
                new DefaultListableBeanFactory().getBeanProvider(AiGatewayFacade.class), JSON);
        assertThatThrownBy(() -> service.plan(new AgentPlanRequest("看房", 103L))).isInstanceOf(BizException.class);
        verifyNoInteractions(knowledge);
        assertThat(service.listHistory()).isEmpty();
        var plan = service.plan(new AgentPlanRequest("测试北苑看房", 101L));
        assertThat(plan.planId()).isPositive();
        assertThat(plan.resolvedCustomerName()).isEqualTo("测试甲");
        assertThat(plan.matchedUnits()).singleElement().satisfies(unit -> assertThat(unit.unitId()).isEqualTo(59));
        assertThat(service.listHistory()).singleElement().satisfies(row -> assertThat(row.planId()).isEqualTo(plan.planId()));
    }

    @Test void advisorHistoryKeysOwnershipAndOptionalProjectFiltersAreEnforced() {
        assertThat(agent.projects(7)).extracting(ReAdvisorAgentMapper.Project::id).containsExactly(5L, 6L);
        assertThat(agent.availableUnits(7, 6L)).extracting(ReAdvisorAgentMapper.AvailableUnit::unitId).containsExactly(59L);
        assertThat(agent.availableUnits(7, 7L)).isEmpty();
        assertThat(agent.availableUnits(7, null)).extracting(ReAdvisorAgentMapper.AvailableUnit::unitId)
                .containsExactlyInAnyOrder(51L, 52L, 59L);
        var key = new ReAdvisorAgentMapper.PlanKey();
        var plan = new ReAdvisorAgentMapper.Plan(7, 21, "advisor", null, "跟进", "{}", "RULE_AGENT");
        assertThat(agent.insertPlan(plan, key)).isOne();
        assertThat(key.id).isPositive();
        assertThat(agent.history(new Scope(7, 22, false, false, List.of()))).isEmpty();
        assertThat(agent.history(new Scope(8, 21, false, false, List.of()))).isEmpty();
        assertThat(agent.history(new Scope(7, 21, false, false, List.of()))).singleElement().satisfies(row -> {
            assertThat(row.executedAt()).isNull();
            assertThat(row.opportunityId()).isNull();
            assertThat(row.createdAt()).isNotNull();
            assertThat(row.status()).isEqualTo("PLANNED");
        });
        assertThat(agent.completePlan(7, 22, key.id, 102L, "{}")).isZero();
        assertThat(agent.completePlan(8, 21, key.id, 101L, "{}")).isZero();
        assertThat(agent.completePlan(7, 21, key.id, 101L, "{}")).isOne();
        assertThat(agent.completePlan(7, 21, key.id, null, "{}")).isZero();
        assertThat(agent.history(new Scope(7, 21, false, false, List.of()))).singleElement().satisfies(row -> {
            assertThat(row.planId()).isEqualTo(key.id);
            assertThat(row.opportunityId()).isEqualTo(101);
            assertThat(row.executedAt()).isNotNull();
            assertThat(row.status()).isEqualTo("EXECUTED");
        });
        session.rollback();
        assertThat(agent.history(new Scope(7, 21, false, false, List.of()))).isEmpty();
    }

    @Test void commercialDirectoryAndFeedbackCheckTenantOwnershipExpiryAndRevocation() {
        assertThat(commercial.firstPoolId(7)).isEqualTo(2);
        assertThat(commercial.firstUserId(7)).isEqualTo(21);
        assertThat(commercial.firstPoolId(8)).isNull();
        assertThat(commercial.firstUserId(8)).isNull();
        assertThat(commercial.activeAdvisorId(7, 20)).isNull();
        assertThat(commercial.activeAdvisorId(7, 21)).isEqualTo(21);
        assertThat(commercial.userDisplayName(7, 20L)).isEqualTo("已离任");
        assertThat(commercial.userDisplayName(7, 22L)).isEqualTo("second");
        assertThat(commercial.userDisplayName(8, 21L)).isNull();
        assertThat(commercial.leadNotificationUsers(7, 105)).containsExactlyInAnyOrder(21L, 22L, 23L);
        var now = selection.databaseTime();
        assertThat(commercial.ownedFeedback(7, 21, null, now)).singleElement().satisfies(row -> {
            assertThat(row.getId()).isEqualTo(81);
            assertThat(row.getMemberFeedbackJson()).isEqualTo("{}");
        });
        assertThat(commercial.ownedFeedback(7, 21, 102L, now)).isEmpty();
        assertThat(commercial.ownedFeedback(7, 22, 104L, now)).isEmpty();
        assertThat(commercial.ownedFeedback(8, 21, 101L, now)).isEmpty();
        when(permissions.resolveDataPermission("real_estate:opportunity")).thenReturn(DataPermissionSqlSpec.denyAll(7L));
        assertThat(commercial.ownedFeedback(7, 21, null, now)).isEmpty();
    }

    @Test void unauthorizedAndInactiveUsersCannotReceivePoolAlerts() throws Exception {
        try (var statement = fixture.createStatement()) {
            statement.executeUpdate("UPDATE biz_re_pool_config SET scope_type='STORE',scope_ref_id=4 WHERE tenant_id=7 AND id=2");
            statement.executeUpdate("UPDATE iam_user_role SET expire_at=TIMESTAMPADD(DAY,-1,NOW()) WHERE tenant_id=7 AND user_id=22");
        }
        assertThat(commercial.leadNotificationUsers(7, 105)).containsExactly(21L);
    }

    @Test void missingPlanAndWithdrawnAiMustFailBeforeDispatch() throws Exception {
        login(false, List.of(4L), "query", "ai", "followup");
        var knowledge = mock(RealEstateKnowledgeRagBridge.class);
        var service = new RealEstateAdvisorAgentService(agent, null, operations, null, null, knowledge,
                new DefaultListableBeanFactory().getBeanProvider(AiGatewayFacade.class), JSON);
        var action = new AgentActionExecuteItem("act_1", "DRAFT_WECHAT_MESSAGE", true, Map.of());
        assertThatThrownBy(() -> service.execute(new AgentExecuteRequest(null, null, List.of(action))))
                .isInstanceOf(BizException.class);
        try (var statement = fixture.createStatement()) {
            statement.executeUpdate("UPDATE iam_role_api SET deleted=1 WHERE tenant_id=7 AND api_resource_id=2");
        }
        assertThatThrownBy(() -> service.plan(new AgentPlanRequest("看房", 101L))).isInstanceOf(BizException.class);
        verifyNoInteractions(knowledge);
    }

    private RealEstateAdvisorAgentService advisor(ReAdvisorAgentMapper mapper, RealEstateOpportunityService opportunities,
                                                 RealEstateFollowUpAndVisitService activities) {
        return new RealEstateAdvisorAgentService(mapper, null, operations, opportunities, activities,
                mock(RealEstateKnowledgeRagBridge.class), new DefaultListableBeanFactory().getBeanProvider(AiGatewayFacade.class), JSON);
    }

    private AgentExecuteRequest confirmation(AgentPlanResponse plan) {
        return new AgentExecuteRequest(plan.planId(), plan.resolvedOpportunityId(), plan.actions().stream()
                .map(a -> new AgentActionExecuteItem(a.actionId(), a.toolType(), a.selected(), a.params())).toList());
    }

    @Test void executionBindsOwnerCustomerAndActionAndRechecksCreateAndAi() throws Exception {
        login(false, List.of(4L), "query", "ai", "followup", "create", "update");
        var opportunities = mock(RealEstateOpportunityService.class);
        var activities = mock(RealEstateFollowUpAndVisitService.class);
        var service = transactionalAdvisor(springSession(), opportunities, activities);
        var create = confirmation(service.plan(new AgentPlanRequest("新建王先生", null)));
        var update = confirmation(service.plan(new AgentPlanRequest("调整预算650万", 101L)));
        var first = update.actions().getFirst();
        assertThat(first.toolType()).isEqualTo("UPDATE_OPPORTUNITY");
        assertThat(create.actions().getFirst().toolType()).isEqualTo("CREATE_OPPORTUNITY");
        assertThat(agent.lockPlan(7, 22, update.planId())).isNull();
        assertThat(agent.lockPlan(8, 21, update.planId())).isNull();
        session.commit(true);
        var forged = new AgentActionExecuteItem(first.actionId(), first.toolType(), true, Map.of("budgetMax", 1));
        for (var invalid : List.of(
                new AgentExecuteRequest(update.planId(), 102L, update.actions()),
                new AgentExecuteRequest(update.planId(), 101L, List.of(first, first)),
                new AgentExecuteRequest(update.planId(), 101L, List.of(forged)),
                new AgentExecuteRequest(update.planId(), 101L, create.actions()))) {
            assertThatThrownBy(() -> service.execute(invalid)).isInstanceOf(BizException.class);
        }
        login(false, List.of(4L), "query", "ai", "followup");
        assertThatThrownBy(() -> service.execute(create)).isInstanceOf(BizException.class);
        login(false, List.of(4L), "query", "ai", "followup", "create", "update");
        try (var statement = fixture.createStatement()) {
            statement.executeUpdate("UPDATE iam_role_api SET deleted=1 WHERE tenant_id=7 AND api_resource_id=3");
            assertThatThrownBy(() -> service.execute(create)).isInstanceOf(BizException.class);
            statement.executeUpdate("UPDATE iam_role_api SET deleted=1 WHERE tenant_id=7 AND api_resource_id=2");
        }
        assertThatThrownBy(() -> service.execute(update)).isInstanceOf(BizException.class);
        assertThatThrownBy(service::listHistory).isInstanceOf(BizException.class);
        verifyNoInteractions(opportunities, activities);
        assertThat(agent.lockPlan(7, 21, update.planId()).status()).isEqualTo("PLANNED");
        assertThat(agent.lockPlan(7, 21, create.planId()).executionResultJson()).isNull();
    }

    private SqlSessionTemplate springSession() {
        var config = factory.getConfiguration();
        config.setEnvironment(new Environment("spring", new SpringManagedTransactionFactory(), config.getEnvironment().getDataSource()));
        return new SqlSessionTemplate(factory);
    }

    private RealEstateAdvisorAgentService transactionalAdvisor(SqlSessionTemplate sql, RealEstateOpportunityService opportunities,
                                                               RealEstateFollowUpAndVisitService activities) {
        var proxy = new ProxyFactory(advisor(sql.getMapper(ReAdvisorAgentMapper.class), opportunities, activities));
        var transaction = new TransactionInterceptor();
        transaction.setTransactionManager(new DataSourceTransactionManager(factory.getConfiguration().getEnvironment().getDataSource()));
        transaction.setTransactionAttributeSource(new AnnotationTransactionAttributeSource());
        proxy.addAdvice(transaction);
        return (RealEstateAdvisorAgentService) proxy.getProxy();
    }

    @Test void concurrentConfirmationsDispatchOnceAndReturnTheSameReceipt() throws Exception {
        login(false, List.of(4L), "query", "ai", "followup");
        var actor = AuthContext.get();
        var activities = mock(RealEstateFollowUpAndVisitService.class);
        var created = mock(WorkPlanResponse.class);
        when(created.id()).thenReturn(900L);
        when(activities.createWorkPlan(any())).thenReturn(created);
        var service = transactionalAdvisor(springSession(), null, activities);
        var request = confirmation(service.plan(new AgentPlanRequest("明天提醒我", null)));
        var ready = new CountDownLatch(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var receipts = List.of(1, 2).stream().map(i -> pool.submit(() -> {
                try (var context = TenantAccessContextHolder.openTenant(7L, "home", 21L)) {
                    AuthContext.set(actor);
                    ready.countDown();
                    assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
                    return service.execute(request);
                } finally {
                    AuthContext.clear();
                    DataPermissionContext.clear();
                }
            })).toList();
            var first = receipts.getFirst().get(10, TimeUnit.SECONDS);
            assertThat(receipts.getLast().get(10, TimeUnit.SECONDS)).isEqualTo(first);
            assertThat(first.failedCount()).isZero();
            assertThat(first.receipts().getFirst().targetId()).isEqualTo(900);
        }
        verify(activities).createWorkPlan(any());
        assertThat(service.listHistory()).singleElement().satisfies(item -> assertThat(item.status()).isEqualTo("EXECUTED"));
        var changed = new AgentExecuteRequest(request.planId(), null, List.of(request.actions().getLast()));
        assertThatThrownBy(() -> service.execute(changed)).isInstanceOf(BizException.class);
    }

    @Test void receiptFailureRollsBackTheBusinessWriteAndLeavesPlanRetryable() throws Exception {
        login(false, List.of(4L), "query", "ai", "followup");
        var activities = mock(RealEstateFollowUpAndVisitService.class);
        var sql = springSession();
        var service = transactionalAdvisor(sql, null, activities);
        var request = confirmation(service.plan(new AgentPlanRequest("明天提醒我", null)));
        var created = mock(WorkPlanResponse.class);
        when(created.id()).thenReturn(901L);
        var writes = sql.getMapper(ReSelectionMapper.class);
        when(activities.createWorkPlan(any())).thenAnswer(call -> {
            assertThat(writes.insertPlan(7, 101, "{}", 21)).isOne();
            return created;
        });
        try (var statement = fixture.createStatement()) {
            statement.executeUpdate("ALTER TABLE biz_re_ai_agent_execution ADD CONSTRAINT test_failure CHECK (status='PLANNED')");
        }
        assertThatThrownBy(() -> service.execute(request)).isInstanceOf(DataAccessException.class)
                .hasMessageMatching("(?is).*test_failure.*");
        verify(activities).createWorkPlan(any());
        assertThat(writes.plans(7, List.of(101L))).isEmpty();
        assertThat(service.listHistory()).singleElement().satisfies(item -> assertThat(item.status()).isEqualTo("PLANNED"));
    }

    private final class CommercialFixture {
        final AiGatewayFacade gateway = mock(AiGatewayFacade.class);
        final ReProjectFloorPlanEntity floor = new ReProjectFloorPlanEntity();
        final ReProjectEntity project = new ReProjectEntity();
        final ReOpportunityEntity opportunity = new ReOpportunityEntity();
        final ReWorkPlanMapper tasks = mock(ReWorkPlanMapper.class);
        final ReNotificationRouteMapper alerts = mock(ReNotificationRouteMapper.class);
        final ReProjectFloorPlanMapper floors = mock(ReProjectFloorPlanMapper.class);
        final DefaultListableBeanFactory beans = new DefaultListableBeanFactory();
        final Map<String, String> tokens = new HashMap<>();
        final RealEstateCommercialSuiteService service;

        @SuppressWarnings("unchecked")
        CommercialFixture() {
            TableInfoHelper.initTableInfo(new MapperBuilderAssistant(factory.getConfiguration(), "floor"), ReProjectFloorPlanEntity.class);
            var projects = mock(ReProjectMapper.class);
            var records = mock(ReOpportunityMapper.class);
            var opportunities = mock(RealEstateOpportunityService.class);
            var created = mock(ReOpportunityDetailResponse.class);
            when(created.id()).thenReturn(123L);
            when(opportunities.createOpportunity(any(), eq(null))).thenReturn(created);
            project.setTenantId(7L);
            project.setId(5L);
            project.setProjectName("测试项目");
            project.setSaleStatus("ON_SALE");
            when(projects.selectOne(any())).thenReturn(project);
            floor.setTenantId(7L);
            floor.setProjectId(5L);
            floor.setId(51L);
            floor.setImageUrl("/floor-plans/layout-3r2h2b.svg");
            when(floors.selectOne(any())).thenReturn(floor);
            opportunity.setTenantId(7L);
            opportunity.setId(123L);
            when(records.selectById(123L)).thenReturn(opportunity);
            when(records.updateById(opportunity)).thenReturn(1);
            when(tasks.insert(any(ReWorkPlanEntity.class))).thenReturn(1);
            when(alerts.insert(any(ReNotificationRouteEntity.class))).thenReturn(1);
            var redis = mock(StringRedisTemplate.class);
            ValueOperations<String, String> values = mock(ValueOperations.class);
            when(redis.opsForValue()).thenReturn(values);
            when(values.setIfAbsent(anyString(), anyString(), eq(Duration.ofDays(7)))).thenAnswer(call ->
                    tokens.putIfAbsent(call.getArgument(0), call.getArgument(1)) == null);
            when(values.get(anyString())).thenAnswer(call -> tokens.get(call.getArgument(0)));
            beans.registerSingleton("redis", redis);
            beans.registerSingleton("gateway", gateway);
            // The image upload is not one persistence transaction. A single open MySQL
            // REPEATABLE_READ test session would hide a committed revocation from the second check.
            var currentGrants = springSession().getMapper(ReAdvisorAgentMapper.class);
            service = new RealEstateCommercialSuiteService(floors, projects, mock(ReUnitMapper.class),
                    null, null, mock(ReIntegrationChannelMapper.class), null, records, tasks, null, alerts, opportunities,
                    beans.getBeanProvider(AiGatewayFacade.class), commercial, currentGrants, JSON, beans.getBeanProvider(StringRedisTemplate.class));
        }

        PublicFloorPlanInquiryRequest inquiry(String token) {
            return new PublicFloorPlanInquiryRequest("测试预约", "13800000000", null, null, 23L, token);
        }
    }

    @Test void posterBindsTheIssuerTenantAndFloorAndIgnoresVisitorSpecifiedAdvisor() {
        login(false, List.of(4L), "query", "create", "followup");
        var f = new CommercialFixture();
        String token = f.service.issueFloorPlanPoster(5L, 51L).posterToken();
        assertThat(token).hasSize(32);
        assertThat(f.tokens.values()).containsExactly("21");
        assertThat(f.service.getPublicFloorPlan(51L, token).advisorUserId()).isEqualTo(21);
        assertThat(f.service.getPublicFloorPlan(51L, token).imageUrl()).isNull();
        assertThat(f.service.getPublicFloorPlan(51L, token).balconyCount()).isNull();
        assertThat(f.service.getPublicFloorPlan(51L, "23").advisorUserId()).isNull();
        f.floor.setId(52L);
        assertThat(f.service.getPublicFloorPlan(52L, token).advisorUserId()).isNull();
        f.floor.setId(51L);
        f.floor.setTenantId(8L);
        assertThat(f.service.getPublicFloorPlan(51L, token).advisorUserId()).isNull();
        f.floor.setTenantId(7L);
        AuthContext.clear();
        assertThatThrownBy(() -> f.service.issueFloorPlanPoster(5L, 51L)).isInstanceOf(BizException.class);
        var result = f.service.submitPublicFloorPlanInquiry(51L, f.inquiry(token));
        assertThat(result.submitted()).isTrue();
        assertThat(f.opportunity.getInPool()).isZero();
        assertThat(f.opportunity.getOwnerUserId()).isEqualTo(21);
        verify(f.tasks).insert(any(ReWorkPlanEntity.class));
        verify(f.alerts).insert(any(ReNotificationRouteEntity.class));
        assertThat(AuthContext.get()).isNull();
    }

    @Test void legacyExpiredOrRevokedPosterCanOnlyUseThePool() throws Exception {
        login(false, List.of(4L), "query", "create", "followup");
        var f = new CommercialFixture();
        var expired = f.service.issueFloorPlanPoster(5L, 51L);
        f.tokens.clear();
        for (String token : Arrays.asList(null, expired.posterToken(), "23")) {
            assertThat(f.service.getPublicFloorPlan(51L, token).advisorUserId()).isNull();
            assertThat(f.service.submitPublicFloorPlanInquiry(51L, f.inquiry(token)).assignedAdvisorName()).isNull();
            assertThat(f.opportunity.getInPool()).isOne();
            assertThat(f.opportunity.getCurrentPoolId()).isEqualTo(2L);
        }
        var revoked = f.service.issueFloorPlanPoster(5L, 51L);
        session.commit(true);
        try (var statement = fixture.createStatement()) {
            statement.executeUpdate("UPDATE iam_employee SET employee_status='INACTIVE' WHERE tenant_id=7 AND id=121");
        }
        assertThatThrownBy(() -> f.service.issueFloorPlanPoster(5L, 51L)).isInstanceOf(BizException.class);
        assertThat(f.service.getPublicFloorPlan(51L, revoked.posterToken()).advisorUserId()).isNull();
        assertThat(f.service.submitPublicFloorPlanInquiry(51L, f.inquiry(revoked.posterToken())).assignedAdvisorName()).isNull();
        assertThat(f.opportunity.getInPool()).isOne();
        verifyNoInteractions(f.tasks, f.alerts);
    }

    @Test void withdrawnAiStopsBothImageAndDictationBeforeAnyGatewayInteraction() throws Exception {
        var f = new CommercialFixture();
        var file = new MockMultipartFile("image", "layout.jpg", "image/jpeg", new byte[]{1});
        var selectionService = new RealEstateSelection(null, null, null, null, null, null, null,
                null, null, null, JSON, selection, agent, f.beans.getBeanProvider(AiGatewayFacade.class), null);
        login(false, List.of(4L), "query", "unit");
        assertThatThrownBy(() -> f.service.aiParseFloorPlanImage(5L, file)).isInstanceOf(BizException.class);
        login(false, List.of(4L), "query", "unit", "ai");
        try (var statement = fixture.createStatement()) {
            statement.executeUpdate("UPDATE iam_role_api SET deleted=1 WHERE tenant_id=7 AND api_resource_id=2");
        }
        assertThatThrownBy(() -> f.service.aiParseFloorPlanImage(5L, file)).isInstanceOf(BizException.class);
        assertThatThrownBy(() -> selectionService.interpret(new RealEstateSelection.Dictation("两居室"))).isInstanceOf(BizException.class);
        verifyNoInteractions(f.gateway);
    }

    @Test void floorPlanUploadRechecksAiAfterReadingTheImage() {
        login(false, List.of(4L), "query", "unit", "ai");
        var f = new CommercialFixture();
        var upload = new MockMultipartFile("image", "layout.jpg", "image/jpeg", new byte[]{1}) {
            @Override public byte[] getBytes() throws java.io.IOException {
                try (var statement = fixture.createStatement()) {
                    statement.executeUpdate("UPDATE iam_role_api SET deleted=1 WHERE tenant_id=7 AND api_resource_id=2");
                } catch (java.sql.SQLException failure) {
                    throw new AssertionError(failure);
                }
                return super.getBytes();
            }
        };
        assertThatThrownBy(() -> f.service.aiParseFloorPlanImage(5L, upload))
                .isInstanceOf(BizException.class).hasMessageContaining("授权");
        verifyNoInteractions(f.gateway);
    }

    @Test void archivedProjectCannotExposeItsPictureOrReceiveAnInquiry() {
        login(false, List.of(4L), "query", "create", "followup");
        var f = new CommercialFixture();
        f.project.setSaleStatus("OFF_SALE");
        assertThatThrownBy(() -> f.service.issueFloorPlanPoster(5L, 51L)).isInstanceOf(BizException.class);
        assertThatThrownBy(() -> f.service.loadPublicFloorPlanImage(51L)).isInstanceOf(BizException.class);
        assertThatThrownBy(() -> f.service.getPublicFloorPlan(51L, null)).isInstanceOf(BizException.class);
        assertThatThrownBy(() -> f.service.submitPublicFloorPlanInquiry(51L, f.inquiry(null))).isInstanceOf(BizException.class);
        verifyNoInteractions(f.tasks, f.alerts);
    }

    @Test void knowledgeAndModelReceiveOnlySelectedFactsAndNeverTheContactOrRawInstruction() {
        login(false, List.of(4L), "query", "ai");
        var f = new CommercialFixture();
        var knowledge = mock(RealEstateKnowledgeRagBridge.class);
        var service = new RealEstateAdvisorAgentService(agent, null, operations, null, null, knowledge,
                f.beans.getBeanProvider(AiGatewayFacade.class), JSON);
        when(f.gateway.hasUsableModel()).thenReturn(true);
        String raw = "测试甲 13800000000 微信私号wx_secret abc@example.com 周末看房问首付";
        service.plan(new AgentPlanRequest(raw, 101L));
        var query = org.mockito.ArgumentCaptor.forClass(String.class);
        var command = org.mockito.ArgumentCaptor.forClass(AiGatewayFacade.ChatCompletionCommand.class);
        verify(knowledge).retrieve(eq(7L), eq(21L), query.capture(), eq(3));
        verify(f.gateway).complete(command.capture());
        for (String input : List.of(query.getValue(), command.getValue().messages().getLast().content())) {
            assertThat(input).contains("预约带看", "首付")
                    .doesNotContain(raw, "测试甲", "13800000000", "wx_secret", "abc@example.com");
        }
    }

    @Test void imageExtractionRejectsFailureAndPreservesOnlyObservedFields() {
        login(false, List.of(4L), "query", "unit", "ai");
        var f = new CommercialFixture();
        var file = new MockMultipartFile("image", "layout.jpg", "image/jpeg", new byte[]{1});
        when(f.gateway.extractFromImage(any()))
                .thenThrow(new IllegalStateException("offline"))
                .thenReturn(new AiGatewayFacade.VisionExtractionOutput(false, null, "{}", "offline"))
                .thenReturn(new AiGatewayFacade.VisionExtractionOutput(true, "fixture", "{\"areaSqm\":-25}", null))
                .thenReturn(new AiGatewayFacade.VisionExtractionOutput(true, "fixture", "{\"roomStructure\":\"两居\",\"balconyCount\":0}", null));
        for (int i = 0; i < 3; i++) {
            assertThatThrownBy(() -> f.service.aiParseFloorPlanImage(5L, file)).isInstanceOf(BizException.class)
                    .hasMessageContaining("手工填写");
        }
        var result = f.service.aiParseFloorPlanImage(5L, file);
        assertThat(result.roomStructure()).isEqualTo("两居");
        assertThat(result.balconyCount()).isZero();
        assertThat(result.bedrooms()).isNull();
        assertThat(result.areaSqm()).isNull();
        assertThat(result.orientation()).isNull();
        assertThat(result.efficiencyRate()).isNull();
        assertThat(result.aiPitchScript()).isNull();
        assertThat(result.highlights()).isEmpty();
        verifyNoInteractions(f.floors);
    }
}
