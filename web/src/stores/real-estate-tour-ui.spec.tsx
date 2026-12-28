import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import GuestTour from "../../../packages/plugin-real-estate/src/web/trade-governance/GuestTour";
import { TourTools, type TourAccess } from "../../../packages/plugin-real-estate/src/web/projects/TourWorkspace";
import type { GuestScene } from "../../../shared/real-estate/tour";
import type { ReProjectRow } from "../../../packages/plugin-real-estate/src/api/real-estate";

afterEach(cleanup);

it("顾问可操作讲盘工具，校准和讲盘分析按岗位分开显示", () => {
  const access: TourAccess = {
    project: {} as ReProjectRow,
    units: [],
    canEdit: false,
    canManage: false,
    canTrade: false,
    canVisit: false,
    canMatch: true,
    canRecord: true,
    inspect: vi.fn()
  };
  const change = vi.fn();
  const { rerender } = render(<TourTools active={null} access={access} change={change} />);
  expect(screen.queryByText("沙盘校准")).toBeNull();
  expect(screen.queryByText("讲盘分析")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "客户讲盘" }));
  expect(change).toHaveBeenCalledWith("sales");
  rerender(<TourTools active="sales" access={{ ...access, canManage: true }} change={change} />);
  expect(screen.getByText("讲盘分析")).toBeTruthy();
  expect(screen.queryByText("沙盘校准")).toBeNull();
  rerender(<TourTools active={null} access={{ ...access, canEdit: true }} change={change} />);
  expect(screen.getByText("沙盘校准")).toBeTruthy();
  expect(screen.queryByText("讲盘分析")).toBeNull();
});

it("家庭页仅展示场景内房号并尊重复看反馈范围", () => {
  const onRevisit = vi.fn();
  const scene: GuestScene = {
    projectName: "项目甲",
    unitIds: [3],
    center: { lng: 116, lat: 39 },
    width: 1,
    height: 1,
    nodes: [],
    places: [
      { kind: "SUBWAY", name: "地铁站", point: { lng: 116, lat: 39.002 }, distance: 220, state: "OPEN" },
      { kind: "HOSPITAL", name: "医院", point: { lng: 116.002, lat: 39 }, distance: 190, state: "CHECK" }
    ]
  };
  const units = [3, 5].map((n) => ({
    unitId: n,
    projectName: "项目甲",
    unitLabel: "住户" + n,
    totalPrice: 1,
    currency: "CNY"
  }));
  const { rerender } = render(<GuestTour scenes={[scene]} units={units} revisit={false} />);
  expect(screen.getByText(/住户3/)).toBeTruthy();
  expect(screen.queryByText(/住户5/)).toBeNull();
  expect(screen.queryByText("想再去现场看看")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "医院" }));
  expect(screen.getByText(/项目中心东侧.*190 m.*待核实/)).toBeTruthy();
  rerender(<GuestTour scenes={[scene]} units={units} revisit={false} onRevisit={onRevisit} />);
  fireEvent.click(screen.getByText("想再去现场看看"));
  expect(onRevisit).toHaveBeenCalledTimes(1);
});
