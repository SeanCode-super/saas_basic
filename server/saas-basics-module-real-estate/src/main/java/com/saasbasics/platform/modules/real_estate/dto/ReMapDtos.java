package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;

/**
 * 实时 GIS 地图找盘、三坐标系适配、周边配套 POI 测距与地图配置 DTO。
 */
public final class ReMapDtos {

    private ReMapDtos() {
    }

    public record TenantMapConfigRequest(
            @NotBlank String mapProvider,
            String mapApiKey,
            String mapJsKey,
            String mapJsSecurityCode
    ) {
        public TenantMapConfigRequest(String mapProvider, String mapApiKey) {
            this(mapProvider, mapApiKey, null, null);
        }
    }

    public record TenantMapConfigResponse(
            String mapProvider,
            String mapApiKey,
            String mapJsKey,
            String mapJsSecurityCode
    ) {
        public TenantMapConfigResponse(String mapProvider, String mapApiKey) {
            this(mapProvider, mapApiKey, null, null);
        }
    }

    public record ProjectPoiRequest(
            @NotBlank String poiType,
            @NotBlank String poiName,
            @NotNull BigDecimal longitude,
            @NotNull BigDecimal latitude,
            String coordSystem,
            Boolean adverseFlag,
            String note
    ) {
    }

    public record ProjectPoiResponse(
            Long id,
            Long projectId,
            String poiType,
            String poiName,
            BigDecimal longitude,
            BigDecimal latitude,
            String coordSystem,
            BigDecimal wgs84Lng,
            BigDecimal wgs84Lat,
            BigDecimal gcj02Lng,
            BigDecimal gcj02Lat,
            BigDecimal bd09Lng,
            BigDecimal bd09Lat,
            Integer distanceMeters,
            boolean adverseFlag,
            String note, String verifyStatus, String revision
    ) {
    }

    public record ProjectMapMarkerResponse(
            Long id,
            String projectCode,
            String projectName,
            String city,
            String district,
            String address,
            String salesOfficeAddress,
            String saleMode,
            String saleStatus,
            BigDecimal longitude,
            BigDecimal latitude,
            String coordSystem,
            BigDecimal wgs84Lng,
            BigDecimal wgs84Lat,
            BigDecimal gcj02Lng,
            BigDecimal gcj02Lat,
            BigDecimal bd09Lng,
            BigDecimal bd09Lat,
            String panoramaUrl,
            int availableUnitCount,
            BigDecimal minTotalPrice,
            BigDecimal maxTotalPrice,
            List<ProjectPoiResponse> pois
    ) {
    }

    public record CommunityPlaceItem(
            String name,
            String city,
            String district,
            String address,
            BigDecimal longitude,
            BigDecimal latitude,
            String coordSystem,
            BigDecimal wgs84Lng,
            BigDecimal wgs84Lat,
            BigDecimal gcj02Lng,
            BigDecimal gcj02Lat,
            String source,
            String sourceUrl,
            String placeType,
            String positionPrecision
    ) {
        public CommunityPlaceItem(String name, String city, String district, String address,
                BigDecimal longitude, BigDecimal latitude, String coordSystem,
                BigDecimal wgs84Lng, BigDecimal wgs84Lat, BigDecimal gcj02Lng, BigDecimal gcj02Lat, String source) {
            this(name, city, district, address, longitude, latitude, coordSystem, wgs84Lng, wgs84Lat, gcj02Lng, gcj02Lat,
                    source, null, null, null);
        }
    }

    public record PlaceSearchSource(String source, String status) {}

    public record PlaceSearchResult(List<CommunityPlaceItem> items, String status, String message,
                                    List<PlaceSearchSource> sources) {}

    public record ProjectCity(String city, long projectCount, long mappedCount) {}

    public record SalesCitiesRequest(
            @NotNull @Size(max = 1000) List<@NotBlank @Size(max = 64) String> previous,
            @NotNull @Size(max = 1000) List<@NotBlank @Size(max = 64) String> cities) {}

    public record DirectoryProjectRow(Long projectId, String projectCode, String projectName,
            String city, String district, String address, String salesOfficeAddress, String saleMode, String saleStatus,
            BigDecimal longitude, BigDecimal latitude, String coordSystem, boolean mapped, boolean hasModel) {}

    public record ProjectDirectoryItem(Long projectId, String projectCode, String projectName,
            String city, String district, String address, String salesOfficeAddress, String saleMode, String saleStatus,
            BigDecimal longitude, BigDecimal latitude, String coordSystem, BigDecimal wgs84Lng, BigDecimal wgs84Lat,
            BigDecimal gcj02Lng, BigDecimal gcj02Lat, BigDecimal bd09Lng, BigDecimal bd09Lat,
            int availableUnitCount, int totalUnitCount, BigDecimal minTotalPrice, BigDecimal maxTotalPrice, boolean hasModel) {}

    public record ProjectDirectoryPage(List<ProjectDirectoryItem> items, boolean hasMore, Long nextBeforeId) {}

    public record ReverseGeocodeResult(
            String city,
            String district,
            String address,
            String communityName,
            BigDecimal longitude,
            BigDecimal latitude,
            String coordSystem,
            BigDecimal wgs84Lng,
            BigDecimal wgs84Lat,
            BigDecimal gcj02Lng,
            BigDecimal gcj02Lat,
            String source
    ) {
    }
}
