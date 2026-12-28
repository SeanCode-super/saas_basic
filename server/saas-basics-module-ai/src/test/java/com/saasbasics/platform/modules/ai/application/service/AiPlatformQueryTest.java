package com.saasbasics.platform.modules.ai.application.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.spring.MybatisSqlSessionFactoryBean;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.auth.DataPermissionContext;
import com.saasbasics.platform.common.auth.DataPermissionProvider;
import com.saasbasics.platform.common.auth.DataPermissionSqlSpec;
import com.saasbasics.platform.common.crm.CustomerPrivacyExtension;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.config.MybatisPlusConfig;
import com.saasbasics.platform.modules.ai.api.AiToolExecutionResult;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.mapper.AiPlatformQueryMapper;
import com.saasbasics.platform.modules.ai.infrastructure.tools.PlatformCrmCustomerSearchTool;
import com.saasbasics.platform.modules.ai.infrastructure.tools.PlatformWorkflowPendingTool;
import com.saasbasics.platform.security.EnterpriseDataPermissionHandler;
import java.sql.Connection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mybatis.spring.SqlSessionTemplate;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

class AiPlatformQueryTest {
    private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules()
            .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);
    private final DataPermissionProvider scopes = mock(DataPermissionProvider.class);
    private final AiChatGatewayService chat = mock(AiChatGatewayService.class);
    private final KnowledgeRagService knowledge = mock(KnowledgeRagService.class);
    private Connection database;
    private TenantAccessContextHolder.Scope tenant;
    private AiPlatformQueryMapper queries;
    private AiProactiveService proactive;
    private final CustomerPrivacyExtension protection = mock(CustomerPrivacyExtension.class);
    private PlatformWorkflowPendingTool workflow;

    @BeforeEach
    void openDatabase() throws Exception {
        var source = new JdbcDataSource();
        source.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE");
        database = source.getConnection();
        new ResourceDatabasePopulator(new ClassPathResource("ai/platform-query.sql")).execute(source);
        var platform = new MybatisPlusConfig();
        var config = new MybatisConfiguration();
        config.setMapUnderscoreToCamelCase(true);
        platform.typeHandlerCustomizer().customize(config);
        var beans = new StaticListableBeanFactory();
        beans.addBean("scopes", scopes);
        var permission = new EnterpriseDataPermissionHandler(beans.getBeanProvider(DataPermissionProvider.class));
        var factory = new MybatisSqlSessionFactoryBean();
        factory.setConfiguration(config);
        factory.setDataSource(source);
        factory.setPlugins(platform.mybatisPlusInterceptor(permission));
        factory.setMapperLocations(new ClassPathResource("mapper/ai/AiPlatformQueryMapper.xml"));
        queries = new SqlSessionTemplate(factory.getObject()).getMapper(AiPlatformQueryMapper.class);
        beans.addBean("protection", protection);
        when(protection.countVisiblePoolCustomers(7L, 21L)).thenReturn(1L);
        proactive = new AiProactiveService(queries, chat, knowledge, null, null,
                beans.getBeanProvider(CustomerPrivacyExtension.class), JSON);
        workflow = new PlatformWorkflowPendingTool(queries, JSON);
        for (String resource : List.of("workflow:task", "workflow:instance")) {
            when(scopes.resolveDataPermission(resource)).thenReturn(DataPermissionSqlSpec.allowAll(7L));
        }
        AuthContext.set(principal(7L, List.of("crm:customer:query", "workflow:definition:query")));
        tenant = TenantAccessContextHolder.openAuthenticated(AuthContext.requirePrincipal());
    }

    @AfterEach
    void closeDatabase() throws Exception {
        DataPermissionContext.clear();
        AuthContext.clear();
        if (tenant != null) tenant.close();
        if (database != null) database.close();
    }

    @Test
    void missingOrFailedPrivacyExtensionStopsSearchAndPoolBriefing() {
        var providers = new StaticListableBeanFactory();
        var extension = providers.getBeanProvider(CustomerPrivacyExtension.class);
        var tool = new PlatformCrmCustomerSearchTool(extension, JSON);
        var briefing = new AiProactiveService(queries, chat, knowledge, null, null, extension, JSON);
        for (boolean unavailable : List.of(true, false)) {
            if (!unavailable) {
                providers.addBean("protection", protection);
                when(protection.searchVisibleCustomers(7L, 21L, "", 10)).thenThrow(new IllegalStateException("private"));
                when(protection.countVisiblePoolCustomers(7L, 21L)).thenThrow(new IllegalStateException("private"));
            }
            var result = tool.execute(7L, 21L, null);
            assertThat(result.success()).isFalse();
            assertThat(result.payloadJson()).isEqualTo("{}");
            assertThat(result.summary()).doesNotContain("private");
            assertThat(briefing.buildTodayBriefing().actionCards()).extracting(card -> card.id())
                    .containsExactly("wf-pending-today");
        }
    }

    @Test
    void pendingApprovalsRespectMineAllJoinedTenantAndTaskOnlyTotals() throws Exception {
        var mine = payload(workflow.execute(7L, 21L, null));
        assertThat(mine.get("scope").asText()).isEqualTo("mine");
        assertThat(mine.findValuesAsText("task_id")).containsExactly("111", "112", "113");
        assertThat(mine.at("/items/0/created_at").asText()).isEqualTo("2026-01-02T00:00:00");
        assertThat(mine.at("/items/0/initiator_dept_name").isNull()).isTrue();
        assertThat(mine.at("/items/1/assignee_name").isNull()).isTrue();
        var all = payload(workflow.execute(7L, 21L, Map.of("scope", "ALL")));
        assertThat(all.findValuesAsText("task_id")).containsExactly("114", "111", "112", "113");
        // 既有总数按本租户任务计，明细还需关联同租户且未删除的流程实例。
        assertThat(all.get("totalPendingTasks").asInt()).isEqualTo(6);
        assertThat(all.get("runningInstances").asInt()).isEqualTo(2);
        var unknown = payload(workflow.execute(7L, 21L, Map.of("scope", "other")));
        assertThat(unknown.get("items")).isEqualTo(mine.get("items"));
    }

    @Test
    void briefingUsesActiveLocalRolesAndPrioritizesMyPendingApprovals() {
        assertThat(queries.findActiveRoleCodes(7L, 21L)).containsExactly("re_advisor");
        assertThat(queries.findActiveRoleCodes(7L, 23L)).isEmpty();
        var briefing = proactive.buildTodayBriefing();
        assertThat(briefing.roleLabel()).isEqualTo("一线置业顾问视角");
        assertThat(briefing.metrics().getFirst().value()).isEqualTo("3");
        assertThat(briefing.actionCards()).extracting(card -> card.priority()).containsExactly("URGENT", "NORMAL");
        assertThat(briefing.actionCards().getLast().metadata()).containsEntry("poolCount", 1L);
    }

    @Test
    void reviewCountsOnlySameInitiatorAndProcessInPastWeekAndKeepsNullFormWarning() {
        var review = proactive.reviewWorkflowInstance(41L);
        assertThat(review.instanceNo()).isEqualTo("WF-01");
        assertThat(review.riskLevel()).isEqualTo("HIGH");
        assertThat(review.checkItems()).filteredOn(item -> item.code().equals("DUPLICATE_FREQUENCY"))
                .singleElement().satisfies(item -> {
                    assertThat(item.status()).isEqualTo("WARN");
                    assertThat(item.detail()).contains("已发起 2 笔");
                });
        for (long id : List.of(47L, 48L)) {
            var invalid = proactive.reviewWorkflowInstance(id);
            assertThat(invalid.checkItems().getFirst().status()).isEqualTo("WARN");
        }
    }

    @Test
    void dataScopeLimitsRowsAndAggregatesEvenWhenAllIsRequested() throws Exception {
        var mine = new DataPermissionSqlSpec();
        mine.addUserId(21L);
        when(scopes.resolveDataPermission("workflow:task")).thenReturn(mine);
        when(scopes.resolveDataPermission("workflow:instance")).thenReturn(mine);
        var tasks = payload(workflow.execute(7L, 21L, Map.of("scope", "all")));
        assertThat(tasks.findValuesAsText("task_id")).containsExactly("111");
        assertThat(tasks.get("totalPendingTasks").asInt()).isOne();
        assertThat(tasks.get("runningInstances").asInt()).isOne();
        assertThat(queries.countMyPendingTasks(7L, 21L)).isOne();
        assertThat(queries.countRecentSimilarInstances(7L, 22L, "COST", 41L)).isZero();
        assertNotFound(48L);
        DataPermissionContext.setSqlSpec(DataPermissionSqlSpec.denyAll(7L));
        assertNotFound(41L);
        assertThat(payload(workflow.execute(7L, 21L, Map.of("scope", "all"))).get("items").size()).isZero();
        verifyNoInteractions(chat, knowledge);
    }

    @Test
    void authenticatedTenantWinsOverParametersAndReviewFailsBeforeAnyModelOrRagCall() throws Exception {
        assertThat(payload(workflow.execute(8L, 21L, null)).get("totalPendingTasks").asInt()).isZero();
        assertThat(queries.findActiveRoleCodes(8L, 21L)).isEmpty();
        assertNotFound(44L);
        assertNotFound(45L);
        assertNotFound(999L);
        AuthContext.clear();
        assertThatThrownBy(proactive::buildTodayBriefing).isInstanceOf(BizException.class)
                .hasFieldOrPropertyWithValue("code", "AUTH_UNAUTHORIZED");
        verifyNoInteractions(chat, knowledge);
    }

    @Test
    void mcpRejectsRevokedPermissionsAndDoesNotTrustTenantFromArguments() {
        var service = new McpServerService(List.of(workflow), JSON);
        String code = "platform.workflow.pending";
        var request = Map.<String, Object>of("id", 1, "method", "tools/call",
                "params", Map.of("name", code, "arguments", Map.of("tenantId", 8)));
        var previous = AuthContext.requirePrincipal();
        var response = JSON.valueToTree(service.handleJsonRpc(request));
        assertThat(response.at("/result/isError").asBoolean(true)).isFalse();
        assertThat(response.at("/result/content/0/text").asText()).contains("3 条").doesNotContain("外租户");
        AuthContext.set(principal(7L, List.of()));
        var denied = JSON.valueToTree(service.handleJsonRpc(request));
        assertThat(denied.at("/error/code").asInt()).isEqualTo(-32003);
        AuthContext.set(previous);
    }

    @Test
    void limitsKeepPerToolBoundsAndDefaults() throws Exception {
        try (var tasks = database.prepareStatement("""
                     INSERT INTO wf_task(id, tenant_id, instance_id, assignee_id, status)
                     VALUES (?, 7, 41, 21, 'OPEN')
                     """)) {
            for (int i = 0; i < 40; i++) {
                tasks.setInt(1, i + 200);
                tasks.addBatch();
            }
            tasks.executeBatch();
        }
        assertThat(payload(workflow.execute(7L, 21L, Map.of("limit", -1))).get("items").size()).isOne();
        assertThat(payload(workflow.execute(7L, 21L, null)).get("items").size()).isEqualTo(10);
        assertThat(payload(workflow.execute(7L, 21L, Map.of("limit", 100))).get("items").size()).isEqualTo(30);
    }

    @Test
    void databaseFailureDoesNotExposeSqlAndRetryReadsRecoveredData() throws Exception {
        try (var statement = database.createStatement()) {
            statement.execute("ALTER TABLE wf_task RENAME TO paused_tasks");
            var result = workflow.execute(7L, 21L, null);
            assertThat(result.success()).isFalse();
            assertThat(result.payloadJson()).isEqualTo("{}");
            assertThat(result.summary()).doesNotContain("SELECT", "wf_task");
            assertThat(proactive.buildTodayBriefing().actionCards()).extracting(card -> card.id())
                    .containsExactly("crm-pool-opportunity");
            statement.execute("ALTER TABLE paused_tasks RENAME TO wf_task");
        }
        assertThat(proactive.buildTodayBriefing().actionCards()).hasSize(2);
    }

    private static AuthPrincipal principal(Long tenantId, List<String> permissions) {
        return new AuthPrincipal(1L, tenantId, "test", 21L, "顾问甲", null, "TENANT_USER", "ONLINE",
                null, permissions, List.of(), List.of(), List.of());
    }

    private static JsonNode payload(AiToolExecutionResult result) throws Exception {
        assertThat(result.success()).as(result.summary()).isTrue();
        return JSON.readTree(result.payloadJson());
    }

    private void assertNotFound(long instanceId) {
        assertThatThrownBy(() -> proactive.reviewWorkflowInstance(instanceId)).isInstanceOf(BizException.class)
                .hasFieldOrPropertyWithValue("code", "WORKFLOW_NOT_FOUND");
    }
}
