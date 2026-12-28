import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { http } from "@saas-basics/core-sdk/http";
import { DesktopStudio } from "../../../packages/plugin-real-estate/src/web/acquisition/DesktopStudio";
import { SelectionPage } from "../../../packages/plugin-real-estate/src/web/acquisition/PublicStudio";
import {
  eligible,
  todayPair,
  writeDraft,
  type Page,
  type Room
} from "../../../packages/plugin-real-estate/src/web/acquisition/studio";

vi.mock("@saas-basics/core-sdk/http", () => ({ http: { get: vi.fn(), post: vi.fn() } }));
beforeEach(() => {
  const entries = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key)
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const room: Room = {
  id: 12,
  version: 1,
  project: "江湾",
  label: "3号楼 111",
  area: 83,
  layout: "两室",
  direction: "南",
  district: "滨江",
  price: 2100000,
  verified: "2026-12-26 12:00"
};
const second = { ...room, id: 13, project: "松庭", area: 102, layout: "三室", price: 2400000 };
const work: Page = {
  name: "林顾问",
  intro: "滨江选房",
  store: "store",
  cards: [],
  title: "怎么选",
  body: "看动线",
  changed: false,
  rooms: [
    { ...room, key: "A" },
    { ...second, key: "B" }
  ],
  poll: false,
  votes: {},
  expires: ""
};
function show(page = work) {
  vi.mocked(http.get).mockResolvedValue({ data: { data: page } });
  vi.mocked(http.post).mockResolvedValue({ data: { data: true } });
  render(<SelectionPage token="demo" />);
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("只推荐同片区、有可核实差异且预算接近的一对", () => {
  expect(todayPair([room, { ...second, district: "其他片区" }])).toBeUndefined();
  expect(todayPair([room, { ...second, price: 4200000 }])).toBeUndefined();
  const pair = todayPair([second, room])!;
  expect(pair.note).toContain("19 ㎡");
  expect(pair.note).toContain("30 万");
  const draft = writeDraft(pair.topic.title, pair.rooms);
  expect(draft.article).toContain("松庭");
  expect(draft.script.split("\n")).toHaveLength(4);
  expect(JSON.stringify(draft)).not.toContain(room.label);
});

it("预算按万元输入，面积下限、户型同时生效，缺少面积时不猜", () => {
  expect(eligible(work.rooms, "210", "83", "两室")).toEqual([work.rooms[0]]);
  expect(eligible(work.rooms, "210", "", "三室")).toHaveLength(0);
  expect(eligible([{ ...work.rooms[0], area: null }], "", "70", "")).toHaveLength(0);
});

it("匿名对比和本机订阅不会新增咨询", async () => {
  show();
  fireEvent.click(await screen.findByText(/A\s+江湾/));
  fireEvent.click(screen.getByText(/B\s+松庭/));
  click("对比所选");
  expect(screen.getByText(/最高和最低总价相差/)).toBeTruthy();
  click("本机订阅变化 30 天");
  expect(localStorage.getItem("re-studio:demo:watch")).toContain("2100000");
  click("取消订阅");
  expect(localStorage.getItem("re-studio:demo:watch")).toBeNull();
  expect(vi.mocked(http.post).mock.calls.map((c) => c[0])).toEqual([
    "/public/real-estate/studio/demo/events/open",
    "/public/real-estate/studio/demo/events/compare"
  ]);
});

it("申请有明确许可，撤回后再提交使用新的编号", async () => {
  show();
  fireEvent.click(await screen.findByText(/A\s+江湾/));
  const submit = async () => {
    fireEvent.change(screen.getByLabelText("称呼"), { target: { value: "许女士" } });
    fireEvent.change(screen.getByLabelText("本人手机号"), { target: { value: "13900000009" } });
    fireEvent.change(screen.getByLabelText("方便接听"), { target: { value: "下午" } });
    expect(screen.getByRole("button", { name: "提交帮我选房申请" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    click("提交帮我选房申请");
    await screen.findByText("撤回申请");
  };
  await submit();
  click("撤回申请");
  await waitFor(() => expect(screen.queryByText("撤回申请")).toBeNull());
  await submit();
  const requests = vi
    .mocked(http.post)
    .mock.calls.filter((c) => c[0].endsWith("/inquire"))
    .map((c) => c[1] as { requestKey: string });
  expect(requests[0]).toMatchObject({ slot: "下午", consent: true, choices: "A" });
  expect(requests[1].requestKey).not.toBe(requests[0].requestKey);
});

it("家庭投票没有申请联系、订阅或个人店铺入口", async () => {
  show({ ...work, poll: true });
  await screen.findByText("一起选套合适的房子");
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.queryByText("顾问店铺")).toBeNull();
  expect(screen.queryByText(/本机订阅/)).toBeNull();
  expect(http.post).not.toHaveBeenCalled();
});

it("没有合适的房源仍可请顾问另找，不沿用旧选择", async () => {
  show({ ...work, rooms: [], changed: true, body: "" });
  await screen.findByText("没有合适的，请顾问另找");
  click("没有合适的，请顾问另找");
  expect(screen.getByRole("textbox", { name: "想了解什么" }).hasAttribute("required")).toBe(true);
  expect(screen.getByRole("button", { name: "提交另找房源申请" }).hasAttribute("disabled")).toBe(true);
  expect(http.post).toHaveBeenCalledTimes(1);
});

it("顾问从今日工作打开标准抽屉，切换页签保留已编辑文案", async () => {
  vi.mocked(http.get).mockImplementation(async (url) => {
    const data = url.endsWith("/pending")
      ? 2
      : url.endsWith("/profile")
        ? { name: "林顾问", intro: "滨江选房", active: false, token: "" }
        : url.includes("/inventory")
          ? [room, second]
          : [];
    return { data: { data } };
  });
  render(<DesktopStudio canAi={false} canClaim canPublish openCustomer={vi.fn()} />);
  expect(await screen.findByRole("button", { name: "2 条待接手" })).toBeTruthy();
  click("去创作");
  const drawer = await screen.findByRole("dialog", { name: "顾问获客" });
  expect(drawer.classList.contains("sb-drawer-enter")).toBe(true);
  fireEvent.click(await screen.findByRole("button", { name: "用这两套起稿" }));
  fireEvent.change(screen.getByLabelText("标题"), { target: { value: "我想比较这两套房" } });
  fireEvent.click(screen.getByRole("tab", { name: "我的店铺" }));
  expect(screen.getByRole("tab", { name: "我的店铺" }).getAttribute("aria-selected")).toBe("true");
  fireEvent.click(screen.getByRole("tab", { name: "内容创作" }));
  expect(screen.getByRole("textbox", { name: "标题" })).toHaveProperty("value", "我想比较这两套房");
});
