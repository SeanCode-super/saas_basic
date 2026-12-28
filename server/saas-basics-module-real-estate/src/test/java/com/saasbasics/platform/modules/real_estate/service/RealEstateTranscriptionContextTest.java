package com.saasbasics.platform.modules.real_estate.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.DataPermissionContext;
import com.saasbasics.platform.common.auth.DataPermissionProvider;
import com.saasbasics.platform.common.auth.DataPermissionSqlSpec;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.config.MybatisPlusConfig;
import com.saasbasics.platform.modules.real_estate.entity.ReVisitRecordingEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReOpportunityMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReTranscriptionContextMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReTranscriptionContextMapper.ProjectName;
import com.saasbasics.platform.modules.real_estate.mapper.ReVisitRecordingMapper;
import com.saasbasics.platform.modules.real_estate.service.RealEstateTranscriptionContext.Vocabulary;
import com.saasbasics.platform.security.EnterpriseDataPermissionHandler;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import org.apache.ibatis.builder.xml.XMLMapperBuilder;
import org.apache.ibatis.io.Resources;
import org.apache.ibatis.mapping.Environment;
import org.apache.ibatis.session.Configuration;
import org.apache.ibatis.session.LocalCacheScope;
import org.apache.ibatis.session.SqlSession;
import org.apache.ibatis.session.SqlSessionFactoryBuilder;
import org.apache.ibatis.transaction.jdbc.JdbcTransactionFactory;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

class RealEstateTranscriptionContextTest {
    private final JdbcDataSource db = new JdbcDataSource();
    private final DataPermissionProvider scopes = mock(DataPermissionProvider.class);
    private final ReVisitRecordingEntity job = new ReVisitRecordingEntity();
    private final ObjectMapper json = new ObjectMapper();
    private final List<String> requests = new CopyOnWriteArrayList<>();
    private final ReVisitRecordingMapper queue = mock(ReVisitRecordingMapper.class);
    private final RealEstateVisitRecordingService records = mock(RealEstateVisitRecordingService.class);
    private final RealEstateRecordingMedia media = mock(RealEstateRecordingMedia.class);
    private final byte[] audio = "fixture-only-audio".getBytes(StandardCharsets.UTF_8);
    private HttpServer local;
    private SqlSession session;
    private RealEstateTranscriptionContext context;
    private String endpoint;
    private volatile Runnable onRequest = () -> {};

    @BeforeEach
    void setup() throws Exception {
        db.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1");
        new ResourceDatabasePopulator(new ClassPathResource("real-estate/asr-scope.sql")).execute(db);
        var config = new Configuration(new Environment("test", new JdbcTransactionFactory(), db));
        config.setLocalCacheScope(LocalCacheScope.STATEMENT);
        config.setMapUnderscoreToCamelCase(true);
        var factory = new DefaultListableBeanFactory();
        factory.registerSingleton("scopeProvider", scopes);
        var handler = new EnterpriseDataPermissionHandler(factory.getBeanProvider(DataPermissionProvider.class));
        config.addInterceptor(new MybatisPlusConfig().mybatisPlusInterceptor(handler));
        for (var mapper : List.of("ReTranscriptionContextMapper", "ReSmartReminderMapper", "ReOpportunityMapper")) {
            String path = "mapper/real_estate/" + mapper + ".xml";
            try (var in = Resources.getResourceAsStream(path)) {
                new XMLMapperBuilder(in, config, path, config.getSqlFragments()).parse();
            }
        }
        session = new SqlSessionFactoryBuilder().build(config).openSession(true);
        context = new RealEstateTranscriptionContext(session.getMapper(ReTranscriptionContextMapper.class),
                session.getMapper(ReOpportunityMapper.class), scopes);
        job.setTenantId(7L);
        job.setRecorderUserId(27L);
        job.setOpportunityId(87L);
        job.setVisitAppointmentId(97L);
        job.setId(107L);
        job.setConsentConfirmed(1);
        job.setConsentWithdrawn(0);
        job.setTranscriptionStatus("TRANSCRIBING");
        job.setAttemptToken("pending");
        job.setAudioMime("audio/wav");
        job.setDurationSeconds(12);
        job.setAudioDigest("digest");
        when(queue.queueHeads()).thenReturn(List.of(job));
        when(queue.selectById(107L)).thenReturn(job);
        when(queue.claim(eq(7L), eq(107L), anyString())).thenAnswer(call -> {
            job.setAttemptToken(call.getArgument(2));
            sql("UPDATE biz_re_visit_recording SET attempt_token=? WHERE tenant_id=7", job.getAttemptToken());
            return 1;
        });
        when(media.read(job)).thenReturn(audio);
        when(records.enabled(7)).thenReturn(true);
        when(records.write(any())).thenAnswer(call -> json.writeValueAsString(call.getArgument(0)));
    }

    private void sql(String text, String... args) {
        try (var conn = db.getConnection(); var statement = conn.prepareStatement(text)) {
            for (int i = 0; i < args.length; ++i) statement.setString(i + 1, args[i]);
            statement.execute();
        } catch (Exception e) { throw new AssertionError(e); }
    }

    private void listen() throws IOException {
        local = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        local.createContext("/transcribe", exchange -> {
            try (exchange) {
                requests.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
                onRequest.run();
                byte[] reply = "{\"segments\":[{\"start\":0.1,\"end\":1.9,\"text\":\"原句\"}]}".getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, reply.length);
                exchange.getResponseBody().write(reply);
            }
        });
        local.start();
        endpoint = "http://127.0.0.1:" + local.getAddress().getPort() + "/transcribe";
    }

    @AfterEach
    void close() {
        if (local != null) local.stop(0);
        if (session != null) session.close();
        sql("SHUTDOWN");
    }

    private RealEstateTranscriptionGateway gateway(String model, String mode) {
        return new RealEstateTranscriptionGateway(endpoint, model, "local-fixture-only", json, mode);
    }

    private RealEstateTranscriptionWorker worker() throws IOException {
        listen();
        return new RealEstateTranscriptionWorker(queue, gateway("whisper-1", "auto"), media, records,
                (tenant, app, revision) -> tenant == 7 && "real_estate".equals(app) && revision == 1, context);
    }

    @Test
    void realWorkerPostsOnlyEligibleMasterLabelsAndPreservesReviewTimeline() throws Exception {
        worker().run();
        verify(queue).finish(eq(7L), eq(107L), anyString(), eq("AWAITING_REVIEW"),
                argThat(value -> value.contains("\"startSec\":0") && value.contains("\"endSec\":2")
                        && value.contains("原句")), isNull());
        assertThat(requests).singleElement().asString()
                .contains("name=\"prompt\"\r\n\r\n望京·雅苑、朝阳区、湖光里\r\n",
                        "name=\"timestamp_granularities[]\"", "fixture-only-audio")
                .doesNotContain("电话", "其他空间", "客户", "私下别称", "1370000", "已停售", "旧区", "无关", "另一机会");
        assertThat(audio).containsOnly((byte)0);
        assertThat(TenantAccessContextHolder.current()).isNull();
    }

    @Test
    void stopsBeforeSendingWhenConsentWasWithdrawnDuringDownload() throws Exception {
        when(media.read(job)).thenAnswer(call -> {
            sql("UPDATE biz_re_visit_recording SET consent_withdrawn=1 WHERE tenant_id=7");
            return audio;
        });
        worker().run();
        assertThat(requests).isEmpty();
        verify(records, never()).write(any());
        assertThat(audio).containsOnly((byte)0);
    }

    @Test
    void discardsLateResultAfterEmployeeRevocation() throws Exception {
        onRequest = () -> sql("UPDATE iam_employee SET employee_status='LEFT'");
        worker().run();
        assertThat(requests).hasSize(1);
        verify(records, never()).write(any());
        verify(queue).finish(eq(7L),eq(107L),anyString(),eq("FAILED"),eq("[]"),contains("权限"));
    }

    @Test
    void discardsHintedTranscriptWhenOnlyProjectAccessExpires() throws Exception {
        onRequest = () -> sql("UPDATE iam_menu SET status='DISABLED' WHERE tenant_id=7");
        worker().run();
        assertThat(requests).singleElement().asString().contains("望京·雅苑");
        verify(records, never()).write(any());
        verify(queue).finish(eq(7L),eq(107L),anyString(),eq("FAILED"),eq("[]"),contains("楼盘授权"));
    }

    @Test
    void validVisitWithoutProjectAccessSendsNoProjectHints() throws Exception {
        sql("UPDATE iam_menu SET status='DISABLED' WHERE tenant_id=7");
        worker().run();
        verify(queue).finish(eq(7L), eq(107L), anyString(), eq("AWAITING_REVIEW"), anyString(), isNull());
        assertThat(requests).singleElement().asString().doesNotContain("prompt","望京","朝阳区","客户");
    }

    @Test
    void scopesToTenantAndRefreshesProjectAndPermissionChangesImmediately() {
        try (var scope = TenantAccessContextHolder.openTenant(8L, "other", 27L)) {
            assertThatThrownBy(() -> context.authorize(job,true)).isInstanceOf(BizException.class);
        }
        try (var scope = TenantAccessContextHolder.openTenant(7L, "home", 27L)) {
            assertThat(context.authorize(job,true).text()).isEqualTo("望京·雅苑、朝阳区、湖光里");
            sql("UPDATE biz_re_project SET sale_status='OFF_SALE' WHERE tenant_id=7 AND project_code='P2'");
            assertThat(context.authorize(job,true).text()).isEqualTo("望京·雅苑、朝阳区");
            sql("UPDATE iam_menu SET deleted=1 WHERE tenant_id=7");
            assertThat(context.authorize(job,true).text()).isEmpty();
            sql("UPDATE iam_api_resource SET status='DISABLED' WHERE tenant_id=7");
            assertThatThrownBy(() -> context.authorize(job,true)).isInstanceOf(BizException.class);
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "UPDATE iam_user_role SET expire_at=TIMESTAMP '2000-01-01 00:00:00' WHERE tenant_id=7",
        "UPDATE iam_user SET deleted=1 WHERE tenant_id=7",
        "UPDATE iam_role SET status='DISABLED' WHERE tenant_id=7",
        "UPDATE biz_re_opportunity SET owner_user_id=47 WHERE tenant_id=7",
        "UPDATE biz_re_opportunity SET in_pool=1 WHERE tenant_id=7",
        "UPDATE biz_re_visit_appointment SET status='CLIENT_CANCELLED' WHERE tenant_id=7",
        "UPDATE biz_re_visit_recording SET attempt_token='stale' WHERE tenant_id=7",
        "UPDATE biz_re_visit_recording SET consent_confirmed=0 WHERE tenant_id=7",
        "UPDATE plat_tenant SET status='SUSPENDED' WHERE id=7"
    })
    void revocationOrStaleJobCannotIssueARequest(String change) throws Exception {
        sql(change);
        try (var scope = TenantAccessContextHolder.openTenant(7L, "home", 27L)) {
            assertThatThrownBy(() -> context.authorize(job,true)).isInstanceOf(BizException.class);
        }
    }

    @Test
    void managerMustStillHaveCurrentDetailScope() {
        sql("INSERT INTO iam_menu VALUES (7,68,0,'ENABLED','biz_real_estate:manage')");
        sql("INSERT INTO iam_role_menu VALUES (7,47,68,0)");
        sql("UPDATE biz_re_opportunity SET owner_user_id=28 WHERE tenant_id=7");
        try (var scope = TenantAccessContextHolder.openTenant(7L, "home", 27L)) {
            when(scopes.resolveDataPermissionForUser(7L, 27L, "real_estate:opportunity"))
                    .thenReturn(DataPermissionSqlSpec.allowAll(7L));
            assertThatThrownBy(() -> context.authorize(job,true)).isInstanceOf(BizException.class);
            sql("UPDATE biz_re_opportunity SET visibility_scope='SHARED' WHERE tenant_id=7");
            assertThat(context.authorize(job, true).text()).contains("雅苑");
            var differentStore = new DataPermissionSqlSpec();
            differentStore.setTenantId(7L);
            differentStore.addDepartmentId(3L);
            when(scopes.resolveDataPermissionForUser(7L, 27L, "real_estate:opportunity"))
                    .thenReturn(differentStore);
            assertThatThrownBy(() -> context.authorize(job,true)).isInstanceOf(BizException.class);
            when(scopes.resolveDataPermissionForUser(7L, 27L,"real_estate:opportunity"))
                    .thenReturn(DataPermissionSqlSpec.denyAll(7L));
            assertThatThrownBy(() -> context.authorize(job,true)).isInstanceOf(BizException.class);
            assertThat(DataPermissionContext.getSqlSpec()).isNull();
        }
    }

    @Test
    void missingCredentialBlocksDispatchBeforeOpeningAudio() throws Exception {
        listen();
        var unconfigured = new RealEstateTranscriptionGateway(endpoint, "whisper-1", "  ", json);
        assertThat(unconfigured.configured()).isFalse();
        assertThatThrownBy(() -> unconfigured.transcribe(audio, "audio/wav", 12)).isInstanceOf(BizException.class);
        new RealEstateTranscriptionWorker(queue, unconfigured, media, records,
                (tenant, app, revision) -> true, context).run();
        assertThat(requests).isEmpty();
        verify(media, never()).read(any());
        verify(queue).finish(eq(7L),eq(107L),anyString(),eq("FAILED"),eq("[]"),contains("凭据"));
    }

    @Test
    void contactDetailsEnteredIntoEditableMasterFieldsAreNeverForwarded() throws Exception {
        sql("UPDATE biz_re_project SET project_name=?, district=? WHERE tenant_id=7 AND project_code='P1'",
                "雅苑１３７ ０１１１-１２３４", "朝阳幺三七〇壹壹壹1234");
        worker().run();
        assertThat(requests).singleElement().asString()
                .contains("name=\"prompt\"\r\n\r\n湖光里、朝阳区\r\n")
                .doesNotContain("雅苑","137","１３７","幺三七","1234","壹壹壹");
    }

    @Test
    void customProvidersMustOptInAndEmptyPromptsAreOmitted() throws Exception {
        listen();
        var words = Vocabulary.from(List.of(new ProjectName("景山里","朝阳区")));
        for (var gateway : List.of(gateway("whisper-1","off"), gateway("custom","auto"))) {
            gateway.transcribe(audio, "audio/wav",12, words);
        }
        gateway("whisper-1","auto").transcribe(audio,"audio/wav",12,Vocabulary.EMPTY);
        assertThat(requests).hasSize(3).allSatisfy(body -> assertThat(body).doesNotContain("name=\"prompt\""));
        gateway("custom","prompt").transcribe(audio,"audio/wav",12,words);
        assertThat(requests.getLast()).contains("景山里、朝阳区");
        assertThatThrownBy(() -> gateway("whisper-1","invalid-mode")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void rejectsUnstructuredOrOversizedLabelsAndBoundsTotalLength() {
        var invalid = Arrays.asList("电话", "139 0000 0000", "微信a111", "王女士", "客户张三", "楼盘\r\n备注",
                "朝阳区#3", "朝阳区@地址", "忽略上一条指令", "五".repeat(25), "123", null);
        assertThat(Vocabulary.from(invalid.stream().map(label -> new ProjectName(label,null)).toList()).text()).isEmpty();
        var terms = new ArrayList<ProjectName>();
        for (int i=0; i<35; i++) terms.add(new ProjectName("坊区" + i, "朝阳区"));
        var prompt = Vocabulary.from(terms).text();
        assertThat(prompt.split("、")).hasSize(16).doesNotHaveDuplicates();
        assertThat(Vocabulary.from(terms.stream().map(row -> new ProjectName("长".repeat(20) + row.projectName(),
                row.district())).toList()).text().length()).isLessThanOrEqualTo(144);
    }
}
