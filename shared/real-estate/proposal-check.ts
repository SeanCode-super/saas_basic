export interface ProposalTerms {
  downPaymentPct: number;
  loanYears: number;
  annualRatePct: number;
}

export interface ProposalPreview extends ProposalTerms {
  opportunityId: number;
  units: {unitId: number; projectName: string; unitLabel: string; totalPrice: number | string}[];
}

export function sameTerms(left: ProposalTerms, right: ProposalTerms) {
  return left.downPaymentPct === right.downPaymentPct && left.loanYears === right.loanYears &&
    left.annualRatePct === right.annualRatePct;
}

export function checkProposal(preview: ProposalPreview, selected: number[], result: ProposalPreview & {wechatShareText:string}) {
  if (!result.wechatShareText || !sameTerms(preview, result) || preview.opportunityId !== result.opportunityId ||
      !selected.length || selected.length !== result.units.length || selected.some((id, i) => {
        const expected = preview.units.find(u => u.unitId === id);
        const fresh = result.units[i];
        return !expected || fresh.unitId !== id || fresh.projectName !== expected.projectName ||
          fresh.unitLabel !== expected.unitLabel || Number(String(expected.totalPrice).replace(/^¥/, "")) !== Number(fresh.totalPrice);
      })) throw new Error("房源、价格或试算参数有变化，请重新测算后确认");
  return result;
}
