import { describe, expect, it } from "vitest";
import { CITY_OVERVIEW_ZOOM, cityOverviewBounds, cityViewportCenter } from "../../../../../shared/real-estate/city-viewports";

describe("城市地图视野", () => {
  it.each([
    ["秦皇岛市", 1797595, 119.58936, 39.94104],
    ["北京市", 1816670, 116.39723, 39.9075],
    ["河北省唐山市", 1793346, 118.18319, 39.64381],
    ["浙江省宁波", 1799397, 121.54945, 29.87819],
    ["大连", 1814087, 121.60222, 38.91222],
  ] as const)("可按名称定位%s的市区", (name,geonameId,lng,lat) => {
    expect(cityViewportCenter(name)).toMatchObject({ lng, lat, geonameId, sourceUrl: "https://www.geonames.org/"+geonameId+"/" });
  });

  it("向每个图源传对应坐标，未知地名保持未知", () => {
    expect(cityViewportCenter("唐山","GCJ02")?.lng).toBe(118.189461);
    expect(cityViewportCenter("唐山","BD09")?.lng).toBe(118.195873);
    expect(cityViewportCenter("虚构的测试城市")).toBeNull();
    expect(cityViewportCenter("宁波","UNRECOGNIZED")).toBeNull();
  });

  it("单个远郊楼盘的城市视野同时包含市中心与楼盘", () => {
    const center = cityViewportCenter("秦皇岛市")!;
    const remote = {lng:118.97,lat:40.4};
    const [sw,ne] = cityOverviewBounds(center,[remote])!;
    expect(CITY_OVERVIEW_ZOOM).toBe(12);
    expect(sw.lng).toBeLessThanOrEqual(remote.lng);
    expect(ne.lat).toBeGreaterThanOrEqual(remote.lat);
    expect((sw.lng + ne.lng)/2).toBeCloseTo(center.lng,8);
    expect((sw.lat + ne.lat)/2).toBeCloseTo(center.lat,8);
    expect(cityOverviewBounds(center,[])).toBeNull();
  });
});
