import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { http } from "@saas-basics/core-sdk/http";
import { FullPublicShareView } from "../../../packages/plugin-real-estate/src/web/trade-governance/FullPublicShareView";

vi.mock("@saas-basics/core-sdk/http", async (original) => ({
  ...await original<typeof import("@saas-basics/core-sdk/http")>(),
  http: { get: vi.fn(), post: vi.fn() }
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

it("受邀问答仅发送选中的问题，重核失败时清掉答案与房源", async () => {
  const result = (data: unknown) => ({ data: { data } });
  vi.mocked(http.get).mockResolvedValue(result({
    watermarkText: "测试选房单",
    disclaimerText: "请核实房态",
    units: [{ unitId: 1, projectName: "江岸", unitLabel: "101", totalPrice: 123, currency: "CNY" }]
  }));
  vi.mocked(http.post)
    .mockResolvedValueOnce(result({ answer: "已核验当前清单", citedFacts: ["江岸 101 · CNY 123"], aiSource: "LOCAL_FACTS" }))
    .mockRejectedValueOnce(new Error("已撤回"));
  render(
    <MemoryRouter initialEntries={["/share/PUB-test"]}>
      <Routes>
        <Route path="/share/:token" element={<FullPublicShareView />} />
      </Routes>
    </MemoryRouter>
  );
  expect(screen.queryByText("房源问答")).toBeNull();
  fireEvent.change(screen.getByPlaceholderText("如：8888"), { target: { value: "0123" } });
  fireEvent.click(screen.getByRole("button", { name: "核验查看房源" }));
  const faq = within(await screen.findByRole("region", { name: "房源问答" }));
  expect(faq.queryByRole("textbox")).toBeNull();
  expect(screen.queryByText(/咨询 AI|AI 置业顾问|7×24/)).toBeNull();
  fireEvent.click(faq.getByRole("button", { name: "各套房的总价是多少？" }));
  await faq.findByText("江岸 101 · CNY 123");
  expect(vi.mocked(http.post).mock.calls).toEqual([
    ["/public/real-estate/shares/PUB-test/faq", { phoneLast4: "0123", question: "各套房的总价是多少？" }]
  ]);
  fireEvent.click(faq.getByRole("button", { name: "哪套房总价最低？" }));
  await screen.findByRole("button", { name: "核验查看房源" });
  expect(screen.queryByText("已核验当前清单")).toBeNull();
  expect(screen.queryByText("江岸 101 · CNY 123")).toBeNull();
  expect(screen.queryByText("房源问答")).toBeNull();
});

it("价格失效仍可从原卡撤回，断网重试只提交尾号", async () => {
  vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
  vi.mocked(http.get).mockRejectedValue(new Error("房源已经更新，请联系顾问重新分享"));
  vi.mocked(http.post).mockRejectedValueOnce(new Error("网络不可用，请重试"))
    .mockResolvedValueOnce({ data: { data: { revoked: true } } });
  render(
    <MemoryRouter initialEntries={["/share/PUB-test"]}>
      <Routes>
        <Route path="/share/:token" element={<FullPublicShareView />} />
      </Routes>
    </MemoryRouter>
  );
  const withdraw = () => fireEvent.click(screen.getByRole("button", { name: "撤回本卡补录授权" }));
  withdraw();
  expect(http.post).not.toHaveBeenCalled();
  fireEvent.change(screen.getByPlaceholderText("如：8888"), { target: { value: "0123" } });
  fireEvent.click(screen.getByRole("button", { name: "核验查看房源" }));
  await screen.findByText(/房源已经更新/);
  withdraw();
  expect(http.post).not.toHaveBeenCalled();
  withdraw();
  await screen.findByText("网络不可用，请重试");
  withdraw();
  await screen.findByText(/已撤回本卡的补录授权/);
  const payload = ["/public/real-estate/shares/PUB-test/channel-consent/revoke", { phoneLast4: "0123" }];
  expect(vi.mocked(http.post).mock.calls).toEqual([payload, payload]);
  expect(http.get).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("房源问答")).toBeNull();
});

it("提交遭房态拒绝立即卸载报价和试算，再核验保留本页未提交意见", async () => {
  const result = { data: { data: {
    watermarkText: "受邀预览", disclaimerText: "请核实房态", feedbackScope: "ADVISOR_ONLY",
    units: [{ unitId: 1, projectName: "江岸", unitLabel: "101", totalPrice: 2982000, currency: "CNY" }]
  } } };
  vi.mocked(http.get).mockResolvedValue(result);
  vi.mocked(http.post).mockRejectedValueOnce(Object.assign(new Error("房态或报价已变化"), { response: { status: 400 } }));
  render(<MemoryRouter initialEntries={["/share/PUB-test"]}>
    <Routes><Route path="/share/:token" element={<FullPublicShareView />} /></Routes>
  </MemoryRouter>);
  fireEvent.change(screen.getByPlaceholderText("如：8888"), { target: { value: "2468" } });
  const verify = () => fireEvent.click(screen.getByRole("button", { name: "核验查看房源" }));
  verify();
  const note = await screen.findByPlaceholderText(/喜欢/);
  fireEvent.change(note, { target: { value: "先确认采光" } });
  fireEvent.click(screen.getByRole("button", { name: "提交收藏与选房意见" }));
  expect(await screen.findByLabelText("本页暂存的选房意见")).toHaveProperty("value","先确认采光");
  expect(document.body.textContent).not.toMatch(/298[.]2|2,982,000|2982000|房源问答/);
  expect(screen.queryByRole("button", { name: /试算/ })).toBeNull();
  expect(http.get).toHaveBeenCalledTimes(1);
  verify();
  expect(await screen.findByPlaceholderText(/喜欢/)).toHaveProperty("value","先确认采光");
  expect(http.post).toHaveBeenCalledTimes(1);
});

it("首个回执丢失后浏览器重放被拒，读回原授权，不自动重发反馈", async () => {
  const data = {
    channel: "WECHAT", watermarkText: "核验", disclaimerText: "请核实房态", feedbackScope: "ADVISOR_ONLY",
    units: [{ unitId: 1, projectName: "江岸", unitLabel: "101", totalPrice: 2982000, currency: "CNY" }]
  };
  vi.mocked(http.get).mockResolvedValueOnce({ data: { data } })
    .mockResolvedValueOnce({ data: { data: { ...data, allowChannelFeedback: true } } });
  vi.mocked(http.post).mockRejectedValueOnce({ response: { status: 400, data: { code: "TRANSPORT_REPLAY_DETECTED" } } });
  render(<MemoryRouter initialEntries={["/share/PUB-test"]}>
    <Routes><Route path="/share/:token" element={<FullPublicShareView />} /></Routes>
  </MemoryRouter>);
  fireEvent.change(screen.getByPlaceholderText("如：8888"), { target: { value: "2468" } });
  fireEvent.click(screen.getByRole("button", { name: "核验查看房源" }));
  fireEvent.click(await screen.findByText(/允许顾问将我在微信/));
  fireEvent.click(screen.getByRole("button", { name: "提交收藏与选房意见" }));
  await screen.findByRole("button", { name: "撤回本卡补录授权" });
  expect(http.post).toHaveBeenCalledTimes(1);
  expect(http.get).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("button", { name: "提交收藏与选房意见" })).toBeTruthy();
});
