import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SalesSignalsPanel from "../../../packages/plugin-real-estate/src/web/customers/SalesSignalsPanel";
import { saveSalesSignal } from "../../../packages/plugin-real-estate/src/api/real-estate";
import { feedbackPayload, quoteDraft, quoteView, type SalesSignals, type QuoteTracking } from "../../../shared/real-estate/sales-signals";
import type { SalesBrief } from "../../../shared/real-estate/sales-brief";

vi.mock("../../../packages/plugin-real-estate/src/api/real-estate", () => ({ saveSalesSignal: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

const q: QuoteTracking = {
  quoteId: 123, priceVersion: 3, projectName: "江岸", unitLabel: "1202", amount: 2200000, currency: "CNY",
  latest: true, valid: true, validUntil:"2099-05-03T10:00:00", events:[]
};
const sent: QuoteTracking = { ...q, events:[{id:71,response:"SENT",label:"已发出，等待反馈",note:"微信已发送",
  recordedAt:"2026-02-03T10:00:00",nextAt:"2026-02-03T14:00:00"}] };
const book: SalesSignals = { canEdit:true, quotes:[q], changes:[
  {id:81,projectName:"江岸",unitLabel:"1202",reason:"降至预算内",evidence:"预算上限 230 万元",
   changeTime:"2026-01-20T12:00:00",beforePrice:2340000,price:2200000,currency:"CNY"},
  {id:82,projectName:"江岸",unitLabel:"1003",reason:"重新可售",evidence:"候补计划中的目标房号",
   changeTime:"2026-01-20T12:00:00",beforePrice:2180000,price:2180000,currency:"CNY"}
]};
const result: SalesBrief = { plan:{title:"测试",action:"FOLLOW",step:"核实",materials:"清单"},evidence:[],
  sheet:{sections:[],checks:[],signals:{...book,quotes:[sent]}} };
function show(signals=book) {
  const onSave=vi.fn();
  render(<SalesSignalsPanel id={9} book={signals} onSave={onSave} disabled={false}/>);
  return onSave;
}
const click=(label:string)=>fireEvent.click(screen.getByRole("button",{name:label}));

it("核对只提交该客户的一条变化",async()=>{
  const onSave=show();
  expect(screen.getByText("降至预算内")).toBeTruthy();
  expect(screen.getByText("重新可售")).toBeTruthy();
  expect(screen.getAllByText("¥2,180,000")).toHaveLength(1);
  vi.mocked(saveSalesSignal).mockResolvedValue(result);
  fireEvent.click(screen.getAllByText("已核对")[1]);
  await waitFor(()=>expect(onSave).toHaveBeenCalledWith(result));
  expect(saveSalesSignal).toHaveBeenCalledWith("opportunities/9/sales-brief/changes/82/review",{});
});

it("经理只读，没有登记或处理入口",()=>{
  show({...book,canEdit:false,quotes:[sent]});
  expect(screen.queryAllByRole("button")).toHaveLength(0);
  expect(screen.getByText(/微信已发送/)).toBeTruthy();
});

it("获批报价必须手动确认并登记发送情况和下次时间",async()=>{
  const onSave=show();
  vi.mocked(saveSalesSignal).mockResolvedValue(result);
  expect(screen.getByText("获批，尚未确认发出")).toBeTruthy();
  expect(screen.queryByText("登记跟进")).toBeNull();
  click("确认已发出");
  click("保存记录");
  expect(screen.getByRole("alert").textContent).toContain("实际发送");
  fireEvent.change(screen.getByLabelText("跟进说明"),{target:{value:"  微信发给客户  "}});
  click("保存记录");
  expect(screen.getByRole("alert").textContent).toContain("未来");
  expect(saveSalesSignal).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("下次跟进时间"),{target:{value:"2099-05-02T09:00"}});
  click("保存记录");
  await waitFor(()=>expect(onSave).toHaveBeenCalledWith(result));
  expect(saveSalesSignal).toHaveBeenCalledWith("opportunities/9/sales-brief/quote-feedback",
    {quoteId:123,previousId:0,response:"SENT",note:"微信发给客户",nextAt:"2099-05-02T09:00:00"});
});

it("旧版可以补记实际反馈，明确拒绝后不再安排下次时间",async()=>{
  const onSave=show({...book,quotes:[{...sent,latest:false,valid:false}]});
  expect(screen.getByText(/已有新版/)).toBeTruthy();
  expect(screen.queryByText("确认已发出")).toBeNull();
  click("登记跟进");
  click("保存记录");
  expect(screen.getByRole("alert").textContent).toContain("请选择本次跟进结果");
  click("明确不考虑");
  expect(screen.queryByLabelText("下次跟进时间")).toBeNull();
  vi.mocked(saveSalesSignal).mockResolvedValue(result);
  fireEvent.change(screen.getByLabelText("跟进说明"),{target:{value:"楼层不合适"}});
  click("保存记录");
  await waitFor(()=>expect(onSave).toHaveBeenCalledWith(result));
  expect(saveSalesSignal).toHaveBeenCalledWith(expect.any(String),
    {quoteId:123,previousId:71,response:"DECLINED",note:"楼层不合适",nextAt:null});
});

it("过期、被替代和已结束的报价没有再次发送入口",()=>{
  expect(quoteView({...q,valid:false}).button).toBe("");
  expect(quoteView({...q,latest:false}).button).toBe("");
  expect(quoteView(q,Date.parse(q.validUntil)).button).toBe("");
  expect(quoteView({...q,events:[{...sent.events[0],response:"CLOSED"}]}).button).toBe("");
  expect(()=>feedbackPayload({...quoteDraft(sent),response:"SENT",note:"重新发"})).toThrow();
});

it("接口拒绝过时报价后保留原输入，不能显示为已保存",async()=>{
  const onSave=show({...book,quotes:[sent]});
  vi.mocked(saveSalesSignal).mockRejectedValue(new Error("报价已变更"));
  click("登记跟进");
  click("等家人决定");
  fireEvent.change(screen.getByLabelText("跟进说明"),{target:{value:"家人周五回来"}});
  fireEvent.change(screen.getByLabelText("下次跟进时间"),{target:{value:"2099-05-01T09:00"}});
  click("保存记录");
  await screen.findByRole("alert");
  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue("家人周五回来")).toBeTruthy();
  expect(saveSalesSignal).toHaveBeenCalledWith(expect.any(String),expect.objectContaining({previousId:71,response:"FAMILY"}));
});
