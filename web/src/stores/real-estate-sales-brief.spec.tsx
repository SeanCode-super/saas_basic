import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SalesBriefCard } from "../../../packages/plugin-real-estate/src/web/customers/SalesBriefCard";
import { saveCustomerPromise, createReComparison, revokeReShareGrant, loadSalesBrief } from "../../../packages/plugin-real-estate/src/api/real-estate";
import { comparisonRequest, briefView, type SalesBrief } from "../../../shared/real-estate/sales-brief";

vi.mock("../../../packages/plugin-real-estate/src/api/real-estate", () => ({ saveCustomerPromise: vi.fn(), loadSalesBrief: vi.fn(), createReComparison: vi.fn(), revokeReShareGrant: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

const sample: SalesBrief = {
  plan: { action: "FOLLOW", title: "已有带看安排", step: "核实问题", materials: "户型图", question: "重点看什么？" },
  evidence: ["已预约周六"], commitment: "核实车位", dueAt: "2099-12-31T15:00:00"
};

it("看依据、按需生成并带出原有安排", async () => {
  vi.mocked(loadSalesBrief).mockResolvedValueOnce(sample).mockResolvedValueOnce({ ...sample, draft: "还想确认哪些细节？" });
  const onAction = vi.fn();
  render(<SalesBriefCard id={2} can={() => true} onAction={onAction} />);
  fireEvent.click(await screen.findByText("查看依据"));
  expect(screen.getByText("已预约周六")).toBeTruthy();
  expect(loadSalesBrief).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("AI 换个问法"));
  await screen.findByText(/还想确认哪些细节/);
  expect(loadSalesBrief).toHaveBeenLastCalledWith(2, true);
  fireEvent.click(screen.getByText("记录跟进"));
  expect(onAction).toHaveBeenCalledWith("FOLLOW", expect.objectContaining({ nextAction: "核实车位", nextDueAt: "2099-12-31T15:00" }));
});

it("切换客户后忽略迟到的响应，按权限隐藏按钮", async () => {
  let resolve!: (brief: SalesBrief) => void;
  vi.mocked(loadSalesBrief).mockReturnValueOnce(new Promise(done => { resolve = done; })).mockResolvedValueOnce(sample);
  const props = { can: () => false, onAction: vi.fn() };
  const { rerender } = render(<SalesBriefCard id={1} {...props} />);
  rerender(<SalesBriefCard id={2} {...props} />);
  await screen.findByText(sample.plan.title);
  await act(async () => resolve({ ...sample, commitment: "其他客户安排" }));
  expect(screen.queryByText(/其他客户安排/)).toBeNull();
  expect(screen.queryByText("记录跟进")).toBeNull();
  expect(screen.queryByText("AI 换个问法")).toBeNull();
});

it("逾期安排只提示，不带入过去的时间", () => {
  const view = briefView({ ...sample, dueAt: "2020-05-01 10:30:00" }, () => true);
  expect(view.nextDueAt).toBeUndefined();
  expect(view.promise).toContain("已到期");
});

it("顾问确认基准后生成、手动复制并撤回，复盘和尾号留在内部", async () => {
  const a = { unitId: 8, unitLabel: "101", projectName: "甲", priceVersion: 2, currency: "CNY", totalPrice: 1000000, decision: "INTERESTED" };
  const b = { ...a, unitId: 9, unitLabel: "202", totalPrice: 1100000 };
  const writeText = vi.fn().mockResolvedValue(undefined);
  const previous = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  try {
    vi.mocked(loadSalesBrief).mockResolvedValue({ ...sample, choices: [a,b], recap: ["内部预算"] });
    vi.mocked(createReComparison).mockResolvedValue({ id: 44, shareToken: "test-share", expiresAt: "2099-01-01T10:00:00" });
    render(<SalesBriefCard id={2} can={() => true} onAction={vi.fn()} />);
    fireEvent.click(await screen.findByText("整理选房方案"));
    fireEvent.click(screen.getByText("设为基准"));
    expect(screen.getByText("总价 -100,000元")).toBeTruthy();
    fireEvent.click(screen.getByText("生成专属链接"));
    expect(createReComparison).not.toHaveBeenCalled();
    fireEvent.change(screen.getByPlaceholderText("受邀人手机号后四位"), {target:{value:"0912"}});
    fireEvent.click(screen.getByText("生成专属链接"));
    const copy = await screen.findByText("复制邀请和链接");
    expect(createReComparison).toHaveBeenCalledWith(2,[b,a],"0912");
    expect(JSON.stringify(comparisonRequest([b,a],"0912"))).not.toContain("INTERESTED");
    expect(writeText).not.toHaveBeenCalled();
    fireEvent.click(copy);
    await screen.findByText(/已复制/);
    expect(writeText.mock.calls[0][0]).toContain("/public/re-share/test-share");
    expect(writeText.mock.calls[0][0]).not.toMatch(/0912|内部预算|INTERESTED/);
    fireEvent.click(screen.getByText("撤回链接"));
    await screen.findByText("链接已撤回");
    expect(revokeReShareGrant).toHaveBeenCalledWith(44);
    expect(screen.queryByText(/test-share/)).toBeNull();
  } finally {
    if (previous) Object.defineProperty(navigator,"clipboard",previous);
    else Reflect.deleteProperty(navigator,"clipboard");
  }
});

it("展开作战资料、核对问题并保留原计划，切换客户清空资料", async () => {
  const sheet = {
    sections: [{ title: "资金安排", lines: ["按揭","预算 200 万元","月供 8000 元"], emptyHint: "待确认" }],
    checks: [{topic:"共同决策",question:"您还想和谁一起商量？"}]
  };
  const current = { ...sample, sheet, plan: {...sample.plan,action:"VISIT" as const} };
  vi.mocked(loadSalesBrief).mockResolvedValueOnce(current).mockResolvedValueOnce({
    ...sample,plan:{ ...sample.plan,action:"STOP",title:"暂停跟进",question:null },sheet:null
  });
  const props = { can: () => true, onAction: vi.fn() };
  const { rerender } = render(<SalesBriefCard id={1} {...props} />);
  fireEvent.click(await screen.findByText("共同决策"));
  expect(screen.getByText("您还想和谁一起商量？")).toBeTruthy();
  expect(screen.queryByText("月供 8000 元")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"展开资金安排"}));
  expect(screen.getByText("月供 8000 元")).toBeTruthy();
  fireEvent.click(screen.getByText("记录跟进"));
  expect(props.onAction).toHaveBeenCalledWith("FOLLOW",expect.objectContaining({nextAction:"核实车位"}));
  rerender(<SalesBriefCard id={2} {...props} />);
  await screen.findByText("暂停跟进");
  expect(screen.queryByText("月供 8000 元")).toBeNull();
  expect(screen.queryByText("共同决策")).toBeNull();
  expect(screen.queryByText("记录跟进")).toBeNull();
});

const obstacleSheet = { sections: [], checks: [], obstacles: [
  {code:"SALE",title:"旧房回款",evidence:"档案注明依赖旧房",step:"核对回款日",question:"预计何时到账？",doneWhen:"付款日衔接"},
  {code:"VISIT",title:"带看问题待核实",evidence:"车位是否可租",step:"确认车位租赁情况",question:"车位还需要资料吗？",doneWhen:"记录客户反馈"}
] };

it("选择具体障碍后带入对应的跟进计划", async () => {
  vi.mocked(loadSalesBrief).mockResolvedValue({...sample, commitment:null, dueAt:null, sheet:obstacleSheet});
  const onAction = vi.fn();
  render(<SalesBriefCard id={6} can={() => true} onAction={onAction}/>);
  await screen.findByText("核对回款日");
  fireEvent.click(screen.getByText("带看问题待核实"));
  expect(screen.queryByText("核对回款日")).toBeNull();
  expect(screen.getByText("车位是否可租")).toBeTruthy();
  fireEvent.click(screen.getByText("带入跟进计划"));
  expect(onAction).toHaveBeenCalledWith("FOLLOW",expect.objectContaining({nextAction:"确认车位租赁情况"}));
});

it("不覆盖既有承诺，暂停客户不展示障碍和问句", async () => {
  vi.mocked(loadSalesBrief).mockResolvedValueOnce({...sample,sheet:obstacleSheet})
    .mockResolvedValueOnce({...sample,plan:{...sample.plan,action:"STOP",question:null},sheet:obstacleSheet});
  const props = {can:() => true,onAction:vi.fn()};
  const {rerender} = render(<SalesBriefCard id={6} {...props}/>);
  await screen.findByText("旧房回款");
  expect(screen.queryByText("带入跟进计划")).toBeNull();
  rerender(<SalesBriefCard id={7} {...props}/>);
  await screen.findByText("查看依据");
  expect(screen.queryByText("成交障碍分析")).toBeNull();
});

const commitments = [
  { id: 11, title: "回复车位", dueAt: "2026-01-01T08:00:00", status: "TODO" as const, source: "带看", overdue: true },
  { id: 12, title: "整理采光", dueAt: "2099-01-02T16:00:00", status: "TODO" as const, source: "选房留言", overdue: false }
];
function withBook(canEdit = true): SalesBrief {
  return {...sample, recap: ["带看时待答复 · 核对交付标准"],
    sheet: {sections: [], checks: [], promises: {canEdit, items: commitments}}};
}

it("只登记一条答复，另一条及原回访仍保留，可查看历史结果", async () => {
  vi.mocked(loadSalesBrief).mockResolvedValueOnce(withBook());
  vi.mocked(saveCustomerPromise).mockResolvedValueOnce({canEdit:true, items:[
    {...commitments[0], status:"DONE", note:"已告知车位可以租用"}, commitments[1]
  ]});
  const onAction = vi.fn();
  render(<SalesBriefCard id={2} can={() => true} onAction={onAction} />);
  fireEvent.click((await screen.findAllByText("登记答复"))[0]);
  fireEvent.click(screen.getByText("确认保存"));
  await screen.findByText("请填写实际答复");
  expect(saveCustomerPromise).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("实际答复"), {target: {value:"已告知车位可以租用"}});
  fireEvent.click(screen.getByText("确认保存"));
  await screen.findByText(/1 项待答复/);
  expect(saveCustomerPromise).toHaveBeenCalledWith(2,{action:"ANSWER",planId:11,note:"已告知车位可以租用"});
  expect(screen.getByText("整理采光")).toBeTruthy();
  fireEvent.click(screen.getByText(/历史记录（1）/));
  expect(screen.getByText(/已告知车位可以租用/)).toBeTruthy();
  fireEvent.click(screen.getByText("记录跟进"));
  expect(onAction).toHaveBeenCalledWith("FOLLOW", expect.objectContaining({nextAction:"核实车位",nextDueAt:"2099-12-31T15:00"}));
});

it("从带看问题选择后才带入，保存失败保留填写内容", async () => {
  vi.mocked(loadSalesBrief).mockResolvedValueOnce(withBook());
  vi.mocked(saveCustomerPromise).mockRejectedValueOnce(new Error("保存未成功"));
  render(<SalesBriefCard id={2} can={() => true} onAction={vi.fn()} />);
  fireEvent.click(await screen.findByText("新增承诺"));
  expect((screen.getByLabelText("承诺事项") as HTMLInputElement).value).toBe("");
  fireEvent.click(screen.getByTitle("核实并回复 · 核对交付标准"));
  fireEvent.change(screen.getByLabelText("答复期限"),{target:{value:"2099-05-05T18:00"}});
  fireEvent.click(screen.getByText("确认保存"));
  await screen.findByRole("alert");
  expect(saveCustomerPromise).toHaveBeenCalledWith(2,{action:"CREATE",source:"VISIT",title:"核实并回复 · 核对交付标准",dueAt:"2099-05-05T18:00:00"});
  expect((screen.getByLabelText("承诺事项") as HTMLInputElement).value).toContain("核对交付标准");
});

it("主管只读且暂停联系时不显示承诺表单", async () => {
  vi.mocked(loadSalesBrief).mockResolvedValueOnce(withBook(false))
    .mockResolvedValueOnce({...withBook(),plan:{...sample.plan,action:"STOP",title:"暂停联系"}});
  const props = {can:()=>true, onAction:vi.fn()};
  const {rerender} = render(<SalesBriefCard id={2} {...props}/>);
  await screen.findByText("整理采光");
  expect(screen.queryByText("新增承诺")).toBeNull();
  expect(screen.queryByText("登记答复")).toBeNull();
  rerender(<SalesBriefCard id={3} {...props}/>);
  await screen.findByText("暂停联系");
  expect(screen.queryByText("整理采光")).toBeNull();
  expect(screen.queryByText("新增承诺")).toBeNull();
});
