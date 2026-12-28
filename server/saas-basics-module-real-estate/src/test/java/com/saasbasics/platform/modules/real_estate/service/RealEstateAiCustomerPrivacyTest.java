package com.saasbasics.platform.modules.real_estate.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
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
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.common.tenant.TenantFeatureProvider;
import com.saasbasics.platform.config.MybatisPlusConfig;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.ai.application.dto.AiChatRequest;
import com.saasbasics.platform.modules.ai.application.service.AiChatGatewayService;
import com.saasbasics.platform.modules.ai.application.service.AiCopilotOrchestratorService;
import com.saasbasics.platform.modules.ai.application.service.AiMcpGovernanceService;
import com.saasbasics.platform.modules.ai.application.service.AiProactiveService;
import com.saasbasics.platform.modules.ai.application.service.McpServerService;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.mapper.AiPlatformQueryMapper;
import com.saasbasics.platform.modules.ai.infrastructure.tools.PlatformCrmCustomerSearchTool;
import com.saasbasics.platform.modules.real_estate.mapper.ReOpportunityMapper;
import com.saasbasics.platform.security.EnterpriseDataPermissionHandler;
import java.sql.Connection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mybatis.spring.SqlSessionTemplate;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

class RealEstateAiCustomerPrivacyTest {
    private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules()
            .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);
    private final DataPermissionProvider scopes = mock(DataPermissionProvider.class);
    private final TenantFeatureProvider features = mock(TenantFeatureProvider.class);
    private final AiChatGatewayService chat = mock(AiChatGatewayService.class);
    private Connection database;
    private TenantAccessContextHolder.Scope tenant;
    private RealEstateSecurityService privacy;
    private AiProactiveService proactive;
    private PlatformCrmCustomerSearchTool crm;

    @BeforeEach
    void openDatabase() throws Exception {
        var source = new JdbcDataSource();
        source.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE");
        database = source.getConnection();
        new ResourceDatabasePopulator(new ClassPathResource("real-estate/ai-customer-privacy.sql")).execute(source);
        var platform = new MybatisPlusConfig();
        var config = new MybatisConfiguration();
        config.setMapUnderscoreToCamelCase(true);
        platform.typeHandlerCustomizer().customize(config);
        var beans = new StaticListableBeanFactory();
        beans.addBean("scopes", scopes);
        beans.addBean("features", features);
        var permission = new EnterpriseDataPermissionHandler(beans.getBeanProvider(DataPermissionProvider.class));
        var factory = new MybatisSqlSessionFactoryBean();
        factory.setConfiguration(config);
        factory.setDataSource(source);
        factory.setPlugins(platform.mybatisPlusInterceptor(permission));
        factory.setMapperLocations(new ClassPathResource("mapper/real_estate/ReSmartReminderMapper.xml"),
                new ClassPathResource("mapper/real_estate/ReOpportunityMapper.xml"));
        var mapper = new SqlSessionTemplate(factory.getObject()).getMapper(ReOpportunityMapper.class);
        privacy = new RealEstateSecurityService(null, mapper, null, null, beans.getBeanProvider(TenantFeatureProvider.class));
        beans.addBean("privacy", privacy);
        var extensions = beans.getBeanProvider(CustomerPrivacyExtension.class);
        proactive = new AiProactiveService(mock(AiPlatformQueryMapper.class), chat, null, null, null, extensions, JSON);
        crm = new PlatformCrmCustomerSearchTool(extensions, JSON);
        when(features.hasFeature(7L, "crm")).thenReturn(true);
        when(scopes.resolveDataPermission("crm:customer")).thenReturn(DataPermissionSqlSpec.allowAll(7L));
        AuthContext.set(principal(List.of("crm:customer:query", "biz_real_estate:manage")));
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
    void managerCannotInferAnotherAdvisorsPrivateCustomerThroughSearchPaginationOrCounts() throws Exception {
        assertThat(privacy.isSummaryOnlyForViewer(7L, 16L, 21L)).isTrue();
        assertThat(privacy.isSummaryOnlyForViewer(7L, 17L, 21L)).isTrue();
        assertThat(privacy.isSummaryOnlyForViewer(7L, 11L, 21L)).isFalse();
        var all = search(null);
        assertThat(all.findValuesAsText("id")).containsExactly("13", "12", "11");
        assertThat(all.toString()).doesNotContain("私密客户", "隐私行业", "保密等级", "隐私顾问", "外租户");
        assertThat(all.get("totalCustomers").asInt()).isEqualTo(3);
        assertThat(all.get("poolCustomers").asInt()).isOne();
        assertThat(all.at("/levelDistribution/0/level").asText()).isEqualTo("未分级");
        assertThat(all.at("/levelDistribution/0/cnt").asInt()).isEqualTo(2);
        assertThat(all.at("/customers/1/owner_user_name").isNull()).isTrue();
        assertThat(proactive.buildTodayBriefing().actionCards()).singleElement()
                .satisfies(card -> assertThat(card.metadata()).containsEntry("poolCount", 1L));
        assertThat(search(Map.of("keyword", "客户", "limit", 1)).findValuesAsText("id")).containsExactly("13");
        for (String keyword : List.of("私密客户丁", "密客", "隐私行业", "隐私顾问", "C-16", "C-17", "%", "_", "O'Brien")) {
            var hidden = search(Map.of("keyword", keyword));
            assertThat(hidden.get("customers").size()).isZero();
            assertThat(hidden.get("keyword").asText()).isEmpty();
            assertThat(hidden.get("totalCustomers").asInt()).isEqualTo(3);
            assertThat(hidden.get("levelDistribution")).isEqualTo(all.get("levelDistribution"));
        }
    }

    @Test
    void visibleCustomersKeepMaskedSnakeCaseFieldsAndNonKeywordCounts() throws Exception {
        for (String keyword : List.of("同名", "物流", "顾问甲", "C-01")) {
            var payload = search(Map.of("keyword", " " + keyword + " "));
            assertThat(payload.get("keyword").asText()).isEqualTo(keyword);
            assertThat(payload.get("totalCustomers").asInt()).isEqualTo(3);
            assertThat(payload.get("poolCustomers").asInt()).isOne();
            assertThat(payload.get("customers").size()).isOne();
            assertThat(payload.at("/customers/0/customer_code").asText()).isEqualTo("C-01");
            assertThat(payload.at("/customers/0/mobile_masked").asText()).isEqualTo("100****1111");
            assertThat(payload.at("/customers/0/is_pool").asInt()).isZero();
            assertThat(payload.toString()).doesNotContain("10000001111", "外租户");
        }
        var customers = search(null).get("customers");
        assertThat(customers.at("/0/mobile_masked").asText()).isEqualTo("****");
        assertThat(customers.at("/1/mobile_masked").isNull()).isTrue();
        try (var statement = database.prepareStatement("UPDATE crm_customer SET mobile=? WHERE id=13")) {
            for (var entry : Map.of("12345", "12****", "1234567", "12****", "123-4567", "****",
                    " 1234567 ", "12****", "+1234567", "****", "12345678", "123****5678").entrySet()) {
                statement.setString(1, entry.getKey());
                statement.executeUpdate();
                assertThat(search(null).at("/customers/0/mobile_masked").asText()).isEqualTo(entry.getValue());
            }
        }
    }

    @Test
    void owningAnyActiveOpportunityGrantsVisibilityUntilReassigned() throws Exception {
        try (var statement = database.createStatement()) {
            statement.execute("INSERT INTO biz_re_opportunity VALUES (7, 16, 21, 'PUBLIC', 0)");
            assertThat(privacy.isSummaryOnlyForViewer(7L, 16L, 21L)).isFalse();
            assertThat(search(Map.of("keyword", "私密客户丁")).findValuesAsText("id")).containsExactly("16");
            statement.execute("UPDATE biz_re_opportunity SET owner_user_id = 23 WHERE tenant_id = 7 AND primary_customer_id = 16");
            assertThat(privacy.isSummaryOnlyForViewer(7L, 16L, 21L)).isTrue();
            assertThat(search(Map.of("keyword", "私密客户丁")).get("customers").size()).isZero();
        }
    }

    @Test
    void scopeAndPrivacyIntersectBeforeAggregatesAndBriefing() throws Exception {
        var mine = new DataPermissionSqlSpec();
        mine.addUserId(21L);
        when(scopes.resolveDataPermission("crm:customer")).thenReturn(mine);
        var customers = search(null);
        assertThat(customers.findValuesAsText("id")).containsExactly("11");
        assertThat(customers.get("totalCustomers").asInt()).isOne();
        assertThat(customers.get("poolCustomers").asInt()).isZero();
        assertThat(customers.get("levelDistribution").size()).isOne();
        assertThat(proactive.buildTodayBriefing().actionCards()).isEmpty();
        DataPermissionContext.setSqlSpec(DataPermissionSqlSpec.denyAll(7L));
        assertThat(search(null).get("totalCustomers").asInt()).isZero();
    }

    @Test
    void missingEntitlementMismatchedActorAndRevokedMcpAccessFailClosed() {
        var service = new McpServerService(List.of(crm), JSON);
        var request = Map.<String, Object>of("id", 1, "method", "tools/call", "params",
                Map.of("name", crm.toolCode(), "arguments", Map.of("tenantId", 8, "userId", 22)));
        var response = JSON.valueToTree(service.handleJsonRpc(request));
        assertThat(response.at("/result/isError").asBoolean(true)).isFalse();
        assertThat(response.at("/result/content/0/text").asText()).contains("3 条").doesNotContain("外租户", "私密客户");
        assertThat(crm.execute(8L, 21L, null).success()).isFalse();
        assertThat(crm.execute(7L, 22L, null).success()).isFalse();
        when(features.hasFeature(7L, "crm")).thenReturn(false);
        assertThat(crm.execute(7L, 21L, null).success()).isFalse();
        assertThat(proactive.buildTodayBriefing().actionCards()).isEmpty();
        when(features.hasFeature(7L, "crm")).thenReturn(true);
        AuthContext.set(principal(List.of("biz_real_estate:manage")));
        assertThat(crm.execute(7L, 21L, null).success()).isFalse();
        assertThat(JSON.valueToTree(service.handleJsonRpc(request)).at("/error/code").asInt()).isEqualTo(-32003);
    }

    @Test
    void privateFieldsNeverEnterTheCopilotSystemMessage() {
        var tools = mock(AiMcpGovernanceService.class);
        when(tools.findInternalHandler(crm.toolCode())).thenReturn(crm);
        when(chat.hasUsableModel()).thenReturn(true);
        var copilot = new AiCopilotOrchestratorService(chat, tools, null, JSON);
        var request = new AiChatRequest();
        request.setEnableRag(false);
        request.setMessages(List.of(new AiChatRequest.ChatMessage("user", "查看客户")));
        copilot.askSync(request);
        var command = ArgumentCaptor.forClass(AiGatewayFacade.ChatCompletionCommand.class);
        verify(chat).complete(command.capture());
        assertThat(command.getValue().messages().getFirst().content())
                .contains("同名客户", "100****1111").doesNotContain("私密客户", "保密等级", "C-16", "C-17", "外租户");
    }

    @Test
    void visibilityFilterPrecedesLimitAndLookupCountIsIndependentOfHiddenRows() throws Exception {
        try (var customers = database.prepareStatement("INSERT INTO crm_customer(id, tenant_id) VALUES (?, 7)");
             var privateRows = database.prepareStatement("INSERT INTO biz_re_opportunity VALUES (7, ?, 22, 'SUMMARY_ONLY', 0)")) {
            for (int i = 100; i < 180; i++) {
                customers.setInt(1, i);
                customers.addBatch();
                if (i >= 140) {
                    privateRows.setInt(1, i);
                    privateRows.addBatch();
                }
            }
            customers.executeBatch();
            privateRows.executeBatch();
        }
        var capped = search(Map.of("limit", 100));
        assertThat(capped.get("customers").size()).isEqualTo(25);
        assertThat(capped.get("totalCustomers").asInt()).isEqualTo(43);
        assertThat(capped.at("/customers/0/id").asInt()).isEqualTo(139);
        verify(scopes, times(2)).resolveDataPermission("crm:customer");
        assertThat(search(Map.of("limit", 0)).get("customers").size()).isOne();
        assertThat(search(null).get("customers").size()).isEqualTo(10);
    }

    @Test
    void unavailablePrivacyTableReturnsNoDataUntilRestored() throws Exception {
        try (var statement = database.createStatement()) {
            statement.execute("ALTER TABLE biz_re_opportunity RENAME TO paused_opportunities");
            var result = crm.execute(7L, 21L, null);
            assertThat(result.success()).isFalse();
            assertThat(result.payloadJson()).isEqualTo("{}");
            assertThat(result.summary()).doesNotContain("SELECT", "crm_customer", "biz_re_opportunity");
            assertThat(proactive.buildTodayBriefing().actionCards()).isEmpty();
            statement.execute("ALTER TABLE paused_opportunities RENAME TO biz_re_opportunity");
        }
        assertThat(search(null).get("customers").size()).isEqualTo(3);
    }

    private static AuthPrincipal principal(List<String> permissions) {
        return new AuthPrincipal(1L, 7L, "test", 21L, "负责人", null, "TENANT_USER", "ONLINE",
                null, permissions, List.of(), List.of(), List.of());
    }

    private JsonNode search(Map<String, Object> arguments) throws Exception {
        var result = crm.execute(7L, 21L, arguments);
        assertThat(result.success()).as(result.summary()).isTrue();
        return JSON.readTree(result.payloadJson());
    }
}
