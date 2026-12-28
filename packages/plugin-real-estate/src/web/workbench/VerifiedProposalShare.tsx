import { useState } from "react";
import { Button } from "@saas-basics/ui";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { generateAdvisorProposalCard, type AdvisorProposalCardResponse } from "../../api/real-estate-advisor-ai";
import { checkProposal, sameTerms, type ProposalPreview, type ProposalTerms } from "../../../../../shared/real-estate/proposal-check";

interface Props {
  preview: ProposalPreview;
  terms?: ProposalTerms;
  poster?: (result: AdvisorProposalCardResponse) => void;
}

export function VerifiedProposalShare({ preview, terms, poster }: Props) {
  if (terms && !sameTerms(terms,preview)) return <p role="status">参数已修改，请重新测算后再生成文案。</p>;
  return <ConfirmRooms key={JSON.stringify(preview)} preview={preview} poster={poster}/>;
}

function ConfirmRooms({preview, poster}: Props) {
  const [ids, setIds] = useState<number[]>([]);
  const [data, setData] = useState<AdvisorProposalCardResponse>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const { opportunityId, downPaymentPct, loanYears, annualRatePct } = preview;
  async function verify() {
    setBusy(true);
    setData(undefined);
    setMessage("");
    try {
      const fresh = await generateAdvisorProposalCard(opportunityId,{downPaymentPct, loanYears, annualRatePct, unitIds: ids});
      checkProposal(preview,ids,fresh);
      setData(fresh);
    } catch (e) {
      setMessage(extractApiErrorMessage(e, e instanceof Error ? e.message : "房态核实失败，请重试"));
    } finally { setBusy(false); }
  }
  return <section aria-label="确认试算房号" className="space-y-2 rounded-lg border border-line bg-surface p-3 text-xs">
    <p className="font-semibold">选择客户想比较的房号</p>
    <p className="text-fg-muted">首付 {downPaymentPct}% · {loanYears} 年 · 假设年利率 {annualRatePct}%</p>
    {preview.units.map(u => <label key={u.unitId} className="flex cursor-pointer items-center gap-2">
      <input type="checkbox" disabled={busy} checked={ids.includes(u.unitId)}
        onChange={e => {setData(undefined); setMessage(""); setIds(e.target.checked ? [...ids,u.unitId] : ids.filter(id => id!==u.unitId));}} />
      {u.projectName} · {u.unitLabel}
    </label>)}
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="primary" size="xs" disabled={!ids.length || busy} onClick={() => void verify()}>
        {busy ? "核实中…" : "核实房态与价格，生成文案"}
      </Button>
      {data && <Button type="button" variant="outline" size="xs" onClick={async () => {
        try { await navigator.clipboard.writeText(data.wechatShareText); setMessage("已复制试算，发送前请核对参数"); }
        catch { setMessage("未能复制，请手动选取下方文案"); }
      }}>复制试算</Button>}
      {data && poster && ids.length === 1 && <Button type="button" variant="soft" size="xs"
        onClick={() => poster(data)}>生成单套试算海报</Button>}
    </div>
    {message && <p role="status">{message}</p>}
    {data && <pre className="whitespace-pre-wrap break-words font-sans leading-relaxed">{data.wechatShareText}</pre>}
  </section>;
}
