import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import FunnelPanel from "../../../packages/plugin-real-estate/src/web/trade-governance/FunnelPanel";
import { getFunnelPage } from "../../../packages/plugin-real-estate/src/api/real-estate";
import type { FunnelPage } from "../../../shared/real-estate/funnel";

vi.mock("../../../packages/plugin-real-estate/src/api/real-estate", () => ({ getFunnelPage: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

const stages = [
  { stageKey:"VISITED",stageLabel:"完成带看",count:12,conversionPct:60,openCount:6,lostCount:2 },
  { stageKey:"SIGNED",stageLabel:"正式签约",count:4,conversionPct:20,openCount:0,lostCount:0 }
];
const sample: FunnelPage = {
  owners:[{ownerId:6,ownerName:"顾问甲",count:6}],
  items:[{id:11,title:"客户甲",ownerName:"顾问甲",nextStep:"核对带看承诺"}],
  total:6,page:1,pages:2
};
const show = (open = vi.fn()) => render(<FunnelPanel stages={stages} onOpen={open} deptId={7} month="2026-12"/>);

it("零组不可点，筛选和翻页保留月份、部门、阶段、状态与负责人",async () => {
  vi.mocked(getFunnelPage).mockResolvedValue(sample);
  const open = vi.fn();
  show(open);
  fireEvent.click(screen.getByRole("button",{name:"正式签约推进中0组"}));
  expect(getFunnelPage).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"完成带看推进中6组"}));
  fireEvent.change(await screen.findByRole("combobox"),{target:{value:"6"}});
  fireEvent.click(await screen.findByText("下一页"));
  await screen.findByText("客户甲");
  expect(getFunnelPage).toHaveBeenLastCalledWith({month:"2026-12",deptId:7,stage:"VISITED",status:"OPEN",ownerId:6,page:2});
  fireEvent.click(screen.getByText("看档案"));
  expect(open).toHaveBeenCalledWith(11);
});

it("切换名单忽略前一个请求，流失名单失败允许重试",async () => {
  let finish!: (data:FunnelPage)=>void;
  vi.mocked(getFunnelPage).mockReturnValueOnce(new Promise(done => {finish=done;}))
    .mockRejectedValueOnce(new Error()).mockResolvedValueOnce({...sample,items:[],total:0,pages:1});
  show();
  fireEvent.click(screen.getByRole("button",{name:"完成带看推进中6组"}));
  fireEvent.click(screen.getByRole("button",{name:"完成带看已流失2组"}));
  await screen.findByRole("alert");
  await act(async () => finish(sample));
  expect(screen.queryByText("客户甲")).toBeNull();
  fireEvent.click(screen.getByText("重试"));
  await screen.findByText(/名单已变化/);
  expect(getFunnelPage).toHaveBeenLastCalledWith({month:"2026-12",deptId:7,stage:"VISITED",status:"LOST",page:1});
});
