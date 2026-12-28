import { expect, it } from "vitest";
import { buildEstateGeoFootprints, computeSolarPhysics } from "../../../shared/real-estate/amap-3d-sandtable";
import {
  activeTowers,
  emptyTour,
  groupPois,
  labelDistance,
  placeState,
  verifiedGates,
  windowView,
  type Tower,
  type XY
} from "../../../shared/real-estate/tour";
import { parsePlan, routeLabel } from "../../../shared/real-estate/tour-route";

const origin: XY = [116.5, 39.9];
const stop: XY = [116.51, 39.9];
const tower: Tower = {
  code: "2#",
  center: { lng: origin[0], lat: origin[1] },
  width: 28,
  depth: 10,
  storey: 3,
  angle: 0,
  floors: 24
};
const south: Tower = { ...tower, code: "4#", floors: 12, center: { lng: origin[0], lat: origin[1] - 40 / 111320 } };
const station = { id: 1, poiType: "SUBWAY", poiName: "东坝北地铁站F口", distanceMeters: 198 };

it("汇总车站和院区时，保留各出口及独立院区", () => {
  const hospital = { id: 4, poiType: "HOSPITAL", poiName: "某医院(东院区)门诊" };
  const rows = groupPois([
    station,
    { ...station, id: 2, poiName: "东坝北(地铁站)" },
    { ...station, id: 3, poiName: "东坝北地铁站A口" },
    hospital,
    { ...hospital, id: 5, poiName: "某医院东院区服务中心" },
    { ...hospital, id: 6, poiName: "某医院(西院区)门诊" }
  ]);
  expect(rows.map((v) => v.points.length)).toEqual([3, 2, 1]);
  expect(labelDistance(null)).toBe("距离待核");
  expect(labelDistance(0)).toBe("0 m");
  expect(placeState(station, emptyTour())).toBe("CHECK");
});

it("只有明确已开放的出入口才能用作起点", () => {
  const profile = emptyTour();
  const gate = { kind: "GATE" as const, name: "北门", point: tower.center, source: "现场", checked: "2025-01-01" };
  profile.places = [
    { ...gate, state: "CHECK" },
    { ...gate, name: "东门", state: "OPEN" },
    { ...gate, name: "南门", state: "PLANNED" }
  ];
  expect(verifiedGates(profile).map((g) => g.name)).toEqual(["东门"]);
});

it("未建档时不虚构楼栋，档案层数变动后标定数据自动失效", () => {
  expect(buildEstateGeoFootprints(origin).towers).toEqual([]);
  const profile = { ...emptyTour(), towers: [tower] };
  expect(activeTowers(profile, [{ code: "2#", floors: 21 }])).toEqual([]);
  expect(activeTowers(profile, [{ code: "2#" }, { code: "2#" }])).toEqual([]);
  const result = buildEstateGeoFootprints(origin, null, [{ code: "2#", floors: 24 }, { code: "6#" }], profile).towers;
  expect(result[0]).toMatchObject({ verified: true, floors: 24, heightMeters: 72 });
  expect(result[1]).toMatchObject({ verified: false, floors: 0 });
});

it("按窗面和楼层判断冬至正午遮挡，忽略缺失和无效楼层", () => {
  const scene = [tower, south],
    noon = computeSolarPhysics(origin[1], "winter", 12);
  const ground = windowView(scene, "2#", 1, 180);
  expect(ground?.front?.dist).toBeCloseTo(30, 1);
  expect(ground?.exposure(noon)).toBe("4# 遮挡");
  expect(windowView(scene, "2#", 23, 180)?.exposure(noon)).toBe("已标楼栋无遮挡");
  expect(windowView(scene, "2#", 4, 0)?.exposure(noon)).toBe("窗面背光");
  expect(windowView(scene, "1#", 1, 180)).toBeUndefined();
  expect(windowView(scene, "2#", 25, 180)).toBeUndefined();
  expect(windowView(scene, "2#", 1, 180, 1.2)).toBeUndefined();
});

it("逐段采用服务商路线和时长，失败不改用直线距离", () => {
  const path = [
    { lng: 116.5, lat: 39.9 },
    { lng: 116.51, lat: 39.9 }
  ];
  const walk = parsePlan(
    { distance: 283, time: 230, steps: [{ instruction: "直行", path }] },
    "Walking",
    origin,
    stop
  );
  expect(routeLabel(walk)).toBe("步行 · 4 分钟 · 283 m");
  expect(walk.segments).toEqual([[origin, stop]]);
  expect(() => parsePlan(undefined, "Walking", origin, stop)).toThrow();
  expect(() => parsePlan({ distance: 195, time: 0 }, "Walking", origin, stop)).toThrow();
  const transit = parsePlan(
    {
      distance: 9000,
      time: 2020,
      segments: [
        { transit: { lines: [{ name: "地铁1号线", path }] } },
        { transit: { lines: [{ name: "地铁2号线", path }] } }
      ]
    },
    "Transfer",
    origin,
    stop
  );
  expect(transit.changes).toBe(1);
  expect(transit.details).toEqual(["地铁1号线", "地铁2号线"]);
});
