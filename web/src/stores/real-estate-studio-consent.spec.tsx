import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { http } from "@saas-basics/core-sdk/http";
import { DesktopStudio } from "../../../packages/plugin-real-estate/src/web/acquisition/DesktopStudio";
import { SelectionPage } from "../../../packages/plugin-real-estate/src/web/acquisition/PublicStudio";
import type { Plan } from "../../../shared/real-estate/selection";

vi.mock("@saas-basics/core-sdk/http", () => ({ http: { get: vi.fn(), post: vi.fn() } }));

const until = new Date(Date.now() + 86400000).toISOString();
const work = {
  title: "选房建议",
  name: "林顾问",
  intro: "",
  cards: [],
  rooms: [],
  poll: false,
  changed: false
};
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const result = (data: unknown) => ({ data: { data } });

beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key)
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("原申请单独选择授权。换个需求后可撤回第一份，停用作品仍可撤回", async () => {
  const key = "9".repeat(32);
  localStorage.setItem("re-studio:work:receipt", JSON.stringify(key));
  let state = "AVAILABLE";
  vi.mocked(http.get).mockResolvedValue(result(work));
  vi.mocked(http.post).mockImplementation(async (url, body) => {
    if (!url.endsWith("/selection-consent")) return result(true);
    const action = (body as { action: string }).action;
    if (action === "GRANT") state = "ACTIVE";
    if (action === "REVOKE") state = "REVOKED";
    return result({ state, expiresAt: until });
  });
  const page = render(<SelectionPage token="work" />);
  const grant = await screen.findByRole("button", { name: "授权本次选盘" });
  expect(grant.hasAttribute("disabled")).toBe(true);
  expect(state).toBe("AVAILABLE");
  fireEvent.click(screen.getByRole("checkbox", { name: /我同意 林顾问 仅按这次需求/ }));
  fireEvent.click(grant);
  await screen.findByRole("button", { name: "撤回选盘授权" });
  expect(vi.mocked(http.post).mock.calls.at(-1)?.[1]).toMatchObject({
    action: "GRANT", requestKey: key, version: "studio-selection-v1", advisor: "林顾问"
  });
  click("另有需求");
  expect(localStorage.getItem("re-studio:work:previous")).toContain(key);
  page.unmount();
  vi.mocked(http.get).mockRejectedValue(new Error("已下架"));
  render(<SelectionPage token="work" />);
  await screen.findByText("已下架");
  fireEvent.click(screen.getByText("管理此前的选盘授权"));
  fireEvent.click(await screen.findByRole("button", { name: "撤回选盘授权" }));
  await waitFor(() => expect(state).toBe("REVOKED"));
  expect(vi.mocked(http.post).mock.calls.at(-1)?.[1]).toEqual({ action: "REVOKE", requestKey: key });
});

function reception() {
  let saved: { plan: Plan; prices: Record<number, number> } | undefined;
  let revoked = false;
  const projects = [{
    id: 9, name: "江湾", district: "东区", city: "苏州", pois: [], towers: [],
    rooms: [{ id: 10, label: "A101", price: 1490000, verified: "2026-12-27T10:00:00", hits: [] },
      { id: 11, label: "A102", price: 1700000, hits: [] }]
  }];
  vi.mocked(http.get).mockImplementation(async (url) => {
    if (url.endsWith("/pending")) return result(0);
    if (url.endsWith("/profile")) return result({ ...work, active: true, token: "public" });
    if (url.endsWith("/inbox")) return result([{
      id: 1, opportunityId: 42, selectionRef: "private", selectionUntil: until,
      state: "CREATED", selectionRevision: saved?.plan.revision || 0,
      name: "客户", purpose: "帮我选房", question: "不得带入档案资料"
    }]);
    if (url.includes("/selection/private")) {
      if (revoked) throw new Error("本次选盘已撤回");
      if (url.endsWith("/revision")) return result(saved?.plan.revision || 0);
      return result({ saved, ceiling: 1600000, expiresAt: until, more: false, projects });
    }
    return result([]);
  });
  vi.mocked(http.post).mockImplementation(async (_url, draft) => {
    const requested = draft as { plan: Plan; prices: Record<number, number> };
    saved = { ...requested, plan: { ...requested.plan, revision: requested.plan.revision + 1 } };
    return result(saved);
  });
  return () => { revoked = true; };
}

it("咨询接待选盘只读授权预算与已核验库存。保存重开后撤回即停止", async () => {
  const revoke = reception();
  render(<DesktopStudio canAi canClaim canPublish openCustomer={vi.fn()} />);
  click("咨询接待");
  fireEvent.click(await screen.findByRole("button", { name: "为本次咨询选盘" }));
  const unit = await screen.findByRole("button", { name: /江湾 · A101/ });
  expect(screen.queryByText(/A102/)).toBeNull();
  expect(screen.queryByText("不得带入档案资料")).toBeNull();
  fireEvent.click(unit);
  click("保存本次选盘方案");
  await screen.findByText(/已保存第 1 版。可从这条咨询/);
  expect(vi.mocked(http.post).mock.calls[0][0]).toBe("/real-estate/studio/selection/private");
  expect(vi.mocked(http.post).mock.calls[0][1]).toMatchObject({
    plan: { revision: 0, shortlist: [10], notes: {}, needs: { budget: 160 } }, prices: { 10: 1490000 }
  });
  click("返回接待");
  fireEvent.click(await screen.findByRole("button", { name: "重开本次选盘" }));
  expect((await screen.findByRole("button", { name: /江湾 · A101/ })).getAttribute("aria-pressed")).toBe("true");
  revoke();
  document.dispatchEvent(new Event("visibilitychange"));
  await screen.findByText("本次选盘已撤回");
  expect(screen.queryByText(/A101/)).toBeNull();
  expect(screen.queryByRole("button", { name: "保存本次选盘方案" })).toBeNull();
  expect(vi.mocked(http.get).mock.calls.some(([url]) => url.includes("/opportunities"))).toBe(false);
});

it("无选盘能力时隐藏入口，离线中止使用并在重试后重新核权", async () => {
  reception();
  const viewer = render(<DesktopStudio canAi={false} canClaim canPublish openCustomer={vi.fn()} />);
  click("咨询接待");
  await screen.findByText("不得带入档案资料");
  expect(screen.queryByText("为本次咨询选盘")).toBeNull();
  viewer.unmount();
  render(<DesktopStudio canAi canClaim canPublish openCustomer={vi.fn()} />);
  click("咨询接待");
  fireEvent.click(await screen.findByRole("button", { name: "为本次咨询选盘" }));
  await screen.findByRole("button", { name: /江湾 · A101/ });
  fireEvent(window, new Event("offline"));
  await screen.findByText(/已离线/);
  expect(screen.queryByText(/A101/)).toBeNull();
  click("重新核对");
  await screen.findByRole("button", { name: /江湾 · A101/ });
  expect(vi.mocked(http.get).mock.calls.filter(([url]) => url.includes("/selection/private?"))).toHaveLength(2);
});
