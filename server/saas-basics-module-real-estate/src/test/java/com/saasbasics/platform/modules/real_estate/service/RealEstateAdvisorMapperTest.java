package com.saasbasics.platform.modules.real_estate.service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.DataPermissionContext;
import com.saasbasics.platform.common.auth.DataPermissionProvider;
import com.saasbasics.platform.common.auth.DataPermissionSqlSpec;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.config.MybatisPlusConfig;
import com.saasbasics.platform.modules.real_estate.mapper.ReAdvisorDeskMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReAdvisorDeskMapper.Event;
import com.saasbasics.platform.modules.real_estate.mapper.RePracticeMapper;
import com.saasbasics.platform.modules.real_estate.mapper.RePracticeMapper.ReviewScope;
import com.saasbasics.platform.security.EnterpriseDataPermissionHandler;
import java.io.IOException;
import java.time.LocalDateTime;
import java.util.List;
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

public class RealEstateAdvisorMapperTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private final DataPermissionProvider scopes = mock(DataPermissionProvider.class);
    private SqlSession session;
    private ReAdvisorDeskMapper desk;
    private RePracticeMapper practice;
    private TenantAccessContextHolder.Scope tenant;
    private final ReviewScope manager = new ReviewScope(7,21,false,true,List.of(4L,5L),true,true);
    private final ReviewScope personal = new ReviewScope(7,21,false,false,List.of(),false,false);

    // H2 MySQL mode lacks the two JSON scalar functions used by these statements.
    public static String extractJson(String raw, String path) throws IOException {
        if (raw == null) return null;
        var node = JSON.readTree(raw).get(path.substring(2));
        return node == null ? null : node.toString();
    }
    public static String unquoteJson(String raw) throws IOException {
        return raw == null ? null : JSON.readTree(raw).asText();
    }

    @BeforeEach void setup() throws Exception {
        var db = new JdbcDataSource();
        db.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL;DATABASE_TO_UPPER=FALSE;DB_CLOSE_DELAY=-1");
        new ResourceDatabasePopulator(new ClassPathResource("real-estate/advisor-mapper.sql")).execute(db);
        var config = new MybatisConfiguration(new Environment("test", new JdbcTransactionFactory(), db));
        config.setLocalCacheScope(LocalCacheScope.STATEMENT);
        config.setMapUnderscoreToCamelCase(true);
        var factory = new DefaultListableBeanFactory();
        factory.registerSingleton("scopeProvider", scopes);
        when(scopes.resolveDataPermission("real_estate:opportunity")).thenReturn(DataPermissionSqlSpec.allowAll(7L));
        var handler = new EnterpriseDataPermissionHandler(factory.getBeanProvider(DataPermissionProvider.class));
        var platform = new MybatisPlusConfig();
        platform.typeHandlerCustomizer().customize(config);
        config.addInterceptor(platform.mybatisPlusInterceptor(handler));
        for (var type : List.of(ReAdvisorDeskMapper.class, RePracticeMapper.class)) {
            String path = "mapper/real_estate/" + type.getSimpleName() + ".xml";
            try (var in = Resources.getResourceAsStream(path)) {
                new XMLMapperBuilder(in, config, path, config.getSqlFragments()).parse();
            }
            for (var method : type.getDeclaredMethods()) {
                assertThat(config.hasStatement(type.getName() + "." + method.getName())).as(method.getName()).isTrue();
            }
        }
        session = new SqlSessionFactoryBuilder().build(config).openSession(false);
        desk = session.getMapper(ReAdvisorDeskMapper.class);
        practice = session.getMapper(RePracticeMapper.class);
        tenant = TenantAccessContextHolder.openTenant(7L,"home",21L);
    }

    @AfterEach void close() {
        DataPermissionContext.clear();
        if (tenant != null) tenant.close();
        if (session != null) session.close();
    }

    private void request(long client) {
        assertThat(desk.insertEvent(new Event(7,client,21,"HELP","陪访","一起带看","{}",null,null,
                LocalDateTime.now().plusHours(1),null,null,null,null,"help-"+client,LocalDateTime.now()))).isOne();
    }

    @Test void helpResolutionIdempotencyVisibilityAndRollback() {
        request(101);
        assertThat(desk.countAction(7,21,"help-101")).isOne();
        assertThat(desk.countAction(7,22,"help-101")).isZero();
        assertThat(desk.countPendingHelp(7,101,"陪访")).isOne();
        var requests = practice.pendingHelp(manager);
        assertThat(requests).hasSize(1);
        long id = ((Number)requests.getFirst().get("id")).longValue();
        assertThat(desk.countHelpThread(7,101,id)).isOne();
        assertThat(desk.countHelpRequest(7,101,id)).isOne();
        assertThat(desk.countHelpRequest(7,102,id)).isZero();
        assertThat(desk.insertEvent(new Event(7,101,22,"RESOLVE","经理回复","确认","{}",null,id,
                null,null,null,null,null,"resolve-101",LocalDateTime.now()))).isOne();
        assertThat(desk.countHelpThread(7,101,id)).isEqualTo(2);
        assertThat(desk.countPendingHelp(7,101,"陪访")).isZero();
        assertThat(practice.pendingHelp(manager)).isEmpty();
        assertThat(desk.events(7,101,true)).extracting(row->row.get("kind"))
                .containsExactly("RESOLVE","HELP","REVIEW","REVIEW");
        var history = RealEstateAdvisorDesk.withNullableFields(desk.events(7,101,false),"parent","unitId","room","deadline");
        assertThat(history).singleElement().satisfies(row->{
            assertThat(row).containsEntry("detail","常规复盘").containsEntry("parent",null)
                    .containsEntry("unitId",null).containsEntry("room",null).containsEntry("deadline",null);
            assertThat(row.get("facts").toString()).contains("二次沟通");
        });
        session.rollback();
        assertThat(desk.countAction(7,21,"help-101")).isZero();
    }

    @Test void scopeAndRowResolutionCoverOwnerDepartmentsAndInterceptors() {
        for (long id=101;id<=106;id++) request(id);
        assertThat(practice.pendingHelp(manager)).extracting(row->row.get("opportunity"),row->((Number)row.get("canResolve")).intValue())
                .containsExactlyInAnyOrder(tuple(101L,1),tuple(102L,1));
        assertThat(practice.pendingHelp(new ReviewScope(7,21,false,true,List.of(9L),true,true)))
                .extracting(row->row.get("opportunity"),row->((Number)row.get("canResolve")).intValue())
                .containsExactlyInAnyOrder(tuple(101L,0),tuple(103L,1));
        assertThat(practice.pendingHelp(personal)).isEmpty();
        assertThat(practice.pendingHelp(new ReviewScope(7,21,false,true,List.of(),false,true))).isEmpty();
        assertThat(practice.pendingHelp(new ReviewScope(7,21,false,false,List.of(),true,false)))
                .extracting(row->row.get("opportunity"),row->((Number)row.get("canResolve")).intValue())
                .containsExactly(tuple(101L,0));
        assertThat(practice.pendingHelp(new ReviewScope(7,21,true,true,List.of(),false,true))).hasSize(3);
        assertThat(desk.events(8,101,true)).isEmpty();
        assertThat(practice.pendingHelp(new ReviewScope(8,21,true,true,List.of(),true,true))).isEmpty();
        DataPermissionContext.setSqlSpec(DataPermissionSqlSpec.denyAll(7L));
        assertThat(practice.pendingHelp(manager)).isEmpty();
        assertThat(desk.events(7,101,true)).isEmpty();
    }

    @Test void actualHistoryInventoryCommitmentsAndLockedActiveAppointment() {
        assertThat(desk.history(7,101)).singleElement().satisfies(row->assertThat(row).containsEntry("id",11L));
        assertThat(desk.appointments(7,101)).extracting(row->row.get("status")).containsExactly("SCHEDULED","CANCELLED");
        assertThat(desk.quotes(7,101)).extracting(row->((Number)row.get("currentQuote")).intValue()).containsExactly(0,1);
        assertThat(desk.commitments(7,101,21L)).singleElement().satisfies(row->assertThat(row).containsEntry("title","承诺复看"));
        assertThat(desk.commitments(7,101,null)).isEmpty();
        assertThat(desk.lockLiveUnit(7,51)).singleElement().satisfies(row->assertThat(row)
                .containsEntry("location","接待处").containsEntry("label","201").containsEntry("version",3));
        assertThat(desk.lockLiveUnit(7,52)).isEmpty();
        assertThat(desk.insertEvent(new Event(7,101,21,"BOOK","预约","已确认","{}",51L,null,
                null,81L,"member","request",71L,"book-101",LocalDateTime.now()))).isOne();
        assertThat(desk.answers(7,101)).singleElement().satisfies(row->assertThat(row).containsEntry("ref","request"));
        assertThat(desk.countFeedbackAction(7,81,"request","BOOK")).isOne();
        assertThat(desk.countFeedbackAction(7,81,"request","ANSWER")).isZero();
        assertThat(desk.lockActiveVisit(7,101,81,"member")).containsExactly(
                new ReAdvisorDeskMapper.ActiveVisit(72,51,"SCHEDULED",LocalDateTime.of(2027,2,13,10,0)));
        assertThat(desk.lockActiveVisit(7,101,81,"other")).isEmpty();
    }

    @Test void aggregateAndPipelineRespectScopeAndLatestVisibleReview() {
        assertThat(practice.advisors(manager)).extracting(row->row.get("advisor")).containsExactlyInAnyOrder("顾问甲","顾问乙");
        assertThat(practice.advisors(personal)).hasSize(1);
        assertThat(practice.methods(manager)).singleElement().satisfies(row->assertThat(row).containsEntry("step","经理陪谈"));
        assertThat(practice.methods(personal)).singleElement().satisfies(row->assertThat(row).containsEntry("step","二次沟通"));
        assertThat(practice.losses(manager)).singleElement().satisfies(row->assertThat(row).containsEntry("destination","内部去向"));
        assertThat(practice.losses(personal)).singleElement().satisfies(row->assertThat(row).containsEntry("destination","待定"));
        assertThat(practice.pipeline(manager)).singleElement().satisfies(row->assertThat(row).containsEntry("id",102L));
        assertThat(practice.pipeline(personal)).isEmpty();
    }

    @Test void allPracticeStatementsIntersectTheOpportunityResourceEvenForSameStoreAndCte() {
        request(101);
        request(102);
        tenant.close();
        tenant = TenantAccessContextHolder.openTenant(7L,"home",22L);
        var secondAdvisor = new ReviewScope(7,22,false,true,List.of(4L),true,true);
        var self = new DataPermissionSqlSpec();
        self.setTenantId(7L);
        self.addUserId(22L);
        when(scopes.resolveDataPermission("real_estate:opportunity")).thenReturn(self);
        assertThat(practice.pendingHelp(secondAdvisor)).singleElement().satisfies(row->assertThat(row).containsEntry("opportunity",102L));
        assertThat(practice.advisors(secondAdvisor)).singleElement().satisfies(row->assertThat(row).containsEntry("advisor","顾问乙"));
        assertThat(practice.methods(secondAdvisor)).isEmpty();
        assertThat(practice.losses(secondAdvisor)).isEmpty();
        assertThat(practice.pipeline(secondAdvisor)).singleElement().satisfies(row->assertThat(row).containsEntry("id",102L));
        var store = new DataPermissionSqlSpec();
        store.setTenantId(7L);
        store.addOrgUnitId(4L);
        when(scopes.resolveDataPermission("real_estate:opportunity")).thenReturn(store);
        assertThat(practice.pendingHelp(secondAdvisor)).hasSize(2);
        assertThat(practice.advisors(secondAdvisor)).hasSize(2);
        assertThat(practice.methods(secondAdvisor)).hasSize(1);
        assertThat(practice.losses(secondAdvisor)).hasSize(1);
        assertThat(practice.pipeline(secondAdvisor)).hasSize(1);
        when(scopes.resolveDataPermission("real_estate:opportunity")).thenReturn(DataPermissionSqlSpec.denyAll(7L));
        assertThat(practice.pendingHelp(secondAdvisor)).isEmpty();
        assertThat(practice.advisors(secondAdvisor)).isEmpty();
        assertThat(practice.methods(secondAdvisor)).isEmpty();
        assertThat(practice.losses(secondAdvisor)).isEmpty();
        assertThat(practice.pipeline(secondAdvisor)).isEmpty();
    }
}
