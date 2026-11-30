package com.saasbasics.platform.modules.real_estate;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.real_estate.controller.RealEstateOpenPlaceDataController;
import com.saasbasics.platform.modules.real_estate.service.RegionalOsmPlaceIndex;
import java.io.IOException;
import java.time.Instant;
import java.util.zip.GZIPInputStream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

class RegionalOsmPlaceIndexTest {
    private static RegionalOsmPlaceIndex index;

    @BeforeAll
    static void loadPublishedData() throws IOException {
        index = new RegionalOsmPlaceIndex(new ObjectMapper(), "");
    }

    @Test
    void scopesHousingToTheActualDistrictAndPreservesMissingAddress() {
        var matches = index.search("河北省秦皇岛市海港区玉带湾小区", "秦皇岛", 10);
        assertThat(matches).hasSize(1);
        var place = matches.get(0);
        assertThat(place.name()).isEqualTo("玉带湾");
        assertThat(place.district()).isEqualTo("海港区");
        assertThat(place.address()).isEmpty();
        assertThat(place.placeType()).isEqualTo("住宅区");
        assertThat(place.positionPrecision()).isEqualTo("地物范围内参考点");
        assertThat(place.coordSystem()).isEqualTo("WGS84");
        assertThat(place.wgs84Lng()).isEqualByComparingTo("119.5545092");
        assertThat(place.wgs84Lat()).isEqualByComparingTo("39.9518379");
        assertThat(place.gcj02Lng()).isNotEqualByComparingTo(place.wgs84Lng());
        assertThat(place.source()).isEqualTo("OSM_REGIONAL");
        assertThat(place.sourceUrl()).isEqualTo("https://www.openstreetmap.org/way/957169040");
        assertThat(index.search("玉带湾", "海港区", 1)).containsExactly(place);
        assertThat(index.search("玉带湾", "", 2)).containsExactly(place);
        assertThat(index.search("玉带湾", "Qinhuangdao", 2)).containsExactly(place);
        assertThat(index.search("海港区玉带湾", "北戴河区", 3)).isEmpty();
        assertThat(index.search("玉带湾", "唐山市", 3)).isEmpty();
        assertThat(index.covers("唐山市")).isFalse();
    }

    @Test
    void ranksExactGeographicalNamesAndKeepsDifferentTypesAndCounties() {
        assertThat(index.search("秦皇岛站", "秦皇岛市", 1).get(0).name()).isEqualTo("秦皇岛站");
        assertThat(index.search("秦皇岛市第一医院", "秦皇岛市", 1).get(0).positionPrecision()).isEqualTo("地物点位");
        assertThat(index.search("海阳路", "秦皇岛市", 1).get(0).positionPrecision()).isEqualTo("线段参考点");
        assertThat(index.search("鸽子窝公园", "北戴河区", 1).get(0).district()).isEqualTo("北戴河区");
        assertThat(index.search("山海关站", "秦皇岛市山海关区", 1).get(0).district()).isEqualTo("山海关区");
        assertThat(index.search("橡树湾", "全国", 1).get(0).placeType()).isEqualTo("住宅区");
        assertThat(index.search("滨河湾", "秦皇岛", 1).get(0).sourceUrl()).endsWith("/way/957043936");
        assertThat(index.search("不存在的试验小区", "秦皇岛市", 5)).isEmpty();
        assertThat(index.search("海", "秦皇岛市", 2)).hasSize(2);
        assertThat(index.search("", "秦皇岛市", 2)).isEmpty();
    }

    @Test
    void publishesTheLoadedGeographicalDatasetAndItsSourceUnderTheSameLicense() throws IOException {
        var controller = new RealEstateOpenPlaceDataController(index);
        var dataset = index.datasets().stream().filter(d -> d.relationId() == 2989562L).findFirst().orElseThrow();
        assertThat(dataset.districts()).containsExactlyInAnyOrder("海港区", "山海关区", "北戴河区", "抚宁区", "昌黎县", "卢龙县", "青龙满族自治县");
        assertThat(dataset.places()).isGreaterThan(8000);
        assertThat(dataset.licenseUrl()).isEqualTo("https://opendatacommons.org/licenses/odbl/1-0/");
        assertThat(controller.download(999L).getStatusCode().value()).isEqualTo(404);
        var download = controller.download(dataset.relationId());
        assertThat(download.getStatusCode().value()).isEqualTo(200);
        assertThat(download.getHeaders().getContentType().toString()).isEqualTo("application/gzip");
        try (var stream = new GZIPInputStream(download.getBody().getInputStream())) {
            var root = new ObjectMapper().readTree(stream);
            assertThat(root.path("places").size()).isEqualTo(dataset.places());
            assertThat(Instant.parse(root.path("asOf").asText())).isEqualTo(dataset.asOf());
            assertThat(root.path("coordinateSystem").asText()).isEqualTo("WGS84");
            assertThat(root.path("sourceSha256").asText()).isEqualTo(dataset.sourceSha256());
            assertThat(root.path("license").asText()).isEqualTo("ODbL-1.0");
        }
    }
}
