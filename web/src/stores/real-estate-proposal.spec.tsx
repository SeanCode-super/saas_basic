import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { VerifiedProposalShare } from "../../../packages/plugin-real-estate/src/web/workbench/VerifiedProposalShare";
import { generateAdvisorProposalCard } from "../../../packages/plugin-real-estate/src/api/real-estate-advisor-ai";

vi.mock("../../../packages/plugin-real-estate/src/api/real-estate-advisor-ai", () => ({generateAdvisorProposalCard: vi.fn()}));
afterEach(() => {cleanup();vi.resetAllMocks();});
const first = {unitId:1, projectName:"山水", unitLabel:"102", totalPrice:1500000, layoutText:"三居",
  orientation:"南", downPaymentAmount:300000,loanAmount:1200000,monthlyPayment:6000,pros:""};
const second = {...first,unitId:2,unitLabel:"202"};
const terms = {downPaymentPct:20,loanYears:30,annualRatePct:3.1};
const preview = {opportunityId:7,...terms,units:[first,second]};
const issued = {...preview,units:[second],customerName:"甲",advisorName:"乙",headline:"费用试算",tailoredPitch:"",
  competitorEdge:[],wechatShareText:"仅 202 试算",aiSource:"VERIFIED_INVENTORY"};

it("核实选定房号后才显示文案，改变参数不能沿用原试算",async()=>{
  vi.mocked(generateAdvisorProposalCard).mockResolvedValueOnce(issued);
  const {rerender} = render(<VerifiedProposalShare preview={preview} terms={terms}/>);
  expect(screen.queryByText("复制试算")).toBeNull();
  fireEvent.click(screen.getByLabelText(/202/));
  fireEvent.click(screen.getByText(/核实房态/));
  await screen.findByText("仅 202 试算");
  expect(generateAdvisorProposalCard).toHaveBeenCalledWith(7,{...terms,unitIds:[2]});
  rerender(<VerifiedProposalShare preview={preview} terms={{...terms,loanYears:20}}/>);
  expect(screen.queryByText("复制试算")).toBeNull();
  expect(screen.getByText(/参数已修改/)).toBeTruthy();
});

it("价格在选择后变化时拦截复制和海报",async()=>{
  vi.mocked(generateAdvisorProposalCard).mockResolvedValueOnce({...issued,units:[{...second,totalPrice:1600000}]});
  render(<VerifiedProposalShare preview={preview} poster={vi.fn()}/>);
  fireEvent.click(screen.getByLabelText(/202/));
  fireEvent.click(screen.getByText(/核实房态/));
  await screen.findByText(/价格或试算参数有变化/);
  expect(screen.queryByText("复制试算")).toBeNull();
  expect(screen.queryByText("生成单套试算海报")).toBeNull();
});
