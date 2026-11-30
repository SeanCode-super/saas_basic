package com.saasbasics.platform.modules.real_estate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.modules.real_estate.dto.ReMapDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.modules.real_estate.service.GeoCoordConverter;
import com.saasbasics.platform.modules.real_estate.service.RealEstateMapService;
import com.saasbasics.platform.modules.real_estate.service.RealEstatePlaceIndex;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class RealEstateMapServiceTest {

    private ReProjectMapper projectMapper;
    private ReUnitMapper unitMapper;
    private ReProjectPoiMapper poiMapper;
    private ReTenantConfigMapper tenantConfigMapper;
    private RealEstateMapService mapService;

    @BeforeAll
    static void initLambdas() {
        MapperBuilderAssistant assistant = new MapperBuilderAssistant(new MybatisConfiguration(), "");
        TableInfoHelper.initTableInfo(assistant, ReProjectEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReUnitEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReProjectPoiEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReTenantConfigEntity.class);
    }

    @BeforeEach
    void setUp() {
        projectMapper = mock(ReProjectMapper.class);
        unitMapper = mock(ReUnitMapper.class);
        poiMapper = mock(ReProjectPoiMapper.class);
        tenantConfigMapper = mock(ReTenantConfigMapper.class);
        mapService = new RealEstateMapService(projectMapper, unitMapper, poiMapper, tenantConfigMapper);
        AuthContext.set(new AuthPrincipal(
                10L, 10L, "alpha", 101L, "sales_a", "顾问A",
                "TENANT", "ENABLED", LocalDateTime.now().plusHours(2),
                List.of("biz_real_estate:query", "biz_real_estate:manage"),
                List.of(), List.of(), List.of()
        ));
    }

    @AfterEach
    void tearDown() {
        AuthContext.clear();
    }

    @Test
    void newlySavedOnSaleProjectAppearsInMapWithMultiCoordSystemsAndPoiDistance() {
        ReProjectEntity project = new ReProjectEntity();
        project.setId(1L);
        project.setTenantId(10L);
        project.setProjectCode("YDW-01");
        project.setProjectName("玉带湾示范项目");
        project.setCity("杭州");
        project.setDistrict("滨江区");
        project.setSaleMode("SELF_MANAGED");
        project.setSaleStatus("ON_SALE");
        project.setLongitude(new BigDecimal("120.2052340"));
        project.setLatitude(new BigDecimal("30.2089120"));
        project.setCoordSystem("GCJ02");
        project.setPanoramaUrl("https://vr.example.com/ydw");
        project.setDeleted(0);

        ReUnitEntity u1 = new ReUnitEntity();
        u1.setId(100L);
        u1.setTotalPrice(new BigDecimal("3200000"));
        u1.setUnitStatus("AVAILABLE");

        ReProjectPoiEntity subway = new ReProjectPoiEntity();
        subway.setId(50L);
        subway.setProjectId(1L);
        subway.setPoiType("SUBWAY");
        subway.setPoiName("地铁6号线江汉路站");
        subway.setLongitude(new BigDecimal("120.2102000"));
        subway.setLatitude(new BigDecimal("30.2111000"));
        subway.setCoordSystem("GCJ02");
        subway.setDistanceMeters(536);
        subway.setAdverseFlag(0);

        when(projectMapper.selectList(any())).thenReturn(List.of(project));
        when(projectMapper.inventorySummaries(any(), any())).thenReturn(List.of(
                new com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.InventorySummary(
                        project.getId(), 1, 1, u1.getTotalPrice(), u1.getTotalPrice(), 1L, 1)));
        when(poiMapper.selectList(any())).thenReturn(List.of(subway));

        List<ProjectMapMarkerResponse> markers = mapService.listMapProjects("杭州", "ON_SALE", null, null, null, null);
        assertThat(markers).hasSize(1);
        ProjectMapMarkerResponse m = markers.get(0);
        assertThat(m.availableUnitCount()).isEqualTo(1);
        assertThat(m.minTotalPrice()).isEqualByComparingTo("3200000");
        assertThat(m.wgs84Lng()).isNotEqualByComparingTo(m.gcj02Lng());
        assertThat(m.bd09Lng()).isNotEqualByComparingTo(m.gcj02Lng());
        assertThat(m.pois()).hasSize(1);

        when(projectMapper.selectById(1L)).thenReturn(project);
        ProjectPoiResponse added = mapService.addProjectPoi(1L, new ProjectPoiRequest(
                "SUBWAY", "地铁奥体中心站",
                new BigDecimal("120.2310000"), new BigDecimal("30.2280000"),
                "GCJ02", false, "步行约15分钟"));
        assertThat(added.distanceMeters()).isGreaterThan(2000);

        GeoCoordConverter.LngLat backToGcj = GeoCoordConverter.toGcj02(m.wgs84Lng(), m.wgs84Lat(), "WGS84");
        assertThat(backToGcj.lng().subtract(m.gcj02Lng()).abs()).isLessThan(new BigDecimal("0.0001000"));
    }

    @Test
    void tenantCanSwitchMapProviderBetweenTiandituAmapAndBaidu() {
        when(tenantConfigMapper.selectOne(any())).thenReturn(null);
        assertThat(mapService.getMapConfig().mapProvider()).isEqualTo("TIANDITU");

        TenantMapConfigResponse updated = mapService.updateMapConfig(
                new TenantMapConfigRequest("AMAP", "amap-enterprise-pub-key"));
        assertThat(updated.mapProvider()).isEqualTo("AMAP");
        assertThat(updated.mapApiKey()).isEqualTo("amap-enterprise-pub-key");
    }

    @Test
    void searchesCommunitiesAndReverseGeocodesLocationAcrossProviders() {
        ReTenantConfigEntity amapCfg = new ReTenantConfigEntity();
        amapCfg.setTenantId(10L);
        amapCfg.setMapProvider("AMAP");
        amapCfg.setMapApiKey("test-amap-key");
        when(tenantConfigMapper.selectOne(any())).thenReturn(amapCfg);
        when(projectMapper.selectList(any())).thenReturn(List.of());

        RealEstateMapService stubbed = new RealEstateMapService(projectMapper, unitMapper, poiMapper, tenantConfigMapper) {
            @Override
            protected String fetchHttpGet(java.net.URI uri) {
                String url = uri.toString();
                if (url.contains("restapi.amap.com/v3/place/text")) {
                    return """
                            {"status":"1","pois":[{"name":"玉带湾花园","cityname":"杭州市","adname":"滨江区","address":"江南大道88号","location":"120.205234,30.208912"}]}
                            """;
                }
                if (url.contains("restapi.amap.com/v3/geocode/regeo")) {
                    return """
                            {"status":"1","regeocode":{"formatted_address":"浙江省杭州市滨江区江南大道88号","addressComponent":{"city":"杭州市","district":"滨江区"},"aois":[{"name":"玉带湾花园"}]}}
                            """;
                }
                return null;
            }
        };

        List<CommunityPlaceItem> found = stubbed.searchCommunities("玉带湾", "杭州");
        assertThat(found).hasSize(1);
        CommunityPlaceItem place = found.get(0);
        assertThat(place.name()).isEqualTo("玉带湾花园");
        assertThat(place.district()).isEqualTo("滨江区");
        assertThat(place.coordSystem()).isEqualTo("GCJ02");
        assertThat(place.wgs84Lng()).isNotNull();

        ReverseGeocodeResult rev = stubbed.reverseGeocode(
                new BigDecimal("120.205234"), new BigDecimal("30.208912"), "GCJ02");
        assertThat(rev.city()).isEqualTo("杭州市");
        assertThat(rev.district()).isEqualTo("滨江区");
        assertThat(rev.communityName()).isEqualTo("玉带湾花园");
    }

    private RealEstateMapService mapWith(List<RealEstatePlaceIndex> indexes, java.util.function.Function<java.net.URI,String> response) {
        return new RealEstateMapService(projectMapper, unitMapper, poiMapper, tenantConfigMapper, indexes, null, null) {
            @Override protected String fetchHttpGet(java.net.URI uri) { return response.apply(uri); }
        };
    }

    private void configure(String provider) {
        var cfg = new ReTenantConfigEntity();
        cfg.setMapProvider(provider); cfg.setMapApiKey("provider-test-key");
        when(tenantConfigMapper.selectOne(any())).thenReturn(cfg);
    }

    @Test
    void regionalIndexCoversCityIndependentlyAndDoesNotContactPublicServerForEmptySearch() {
        var index = mock(RealEstatePlaceIndex.class);
        when(index.source()).thenReturn("OSM_REGIONAL");
        when(index.covers("秦皇岛市")).thenReturn(true);
        var point = RealEstateMapService.placeItem("住宅街区", "秦皇岛", "海港区", "", new BigDecimal("119.55"),
                new BigDecimal("39.95"), "WGS84", "OSM_REGIONAL", "https://www.openstreetmap.org/way/9", "住宅区", "地物内参考点");
        when(index.search("住宅街区", "秦皇岛市", 10)).thenReturn(List.of(point));
        var map = mapWith(List.of(index), uri -> { throw new AssertionError("区域索引覆盖范围内不需要公网"); });
        var found = map.searchPlaces("住宅街区", "秦皇岛市");
        assertThat(found.status()).isEqualTo("COMPLETE");
        assertThat(found.items()).containsExactly(point);
        assertThat(found.items().getFirst().address()).isEmpty();
        assertThat(found.sources()).extracting(PlaceSearchSource::source).containsExactly("LOCAL_PROJECT", "OSM_REGIONAL");
        assertThat(map.searchPlaces("不存在", "秦皇岛市")).satisfies(r -> {
            assertThat(r.status()).isEqualTo("COMPLETE"); assertThat(r.items()).isEmpty();
        });
    }

    @Test
    void localCandidateSurvivesProviderFailureWhileAnOutageWithoutAnyCandidateIsExplicit() {
        configure("AMAP");
        var project = new ReProjectEntity(); project.setProjectName("滨海小区"); project.setCity("秦皇岛");
        project.setLongitude(new BigDecimal("119.55")); project.setLatitude(new BigDecimal("39.95"));
        when(projectMapper.searchPlaces(10L, "滨海", "秦皇岛")).thenReturn(List.of(project));
        var map = mapWith(List.of(), uri -> "{\"status\":\"0\",\"info\":\"INVALID_KEY\",\"pois\":[]}");
        var partial = map.searchPlaces("滨海", "秦皇岛市");
        assertThat(partial.status()).isEqualTo("PARTIAL");
        assertThat(partial.items()).extracting(CommunityPlaceItem::source).containsExactly("LOCAL_PROJECT");
        assertThat(partial.sources()).contains(new PlaceSearchSource("AMAP", "UNAVAILABLE"));
        assertThat(map.searchPlaces("无记录", "秦皇岛").status()).isEqualTo("UNAVAILABLE");
        assertThatThrownBy(() -> map.searchCommunities("无记录", "秦皇岛")).hasMessageContaining("暂时不可用");
        assertThat(mapWith(List.of(), uri -> null).searchPlaces("无记录", "秦皇岛").status()).isEqualTo("UNAVAILABLE");
        assertThat(mapWith(List.of(), uri -> "<html>network error</html>").searchPlaces("无记录", "秦皇岛").status()).isEqualTo("UNAVAILABLE");
        assertThat(mapWith(List.of(), uri -> "{\"status\":\"1\",\"pois\":[]}").searchPlaces("无记录", "秦皇岛").status()).isEqualTo("COMPLETE");
    }

    @Test
    void commercialProvidersStrictlyLimitCityAndKeepCoordinatesOfNamedPlacesAndAddresses() {
        configure("AMAP");
        var amap = mapWith(List.of(), uri -> {
            assertThat(uri.getQuery()).contains("citylimit=true").doesNotContain("types=");
            return """
                {"status":"1","pois":[{"name":"同名站","cityname":"天津市","location":"117.2,39.1"},{"name":"坏数据","location":"x,y"},
                 {"name":"秦皇岛站","cityname":"秦皇岛市","adname":"海港区","location":"119.6,39.96"}]}
                """;
        });
        assertThat(amap.searchPlaces("站", "秦皇岛").items()).extracting(CommunityPlaceItem::name).containsExactly("秦皇岛站");
        configure("BAIDU");
        var baidu = mapWith(List.of(), uri -> {
            assertThat(uri.getQuery()).contains("region_limit=true", "ret_coordtype=gcj02ll");
            return """
                {"status":0,"results":[{"name":"市民中心","city":"秦皇岛市","area":"海港区","address":"某街8号","location":{"lng":119.55,"lat":39.95}}]}
                """;
        });
        assertThat(baidu.searchPlaces("某街8号", "秦皇岛市").items().getFirst()).satisfies(r -> {
            assertThat(r.coordSystem()).isEqualTo("GCJ02"); assertThat(r.source()).isEqualTo("BAIDU");
            assertThat(r.address()).isEqualTo("某街8号");
        });
    }

    @Test
    void nominatimAndTiandituNeverBorrowTheRequestedCityAsProofOfAnUnrelatedPlace() {
        var osm = mapWith(List.of(), uri -> {
            assertThat(uri.getQuery()).contains("countrycodes=cn");
            return """
                [{"name":"同名公园","lat":"39.2","lon":"117.2","address":{"city":"天津市","state":"天津市"}},
                 {"name":"沿海公园","lat":"39.95","lon":"119.55","address":{"county":"海港区","state_district":"秦皇岛市","state":"河北省"}}]
                """;
        });
        assertThat(osm.searchPlaces("公园", "秦皇岛").items()).extracting(CommunityPlaceItem::name).containsExactly("沿海公园");
        configure("TIANDITU");
        var tdt = mapWith(List.of(), uri -> """
                {"status":{"infocode":1000},"pois":[{"name":"外地同名公园","address":"秦皇岛路5号","lonlat":"117.2,39.2"},
                 {"name":"公园入口","address":"河北省秦皇岛市海港区沿海路","lonlat":"119.55,39.95"}]}
                """);
        assertThat(tdt.searchPlaces("公园", "秦皇岛市").items()).extracting(CommunityPlaceItem::name).containsExactly("公园入口");
        assertThat(mapWith(List.of(), uri -> "{}").searchPlaces("公园", "秦皇岛").status()).isEqualTo("UNAVAILABLE");
    }

    @Test
    void newHttpRouteDefaultsToQinhuangdaoWhileTheOldEndpointStillSerializesAnArray() throws Exception {
        var index = mock(RealEstatePlaceIndex.class);
        when(index.source()).thenReturn("OSM_REGIONAL");
        when(index.covers("秦皇岛市")).thenReturn(true);
        var map = mapWith(List.of(index), uri -> "[]");
        var mvc = org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(
                new com.saasbasics.platform.modules.real_estate.controller.RealEstateMapController(map)).build();
        var request = org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/real-estate/map/place-search");
        var answer = mvc.perform(request.param("keyword", "无记录")).andReturn().getResponse();
        assertThat(answer.getStatus()).isEqualTo(200);
        var json = new com.fasterxml.jackson.databind.ObjectMapper();
        var data = json.readTree(answer.getContentAsByteArray()).path("data");
        assertThat(data.path("status").asText()).isEqualTo("COMPLETE");
        assertThat(data.path("items").isArray()).isTrue();
        org.mockito.Mockito.verify(projectMapper).searchPlaces(10L, "无记录", "秦皇岛");
        var old = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .get("/api/real-estate/map/search-communities").param("keyword", "无记录")).andReturn().getResponse();
        assertThat(json.readTree(old.getContentAsByteArray()).path("data").isArray()).isTrue();
        org.mockito.Mockito.verify(projectMapper).searchPlaces(10L, "无记录", "");
    }

    @Test
    void distinctBranchesWithIdenticalNamesAndBroadAddressesRemainSeparate() {
        var index = mock(RealEstatePlaceIndex.class);
        when(index.source()).thenReturn("OSM_REGIONAL"); when(index.covers("海滨市")).thenReturn(true);
        var near = RealEstateMapService.placeItem("公交站", "海滨市", "", "海滨市", new BigDecimal("119.555"), new BigDecimal("39.950"), "WGS84", "OSM_REGIONAL");
        var same = RealEstateMapService.placeItem("公交站", "海滨", "", "海滨市", new BigDecimal("119.5551"), new BigDecimal("39.9501"), "WGS84", "OSM_REGIONAL");
        var far = RealEstateMapService.placeItem("公交站", "海滨市", "", "海滨市", new BigDecimal("119.62"), new BigDecimal("40.01"), "WGS84", "OSM_REGIONAL");
        when(index.search("公交站", "海滨市", 10)).thenReturn(List.of(near, same, far));
        var map = mapWith(List.of(index), uri -> { throw new AssertionError(); });
        assertThat(map.searchPlaces("公交站", "海滨市").items()).containsExactly(near, far);
    }

    @Test
    void directoryHttpDefaultsToQinhuangdaoAndTheQueryPermissionGuardsBothCityRoutes() throws Exception {
        var maps = mock(RealEstateMapService.class);
        when(maps.projectDirectory("秦皇岛市", "", null, 200)).thenReturn(new ProjectDirectoryPage(List.of(), false, null));
        when(maps.projectCities()).thenReturn(List.of(new ProjectCity("秦皇岛市", 4, 2)));
        var mvc = org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(
                new com.saasbasics.platform.modules.real_estate.controller.RealEstateMapController(maps))
                .addInterceptors(new com.saasbasics.platform.security.PermissionGuardInterceptor())
                .setControllerAdvice(new com.saasbasics.platform.common.exception.GlobalExceptionHandler()).build();
        var json = new com.fasterxml.jackson.databind.ObjectMapper();
        var catalogReq = org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/real-estate/map/project-directory");
        var citiesReq = org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/real-estate/map/project-cities");
        var catalog = mvc.perform(catalogReq).andReturn().getResponse();
        assertThat(catalog.getStatus()).isEqualTo(200);
        assertThat(json.readTree(catalog.getContentAsByteArray()).path("data").path("items").isArray()).isTrue();
        org.mockito.Mockito.verify(maps).projectDirectory("秦皇岛市", "", null, 200);
        var cities = mvc.perform(citiesReq).andReturn().getResponse();
        assertThat(json.readTree(cities.getContentAsByteArray()).path("data").get(0).path("mappedCount").asInt()).isEqualTo(2);
        AuthContext.set(new AuthPrincipal(10L,10L,"alpha",777L,"limited","受限账号","TENANT","ENABLED",LocalDateTime.now().plusHours(1),
                List.of("biz_real_estate:commission_self"),List.of(),List.of(),List.of()));
        assertThat(mvc.perform(catalogReq).andReturn().getResponse().getStatus()).isEqualTo(403);
        assertThat(mvc.perform(citiesReq).andReturn().getResponse().getStatus()).isEqualTo(403);
    }
}
