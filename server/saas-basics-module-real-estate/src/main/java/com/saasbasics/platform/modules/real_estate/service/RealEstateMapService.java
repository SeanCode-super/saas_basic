package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReMapDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.math.BigDecimal;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.*;
import com.saasbasics.platform.cache.SystemCacheService;
import com.saasbasics.platform.ratelimit.SlidingWindowRateLimiter;
import java.io.IOException;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 实时在售项目 GIS 地图展示、坐标系纠偏、可切换图源配置与周边配套 POI 测距服务。
 */
@Service
public class RealEstateMapService {

    private static final Set<String> VALID_PROVIDERS = Set.of("TIANDITU", "AMAP", "BAIDU", "OSM");
    private static final Set<String> VALID_POI_TYPES = Set.of("SUBWAY", "SCHOOL", "MALL", "HOSPITAL", "PARK", "ADVERSE");

    private static final Set<String> COORD_SYSTEMS = Set.of("GCJ02", "WGS84", "CGCS2000", "BD09");

    private final ReProjectMapper projectMapper;
    private final ReUnitMapper unitMapper;
    private final ReProjectPoiMapper poiMapper;
    private final ReTenantConfigMapper tenantConfigMapper;
    private final List<RealEstatePlaceIndex> placeIndexes;
    private final SystemCacheService cache;
    private final SlidingWindowRateLimiter limiter;
    @Value("${saas.real-estate.map.nominatim-base-url:https://nominatim.openstreetmap.org}")
    private String nominatimBase = "https://nominatim.openstreetmap.org";
    @Autowired(required = false)
    private org.springframework.transaction.PlatformTransactionManager transactionManager;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(4))
            .build();

    public RealEstateMapService(
            ReProjectMapper projectMapper,
            ReUnitMapper unitMapper,
            ReProjectPoiMapper poiMapper,
            ReTenantConfigMapper tenantConfigMapper) {
        this(projectMapper, unitMapper, poiMapper, tenantConfigMapper, List.of(), null, null);
    }

    @Autowired
    public RealEstateMapService(ReProjectMapper projectMapper, ReUnitMapper unitMapper, ReProjectPoiMapper poiMapper,
            ReTenantConfigMapper tenantConfigMapper, List<RealEstatePlaceIndex> placeIndexes,
            SystemCacheService cache, SlidingWindowRateLimiter limiter) {
        this.placeIndexes = List.copyOf(placeIndexes);
        this.cache = cache;
        this.limiter = limiter;
        this.projectMapper = projectMapper;
        this.unitMapper = unitMapper;
        this.poiMapper = poiMapper;
        this.tenantConfigMapper = tenantConfigMapper;
    }

    public TenantMapConfigResponse getMapConfig() {
        AuthPrincipal actor = requirePrincipal();
        ReTenantConfigEntity cfg = tenantConfigMapper.selectOne(new LambdaQueryWrapper<ReTenantConfigEntity>()
                .eq(ReTenantConfigEntity::getTenantId, actor.tenantId())
                .eq(ReTenantConfigEntity::getDeleted, 0)
                .last("LIMIT 1"));
        String provider = cfg != null && cfg.getMapProvider() != null ? cfg.getMapProvider() : "TIANDITU";
        String key = cfg != null ? cfg.getMapApiKey() : null;
        String jsKey = cfg != null ? cfg.getMapJsKey() : null;
        String jsSec = cfg != null ? cfg.getMapJsSecurityCode() : null;
        return new TenantMapConfigResponse(provider, key, jsKey, jsSec);
    }

    @Transactional
    public TenantMapConfigResponse updateMapConfig(TenantMapConfigRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        String provider = req.mapProvider().trim().toUpperCase(Locale.ROOT);
        if (!VALID_PROVIDERS.contains(provider)) {
            throw new BizException("INVALID_MAP_PROVIDER", "不支持的地图引擎：" + provider);
        }
        ReTenantConfigEntity cfg = tenantConfigMapper.selectOne(new LambdaQueryWrapper<ReTenantConfigEntity>()
                .eq(ReTenantConfigEntity::getTenantId, tenantId)
                .eq(ReTenantConfigEntity::getDeleted, 0)
                .last("LIMIT 1"));
        LocalDateTime now = LocalDateTime.now();
        if (cfg == null) {
            cfg = new ReTenantConfigEntity();
            cfg.setTenantId(tenantId);
            cfg.setDefaultPoolProtectDays(7);
            cfg.setPlainPhoneDailyLimit(30);
            cfg.setPlainPhoneHourlyLimit(10);
            cfg.setLateGraceMinutes(15);
            cfg.setDelegateRecapGraceHours(24);
            cfg.setTravelBufferMinutes(30);
            cfg.setRequireConsentBeforeContact(1);
            cfg.setAudioRecordingEnabled(0);
            cfg.setConfigVersion(1);
            cfg.setCreatedAt(now);
            cfg.setCreatedBy(actor.userId());
            cfg.setDeleted(0);
        }
        cfg.setMapProvider(provider);
        cfg.setMapApiKey(req.mapApiKey() != null && !req.mapApiKey().isBlank() ? req.mapApiKey().trim() : null);
        if (req.mapJsKey() != null) {
            cfg.setMapJsKey(!req.mapJsKey().isBlank() ? req.mapJsKey().trim() : null);
        }
        if (req.mapJsSecurityCode() != null) {
            cfg.setMapJsSecurityCode(!req.mapJsSecurityCode().isBlank() ? req.mapJsSecurityCode().trim() : null);
        }
        cfg.setUpdatedAt(now);
        cfg.setUpdatedBy(actor.userId());
        if (cfg.getId() == null) {
            tenantConfigMapper.insert(cfg);
        } else {
            tenantConfigMapper.updateById(cfg);
        }
        return new TenantMapConfigResponse(cfg.getMapProvider(), cfg.getMapApiKey(), cfg.getMapJsKey(), cfg.getMapJsSecurityCode());
    }

    /**
     * 实时查询租户内有坐标的在售/待售项目标点，自动输出 WGS84(天地图/OSM)、GCJ02(高德) 与 BD09(百度) 三套坐标，
     * 并实时聚合可用房源数、价格区间及核验 POI 数。
     */
    public List<ProjectMapMarkerResponse> listMapProjects(
            String city, String saleStatus,
            BigDecimal minLng, BigDecimal maxLng,
            BigDecimal minLat, BigDecimal maxLat) {
        return listMapProjects(city, saleStatus, minLng, maxLng, minLat, maxLat, null, 200);
    }

    public List<ProjectMapMarkerResponse> listMapProjects(String city, String saleStatus, BigDecimal minLng, BigDecimal maxLng,
            BigDecimal minLat, BigDecimal maxLat, Long beforeId, int size) {
        long tenantId = requirePrincipal().tenantId();
        int limit = Math.max(1, Math.min(size, 200));
        Long cursor = beforeId;
        List<ProjectMapMarkerResponse> markers = new ArrayList<>();
        while (markers.size() < limit) {
            var query = new LambdaQueryWrapper<ReProjectEntity>()
                    .select(ReProjectEntity::getId, ReProjectEntity::getProjectCode, ReProjectEntity::getProjectName,
                            ReProjectEntity::getCity, ReProjectEntity::getDistrict, ReProjectEntity::getAddress,
                            ReProjectEntity::getSalesOfficeAddress, ReProjectEntity::getSaleMode, ReProjectEntity::getSaleStatus,
                            ReProjectEntity::getLongitude, ReProjectEntity::getLatitude, ReProjectEntity::getCoordSystem, ReProjectEntity::getPanoramaUrl)
                    .eq(ReProjectEntity::getTenantId, tenantId).eq(ReProjectEntity::getDeleted, 0)
                    .isNotNull(ReProjectEntity::getLongitude).isNotNull(ReProjectEntity::getLatitude)
                    .lt(cursor != null, ReProjectEntity::getId, cursor)
                    .orderByDesc(ReProjectEntity::getId).last("LIMIT " + limit);
            String normalizedCity = cityKey(city);
            if (!normalizedCity.isEmpty()) query.in(ReProjectEntity::getCity, normalizedCity, normalizedCity + "市");
            if (saleStatus != null && !saleStatus.isBlank()) query.eq(ReProjectEntity::getSaleStatus, saleStatus.trim().toUpperCase(Locale.ROOT));
            var projects = projectMapper.selectList(query);
            if (projects.isEmpty()) break;
            var ids = projects.stream().map(ReProjectEntity::getId).toList();
            var inventory = projectMapper.inventorySummaries(tenantId, ids).stream()
                    .collect(java.util.stream.Collectors.toMap(row -> row.projectId(), row -> row));
            var byProject = poiMapper.selectList(new LambdaQueryWrapper<ReProjectPoiEntity>()
                    .eq(ReProjectPoiEntity::getTenantId, tenantId).in(ReProjectPoiEntity::getProjectId, ids)
                    .eq(ReProjectPoiEntity::getDeleted, 0)).stream()
                    .collect(java.util.stream.Collectors.groupingBy(ReProjectPoiEntity::getProjectId));
            for (ReProjectEntity p : projects) {
                if (!validPoint(p.getLongitude(), p.getLatitude(), p.getCoordSystem())) continue;
                GeoCoordConverter.LngLat wgs = GeoCoordConverter.toWgs84(p.getLongitude(), p.getLatitude(), p.getCoordSystem());
                GeoCoordConverter.LngLat gcj = GeoCoordConverter.toGcj02(p.getLongitude(), p.getLatitude(), p.getCoordSystem());
                GeoCoordConverter.LngLat bd = GeoCoordConverter.toBd09(p.getLongitude(), p.getLatitude(), p.getCoordSystem());
                if (minLng != null && wgs.lng().compareTo(minLng) < 0) continue;
                if (maxLng != null && wgs.lng().compareTo(maxLng) > 0) continue;
                if (minLat != null && wgs.lat().compareTo(minLat) < 0) continue;
                if (maxLat != null && wgs.lat().compareTo(maxLat) > 0) continue;

                var summary = inventory.get(p.getId());

                if (markers.size() == limit) break;
                markers.add(new ProjectMapMarkerResponse(
                        p.getId(), p.getProjectCode(), p.getProjectName(), p.getCity(), p.getDistrict(),
                        p.getAddress(), p.getSalesOfficeAddress(), p.getSaleMode(), p.getSaleStatus(),
                        p.getLongitude(), p.getLatitude(), p.getCoordSystem(),
                        wgs.lng(), wgs.lat(), gcj.lng(), gcj.lat(), bd.lng(), bd.lat(),
                        p.getPanoramaUrl(), summary == null ? 0 : summary.availableUnits(),
                        summary == null ? null : summary.minPrice(), summary == null ? null : summary.maxPrice(),
                        projectPois(byProject.getOrDefault(p.getId(), List.of()), wgs)));
            }
            if (projects.size() < limit) break;
            cursor = projects.getLast().getId();
        }
        return markers;
    }

    public List<ProjectCity> projectCities() {
        var cities = new LinkedHashMap<String, ProjectCity>();
        for (String name : configuredSalesCities()) {
            cities.put(cityKey(name), new ProjectCity(name, 0, 0));
        }
        for (var active : projectMapper.onSaleCities(requirePrincipal().tenantId())) {
            cities.merge(cityKey(active.city()), active, (configured, actual) ->
                    new ProjectCity(configured.city(), actual.projectCount(), actual.mappedCount()));
        }
        return List.copyOf(cities.values());
    }

    private List<String> readSalesCities(long tenant, boolean lock) {
        String names = tenantConfigMapper.salesCities(tenant, lock);
        return names == null ? List.of("秦皇岛市", "北京市") : names.lines().toList();
    }

    public List<String> configuredSalesCities() {
        return readSalesCities(requirePrincipal().tenantId(), false);
    }

    @Transactional
    public List<String> saveSalesCities(SalesCitiesRequest request) {
        var actor = requirePrincipal();
        var names = new LinkedHashMap<String, String>();
        for (String input : request.cities()) {
            String city = input.strip();
            if (city.isEmpty() || city.chars().anyMatch(Character::isISOControl)) {
                throw new BizException("INVALID_SALES_CITY", "请为每一项填写单个城市名");
            }
            names.putIfAbsent(cityKey(city), city);
        }
        var updated = List.copyOf(names.values());
        tenantConfigMapper.ensureCityConfig(actor.tenantId(), actor.userId());
        var current = readSalesCities(actor.tenantId(), true);
        if (current.equals(updated)) return updated;
        if (!current.equals(request.previous())) {
            throw new BizException("SALES_CITIES_CHANGED", "城市名单已被其他人修改，请重新读取后保存");
        }
        tenantConfigMapper.updateSalesCities(actor.tenantId(), actor.userId(), String.join("\n", updated));
        return updated;
    }

    @Transactional(readOnly = true)
    public ProjectDirectoryPage projectDirectory(String city, String keyword, Long beforeId, int size) {
        long tenant = requirePrincipal().tenantId();
        String selectedCity = cityKey(firstNonBlank(city, "秦皇岛市"));
        String search = safeStr(keyword);
        if (selectedCity.codePointCount(0, selectedCity.length()) > 64 || search.codePointCount(0, search.length()) > 120
                || (beforeId != null && beforeId < 1)) {
            throw new BizException("INVALID_PROJECT_DIRECTORY_QUERY", "请核对城市、搜索词或分页位置");
        }
        int limit = Math.clamp(size, 1, 200);
        var rows = projectMapper.onSaleDirectory(tenant, selectedCity, search, beforeId, limit + 1);
        boolean more = rows.size() > limit;
        var page = more ? rows.subList(0, limit) : rows;
        if (page.isEmpty()) return new ProjectDirectoryPage(List.of(), false, null);
        var inventory = projectMapper.inventorySummaries(tenant, page.stream().map(DirectoryProjectRow::projectId).toList())
                .stream().collect(java.util.stream.Collectors.toMap(row -> row.projectId(), row -> row));
        List<ProjectDirectoryItem> items = new ArrayList<>(page.size());
        for (DirectoryProjectRow p : page) {
            var stats = inventory.get(p.projectId());
            if (stats == null) throw new BizException("PROJECT_INVENTORY_UNAVAILABLE", "项目库存暂时无法核对，请重新加载");
            var lng = p.mapped() ? p.longitude() : null;
            var lat = p.mapped() ? p.latitude() : null;
            String system = p.mapped() ? p.coordSystem().trim().toUpperCase(Locale.ROOT) : null;
            var wgs = GeoCoordConverter.toWgs84(lng, lat, system);
            var gcj = GeoCoordConverter.toGcj02(lng, lat, system);
            var bd = GeoCoordConverter.toBd09(lng, lat, system);
            items.add(new ProjectDirectoryItem(p.projectId(), p.projectCode(), p.projectName(), p.city(), p.district(),
                    p.address(), p.salesOfficeAddress(), p.saleMode(), p.saleStatus(), lng, lat, system,
                    wgs.lng(), wgs.lat(), gcj.lng(), gcj.lat(), bd.lng(), bd.lat(),
                    stats.availableUnits(), stats.totalUnits(), stats.minPrice(), stats.maxPrice(), p.hasModel()));
        }
        return new ProjectDirectoryPage(List.copyOf(items), more, more ? page.getLast().projectId() : null);
    }

    @Transactional
    public ProjectPoiResponse addProjectPoi(Long projectId, ProjectPoiRequest req) {
        var actor = requirePrincipal();
        var origin = projectOrigin(actor.tenantId(), projectId);
        var poi = new ReProjectPoiEntity();
        poi.setTenantId(actor.tenantId());
        poi.setProjectId(projectId);
        poi.setCreatedBy(actor.userId());
        poi.setCreatedAt(LocalDateTime.now());
        poi.setDeleted(0);
        applyPoi(poi, req, origin);
        poiMapper.insert(poi);
        return toPoiResponse(poi, origin);
    }

    @Transactional
    public ProjectPoiResponse updateProjectPoi(Long projectId, Long poiId, String revision, ProjectPoiRequest req) {
        long tenant = requirePrincipal().tenantId();
        var origin = projectOrigin(tenant, projectId);
        var poi = lockPoi(tenant, projectId, poiId, revision);
        applyPoi(poi, req, origin);
        poiMapper.updateById(poi);
        return toPoiResponse(poi, origin);
    }

    @Transactional
    public void removeProjectPoi(Long projectId, Long poiId, String revision) {
        long tenant = requirePrincipal().tenantId();
        projectOrigin(tenant, projectId);
        var poi = lockPoi(tenant, projectId, poiId, revision);
        poi.setDeleted(1);
        poiMapper.updateById(poi);
    }

    /**
     * 使用租户配置的高德 Web 服务 Key，基于楼盘 GCJ-02 坐标自动抓取周边真实地铁、学校、商场、医院与公园配套并入库（按名称去重）。
     * 注意：外部 HTTP 拉取在事务外执行，避免长耗时 I/O 与限流等待占用数据库连接池。
     */
    public List<ProjectPoiResponse> syncProjectPoisFromAmap(Long projectId) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        var project = projectMapper.selectById(projectId);
        if (project == null || Integer.valueOf(1).equals(project.getDeleted()) || !Objects.equals(tenantId, project.getTenantId())) {
            throw new BizException("PROJECT_NOT_FOUND", "在售项目不存在");
        }
        if (!validPoint(project.getLongitude(), project.getLatitude(), project.getCoordSystem())) {
            throw new BizException("PROJECT_UNMAPPED", "楼盘尚未标定经纬度坐标，无法同步周边配套");
        }
        TenantMapConfigResponse cfg = getMapConfig();
        String apiKey = cfg.mapApiKey() != null ? cfg.mapApiKey().trim() : "";
        if (apiKey.isEmpty()) {
            throw new BizException("AMAP_KEY_MISSING", "请先在地图设置中配置高德 Web 服务 Key");
        }

        GeoCoordConverter.LngLat gcj = GeoCoordConverter.toGcj02(
                project.getLongitude(), project.getLatitude(), project.getCoordSystem());
        GeoCoordConverter.LngLat originWgs = GeoCoordConverter.toWgs84(
                project.getLongitude(), project.getLatitude(), project.getCoordSystem());
        String locationParam = gcj.lng().toPlainString() + "," + gcj.lat().toPlainString();

        List<ReProjectPoiEntity> existing = poiMapper.selectList(new LambdaQueryWrapper<ReProjectPoiEntity>()
                .eq(ReProjectPoiEntity::getTenantId, tenantId)
                .eq(ReProjectPoiEntity::getProjectId, projectId)
                .eq(ReProjectPoiEntity::getDeleted, 0));
        Set<String> seenNames = new HashSet<>();
        for (ReProjectPoiEntity e : existing) {
            if (e.getPoiName() != null) seenNames.add(e.getPoiName().trim());
        }

        // 高德官方 POI 分类码: 地铁站 150500, 中小学 141202|141203, 购物中心/商场 060101|060102, 综合医院 090101, 公园广场 110101
        List<String[]> queries = List.of(
                new String[]{"SUBWAY", "150500", "2500", "2"},
                new String[]{"SCHOOL", "141202|141203", "2000", "2"},
                new String[]{"MALL", "060101|060102", "2500", "2"},
                new String[]{"HOSPITAL", "090101", "3000", "2"},
                new String[]{"PARK", "110101", "2000", "2"}
        );

        LocalDateTime now = LocalDateTime.now();
        int qIdx = 0;
        int successfulQueries = 0;
        List<ReProjectPoiEntity> toInsert = new ArrayList<>();
        for (String[] q : queries) {
            if (qIdx++ > 0) {
                try { Thread.sleep(360L); } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    throw new BizException("AMAP_INTERRUPTED", "同步已中断，原配套保留");
                }
            }
            String poiType = q[0];
            String typesCode = q[1];
            String radius = q[2];
            int takeLimit = Integer.parseInt(q[3]);
            try {
                URI uri = URI.create("https://restapi.amap.com/v3/place/around?key=" + URLEncoder.encode(apiKey, StandardCharsets.UTF_8)
                        + "&location=" + URLEncoder.encode(locationParam, StandardCharsets.UTF_8)
                        + "&types=" + URLEncoder.encode(typesCode, StandardCharsets.UTF_8)
                        + "&radius=" + radius
                        + "&sortrule=distance&offset=8&page=1");
                HttpRequest req = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(5)).GET().build();
                HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                if (resp.statusCode() != 200) continue;
                JsonNode root = objectMapper.readTree(resp.body());
                if (!"1".equals(root.path("status").asText())) continue;
                JsonNode pois = root.path("pois");
                if (!pois.isArray()) continue;
                successfulQueries++;
                int added = 0;
                for (JsonNode item : pois) {
                    if (added >= takeLimit) break;
                    String name = item.path("name").asText("").trim();
                    String loc = item.path("location").asText("").trim();
                    if (name.isEmpty() || loc.isEmpty() || !loc.contains(",")) continue;
                    if (!seenNames.add(name)) continue;
                    String[] parts = loc.split(",");
                    BigDecimal pLng = new BigDecimal(parts[0].trim());
                    BigDecimal pLat = new BigDecimal(parts[1].trim());
                    String addr = item.path("address").asText("").trim();
                    String typeDesc = item.path("type").asText("").trim();
                    String note = !addr.isEmpty() ? addr : typeDesc;
                    if (note.length() > 200) note = note.substring(0, 200);

                    ReProjectPoiEntity entity = new ReProjectPoiEntity();
                    entity.setTenantId(tenantId);
                    entity.setProjectId(projectId);
                    entity.setCreatedBy(actor.userId());
                    entity.setCreatedAt(now);
                    entity.setDeleted(0);
                    applyPoi(entity, new ProjectPoiRequest(poiType, name, pLng, pLat, "GCJ02", false, note), originWgs);
                    toInsert.add(entity);
                    added++;
                }
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                throw new BizException("AMAP_INTERRUPTED", "同步已中断，原配套保留");
            } catch (java.io.IOException | NumberFormatException ignored) {
                // A failed request for one category may still leave other valid categories.
            }
        }
        if (successfulQueries == 0) {
            throw new BizException("AMAP_UNAVAILABLE", "高德查询失败，原配套保留。请检查服务授权和网络");
        }
        Runnable persistPois = () -> {
            Set<String> latestNames = new HashSet<>();
            for (ReProjectPoiEntity e : poiMapper.selectList(new LambdaQueryWrapper<ReProjectPoiEntity>()
                    .eq(ReProjectPoiEntity::getTenantId, tenantId)
                    .eq(ReProjectPoiEntity::getProjectId, projectId)
                    .eq(ReProjectPoiEntity::getDeleted, 0))) {
                if (e.getPoiName() != null) latestNames.add(e.getPoiName().trim());
            }
            for (ReProjectPoiEntity entity : toInsert) {
                if (entity.getPoiName() != null && latestNames.add(entity.getPoiName().trim())) {
                    poiMapper.insert(entity);
                }
            }
        };
        if (transactionManager != null) {
            new org.springframework.transaction.support.TransactionTemplate(transactionManager)
                    .executeWithoutResult(status -> persistPois.run());
        } else {
            persistPois.run();
        }
        return listProjectPois(projectId);
    }

    private ReProjectPoiEntity lockPoi(long tenant, Long projectId, Long poiId, String revision) {
        var poi = poiMapper.selectOne(new LambdaQueryWrapper<ReProjectPoiEntity>()
                .eq(ReProjectPoiEntity::getTenantId, tenant).eq(ReProjectPoiEntity::getProjectId, projectId)
                .eq(ReProjectPoiEntity::getId, poiId).eq(ReProjectPoiEntity::getDeleted, 0).last("FOR UPDATE"));
        if (poi == null) throw new BizException("POI_NOT_FOUND", "这个楼盘的周边地点不存在或已移除");
        if (!poiRevision(poi).equals(revision)) throw new BizException("POI_CHANGED", "地点资料已有更新，请重新读取并核对后再操作");
        return poi;
    }

    private GeoCoordConverter.LngLat projectOrigin(long tenant, Long projectId) {
        var project = projectMapper.selectById(projectId);
        if (project == null || Integer.valueOf(1).equals(project.getDeleted()) || !Objects.equals(tenant, project.getTenantId()))
            throw new BizException("PROJECT_NOT_FOUND", "在售项目不存在");
        if (!validPoint(project.getLongitude(), project.getLatitude(), project.getCoordSystem())) return null;
        return GeoCoordConverter.toWgs84(project.getLongitude(), project.getLatitude(), project.getCoordSystem());
    }

    private static boolean validPoint(BigDecimal lng, BigDecimal lat, String sys) {
        return lng != null && lat != null && lng.abs().compareTo(BigDecimal.valueOf(180)) <= 0
                && lat.abs().compareTo(BigDecimal.valueOf(90)) <= 0 && (lng.signum() != 0 || lat.signum() != 0)
                && COORD_SYSTEMS.contains(safeStr(sys).toUpperCase(Locale.ROOT));
    }

    private static void applyPoi(ReProjectPoiEntity poi, ProjectPoiRequest req, GeoCoordConverter.LngLat origin) {
        String type = safeStr(req.poiType()).toUpperCase(Locale.ROOT);
        if (!VALID_POI_TYPES.contains(type)) throw new BizException("INVALID_POI_TYPE", "不支持的周边地点类型");
        String name = safeStr(req.poiName()), note = safeStr(req.note());
        if (name.isBlank() || name.codePointCount(0, name.length()) > 128 || note.codePointCount(0, note.length()) > 256)
            throw new BizException("INVALID_POI_DETAILS", "地点名称限 1 至 128 个字，备注限 256 个字");
        String sys = firstNonBlank(req.coordSystem(), "GCJ02").toUpperCase(Locale.ROOT);
        if (!validPoint(req.longitude(), req.latitude(), sys)) throw new BizException("INVALID_POI_COORDINATES", "请核对经纬度和坐标系");
        poi.setPoiName(name); poi.setPoiType(type); poi.setNote(note);
        poi.setLongitude(req.longitude().setScale(7, java.math.RoundingMode.HALF_UP));
        poi.setLatitude(req.latitude().setScale(7, java.math.RoundingMode.HALF_UP)); poi.setCoordSystem(sys);
        if (poi.getLongitude().signum() == 0 && poi.getLatitude().signum() == 0)
            throw new BizException("INVALID_POI_COORDINATES", "请核对经纬度和坐标系");
        poi.setAdverseFlag(type.equals("ADVERSE") || Boolean.TRUE.equals(req.adverseFlag()) ? 1 : 0);
        poi.setVerifyStatus("VERIFIED");
        // V99 requires an integer snapshot; consumers derive the current distance from both verified map points.
        var point = GeoCoordConverter.toWgs84(poi.getLongitude(), poi.getLatitude(), sys);
        poi.setDistanceMeters(origin != null ? GeoCoordConverter.distanceMeters(origin, point) : 0);
    }

    private static String poiRevision(ReProjectPoiEntity poi) {
        var fields = List.of(String.valueOf(poi.getId()), safeStr(poi.getPoiName()), safeStr(poi.getPoiType()),
                poi.getLongitude().stripTrailingZeros().toPlainString(), poi.getLatitude().stripTrailingZeros().toPlainString(),
                safeStr(poi.getCoordSystem()), String.valueOf(poi.getAdverseFlag()), safeStr(poi.getNote()), safeStr(poi.getVerifyStatus()));
        var version = new StringBuilder();
        fields.forEach(value -> version.append(value.length()).append(':').append(value));
        return UUID.nameUUIDFromBytes(version.toString().getBytes(StandardCharsets.UTF_8)).toString();
    }

    @Transactional(readOnly = true)
    public List<ProjectPoiResponse> listProjectPois(Long projectId) {
        long tenant = requirePrincipal().tenantId();
        var origin = projectOrigin(tenant, projectId);
        var rows = poiMapper.selectList(new LambdaQueryWrapper<ReProjectPoiEntity>()
                .eq(ReProjectPoiEntity::getTenantId, tenant).eq(ReProjectPoiEntity::getProjectId, projectId)
                .eq(ReProjectPoiEntity::getDeleted, 0));
        return projectPois(rows, origin);
    }

    private List<ProjectPoiResponse> projectPois(List<ReProjectPoiEntity> rows, GeoCoordConverter.LngLat origin) {
        return rows.stream().map(poi -> toPoiResponse(poi, origin))
                .sorted(Comparator.comparing(ProjectPoiResponse::distanceMeters, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(ProjectPoiResponse::id)).toList();
    }

    /** The original endpoint returns a list. Report an actual source outage to older clients too. */
    public List<CommunityPlaceItem> searchCommunities(String keyword, String city) {
        if (safeStr(keyword).isEmpty()) { requirePrincipal(); return List.of(); }
        var search = searchPlaces(keyword, city);
        if (search.status().equals("UNAVAILABLE") || (search.status().equals("PARTIAL") && search.items().isEmpty())) {
            throw new BizException("MAP_SEARCH_UNAVAILABLE", search.message());
        }
        return search.items();
    }

    public PlaceSearchResult searchPlaces(String keyword, String city) {
        long tenant = requirePrincipal().tenantId();
        String query = safeStr(keyword), scope = safeStr(city);
        if (query.isEmpty() || query.codePointCount(0, query.length()) > 120 || scope.codePointCount(0, scope.length()) > 64) {
            throw new BizException("INVALID_MAP_QUERY", "请输入 1 至 120 个字的地点名称或地址，并核对城市名称");
        }
        if (scope.equals("全国")) scope = "";
        final String requested = scope;
        List<CommunityPlaceItem> items = new ArrayList<>();
        List<PlaceSearchSource> sources = new ArrayList<>();
        // Tenant SQL errors must still be handled by the platform; they are not empty map results.
        var projects = projectMapper.searchPlaces(tenant, query, cityKey(scope));
        for (ReProjectEntity p : projects) {
            addDistinct(items, placeItem(p.getProjectName(), p.getCity(), p.getDistrict(), firstNonBlank(p.getAddress(), p.getSalesOfficeAddress()),
                    p.getLongitude(), p.getLatitude(), firstNonBlank(p.getCoordSystem(), "GCJ02"), "LOCAL_PROJECT", null, "已登记项目", "项目登记坐标"));
        }
        sources.add(new PlaceSearchSource("LOCAL_PROJECT", "OK"));
        boolean regionalAvailable = false;
        for (RealEstatePlaceIndex index : placeIndexes) {
            if (!index.covers(scope)) continue;
            boolean available = searchSource(index.source(), () -> index.search(query, requested, 10), items, sources);
            regionalAvailable |= available && !requested.isEmpty();
        }
        TenantMapConfigResponse cfg = getMapConfig();
        String key = safeStr(cfg.mapApiKey());
        String configuredProvider = safeStr(cfg.mapProvider()).toUpperCase(Locale.ROOT);
        boolean keyed = !key.isEmpty() && Set.of("AMAP", "BAIDU", "TIANDITU").contains(configuredProvider);
        if (keyed || !regionalAvailable) {
            String provider = keyed ? configuredProvider : "OSM";
            var online = new RealEstateOnlinePlaces(objectMapper, this::fetchHttpGet, nominatimBase);
            searchSource(provider, () -> online.search(provider, query, requested, key), items, sources);
        }
        boolean unavailable = sources.stream().anyMatch(source -> source.status().equals("UNAVAILABLE"));
        boolean searchedMap = sources.stream().anyMatch(source -> !source.source().equals("LOCAL_PROJECT") && source.status().equals("OK"));
        String status = "COMPLETE";
        if (unavailable) status = searchedMap || !items.isEmpty() ? "PARTIAL" : "UNAVAILABLE";
        String message = switch (status) {
            case "PARTIAL" -> items.isEmpty() ? "部分地图来源暂时不可用，其他来源暂未查到匹配地点。" : "部分地图来源暂时不可用，以下是已查到的地点。";
            case "UNAVAILABLE" -> "地图地点服务暂时不可用，本地项目也没有匹配地点。请稍后重试或在地图上选点。";
            default -> items.isEmpty() ? "没有找到匹配的地点，可更换名称、地址或城市。" : "";
        };
        return new PlaceSearchResult(List.copyOf(items), status, message, List.copyOf(sources));
    }

    private boolean searchSource(String source, Supplier<List<CommunityPlaceItem>> lookup,
            List<CommunityPlaceItem> items, List<PlaceSearchSource> states) {
        try {
            var candidates = lookup.get();
            for (CommunityPlaceItem point : candidates) addDistinct(items, point);
            states.add(new PlaceSearchSource(source, "OK"));
            return true;
        } catch (IllegalStateException | IllegalArgumentException failure) {
            // Messages from third-party SDKs may contain a credential or request URI.
            states.add(new PlaceSearchSource(source, "UNAVAILABLE"));
            return false;
        }
    }

    static String cityKey(String value) {
        String city = safeStr(value);
        return city.length() > 1 && city.endsWith("市") ? city.substring(0, city.length() - 1) : city;
    }

    static boolean sameCity(String a, String b) { return !cityKey(a).isEmpty() && cityKey(a).equals(cityKey(b)); }

    private void addDistinct(List<CommunityPlaceItem> items, CommunityPlaceItem point) {
        for (CommunityPlaceItem existing : items) {
            if (point.sourceUrl() != null && point.sourceUrl().equals(existing.sourceUrl())) return;
            if (!existing.name().equals(point.name()) || !sameCity(existing.city(), point.city())) continue;
            var a = new GeoCoordConverter.LngLat(existing.wgs84Lng(), existing.wgs84Lat());
            var b = new GeoCoordConverter.LngLat(point.wgs84Lng(), point.wgs84Lat());
            if (GeoCoordConverter.distanceMeters(a, b) <= 60) return;
        }
        items.add(point);
    }

    /**
     * 根据地图点选/拖拽后的经纬度反向解析城市、区县、街道地址与推荐小区名。
     */
    public ReverseGeocodeResult reverseGeocode(BigDecimal lng, BigDecimal lat, String coordSystem) {
        requirePrincipal();
        String sys = coordSystem != null && !coordSystem.isBlank() ? coordSystem.trim().toUpperCase(Locale.ROOT) : "GCJ02";
        GeoCoordConverter.LngLat wgs = GeoCoordConverter.toWgs84(lng, lat, sys);
        GeoCoordConverter.LngLat gcj = GeoCoordConverter.toGcj02(lng, lat, sys);

        TenantMapConfigResponse cfg = getMapConfig();
        String provider = cfg.mapProvider() != null ? cfg.mapProvider().trim().toUpperCase(Locale.ROOT) : "TIANDITU";
        String key = cfg.mapApiKey();

        if ("AMAP".equals(provider) && key != null && !key.isBlank()) {
            ReverseGeocodeResult amap = reverseViaAmap(gcj, lng, lat, sys, wgs, key);
            if (amap != null) return amap;
        } else if ("TIANDITU".equals(provider) && key != null && !key.isBlank()) {
            ReverseGeocodeResult tdt = reverseViaTianditu(wgs, lng, lat, sys, gcj, key);
            if (tdt != null) return tdt;
        }
        ReverseGeocodeResult osm = reverseViaOsm(wgs, lng, lat, sys, gcj);
        if (osm != null) return osm;

        return new ReverseGeocodeResult("", "", "已定位坐标(" + lng + ", " + lat + ")", "",
                lng, lat, sys, wgs.lng(), wgs.lat(), gcj.lng(), gcj.lat(), "COORDINATE_ONLY");
    }

    protected String fetchHttpGet(URI uri) {
        if ("nominatim.openstreetmap.org".equalsIgnoreCase(uri.getHost()) && cache != null && limiter != null) {
            String hash = org.springframework.util.DigestUtils.md5DigestAsHex(uri.toASCIIString().getBytes(StandardCharsets.UTF_8));
            return cache.getOrCompute("re:map:nominatim:" + hash, 86400, () -> {
                if (!limiter.tryAcquire("re:map:nominatim:all", 1, 1, "real_estate_map").allowed()) return null;
                String body = sendGet(uri);
                if (body == null) return null;
                try {
                    JsonNode json = objectMapper.readTree(body);
                    return json != null && (json.isArray() || json.has("address")) ? body : null;
                } catch (com.fasterxml.jackson.core.JsonProcessingException malformed) { return null; }
            });
        }
        return sendGet(uri);
    }

    private String sendGet(URI uri) {
        try {
            var request = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(4))
                    .header("User-Agent", "SaaSBasics-RealEstate/1.0 (location-search)").GET().build();
            var response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            return response.statusCode() >= 200 && response.statusCode() < 300 ? response.body() : null;
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return null;
        } catch (IOException unavailable) { return null; }
    }

    private ReverseGeocodeResult reverseViaAmap(GeoCoordConverter.LngLat gcj, BigDecimal origLng, BigDecimal origLat,
            String sys, GeoCoordConverter.LngLat wgs, String key) {
        URI uri = URI.create("https://restapi.amap.com/v3/geocode/regeo?extensions=all&location="
                + urlEnc(gcj.lng() + "," + gcj.lat()) + "&key=" + urlEnc(key));
        String body = fetchHttpGet(uri);
        if (body == null) return null;
        try {
            JsonNode regeo = objectMapper.readTree(body).path("regeocode");
            JsonNode comp = regeo.path("addressComponent");
            String city = firstNonBlank(comp.path("city").asText(""), comp.path("province").asText(""));
            String district = comp.path("district").asText("");
            String formatted = regeo.path("formatted_address").asText("");
            String community = "";
            JsonNode aois = regeo.path("aois");
            if (aois.isArray() && !aois.isEmpty()) {
                community = aois.get(0).path("name").asText("");
            } else if (regeo.path("pois").isArray() && !regeo.path("pois").isEmpty()) {
                community = regeo.path("pois").get(0).path("name").asText("");
            }
            return new ReverseGeocodeResult(city, district, formatted, community,
                    origLng, origLat, sys, wgs.lng(), wgs.lat(), gcj.lng(), gcj.lat(), "AMAP");
        } catch (Exception ex) {
            return null;
        }
    }

    private ReverseGeocodeResult reverseViaTianditu(GeoCoordConverter.LngLat wgs, BigDecimal origLng, BigDecimal origLat,
            String sys, GeoCoordConverter.LngLat gcj, String key) {
        try {
            String postStr = objectMapper.writeValueAsString(Map.of(
                    "lon", wgs.lng().doubleValue(), "lat", wgs.lat().doubleValue(), "ver", 1));
            URI uri = URI.create("https://api.tianditu.gov.cn/geocoder?type=geocode&postStr=" + urlEnc(postStr) + "&tk=" + urlEnc(key));
            String body = fetchHttpGet(uri);
            if (body == null) return null;
            JsonNode result = objectMapper.readTree(body).path("result");
            JsonNode comp = result.path("addressComponent");
            return new ReverseGeocodeResult(
                    firstNonBlank(comp.path("city").asText(""), comp.path("province").asText("")),
                    firstNonBlank(comp.path("county").asText(""), comp.path("address").asText("")),
                    result.path("formatted_address").asText(""),
                    comp.path("poi").asText(""),
                    origLng, origLat, sys, wgs.lng(), wgs.lat(), gcj.lng(), gcj.lat(), "TIANDITU");
        } catch (Exception ex) {
            return null;
        }
    }

    private ReverseGeocodeResult reverseViaOsm(GeoCoordConverter.LngLat wgs, BigDecimal origLng, BigDecimal origLat,
            String sys, GeoCoordConverter.LngLat gcj) {
        URI uri = URI.create(nominatimBase.replaceAll("/+$", "") + "/reverse?format=jsonv2&addressdetails=1&accept-language=zh-CN&lat="
                + urlEnc(String.valueOf(wgs.lat())) + "&lon=" + urlEnc(String.valueOf(wgs.lng())));
        String body = fetchHttpGet(uri);
        if (body == null) return null;
        try {
            JsonNode root = objectMapper.readTree(body);
            JsonNode addr = root.path("address");
            String city = firstNonBlank(addr.path("city").asText(""), addr.path("state").asText(""));
            String district = firstNonBlank(addr.path("city_district").asText(""), addr.path("county").asText(""),
                    addr.path("district").asText(""), addr.path("suburb").asText(""));
            String community = firstNonBlank(root.path("name").asText(""), addr.path("neighbourhood").asText(""),
                    addr.path("residential").asText(""), addr.path("suburb").asText(""));
            String formatted = firstNonBlank(root.path("display_name").asText(""), city + district + addr.path("road").asText(""));
            return new ReverseGeocodeResult(city, district, formatted, community,
                    origLng, origLat, sys, wgs.lng(), wgs.lat(), gcj.lng(), gcj.lat(), "OSM");
        } catch (Exception ex) {
            return null;
        }
    }

    public static CommunityPlaceItem placeItem(String name, String city, String district, String address,
            BigDecimal lng, BigDecimal lat, String system, String source) {
        return placeItem(name, city, district, address, lng, lat, system, source, null, null, null);
    }

    public static CommunityPlaceItem placeItem(String name, String city, String district, String address,
            BigDecimal lng, BigDecimal lat, String system, String source, String sourceUrl, String placeType, String positionPrecision) {
        var wgs = GeoCoordConverter.toWgs84(lng, lat, system);
        var gcj = GeoCoordConverter.toGcj02(lng, lat, system);
        return new CommunityPlaceItem(safeStr(name), safeStr(city), safeStr(district), safeStr(address),
                lng, lat, system, wgs.lng(), wgs.lat(), gcj.lng(), gcj.lat(), source, sourceUrl, placeType, positionPrecision);
    }

    private static String urlEnc(String raw) {
        return URLEncoder.encode(raw != null ? raw : "", StandardCharsets.UTF_8);
    }

    private static String safeStr(String s) {
        return s == null ? "" : s.trim();
    }

    private static String firstNonBlank(String... candidates) {
        for (String c : candidates) {
            if (c != null && !c.isBlank()) return c.trim();
        }
        return "";
    }

    private ProjectPoiResponse toPoiResponse(ReProjectPoiEntity e, GeoCoordConverter.LngLat origin) {
        boolean valid = validPoint(e.getLongitude(), e.getLatitude(), e.getCoordSystem());
        var lng = valid ? e.getLongitude() : null; var lat = valid ? e.getLatitude() : null;
        var wgs = GeoCoordConverter.toWgs84(lng, lat, e.getCoordSystem());
        var gcj = GeoCoordConverter.toGcj02(lng, lat, e.getCoordSystem());
        var bd = GeoCoordConverter.toBd09(lng, lat, e.getCoordSystem());
        Integer distance = origin != null && origin.lng() != null && valid ? GeoCoordConverter.distanceMeters(origin, wgs) : null;
        return new ProjectPoiResponse(e.getId(), e.getProjectId(), e.getPoiType(), e.getPoiName(),
                e.getLongitude(), e.getLatitude(), e.getCoordSystem(), wgs.lng(), wgs.lat(), gcj.lng(), gcj.lat(), bd.lng(), bd.lat(),
                distance, Integer.valueOf(1).equals(e.getAdverseFlag()), e.getNote(), e.getVerifyStatus(), poiRevision(e));
    }

    private AuthPrincipal requirePrincipal() {
        AuthPrincipal p = AuthContext.get();
        if (p == null) {
            throw new BizException("UNAUTHORIZED", "未登录或上下文缺失");
        }
        return p;
    }
}
