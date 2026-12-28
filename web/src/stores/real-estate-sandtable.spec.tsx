import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { listReProjectPois, type ReProjectPoiRow } from "../../../packages/plugin-real-estate/src/api/real-estate";
import { ReAmap3DSandtable } from "../../../packages/plugin-real-estate/src/web/projects/ReAmap3DSandtable";
import { createAmap3DSandtable } from "../../../shared/real-estate/amap-3d-sandtable";

vi.mock("../../../packages/plugin-real-estate/src/api/real-estate", () => ({ listReProjectPois: vi.fn() }));
vi.mock("../../../shared/real-estate/amap-3d-sandtable", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../../shared/real-estate/amap-3d-sandtable")>(),
  createAmap3DSandtable: vi.fn(() => ({
    setLayerMode: vi.fn(), setSunSimulation: vi.fn(), updateData: vi.fn(),
    focusPoi: vi.fn(), resize: vi.fn(), destroy: vi.fn()
  }))
}));

const read = vi.mocked(listReProjectPois);
const station: ReProjectPoiRow = {
  id: 11, projectId: 7, poiType: "SUBWAY", poiName: "地铁站北口", distanceMeters: 198,
  longitude: 116.55, latitude: 39.97, coordSystem: "GCJ02",
  wgs84Lng: 116.544, wgs84Lat: 39.969, gcj02Lng: 116.55, gcj02Lat: 39.97,
  verifyStatus: "VERIFIED", revision: "1", adverseFlag: false
};
const view = (refresh: number) => (
  <ReAmap3DSandtable
    projectId={7}
    projectName="测试项目"
    centerGcj02={[116.55, 39.97]}
    mapConfig={{ mapProvider: "AMAP", mapJsKey: "test" }}
    poiRefreshKey={refresh}
  />
);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  read.mockReset();
});

it("刷新同一项目时更新配套和选中地点的距离，不重建地图", async () => {
  read.mockResolvedValueOnce([]).mockResolvedValueOnce([station])
    .mockResolvedValueOnce([{ ...station, distanceMeters: 210 }]);
  const { rerender } = render(view(0));
  await screen.findByText(/已联动 0 处/);
  rerender(view(1));
  fireEvent.click(await screen.findByRole("button", { name: "地铁站北口 · 198m" }));
  expect(screen.getByText(/距项目中心直线约 198 米/)).toBeTruthy();
  rerender(view(2));
  await screen.findByText(/距项目中心直线约 210 米/);
  expect(createAmap3DSandtable).toHaveBeenCalledTimes(1);
});

it("刷新失败时保留上次的配套，只有成功读取空列表才显示 0 处", async () => {
  read.mockResolvedValueOnce([station]).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([]);
  const { rerender } = render(view(0));
  await screen.findByText(/已联动 1 处/);
  rerender(view(1));
  await screen.findByRole("alert");
  expect(screen.getByText("地铁 (1)")).toBeTruthy();
  expect(screen.queryByText(/已联动 0 处/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "重试" }));
  await screen.findByText(/已联动 0 处/);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("延迟返回的旧请求不能清空新一轮刷新得到的配套", async () => {
  let resolveOld!: (rows: ReProjectPoiRow[]) => void;
  read.mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve; })).mockResolvedValueOnce([station]);
  const { rerender } = render(view(0));
  rerender(view(1));
  await screen.findByText(/已联动 1 处/);
  expect(read.mock.calls[0][1]?.aborted).toBe(true);
  await act(async () => { resolveOld([]); });
  expect(screen.getByText("地铁 (1)")).toBeTruthy();
});
