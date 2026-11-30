package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.real_estate.dto.ReMapDtos.CommunityPlaceItem;
import java.math.BigDecimal;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/** Adapts each map's documented result format. A provider error is distinct from a successful empty response. */
final class RealEstateOnlinePlaces {
    private final ObjectMapper json;
    private final Function<URI, String> fetch;
    private final String nominatimBase;

    RealEstateOnlinePlaces(ObjectMapper json, Function<URI, String> fetch, String nominatimBase) {
        this.json = json;
        this.fetch = fetch;
        this.nominatimBase = nominatimBase;
    }

    List<CommunityPlaceItem> search(String provider, String keyword, String city, String key) {
        try {
            URI uri = endpoint(provider, keyword, city, key);
            String body = fetch.apply(uri);
            if (body == null || body.isBlank()) throw new IllegalStateException("地图服务暂时不可用");
            JsonNode root = json.readTree(body);
            JsonNode rows = rows(provider, root);
            if (rows.isEmpty()) return List.of();
            boolean validPoint = false;
            boolean unknownCity = false;
            List<CommunityPlaceItem> results = new ArrayList<>();
            for (JsonNode row : rows) {
                CommunityPlaceItem point = point(provider, row, city);
                if (point == null) continue;
                validPoint = true;
                if (!city.isEmpty() && point.city().isEmpty()) unknownCity = true;
                if (city.isEmpty() || RealEstateMapService.sameCity(city, point.city())) results.add(point);
            }
            if (!validPoint) throw new IllegalStateException("地图服务未返回有效地点坐标");
            if (unknownCity && results.isEmpty()) throw new IllegalStateException("地图来源未给出可核实的城市信息");
            return results;
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("地图服务返回了无效数据");
        }
    }

    private URI endpoint(String provider, String keyword, String city, String key) throws JsonProcessingException {
        String text = encode(keyword);
        String query = city.isEmpty() ? keyword : city + " " + keyword;
        return switch (provider) {
            case "AMAP" -> URI.create("https://restapi.amap.com/v3/place/text?offset=10&page=1&extensions=all&keywords=" + text
                    + (city.isEmpty() ? "" : "&city=" + encode(city) + "&citylimit=true") + "&key=" + encode(key));
            case "BAIDU" -> URI.create("https://api.map.baidu.com/place/v3/region?output=json&page_size=10&page_num=0&ret_coordtype=gcj02ll&query=" + text
                    + "&region=" + encode(city.isEmpty() ? "全国" : city) + (city.isEmpty() ? "" : "&region_limit=true") + "&ak=" + encode(key));
            case "TIANDITU" -> {
                String params = json.writeValueAsString(Map.of("keyWord", query, "level", 12, "mapBound", "73.0,3.0,136.0,54.0", "queryType", 1, "start", 0, "count", 10));
                yield URI.create("https://api.tianditu.gov.cn/v2/search?type=query&postStr=" + encode(params) + "&tk=" + encode(key));
            }
            case "OSM" -> URI.create(nominatimBase.replaceAll("/+$", "")
                    + "/search?format=jsonv2&addressdetails=1&namedetails=1&countrycodes=cn&accept-language=zh-CN&limit=10&q=" + encode(query));
            default -> throw new IllegalArgumentException("未知地点搜索服务");
        };
    }

    private JsonNode rows(String provider, JsonNode root) {
        if (root == null) throw new IllegalStateException("地图服务没有响应数据");
        JsonNode data;
        switch (provider) {
            case "AMAP" -> {
                if (!"1".equals(root.path("status").asText())) throw new IllegalStateException("高德地点服务未接受查询");
                data = root.path("pois");
                if (data.isMissingNode() && root.path("count").asInt(-1) == 0) return json.createArrayNode();
            }
            case "BAIDU" -> {
                if (root.path("status").asInt(-1) != 0) throw new IllegalStateException("百度地点服务未接受查询");
                if ("city_type".equals(root.path("result_type").asText())) return json.createArrayNode();
                data = root.path("results");
                if (data.isMissingNode() && root.path("total").asInt(-1) == 0) return json.createArrayNode();
            }
            case "TIANDITU" -> {
                JsonNode status = root.path("status");
                String code = status.isObject() ? status.path("infocode").asText("") : status.asText("");
                if (root.has("error") || (!code.isEmpty() && !code.equals("1000") && !code.equals("0"))) {
                    throw new IllegalStateException("天地图地点服务未接受查询");
                }
                data = root.path("pois");
                if (data.isMissingNode() && (root.path("count").asInt(-1) == 0 || root.has("statistics"))) return json.createArrayNode();
            }
            case "OSM" -> data = root;
            default -> throw new IllegalArgumentException("未知地点搜索服务");
        }
        if (!data.isArray()) throw new IllegalStateException("地图服务返回格式异常");
        return data;
    }

    private CommunityPlaceItem point(String provider, JsonNode row, String requestedCity) {
        String name = row.path("name").asText("");
        String city, district, address, lng, lat, system;
        String sourceUrl = null, placeType = null, precision = null;
        switch (provider) {
            case "AMAP", "TIANDITU" -> {
                boolean amap = provider.equals("AMAP");
                String[] coordinates = field(row, amap ? "location" : "lonlat").split("[,\\s]+");
                if (coordinates.length != 2) return null;
                lng = coordinates[0]; lat = coordinates[1]; system = amap ? "GCJ02" : "WGS84";
                address = field(row, "address");
                city = field(row, "cityname", "cityName", "city");
                if (city.isEmpty()) city = municipalityOrAddress(requestedCity, field(row, "pname", "province"), address);
                district = field(row, "adname", "county", "countyName", "district");
            }
            case "BAIDU" -> {
                JsonNode location = row.path("location"); lng = field(location, "lng"); lat = field(location, "lat"); system = "GCJ02";
                address = field(row, "address"); city = field(row, "city"); district = field(row, "area");
                if (city.isEmpty()) city = municipalityOrAddress(requestedCity, field(row, "province"), address);
            }
            case "OSM" -> {
                JsonNode addr = row.path("address"); lng = field(row, "lon"); lat = field(row, "lat"); system = "WGS84";
                String osmType = field(row, "osm_type"), osmId = field(row, "osm_id");
                if (List.of("node", "way", "relation").contains(osmType) && osmId.matches("[1-9][0-9]{0,18}")) {
                    sourceUrl = "https://www.openstreetmap.org/" + osmType + "/" + osmId;
                    precision = "node".equals(osmType) ? "地物点位" : "地图地物参考点";
                }
                if ("residential".equals(field(row, "type"))) placeType = "住宅区";
                else if ("highway".equals(field(row, "category"))) placeType = "道路";
                String zhName = field(row.path("namedetails"), "name:zh", "name:zh-Hans", "name:zh-CN");
                name = !zhName.isEmpty() ? zhName : name;
                address = field(row, "display_name");
                if (name.isBlank() && !address.isBlank()) name = address.split("[,，]", 2)[0].trim();
                city = field(addr, "city", "prefecture", "municipality", "state_district", "town");
                // OSM may represent a prefecture-level city as a county or state_district.
                for (String level : List.of("prefecture", "municipality", "state_district", "county", "state")) {
                    String value = field(addr, level);
                    if (!requestedCity.isEmpty() && RealEstateMapService.sameCity(requestedCity, value)) { city = value; break; }
                }
                district = field(addr, "city_district", "district", "county", "suburb");
            }
            default -> throw new IllegalArgumentException("未知地点搜索服务");
        }
        if (name.isBlank()) return null;
        try {
            BigDecimal x = new BigDecimal(lng.trim()), y = new BigDecimal(lat.trim());
            if (x.abs().compareTo(BigDecimal.valueOf(180)) > 0 || y.abs().compareTo(BigDecimal.valueOf(90)) > 0) return null;
            return RealEstateMapService.placeItem(name, city, district, address, x, y, system, provider, sourceUrl, placeType, precision);
        } catch (NumberFormatException invalidCoordinate) { return null; }
    }

    private String municipalityOrAddress(String requestedCity, String province, String address) {
        if (List.of("北京市", "上海市", "天津市", "重庆市").contains(province)) return province;
        String city = RealEstateMapService.cityKey(requestedCity);
        if (city.isEmpty()) return "";
        String rest = address.replaceFirst("^中国", "").replaceFirst("^[^市县区]{2,10}(?:省|自治区)", "");
        return rest.startsWith(city + "市") ? city + "市" : "";
    }

    private static String field(JsonNode row, String... candidates) {
        for (String key : candidates) {
            String value = row.path(key).asText("").trim();
            if (!value.isBlank()) return value;
        }
        return "";
    }

    private static String encode(String value) { return URLEncoder.encode(value, StandardCharsets.UTF_8); }
}
