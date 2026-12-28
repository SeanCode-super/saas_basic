import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { TeamProgress } from "../../../packages/plugin-real-estate/src/web/selection/TeamProgress";
import { Practice } from "../../../packages/plugin-real-estate/src/web/selection/Practice";

afterEach(cleanup);

const route = "/selection/team-progress";
const opportunity = {
  id: "185", title: "四口之家改善", owner: "2", advisor: "吴顾问", version: 3, stage: "CONTACTED",
  outcome: "OPEN", obstacle: "通勤超时", nextStep: "现场确认线路", waiting: 0, overdue: 1, promises: 1,
  due: "2026-07-28T10:19:00", lastContact: "2026-07-25T12:15:00", lastVisit: "2026-07-21T09:00:00"
};
const data = {
  leader: true, viewer: 1, recipients: [{ id: "2", name: "吴顾问" }, { id: 3, name: "何顾问" }],
  rows: [opportunity], projects: [{ id: 72, name: "西山名庭" }],
  totals: { openCount: 1, overdue: 1, awaiting: 0, signedCount: 0, lostCount: 0, unverified: 0, verified: 0 },
  page: 1, more: false
};
const actions = (call: unknown, canSave = true) =>
  ({ call, canSave, customer: vi.fn() }) as unknown as ComponentProps<typeof TeamProgress>["a"];

it("does not infer eligibility from the team title or cached data when the capability is missing", async () => {
  const review = { team: true, pipeline: [], advisors: [], methods: [], losses: [], content: [], help: [] };
  const load = vi.fn(async () => review);
  const page = render(<Practice a={actions(load)} />);
  await screen.findByText("团队经营复盘");
  expect(screen.queryByText("刷新进展")).toBeNull();
  expect(load).toHaveBeenCalledTimes(1);
  const readOnly = vi.fn(async () => ({ ...review, teamProgress: true }));
  page.rerender(<Practice a={actions(readOnly, false)} />);
  await screen.findByText("团队经营复盘");
  expect(screen.queryByText("刷新进展")).toBeNull();
  expect(readOnly).toHaveBeenCalledTimes(1);
});

it("retries a lost acknowledgement with the same key, reads back assignment and removes the old scope", async () => {
  let attempts = 0;
  const api = vi.fn(async (_url: string, body?: Record<string, unknown>) => {
    if (!body) return attempts < 2 ? data : { ...data, rows: [{ ...opportunity, owner: 3, advisor: "何顾问", waiting: 1 }] };
    if (++attempts === 1) throw new Error("网络中断");
    return { kind: "ASSIGN", plans: 2, visits: 1, invitations: 1, cards: 1 };
  });
  const a = actions(api);
  const page = render(<TeamProgress a={a} />);
  await screen.findByText(/卡点 通勤超时/);
  expect(screen.getByText(/有效跟进/).textContent).toContain("2026-07-21 09:00");
  expect(api).toHaveBeenCalledWith(route + "?view=OPEN&page=1");
  fireEvent.click(screen.getByText("查看客户"));
  expect(a.customer).toHaveBeenCalledWith(185);
  fireEvent.click(screen.getByText("分派客户"));
  expect(screen.queryByRole("option", { name: "吴顾问" })).toBeNull();
  fireEvent.change(screen.getByLabelText("接手顾问"), { target: { value: "3" } });
  fireEvent.change(screen.getByLabelText("分派客户说明"), { target: { value: "接手周末看房" } });
  fireEvent.click(screen.getByText("确认分派客户"));
  await screen.findByText("网络中断");
  fireEvent.click(screen.getByText("确认分派客户"));
  await screen.findByText("何顾问");
  expect(screen.getByRole("status").textContent).toContain("交接 2 项待办、1 场带看、1 份邀约");
  const writes = api.mock.calls.flatMap(([, body]) => body ? [body] : []);
  expect(writes).toHaveLength(2);
  expect(writes[0]).toMatchObject({ opportunity: "185", target: "3", kind: "ASSIGN", version: 3 });
  expect(writes[0]?.key).toMatch(/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/);
  expect(writes[1]).toEqual(writes[0]);
  page.rerender(<TeamProgress a={actions(async () => { throw new Error("成员已移出"); })} />);
  expect(page.container.textContent).not.toMatch(/四口之家|何顾问|已交接/);
  await screen.findByRole("alert");
  expect(screen.getByText("重新加载")).toBeTruthy();
});

it("binds the incoming report to the exact handover and never offers dispatch to a team advisor", async () => {
  const api = vi.fn(async (_url: string, body?: unknown) => body ? { kind: "REPLY" } : {
    ...data, leader: false, viewer: 2, rows: [{ ...opportunity, waiting: 1, eventId: 67, action: "HANDOVER" }]
  });
  render(<TeamProgress a={actions(api)} />);
  await screen.findByText("离职交接");
  expect(screen.queryByText("分派客户")).toBeNull();
  expect(screen.queryByText("约定回报")).toBeNull();
  expect(screen.queryByText("登记外部签约")).toBeNull();
  fireEvent.click(screen.getByText("回报进展"));
  fireEvent.change(screen.getByLabelText("回报进展说明"), { target: { value: "已查阅预约" } });
  fireEvent.click(screen.getByText("确认回报进展"));
  await screen.findByText(/已回报/);
  expect(api).toHaveBeenCalledWith(route, expect.objectContaining({ kind: "REPLY", target: "2", parent: 67 }));
});

it("separates channel proofs from platform orders, including review and withdrawal", async () => {
  const pending = { ...opportunity, outcome: "UNVERIFIED", proofState: "SUBMIT", evidenceId: 57,
    reference: "EX-731", signedOn: "2026-07-08", project: "西山名庭" };
  const owner = vi.fn(async (url: string, body?: unknown) => body ? "SUBMIT" : {
    ...data, leader: false, viewer: 2, rows: [url.includes("UNVERIFIED") ? pending : opportunity]
  });
  const page = render(<TeamProgress a={actions(owner)} />);
  fireEvent.click(await screen.findByText("登记外部签约"));
  fireEvent.change(screen.getByLabelText("签约项目"), { target: { value: "72" } });
  fireEvent.change(screen.getByLabelText("凭据索引"), { target: { value: "EX-731" } });
  fireEvent.change(screen.getByLabelText("签约日期"), { target: { value: "2026-07-08" } });
  fireEvent.change(screen.getByLabelText("登记外部签约说明"), { target: { value: "门店回执可查" } });
  fireEvent.click(screen.getByText("确认登记外部签约"));
  await screen.findByText("撤回登记");
  expect(owner).toHaveBeenCalledWith(route + "/evidence", expect.objectContaining({
    kind: "SUBMIT", project: "72", reference: "EX-731", signedOn: "2026-07-08"
  }));
  expect(screen.queryByText("通过核实")).toBeNull();
  const leader = vi.fn(async (url: string, body?: unknown) => body ? "VERIFIED" : {
    ...data, rows: [url.includes("EXTERNAL") ? { ...pending, outcome: "EXTERNAL", proofState: "VERIFIED" } : pending]
  });
  page.rerender(<TeamProgress a={actions(leader)} />);
  fireEvent.click(await screen.findByText("通过核实"));
  fireEvent.change(screen.getByLabelText("通过核实说明"), { target: { value: "联系渠道复核" } });
  fireEvent.click(screen.getByText("确认通过核实"));
  await screen.findByText("撤销核实");
  expect(leader).toHaveBeenCalledWith(route + "/evidence", expect.objectContaining({ kind: "VERIFIED", parent: 57 }));
  expect(screen.getByText("平台签约 0")).toBeTruthy();
  expect(screen.queryByText("分派客户")).toBeNull();
});

it("recovers from failed reads and renders an empty scope without stale appointments", async () => {
  const call = vi.fn().mockRejectedValueOnce(new Error("读回失败")).mockResolvedValue({ ...data, rows: [] });
  render(<TeamProgress a={actions(call)} />);
  fireEvent.click(await screen.findByText("重新加载"));
  await waitFor(() => expect(screen.getByText("当前范围暂无客户。")).toBeTruthy());
  expect(screen.queryByText("分派客户")).toBeNull();
});

it("opens the exact assigned report from the calendar and gracefully handles a stale task", async () => {
  const api = vi.fn(async (url: string, body?: unknown) => body ? { kind: "REPLY" } : {
    ...data, leader: false, viewer: 2, rows: url.includes("opportunity=185") ?
      [{ ...opportunity, waiting: 1, eventId: 95, action: "DIRECT" }] : [{ ...opportunity, waiting: 0 }]
  });
  const view = render(<TeamProgress a={{ ...actions(api), panel: "practice", initialId: 185 }} />);
  await screen.findByLabelText("回报进展说明");
  expect(api).toHaveBeenCalledWith(route + "?view=AWAITING&page=1&opportunity=185");
  fireEvent.change(screen.getByLabelText("回报进展说明"), { target: { value: "已按约确认" } });
  fireEvent.click(screen.getByText("确认回报进展"));
  await screen.findByText(/已回报/);
  expect(api).toHaveBeenCalledWith(route, expect.objectContaining({ kind: "REPLY", parent: 95 }));
  await screen.findByText("推进中 1");
  view.unmount();
  const old = vi.fn(async () => ({ ...data, rows: [] }));
  render(<TeamProgress a={{ ...actions(old), panel: "practice", initialId: 185 }} />);
  await screen.findByText("这条日程已处理或不再由你负责。");
  expect(screen.queryByLabelText("回报进展说明")).toBeNull();
});
