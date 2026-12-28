import { dailyQueueDateNote, refreshOnNewDay } from "../../../shared/real-estate/daily-queue";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { ReAdvisorAiWorkbenchCard } from "../../../packages/plugin-real-estate/src/web/workbench/ReAdvisorAiWorkbenchCard";
import { getAdvisorDailyActions } from "../../../packages/plugin-real-estate/src/api";
import type { DailyActionQueueResponse } from "../../../shared/real-estate/daily-queue";

vi.mock("../../../packages/plugin-real-estate/src/api", () => ({ getAdvisorDailyActions: vi.fn() }));
vi.mock("../../../packages/plugin-real-estate/src/web/workbench/_workbenchHelpers", () => ({ useWorkbenchDataStore: () => ({}) }));
vi.mock("../../../packages/plugin-real-estate/src/web/workbench/ReAdvisorAiToolkitDrawer", () => ({ ReAdvisorAiToolkitDrawer: () => null }));

const sample: DailyActionQueueResponse = {
  dateLabel: "12月25日", totalActiveCustomers: 6, headlineSummary: "今日重点 6 组",
  total: 6, page: 1, pages: 2,
  advisors: [{ ownerUserId: 6, ownerUserName: "顾问甲", count: 6, overdue: 2, reasons: { "家人意见不同": 3 } }],
  items: [{ rank: 1, opportunityId: 32, customerName: "客户甲", ownerUserId: 6,
    ownerUserName: "顾问甲", urgencyCode: "OVERDUE", urgencyLabel: "回访已到期",
    whyNow: "家人意见不同", actionGoal: "核对偏好", action: "FOLLOW" }]
};
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("按部门和顾问切换，翻页保留筛选，辅导指向所选顾问", async () => {
  vi.mocked(getAdvisorDailyActions).mockResolvedValue(sample);
  const coach = vi.fn();
  const open = vi.fn();
  render(<MemoryRouter><ReAdvisorAiWorkbenchCard team deptId={9} onCoach={coach} onOpenCustomer={open}/></MemoryRouter>);
  fireEvent.click(await screen.findByText("顾问甲 · 6 组 · 逾期 2"));
  await screen.findByText("家人意见不同 3 组");
  fireEvent.click(screen.getByText("安排辅导"));
  expect(coach).toHaveBeenCalledWith(sample.items[0]);
  fireEvent.click(screen.getByText("看档案"));
  expect(open).toHaveBeenCalledWith(32);
  fireEvent.click(screen.getByText("下一页"));
  await screen.findByText("顾问甲 · 6 组 · 逾期 2");
  expect(getAdvisorDailyActions).toHaveBeenLastCalledWith({team:true,deptId:9,ownerId:6,page:2});
});

it("错误状态不显示为空名单，重试后可记录跟进", async () => {
  vi.mocked(getAdvisorDailyActions).mockRejectedValueOnce(new Error()).mockResolvedValue(sample);
  const follow = vi.fn();
  render(<MemoryRouter><ReAdvisorAiWorkbenchCard onFollow={follow}/></MemoryRouter>);
  await screen.findByRole("alert");
  fireEvent.click(screen.getByText("刷新"));
  fireEvent.click(await screen.findByText("记跟进"));
  expect(follow).toHaveBeenCalledWith(32);
  expect(screen.queryByText(/胜率|复制问句/)).toBeNull();
});

it("跨日自动更新，离开后停止刷新", () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59));
    const refresh = vi.fn();
    const cancel = refreshOnNewDay(refresh);
    vi.advanceTimersByTime(2100);
    expect(refresh).toHaveBeenCalledTimes(1);
    cancel();
    vi.advanceTimersByTime(86400000);
    expect(refresh).toHaveBeenCalledTimes(1);
  } finally { vi.useRealTimers(); }
});

it("团队显示待约复看总数与已核实房号", async () => {
  vi.mocked(getAdvisorDailyActions).mockResolvedValue({
    ...sample, advisors: [{ ...sample.advisors[0], pendingRevisits: 2 }],
    items: [{ ...sample.items[0], signal: {
      receivedAt: "2026-12-25T14:36:00.127369", revisit: true, revisitRooms: ["春江里 301"],
      favorites: [], excluded: [], conflicts: [], hasNote: true
    } }]
  });
  render(<MemoryRouter><ReAdvisorAiWorkbenchCard team /></MemoryRouter>);
  expect(await screen.findByText(/待约复看 2/)).toBeTruthy();
  expect(screen.getByText("12-25 14:36 收到反馈 · 想复看 春江里 301 · 有留言")).toBeTruthy();
});

it("复盘保留顾问范围，切换栏目回到第一页，暂停客户仅可查看", async () => {
  const api = vi.mocked(getAdvisorDailyActions);
  api.mockResolvedValue({...sample, reviewCounts:[6,1,2],items:[{...sample.items[0],action:"STOP"}]});
  render(<MemoryRouter><ReAdvisorAiWorkbenchCard team deptId={9} onCoach={vi.fn()}/></MemoryRouter>);
  fireEvent.click(await screen.findByText("顾问甲 · 6 组 · 逾期 2"));
  fireEvent.click(screen.getByText("晚间复盘"));
  fireEvent.click(await screen.findByText("下一页"));
  fireEvent.click(await screen.findByRole("button",{name:"明日约定，2组客户"}));
  await screen.findByText("看档案");
  expect(api).toHaveBeenLastCalledWith({team:true,deptId:9,ownerId:6,page:1,review:2});
  expect(screen.queryByText("安排辅导")).toBeNull();
  fireEvent.click(screen.getByText("晨会重点"));
  await screen.findByText("看档案");
  expect(api).toHaveBeenLastCalledWith({team:true,deptId:9,ownerId:6,page:1});
});

it("承诺逐项展示，处理后重新读取今日工作", async () => {
  const item = {...sample.items[0], promiseLines:["待答复 10:00 · 车位","待答复 11:00 · 采光"]};
  vi.mocked(getAdvisorDailyActions).mockResolvedValueOnce({...sample, items:[item]}).mockResolvedValueOnce(sample);
  const open = vi.fn();
  render(<MemoryRouter><ReAdvisorAiWorkbenchCard onOpenCustomer={open}/></MemoryRouter>);
  await screen.findByText(/10:00 · 车位/);
  expect(screen.getByText(/11:00 · 采光/)).toBeTruthy();
  fireEvent.click(screen.getByText("查看承诺"));
  expect(open).toHaveBeenCalledWith(32);
  fireEvent(window, new CustomEvent("re-customer-promises-changed"));
  await screen.findByText("看档案");
  expect(screen.queryByText(/10:00 · 车位/)).toBeNull();
});


it("业务日和设备日不同时解释跨日口径，不改约看日期", () => {
  const local = new Date(2027, 0, 1, 0, 5);
  expect(dailyQueueDateNote("12月31日", local)).toBe("跟进按业务日 12月31日 统计，设备日期为 01月01日。");
  expect(dailyQueueDateNote("01月01日", local)).toBe("");
  expect(dailyQueueDateNote("今日", local)).toBe("");
});
