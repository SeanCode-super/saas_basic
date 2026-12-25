package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.dto.ReMapDtos.*;
import com.saasbasics.platform.modules.real_estate.service.*;
import jakarta.validation.Valid;
import java.math.BigDecimal;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateMapController {

    private final RealEstateMapService mapService;

    public RealEstateMapController(RealEstateMapService mapService) {
        this.mapService = mapService;
    }

    @GetMapping("/map/config")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<TenantMapConfigResponse> getMapConfig() {
        return ApiResponse.success(mapService.getMapConfig());
    }

    @PutMapping("/map/config")
    @RequirePermission("biz_real_estate:governance")
    public ApiResponse<TenantMapConfigResponse> updateMapConfig(@Valid @RequestBody TenantMapConfigRequest req) {
        return ApiResponse.success(mapService.updateMapConfig(req));
    }

    @GetMapping("/map/projects")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<ProjectMapMarkerResponse>> listMapProjects(
            @RequestParam(required = false) String city,
            @RequestParam(required = false) String saleStatus,
            @RequestParam(required = false) BigDecimal minLng,
            @RequestParam(required = false) BigDecimal maxLng,
            @RequestParam(required = false) BigDecimal minLat,
            @RequestParam(required = false) BigDecimal maxLat,
            @RequestParam(required = false) Long beforeId, @RequestParam(defaultValue="200") int size) {
        return ApiResponse.success(mapService.listMapProjects(city, saleStatus, minLng, maxLng, minLat, maxLat, beforeId, size));
    }

    @GetMapping("/map/project-cities")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<ProjectCity>> projectCities() {
        return ApiResponse.success(mapService.projectCities());
    }

    @GetMapping("/map/project-directory")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<ProjectDirectoryPage> projectDirectory(
            @RequestParam(defaultValue = "秦皇岛市") String city, @RequestParam(defaultValue = "") String keyword,
            @RequestParam(required = false) Long beforeId, @RequestParam(defaultValue = "200") int size) {
        return ApiResponse.success(mapService.projectDirectory(city, keyword, beforeId, size));
    }

    @GetMapping("/map/sales-cities")
    @RequirePermission("biz_real_estate:governance")
    public ApiResponse<List<String>> salesCities() {
        return ApiResponse.success(mapService.configuredSalesCities());
    }

    @PutMapping("/map/sales-cities")
    @RequirePermission("biz_real_estate:governance")
    public ApiResponse<List<String>> saveSalesCities(@Valid @RequestBody SalesCitiesRequest request) {
        return ApiResponse.success(mapService.saveSalesCities(request));
    }

    @PostMapping("/projects/{projectId}/pois")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<ProjectPoiResponse> addProjectPoi(
            @PathVariable Long projectId,
            @Valid @RequestBody ProjectPoiRequest req) {
        return ApiResponse.success(mapService.addProjectPoi(projectId, req));
    }

    @PutMapping("/projects/{projectId}/pois/{poiId}")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<ProjectPoiResponse> updateProjectPoi(@PathVariable Long projectId, @PathVariable Long poiId,
            @RequestParam String revision, @Valid @RequestBody ProjectPoiRequest req) {
        return ApiResponse.success(mapService.updateProjectPoi(projectId, poiId, revision, req));
    }

    @DeleteMapping("/projects/{projectId}/pois/{poiId}")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<Void> removeProjectPoi(@PathVariable Long projectId, @PathVariable Long poiId, @RequestParam String revision) {
        mapService.removeProjectPoi(projectId, poiId, revision);
        return ApiResponse.success(null);
    }

    @GetMapping("/projects/{projectId}/pois")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<ProjectPoiResponse>> listProjectPois(@PathVariable Long projectId) {
        return ApiResponse.success(mapService.listProjectPois(projectId));
    }

    @PostMapping("/projects/{projectId}/pois/sync-amap")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<List<ProjectPoiResponse>> syncProjectPoisFromAmap(@PathVariable Long projectId) {
        return ApiResponse.success(mapService.syncProjectPoisFromAmap(projectId));
    }

    @GetMapping("/map/search-communities")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<CommunityPlaceItem>> searchCommunities(
            @RequestParam String keyword,
            @RequestParam(required = false) String city) {
        return ApiResponse.success(mapService.searchCommunities(keyword, city));
    }

    @GetMapping("/map/reverse-geocode")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<ReverseGeocodeResult> reverseGeocode(
            @RequestParam BigDecimal lng,
            @RequestParam BigDecimal lat,
            @RequestParam(defaultValue = "GCJ02") String coordSystem) {
        return ApiResponse.success(mapService.reverseGeocode(lng, lat, coordSystem));
    }

    @GetMapping("/map/place-search")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<PlaceSearchResult> placeSearch(
            @RequestParam String keyword, @RequestParam(defaultValue = "秦皇岛市") String city) {
        return ApiResponse.success(mapService.searchPlaces(keyword, city));
    }

    @GetMapping("/map/display-coordinate")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<GeoCoordConverter.LngLat> displayCoordinate(@RequestParam BigDecimal lng, @RequestParam BigDecimal lat,
            @RequestParam String source, @RequestParam String target) {
        var supported = java.util.Set.of("WGS84", "CGCS2000", "BD09", "GCJ02");
        if (!supported.contains(source) || !supported.contains(target) || lng.abs().compareTo(BigDecimal.valueOf(180)) > 0
                || lat.abs().compareTo(BigDecimal.valueOf(90)) > 0) {
            throw new com.saasbasics.platform.common.exception.BizException("INVALID_COORDINATE", "请核对坐标值及坐标系");
        }
        return ApiResponse.success(switch(target) {
            case "BD09" -> GeoCoordConverter.toBd09(lng, lat, source);
            case "GCJ02" -> GeoCoordConverter.toGcj02(lng, lat, source);
            default -> GeoCoordConverter.toWgs84(lng, lat, source);
        });
    }
}
