package com.saasbasics.platform.real_estate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.saasbasics.platform.SaasBasicsApplication;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.common.tenant.TenantAppAccess;
import com.saasbasics.platform.modules.crm.service.CrmService;
import com.saasbasics.platform.modules.real_estate.controller.RealEstateOpportunityController;
import com.saasbasics.platform.modules.real_estate.controller.RealEstatePublicShareController;
import com.saasbasics.platform.modules.real_estate.dto.*;
import com.saasbasics.platform.modules.real_estate.dto.ReEnterpriseAndGroupDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReFinanceAndServiceDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReMapDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.*;
import com.saasbasics.platform.modules.real_estate.service.*;
import com.saasbasics.platform.modules.tenant.dto.TenantAppSubscribeRequest;
import com.saasbasics.platform.modules.tenant.service.TenantAppService;
import com.saasbasics.platform.security.TenantFeatureGuardInterceptor;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.LocalDate;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.method.HandlerMethod;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest(classes = SaasBasicsApplication.class)
@Testcontainers(disabledWithoutDocker = true)
class RealEstateModuleIntegrationTest {

    @Container
    static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.3.0")
            .withDatabaseName("saas_basics")
            .withUsername("root")
            .withPassword("root");

    static final java.util.concurrent.atomic.AtomicInteger asrCalls = new java.util.concurrent.atomic.AtomicInteger();
    static final java.util.concurrent.atomic.AtomicBoolean breakNextTranscription = new java.util.concurrent.atomic.AtomicBoolean();
    static com.sun.net.httpserver.HttpServer fixtureAsr;
    private static final String FIXTURE_ASR_TOKEN = java.util.UUID.randomUUID().toString();

    static synchronized String asrEndpoint() {
        if (fixtureAsr == null) {
            try {
                fixtureAsr = com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1", 0), 0);
                fixtureAsr.createContext("/segments", exchange -> {
                    String request = new String(exchange.getRequestBody().readAllBytes(), java.nio.charset.StandardCharsets.ISO_8859_1);
                    boolean valid = request.contains("RIFF") && request.contains("verbose_json")
                            && ("Bearer " + FIXTURE_ASR_TOKEN).equals(exchange.getRequestHeaders().getFirst("Authorization"));
                    asrCalls.incrementAndGet();
                    String body = breakNextTranscription.getAndSet(false) ? "{\"segments\":[]}" : """
                            {"segments":[{"start":0.1,"end":0.7,"text":"这套很安静"},{"start":0.8,"end":1.5,"text":"我们预算最多二百六十万"},{"start":1.5,"end":1.7,"text":"这套临街我不考虑"},{"start":1.7,"end":2.0,"text":"再看看"}]}
                            """;
                    byte[] data = body.getBytes(java.nio.charset.StandardCharsets.UTF_8);
                    exchange.sendResponseHeaders(valid ? 200 : 422, data.length);
                    try (var out = exchange.getResponseBody()) { out.write(data); }
                });
                fixtureAsr.start();
            } catch (java.io.IOException e) { throw new IllegalStateException(e); }
        }
        return "http://127.0.0.1:"+fixtureAsr.getAddress().getPort()+"/segments";
    }

    @org.junit.jupiter.api.AfterAll
    static void stopAsr() { if (fixtureAsr != null) fixtureAsr.stop(0); }

    static byte[] fixtureWav() {
        int samples = 16000;
        var out = java.nio.ByteBuffer.allocate(44 + samples * 2).order(java.nio.ByteOrder.LITTLE_ENDIAN);
        out.put("RIFF".getBytes()).putInt(36 + samples * 2).put("WAVEfmt ".getBytes());
        out.putInt(16).putShort((short)1).putShort((short)1).putInt(8000).putInt(16000).putShort((short)2).putShort((short)16);
        out.put("data".getBytes()).putInt(samples * 2);
        for (int i=0;i<samples;i++) out.putShort((short)(600 * Math.sin(2 * Math.PI * 440 * i/8000)));
        return out.array();
    }

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("saas.real-estate.asr.url", RealEstateModuleIntegrationTest::asrEndpoint);
        registry.add("saas.real-estate.asr.token", () -> FIXTURE_ASR_TOKEN);
        registry.add("saas.real-estate.asr.poll-ms", () -> "1800000");
        registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
        registry.add("spring.datasource.username", MYSQL::getUsername);
        registry.add("spring.datasource.password", MYSQL::getPassword);
    }

    @Autowired JdbcTemplate jdbc;
    @Autowired TenantAppService tenantAppService;
    @Autowired TenantAppAccess tenantAppAccess;
    @Autowired RealEstateOpportunityService opportunityService;
    @Autowired RealEstateSecurityService securityService;
    @Autowired RealEstateOpportunityController controller;
    @Autowired TenantFeatureGuardInterceptor featureGuard;
    @Autowired CrmService crmService;
    @Autowired RealEstateProjectAndInventoryService projectService;
    @Autowired RealEstateMapService mapService;
    @Autowired com.saasbasics.platform.modules.real_estate.mapper.ReProjectMapper mapProjectMapper;
    @Autowired RealEstateTradeAndMatchService tradeService;
    @Autowired RealEstateFinanceAndOaService financeService;
    @Autowired RealEstateEnterpriseService enterpriseService;
    @Autowired com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService operations;
    @Autowired RealEstatePoolAndTransferService poolService;
    @Autowired RealEstateV13CompletionService v13Service;
    @Autowired RealEstateVisitRecordingService recordingService;
    @Autowired RealEstateFollowUpAndVisitService followupService;
    @Autowired RealEstateTranscriptionWorker recordingWorker;
    @Autowired com.saasbasics.platform.modules.real_estate.mapper.ReVisitRecordingMapper recordingQueue;
    @org.junit.jupiter.api.io.TempDir java.nio.file.Path temporaryStorage;
    @Autowired RealEstatePublicShareController publicShareController;

    private TenantAccessContextHolder.Scope loginAs(long tenantId, String tenantCode, long userId,
                                                      String username, List<String> permissions) {
        var principal = new AuthPrincipal(
                tenantId, tenantId, tenantCode, userId, username, username,
                "TENANT", "ENABLED", LocalDateTime.now().plusHours(2),
                permissions, List.of(), List.of(), List.of()
        );
        AuthContext.set(principal);
        return TenantAccessContextHolder.openAuthenticated(principal);
    }

    @Test
    void placeSearchFiltersCityAndTenantBeforeLimitingAndResolvesAddressAndRegisteredNames() {
        long tenant = 6081L;
        String insert = "INSERT INTO biz_re_project(tenant_id,project_code,project_name,registered_name,city,district,address,sales_office_address,longitude,latitude,coord_system) VALUES (?,?,?,?,?,?,?,?,119.55,39.95,'WGS84')";
        for (int i = 0; i < 12; i++) jdbc.update(insert, tenant, "Q-B"+i, "海滨花园", null, "天津市", "和平区", "外市路", "接待处");
        jdbc.update(insert, tenant, "Q-H", "海滨花园", "滨海居住区备案名", "秦皇岛市", "海港区", "燕山大街27号", "西港路88号");
        jdbc.update(insert, tenant, "Q-2", "环海二期", null, "秦皇岛", "北戴河区", "北戴河100%_实景路", "接待处");
        for (int i = 0; i < 12; i++) jdbc.update(insert, tenant, "Q-A"+i, "海滨花园", null, "唐山", "路北区", "外市路", "接待处");
        jdbc.update(insert, tenant+1, "Q-FOREIGN", "海滨花园", null, "秦皇岛市", "海港区", "外租户路", null);
        try (var ignored = loginAs(tenant, "place-search", 89L, "地图经办人", List.of("biz_real_estate:query"))) {
            for (String query : List.of("海滨花园", "居住区备案", "海港区", "燕山大街", "西港路")) {
                assertThat(mapProjectMapper.searchPlaces(tenant, query, "秦皇岛")).singleElement().satisfies(p -> {
                    assertThat(p.getCity()).isEqualTo("秦皇岛市"); assertThat(p.getAddress()).isEqualTo("燕山大街27号");
                    assertThat(p.getSalesOfficeAddress()).isEqualTo("西港路88号");
                });
            }
            assertThat(mapProjectMapper.searchPlaces(tenant, "%_", "秦皇岛")).singleElement().satisfies(p ->
                    assertThat(p.getProjectName()).isEqualTo("环海二期"));
            assertThat(mapProjectMapper.searchPlaces(tenant, "外租户", "秦皇岛")).isEmpty();
        }
    }

    @Test
    void defaultPlaceHttpSearchFindsTheActualOsmPolygonWithoutCredentialsOrProjectSeed() throws Exception {
        long tenant = 6082L;
        try (var ignored = loginAs(tenant, "place-search-default", 89L, "地图经办人", List.of("biz_real_estate:query"))) {
            assertThat(mapProjectMapper.searchPlaces(tenant, "玉带湾", "秦皇岛")).isEmpty();
            var mvc = org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(
                    new com.saasbasics.platform.modules.real_estate.controller.RealEstateMapController(mapService)).build();
            var query = org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/real-estate/map/place-search").param("keyword", "玉带湾");
            var response = mvc.perform(query).andReturn().getResponse();
            assertThat(response.getStatus()).isEqualTo(200);
            var data = json.readTree(response.getContentAsByteArray()).path("data");
            assertThat(data.path("status").asText()).isEqualTo("COMPLETE");
            assertThat(data.path("sources")).extracting(s -> s.path("source").asText()).containsExactly("LOCAL_PROJECT", "OSM_REGIONAL");
            var actual = data.path("items").get(0);
            assertThat(actual.path("sourceUrl").asText()).isEqualTo("https://www.openstreetmap.org/way/957169040");
            assertThat(actual.path("name").asText()).isEqualTo("玉带湾");
            assertThat(actual.path("city").asText()).isEqualTo("秦皇岛市");
            assertThat(actual.path("district").asText()).isEqualTo("海港区");
            assertThat(actual.path("placeType").asText()).isEqualTo("住宅区");
            assertThat(actual.path("address").asText()).isEmpty();
            assertThat(actual.path("wgs84Lng").decimalValue()).isBetween(new BigDecimal("119.55"), new BigDecimal("119.56"));
            assertThat(actual.path("wgs84Lat").decimalValue()).isBetween(new BigDecimal("39.95"), new BigDecimal("39.96"));
        }
    }

    @Test
    void cityDirectoryPaginatesRealOnSaleProjectsAndPreservesUnknownPositionsAndCurrentInventory() throws Exception {
        long tenant = 6085L, first = 8608500L;
        String insert = "INSERT INTO biz_re_project(id,tenant_id,project_code,project_name,registered_name,city,district,address,sales_office_address,sale_mode,sale_status,longitude,latitude,coord_system,deleted) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)";
        var projects = new java.util.ArrayList<Object[]>();
        for (int i = 0; i < 213; i++) {
            String system = i == 2 ? "UNKNOWN" : i == 4 ? "GCJ02" : i == 5 ? "BD09" : "WGS84";
            projects.add(new Object[]{first+i, tenant, "DIR-"+i, "沿海项目"+i, "备案-"+i, i%2==0?"秦皇岛市":"秦皇岛", "海港区",
                    i==0?"潮汐100%_路":"滨海大道"+i, "案场-"+i, i==4?"AGENCY":"SELF_MANAGED", "ON_SALE",
                    i==0?null:i==3?0:119.55, i<2?null:i==3?0:39.95,system,0});
        }
        jdbc.batchUpdate(insert, projects);
        jdbc.update(insert,first+300,tenant,"DIR-TS","唐山已建档",null,"唐山市","路北区",null,null,"SELF_MANAGED","ON_SALE",null,null,"GCJ02",0);
        for (int i=0;i<4;i++) jdbc.update(insert,first+310+i,tenant,"DIR-S"+i,"已停或未开 "+i,null,"秦皇岛市","海港区",null,null,"SELF_MANAGED",
                List.of("PRE_SALE","PAUSED","SOLD_OUT","ON_SALE").get(i),119.5,39.9,"GCJ02",i==3?1:0);
        jdbc.update(insert,first+400,tenant+1,"DIR-X","其他租户楼盘",null,"秦皇岛","海港区",null,null,"SELF_MANAGED","ON_SALE",119.4,39.9,"GCJ02",0);
        String units = "INSERT INTO biz_re_unit(tenant_id,project_id,building_code,room_no,unit_label,total_price,unit_status,external_conflict_flag,last_verified_at,deleted) VALUES (?,?,'A',?,?,?, ?,?,TIMESTAMPADD(HOUR,?,CURRENT_TIMESTAMP),?)";
        for (int i=0;i<7;i++) jdbc.update(units,tenant,first+4,"R"+i,"A-"+i,100000+i,
                i==3?"LOCKED":i==4?"SOLD":"AVAILABLE",i==2?1:0,i==5?-48:-1,i==6?1:0);
        jdbc.update(units,tenant+1,first+4,"FOREIGN","其他租户房号",600000,"AVAILABLE",0,-1,0);
        try (var ignored=loginAs(tenant,"city-directory",17L,"经办人",List.of("biz_real_estate:query","biz_real_estate:unit"))) {
            var model = siteImage(40);
            projectDossier.bind(first+4,null,new SandtableSave(model.assetId(),model.nodes()));
            jdbc.update("UPDATE biz_re_project SET sandtable_id=? WHERE id IN (?,?)",model.assetId(),first+4,first+5);
            var cities = mapService.projectCities();
            assertThat(cities).containsExactly(new ProjectCity("秦皇岛市",213,209), new ProjectCity("北京市",0,0), new ProjectCity("唐山市",1,0));
            var initial = mapService.configuredSalesCities();
            var edited = mapService.saveSalesCities(new SalesCitiesRequest(initial, List.of("北京市","北京","杭州市")));
            assertThat(edited).containsExactly("北京市","杭州市");
            assertThat(mapService.projectCities()).containsExactly(new ProjectCity("北京市",0,0), new ProjectCity("杭州市",0,0),
                    new ProjectCity("秦皇岛市",213,209), new ProjectCity("唐山市",1,0));
            assertThatThrownBy(() -> mapService.saveSalesCities(new SalesCitiesRequest(initial, List.of("上海市"))))
                    .isInstanceOf(BizException.class).hasMessageContaining("城市名单已被其他人修改");
            mapService.saveSalesCities(new SalesCitiesRequest(edited, List.of()));
            assertThat(mapService.projectCities()).containsExactly(new ProjectCity("秦皇岛市",213,209),new ProjectCity("唐山市",1,0));
            var page1=mapService.projectDirectory(null,"",null,500);
            assertThat(page1.items()).hasSize(200); assertThat(page1.hasMore()).isTrue();
            assertThat(page1.nextBeforeId()).isEqualTo(first+13);
            var page2=mapService.projectDirectory("秦皇岛","",page1.nextBeforeId(),200);
            assertThat(page2.items()).hasSize(13); assertThat(page2.hasMore()).isFalse(); assertThat(page2.nextBeforeId()).isNull();
            var all = java.util.stream.Stream.concat(page1.items().stream(),page2.items().stream()).toList();
            assertThat(all).extracting(ProjectDirectoryItem::projectId).doesNotHaveDuplicates();
            assertThat(all).allMatch(row->row.saleStatus().equals("ON_SALE"));
            assertThat(all.stream().filter(row->row.wgs84Lng()!=null)).hasSize(209);
            assertThat(mapService.projectDirectory("秦皇岛市","潮汐100%_路",null,10).items()).singleElement().satisfies(row->{
                assertThat(row.projectId()).isEqualTo(first); assertThat(row.wgs84Lng()).isNull(); assertThat(row.gcj02Lat()).isNull();
                assertThat(row.address()).isEqualTo("潮汐100%_路"); assertThat(row.totalUnitCount()).isZero();});
            var withModel=all.stream().filter(row->row.projectId()==first+4).findFirst().orElseThrow();
            assertThat(withModel.saleMode()).isEqualTo("AGENCY"); assertThat(withModel.hasModel()).isTrue();
            assertThat(withModel.wgs84Lng()).isNotEqualByComparingTo(withModel.gcj02Lng());
            assertThat(withModel.availableUnitCount()).isEqualTo(2); assertThat(withModel.totalUnitCount()).isEqualTo(6);
            assertThat(withModel.minTotalPrice()).isEqualByComparingTo("100000"); assertThat(withModel.maxTotalPrice()).isEqualByComparingTo("100001");
            assertThat(all.stream().filter(row->row.projectId()==first+5).findFirst().orElseThrow().hasModel()).isFalse();
            assertThat(mapService.projectDirectory("唐山",null,null,20).items()).singleElement().satisfies(row->assertThat(row.coordSystem()).isNull());
            assertThat(mapService.projectDirectory("秦皇岛市","玉带湾",null,20).items()).isEmpty();
            assertThat(mapService.projectDirectory("秦皇岛市","其他租户",null,20).items()).isEmpty();
            assertThat(projectService.getProjectDetail(first+311,false).saleStatus()).isEqualTo("PAUSED");
            jdbc.update("UPDATE biz_re_unit SET unit_status='LOCKED' WHERE tenant_id=? AND project_id=? AND room_no='R0'",tenant,first+4);
            assertThat(mapService.projectDirectory("秦皇岛市","案场-4",null,80).items().stream().filter(row->row.projectId()==first+4)
                    .findFirst().orElseThrow().availableUnitCount()).isEqualTo(1);
        }
        try (var other = loginAs(tenant + 1,"city-directory-other",19L,"经办人", List.of("biz_real_estate:query"))) {
            assertThat(mapService.configuredSalesCities()).containsExactly("秦皇岛市","北京市");
        }
    }

    @Test
    void inventoryBrowserPagesRealUnitsAndAccountsForLocksConflictsFreshnessAndTenantScope() {
        long tenant = 6095L, project = 8610950L, roomBase = 9620950L;
        String projectSql = "INSERT INTO biz_re_project(id,tenant_id,project_code,project_name,city,sale_status,inventory_freshness_hours) VALUES(?,?,?,?,'秦皇岛市','ON_SALE',6)";
        jdbc.update(projectSql, project, tenant, "INV-A", "有房源");
        jdbc.update(projectSql, project + 1, tenant, "INV-B", "待录盘");
        jdbc.update(projectSql, project + 2, tenant + 1, "INV-X", "其他租户盘");
        String roomSql = """
                INSERT INTO biz_re_unit(id,tenant_id,project_id,building_code,room_no,unit_label,floor_no,
                  layout_text,orientation,area_sqm,total_price,unit_status,external_conflict_flag,last_verified_at,deleted)
                VALUES(?,?,?,?,?,?,12,'三室两厅','南',89.7,1836099.5,?,?,TIMESTAMPADD(HOUR,?,CURRENT_TIMESTAMP),?)
                """;
        var rooms = new java.util.ArrayList<Object[]>();
        for (int i = 0; i < 108; i++) {
            String building = i < 100 ? "1号楼" : "11号楼";
            String room = i == 42 ? "40%_2" : "房" + i;
            Integer hoursAgo = i == 5 ? null : Integer.valueOf(i == 4 ? -7 : -1);
            rooms.add(new Object[]{roomBase+i, tenant, project, building, room, building+"-"+room,
                    i == 2 ? "LOCKED" : "AVAILABLE", i == 3 ? 1 : 0, hoursAgo, i == 107 ? 1 : 0});
        }
        jdbc.batchUpdate(roomSql, rooms);
        jdbc.update(roomSql,roomBase+108,tenant+1,project,"外店楼","外部","外部", "AVAILABLE",0,-1,0);
        var permissions = List.of("biz_real_estate:query");
        try (var ignored = loginAs(tenant, "inventory-test", 51L, "顾问", permissions)) {
            var first = projectService.inventoryPage(project, null, null, false, null, 1000);
            assertThat(first.items()).hasSize(100);
            assertThat(first.nextBeforeId()).isEqualTo(roomBase + 7);
            assertThat(first.totalUnits()).isEqualTo(107);
            assertThat(first.availableUnits()).isEqualTo(103);
            assertThat(first.inventoryFreshnessHours()).isEqualTo(6);
            assertThat(first.buildings()).containsExactlyInAnyOrder(new InventoryBuilding("1号楼", 100, 96), new InventoryBuilding("11号楼", 7, 7));
            var tail = projectService.inventoryPage(project, null, "", false, first.nextBeforeId(), 100);
            assertThat(tail.hasMore()).isFalse(); assertThat(tail.nextBeforeId()).isNull();
            assertThat(tail.items()).hasSize(7);
            assertThat(tail.items().stream().map(InventoryRoom::id)).doesNotContainAnyElementsOf(first.items().stream().map(InventoryRoom::id).toList());
            assertThat(tail.items()).extracting(InventoryRoom::availability)
                    .containsExactly("SALEABLE", "STALE", "STALE", "CONFLICT", "UNAVAILABLE", "SALEABLE", "SALEABLE");
            var filtered = projectService.inventoryPage(project, " 1号楼 ", "%_", true, null, 20);
            assertThat(filtered.items()).singleElement().satisfies(row -> {
                assertThat(row.id()).isEqualTo(roomBase + 42);
                assertThat(row.areaSqm()).isEqualByComparingTo("89.7");
                assertThat(row.layoutText()).isEqualTo("三室两厅");
                assertThat(row.totalPrice()).isEqualByComparingTo("1836099.5");
                assertThat(row.currency()).isEqualTo("CNY");
            });
            assertThat(filtered.totalUnits()).isEqualTo(first.totalUnits());
            assertThat(projectService.inventoryPage(project,"11号楼","房2",false,null,20).items()).isEmpty();
            assertThat(projectService.inventoryPage(project,"1号楼","%_",true,null,20).availableUnits())
                    .isEqualTo(projectService.inventorySummaries(List.of(project)).getFirst().availableUnits());
            jdbc.update("UPDATE biz_re_unit SET unit_status='SIGNED' WHERE id=?",roomBase+42);
            var changed = projectService.inventoryPage(project,"1号楼","%_",true,null,20);
            assertThat(changed.items()).isEmpty(); assertThat(changed.availableUnits()).isEqualTo(102);
            assertThat(projectService.inventoryPage(project + 1,null,null,false,null,20).buildings()).isEmpty();
            jdbc.update("UPDATE biz_re_project SET sale_status='PAUSED' WHERE id=?", project);
            var paused = projectService.inventoryPage(project,null,"房106",false,null,20);
            assertThat(paused.availableUnits()).isZero();
            assertThat(paused.items()).extracting(InventoryRoom::availability).containsExactly("PROJECT_NOT_ON_SALE");
            assertThatThrownBy(() -> projectService.inventoryPage(project + 2,null,null,false,null,20)).isInstanceOf(BizException.class);
        }
    }

    @Autowired RealEstateProjectDossierService projectDossier;
    @Autowired RealEstateAccountingService accountingService;
    @Autowired com.fasterxml.jackson.databind.ObjectMapper json;

    @Test
    void atomicBuildingAndRoomCreationPreserveTheProjectAndExistingInventory() throws Exception {
        long tenant = 6401L, project = 864010L;
        jdbc.update("""
                INSERT INTO biz_re_project(id,tenant_id,project_code,project_name,city,address,dossier_json,contacts_json)
                VALUES(?,?,'ADD-1','增量楼盘','秦皇岛','测试地址',
                    JSON_OBJECT('facts',JSON_OBJECT(),'buildings',JSON_ARRAY(JSON_OBJECT('code','1栋','floors',21))),
                    JSON_ARRAY(JSON_OBJECT('name','案场','internalOnly',true)))
                """,project,tenant);
        var permission = List.of("biz_real_estate:unit");
        UnitUpsertItem room = json.convertValue(Map.of("buildingCode","2栋","unitNo","  ","roomNo","0801","totalPrice",920000),UnitUpsertItem.class);
        var guard = new com.saasbasics.platform.security.PermissionGuardInterceptor();
        var http = new MockHttpServletRequest();
        var controllerType = com.saasbasics.platform.modules.real_estate.controller.RealEstateProjectAndTradeController.class;
        try (var ignored = loginAs(tenant,"add-project",51,"顾问",List.of("biz_real_estate:query"))) {
            for (var handler : List.of(controllerType.getMethod("createUnit",Long.class,UnitUpsertItem.class),
                    controllerType.getMethod("createBuilding",Long.class,BuildingProfile.class))) {
                var target = new HandlerMethod(org.mockito.Mockito.mock(controllerType),handler);
                assertThatThrownBy(() -> guard.preHandle(http,new MockHttpServletResponse(),target)).isInstanceOf(BizException.class);
            }
        }
        try (var pool = java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var barrier = new java.util.concurrent.CyclicBarrier(2);
            var writes = new java.util.ArrayList<java.util.concurrent.Future<String>>();
            for (String code : List.of("2栋","3栋")) {
                writes.add(pool.submit(() -> {
                    try (var ignored = loginAs(tenant,"add-project",52,"案场",permission)) {
                        barrier.await(10,java.util.concurrent.TimeUnit.SECONDS);
                        projectService.createBuilding(project,json.convertValue(Map.of("code",code,"floors",18),BuildingProfile.class));
                        barrier.await(10,java.util.concurrent.TimeUnit.SECONDS);
                        try { projectService.createUnit(project,room); return "CREATED"; }
                        catch (BizException error) { return error.getCode(); }
                    } finally { AuthContext.clear(); }
                }));
            }
            assertThat(List.of(writes.get(0).get(25,java.util.concurrent.TimeUnit.SECONDS),writes.get(1).get(25,java.util.concurrent.TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder("CREATED","UNIT_ALREADY_EXISTS");
        }
        try (var ignored = loginAs(tenant,"add-project",52,"案场",permission)) {
            var dossier = projectDossier.dossier(jdbc.queryForObject("SELECT dossier_json FROM biz_re_project WHERE id=?",String.class,project));
            assertThat(dossier.buildings()).extracting(BuildingProfile::code).containsExactlyInAnyOrder("1栋","2栋","3栋");
            assertThat(dossier.buildings().getFirst().floors()).isEqualTo(21);
            assertThat(jdbc.queryForObject("SELECT address FROM biz_re_project WHERE id=?",String.class,project)).isEqualTo("测试地址");
            assertThat(jdbc.queryForObject("SELECT contacts_json FROM biz_re_project WHERE id=?",String.class,project)).contains("案场");
            var duplicateBuilding = json.convertValue(Map.of("code","2栋","floors",40),BuildingProfile.class);
            assertThatThrownBy(()->projectService.createBuilding(project,duplicateBuilding))
                    .isInstanceOf(BizException.class).extracting(e->((BizException)e).getCode()).isEqualTo("BUILDING_ALREADY_EXISTS");
            assertThat(projectService.listUnits(project,null,null,null)).singleElement().satisfies(saved -> {
                assertThat(saved.unitNo()).isEqualTo("1");
                assertThat(saved.unitLabel()).isEqualTo("2栋-1-0801");
                assertThat(saved.currency()).isEqualTo("CNY");
            });
            jdbc.update("UPDATE biz_re_unit SET unit_status='LOCKED' WHERE tenant_id=? AND project_id=?",tenant,project);
            var conflicting = json.convertValue(Map.of("buildingCode","2栋","unitNo","1","roomNo","0801","totalPrice",48000),UnitUpsertItem.class);
            assertThatThrownBy(()->projectService.createUnit(project,conflicting))
                    .isInstanceOf(BizException.class).extracting(e->((BizException)e).getCode()).isEqualTo("UNIT_ALREADY_EXISTS");
            assertThat(projectService.listUnits(project,null,null,null)).singleElement().satisfies(saved -> {
                assertThat(saved.unitStatus()).isEqualTo("LOCKED");
                assertThat(saved.totalPrice()).isEqualByComparingTo("920000");
                assertThat(saved.version()).isEqualTo(1);
            });
        }
        try (var ignored = loginAs(tenant+1,"foreign-project",53,"异租户",permission)) {
            assertThatThrownBy(()->projectService.createUnit(project,room)).isInstanceOf(BizException.class)
                    .extracting(e->((BizException)e).getCode()).isEqualTo("PROJECT_NOT_FOUND");
            assertThatThrownBy(()->projectService.createBuilding(project,json.convertValue(Map.of("code","4栋"),BuildingProfile.class)))
                    .isInstanceOf(BizException.class).extracting(e->((BizException)e).getCode()).isEqualTo("PROJECT_NOT_FOUND");
        }
    }

    @Test
    void directoryReportsOnlyPositiveCnyRangesAndRoomImportsKeepThePublishedCurrency() {
        long tenant = 6097L, mixed = 8620970L, foreign = mixed + 1, yuan = mixed + 2, unpriced = mixed + 3;
        for (long id : List.of(mixed, foreign, yuan, unpriced)) {
            jdbc.update("INSERT INTO biz_re_project(id,tenant_id,project_code,project_name,city,sale_status) VALUES(?,?,?,?,'秦皇岛市','ON_SALE')",
                    id, tenant, "CUR-" + id, "价格项目" + id);
        }
        String insert = """
                INSERT INTO biz_re_unit(tenant_id,project_id,building_code,room_no,unit_label,currency,total_price,
                        unit_status,external_conflict_flag,last_verified_at)
                VALUES(?,?,'A',?,?,?,?,?,?,TIMESTAMPADD(HOUR,?,CURRENT_TIMESTAMP))
                """;
        jdbc.update(insert,tenant,foreign,"01","外币房","HKD",305000.33,"AVAILABLE",0,-1);
        jdbc.update(insert,tenant,yuan,"01","低价房","CNY",1200000.25,"AVAILABLE",0,-1);
        jdbc.update(insert,tenant,yuan,"02","高价房","CNY",1800000.75,"AVAILABLE",0,-1);
        jdbc.update(insert,tenant,yuan,"03","已锁房","USD",500,"LOCKED",0,-1);
        jdbc.update(insert,tenant,yuan,"04","已过期","HKD",600,"AVAILABLE",0,-72);
        jdbc.update(insert,tenant,yuan,"05","冲突中","EUR",700,"AVAILABLE",1,-1);
        jdbc.update(insert,tenant,yuan,"06","总价待录","USD",null,"AVAILABLE",0,-1);
        jdbc.update(insert,tenant,yuan,"07","历史零价","EUR",0,"AVAILABLE",0,-1);
        jdbc.update(insert,tenant,yuan,"08","历史负价","CNY",-10,"AVAILABLE",0,-1);
        jdbc.update(insert,tenant,unpriced,"01","零价","CNY",0,"AVAILABLE",0,-1);

        try (var ignored = loginAs(tenant,"currency-test",52L,"案场",List.of("biz_real_estate:query","biz_real_estate:unit"))) {
            var importer = json.createObjectNode().put("buildingCode","A").put("roomNo","01")
                    .put("totalPrice", new BigDecimal("15234.56")).put("unitPrice", new BigDecimal("123.45"));
            var defaultCurrency = json.convertValue(importer,UnitUpsertItem.class);
            var firstRoom = projectService.upsertUnits(mixed,new UnitBatchUpsertRequest(false,List.of(defaultCurrency))).units().getFirst();
            assertThat(firstRoom.currency()).isEqualTo("CNY");
            importer.put("roomNo","02").put("currency","USD");
            var dollar = json.convertValue(importer,UnitUpsertItem.class);
            projectService.upsertUnits(mixed,new UnitBatchUpsertRequest(false,List.of(dollar)));
            importer.remove("currency");
            var missingCurrency = json.convertValue(importer,UnitUpsertItem.class);
            var blankCurrency = json.convertValue(importer.put("currency"," "),UnitUpsertItem.class);
            for (var update : List.of(missingCurrency,blankCurrency)) {
                for (boolean preview : List.of(true,false)) {
                    var stored = projectService.upsertUnits(mixed,new UnitBatchUpsertRequest(preview,List.of(update))).units().getFirst();
                    assertThat(stored.currency()).isEqualTo("USD");
                }
            }
            var differentCurrency = json.convertValue(importer.put("currency","CNY"),UnitUpsertItem.class);
            for (boolean preview : List.of(true,false)) {
                assertThatThrownBy(() -> projectService.upsertUnits(mixed,new UnitBatchUpsertRequest(preview,List.of(differentCurrency))))
                        .isInstanceOf(BizException.class).extracting(e -> ((BizException) e).getCode()).isEqualTo("PRICE_CURRENCY");
            }

            var byId = mapService.projectDirectory("秦皇岛",null,null,50).items().stream()
                    .collect(java.util.stream.Collectors.toMap(ProjectDirectoryItem::projectId,item -> item));
            assertThat(byId.get(mixed).availableUnitCount()).isEqualTo(2);
            assertThat(byId.get(foreign).availableUnitCount()).isOne();
            for (long id : List.of(mixed,foreign,unpriced)) {
                assertThat(byId.get(id).minTotalPrice()).isNull();
                assertThat(byId.get(id).maxTotalPrice()).isNull();
            }
            assertThat(byId.get(yuan).minTotalPrice()).isEqualByComparingTo("1200000.25");
            assertThat(byId.get(yuan).maxTotalPrice()).isEqualByComparingTo("1800000.75");
            var one = projectService.inventoryPage(mixed,"A","02",true,null,10).items().getFirst();
            assertThat(one.currency()).isEqualTo("USD");
            assertThat(one.unitPrice()).isEqualByComparingTo("123.45");
            assertThat(one.totalPrice()).isEqualByComparingTo("15234.56");
            var other = projectService.inventoryPage(foreign,null,null,true,null,10).items().getFirst();
            assertThat(other.currency()).isEqualTo("HKD");
            assertThat(other.totalPrice()).isEqualByComparingTo("305000.33");
            var cny = projectService.inventoryPage(yuan,"A","低价房",true,null,10).items().getFirst();
            assertThat(cny.currency()).isEqualTo("CNY");
            assertThat(cny.totalPrice()).isEqualByComparingTo("1200000.25");
        }
    }

    private SandtableView siteImage(int x) throws java.io.IOException {
        var image = new java.awt.image.BufferedImage(480, 320, java.awt.image.BufferedImage.TYPE_INT_RGB);
        var graphics = image.createGraphics();
        graphics.setColor(java.awt.Color.WHITE);
        graphics.fillRect(0, 0, 480, 320);
        graphics.setColor(java.awt.Color.RED);
        graphics.fillOval(x, 80, 18, 16);
        graphics.fillOval(x+90, 180, 18, 16);
        graphics.dispose();
        var bytes = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(image, "png", bytes);
        return projectDossier.prepare(new org.springframework.mock.web.MockMultipartFile("file", "site.png", "image/png", bytes.toByteArray()));
    }

    private ProjectCreateRequest siteRequest(String code, long assetId, List<ModelNode> nodes, long price) {
        var node = json.createObjectNode();
        node.put("projectCode", code).put("projectName", code).put("city","杭州").put("saleStatus","ON_SALE");
        var contacts = node.putArray("contacts");
        contacts.addObject().put("role","案场接待").put("name","接待台").put("phone","0571-00000000");
        contacts.addObject().put("role","内部结算").put("name","结算组").put("phone","0571-00000001").put("internalOnly",true);
        var form = node.putObject("registration");
        form.put("createOnly", true);
        var facts = form.putObject("dossier");
        facts.putObject("facts").put("propertyFee","2.8");
        facts.putArray("buildings").addObject().put("code","17栋").put("elevators",2).put("homesPerFloor",4).put("floors",20);
        if (assetId>0) form.putObject("model").put("assetId",assetId).set("nodes",json.valueToTree(nodes));
        form.putArray("openingUnits").addObject().put("buildingCode","17栋").put("unitNo","1").put("roomNo","1203")
            .put("floorNo",12).put("totalPrice",price).put("areaSqm",100).putObject("measurements").put("interiorArea",82).put("sharedArea",18);
        return json.convertValue(node,ProjectCreateRequest.class);
    }

    @Test
    void uploadCalibrateCreateAndSellRoomsAcrossTwoProjects() throws Exception {
        var permissions = List.of("biz_real_estate:unit","biz_real_estate:query");
        jdbc.update("INSERT INTO plat_tenant (id,tenant_code,tenant_name,package_id) VALUES (405,'site_dossier','楼盘测试',4)");
        long assetId;
        try (var scope=loginAs(405,"site_dossier",4051,"案场",permissions)) {
            var a = siteImage(60);
            var b = siteImage(220);
            assertThat(a.nodes()).isNotEmpty();
            assertThat(b.nodes().get(0).x()).isGreaterThan(a.nodes().get(0).x());
            var first=a.nodes().get(0);
            var calibrated=new ModelNode(first.key(),"17栋",first.x(),first.z(),first.width(),first.depth(),0,20,true);
            var request=siteRequest("楼盘甲",a.assetId(),List.of(calibrated),1600000);
            var saved=projectService.createOrUpdateProject(request);
            var second=projectService.createOrUpdateProject(siteRequest("楼盘乙",b.assetId(),b.nodes(),2000000));
            var empty=projectService.createOrUpdateProject(siteRequest("无沙盘",0,List.of(),1000000));
            assetId=a.assetId();
            assertThat(saved.sandtable().nodes()).containsExactly(calibrated);
            assertThat(second.sandtable().assetId()).isNotEqualTo(assetId);
            assertThat(empty.sandtable()).isNull();
            assertThat(projectDossier.reference(assetId)).startsWith("data:image/jpeg;base64,");
            var stored=projectService.getProjectDetail(saved.id(),false);
            assertThat(stored.dossier().facts()).containsEntry("propertyFee","2.8");
            assertThat(stored.dossier().buildings().get(0).homesPerFloor()).isEqualTo(4);
            assertThat(stored.inventory().availableUnits()).isOne();
            assertThat(projectService.inventorySummaries(List.of(saved.id(), second.id(), empty.id())))
                    .extracting("projectId").containsExactlyInAnyOrder(saved.id(), second.id(), empty.id());
            assertThat(projectService.listProjects(false,null,"楼盘甲",1)).hasSize(1);
            var room=projectService.listUnits(saved.id(),"17栋",null).get(0);
            assertThat(room.measurements().interiorArea()).isEqualByComparingTo("82");
            assertThat(room.totalPrice()).isEqualByComparingTo("1600000");
            assertThat(stored.contacts()).hasSize(2);
            assertThat(projectService.getProjectDetail(saved.id(),true).contacts())
                    .extracting(ProjectContactItem::name).containsExactly("接待台");
            projectService.upsertInfoLayer(saved.id(), json.convertValue(java.util.Map.of(
                    "scopeLevel","PHASE","scopeRefCode","一期","infoCategory","DECORATION","decorationType","毛坯",
                    "verifyStatus","VERIFIED","sourceRef","一期交付书"), ProjectInfoLayerRequest.class));
            projectService.upsertInfoLayer(saved.id(), json.convertValue(java.util.Map.of(
                    "scopeLevel","PHASE","scopeRefCode","二期","infoCategory","DECORATION","decorationType","精装",
                    "decorationChecklistJson","地板、橱柜","verifyStatus","VERIFIED","sourceRef","二期精装清单"), ProjectInfoLayerRequest.class));
            projectService.upsertInfoLayer(saved.id(), json.convertValue(java.util.Map.of(
                    "scopeLevel","UNIT","scopeRefCode",room.unitLabel(),"infoCategory","DELIVERY","deliveryStatus","在建",
                    "contractDeliveryDate","2027-11-30","verifyStatus","VERIFIED","sourceRef","该房合同附件"), ProjectInfoLayerRequest.class));
            var roomInfo = projectService.resolveEffectiveInfo(saved.id(),"二期","17栋",room.unitLabel());
            assertThat(roomInfo.decoration().decorationChecklistJson()).isEqualTo("地板、橱柜");
            assertThat(roomInfo.delivery().contractDeliveryDate()).isEqualTo(java.time.LocalDate.of(2027,11,30));
            assertThat(roomInfo.propertyRight()).isNull();
            assertThat(projectService.resolveEffectiveInfo(saved.id(),"一期","其他楼栋",null).decoration().decorationType()).isEqualTo("毛坯");
            assertThatThrownBy(()->projectService.createOrUpdateProject(request)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->projectService.createOrUpdateProject(siteRequest("串盘",assetId,List.of(calibrated),1))).isInstanceOf(BizException.class);
            assertThatThrownBy(()->projectService.createOrUpdateProject(siteRequest("失败全退",0,List.of(),0))).isInstanceOf(BizException.class);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_project WHERE tenant_id=405 AND project_name IN ('串盘','失败全退')",Integer.class)).isZero();
            jdbc.update("UPDATE biz_re_unit SET last_verified_at=DATE_SUB(NOW(), INTERVAL 2 DAY) WHERE id=?",room.id());
            assertThat(projectService.getProjectDetail(saved.id(),true).inventory().availableUnits()).isZero();
            assertThat(projectService.getProjectDetail(second.id(),true).inventory().availableUnits()).isOne();
            jdbc.update("UPDATE biz_re_unit SET unit_status='SIGNED' WHERE id=?",room.id());
            var importItem=json.convertValue(java.util.Map.of("buildingCode","17栋","unitNo","1","roomNo","1203","totalPrice",1600000,"unitStatus","AVAILABLE"),UnitUpsertItem.class);
            assertThatThrownBy(()->projectService.upsertUnits(saved.id(),new UnitBatchUpsertRequest(false,List.of(importItem)))).isInstanceOf(BizException.class);
            assertThat(projectService.listUnits(saved.id(),"17栋",null).get(0).unitStatus()).isEqualTo("SIGNED");
        }
        try(var scope=loginAs(406,"other_site",4061,"其他租户",permissions)) {
            assertThatThrownBy(()->projectDossier.reference(assetId)).isInstanceOf(BizException.class);
        }
    }

    @AfterEach
    void clear() {
        AuthContext.clear();
    }

    @Test
    void endToEndRound1TenantsPrivacyDedupAndDisableGuard() throws Exception {
        // 准备两个隔离租户（package_id=4 SUPREME 含 crm 特性）及对应真实 iam_user 主体
        jdbc.update("INSERT INTO plat_tenant (id, tenant_code, tenant_name, package_id) VALUES (301,'re_alpha','Alpha房产',4), (302,'re_beta','Beta房产',4)");
        jdbc.update("INSERT INTO iam_user (id, tenant_id, user_code, username, nickname) VALUES "
                + "(3011, 301, 'U3011', 'sales_zhou', '周顾问'), "
                + "(3019, 301, 'U3019', 'mgr_wang', '王经理'), "
                + "(3021, 302, 'U3021', 'beta_sales', 'Beta顾问')");

        List<String> salesPerms = List.of(
                "tenant:write", "biz_real_estate:query", "biz_real_estate:create",
                "biz_real_estate:update", "biz_real_estate:phone", "biz_real_estate:merge",
                "crm:customer:query", "crm:business:query"
        );
        jdbc.update("INSERT INTO iam_role (id,tenant_id,role_code,role_name,data_scope_type,status,deleted) VALUES (30190,301,'test_full_scope','测试管理范围','ALL','ENABLED',0)");
        jdbc.update("INSERT INTO iam_user_role (tenant_id,user_id,role_id) VALUES (301,3019,30190)");
        List<String> managerPerms = List.of(
                "biz_real_estate:query", "biz_real_estate:manage", "biz_real_estate:phone",
                "crm:customer:query", "crm:business:query"
        );

        // 1. U20：租户 301 开通 real_estate
        try (var s = loginAs(301L, "re_alpha", 3011L, "sales_zhou", salesPerms)) {
            tenantAppService.subscribeApp(301L, new TenantAppSubscribeRequest("real_estate", null, null, 1));
            assertThat(tenantAppAccess.isInstalled(301L, "real_estate", 1)).isTrue();

            // 2. U01：建立家庭机会（陈女士有电话 + 母亲仅有称谓无电话 + 比较3个楼盘 + 幂等键重复提交）
            ReOpportunityCreateRequest createReq = new ReOpportunityCreateRequest(
                    null, null, "陈女士", "陈梅", "13800138888", "WECHAT", "晚间",
                    "陈女士家庭城南三房改善", "SELF_DEVELOPED", "OLD_OWNER_REFERRAL", null,
                    "SUMMARY_ONLY", "SELF_USE", "MORTGAGE", "CNY",
                    new BigDecimal("2200000"), new BigDecimal("2800000"),
                    null, null, null, null, null, null, false, null,
                    List.of(), null, "周五邀约复看", null, null,
                    "v1.0", "ORAL_RECORDED",
                    List.of(
                            new ReFamilyMemberSaveRequest(null, "陈女士", "陈梅", List.of("CONTACT", "DECISION_MAKER"),
                                    true, true, "13800138888", "WECHAT", "晚间", false, null, null, null, null, null),
                            new ReFamilyMemberSaveRequest(null, "母亲", null, List.of("RESIDENT"),
                                    true, false, null, null, null, false, null, null, null, null, null)
                    ),
                    List.of(
                            new ReCandidateProjectSaveRequest("YDW", "玉带湾", "CONSIDERING", null),
                            new ReCandidateProjectSaveRequest("YLF", "云澜府", "CONSIDERING", null),
                            new ReCandidateProjectSaveRequest("XH", "星河湾", "CONSIDERING", null)
                    ),
                    List.of(
                            new RePreferenceSaveRequest(1, null, "母亲", false, "ELEVATOR",
                                    "REQUIRED", "FAMILY_RELAY", "希望电梯直达车库", false, null),
                            new RePreferenceSaveRequest(0, null, "陈女士", true, "ROOM",
                                    "REQUIRED", "DIRECT_QUOTE", "三房带书房", true, null)
                    )
            );
            ReOpportunityDetailResponse first = opportunityService.createOpportunity(createReq, "idem-u01-001");
            ReOpportunityDetailResponse replay = opportunityService.createOpportunity(createReq, "idem-u01-001");
            assertThat(replay.id()).isEqualTo(first.id());
            assertThat(first.familyMembers()).hasSize(2);
            assertThat(first.familyMembers().get(1).salutation()).isEqualTo("母亲");
            assertThat(first.familyMembers().get(1).hasMobile()).isFalse();
            assertThat(first.candidateProjects()).hasSize(3);

            // 明文查看（加密解密回环 + 审计记录）
            Long primaryMemberId = first.familyMembers().get(0).id();
            RePlainPhoneViewResponse plain = opportunityService.revealMemberPhone(primaryMemberId);
            assertThat(plain.mobile()).isEqualTo("13800138888");

            // 查重命中哈希（U01）
            assertThat(opportunityService.findDedupCandidates("13800138888")).hasSize(1);

            // 旧 CRM 客户级退海被 SPI 拦截（U03）
            assertThatThrownBy(() -> crmService.returnCustomerToPool(first.primaryCustomerId()))
                    .isInstanceOf(BizException.class)
                    .extracting(e -> ((BizException) e).getCode())
                    .isEqualTo("MULTI_OPPORTUNITY_POOL_CONFLICT");
        }

        // 3. U02：经理视角“仅摘要”裁剪 + 姓名/手机号搜索防反推 + 原 CRM 同口径屏蔽
        try (var s = loginAs(301L, "re_alpha", 3019L, "mgr_wang", managerPerms)) {
            assertThat(opportunityService.listOpportunities(null, "13800138888", 1, 20)).isEmpty();
            assertThat(opportunityService.listOpportunities(null, "陈梅", 1, 20)).isEmpty();
            assertThat(crmService.listCustomers(0, "13800138888", null)).isEmpty();

            List<ReOpportunitySummaryResponse> mgrList = opportunityService.listOpportunities(null, null, 1, 20);
            assertThat(mgrList).hasSize(1);
            assertThat(mgrList.get(0).summaryRestricted()).isTrue();
            assertThat(mgrList.get(0).budgetMax()).isNull();

            // 经理也无法解密私密机会成员明文号码
            Long memberId = jdbc.queryForObject(
                    "SELECT id FROM biz_re_family_member WHERE tenant_id = 301 AND salutation = '陈女士' LIMIT 1", Long.class);
            assertThatThrownBy(() -> opportunityService.revealMemberPhone(memberId))
                    .isInstanceOf(BizException.class)
                    .extracting(e -> ((BizException) e).getCode())
                    .isEqualTo("FORBIDDEN");
        }

        // 4. U17：租户 302 完全隔离，查不到租户 301 数据
        try (var s = loginAs(302L, "re_beta", 3021L, "beta_sales", salesPerms)) {
            tenantAppService.subscribeApp(302L, new TenantAppSubscribeRequest("real_estate", null, null, 1));
            assertThat(opportunityService.listOpportunities(null, null, 1, 20)).isEmpty();
        }

        // 5. U20：停用租户 301 的 real_estate 后，直接调用 API 被 FeatureGuard 拦截
        try (var s = loginAs(301L, "re_alpha", 3011L, "sales_zhou", salesPerms)) {
            var method = RealEstateOpportunityController.class.getMethod("listOpportunities", Long.class, String.class, String.class, Integer.class, Integer.class);
            HandlerMethod hm = new HandlerMethod(controller, method);
            String updateRevision = "UPDATE plat_tenant_app SET installed_revision=? WHERE tenant_id=301 AND app_code='real_estate' AND deleted=0";
            int revision = jdbc.queryForObject("SELECT installed_revision FROM plat_tenant_app WHERE tenant_id=301 AND app_code='real_estate' AND deleted=0", Integer.class);
            try {
                jdbc.update(updateRevision, 99);
                assertThat(tenantAppAccess.isInstalled(301L, "real_estate", 1)).isFalse();
                assertThatThrownBy(() -> featureGuard.preHandle(new MockHttpServletRequest(), new MockHttpServletResponse(), hm))
                        .isInstanceOf(BizException.class).extracting(e -> ((BizException) e).getCode())
                        .isEqualTo("TENANT_APP_VERSION_UNAVAILABLE");
            } finally {
                jdbc.update(updateRevision, revision);
            }
            tenantAppService.toggleAppAuthorization(301L, "real_estate", false, "试点停用验证");
            assertThatThrownBy(() -> featureGuard.preHandle(new MockHttpServletRequest(), new MockHttpServletResponse(), hm))
                    .isInstanceOf(BizException.class)
                    .extracting(e -> ((BizException) e).getCode())
                    .isEqualTo("TENANT_FEATURE_NOT_SUBSCRIBED");
        }
    }

    @Test
    void fullGoldenPathWithMapUnitsLockTradeFinanceAndGroupInRealMySql() {
        jdbc.update("INSERT INTO plat_tenant (id, tenant_code, tenant_name, package_id) VALUES (303,'re_golden','全链路置业',4)");
        jdbc.update("INSERT INTO iam_user (id, tenant_id, user_code, username, nickname) VALUES (3031, 303, 'U3031', 'sales_li', '李顾问')");
        List<String> fullPerms = List.of(
                "tenant:write", "biz_real_estate:query", "biz_real_estate:create", "biz_real_estate:update",
                "biz_real_estate:manage", "biz_real_estate:unit", "biz_real_estate:trade",
                "biz_real_estate:lottery", "biz_real_estate:ai", "biz_real_estate:assign",
                "biz_real_estate:pool", "biz_real_estate:followup", "biz_real_estate:visit",
                "crm:customer:query", "crm:business:query"
        );

        try (var s = loginAs(303L, "re_golden", 3031L, "sales_li", fullPerms)) {
            tenantAppService.subscribeApp(303L, new TenantAppSubscribeRequest("real_estate", null, null, 1));

            // 1. 录入在售项目与坐标 -> 实时上地图 + 周边POI测距
            ProjectResponse project = projectService.createOrUpdateProject(new ProjectCreateRequest(
                    "GLD-01", "天枢金色家园", null, "杭州", "滨江区",
                    "江汉路88号", "江汉路88号营销中心",
                    new BigDecimal("120.2052340"), new BigDecimal("30.2089120"), "GCJ02", null,
                    "09:00-20:00", "天枢地产", null, "天枢物业", "SELF_MANAGED", "ON_SALE",
                    24, "杭州天枢置业有限公司", List.of(), List.of()
            ));
            mapService.addProjectPoi(project.id(), new ProjectPoiRequest(
                    "SUBWAY", "地铁6号线江汉路站",
                    new BigDecimal("120.2102000"), new BigDecimal("30.2111000"), "GCJ02", false, "实测步行6分钟"));

            // 2. 录入房源销控（含一房一价与最大折扣）
            UnitBatchPreviewResponse unitsResp = projectService.upsertUnits(project.id(), new UnitBatchUpsertRequest(false, List.of(
                    new UnitUpsertItem("一期", "6#", "1", 12, "1201", null, "RESIDENTIAL",
                            "3室2厅", "南北", new BigDecimal("118.00"), "GROSS", "CNY",
                            new BigDecimal("30000.00"), new BigDecimal("3000000.00"), new BigDecimal("3200000.00"),
                            new BigDecimal("10.00"), "2026-B1", "AVAILABLE", "MANUAL")
            )));
            Long unitId = unitsResp.units().get(0).id();

            List<ProjectMapMarkerResponse> markers = mapService.listMapProjects("杭州", "ON_SALE", null, null, null, null);
            assertThat(markers).hasSize(1);
            assertThat(markers.get(0).availableUnitCount()).isEqualTo(1);
            assertThat(markers.get(0).pois()).hasSize(1);

            // 3. 建立家庭机会
            ReOpportunityDetailResponse opp = opportunityService.createOpportunity(new ReOpportunityCreateRequest(
                    null, null, "周先生", "周远", "13900139000", "PHONE", "上午",
                    "金色家园三房", "SELF_DEVELOPED", null, null, "PUBLIC", "SELF_USE", "MORTGAGE",
                    "CNY", new BigDecimal("2500000"), new BigDecimal("3500000"),
                    null, null, null, null, null, null, false, null, List.of(), null,
                    "周六看房", null, null, "v1.0", "ORAL_RECORDED",
                    List.of(new ReFamilyMemberSaveRequest(null, "周先生", "周远", List.of("CONTACT", "DECISION_MAKER"),
                            true, true, "13900139000", "PHONE", "上午", false, null, null, null, null, null)),
                    List.of(new ReCandidateProjectSaveRequest("GLD-01", "天枢金色家园", "CONSIDERING", null)),
                    List.of()
            ), "idem-gld-opp-1");

            // 4. 报备核销 -> 原子锁房 -> 报价 -> 认购 -> 确认签约 -> 实收与分佣 -> 总部去重汇总
            FilingResponse filing = projectService.submitFiling(new FilingSubmitRequest(
                    opp.id(), project.id(), "139****9000", LocalDateTime.now().plusHours(2), null));
            FilingResponse verified = projectService.verifyFiling(filing.id(), new FilingVerifyRequest(
                    filing.verificationCode(), false, "DOC-1", false));
            assertThat(verified.filingStatus()).isEqualTo("VERIFIED");

            UnitHoldResponse hold = projectService.requestHold(new UnitHoldRequest(unitId, opp.id(), null, null));
            assertThat(hold.requestStatus()).isEqualTo("CONFIRMED");

            QuoteResponse quote = tradeService.createQuote(new QuoteCreateRequest(
                    opp.id(), unitId, new BigDecimal("50000.00"), null, BigDecimal.ZERO, "DEVELOPER", null));
            assertThat(quote.approvalStatus()).isEqualTo("APPROVED");

            OrderResponse order = tradeService.subscribeOrder(new OrderSubscribeRequest(
                    opp.id(), unitId, quote.id(), "COMMERCIAL_LOAN", "[{\"name\":\"周远\"}]",
                    null, List.of(), null, null));
            String businessStageSql = "SELECT stage FROM crm_business WHERE tenant_id=? AND id=?";
            assertThat(jdbc.queryForObject(businessStageSql, String.class, 303L, opp.crmBusinessId()))
                    .isEqualTo("SUBSCRIBED");
            OrderResponse signed = tradeService.confirmSigning(order.id(), List.of());
            assertThat(signed.orderStatus()).isEqualTo("SIGNED");
            assertThat(signed.crmContractId()).isNotNull();
            assertThat(jdbc.queryForObject(businessStageSql, String.class, 303L, opp.crmBusinessId()))
                    .isEqualTo("WON");

            financeService.saveScheme(new CommissionSchemeCreateRequest(
                    project.id(), "全链路2%标准", new BigDecimal("2.000"),
                    new BigDecimal("30.00"), new BigDecimal("30.00"), new BigDecimal("40.00"),
                    new BigDecimal("30.00"), new BigDecimal("20.00"), "CASH_ONLY"));
            financeService.recordReceipt(new ReceiptRecordRequest(
                    signed.id(), null, "HOUSING_CASH", "CASH",
                    new BigDecimal("1000000.00"), "V-GLD-001", LocalDateTime.now()), "idem-gld-rcpt-1");

            FinanceOverviewResponse fin = financeService.getFinanceOverview(project.id());
            assertThat(fin.signedGmv()).isEqualByComparingTo("2950000.00");
            assertThat(fin.companyHousingCashReceived()).isEqualByComparingTo("1000000.00");
            assertThat(fin.accruedCommission()).isEqualByComparingTo("20000.00");

            GroupConsolidatedReportResponse hq = enterpriseService.getGroupConsolidatedReport();
            assertThat(hq.deduplicatedOrderCount()).isEqualTo(1);
            assertThat(hq.deduplicatedSignedGmv()).isEqualByComparingTo("2950000.00");
        }
    }

    @Test
    void v13FullGapsRecordingAutoRecPublicShareOrphanDisputeAndNotifInRealMySql() {
        jdbc.update("INSERT INTO plat_tenant (id, tenant_code, tenant_name, package_id) VALUES (304,'re_v13','天枢v13测试',4)");
        jdbc.update("INSERT INTO iam_user (id, tenant_id, user_code, username, nickname) VALUES "
                + "(3041, 304, 'U3041', 'sales_v13', '林顾问'), "
                + "(3049, 304, 'U3049', 'mgr_v13', '陈经理')");
        jdbc.update("INSERT INTO iam_department(id,tenant_id,dept_code,dept_name,leader_user_id) VALUES(30491,304,'field','案场门店',3049)");
        jdbc.update("INSERT INTO iam_employee(id,tenant_id,employee_no,employee_name,dept_id) VALUES(30491,304,'field_sales','接待顾问',30491)");
        jdbc.update("UPDATE iam_user SET employee_id=30491 WHERE tenant_id=304 AND id=3041");

        List<String> perms = List.of(
                "tenant:write", "biz_real_estate:query", "biz_real_estate:create", "biz_real_estate:update",
                "biz_real_estate:manage", "biz_real_estate:team", "biz_real_estate:commission_adjust", "biz_real_estate:commission_review", "biz_real_estate:unit", "biz_real_estate:trade",
                "biz_real_estate:ai", "biz_real_estate:visit", "crm:customer:query", "crm:business:query"
        );

        String shareToken;
        String secondShareToken;
        Long shareId;
        Long oppId;
        Long recordingId;
        Long notifId;

        try (var s = loginAs(304L, "re_v13", 3041L, "sales_v13", perms)) {
            tenantAppService.subscribeApp(304L, new TenantAppSubscribeRequest("real_estate", null, null, 1));

            installPublisher(304L,3041L,"query","trade","visit");

            // 1. 建立项目与2套房源 (U29/U30)
            ProjectResponse proj = projectService.createOrUpdateProject(new ProjectCreateRequest(
                    "V13-01", "江岸华府", null, "杭州", "上城区",
                    "之江路1号", "之江路1号售楼处",
                    new BigDecimal("120.1800000"), new BigDecimal("30.2200000"), "GCJ02", null,
                    "09:00-20:00", "天枢地产", null, "天枢物业", "SELF_MANAGED", "ON_SALE",
                    24, "杭州天枢置业有限公司", List.of(), List.of()
            ));
            UnitBatchPreviewResponse units = projectService.upsertUnits(proj.id(), new UnitBatchUpsertRequest(false, List.of(
                    new UnitUpsertItem("一期", "1#", "1", 8, "801", null, "RESIDENTIAL",
                            "3室2厅", "南北", new BigDecimal("98.00"), "GROSS", "CNY",
                            new BigDecimal("27551.02"), new BigDecimal("2700000.00"), new BigDecimal("2850000.00"),
                            new BigDecimal("5.00"), "2026-B1", "AVAILABLE", "MANUAL"),
                    new UnitUpsertItem("一期", "1#", "1", 6, "601", null, "RESIDENTIAL",
                            "3室2厅", "南北", new BigDecimal("95.00"), "GROSS", "CNY",
                            new BigDecimal("26842.11"), new BigDecimal("2550000.00"), new BigDecimal("2700000.00"),
                            new BigDecimal("8.00"), "2026-B1", "AVAILABLE", "MANUAL")
            )));
            for (var bad : List.of(List.of("502","2室2厅","95","RESIDENTIAL","AVAILABLE","2500000"),
                    List.of("503","待核实","95","RESIDENTIAL","AVAILABLE","2500000"), List.of("504","3室","85","RESIDENTIAL","AVAILABLE","2500000"),
                    List.of("505","3室","95","APARTMENT","AVAILABLE","2500000"),List.of("506","3室","95","RESIDENTIAL","STOPPED","2500000"),
                    List.of("507","3室","95","RESIDENTIAL","AVAILABLE","2900000"))) {
                projectService.upsertUnits(proj.id(),new UnitBatchUpsertRequest(false,List.of(new UnitUpsertItem("一期","1#","1",5,bad.get(0),null,bad.get(3),
                        bad.get(1),"南",new BigDecimal(bad.get(2)),"GROSS","CNY",new BigDecimal("25000"),new BigDecimal(bad.get(5)),
                        new BigDecimal("3100000"),new BigDecimal("5"),"2026-B1",bad.get(4),"MANUAL"))));
            }
            Long unit1 = units.units().get(0).id();
            Long unit2 = units.units().get(1).id();

            var nameOnly = opportunityService.createOpportunity(json.convertValue(Map.of("customerSalutation","周阿姨"),ReOpportunityCreateRequest.class),"idem-name-only-visitor");
            var questions = v13Service.listRecommendations(nameOnly.id()).getFirst().followUpQuestions();
            assertThat(questions).anyMatch(q -> q.contains("预算")).anyMatch(q -> q.contains("区域") || q.contains("板块"));
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_share_grant WHERE tenant_id=304 AND opportunity_id=?",Integer.class,nameOnly.id())).isZero();
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_notification_route WHERE tenant_id=304",Integer.class)).isZero();

            // 2. 建档无手机、无录音仍触发 FR-16 自动 Top-3 + 补问；设预算 280 万
            ReOpportunityDetailResponse opp = opportunityService.createOpportunity(new ReOpportunityCreateRequest(
                    null, null, "吴女士", null, null, "WECHAT", null,
                    "无手机即时选房", "SELF_DEVELOPED", null, null, "PUBLIC", "SELF_USE", "MORTGAGE",
                    "CNY", new BigDecimal("2200000"), new BigDecimal("2800000"),
                    null, null, null, null, null, null, false, null, List.of(), null,
                    "周末看房", null, null, "v1.0", "ORAL_RECORDED",
                    List.of(
                            new ReFamilyMemberSaveRequest(null, "吴女士", null, List.of("CONTACT"),
                                    true, true, null, "WECHAT", null, false, null, null, null, null, null),
                            new ReFamilyMemberSaveRequest(null, "先生", null, List.of("CO_BUYER"),
                                    false, false, null, null, null, false, null, null, null, null, null)
                    ),
                    List.of(new ReCandidateProjectSaveRequest("V13-01", "江岸华府", "CONSIDERING", null)),
                    List.of(new RePreferenceSaveRequest(1, null, "先生", false, "FLOOR", "REQUIRED", "MANUAL", "希望高楼层", false, "floor_pref"),
                            new RePreferenceSaveRequest(0,null,"吴女士",true,"LAYOUT","REQUIRED","CONFIRMED","三房",true,null),
                            new RePreferenceSaveRequest(0,null,"吴女士",true,"AREA_MIN","REQUIRED","CONFIRMED","90",true,null),
                            new RePreferenceSaveRequest(0,null,"吴女士",true,"PRODUCT_TYPE","REQUIRED","CONFIRMED","住宅",true,null))
            ), "idem-v13-opp-1");
            oppId = opp.id();

            List<AutoRecommendationResponse> autoRecs = v13Service.listRecommendations(oppId);
            assertThat(autoRecs).isNotEmpty();
            assertThat(autoRecs.get(0).triggerSource()).isEqualTo("ON_CREATE");
            assertThat(autoRecs.get(0).topRecommendations()).hasSize(2);

            // U30 录音尚未人工确认之前，客户的旧预算继续有效。
            // 3. FR-15 现场录音开关闭合 + 同意/撤回销毁 + 购房情况新旧冲突
            assertThatThrownBy(() -> v13Service.saveVisitRecording(new VisitRecordingCreateRequest(
                    oppId, 1L, "oss://audio/a.m4a", 60, true, List.of())))
                    .isInstanceOf(BizException.class)
                    .hasMessageContaining("告知同意");
            jdbc.update("INSERT INTO biz_re_tenant_config (tenant_id, audio_recording_enabled, deleted) VALUES (304, 1, 0) "
                    + "ON DUPLICATE KEY UPDATE audio_recording_enabled = 1");
            jdbc.update("INSERT INTO plat_tenant_quota(tenant_id,quota_code,quota_name,quota_value) VALUES (304,'STORAGE_MB','测试音频容量',32)");
            jdbc.update("INSERT INTO file_storage (tenant_id,storage_code,storage_name,storage_type,base_path,is_default,allowed_exts) VALUES (304,'review_test','测试私有对象存储','LOCAL',?,1,'bin')", temporaryStorage.toString());
            jdbc.update("""
                    INSERT INTO biz_re_visit_appointment (tenant_id, chain_id, opportunity_id, owner_user_id,host_user_id,project_code,
                    scheduled_start_at,scheduled_end_at,participant_member_ids_json,unit_labels_json)
                    VALUES(304,1,?,3041,3041,'V13-01',NOW(),DATE_ADD(NOW(),INTERVAL 1 HOUR),?,?)
                    """, oppId, "["+opp.familyMembers().getFirst().id()+","+opp.familyMembers().get(1).id()+"]",
                    "[\""+units.units().getFirst().unitLabel()+"\",\""+units.units().get(1).unitLabel()+"\"]");
            long appointmentId = jdbc.queryForObject("SELECT id FROM biz_re_visit_appointment WHERE tenant_id=304 AND opportunity_id=?",Long.class,oppId);
            assertThatThrownBy(() -> v13Service.saveVisitRecording(new VisitRecordingCreateRequest(
                    oppId, appointmentId, "oss://audio/v13-1.m4a", 90, true, List.of())))
                    .isInstanceOf(BizException.class).hasMessageContaining("上传音频");
            assertThatThrownBy(()->v13Service.saveVisitRecording(new VisitRecordingCreateRequest(oppId,appointmentId,null,0,true,List.of(),List.of("顾问"),"missing-participant-test")))
                    .isInstanceOf(BizException.class).hasMessageContaining("参加本场带看");
            var capture = new VisitRecordingCreateRequest(oppId, appointmentId, null, 0, true, List.of(), List.of("吴女士","先生","顾问"), "recording-test-v13");
            VisitRecordingResponse rec = v13Service.saveVisitRecording(capture);
            recordingId = rec.id();
            assertThat(v13Service.saveVisitRecording(capture).id()).isEqualTo(recordingId);
            assertThat(rec.transcriptionStatus()).isEqualTo("AWAITING_AUDIO");
            assertThat(recordingService.upload(recordingId, fixtureWav(), 2).transcriptionStatus()).isEqualTo("QUEUED");
            assertThat(recordingService.playback(recordingId).content()).isEqualTo(fixtureWav());
            int callsBeforeRetry=asrCalls.get();
            breakNextTranscription.set(true);
            recordingWorker.run();
            assertThat(asrCalls.get()).isEqualTo(callsBeforeRetry+1);
            assertThat(recordingService.listFor(oppId).getFirst().transcriptionStatus()).isEqualTo("FAILED");
            recordingService.retry(recordingId);
            recordingWorker.run();
            var draft=recordingService.listFor(oppId).getFirst();
            assertThat(draft.transcriptionStatus()).as("转写结果 %s",draft.failureNote()).isEqualTo("AWAITING_REVIEW");
            assertThat(asrCalls.get()).isEqualTo(callsBeforeRetry+2);
            assertThat(draft.segments()).hasSize(4);
            assertThat(draft.segments().get(1).endSec()).isEqualTo(2);
            assertThat(opportunityService.getOpportunityDetail(oppId).budgetMax()).isEqualByComparingTo("2800000");
            long primaryMember=opp.familyMembers().getFirst().id();
            var wrongSpeaker = new RecordingReviewRequest(List.of(new ReviewedSegment(0,"ADVISOR",null,null,"PREFERRED","很安静",null)),opp.version());
            assertThatThrownBy(()->recordingService.confirm(rec.id(),wrongSpeaker)).isInstanceOf(BizException.class).hasMessageContaining("确认表达");
            assertThatThrownBy(()->recordingService.confirm(rec.id(),new RecordingReviewRequest(
                    List.of(new ReviewedSegment(3,"UNKNOWN",null,null,"PREFERRED","再看看",null)),opp.version())))
                    .isInstanceOf(BizException.class).hasMessageContaining("确认表达");
            var review = new RecordingReviewRequest(List.of(new ReviewedSegment(0,"ADVISOR",null,null,"NOTE",null,null),
                    new ReviewedSegment(1,"CUSTOMER",primaryMember,null,"BUDGET_MAX","2600000",null),
                    new ReviewedSegment(2,"CUSTOMER",primaryMember,units.units().getFirst().unitLabel(),"EXCLUDED_UNIT_ID",null,null),
                    new ReviewedSegment(3,"CUSTOMER",opp.familyMembers().get(1).id(),units.units().get(1).unitLabel(),"NOTE",null,null)),opp.version(),"下次带看选低楼层");
            var confirmed = recordingService.confirm(recordingId,review);
            assertThat(jdbc.queryForObject("SELECT content FROM crm_follow_up_record WHERE tenant_id=? AND biz_type='BUSINESS' AND biz_id=? ORDER BY id DESC LIMIT 1",
                    String.class,304L,opp.crmBusinessId())).isEqualTo("[房产跟进] 下次带看选低楼层");
            assertThat(confirmed.transcriptionStatus()).isEqualTo("CONFIRMED");
            assertThat(recordingService.confirm(recordingId,review).confirmedFollowUpId()).isEqualTo(confirmed.confirmedFollowUpId());
            var evidence = v13Service.buildPurchaseSituation(oppId).recordingEvidence();
            assertThat(evidence).hasSize(4);
            assertThat(evidence).anyMatch(e->e.useAs().equals("EXCLUDED_UNIT_ID") && e.unitLabel().equals(units.units().getFirst().unitLabel()) && e.quote().contains("临街"));
            assertThat(evidence).anyMatch(e->e.speaker().equals("顾问") && e.useAs().equals("NOTE"));
            assertThat(evidence).anyMatch(e -> e.speaker().equals("先生") && e.useAs().equals("NOTE") && e.quote().equals("再看看"));
            // A manager with organization-wide scope still gets a summary when the agent has made the opportunity private.
            jdbc.update("UPDATE biz_re_opportunity SET visibility_scope='SUMMARY_ONLY' WHERE id=?",oppId);
            jdbc.update("INSERT INTO iam_role (id,tenant_id,role_code,role_name,data_scope_type,status,deleted) VALUES (30490,304,'summary_mgr','摘要管理岗','ALL','ENABLED',0)");
            jdbc.update("INSERT INTO iam_user_role(tenant_id,user_id,role_id) VALUES(304,3049,30490)");
            var ownerPrincipal=AuthContext.requirePrincipal();
            try(var manager=loginAs(304,"re_v13",3049,"mgr_v13",perms)) {
                assertThat(v13Service.buildPurchaseSituation(oppId).recordingEvidence()).isEmpty();
                assertThatThrownBy(()->recordingService.playback(rec.id())).isInstanceOf(BizException.class);
                assertThatThrownBy(()->recordingService.listFor(oppId)).isInstanceOf(BizException.class);
            } finally { AuthContext.set(ownerPrincipal); }
            jdbc.update("UPDATE biz_re_opportunity SET visibility_scope='PUBLIC' WHERE id=?",oppId);
            var recalc=v13Service.listRecommendations(oppId).getFirst();
            assertThat(recalc.topRecommendations()).singleElement().satisfies(item -> assertThat(item.unit().id()).isEqualTo(unit2));
            assertThat(v13Service.invalidateRecommendationsOnInventoryChange(oppId,"库存调整测试")).isEqualTo(1);
            var waiting=v13Service.saveVisitRecording(new VisitRecordingCreateRequest(oppId,appointmentId,null,0,true,List.of(),
                    List.of("吴女士","先生","顾问"),"recording-await-revoke"));
            recordingService.upload(waiting.id(),fixtureWav(),2);
            int priorCalls=asrCalls.get();
            assertThat(v13Service.withdrawRecordingConsent(waiting.id()).transcriptionStatus()).isEqualTo("CONSENT_WITHDRAWN");
            recordingWorker.run();
            assertThat(asrCalls.get()).isEqualTo(priorCalls);
            var inFlight=v13Service.saveVisitRecording(new VisitRecordingCreateRequest(oppId,appointmentId,null,0,true,List.of(),
                    List.of("吴女士","先生","顾问"),"late-worker-reply"));
            recordingService.upload(inFlight.id(),fixtureWav(),2);
            assertThat(recordingQueue.claim(304L,inFlight.id(),"leased-attempt")).isEqualTo(1);
            v13Service.withdrawRecordingConsent(inFlight.id());
            assertThat(recordingQueue.finish(304L,inFlight.id(),"leased-attempt","AWAITING_REVIEW","[]",null)).isZero();
            VisitRecordingResponse withdrawn = v13Service.withdrawRecordingConsent(recordingId);
            assertThat(withdrawn.segments()).isEmpty();
            assertThat(v13Service.buildPurchaseSituation(oppId).recordingEvidence()).isEmpty();
            assertThat(withdrawn.audioFileRef()).isNull();
            assertThatThrownBy(()->recordingService.playback(rec.id())).isInstanceOf(BizException.class).hasMessageContaining("撤回");
            jdbc.update("UPDATE biz_re_visit_recording SET updated_at=DATE_SUB(NOW(),INTERVAL 2 MINUTE) WHERE tenant_id=304 AND consent_withdrawn=1");
            recordingWorker.run();
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_visit_recording WHERE tenant_id=304 AND audio_file_ref IS NOT NULL",Integer.class)).isZero();

            // 插入一条矛盾的楼层诉求并核对“购房情况”冲突展示
            jdbc.update("INSERT INTO biz_re_preference (tenant_id, opportunity_id, proposer_label, category, requirement_level, content, deleted) "
                    + "VALUES (304, ?, '母亲', 'FLOOR', 'REQUIRED', '低楼层出行更方便', 0)", oppId);
            PurchaseSituationResponse situation = v13Service.buildPurchaseSituation(oppId);
            assertThat(situation.statementConflicts()).hasSize(1);

            // 原邀约稍后接受时继承最初选择的房号，并再次校验停售与过期。
            var invitation = followupService.createInvitation(new InvitationCreateRequest(oppId,"VISIT",List.of(primaryMember),"IN_PERSON","看房",
                    LocalDateTime.now().plusDays(1),"案场",3041L,proj.projectCode(),null,List.of(units.units().get(1).unitLabel())));
            var acceptedRequest = new InvitationResponseRequest("ACCEPTED",null,null,null,45,null);
            jdbc.update("UPDATE biz_re_unit SET last_verified_at=DATE_SUB(NOW(),INTERVAL 48 HOUR) WHERE id=?",unit2);
            assertThatThrownBy(()->followupService.respondInvitation(invitation.id(),acceptedRequest,"recheck-invitation-test"))
                    .isInstanceOf(BizException.class).hasMessageContaining("待核验");
            jdbc.update("UPDATE biz_re_unit SET last_verified_at=NOW() WHERE id=?",unit2);
            var accepted=followupService.respondInvitation(invitation.id(),acceptedRequest,"recheck-invitation-test");
            assertThat(jdbc.queryForObject("SELECT unit_labels_json FROM biz_re_visit_appointment WHERE id=?",String.class,accepted.createdAppointmentId()))
                    .contains(units.units().get(1).unitLabel());

            // 4. FR-05 免登录外客选房短链生成
            assertThatThrownBy(()->v13Service.createPublicShare(new PublicShareCreateRequest(oppId,List.of(unit1,unit2),"6789",null)))
                    .isInstanceOf(BizException.class).hasMessageContaining("不符合客户条件");
            jdbc.update("UPDATE biz_re_family_member SET dnd_enabled=1,dnd_scope='FAMILY',dnd_channels_json='[\"SHARE\"]' WHERE id=?",primaryMember);
            assertThatThrownBy(()->v13Service.createPublicShare(new PublicShareCreateRequest(oppId,List.of(unit2),"6789",null)))
                    .isInstanceOf(BizException.class).hasMessageContaining("勿扰");
            jdbc.update("UPDATE biz_re_family_member SET dnd_enabled=0 WHERE id=?",primaryMember);
            ShareGrantResponse share = v13Service.createPublicShare(
                    new PublicShareCreateRequest(oppId, List.of(unit2), "6789", null));
            shareToken = share.shareToken();
            shareId = share.id();
            secondShareToken = v13Service.createPublicShare(new PublicShareCreateRequest(oppId,List.of(unit2),"7654",null)).shareToken();

            // 5. FR-09 无主成交导入/认领/审批 & FR-12 佣金异议/个人阶梯退佣欠款台账
            OrphanDealResponse orphan = v13Service.importOrphanDeal(new OrphanDealImportRequest(
                    proj.id(), "EXT-V13-99", "吴*士", "1#-1-601", new BigDecimal("2550000.00")));
            OrphanDealResponse claimed = v13Service.claimOrphanDeal(orphan.id(),
                    new OrphanDealClaimRequest(oppId, "客户签收单#99"));
            assertThat(claimed.claimStatus()).isEqualTo("CLAIM_PENDING");
            OrphanDealResponse approved = v13Service.approveOrphanClaim(orphan.id(), true);
            assertThat(approved.claimStatus()).isEqualTo("APPROVED");

            ReOpportunityDetailResponse publicOppForOrder = opportunityService.createOpportunity(new ReOpportunityCreateRequest(
                    null, null, "吴先生", "吴建", "13800138678", "PHONE", "上午",
                    "华府签约单", "SELF_DEVELOPED", null, null, "PUBLIC", "SELF_USE", "MORTGAGE",
                    "CNY", new BigDecimal("2000000"), new BigDecimal("2800000"),
                    null, null, null, null, null, null, false, null, List.of(), null,
                    "准备认购", null, null, "v1.0", "ORAL_RECORDED",
                    List.of(new ReFamilyMemberSaveRequest(null, "吴先生", "吴建", List.of("CONTACT"),
                            true, true, "13800138678", "PHONE", "上午", false, null, null, null, null, null)),
                    List.of(new ReCandidateProjectSaveRequest("V13-01", "江岸华府", "CONSIDERING", null)),
                    List.of()
            ), "idem-v13-opp-2");
            projectService.requestHold(new UnitHoldRequest(unit2, publicOppForOrder.id(), null, null));
            QuoteResponse q = tradeService.createQuote(new QuoteCreateRequest(
                    publicOppForOrder.id(), unit2, BigDecimal.ZERO, null, BigDecimal.ZERO, "DEVELOPER", null));
            OrderResponse ord = tradeService.subscribeOrder(new OrderSubscribeRequest(
                    publicOppForOrder.id(), unit2, q.id(), "COMMERCIAL_LOAN", "[{\"name\":\"吴建\"}]",
                    null, List.of(), null, null));
            OrderResponse signed = tradeService.confirmSigning(ord.id(), List.of());
            financeService.saveScheme(new CommissionSchemeCreateRequest(
                    proj.id(), "v13标准", new BigDecimal("2.000"),
                    new BigDecimal("40.00"), new BigDecimal("30.00"), new BigDecimal("30.00"),
                    new BigDecimal("30.00"), new BigDecimal("20.00"), "CASH_ONLY"));
            financeService.recordReceipt(new ReceiptRecordRequest(
                    signed.id(), null, "HOUSING_CASH", "CASH",
                    new BigDecimal("1000000.00"), "V-V13-01", LocalDateTime.now()), "idem-v13-rcpt-1");
            Long ledgerId = jdbc.queryForObject(
                    "SELECT id FROM biz_re_commission_ledger WHERE tenant_id = 304 ORDER BY id ASC LIMIT 1", Long.class);
            CommissionDisputeResponse dispute = v13Service.createCommissionDispute(
                    new CommissionDisputeCreateRequest(ledgerId, "SPLIT_PCT_ERR", "协作比例应为40%"));
            // 申请人不可自审自批（P0-01 分权）
            assertThatThrownBy(() -> v13Service.resolveCommissionDispute(dispute.id(),
                    new CommissionDisputeResolveRequest(true, "自己审批", new BigDecimal("200.00"), "2026-12")))
                    .isInstanceOf(BizException.class)
                    .hasMessageContaining("不可自审自批");

            try (var mgrScope = loginAs(304L, "re_v13", 3049L, "mgr_v13", perms)) {
                CommissionDisputeResponse resolvedDispute = v13Service.resolveCommissionDispute(dispute.id(),
                        new CommissionDisputeResolveRequest(true, "确认补差200元", new BigDecimal("200.00"), "2026-12"));
                assertThat(resolvedDispute.disputeStatus()).isEqualTo("UPHELD_ADJUSTED");
                assertThat(resolvedDispute.adjustmentLedgerId()).isNotNull();
            }

            assertThatThrownBy(()->v13Service.recalculateTierAndCreateDeficit(
                    new TierRollbackRecalcRequest(proj.id(), signed.id(), 3041L, "2026-12")))
                    .isInstanceOf(BizException.class).hasMessageContaining("退房需先审批");

            // 6. FR-19 统一通知去重 + 关键通知不可屏蔽 + 超时升级直属经理
            v13Service.updateNotificationPref(new NotificationPrefRequest(List.of("PRICE_CHANGE", "HOLD_EXPIRING"), "22:00-08:00"));
            NotificationRouteResponse n1 = v13Service.dispatchNotification(new NotificationDispatchRequest(
                    "HOLD_EXPIRING", 3041L, oppId, 1, "关键锁房到期预警", "请在2小时内处理", true, 3049L, 1));
            NotificationRouteResponse nDup = v13Service.dispatchNotification(new NotificationDispatchRequest(
                    "HOLD_EXPIRING", 3041L, oppId, 1, "关键锁房到期预警", "重复投递", true, 3049L, 1));
            assertThat(n1).isNotNull();
            assertThat(nDup.id()).isEqualTo(n1.id());
            notifId = n1.id();
            jdbc.update("UPDATE biz_re_notification_route SET escalate_deadline_at = DATE_SUB(NOW(), INTERVAL 10 MINUTE) WHERE id = ?", notifId);
            assertThat(v13Service.escalateOverdueCriticalNotifications()).isEqualTo(1);
        }

        // 7. 彻底清空员工登录态验证外客公共分享端点（FR-05 / U14 / U21）
        AuthContext.clear();
        assertThatThrownBy(() -> publicShareController.viewGuestShare(shareToken, "0000"))
                .isInstanceOf(BizException.class)
                .hasMessageContaining("手机尾号核验未通过");
        PublicShareGuestViewResponse guestView = publicShareController.viewGuestShare(shareToken, "6789").data();
        assertThat(guestView.watermarkText()).contains("尾号6789");
        assertThat(guestView.disclaimerText()).contains("法定免责声明");
        assertThat(guestView.units()).isEmpty();

        var privateResponse = new MockHttpServletResponse();
        var privateNote = new PublicShareGuestFeedbackRequest("6789","SELF_ONLY","{\"note\":\"仅我知道的价格计划\"}");
        var ownView = publicShareController.submitGuestFeedback(shareToken,privateNote,null,new MockHttpServletRequest(),privateResponse).data();
        var cookie = privateResponse.getCookie("re_family_feedback");
        assertThat(cookie).isNotNull();
        assertThat(cookie.isHttpOnly()).isTrue();
        assertThat(ownView.memberFeedbackJson()).contains("仅我知道的价格计划");
        assertThat(publicShareController.viewGuestShare(shareToken,"6789",cookie.getValue(),new MockHttpServletResponse()).data().memberFeedbackJson()).contains("仅我知道的价格计划");
        assertThat(publicShareController.viewGuestShare(shareToken,"6789").data().memberFeedbackJson()).isNull();
        assertThat(publicShareController.viewGuestShare(secondShareToken,"7654").data().memberFeedbackJson()).isNull();
        var otherPublicNote = new PublicShareGuestFeedbackRequest("7654","GROUP","{\"note\":\"复看时核对公摊\",\"revisit\":true}");
        publicShareController.submitGuestFeedback(secondShareToken,otherPublicNote,null,new MockHttpServletRequest(),new MockHttpServletResponse());
        assertThat(publicShareController.viewGuestShare(shareToken,"6789").data().memberFeedbackJson()).contains("复看时核对公摊").doesNotContain("价格计划");
        try (var owner = loginAs(304,"re_v13",3041,"sales_v13",perms)) {
            assertThat(enterpriseService.listShareGrants(oppId)).allSatisfy(grant -> assertThat(java.util.Objects.toString(grant.memberFeedbackJson(),"")).doesNotContain("价格计划"));
            assertThat(enterpriseService.listShareGrants(oppId)).anyMatch(grant -> java.util.Objects.toString(grant.memberFeedbackJson(),"").contains("复看时核对公摊"));
            assertThat(json.valueToTree(enterpriseService.revokeShareGrant(shareId)).toString())
                    .isEqualTo("{\"revoked\":true}");
        }
        AuthContext.clear();
        assertThatThrownBy(()->publicShareController.viewGuestShare(shareToken,"6789",cookie.getValue(),new MockHttpServletResponse())).isInstanceOf(BizException.class).hasMessageContaining("已撤回");
        assertThatThrownBy(()->publicShareController.submitGuestFeedback(shareToken,privateNote,cookie.getValue(),new MockHttpServletRequest(),new MockHttpServletResponse()))
                .isInstanceOf(BizException.class).hasMessageContaining("已撤回");

        // 验证经理收到超时升级通知
        try (var s2 = loginAs(304L, "re_v13", 3049L, "mgr_v13", perms)) {
            List<NotificationRouteResponse> mgrNotifs = v13Service.listMyNotifications();
            assertThat(mgrNotifs).anyMatch(n -> "ESCALATED_HOLD_EXPIRING".equals(n.eventType()) && n.targetUserId().equals(3049L) && n.title().equals("下属有逾期未读事项"));
        }
    }

    @Autowired com.saasbasics.platform.modules.iam.service.TotpMfaService totp;
    @Autowired com.saasbasics.platform.security.vault.CredentialVaultService vault;
    @Autowired @org.springframework.beans.factory.annotation.Qualifier("reOpportunityCreated")
    com.saasbasics.platform.outbox.OutboxEventHandler onCustomerCreated;
    @Autowired RealEstateLegacyImportService legacy;
    @Autowired RealEstateFieldDraftService fieldDrafts;
    private LegacyImportRow legacyRow(Map<String,Object> input) {return json.convertValue(input,LegacyImportRow.class);}
    private ProjectResponse acceptanceProject(String code) {
        return projectService.createOrUpdateProject(json.convertValue(Map.of("projectCode",code,"projectName","测试 "+code,
                "city","成都","saleMode","SELF_MANAGED","publishStatus","ON_SALE","receivingLegalEntity","测试开发商"),ProjectCreateRequest.class));
    }
    private void signedOpeningOrder(long tenant,long opportunity,long project,long unit,long who,String orderNo) {
        jdbc.update("""
                INSERT INTO biz_re_order(tenant_id,order_no,opportunity_id,project_id,unit_id,quote_id,owner_user_id,
                sale_mode,receiving_legal_entity,buyer_info_json,payment_method,agreed_total_price,order_status,signed_at)
                VALUES(?,?,?,?,?,1,?,'SELF_MANAGED','测试开发商','[{"legalBuyer":"签约凭据"}]','FULL',3000000,'SIGNED',NOW())
                """,tenant,orderNo,opportunity,project,unit,who);
    }
    @Test
    void fourImportTemplatesPreviewDuplicatesCorrectionsTenantIsolationAndOpeningBalances() throws Exception {
        long tenant=421,a=4211,b=4212;salesTenant(tenant,a,b);
        var customer=legacyRow(Map.of("sourceRef","C11","customerSalutation","李老师","customerMobile","13800004211","ownerUserId",a));
        var duplicate=legacyRow(Map.of("sourceRef","C12","customerSalutation","重复来源","customerMobile","13800004211"));
        var room=legacyRow(Map.of("sourceRef","R11","projectCode","IR","unit",Map.of("buildingCode","A","unitNo","2","roomNo","601","unitLabel","A-2-601","productType","RESIDENTIAL","totalPrice",3000000,"filedPrice",3000000)));
        var badRoom=legacyRow(Map.of("sourceRef","R12","projectCode","IR","unit",Map.of("buildingCode","A","roomNo","","totalPrice",1800000)));
        var corrected=legacyRow(Map.of("sourceRef","R12","projectCode","IR","unit",Map.of("buildingCode","A","roomNo","602","totalPrice",1800000)));
        long oppId, roomId;
        try(var s=salesLogin(tenant,a)){
            var p=acceptanceProject("IR");
            var preview=legacy.execute(new LegacyImportRequest("OPPORTUNITY",true,List.of(customer,duplicate)));
            assertThat(preview.successCount()).isEqualTo(1);assertThat(preview.errorSummary()).contains("第 2 行","重复");
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_opportunity WHERE tenant_id=421",Integer.class)).isZero();
            var saved=legacy.execute(new LegacyImportRequest("OPPORTUNITY",false,List.of(customer,duplicate)));
            assertThat(saved.successCount()).isEqualTo(1);assertThat(saved.errorSummary()).contains("第 2 行");
            oppId=jdbc.queryForObject("SELECT target_id FROM biz_re_import_mapping WHERE tenant_id=421 AND source_ref='C11'",Long.class);
            assertThat(opportunityService.getOpportunityDetail(oppId).primaryCustomerId()).isPositive();
            var createdEvent=new com.saasbasics.platform.outbox.OutboxEventPayload("E421","RE_OPPORTUNITY_CREATED","RE_OPPORTUNITY",String.valueOf(oppId),tenant,"{}");
            onCustomerCreated.handle(createdEvent);onCustomerCreated.handle(createdEvent);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_notification_route WHERE tenant_id=421 AND target_user_id=4211 AND opportunity_id=? AND event_type='RE_OPPORTUNITY_CREATED'",Integer.class,oppId)).isOne();
            var roomResult=legacy.execute(new LegacyImportRequest("UNIT",false,List.of(room,badRoom)));
            assertThat(roomResult.successCount()).as(roomResult.errorSummary()).isEqualTo(1);
            assertThat(roomResult.errorSummary()).contains("第 2 行","房号");
            var retry=legacy.execute(new LegacyImportRequest("UNIT",false,List.of(room,corrected)));
            assertThat(retry.successCount()).isEqualTo(1);assertThat(retry.skippedCount()).isEqualTo(1);
            assertThat(retry.reconciledAmount()).isEqualByComparingTo("4800000");
            roomId=jdbc.queryForObject("SELECT target_id FROM biz_re_import_mapping WHERE tenant_id=421 AND source_ref='R11'",Long.class);
            var visit=legacyRow(Map.of("sourceRef","V1","opportunityRef","C11","projectCode","IR","scheduledAt",LocalDateTime.now().plusDays(1).withNano(0),
                    "ownerUserId",b,"unitLabel","A-2-601"));
            var appointment=legacy.execute(new LegacyImportRequest("VISIT",false,List.of(visit)));
            assertThat(appointment.successCount()).as(appointment.errorSummary()).isEqualTo(1);
            assertThat(jdbc.queryForObject("SELECT host_user_id FROM biz_re_visit_appointment WHERE tenant_id=421 AND opportunity_id=? AND status='SCHEDULED'",Long.class,oppId)).isEqualTo(b);
            signedOpeningOrder(tenant,oppId,p.id(),roomId,a,"OLD-421");
            var balance=legacyRow(Map.of("sourceRef","BAL1","orderNo","OLD-421","ownerUserId",b,"settlementMonth","2026-11","pendingOrderAmount","12000.45","projectCode","IR"));
            var before=legacy.execute(new LegacyImportRequest("COMMISSION_OPENING",true,List.of(balance)));
            assertThat(before.reconciledAmount()).as(before.errorSummary()).isEqualByComparingTo("12000.45");
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_commission_ledger WHERE tenant_id=421",Integer.class)).isZero();
            var booked=legacy.execute(new LegacyImportRequest("COMMISSION_OPENING",false,List.of(balance)));
            assertThat(booked.reconciledAmount()).as(booked.errorSummary()).isEqualByComparingTo("12000.45");
            var duplicateBalance=legacy.execute(new LegacyImportRequest("COMMISSION_OPENING",false,List.of(balance)));
            assertThat(duplicateBalance.skippedCount()).isEqualTo(1);
            assertThat(jdbc.queryForObject("SELECT SUM(commission_amount) FROM biz_re_commission_ledger WHERE tenant_id=421 AND beneficiary_user_id=4212 AND ledger_type='OPENING_BALANCE'",BigDecimal.class)).isEqualByComparingTo("12000.45");
        }
        salesTenant(422,4221);
        try(var s=salesLogin(422,4221)){
            assertThat(legacy.execute(new LegacyImportRequest("UNIT",false,List.of(room))).errorSummary()).contains("项目编码不存在");
            assertThatThrownBy(()->opportunityService.getOpportunityDetail(oppId)).isInstanceOf(BizException.class);
        }
    }

    @Test
    void handoverPreservesOfflineNotesRequiresNewAdvisorAndRetriesOnlyOnce() {
        long tenant=423,a=4231,b=4232,c=4233;salesTenant(tenant,a,b,c);
        long opp,visit,transfer,draftId;int version;
        try(var s=salesLogin(tenant,a)) {
            opp=opportunityService.createOpportunity(json.convertValue(Map.of("customerSalutation","谢先生"),ReOpportunityCreateRequest.class),null).id();
            var invitation=followupService.createInvitation(new InvitationCreateRequest(opp,"FIRST_VISIT",List.of(),"IN_PERSON","首次看房",LocalDateTime.now().plusHours(1),null,a,null,null,List.of()));
            visit=followupService.respondInvitation(invitation.id(),new InvitationResponseRequest("ACCEPTED",null,null,null,60,List.of()),null).createdAppointmentId();
            version=jdbc.queryForObject("SELECT version FROM biz_re_visit_appointment WHERE id=?",Integer.class,visit);
            transfer=poolService.assignOrTransfer(opp,new AssignOpportunityRequest(b,15,"调班",null,null)).id();
        }
        try(var s=salesLogin(tenant,b)) {poolService.respondAssignment(transfer,true,null,null);}
        var draft=new OfflineSyncRequest("VISIT_FEEDBACK",visit,version,"{\"outcome\":\"COMPLETED\",\"unitFeedbacks\":[\"车库内记录：希望离电梯近\"]}","mobile-draft-0000423");
        try(var s=salesLogin(tenant,c)) {assertThatThrownBy(()->fieldDrafts.sync(draft)).isInstanceOf(BizException.class);}
        try(var s=salesLogin(tenant,a)) {
            var reply=fieldDrafts.sync(draft);draftId=reply.id();
            assertThat(reply.resolutionStatus()).isEqualTo("CONFLICT_PENDING");assertThat(reply.serverVersion()).isEqualTo(version);
            assertThat(fieldDrafts.sync(draft).id()).isEqualTo(draftId);
            assertThatThrownBy(()->fieldDrafts.resolve(draftId,true)).isInstanceOf(BizException.class);
        }
        try(var s=salesLogin(tenant,b)) {
            assertThat(fieldDrafts.list()).anyMatch(row->row.localPayloadJson().contains("离电梯近"));
            assertThat(fieldDrafts.resolve(draftId,true).resolutionStatus()).isEqualTo("RESOLVED_LOCAL");
            assertThat(fieldDrafts.resolve(draftId,true).resolutionStatus()).isEqualTo("RESOLVED_LOCAL");
            assertThat(jdbc.queryForObject("SELECT feedback_items_json FROM biz_re_visit_appointment WHERE id=?",String.class,visit)).contains("离电梯近");
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_contribution_event WHERE opportunity_id=? AND event_source='VISIT_COMPLETED'",Integer.class,opp)).isOne();
            var text="{\"opportunityId\":"+opp+",\"channel\":\"IN_PERSON\",\"quoteOrSummary\":\"复看已确定\"}";
            int ov=jdbc.queryForObject("SELECT version FROM biz_re_opportunity WHERE id=?",Integer.class,opp);
            var recent=new OfflineSyncRequest("FOLLOW_UP",opp,ov,text,"mobile-followup-00423");
            assertThat(fieldDrafts.sync(recent).resolutionStatus()).isEqualTo("SYNCED");fieldDrafts.sync(recent);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_follow_up WHERE opportunity_id=? AND quote_or_summary='复看已确定'",Integer.class,opp)).isOne();
        }
    }

    @Test
    void replacementShowsSixDayGapAndGuestSeesOnlyApprovedQuotations() throws Exception {
        long tenant=424,a=4241;salesTenant(tenant,a);
        try(var s=salesLogin(tenant,a)) {
            assertThatThrownBy(()->v13Service.createPublicShare(new PublicShareCreateRequest(1L,List.of(1L),"9988",null)))
                    .isInstanceOf(BizException.class).hasMessageContaining("当前岗位无权");
        }
        installPublisher(tenant,a,"query","share");
        try(var s=loginAs(tenant,"accept_"+tenant,a,"顾问"+a,List.of("biz_real_estate:query","biz_real_estate:create",
                "biz_real_estate:visit","biz_real_estate:phone","biz_real_estate:followup","biz_real_estate:share"))) {
            var opp=opportunityService.createOpportunity(json.convertValue(Map.of("customerSalutation","周老师"),ReOpportunityCreateRequest.class),null);
            var p=acceptanceProject("TIMELINE");
            var unit=projectService.upsertUnits(p.id(),new UnitBatchUpsertRequest(false,List.of(new UnitUpsertItem(null,"A","1",2,"201","A-201","RESIDENTIAL","三房","南",
                    new BigDecimal("100"),"GROSS","CNY",null,new BigDecimal("3000000"),new BigDecimal("3000000"),new BigDecimal("3"),null,"AVAILABLE","MANUAL")))).units().getFirst();
            LocalDate deadline=LocalDate.now().plusMonths(1).withDayOfMonth(12);
            jdbc.update("""
              INSERT INTO biz_re_unit_hold_request(tenant_id,unit_id,project_id,opportunity_id,applicant_user_id,request_mode,request_status,requested_until,confirmed_until,inventory_version_at_req)
              VALUES(?,?,?,?,?,'SELF','CONFIRMED',?,?,1)
              """,tenant,unit.id(),p.id(),opp.id(),a,deadline.atStartOfDay(),deadline.atTime(16,0));
            var hold=operations.replacementHolds(opp.id()).getFirst();
            long plan=operations.saveHomePlan(new ReOperationsDtos.HomePlan(opp.id(),"REPLACEMENT","置换计划",deadline,deadline.plusDays(6),hold.id(),"原房交割回执"));
            assertThat(jdbc.queryForObject("SELECT DATEDIFF(old_home_funds_date,deadline_snapshot) FROM biz_re_home_plan WHERE id=? AND timeline_evidence='原房交割回执'",Integer.class,plan)).isEqualTo(6);
            operations.saveHomePlan(new ReOperationsDtos.HomePlan(opp.id(),"WAITLIST","候补",deadline,null,null,null));
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_unit_hold_request WHERE tenant_id=424",Integer.class)).isOne();
            var parking=tradeService.createQuote(new QuoteCreateRequest(opp.id(),unit.id(),BigDecimal.ZERO,"{\"publicParkingAllowance\":8000,\"internalNote\":\"内部成本备注\"}",new BigDecimal("7800"),"STORE",null));
            var price=tradeService.createQuote(new QuoteCreateRequest(opp.id(),unit.id(),new BigDecimal("20000"),null,BigDecimal.ZERO,"DEVELOPER",null));
            assertThat(enterpriseService.compareQuotes(parking.id(),price.id()).benefitDifference()).isEqualByComparingTo("12000");
            var token=v13Service.createPublicShare(new PublicShareCreateRequest(opp.id(),List.of(unit.id()),"9988",null)).shareToken();
            assertThat(v13Service.viewGuestShare(token,"9988").units().getFirst().approvedBenefits()).containsExactly("房价减免 20000 元");
            tradeService.approveQuote(parking.id(),true);
            var displayed=v13Service.viewGuestShare(token,"9988").units().getFirst().approvedBenefits();
            assertThat(displayed).containsExactlyInAnyOrder("车位补贴 8000 元","房价减免 20000 元");
            assertThat(json.writeValueAsString(displayed)).doesNotContain("7800","内部成本备注","STORE");
            assertThatThrownBy(()->tradeService.createQuote(new QuoteCreateRequest(opp.id(),unit.id(),new BigDecimal("100000"),null,BigDecimal.ZERO,"DEVELOPER",null)))
                    .isInstanceOf(BizException.class).hasMessageContaining("下限");
            jdbc.update("UPDATE biz_re_quote SET valid_until=DATE_SUB(NOW(),INTERVAL 1 DAY) WHERE id=?",parking.id());
            assertThat(v13Service.viewGuestShare(token,"9988").units().getFirst().approvedBenefits()).containsExactly("房价减免 20000 元");
        }
    }

    @Test
    void phoneLimitSurvivesRollbackAlertsSupervisorAndWithdrawalKeepsSignedOriginal() {
        long tenant=425,a=4251,m=4259;salesTenant(tenant,a,m);
        jdbc.update("INSERT INTO iam_department(id,tenant_id,dept_code,dept_name,leader_user_id) VALUES(42501,425,'D425','门店',4259)");
        jdbc.update("INSERT INTO iam_employee(id,tenant_id,employee_no,employee_name,dept_id) VALUES(42511,425,'E425','顾问',42501)");
        jdbc.update("UPDATE iam_user SET employee_id=42511 WHERE id=4251");
        jdbc.update("INSERT INTO biz_re_tenant_config(tenant_id,plain_phone_daily_limit,plain_phone_hourly_limit) VALUES(425,1,1) ON DUPLICATE KEY UPDATE plain_phone_daily_limit=1,plain_phone_hourly_limit=1");
        try(var s=salesLogin(tenant,a)) {
            var opp=opportunityService.createOpportunity(json.convertValue(Map.of("customerSalutation","蒋女士","customerFullName","测试签约人",
                    "customerMobile","13800004251","consentMethod","SIGNED"),ReOpportunityCreateRequest.class),null);
            var member=opp.familyMembers().getFirst();
            var stored=jdbc.queryForMap("SELECT mobile_hash,mobile_cipher FROM biz_re_family_member WHERE id=?",member.id());
            assertThat((String)stored.get("mobile_hash")).startsWith("h2:");assertThat((String)stored.get("mobile_cipher")).startsWith("enc:");
            var legacyHash=securityService.phoneLookupIndexes(tenant,"13800004251").getLast();
            jdbc.update("UPDATE biz_re_family_member SET mobile_hash=? WHERE id=?",legacyHash,member.id());
            assertThat(opportunityService.findDedupCandidates("13800004251")).hasSize(1);
            opportunityService.revealMemberPhone(member.id());
            assertThat(jdbc.queryForObject("SELECT mobile_hash FROM biz_re_family_member WHERE id=?",String.class,member.id())).startsWith("h2:");
            for(int i=0;i<2;i++)assertThatThrownBy(()->opportunityService.revealMemberPhone(member.id())).isInstanceOf(BizException.class).hasMessageContaining("上限");
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_audit_log WHERE tenant_id=425 AND action_type='PLAIN_PHONE_RATE_ALERT'",Integer.class)).isEqualTo(2);
            assertThat(jdbc.queryForObject("SELECT sanitized_body FROM biz_re_notification_route WHERE tenant_id=425 AND target_user_id=4259",String.class)).doesNotContain("13800004251");
            String secret=totp.generateSecret();
            jdbc.update("UPDATE iam_user SET mfa_enabled=1,mfa_secret_enc=? WHERE id=?",vault.encrypt(secret),a);
            assertThatThrownBy(()->opportunityService.revealMemberPhone(member.id(),"invalid")).isInstanceOf(BizException.class);
            String code=totp.generateCode(secret,java.time.Instant.now());
            assertThat(opportunityService.revealMemberPhone(member.id(),code).mobile()).isEqualTo("13800004251");
            assertThatThrownBy(()->opportunityService.revealMemberPhone(member.id(),code)).isInstanceOf(BizException.class);
            signedOpeningOrder(tenant,opp.id(),1,1,a,"SIGNED-425");
            opportunityService.withdrawConsentAndAnonymize(member.id(),new ReConsentWithdrawRequest("买受人申请"));
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_family_member WHERE id=? AND full_name IS NULL AND mobile_hash IS NULL AND mobile_cipher IS NULL AND mobile_masked IS NULL AND dnd_enabled=1",Integer.class,member.id())).isOne();
            assertThat(jdbc.queryForObject("SELECT buyer_info_json FROM biz_re_order WHERE order_no='SIGNED-425'",String.class)).contains("签约凭据");
            assertThat(jdbc.queryForObject("SELECT title FROM biz_re_opportunity WHERE id=?",String.class,opp.id())).doesNotContain("蒋女士");
            assertThat(jdbc.queryForObject("SELECT customer_name FROM crm_business WHERE id=?",String.class,opp.crmBusinessId())).doesNotContain("蒋女士");
            assertThat(jdbc.queryForObject("SELECT detail_json FROM biz_re_audit_log WHERE tenant_id=425 AND action_type='PIPL_ANONYMIZE_MEMBER'",String.class)).contains("已签合同","买受人申请");
        }
    }


    @Autowired RealEstateBuyerDocumentService buyerDocs;
    @Autowired RealEstateBuyerRoster buyerRoster;
    @Autowired com.saasbasics.platform.modules.real_estate.mapper.ReBuyerDocumentMapper documentRows;
    @Autowired com.saasbasics.platform.common.file.PlatformFileStorageGateway fileGateway;
    @Autowired com.saasbasics.platform.modules.file.service.FileUploadSessionService fileSessions;

    private void assignFixtureDepartment(long tenant,long user,long department) {
        jdbc.update("INSERT INTO iam_employee(id,tenant_id,employee_no,employee_name,dept_id) VALUES(?,?,?,?,?)",user,tenant,"D"+user,"验收员工"+user,department);
        jdbc.update("UPDATE iam_user SET employee_id=? WHERE tenant_id=? AND id=?",user,tenant,user);
    }
    @Test
    void publicFollowupsAreReadableByOwnerAndTheirStoreManagerOnly() {
        long tenant=427,a=4271,b=4272,m=4273,other=4274,opp=4270001,east=42701,west=42702;
        salesTenant(tenant,a,b,m,other);
        jdbc.update("INSERT INTO iam_department(id,tenant_id,dept_code,dept_name) VALUES(?,?,'E','东店'),(?,?,'W','西店')",east,tenant,west,tenant);
        for(long u:List.of(a,b,m,other)) assignFixtureDepartment(tenant,u,u==other?west:east);
        jdbc.update("INSERT INTO iam_role(id,tenant_id,role_code,role_name,data_scope_type) VALUES(42710,427,'store_manager','店长','DEPT_ONLY')");
        for(long u:List.of(m,other)) jdbc.update("INSERT INTO iam_user_role(tenant_id,user_id,role_id) VALUES(?,?,42710)",tenant,u);
        jdbc.update("INSERT INTO biz_re_opportunity(id,tenant_id,opportunity_code,title,crm_business_id,primary_customer_id,owner_user_id,dept_id) VALUES(?,?,'A','本店需求',1,1,?,?)",opp,tenant,a,east);
        jdbc.update("INSERT INTO biz_re_follow_up(tenant_id,opportunity_id,occurred_at,recorded_at,operator_user_id,channel,quote_or_summary) VALUES(?,?,NOW(),NOW(),?,'CALL','请核对交付时间')",tenant,opp,a);
        try(var ctx=salesLogin(tenant,a)){assertThat(followupService.listFollowUps(opp)).hasSize(1);}
        try(var ctx=salesLogin(tenant,b)){assertThatThrownBy(()->followupService.listFollowUps(opp)).isInstanceOf(BizException.class);}
        var rights=List.of("biz_real_estate:query","biz_real_estate:team");
        try(var ctx=loginAs(tenant,"accept_427",m,"本店店长",rights)){assertThat(followupService.listFollowUps(opp)).hasSize(1);}
        try(var ctx=loginAs(tenant,"accept_427",other,"异店店长",rights)){assertThatThrownBy(()->followupService.listFollowUps(opp)).isInstanceOf(BizException.class);}
    }

    @Test
    void buyerEvidenceRequiresCurrentContractRolePurposeAndActiveGrant() throws Exception {
        long tenant=426,a=4261,sales=4262,manager=4263,finance=4264,east=42601,west=42602,order=42600001,project=426001,opp=4260001;
        salesTenant(tenant,a,sales,manager,finance);
        jdbc.update("INSERT INTO iam_department(id,tenant_id,dept_code,dept_name) VALUES(?,?,'E','东店'),(?,?,'W','西店')",east,tenant,west,tenant);
        for(long u:List.of(a,sales,manager,finance))assignFixtureDepartment(tenant,u,east);
        jdbc.update("INSERT INTO iam_role(id,tenant_id,role_code,role_name,data_scope_type) VALUES(42610,426,'contract_case','合同经办','DEPT_ONLY')");
        for(long u:List.of(manager,finance))jdbc.update("INSERT INTO iam_user_role(tenant_id,user_id,role_id) VALUES(?,?,42610)",tenant,u);
        jdbc.update("INSERT INTO plat_tenant_quota(tenant_id,quota_code,quota_name,quota_value) VALUES (426,'STORAGE_MB','测试材料容量',32)");
        jdbc.update("INSERT INTO file_storage(tenant_id,storage_code,storage_name,storage_type,base_path,is_default,allowed_exts) VALUES(426,'case_tests','合同私有文件','LOCAL',?,1,'bin')",temporaryStorage.toString());
        jdbc.update("INSERT INTO biz_re_project(id,tenant_id,project_code,project_name,city) VALUES(?,?,'P426','验收项目','苏州')",project,tenant);
        jdbc.update("INSERT INTO biz_re_opportunity(id,tenant_id,opportunity_code,title,crm_business_id,primary_customer_id,owner_user_id,dept_id) VALUES(?,?,'OP426','签约客户',1,1,?,?)",opp,tenant,a,east);
        String input="[{\"name\":\"验收甲\",\"idNo\":\"FIXTURE-IDENTITY-1234\",\"phone\":\"13900000001\"}]";
        jdbc.update("INSERT INTO biz_re_order(id,tenant_id,order_no,opportunity_id,project_id,unit_id,quote_id,owner_user_id,owner_dept_id,sale_mode,buyer_info_json,payment_method,order_status,agreed_total_price) VALUES(?,?,'ORD426',?,?,1,1,?,?,'SELF',?,'MORTGAGE','SUBSCRIBED',10000)",order,tenant,opp,project,a,east,input);
        String buyer;long doc;String objectKey;long storage;long grant;
        byte[] pdf="%PDF-1.4\nsynthetic contract evidence\n%%EOF".getBytes(java.nio.charset.StandardCharsets.UTF_8);
        var trade=List.of("biz_real_estate:query","biz_real_estate:trade");var cash=List.of("biz_real_estate:query","biz_real_estate:cashier");
        try(var ctx=loginAs(tenant,"accept_426",a,"合同经办",trade)){
            var older=json.writeValueAsString(Map.of("buyerInfoJson",input,"complianceMaterialsJson","{\"remarks\":\"测试按揭缺项\"}"));
            jdbc.update("INSERT INTO biz_re_contract_amendment(tenant_id,order_id,order_version,status,requested_by,requested_at,reason,proposal_json,previous_json) VALUES(?,?,1,'APPROVED',?,NOW(),'旧记录迁入',?,?)",tenant,order,a,older,older);
            assertThat(documentRows.legacyTenants(0)).extracting(com.saasbasics.platform.modules.real_estate.mapper.ReBuyerDocumentMapper.Legacy::id).contains(order);
            buyerDocs.protectHistoricalContract(tenant,order);
            assertThat(documentRows.legacyTenants(0)).extracting(com.saasbasics.platform.modules.real_estate.mapper.ReBuyerDocumentMapper.Legacy::id).doesNotContain(order);
            assertThat(jdbc.queryForObject("SELECT proposal_json FROM biz_re_contract_amendment WHERE order_id=?",String.class,order)).contains("sealedReview").doesNotContain("FIXTURE-IDENTITY","测试按揭缺项");
            buyer=buyerDocs.panel(order).buyers().getFirst().ref();
            String stored=jdbc.queryForObject("SELECT buyer_info_json FROM biz_re_order WHERE id=?",String.class,order);
            assertThat(stored).contains("idNoCipher").doesNotContain("FIXTURE-IDENTITY","13900000001");
            String masked=buyerRoster.masked("ORD426",stored);
            assertThat(masked).contains("****1234").doesNotContain("Cipher","FIXTURE-IDENTITY","13900000001");
            assertThat(buyerRoster.protectInput("ORD426",masked,stored)).contains(buyer);
            assertThatThrownBy(()->buyerDocs.upload(order,"unrelated", "IDENTITY","客户授权","document-01211",pdf)).isInstanceOf(BizException.class);
            doc=buyerDocs.upload(order,buyer,"IDENTITY","书面授权单-TEST","document-01211",pdf);
            assertThat(buyerDocs.upload(order,buyer,"IDENTITY","书面授权单-TEST","document-01211",pdf)).isEqualTo(doc);
            assertThat(buyerDocs.download(order,doc,"TRADE").bytes()).isEqualTo(pdf);
            buyerDocs.review(order,new RealEstateBuyerDocumentService.BuyerReview(buyer,"PASSED","MISSING","补齐收入证明"));
            assertThat(buyerDocs.panel(order).reviews()).extracting(RealEstateBuyerDocumentService.BuyerReview::missing).containsExactly("补齐收入证明");
            assertThat(jdbc.queryForObject("SELECT missing_cipher FROM biz_re_buyer_review WHERE order_id=?",String.class,order)).doesNotContain("收入证明");
            objectKey=jdbc.queryForObject("SELECT object_key FROM biz_re_buyer_document WHERE id=?",String.class,doc);
            storage=jdbc.queryForObject("SELECT id FROM file_storage WHERE tenant_id=?",Long.class,tenant);
            assertThat(new String(fileGateway.downloadBusinessObject(tenant,objectKey,"RE_BUYER_DOCUMENT_PRIVATE"),java.nio.charset.StandardCharsets.ISO_8859_1)).doesNotContain("synthetic contract evidence");
            assertThatThrownBy(()->fileGateway.downloadUserObject(tenant,objectKey)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->fileSessions.generatePresignedUrl(tenant,storage,objectKey,"GET",120)).isInstanceOf(BizException.class).hasMessageContaining("材料");
        }
        try(var ctx=salesLogin(tenant,sales)){assertThatThrownBy(()->buyerDocs.download(order,doc,"TRADE")).isInstanceOf(BizException.class);}
        try(var ctx=loginAs(tenant,"accept_426",manager,"本店店长",List.of("biz_real_estate:query","biz_real_estate:team"))){assertThatThrownBy(()->buyerDocs.download(order,doc,"TRADE")).isInstanceOf(BizException.class);}
        try(var ctx=loginAs(tenant,"accept_426",finance,"出纳",cash)){assertThat(buyerDocs.panel(order).items()).isEmpty();assertThatThrownBy(()->buyerDocs.download(order,doc,"MORTGAGE")).isInstanceOf(BizException.class);}
        try(var ctx=loginAs(tenant,"accept_426",a,"合同经办",trade)){
            buyerDocs.grant(order,doc,finance,"MORTGAGE",LocalDateTime.now().plusDays(1));grant=buyerDocs.panel(order).items().getFirst().grants().getFirst().id();
        }
        try(var ctx=loginAs(tenant,"accept_426",finance,"出纳",cash)){
            assertThat(buyerDocs.inbox()).singleElement().satisfies(access->{assertThat(access.orderId()).isEqualTo(order);assertThat(access.purpose()).isEqualTo("MORTGAGE");});
            assertThat(buyerDocs.panel(order).items()).hasSize(1);assertThat(buyerDocs.download(order,doc,"MORTGAGE").bytes()).isEqualTo(pdf);
            assertThatThrownBy(()->buyerDocs.download(order,doc,"SERVICE")).isInstanceOf(BizException.class);
            buyerDocs.review(order,new RealEstateBuyerDocumentService.BuyerReview(buyer,"PASSED","PASSED",""));
        }
        try(var ctx=loginAs(tenant,"accept_426",finance,"出纳",List.of("biz_real_estate:query","biz_real_estate:team"))){assertThat(buyerDocs.inbox()).isEmpty();assertThatThrownBy(()->buyerDocs.download(order,doc,"MORTGAGE")).isInstanceOf(BizException.class);}
        jdbc.update("UPDATE biz_re_buyer_document_grant SET allowed_until=DATE_SUB(NOW(),INTERVAL 1 SECOND) WHERE id=?",grant);
        try(var ctx=loginAs(tenant,"accept_426",finance,"出纳",cash)){assertThat(buyerDocs.inbox()).isEmpty();assertThatThrownBy(()->buyerDocs.download(order,doc,"MORTGAGE")).isInstanceOf(BizException.class);}
        try(var ctx=loginAs(tenant,"accept_426",a,"合同经办",trade)){buyerDocs.grant(order,doc,finance,"MORTGAGE",LocalDateTime.now().plusHours(1));buyerDocs.withdraw(order,doc,grant);}
        try(var ctx=loginAs(tenant,"accept_426",finance,"出纳",cash)){assertThatThrownBy(()->buyerDocs.download(order,doc,"MORTGAGE")).isInstanceOf(BizException.class);}
        try(var ctx=loginAs(tenant,"accept_426",a,"合同经办",trade)){
            buyerDocs.grant(order,doc,finance,"MORTGAGE",LocalDateTime.now().plusHours(1));
            jdbc.update("UPDATE biz_re_order SET buyer_info_json=? WHERE id=?",buyerRoster.protectInput("ORD426","[{\"name\":\"新买受人\"}]",null),order);
            assertThatThrownBy(()->buyerDocs.download(order,doc,"TRADE")).isInstanceOf(BizException.class);
            buyerDocs.revoke(order,doc);
        }
        salesTenant(428,4281);
        try(var ctx=loginAs(428,"accept_428",4281,"其他租户财务",cash)){assertThat(buyerDocs.inbox()).isEmpty();assertThatThrownBy(()->buyerDocs.download(order,doc,"MORTGAGE")).isInstanceOf(BizException.class);}
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_audit_log WHERE tenant_id=426 AND action_type='BUYER_FILE_DOWNLOAD'",Integer.class)).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_audit_log WHERE tenant_id=426 AND action_type='BUYER_FILE_DENIED'",Integer.class)).isGreaterThanOrEqualTo(5);
    }
    private TenantAccessContextHolder.Scope salesLogin(long tenant,long user) {
        return loginAs(tenant,"accept_"+tenant,user,"顾问"+user,List.of("tenant:write","biz_real_estate:query","biz_real_estate:create",
                "biz_real_estate:visit","biz_real_estate:phone","biz_real_estate:assign","biz_real_estate:pool","biz_real_estate:followup"));
    }

    // Guest links recheck persisted installation and IAM, not the test thread's principal.
    private void installPublisher(long tenant,long advisor,String... actions) {
        assertThat(jdbc.queryForObject("SELECT installed_revision FROM plat_tenant_app WHERE tenant_id=? AND app_code='real_estate'",
                Integer.class,tenant)).isPositive();
        long role=tenant*1000+17;
        jdbc.update("INSERT INTO iam_role(id,tenant_id,role_code,role_name) VALUES(?,?,'publisher','发卡顾问')",role,tenant);
        jdbc.update("INSERT INTO iam_user_role(tenant_id,user_id,role_id) VALUES(?,?,?)",tenant,advisor,role);
        for (String code:actions) {
            String key="biz_real_estate:"+code;
            // The lightweight share action may be absent on a legacy installation.
            if (code.equals("share")) jdbc.update("""
                    INSERT INTO iam_api_resource(tenant_id,resource_code,resource_name,http_method,url_pattern)
                    SELECT ?,?,'分享选房单','POST','/api/real-estate/public-shares'
                    WHERE NOT EXISTS (SELECT 1 FROM iam_api_resource WHERE tenant_id=? AND resource_code=? AND deleted=0)
                    """,tenant,key,tenant,key);
            assertThat(jdbc.update("""
                    INSERT INTO iam_role_api(tenant_id,role_id,api_resource_id)
                    SELECT tenant_id,?,id FROM iam_api_resource
                    WHERE tenant_id=? AND resource_code=? AND status='ENABLED' AND deleted=0
                    """,role,tenant,key)).isOne();
        }
    }

    private void salesTenant(long tenant,long... users) {
        jdbc.update("INSERT INTO plat_tenant(id,tenant_code,tenant_name,package_id) VALUES(?,?,?,4)",tenant,"accept_"+tenant,"销售闭环测试"+tenant);
        for(long id:users) jdbc.update("INSERT INTO iam_user(id,tenant_id,user_code,username,nickname) VALUES(?,?,?,?,?)",id,tenant,"U"+id,"sales_"+id,"顾问"+id);
        try(var owner=salesLogin(tenant,users[0])) {
            tenantAppService.subscribeApp(tenant,new TenantAppSubscribeRequest("real_estate",null,null,1));
        }
    }

    @Test
    void companyAndSelfSourcedOpportunitiesKeepSeparateOwnershipThroughConcurrentPoolClaims() throws Exception {
        long tenant=411,a=4111,b=4112,c=4113,d=4114;
        long outside=4115;
        salesTenant(tenant,a,b,c,d,outside);
        jdbc.update("INSERT INTO iam_department(id,tenant_id,dept_code,dept_name) VALUES(41101,?,'S411','本店')",tenant);
        for (long employee:List.of(a,b,c,d)) {
            jdbc.update("INSERT INTO iam_employee(id,tenant_id,employee_no,employee_name,dept_id) VALUES(?,?,?,?,41101)",
                    employee,tenant,"E"+employee,"本店顾问"+employee);
            jdbc.update("UPDATE iam_user SET employee_id=? WHERE tenant_id=? AND id=?",employee,tenant,employee);
        }
        long pool;
        try(var login=salesLogin(tenant,a)) { pool=poolService.createPool(new PoolCreateRequest("P01","门店公海","STORE",null,15,30,true,7)); }
        try(var login=salesLogin(tenant,outside)) { assertThat(poolService.listPools()).isEmpty(); }
        for(String source:List.of("COMPANY_ASSIGNED","SELF_DEVELOPED")) {
            ReOpportunityDetailResponse original;
            long sibling;
            long transfer;
            try(var login=salesLogin(tenant,a)) {
                original=opportunityService.createOpportunity(json.convertValue(Map.of("customerSalutation","首套客户","originalSource",source,
                        "sourceType",source),ReOpportunityCreateRequest.class),"create-"+source);
                var second=opportunityService.createOpportunity(json.convertValue(Map.of("customerSalutation","另购父母房","existingCustomerId",original.primaryCustomerId(),
                        "existingFamilyId",original.familyId(),"title","另一次购买"),ReOpportunityCreateRequest.class),"sibling-"+source);
                sibling=second.id();
                var pending=poolService.assignOrTransfer(sibling,new AssignOpportunityRequest(c,15,"独立购房计划",null,null));
                transfer=poolService.assignOrTransfer(original.id(),new AssignOpportunityRequest(b,15,"顾问交接",null,null)).id();
                try(var loginC=salesLogin(tenant,c)) {poolService.respondAssignment(pending.id(),true,null,null);}
            }
            try(var login=salesLogin(tenant,b)) {
                assertThat(poolService.listPendingAssignments()).anyMatch(row -> row.id().equals(transfer));
                poolService.respondAssignment(transfer,true,null,null);
                poolService.dropToPool(original.id(),new DropToPoolRequest(pool,"与客户沟通方式不合",true,List.of(),null));
                assertThatThrownBy(()->crmService.returnCustomerToPool(original.primaryCustomerId())).isInstanceOf(BizException.class);
            }
            var ready=new java.util.concurrent.CountDownLatch(2);
            var start=new java.util.concurrent.CountDownLatch(1);
            var answers=new java.util.ArrayList<java.util.concurrent.Future<Long>>();
            try(var executor=java.util.concurrent.Executors.newFixedThreadPool(2)) {
                for(long claimant:List.of(c,d)) answers.add(executor.submit(()->{
                    try(var login=salesLogin(tenant,claimant)){
                        ready.countDown(); start.await();
                        try { poolService.claimFromPool(original.id()); return claimant; }
                        catch(BizException e){assertThat(e.getCode()).isEqualTo("POOL_CLAIM_CONFLICT");return 0L;}
                    } finally {AuthContext.clear();}
                }));
                assertThat(ready.await(10,java.util.concurrent.TimeUnit.SECONDS)).isTrue();start.countDown();
                var winners=new java.util.ArrayList<Long>();
                for(var answer:answers) {long winner=answer.get(25,java.util.concurrent.TimeUnit.SECONDS);if(winner>0) winners.add(winner);}
                assertThat(winners).hasSize(1);
                assertThat(jdbc.queryForObject("SELECT owner_user_id FROM crm_business WHERE id=?",Long.class,original.crmBusinessId())).isEqualTo(winners.getFirst());
                assertThat(jdbc.queryForObject("SELECT owner_user_id FROM crm_customer WHERE id=?",Long.class,original.primaryCustomerId())).isEqualTo(a);
                assertThat(jdbc.queryForObject("SELECT b.owner_user_id FROM crm_business b JOIN biz_re_opportunity o ON o.crm_business_id=b.id WHERE o.id=?",Long.class,sibling)).isEqualTo(c);
                assertThat(jdbc.queryForObject("SELECT owner_user_id FROM biz_re_opportunity WHERE id=?",Long.class,original.id())).isEqualTo(winners.getFirst());
                assertThat(jdbc.queryForObject("SELECT owner_user_id FROM biz_re_opportunity WHERE id=?",Long.class,sibling)).isEqualTo(c);
                assertThat(jdbc.queryForObject("SELECT original_source FROM biz_re_opportunity WHERE id=?",String.class,original.id())).isEqualTo(source);
                try(var login=salesLogin(tenant,winners.getFirst())) {
                    assertThat(poolService.listContributions(original.id())).extracting(ContributionEventResponse::contributorUserId).contains(a,b,winners.getFirst());
                    assertThat(opportunityService.getOpportunityDetail(original.id()).originChannel()).isEqualTo(source);
                }
            }
            try(var login=salesLogin(tenant,a)){
                assertThat(poolService.listContributions(original.id())).isNotEmpty().allMatch(row->row.contributorUserId().equals(a));
            }
        }
    }

    @Test
    void visitReschedulesRejectStaleRoomsAndDelegatedPhoneExpiresBeforeRecapRights() {
        long tenant=412,owner=4121,delegate=4122;
        salesTenant(tenant,owner,delegate,4129);
        jdbc.update("INSERT INTO iam_role(id,tenant_id,role_code,role_name,data_scope_type,status,deleted) VALUES(41290,412,'visit_manager','带看经理','ALL','ENABLED',0)");
        jdbc.update("INSERT INTO iam_user_role(tenant_id,user_id,role_id) VALUES(412,4129,41290)");
        ReOpportunityDetailResponse opportunity;
        Long member;
        long appointment;
        long futureChain;
        LocalDateTime start=java.time.LocalDate.now().plusDays(3).atTime(10,0);
        try(var login=salesLogin(tenant,owner)) {
            opportunity=opportunityService.createOpportunity(json.convertValue(Map.of("customerSalutation","牟女士","customerMobile","13800137777",
                    "visibilityScope","SUMMARY_ONLY"),ReOpportunityCreateRequest.class),"delegated-visit");
            member=opportunity.familyMembers().getFirst().id();
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_consent_record WHERE tenant_id=412",Integer.class)).isZero();
            var credentials = json.convertValue(Map.of("salutation","丈夫","mobile","13800136666","contactConsentMethod","ORAL_CONFIRMED"),ReFamilyMemberSaveRequest.class);
            var family=opportunityService.addFamilyMember(opportunity.id(),credentials).familyMembers();
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_consent_record WHERE tenant_id=412 AND consent_method='ORAL_CONFIRMED'",Integer.class)).isEqualTo(1);
            List<Long> participants=family.stream().map(row -> row.id()).toList();
            var invitation=followupService.createInvitation(new InvitationCreateRequest(opportunity.id(),"ONSITE",participants,"WECHAT","初访",
                    start,"案场",owner,null,"MEETING_ROOM",List.of()));
            var confirm=new InvitationResponseRequest("ACCEPTED","已约好",null,null,60,null);
            var accepted=followupService.respondInvitation(invitation.id(),confirm,"accept-appointment");
            assertThat(followupService.respondInvitation(invitation.id(),confirm,"accept-appointment").createdAppointmentId()).isEqualTo(accepted.createdAppointmentId());
            var day = start.toLocalDate();
            followupService.createWorkPlan(new WorkPlanCreateRequest(null, "PERSONAL", "今日回访", day, null, null, true, null, null));
            var metrics = followupService.agendaCounts(day);
            assertThat(metrics.visits()).isEqualTo(1L);
            assertThat(metrics.plans()).isPositive().isEqualTo((long) followupService.listWorkPlans(day, day).size());
            assertThat(followupService.agendaCounts(day.minusDays(1)).visits()).isZero();
            var newTime=new RescheduleVisitRequest(start.plusDays(1),null,"家庭调整时间",null,null,false,null);
            var moved=followupService.rescheduleVisit(accepted.createdAppointmentId(),newTime);
            assertThat(moved.chainId()).isEqualTo(accepted.appointmentChainId());
            assertThat(followupService.rescheduleVisit(accepted.createdAppointmentId(),newTime).id()).isEqualTo(moved.id());
            assertThat(jdbc.queryForObject("SELECT SUM(reminder_active) FROM biz_re_work_plan WHERE related_appointment_id=?",Integer.class,accepted.createdAppointmentId())).isZero();
            assertThat(jdbc.queryForObject("SELECT reschedule_reason FROM biz_re_visit_appointment WHERE id=?",String.class,accepted.createdAppointmentId())).isEqualTo("家庭调整时间");
            var decline=followupService.createInvitation(new InvitationCreateRequest(opportunity.id(),"ONSITE",participants,"WECHAT","另一个提议",
                    start.plusDays(7),null,owner,null,null,null));
            var no=new InvitationResponseRequest("DECLINED","出差",start.plusDays(8),owner,null,null);
            var answered = followupService.respondInvitation(decline.id(),no,"decline");
            assertThat(answered.decisionReason()).isEqualTo("出差");
            assertThat(answered.nextContactAt()).isEqualTo(start.plusDays(8));
            assertThat(answered.nextOwnerUserId()).isEqualTo(owner);
            assertThat(operations.rows("visits/invitations",decline.id(),null,1,10).rows())
                    .singleElement().satisfies(row -> assertThat(row.get("reason")).isEqualTo("出差"));
            followupService.respondInvitation(decline.id(),no,"decline-retry");
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_work_plan WHERE tenant_id=412 AND task_type='CALL_BACK'",Integer.class)).isEqualTo(1);
            var later = followupService.createInvitation(new InvitationCreateRequest(opportunity.id(),"ONSITE",participants,
                    "WECHAT","下一次看房",start.plusDays(9),null,owner,null,null,null));
            jdbc.update("UPDATE biz_re_family_member SET dnd_enabled=1 WHERE tenant_id=412 AND id=?", member);
            followupService.respondInvitation(later.id(),no,"decline-while-dnd");
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_work_plan WHERE tenant_id=412 AND task_type='CALL_BACK'",Integer.class)).isEqualTo(1);
            jdbc.update("UPDATE biz_re_family_member SET dnd_enabled=0 WHERE tenant_id=412 AND id=?", member);
            jdbc.update("UPDATE biz_re_visit_appointment SET scheduled_start_at=DATE_SUB(NOW(),INTERVAL 3 HOUR), scheduled_end_at=DATE_SUB(NOW(),INTERVAL 2 HOUR) WHERE id=?",moved.id());
            followupService.completeVisit(moved.id(),new VisitCompletionRequest("NO_SHOW",null,null,0,List.of(),List.of(),null,"未到场"));
            var rebook=new RescheduleVisitRequest(start.plusDays(4),null,"客户周三可到场",null,null,false,null);
            var fresh=followupService.rescheduleVisit(moved.id(),rebook);
            assertThat(followupService.rescheduleVisit(moved.id(),rebook).id()).isEqualTo(fresh.id());
            assertThat(fresh.chainId()).isNotEqualTo(moved.chainId());
            assertThat(jdbc.queryForObject("SELECT status FROM biz_re_appointment_chain WHERE id=?",String.class,moved.chainId())).isEqualTo("OVERDUE_CLOSED");
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_visit_appointment WHERE tenant_id=412 AND status='SCHEDULED'",Integer.class)).isEqualTo(1);
            appointment=fresh.id();futureChain=fresh.chainId();
            var sameBooking=followupService.createInvitation(new InvitationCreateRequest(opportunity.id(),"ONLINE_TOUR",participants,"WECHAT","线上沟通",
                    rebook.newStartAt(),"线上",delegate,null,"OTHER_ROOM",null));
            assertThatThrownBy(()->followupService.respondInvitation(sameBooking.id(),confirm,"clash")).isInstanceOf(BizException.class);
            var leave=new LeaveDelegationRequest(rebook.newStartAt().minusHours(1),rebook.newStartAt().plusHours(2),"请假",delegate,24);
            jdbc.update("INSERT INTO biz_re_visit_appointment(tenant_id,chain_id,opportunity_id,owner_user_id,host_user_id,scheduled_start_at,scheduled_end_at,status) VALUES(412,?,?,4122,4122,?,?,'SCHEDULED')",
                    futureChain,opportunity.id(),rebook.newStartAt(),rebook.newStartAt().plusHours(1));
            assertThatThrownBy(()->followupService.submitLeaveAndApproveDelegation(leave)).isInstanceOf(BizException.class).hasMessageContaining("其他带看");
            jdbc.update("UPDATE biz_re_visit_appointment SET status='CANCELLED' WHERE tenant_id=412 AND owner_user_id=4122");
            var requested=followupService.submitLeaveAndApproveDelegation(leave);
            assertThat(requested.affectedAppointmentIds()).containsExactly(appointment);
            assertThat(requested.status()).isEqualTo("PENDING");
            var ownerPrincipal=AuthContext.requirePrincipal();
            try(var delegateLogin=salesLogin(tenant,delegate)) {
                assertThatThrownBy(()->opportunityService.revealVisitContact(appointment)).isInstanceOf(BizException.class);
                assertThatThrownBy(()->followupService.decideLeave(requested.id(),delegate,true)).isInstanceOf(BizException.class);
            } finally { AuthContext.set(ownerPrincipal); }
            try(var manager=loginAs(tenant,"accept_412",4129,"带看经理",List.of("biz_real_estate:team","biz_real_estate:query"))) {
                assertThat(followupService.decideLeave(requested.id(),delegate,true).status()).isEqualTo("APPROVED");
                assertThatThrownBy(()->followupService.decideLeave(requested.id(),delegate,true)).isInstanceOf(BizException.class).hasMessageContaining("已处理");
            } finally { AuthContext.set(ownerPrincipal); }
            var walk=followupService.recordWalkInVisit(new WalkInVisitRequest(opportunity.id(),null,participants,List.of("101","102","103"),List.of("101临街","102采光","103面积"),"周日再看"));
            assertThat(walk.visitMode()).isEqualTo("WALK_IN");assertThat(walk.actualAttendeeCount()).isEqualTo(2);assertThat(walk.feedbackItems()).hasSize(3);
            var online=followupService.createInvitation(new InvitationCreateRequest(opportunity.id(),"ONLINE_TOUR",participants,"WECHAT","线上看房",start.plusDays(10),null,owner,null,null,null));
            var video=followupService.respondInvitation(online.id(),confirm,"online-complete");
            assertThat(followupService.completeVisit(video.createdAppointmentId(),new VisitCompletionRequest("COMPLETED",null,null,2,List.of("了解户型"),List.of(),null,null)).visitMode()).isEqualTo("ONLINE");
        }
        try(var login=salesLogin(tenant,delegate)){
            assertThat(opportunityService.revealVisitContact(appointment).mobile()).isEqualTo("13800137777");
            assertThatThrownBy(()->opportunityService.revealMemberPhone(member)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->opportunityService.getOpportunityDetail(opportunity.id())).isInstanceOf(BizException.class);
            jdbc.update("UPDATE biz_re_visit_appointment SET delegate_end_at=NOW(), recap_grace_until=DATE_ADD(NOW(),INTERVAL 24 HOUR) WHERE id=?",appointment);
            assertThatThrownBy(()->opportunityService.revealVisitContact(appointment)).isInstanceOf(BizException.class).hasMessageContaining("到期");
            var recap=new VisitCompletionRequest("COMPLETED",null,null,2,List.of("一号采光","二号临街","三号安静"),List.of(),"下周复看",null);
            assertThat(followupService.completeVisit(appointment,recap).actualAttendeeCount()).isEqualTo(2);
            assertThat(followupService.completeVisit(appointment,recap).feedbackItems()).hasSize(3);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_contribution_event WHERE tenant_id=412 AND role_type='DELEGATE_VISIT'",Integer.class)).isEqualTo(1);
            jdbc.update("UPDATE biz_re_visit_appointment SET recap_grace_until=DATE_SUB(NOW(),INTERVAL 1 SECOND) WHERE id=?",appointment);
            assertThatThrownBy(()->followupService.completeVisit(appointment,recap)).isInstanceOf(BizException.class).hasMessageContaining("宽限期");
        }
    }

    @Test
    void followUpHistoryPaginatesEqualTimesAndBackfillsAndRechecksTheCurrentOwnerOnEveryPage() {
        long tenant=602L,owner=6021L,other=6022L,opportunity=602001L,otherOpportunity=602002L;
        jdbc.update("INSERT INTO plat_tenant(id,tenant_code,tenant_name,package_id) VALUES(602,'history_cursor','跟进游标验收',4)");
        for(long id:List.of(opportunity,otherOpportunity)) jdbc.update(
                "INSERT INTO biz_re_opportunity(id,tenant_id,opportunity_code,title,crm_business_id,primary_customer_id,owner_user_id) VALUES(?,602,?,'购房计划',?,?,?)",
                id,"H"+id,id,id,id==opportunity?owner:other);
        var newest=LocalDateTime.of(2026,10,30,14,0);var same= newest.minusDays(1);
        String insert="INSERT INTO biz_re_follow_up(tenant_id,opportunity_id,occurred_at,recorded_at,operator_user_id,channel,quote_or_summary,deleted) VALUES(602,?,?,NOW(),6021,'CALL',?,?)";
        for(int i=0;i<105;i++) jdbc.update(insert,opportunity,i<4?newest:same,"原记录"+i,0);
        jdbc.update(insert,opportunity,newest,"已删除记录",1);
        jdbc.update(insert,otherOpportunity,newest,"其他家庭",0);
        jdbc.update("UPDATE biz_re_opportunity SET family_id=60211 WHERE id=?",opportunity);
        jdbc.update("INSERT INTO iam_user(id,tenant_id,user_code,username,nickname) VALUES(6022,602,'U6022','next_owner','林顾问')");
        jdbc.update("INSERT INTO biz_re_project(tenant_id,project_code,project_name,city) VALUES(602,'R602','滨江一期','杭州')");
        jdbc.update("INSERT INTO biz_re_family_member(id,tenant_id,family_id,salutation,roles_json) VALUES(602101,602,60211,'母亲','[]'),(602102,602,60212,'别家成员姓名','[]')");
        jdbc.update("UPDATE biz_re_follow_up SET communicated_member_ids_json='[602101,602102]',project_code='R602',unit_label='2-101',interests_and_objections='担心噪音',intent_basis='第二次到访',next_owner_user_id=6022,deferred=1,defer_reason='待家属回城',is_backfill=1 WHERE tenant_id=602 AND quote_or_summary='原记录3'");

        var permissions=List.of("biz_real_estate:query");
        try(var scope=loginAs(tenant,"history_cursor",owner,"owner",permissions)){
            var first=followupService.followUpPage(opportunity,null,null,3);
            assertThat(first.items().stream().map(r->r.quoteOrSummary())).containsExactly("原记录3","原记录2","原记录1");
            var rich=first.items().getFirst();
            assertThat(rich.communicatedMembers().stream().map(m->m.salutation())).containsExactly("母亲","成员资料当前不可见");
            assertThat(rich.projectName()).isEqualTo("滨江一期");assertThat(rich.unitLabel()).isEqualTo("2-101");
            assertThat(rich.interestsAndObjections()).isEqualTo("担心噪音");assertThat(rich.intentBasis()).isEqualTo("第二次到访");
            assertThat(rich.nextOwnerName()).isEqualTo("林顾问");assertThat(rich.deferred()).isTrue();
            assertThat(rich.deferReason()).isEqualTo("待家属回城");assertThat(rich.backfill()).isTrue();
            var cursor=first.nextCursor();
            assertThat(cursor.id()).isEqualTo(first.items().getLast().id().toString());
            assertThat(followupService.listFollowUps(opportunity)).hasSize(100);
            jdbc.update(insert,opportunity,newest.plusHours(2),"翻页时刚写的新跟进",0);
            jdbc.update(insert,opportunity,same.minusDays(2),"补录更早的到访",0);
            var all=new java.util.ArrayList<>(first.items());
            while(cursor!=null) {
                var page=followupService.followUpPage(opportunity,cursor.occurredAt(),Long.valueOf(cursor.id()),17);
                all.addAll(page.items());cursor=page.nextCursor();
            }
            assertThat(all).hasSize(106);assertThat(all.stream().map(r->r.id()).distinct().count()).isEqualTo(106);
            assertThat(all.getLast().quoteOrSummary()).isEqualTo("补录更早的到访");
            assertThat(all.stream().map(r->r.quoteOrSummary())).doesNotContain("翻页时刚写的新跟进","已删除记录","其他家庭");
            assertThat(followupService.followUpPage(opportunity,null,null,2).items().getFirst().quoteOrSummary()).isEqualTo("翻页时刚写的新跟进");
            assertThatThrownBy(()->followupService.followUpPage(opportunity,newest,null,5)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->followupService.followUpPage(opportunity,null,null,0)).isInstanceOf(BizException.class);
            jdbc.update("UPDATE biz_re_opportunity SET owner_user_id=? WHERE tenant_id=? AND id=?",other,tenant,opportunity);
            assertThatThrownBy(()->followupService.followUpPage(opportunity,first.nextCursor().occurredAt(),Long.valueOf(first.nextCursor().id()),3)).isInstanceOf(BizException.class);
        }
        jdbc.update("UPDATE biz_re_opportunity SET visibility_scope='SUMMARY_ONLY' WHERE tenant_id=? AND id=?",tenant,opportunity);
        try(var scope=loginAs(tenant,"history_cursor",owner,"summary_mgr",List.of("*"))){
            var hidden=followupService.followUpPage(opportunity,same,Long.MAX_VALUE,25);
            assertThat(hidden.summaryRestricted()).isTrue();assertThat(hidden.items()).isEmpty();assertThat(hidden.nextCursor()).isNull();
        }
    }

    @Test
    void storeOwnershipCooperationAndWorkplaceQueuesUseRealTenantRows() {
        long tenant=308L, east=30801L, west=30802L, first=3081L, second=3082L;
        var permissions=List.of("biz_real_estate:team","biz_real_estate:analytics","biz_real_estate:governance","biz_real_estate:cashier",
                "biz_real_estate:cash_review","biz_real_estate:commission_review","biz_real_estate:commission_rules",
                "biz_real_estate:assign","biz_real_estate:visit","biz_real_estate:query","biz_real_estate:oa","biz_real_estate:fund_documents");
        jdbc.update("INSERT INTO plat_tenant(id,tenant_code,tenant_name,package_id) VALUES (308,'re_two_stores','双店回归',4)");
        for(int i=0;i<2;i++) {
            long dept=i==0?east:west, employee=first+i;
            jdbc.update("INSERT INTO iam_department(id,tenant_id,dept_code,dept_name) VALUES(?,?,?,?)",dept,tenant,"D"+i,i==0?"东店":"西店");
            jdbc.update("INSERT INTO iam_employee(id,tenant_id,employee_no,employee_name,dept_id) VALUES(?,?,?,?,?)",employee,tenant,"E"+i,"顾问"+i,dept);
            jdbc.update("INSERT INTO iam_user(id,tenant_id,user_code,username,nickname,employee_id) VALUES(?,?,?,?,?,?)",employee,tenant,"U"+i,"sales"+i,"顾问"+i,employee);
        }
        jdbc.update("INSERT INTO iam_role(id,tenant_id,role_code,role_name,data_scope_type) VALUES(30810,?,'store_manager','店长','DEPT_ONLY')",tenant);
        for(long manager:List.of(first,second)) jdbc.update("INSERT INTO iam_user_role(tenant_id,user_id,role_id) VALUES(?,?,30810)",tenant,manager);
        long project=308001L,opportunity=3080001L,order=30800001L;
        jdbc.update("INSERT INTO biz_re_project(id,tenant_id,project_code,project_name,city) VALUES(?,?,'P308','双店住宅','苏州')",project,tenant);
        jdbc.update("INSERT INTO biz_re_opportunity(id,tenant_id,opportunity_code,title,crm_business_id,primary_customer_id,owner_user_id,dept_id) VALUES(?,?,'OP308','自拓家庭',1,1,?,?)",opportunity,tenant,first,east);
        for(int i=0;i<3;i++) jdbc.update("""
                INSERT INTO biz_re_order(id,tenant_id,order_no,opportunity_id,project_id,unit_id,quote_id,owner_user_id,owner_dept_id,sale_mode,
                         buyer_info_json,payment_method,order_status,agreed_total_price,signed_at)
                VALUES (?,?,?,?,?,1,?,?,?,?,?,'FULL','SIGNED',?,NOW())
                """,order+i,tenant,"O308-"+i,opportunity,project,order+i,i==1?second:first,i==2?null:i==0?east:west,"SELF","[]",1000+i*100);
        Long coopId;
        try(var scope=loginAs(tenant,"re_two_stores",first,"east",permissions)) {
            var proposed=enterpriseService.createCoop(new CrossStoreCoopRequest(opportunity,order,west,second,new BigDecimal("25.0"),null));
            coopId=proposed.id();assertThat(proposed.coopStatus()).isEqualTo("PENDING");
            assertThat(proposed.allowedActions()).doesNotContain("ACCEPT");
            assertThatThrownBy(()->enterpriseService.decideCoop(coopId,new CrossStoreCoopDecisionRequest("ACCEPT","本店签收"))).isInstanceOf(BizException.class);
        }
        try(var scope=loginAs(tenant,"re_two_stores",second,"west",permissions)) {
            assertThat(enterpriseService.listCrossStoreCoops()).singleElement().satisfies(c->assertThat(c.allowedActions()).contains("ACCEPT"));
            assertThat(enterpriseService.decideCoop(coopId,new CrossStoreCoopDecisionRequest("ACCEPT","确认25%联卖分成")).coopStatus()).isEqualTo("ACTIVE");
            assertThatThrownBy(()->enterpriseService.decideCoop(coopId,new CrossStoreCoopDecisionRequest("ACCEPT","重复签收"))).isInstanceOf(BizException.class);
            assertThat(enterpriseService.getGroupConsolidatedReport().deduplicatedOrderCount()).isEqualTo(1);
        }
        try(var scope=loginAs(tenant,"re_two_stores",first,"hq",List.of("*"))) {
            var report=enterpriseService.getGroupConsolidatedReport();
            assertThat(report.deduplicatedOrderCount()).isEqualTo(3);
            assertThat(report.unassignedOrderCount()).isEqualTo(1);assertThat(report.unassignedSignedGmv()).isEqualByComparingTo("1200");
            assertThat(report.storeBreakdown()).filteredOn(row->east==row.deptId()).singleElement().satisfies(row->assertThat(row.allocatedGmv()).isEqualByComparingTo("750"));
            assertThat(report.storeBreakdown()).filteredOn(row->west==row.deptId()).singleElement().satisfies(row->assertThat(row.allocatedGmv()).isEqualByComparingTo("1350"));
        }
        try(var scope=loginAs(tenant,"re_two_stores",first,"east",List.of("biz_real_estate:query"))) {
            assertThatThrownBy(()->operations.rows("commissions/payments",null,null,1,20)).isInstanceOf(BizException.class);
        }
    }

    @Test
    void eachDepartmentWorkQueueExecutesAgainstMysql() {
        try(var scope=loginAs(309,"re_empty_dept",3091,"queue_reader",List.of("*"))) {
            var handles=List.of("team/roster","team/pipeline","team/coaching","team/transfers","customers/assignments","visits/invitations","visits/records",
                    "matching/waitlist","funds/accounts","funds/receipts","funds/invoices","funds/partners","funds/expenses","funds/reconciliation","aftersales/mortgages","commissions/contributions",
                    "commissions/payments","commissions/schemes","analytics/inventory","analytics/conversion","analytics/targets","analytics/revenue","analytics/ownership",
                    "oa/notices","oa/training","settings/access","settings/policies","settings/privacy","settings/imports","settings/integrations","settings/offline");
            org.junit.jupiter.api.Assertions.assertAll(handles.stream().map(handle->()-> {
                try { assertThat(operations.rows(handle,null,null,1,20).rows()).isEmpty(); }
                catch(Exception failure){ throw new AssertionError("工作页 SQL "+handle+" "+org.springframework.core.NestedExceptionUtils.getMostSpecificCause(failure).getMessage(),failure); }
            }));
        }
    }

    @Test
    void cashierRefundEvidenceReimbursementAndReceivablesCloseWithoutDoublePosting() {
        long tenant=312L, store=31201L, cashier=3121L, reviewer=3122L, order=31200001L, project=312001L;
        jdbc.update("INSERT INTO plat_tenant(id,tenant_code,tenant_name,package_id) VALUES(312,'re_finance_flow','结算回归',4)");
        jdbc.update("INSERT INTO iam_department(id,tenant_id,dept_code,dept_name) VALUES(?,?,?,?)",store,tenant,"FIN","测试门店");
        for(int i=0;i<2;i++) {
            long uid=cashier+i;
            jdbc.update("INSERT INTO iam_employee(id,tenant_id,employee_no,employee_name,dept_id) VALUES(?,?,?,?,?)",uid,tenant,"EMP"+i,"财务"+i,store);
            jdbc.update("INSERT INTO iam_user(id,tenant_id,user_code,username,nickname,employee_id) VALUES(?,?,?,?,?,?)",uid,tenant,"FIN"+i,"finance"+i,"财务"+i,uid);
        }
        jdbc.update("INSERT INTO biz_re_project(id,tenant_id,project_code,project_name,city,receiving_legal_entity) VALUES(?,?,'F312','住宅','苏州','测试法人')",project,tenant);
        jdbc.update("""
             INSERT INTO biz_re_order(id,tenant_id,order_no,opportunity_id,project_id,unit_id,quote_id,owner_user_id,owner_dept_id,
               sale_mode,buyer_info_json,payment_method,order_status,agreed_total_price,receiving_legal_entity,signed_at)
             VALUES(?,?,'O312',1,?,1,1,?,?,'AGENCY','[]','MORTGAGE','SIGNED',2000000,'测试法人',NOW())
             """,order,tenant,project,cashier,store);
        jdbc.update("INSERT INTO iam_role(id,tenant_id,role_code,role_name,data_scope_type) VALUES(31210,?,'store_cash','门店资金','DEPT_ONLY')",tenant);
        for(long member:List.of(cashier,reviewer)) jdbc.update("INSERT INTO iam_user_role(tenant_id,user_id,role_id) VALUES(?,?,31210)",tenant,member);
        var cashierCaps=List.of("biz_real_estate:query","biz_real_estate:cashier","biz_real_estate:oa");
        var reviewerCaps=List.of("biz_real_estate:query","biz_real_estate:cash_review","biz_real_estate:oa_review","biz_real_estate:oa","biz_real_estate:analytics");
        java.time.LocalDate today=java.time.LocalDate.now();
        Long refund,agency,oaItem;
        try(var ignored=loginAs(tenant,"re_finance_flow",cashier,"cashier",cashierCaps)) {
            var recorded=financeService.recordReceipt(new ReceiptRecordRequest(order,null,"AGENCY_SERVICE_FEE","CASH",new BigDecimal("4000"),"V312",null),"rcpt-312");
            var refundRequest=new com.saasbasics.platform.modules.real_estate.dto.ReOperationsDtos.FinanceDocument(order,"REFUND","R312","委托方",new BigDecimal("2000"),today,recorded.id(),"退代理款的一半");
            refund=operations.financeDocument(refundRequest);
            assertThatThrownBy(()->operations.financeDocument(new com.saasbasics.platform.modules.real_estate.dto.ReOperationsDtos.FinanceDocument(order,"REFUND","R313","委托方",new BigDecimal("3000"),today,recorded.id(),"超出未退余额"))).isInstanceOf(BizException.class);
            agency=operations.financeDocument(new com.saasbasics.platform.modules.real_estate.dto.ReOperationsDtos.FinanceDocument(order,"AGENCY_RECEIVABLE","A312","委托方",new BigDecimal("800"),today,null,"新增服务结算"));
            assertThatThrownBy(()->operations.reviewDocument(refund,true)).isInstanceOf(BizException.class);
            oaItem=enterpriseService.submitOaItem(new StoreOaCreateRequest(store,"EXPENSE_REIMBURSE","陪访交通","{}",new BigDecimal("200"),project,null)).id();
        }
        try(var ignored=loginAs(tenant,"re_finance_flow",reviewer,"reviewer",reviewerCaps)) {
            operations.reviewDocument(refund,true);operations.reviewDocument(agency,true);
            operations.setBudget(new com.saasbasics.platform.modules.real_estate.dto.ReOperationsDtos.Budget(project,java.time.YearMonth.now().toString(),new BigDecimal("600")));
            assertThat(enterpriseService.reviewOaItem(oaItem,true).expenseId()).isNotNull();
            assertThatThrownBy(()->enterpriseService.reviewOaItem(oaItem,true)).isInstanceOf(BizException.class);
            var budgets=operations.rows("funds/expenses",null,null,1,5).rows();
            assertThat(budgets).singleElement().satisfies(b->assertThat(new BigDecimal(b.get("remaining").toString())).isEqualByComparingTo("400"));
        }
        try(var ignored=loginAs(tenant,"re_finance_flow",cashier,"cashier",cashierCaps)) {
            var evidence=new com.saasbasics.platform.modules.real_estate.dto.ReOperationsDtos.Payment("BANK-R312");
            operations.settleDocument(refund,evidence);operations.settleDocument(refund,evidence);
            var inbound=new com.saasbasics.platform.modules.real_estate.dto.ReOperationsDtos.Payment("BANK-A312");
            operations.settleDocument(agency,inbound);operations.settleDocument(agency,inbound);
        }
        try(var ignored=loginAs(tenant,"re_finance_flow",reviewer,"reviewer",reviewerCaps)) {
            var revenue=operations.rows("analytics/revenue",project,null,1,5).rows();
            assertThat(revenue).singleElement().satisfies(r->assertThat(new BigDecimal(r.get("netReceived").toString())).isEqualByComparingTo("2800"));
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_receipt_record WHERE tenant_id=312",Long.class)).isEqualTo(2L);
        }
    }
    @Autowired com.saasbasics.platform.outbox.PlatformOutboxService salesOutbox;

    @Test void salesOutboxDeliversAllFourEventsAndReplaysSafely() {
        long tenant=512L,owner=51601L,receiver=51602L,opp=51601L,unit=51601L,assignment=51601L;
        jdbc.update("INSERT INTO plat_tenant(id,tenant_code,tenant_name,package_id) VALUES(512,'sales_outbox','通知投递验证',4)");
        jdbc.update("INSERT INTO iam_user(id,tenant_id,user_code,username,nickname) VALUES(51601,512,'a','owner','顾问'),(51602,512,'b','receiver','接单顾问')");
        jdbc.update("INSERT INTO biz_re_opportunity(id,tenant_id,opportunity_code,title,crm_business_id,primary_customer_id,owner_user_id) VALUES(51601,512,'O-512','投递测试',1,1,51601)");
        jdbc.update("INSERT INTO biz_re_project(id,tenant_id,project_code,project_name,city) VALUES(51601,512,'P-512','通知盘','成都')");
        jdbc.update("INSERT INTO biz_re_unit(id,tenant_id,project_id,building_code,unit_no,room_no,floor_no,unit_label,total_price) VALUES(51601,512,51601,'甲','1','201',2,'甲201',1000000)");
        jdbc.update("INSERT INTO biz_re_unit_hold_request(tenant_id,unit_id,project_id,opportunity_id,applicant_user_id,request_mode,request_status,requested_until,inventory_version_at_req) VALUES(512,51601,51601,51601,51601,'DIRECT','CONFIRMED',NOW(),3)");
        jdbc.update("INSERT INTO biz_re_opportunity_assignment(id,tenant_id,opportunity_id,action_type,to_user_id,status,accept_deadline) VALUES(51601,512,51601,'TRANSFER',51602,'PENDING_ACCEPT',DATE_ADD(NOW(),INTERVAL 1 DAY))");
        try(var scope=loginAs(tenant,"sales_outbox",owner,"顾问",List.of("biz_real_estate:query"))){
            for(int replay=0;replay<2;replay++){
                salesOutbox.enqueue("RE_OPPORTUNITY_CREATED","RE_OPPORTUNITY",Long.toString(opp),tenant,Map.of("opportunityId",opp));
                salesOutbox.enqueue("RE_POOL_CLAIMED","RE_OPPORTUNITY",Long.toString(opp),tenant,Map.of("claimerUserId",owner,"revision",4));
                salesOutbox.enqueue("RE_ASSIGNMENT_CREATED","RE_OPPORTUNITY",Long.toString(opp),tenant,Map.of("assignmentId",assignment));
                salesOutbox.enqueue("RE_UNIT_ALERT","RE_UNIT",Long.toString(unit),tenant,Map.of("revision",3));
            }
        }
        AuthContext.clear();
        salesOutbox.dispatchPendingEvents();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM plat_outbox_event WHERE scope_tenant_id=? AND status='SENT' AND last_error IS NULL",Integer.class,tenant)).isEqualTo(8);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_notification_route WHERE tenant_id=?",Integer.class,tenant)).isEqualTo(4);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_notification_route WHERE tenant_id=? AND target_user_id=? AND event_type='RE_UNIT_ALERT_51601' AND biz_version=3 AND critical_flag=1",Integer.class,tenant,owner)).isOne();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_notification_route WHERE tenant_id=? AND target_user_id=? AND event_type='RE_ASSIGNMENT_51601' AND escalate_deadline_at IS NOT NULL",Integer.class,tenant,receiver)).isOne();
        long ownMessage;
        try(var context=loginAs(tenant,"sales_outbox",owner,"顾问",List.of("biz_real_estate:query"))){
            var mine=v13Service.listMyNotifications();
            assertThat(mine).hasSize(3);
            var created=mine.stream().filter(n->"RE_OPPORTUNITY_CREATED".equals(n.eventType())).findFirst().orElseThrow();
            ownMessage=created.id();
            assertThat(java.time.Duration.between(created.sentAt(),java.time.Instant.now()).abs().toMinutes()).isLessThan(2);
            assertThat(created.target()).isEqualTo(new NotificationTarget("OPPORTUNITY",opp,null,"O-512"));
            var unitAlert=mine.stream().filter(n->n.eventType().startsWith("RE_UNIT_ALERT_")).findFirst().orElseThrow();
            assertThat(unitAlert.target()).isEqualTo(new NotificationTarget("UNIT",unit,51601L,"P-512 · 甲201"));
            assertThat(projectService.listUnits(51601L,null,null,unit)).singleElement().satisfies(r->assertThat(r.id()).isEqualTo(unit));
            assertThat(projectService.listUnits(51601L,null,null,51602L)).isEmpty();
            v13Service.markNotificationRead(ownMessage);
            assertThat(v13Service.listMyNotifications(null,null,true)).noneMatch(n->n.id()==ownMessage);
            assertThat(v13Service.listMyNotifications(ownMessage,null,false)).singleElement().satisfies(n->assertThat(n.readFlag()).isTrue());
        }
        try(var context=loginAs(tenant,"sales_outbox",receiver,"接单顾问",List.of("biz_real_estate:query","biz_real_estate:pool"))){
            assertThat(v13Service.listMyNotifications()).singleElement().satisfies(n->assertThat(n.target()).isEqualTo(new NotificationTarget("ASSIGNMENT",assignment,null,"O-512 · 交接单 #51601")));
            assertThat(v13Service.listMyNotifications(ownMessage,null,false)).isEmpty();
            assertThatThrownBy(()->v13Service.markNotificationRead(ownMessage)).isInstanceOf(BizException.class);
        }
        jdbc.update("UPDATE biz_re_opportunity SET owner_user_id=?,created_by=?,visibility_scope='SUMMARY_ONLY' WHERE tenant_id=? AND id=?",receiver,owner,tenant,opp);
        jdbc.update("INSERT INTO biz_re_notification_route(tenant_id,event_type,target_user_id,opportunity_id,biz_version,title,sanitized_body) VALUES(512,'OLD_UNKNOWN',51601,51601,1,'秦女士的预约','请与秦女士核对')");
        try(var context=loginAs(tenant,"sales_outbox",owner,"原顾问",List.of("biz_real_estate:query"))){
            assertThat(v13Service.listMyNotifications(ownMessage,null,false)).singleElement().satisfies(n->assertThat(n.target()).isNull());
            assertThat(v13Service.listMyNotifications()).filteredOn(n->n.eventType().equals("OLD_UNKNOWN")).singleElement().satisfies(n->{
                assertThat(n.target()).isNull();assertThat(n.createdAt()).isNotNull();
                assertThat(n.title()).isEqualTo("购房事项有更新");assertThat(n.sanitizedBody()).isNull();
                assertThat(v13Service.markNotificationRead(n.id()).title()).doesNotContain("秦女士");
            });
        }
    }
    @Autowired com.saasbasics.platform.modules.real_estate.service.RealEstateSalesReviewService salesReview;
    @Test void u16u19u20ReportingActualManagerAndDatedPolicy() throws Exception {
        long tenant=511L,agent=51101L,manager=51102L,other=51103L,dept=51101L;
        jdbc.update("INSERT INTO plat_tenant(id,tenant_code,tenant_name,package_id) VALUES(511,'review_511','报告验证',4)");
        jdbc.update("INSERT INTO iam_department(id,tenant_id,dept_code,dept_name,leader_user_id) VALUES(51101,511,'east','东店',51102)");
        jdbc.update("INSERT INTO iam_employee(id,tenant_id,employee_no,employee_name,dept_id) VALUES(51101,511,'a','顾问',51101),(51102,511,'b','经理',51101),(51103,511,'c','复核员',51101)");
        jdbc.update("INSERT INTO iam_user(id,tenant_id,employee_id,user_code,username,nickname) VALUES(51101,511,51101,'a','a','顾问'),(51102,511,51102,'b','b','经理'),(51103,511,51103,'c','c','复核员')");
        jdbc.update("INSERT INTO iam_role(id,tenant_id,role_code,role_name,data_scope_type) VALUES(51190,511,'local_review','门店核查','DEPT_ONLY')");
        jdbc.update("INSERT INTO iam_user_role(tenant_id,user_id,role_id) VALUES(511,51101,51190),(511,51102,51190),(511,51103,51190)");
        jdbc.update("INSERT INTO biz_re_opportunity(id,tenant_id,opportunity_code,title,crm_business_id,primary_customer_id,owner_user_id,dept_id) VALUES(51101,511,'511','私密购房意愿',1,1,51101,51101)");
        jdbc.update("INSERT INTO biz_re_project(id,tenant_id,project_code,project_name,city) VALUES(51101,511,'desk511','经营验证盘','宁波')");
        jdbc.update("INSERT INTO biz_re_unit(id,tenant_id,project_id,building_code,unit_no,room_no,floor_no,unit_label,total_price,unit_status) VALUES(51101,511,51101,'1','1','801',8,'1栋801',1000000,'AVAILABLE')");
        var day=LocalDate.now().minusMonths(2).withDayOfMonth(5);var time=day.atTime(10,0);
        for(int j=0;j<5;j++){
            long id=51200L+j;String st=List.of("COMPLETED","NO_SHOW","CANCELLED","COMPLETED","SCHEDULED").get(j);
            jdbc.update("INSERT INTO biz_re_appointment_chain(id,tenant_id,chain_code,opportunity_id,active_appointment_id) VALUES(?,511,?,51101,?)",id,"C"+j,id);
            if(j!=3)jdbc.update("INSERT INTO biz_re_invitation(id,tenant_id,opportunity_id,visit_kind,channel,candidate_time,host_user_id,status) VALUES(?,511,51101,'VISIT','PHONE',?,51101,'ACCEPTED')",id,time);
            jdbc.update("INSERT INTO biz_re_visit_appointment(id,tenant_id,chain_id,opportunity_id,invitation_id,owner_user_id,host_user_id,project_code,scheduled_start_at,scheduled_end_at,visit_mode,status,actual_start_at,cancelled_at,unit_labels_json) VALUES(?,511,?,51101,?,51101,51101,'desk511',?,?,?,?,?,?,?)",
              id,id,j==3?null:id,j==4?time.plusMonths(3):time,time.plusHours(1),j==3?"WALK_IN":"ONSITE",st,j==0||j==3?time:null,j==2?time.minusHours(2):null,"[\"1栋801\"]");
        }
        jdbc.update("INSERT INTO biz_re_visit_appointment(tenant_id,chain_id,opportunity_id,invitation_id,owner_user_id,host_user_id,scheduled_start_at,scheduled_end_at,status) VALUES(511,51200,51101,51200,51101,51101,?,?,'RESCHEDULED')",time,time.plusHours(1));
        for(int i=1;i<=3;i++)jdbc.update("INSERT INTO biz_re_order(id,tenant_id,order_no,opportunity_id,project_id,unit_id,quote_id,owner_user_id,owner_dept_id,sale_mode,buyer_info_json,payment_method,agreed_total_price,order_status,receiving_legal_entity,signed_at,cancelled_at) VALUES(?,511,?,51101,51101,51101,1,51101,51101,'SELF','[]','FULL',1000000,?,'宁波法人',?,?)",51400+i,"S"+i,i==3?"CANCELLED":"SIGNED",time,i==3?time.plusHours(3):null);
        var rights=List.of("biz_real_estate:analytics","biz_real_estate:team","biz_real_estate:governance","biz_real_estate:visit");
        try(var ctx=loginAs(tenant,"review_511",agent,"agent",rights)){
            var report=salesReview.report(day,day,51101L);
            assertThat(report.due()).isEqualTo(2);assertThat(report.fulfilled()).isEqualTo(1);assertThat(report.walkIns()).isEqualTo(1);
            assertThat(report.cancelled()).isEqualTo(1);assertThat(report.attendancePercent()).isEqualByComparingTo("50");assertThat(report.netSigned()).isEqualTo(2);
            assertThat(salesReview.report(day.minusDays(1),day.minusDays(1),null).attendancePercent()).isNull();
            salesReview.unitDecision(51200L,51101L,"PASS","PRICE");
            var room=salesReview.report(day,day,null).units().get(0);
            assertThat(((Number)room.get("samples")).intValue()).isEqualTo(2);assertThat(((Number)room.get("unknownReasons")).intValue()).isEqualTo(1);
            jdbc.update("INSERT INTO biz_re_quote(tenant_id,opportunity_id,project_id,unit_id,list_total_price,payable_total_price,valid_until,price_version_at_quote) VALUES(511,51101,51101,51101,1000000,1000000,DATE_ADD(NOW(),INTERVAL 1 DAY),1)");
            jdbc.update("INSERT INTO biz_re_share_grant(tenant_id,opportunity_id,creator_user_id,share_token,unit_ids_json,expires_at) VALUES(511,51101,51101,'U19-PW','[51101]',DATE_ADD(NOW(),INTERVAL 1 DAY))");
            var update=json.convertValue(java.util.Map.of("buildingCode","1","unitNo","1","floorNo",8,"roomNo","801","unitLabel","1栋801","totalPrice",980000,"unitStatus","AVAILABLE"),UnitUpsertItem.class);
            projectService.upsertUnits(51101L,new UnitBatchUpsertRequest(false,List.of(update)));
            projectService.upsertUnits(51101L,new UnitBatchUpsertRequest(false,List.of(update)));
            assertThat(salesReview.proposals(51101L)).hasSize(1);
            assertThat(jdbc.queryForObject("SELECT total_price FROM biz_re_unit WHERE id=51101",BigDecimal.class)).isEqualByComparingTo("1000000");
            long proposal=((Number)salesReview.proposals(51101L).get(0).get("id")).longValue();
            try(var approver=loginAs(tenant,"review_511",manager,"manager",rights)){
                salesReview.decide(proposal,true,"价格通告第7号");
            }
            try(var resume=loginAs(tenant,"review_511",agent,"agent",rights)){
            salesReview.assign(51101L,agent,"核对 801 的户型资料",day.plusMonths(2));
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_work_plan WHERE tenant_id=511 AND task_type='UNIT_REVIEW'",Integer.class)).isEqualTo(1);
            assertThat(jdbc.queryForObject("SELECT total_price FROM biz_re_unit WHERE id=51101",BigDecimal.class)).isEqualByComparingTo("980000");
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM biz_re_notification_route WHERE tenant_id=511 AND event_type='UNIT_PRICE_CHANGED'",Integer.class)).isEqualTo(1);
            assertThat(v13Service.listMyNotifications()).filteredOn(n->n.eventType().equals("UNIT_PRICE_CHANGED")).singleElement().satisfies(n->{
                assertThat(n.target().kind()).isEqualTo("UNIT");assertThat(n.target().recordId()).isEqualTo(51101L);assertThat(n.target().projectId()).isEqualTo(51101L);
            });
            var notice=new NotificationDispatchRequest("HOLD_EXPIRING",agent,51101L,8,"客户即将签约","提醒",true,other,1);
            var first=v13Service.dispatchNotification(notice);assertThat(v13Service.dispatchNotification(notice).id()).isEqualTo(first.id());
            jdbc.update("UPDATE biz_re_notification_route SET escalate_deadline_at=DATE_SUB(NOW(),INTERVAL 1 MINUTE) WHERE id=?",first.id());
            assertThat(v13Service.escalateOverdueCriticalNotifications()).isEqualTo(1);assertThat(v13Service.escalateOverdueCriticalNotifications()).isZero();
            assertThat(jdbc.queryForObject("SELECT target_user_id FROM biz_re_notification_route WHERE tenant_id=511 AND event_type='ESCALATED_HOLD_EXPIRING'",Long.class)).isEqualTo(manager);
            var headquarters=enterpriseService.saveGroupPolicy(new GroupPolicyCreateRequest("HEADQUARTERS",null,null,"FILING_PROTECTION_DAYS","{\"days\":7}",day.minusDays(1)));
            enterpriseService.saveGroupPolicy(new GroupPolicyCreateRequest("HEADQUARTERS",null,null,"FILING_PROTECTION_DAYS","{\"days\":14}",day.plusMonths(1)));
            var exception=enterpriseService.saveGroupPolicy(new GroupPolicyCreateRequest("STORE",dept,headquarters.id(),"FILING_PROTECTION_DAYS","{\"days\":3}",day,day.plusMonths(1).plusDays(15),"东店案场协议"));
            assertThat(enterpriseService.resolveEffectivePolicy("FILING_PROTECTION_DAYS",null,dept,null,day).policyJson()).contains("7");
            try(var reviewer=loginAs(tenant,"review_511",other,"reviewer",rights)){enterpriseService.reviewPolicy(exception.id(),true);
                assertThatThrownBy(()->v13Service.markNotificationRead(first.id())).isInstanceOf(BizException.class);
                assertThat(enterpriseService.resolveEffectivePolicy("FILING_PROTECTION_DAYS",null,dept,null,day.plusMonths(1)).id()).isEqualTo(exception.id());
                assertThat(enterpriseService.resolveEffectivePolicy("FILING_PROTECTION_DAYS",null,null,null,day.plusMonths(1)).policyJson()).contains("14");
                assertThat(enterpriseService.resolveEffectivePolicy("FILING_PROTECTION_DAYS",null,dept,null,day.plusMonths(3)).policyJson()).contains("14");
                var filing=projectService.submitFiling(new FilingSubmitRequest(51101L,51101L,"访客",LocalDateTime.now().plusHours(2),null));
                assertThat(filing.protectionDays()).isEqualTo(14);
                var verified=projectService.verifyFiling(filing.id(),new FilingVerifyRequest(filing.verificationCode(),false,null,false));
                assertThat(verified.appliedPolicyId()).isEqualTo(filing.appliedPolicyId());
                assertThat(verified.protectUntil().toLocalDate()).isEqualTo(LocalDate.now().plusDays(14));
                String month=java.time.YearMonth.from(day).toString();
                jdbc.update("INSERT INTO biz_re_receipt_record(tenant_id,order_id,project_id,receipt_kind,sale_mode,receiving_legal_entity,settlement_channel,amount,currency,voucher_no,received_at,status,created_by) VALUES(511,51401,51101,'HOUSING_CASH','SELF','宁波法人','BANK_TRANSFER',1200,'CNY','PU20',?,'CONFIRMED',51101)",time);
                jdbc.update("INSERT INTO biz_re_receipt_record(tenant_id,order_id,project_id,receipt_kind,sale_mode,receiving_legal_entity,settlement_channel,amount,currency,voucher_no,received_at,status,created_by) VALUES(511,51401,51101,'HOUSING_CASH','SELF','宁波法人','BANK_TRANSFER',350,'HKD','PU20HK',?,'CONFIRMED',51101)",time);
                try(var finance=loginAs(tenant,"review_511",other,"资金复核",List.of("biz_real_estate:cash_review"))) {
                var batch=enterpriseService.generateLegalEntityBatches(new LegalEntityBatchRequest("POL-511",month)).get(0);
                assertThat(batch.appliedPoliciesJson()).contains("FILING_PROTECTION_DAYS").contains("STORE");
                var totals=json.readTree(batch.totalsByCurrencyJson());
                assertThat(totals.get(0).get("currency").asText()).isEqualTo("CNY");
                assertThat(totals.get(1).get("currency").asText()).isEqualTo("HKD");
                var sourcePage=accountingService.sources(batch.id(),"宁波法人",0,1);
                assertThat(sourcePage.items()).singleElement().satisfies(line->assertThat(line.get("kind")).isEqualTo("RECEIPT"));
                assertThat(sourcePage.nextAfterId()).isNotNull();
                var second=accountingService.sources(batch.id(),"宁波法人",sourcePage.nextAfterId(),1);
                assertThat(second.nextAfterId()).isNull();
                assertThat(List.of(sourcePage.items().getFirst().get("voucher"),second.items().getFirst().get("voucher")))
                        .containsExactlyInAnyOrder("PU20","PU20HK");
                assertThatThrownBy(()->accountingService.sources(batch.id(),"其他法人",0,20)).isInstanceOf(BizException.class);
                try(var foreign=loginAs(tenant+1,"foreign_ledger",99,"外部资金复核",List.of("biz_real_estate:cash_review"))){
                    assertThatThrownBy(()->accountingService.sources(batch.id(),"宁波法人",0,20)).isInstanceOf(BizException.class);
                }
                try(var relogin=loginAs(tenant,"review_511",other,"资金复核",List.of("biz_real_estate:cash_review"))) {
                assertThat(enterpriseService.generateLegalEntityBatches(new LegalEntityBatchRequest("POL-511",month)).get(0).id()).isEqualTo(batch.id());
                }
                }
            }
            }
        } finally {AuthContext.clear();}
    }
}
