import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { InventoryIntake, intakeTotal } from "../../../packages/plugin-real-estate/src/web/projects/InventoryIntake";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const ref = "0123456789abcdef";
const d = {
  ref, state: "DRAFT", kind: "TEXT", revision: 2,
  data: {
    notices: [], unitIds: [],
    form: {
      city: "北京", code: "AB", name: "江岸", evidence: "售楼处原件 2026-12-27",
      rooms: [{
        building: "3", entrance: "1", floor: "8", room: "801", price: "2805000.15", fee: "8000.05",
        area: "99", layout: "三居", feeNote: "装修", status: "AVAILABLE", moneyChecked: false, statusChecked: false
      }]
    }
  }
};
function setup() {
  const call=vi.fn().mockResolvedValueOnce([{ref, name:"江岸", count:1,state:"DRAFT"}]).mockResolvedValueOnce(d);
  const openProject=vi.fn(), refresh=vi.fn();
  render(<InventoryIntake call={call} canOcr={false} openProject={openProject} refresh={refresh} close={vi.fn()} />);
  return {call,openProject,refresh};
}

it("按分相加，缺失或非法费用不能算作零", () => {
  expect(intakeTotal("2805000.15","8000.05")).toBe("2,813,000.20 元");
  expect(intakeTotal("0.1","0.2")).toBe("0.30 元");
  expect(intakeTotal("1200000","0")).toBe("1,200,000.00 元");
  for (const fee of ["", "1e9", "20元", "-1", "0.001"]) expect(intakeTotal("5",fee)).toBe("待核实");
});

it("仅提供文字建盘能力时藏起截图入口，确认授权后只生成草稿", async () => {
  const {call}=setup();
  await screen.findByText("继续核验");
  expect(screen.queryByText("选择报价截图")).toBeNull();
  fireEvent.change(screen.getByLabelText("报价原文"),{target:{value:"江岸报价"}});
  const submit=screen.getByText("生成待核验草稿") as HTMLButtonElement;
  expect(submit.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText(/资料已获准/));
  fireEvent.click(submit);
  await screen.findByText("核验房源");
  expect(call).toHaveBeenLastCalledWith("/intake",expect.objectContaining({text:"江岸报价",authorized:true,allowVision:false}));
  expect((screen.getByText("确认发布") as HTMLButtonElement).disabled).toBe(true);
});

it("改动房款清除逐套确认，明确复核后再提交，成功回读新项目", async () => {
  const {call,openProject,refresh}=setup();
  fireEvent.click(await screen.findByText("继续核验"));
  await screen.findByText("核验房源");
  const confirmMoney=screen.getByLabelText(/已核房款/) as HTMLInputElement;
  const confirmRoom=screen.getByLabelText(/已核房号/) as HTMLInputElement;
  const confirmAll=screen.getByLabelText(/我已逐套/) as HTMLInputElement;
  fireEvent.click(confirmMoney);fireEvent.click(confirmRoom);fireEvent.click(confirmAll);
  fireEvent.change(screen.getByLabelText("房款 元"),{target:{value:"2600000.25"}});
  expect(screen.getByText("含费总价 2,608,000.30 元")).toBeTruthy();
  for (const element of [confirmMoney,confirmRoom,confirmAll]) expect(element.checked).toBe(false);
  fireEvent.click(confirmAll);
  fireEvent.click(screen.getByText("确认发布"));
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(call).toHaveBeenCalledTimes(2);
  fireEvent.click(confirmMoney);fireEvent.click(confirmRoom);fireEvent.click(confirmAll);
  call.mockResolvedValueOnce({...d,state:"PUBLISHED",data:{...d.data,targetId:"21",unitIds:["31"]}});
  fireEvent.click(screen.getByText("确认发布"));
  fireEvent.click(await screen.findByText("查看项目销控"));
  expect(call).toHaveBeenLastCalledWith("/intake/"+ref,expect.objectContaining({action:"PUBLISH",approved:true,revision:2}));
  expect(refresh).toHaveBeenCalledOnce();
  expect(openProject).toHaveBeenCalledWith("21");
});

it("项目编码变化先保存并比对已有项目，通信失败保留修改", async () => {
  const {call}=setup();
  fireEvent.click(await screen.findByText("继续核验"));
  const code=await screen.findByLabelText("项目编码") as HTMLInputElement;
  fireEvent.change(code,{target:{value:"JY"}});
  expect((screen.getByLabelText(/我已逐套/) as HTMLInputElement).disabled).toBe(true);
  call.mockRejectedValueOnce(new Error("网络中断"));
  fireEvent.click(screen.getByText("保存草稿"));
  expect((await screen.findByRole("alert")).textContent).toBe("网络中断");
  expect(code.value).toBe("JY");
});
