package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.real_estate.dto.ReMapDtos.CommunityPlaceItem;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.text.Normalizer;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;

/** Local WGS84 gazetteer. Data packs are public OSM features and contain no tenant data. */
@Component
public final class RegionalOsmPlaceIndex implements RealEstatePlaceIndex {
    private static final Pattern SEPARATORS = Pattern.compile("[\\s\\p{Z}\\p{P}]+");
    private static final Pattern OSM_ID = Pattern.compile("(?:node|way|relation)/[1-9][0-9]*");
    private final Map<Long, Region> regions = new LinkedHashMap<>();

    public RegionalOsmPlaceIndex(ObjectMapper mapper,
            @Value("${saas.real-estate.place-index-directory:}") String extraDirectory) throws IOException {
        var resources = new PathMatchingResourcePatternResolver()
                .getResources("classpath*:real-estate-places/*.json.gz");
        Arrays.sort(resources, Comparator.comparing(Resource::getDescription));
        for (Resource resource : resources) load(mapper, resource);
        if (extraDirectory != null && !extraDirectory.isBlank()) {
            try (var files = Files.list(Path.of(extraDirectory))) {
                for (Path path : files.filter(Files::isRegularFile)
                        .filter(p -> p.getFileName().toString().endsWith(".json.gz")).sorted().toList()) {
                    load(mapper, new FileSystemResource(path));
                }
            }
        }
        if (regions.isEmpty()) throw new IOException("No regional real-estate place index was packaged");
    }

    private void load(ObjectMapper mapper, Resource resource) throws IOException {
        try (var input = new GZIPInputStream(resource.getInputStream())) {
            JsonNode root = mapper.readTree(input);
            if (root.path("version").asInt() != 1 || !"WGS84".equals(root.path("coordinateSystem").asText())
                    || !"ODbL-1.0".equals(root.path("license").asText())) {
                throw new IOException("Unsupported regional place data: " + resource.getFilename());
            }
            var region = new Region(root, resource);
            Region existing = regions.get(region.info.relationId());
            if (existing != null && (!existing.info.city().equals(region.info.city())
                    || existing.info.asOf().isAfter(region.info.asOf()))) {
                throw new IOException("Conflicting regional place data: " + resource.getFilename());
            }
            regions.put(region.info.relationId(), region);
        }
    }

    @Override public String source() { return "OSM_REGIONAL"; }

    @Override
    public boolean covers(String city) {
        String requested = key(city);
        return regions.values().stream().anyMatch(r -> r.scope(requested) != null);
    }

    @Override
    public List<CommunityPlaceItem> search(String keyword, String city, int limit) {
        String requested = key(city);
        String term = key(keyword);
        if (limit <= 0 || term.isEmpty()) return List.of();
        var matches = new ArrayList<Hit>();
        for (Region region : regions.values()) {
            String district = region.scope(requested);
            if (district != null) region.find(term, district, matches);
        }
        matches.sort(Comparator.comparingInt(Hit::score)
                .thenComparingInt(hit -> hit.place.name.length())
                .thenComparing(hit -> hit.city).thenComparing(hit -> hit.place.name)
                .thenComparing(hit -> hit.place.district).thenComparing(hit -> hit.place.object));
        return matches.stream().limit(limit).map(Hit::response).toList();
    }

    public record Dataset(long relationId, String city, List<String> districts, Instant asOf, int places,
            String sourceUrl, String sourceSha256, String attribution, String licenseUrl) {}

    public List<Dataset> datasets() {
        return regions.values().stream().map(r -> r.info).toList();
    }

    public Resource file(long relationId) {
        Region region = regions.get(relationId);
        return region == null ? null : region.resource;
    }

    private static String key(String text) {
        if (text == null) return "";
        return SEPARATORS.matcher(Normalizer.normalize(text, Normalizer.Form.NFKC)
                .toLowerCase(Locale.ROOT)).replaceAll("");
    }

    private static List<String> texts(JsonNode array) {
        var values = new ArrayList<String>();
        array.forEach(node -> values.add(node.asText()));
        return List.copyOf(values);
    }

    private record Hit(int score, String city, Place place) {
        CommunityPlaceItem response() {
            return RealEstateMapService.placeItem(place.name, city, place.district,
                    place.address.isEmpty() ? null : place.address, place.longitude, place.latitude,
                    "WGS84", "OSM_REGIONAL", "https://www.openstreetmap.org/" + place.object, place.type, place.precision);
        }
    }

    private static final class Place {
        private final String object, name, district, type, address, precision;
        private final BigDecimal longitude, latitude;
        private final List<String> names;
        private final String addressKey;

        Place(JsonNode row) throws IOException {
            if (!row.isArray() || row.size() != 9 || !row.get(5).isNumber() || !row.get(6).isNumber()) {
                throw new IOException("Invalid regional place row");
            }
            object = row.get(0).asText();
            name = row.get(1).asText();
            district = row.get(2).asText();
            type = row.get(3).asText();
            address = row.get(4).asText();
            longitude = row.get(5).decimalValue();
            latitude = row.get(6).decimalValue();
            precision = row.get(8).asText();
            if (name.isBlank() || !OSM_ID.matcher(object).matches() || Math.abs(longitude.doubleValue()) > 180
                    || Math.abs(latitude.doubleValue()) > 90) throw new IOException("Invalid OSM name, identity, or position");
            var normalized = new LinkedHashSet<String>();
            normalized.add(key(name));
            texts(row.get(7)).stream().map(RegionalOsmPlaceIndex::key).filter(s -> !s.isEmpty()).forEach(normalized::add);
            names = List.copyOf(normalized);
            addressKey = key(address);
        }

        int score(String query, String housingName) {
            int best = Integer.MAX_VALUE;
            for (int i = 0; i < names.size(); i++) {
                String label = names.get(i);
                if (label.equals(query)) return i == 0 ? 0 : 2;
                if (!housingName.equals(query) && type.equals("住宅区") && label.equals(housingName)) best = 1;
                if (label.startsWith(query)) best = Math.min(best, i == 0 ? 10 : 12);
                else if (label.contains(query)) best = Math.min(best, i == 0 ? 20 : 22);
            }
            if (addressKey.equals(query)) best = Math.min(best, 5);
            else if (addressKey.contains(query)) best = Math.min(best, 30);
            return best;
        }
    }

    private static final class Region {
        final Dataset info;
        final Resource resource;
        final String province;
        final List<String> cities, districts;
        final List<Place> places = new ArrayList<>();
        final Map<String,List<Place>> byPair = new HashMap<>();

        Region(JsonNode root, Resource resource) throws IOException {
            this.resource = resource;
            province = key(root.path("province").asText(""));
            String city = root.path("city").asText();
            long id = root.path("cityRelation").asLong();
            JsonNode rows = root.path("places");
            if (id <= 0 || city.isBlank() || !rows.isArray() || rows.isEmpty()) throw new IOException("Empty regional place index");
            var aliases = new HashSet<String>();
            aliases.add(key(city));
            if (city.endsWith("市")) aliases.add(key(city.substring(0, city.length()-1)));
            texts(root.path("cityAliases")).stream().map(RegionalOsmPlaceIndex::key).filter(s -> !s.isEmpty()).forEach(aliases::add);
            cities = aliases.stream().sorted(Comparator.comparingInt(String::length).reversed()).toList();
            districts = texts(root.path("districtRelations")).stream().sorted().distinct().toList();
            info = new Dataset(id, city, districts, Instant.parse(root.path("asOf").asText()), rows.size(),
                    root.path("sourceUrl").asText(), root.path("sourceSha256").asText(), "© OpenStreetMap contributors",
                    "https://opendatacommons.org/licenses/odbl/1-0/");
            for (JsonNode row : rows) {
                var place = new Place(row);
                places.add(place);
                var pairs = new HashSet<String>();
                for (String label : place.names) collectPairs(label, pairs);
                collectPairs(place.addressKey, pairs);
                for (String pair : pairs) byPair.computeIfAbsent(pair, ignored -> new ArrayList<>()).add(place);
            }
        }

        private static void collectPairs(String text, Set<String> keys) {
            for (int i=0; i+1 < text.length(); i++) keys.add(text.substring(i,i+2));
        }

        String withoutCity(String query) {
            String term = query;
            if (!province.isEmpty() && term.startsWith(province)) term = term.substring(province.length());
            for (String city : cities) {
                if (term.startsWith(city)) return term.substring(city.length());
            }
            return term;
        }

        // Empty covers the loaded cities for nationwide search. Unknown city scopes never match.
        String scope(String requested) {
            if (requested.isEmpty() || requested.equals("全国") || cities.contains(requested)) return "";
            String local = withoutCity(requested);
            if (local.isEmpty()) return requested.equals(province) ? null : "";
            for (String district : districts) if (key(district).equals(local)) return district;
            return null;
        }

        void find(String query, String districtScope, List<Hit> hits) {
            String cityless = withoutCity(query);
            String term = cityless;
            String district = districtScope;
            for (String area : districts) {
                String prefix = key(area);
                if (term.startsWith(prefix)) {
                    if (!district.isEmpty() && !district.equals(area)) return;
                    district = area;
                    term = term.substring(prefix.length());
                    break;
                }
            }
            var scores = new LinkedHashMap<Place, Integer>();
            scoreTerm(query, district, 0, scores);
            // Some official names include the city itself, e.g. 秦皇岛站. Retain the exact name.
            if (cityless.length() >= 2 && !cityless.equals(query)) scoreTerm(cityless, district, 3, scores);
            if (term.length() >= 2 && !term.equals(cityless)) scoreTerm(term, district, 3, scores);
            scores.forEach((place, score) -> hits.add(new Hit(score, info.city(), place)));
        }

        private void scoreTerm(String term, String district, int prefixPenalty, Map<Place, Integer> scores) {
            String housing = term;
            for (String suffix : List.of("住宅小区","小区")) {
                if (term.endsWith(suffix) && term.length()-suffix.length() >= 2) {
                    housing = term.substring(0,term.length()-suffix.length());
                    break;
                }
            }
            List<Place> candidates = places;
            for (int i=0; i+1<housing.length(); i++) {
                List<Place> indexed = byPair.get(housing.substring(i,i+2));
                if (indexed == null) return;
                if (indexed.size()<candidates.size()) candidates = indexed;
            }
            for (Place place : candidates) {
                if (!district.isEmpty() && !district.equals(place.district)) continue;
                int score = place.score(term,housing);
                if (score != Integer.MAX_VALUE) scores.merge(place, score + prefixPenalty, Math::min);
            }
        }
    }
}
