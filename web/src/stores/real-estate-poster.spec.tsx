import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { FullPublicFloorPlanView } from "../../../packages/plugin-real-estate/src/web/trade-governance/FullPublicFloorPlanView";
import { issueFloorPlanPoster } from "../../../packages/plugin-real-estate/src/api/real-estate-commercial";

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@saas-basics/core-sdk/http", () => ({ http }));
vi.mock("../../../packages/plugin-real-estate/src/api", () =>
  import("../../../packages/plugin-real-estate/src/api/real-estate-commercial")
);
vi.mock("../../../packages/plugin-real-estate/src/web/trade-governance/_shared", () => ({
  errMsg: (error: Error) => error.message
}));

const first = "a".repeat(32);
const second = "b".repeat(32);
const link = (token: string) => `/view/41?posterToken=${token}`;
const plan = (name: string) => ({
  data: { data: { id: 41, projectName: name, layoutName: "A 户型", availableUnitCount: 0, highlights: [] } }
});
function open(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Link to={link(second)}>查看下一张海报</Link>
      <Routes>
        <Route path="/view/:floorPlanId" element={<FullPublicFloorPlanView />} />
      </Routes>
    </MemoryRouter>
  );
}
function fill() {
  fireEvent.change(screen.getByPlaceholderText(/林先生/), { target: { value: "测试顾客" } });
  fireEvent.change(screen.getByPlaceholderText(/手机号/), { target: { value: "13800000001" } });
}
function book() {
  fireEvent.click(screen.getByRole("button", { name: /预约看房/ }));
}
beforeEach(() => {
  http.get.mockReset();
  http.post.mockReset();
});
afterEach(cleanup);

it("only issues a link once the server returns a poster token", async () => {
  http.post.mockResolvedValueOnce({ data: { data: {} } }).mockResolvedValueOnce({ data: { data: { posterToken: first } } });
  await expect(issueFloorPlanPoster(12, 41)).rejects.toThrow();
  await expect(issueFloorPlanPoster(12, 41)).resolves.toMatchObject({ posterToken: first });
  expect(http.post).toHaveBeenCalledWith("/real-estate/projects/12/floor-plans/41/poster");
});

it("binds attribution to the same server token for lookup and inquiry and allows retry without retyping", async () => {
  http.get.mockResolvedValue(plan("甲项目"));
  http.post.mockResolvedValueOnce({ data: { data: { submitted: false, message: "暂未受理" } } })
    .mockResolvedValueOnce({ data: { data: { submitted: true, message: "受理成功" } } });
  open(link(first) + "&advisor=999");
  await screen.findByText("甲项目");
  expect(http.get).toHaveBeenCalledWith("/public/real-estate/floor-plans/41", { params: { posterToken: first } });
  fill();
  book();
  await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
  expect(screen.queryByText("预约已收到")).toBeNull();
  expect(http.post.mock.calls[0][1].posterToken).toBe(first);
  expect(http.post.mock.calls[0][1]).not.toHaveProperty("advisorUserId");
  expect(screen.getByDisplayValue("13800000001")).toBeTruthy();
  book();
  await screen.findByText("预约已收到");
  expect(http.post).toHaveBeenCalledTimes(2);
});

it("does not turn missing evidence or an old advisor parameter into a claim", async () => {
  http.get.mockResolvedValue(plan("旧海报"));
  open("/view/41?advisor=999");
  await screen.findByText("旧海报");
  expect(http.get).toHaveBeenCalledWith("/public/real-estate/floor-plans/41", { params: undefined });
  expect(screen.queryByText(/南北通透|免费专车/)).toBeNull();
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getByText(/户型图待核实/)).toBeTruthy();
});

it("switching the recipient resets previously entered customer information", async () => {
  http.get.mockResolvedValueOnce(plan("甲项目")).mockResolvedValueOnce(plan("乙项目"));
  open(link(first));
  await screen.findByText("甲项目");
  fill();
  fireEvent.click(screen.getByText("查看下一张海报"));
  await screen.findByText("乙项目");
  expect(screen.queryByDisplayValue("测试顾客")).toBeNull();
  expect(screen.queryByDisplayValue("13800000001")).toBeNull();
});

it("ignores a late response for an earlier share of the same floor plan", async () => {
  let resolve!: (data: ReturnType<typeof plan>) => void;
  http.get.mockReturnValueOnce(new Promise((done) => { resolve = done; })).mockResolvedValueOnce(plan("当前海报"));
  open(link(first));
  fireEvent.click(screen.getByText("查看下一张海报"));
  await screen.findByText("当前海报");
  await act(async () => resolve(plan("过期海报")));
  expect(screen.queryByText("过期海报")).toBeNull();
  expect(screen.getByText("当前海报")).toBeTruthy();
});
