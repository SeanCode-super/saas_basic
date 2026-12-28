import { webcrypto } from "node:crypto";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { PublicShareIssuer, type ShareIssued, type ShareIssueRequest } from "../../../shared/real-estate/public-share";
import { RealEstateV13Panel } from "../../../packages/plugin-real-estate/src/web/trade-governance/RealEstateV13Panel";
import { MatchSection } from "../../../packages/plugin-real-estate/src/web/trade-governance/MatchSection";
import { useTradeGovernanceStore } from "../../../packages/plugin-real-estate/src/web/trade-governance/_shared";

const api = vi.hoisted(() => ({ send: vi.fn(), revoke: vi.fn(), canShare: true }));
vi.mock("../../../packages/plugin-real-estate/src/api", () => ({
  createPublicReShare: api.send,
  revokeReShareGrant: api.revoke,
  listReAutoRecommendations: async () => [],
  listReShareGrants: async () => [],
  listReMatchRejections: async () => [],
  getRePurchaseSituation: async () => null,
  matchReAiUnits: async () => ({ candidates: [{ projectName: "甲", unit: room, matchReason: "面积符合" }] })
}));
vi.mock("../../../packages/plugin-real-estate/src/web/trade-governance/_shared", async (original) => ({
  ...await original<object>(),
  useCurrentAuth: () => ({
    user: { userId: 4, tenantId: 1 },
    menus: [],
    hasPermission: (code: string) => code.endsWith(":query") || (code.endsWith(":share") && api.canShare)
  })
}));

const room = { id: 11, projectId: 9, buildingCode: "A", unitLabel: "A101", totalPrice: 1300000,
  productType: "HOME", unitStatus: "AVAILABLE", externalConflictFlag: false, version: 1 };
const draft = { opportunityId: 7, unitIds: [room.id], recipientPhoneLast4: "0752", includeTour: true };
const receipt: ShareIssued = { id: 18, opportunityId: 7, unitIds: [room.id], shareToken: "PUB-tested",
  expiresAt: "2099-06-01T12:00:00", revoked: false };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  sessionStorage.clear();
  api.canShare = true;
  useTradeGovernanceStore.setState(useTradeGovernanceStore.getInitialState());
});

it("回执丢失并刷新后保留请求号与到期时间，按身份和内容区分，确认后可再发", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const sent: ShareIssueRequest[] = [];
  const post = async (body: ShareIssueRequest) => {
    sent.push(body);
    if (sent.length < 4) throw new Error("回执丢失");
    return receipt;
  };
  await expect(new PublicShareIssuer().submit("author-A", draft, post, 14)).rejects.toThrow();
  expect(sessionStorage.length).toBe(1);
  const key = sessionStorage.key(0)!;
  expect(key).toMatch(/^re:issue:[a-f0-9]{64}$/);
  expect(Object.keys(JSON.parse(sessionStorage.getItem(key)!)).sort()).toEqual(["expiresAt", "requestId", "until"]);
  await expect(new PublicShareIssuer().submit("author-B", draft, post, 14)).rejects.toThrow();
  await expect(new PublicShareIssuer().submit("author-A", { ...draft, includeTour: false }, post, 14)).rejects.toThrow();
  expect(new Set(sent.map(row => row.requestId)).size).toBe(3);
  const browser = new PublicShareIssuer();
  expect(await browser.submit("author-A", draft, post, 14)).toEqual(receipt);
  expect(sent[3]).toEqual(sent[0]);
  expect(sessionStorage.getItem(key)).toBeNull();
  await browser.submit("author-A", draft, post, 14);
  expect(sent[4].requestId).not.toBe(sent[0].requestId);
});

it("禁用浏览器存储仍可原表单重试，拒绝缺失、已撤回、过期与错客户房号的回执", async () => {
  vi.stubGlobal("sessionStorage", undefined);
  const issuer = new PublicShareIssuer();
  const post = vi.fn();
  for (const invalid of [null, { ...receipt, shareToken: "" }, { ...receipt, opportunityId: 8 },
    { ...receipt, revoked: true }, { ...receipt, expiresAt: "2001-01-01" }, { ...receipt, unitIds: [2] }]) {
    post.mockResolvedValueOnce(invalid);
    await expect(issuer.submit("A", draft, post)).rejects.toThrow("回执");
  }
  post.mockResolvedValueOnce(receipt);
  await issuer.submit("A", draft, post);
  expect(new Set(post.mock.calls.map(([body]) => body.requestId)).size).toBe(1);
});

it("双击只提交一次，切换客户后不显示迟到的链接，失去发卡权后隐藏输入和操作", async () => {
  let finish!: (value: ShareIssued) => void;
  api.send.mockImplementationOnce(() => new Promise<ShareIssued>(resolve => { finish = resolve; }));
  const panel = (id: number) => <MemoryRouter><RealEstateV13Panel mode="match" defaultOpportunityId={id}
    units={[room]} opportunities={[]} orders={[]} ledgers={[]} /></MemoryRouter>;
  const { rerender } = render(panel(7));
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.change(screen.getByPlaceholderText(/受邀人手机/), { target: { value: "0752" } });
  const send = screen.getByText("生成外客选房分享链接");
  fireEvent.click(send);
  fireEvent.click(send);
  await waitFor(() => expect(api.send).toHaveBeenCalledTimes(1));
  rerender(panel(8));
  await act(async () => finish(receipt));
  expect(screen.queryByText(/预览当前外客链接/)).toBeNull();
  expect((screen.getByPlaceholderText(/受邀人手机/) as HTMLInputElement).value).toBe("");
  api.canShare = false;
  rerender(panel(8));
  expect(screen.queryByPlaceholderText(/受邀人手机/)).toBeNull();
  expect(screen.queryByText("生成外客选房分享链接")).toBeNull();
});

it("家庭选房单从预览重试到撤回重发沿用同一组房号，失败和修改时隐藏旧链接", async () => {
  api.send.mockRejectedValueOnce(new Error("回执丢失")).mockResolvedValueOnce(receipt)
    .mockResolvedValueOnce({ ...receipt, id: 19, shareToken: "PUB-new" });
  api.revoke.mockResolvedValue({ revoked: true });
  useTradeGovernanceStore.setState({
    selectedOpportunityId: 7, ensureOpportunities: async () => [], ensureProjects: async () => []
  });
  render(<MemoryRouter initialEntries={["/apps/real_estate/matching/shares"]}><MatchSection /></MemoryRouter>);
  fireEvent.click(await screen.findByLabelText("选择 A101"));
  fireEvent.change(screen.getByPlaceholderText("受邀人手机末4位"), { target: { value: "0752" } });
  fireEvent.click(screen.getByText("预览并生成分享链接"));
  const send = await screen.findByText("确认生成外客链接");
  fireEvent.click(send);
  await waitFor(() => expect(api.send).toHaveBeenCalledTimes(1));
  expect(screen.queryByText("复制最新链接")).toBeNull();
  fireEvent.click(send);
  await screen.findByText("复制最新链接");
  expect(api.send.mock.calls[0]).toEqual(api.send.mock.calls[1]);
  fireEvent.click(screen.getByText("撤回"));
  fireEvent.click(await screen.findByRole("button", { name: "确认" }));
  await screen.findByText("已撤回");
  expect(screen.queryByText("复制最新链接")).toBeNull();
  expect(screen.queryByText("复制")).toBeNull();
  fireEvent.click(screen.getByText("预览并生成分享链接"));
  fireEvent.click(await screen.findByText("确认生成外客链接"));
  await screen.findByText("复制最新链接");
  expect(api.send.mock.calls[2][0].requestId).not.toBe(api.send.mock.calls[0][0].requestId);
  fireEvent.change(screen.getByPlaceholderText("受邀人手机末4位"), { target: { value: "1129" } });
  expect(screen.queryByText("复制最新链接")).toBeNull();
});
