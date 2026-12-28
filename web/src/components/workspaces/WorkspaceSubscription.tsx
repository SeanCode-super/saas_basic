import { useRef, useState } from "react";
import { createRequestId } from "@saas-basics/core-sdk";
import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";
import type { Workspace } from "@saas-basics/core-sdk/api/auth";
import { createPayOrder } from "@saas-basics/core-sdk/api/integration";
import { Button, InlineAlert } from "@saas-basics/ui";
import { workspaceError } from "./WorkspaceForms";
import {
  downloadSummary, paymentNames, progressSummary, startCheckout, subscriptionOffer,
  type CheckoutChannel, type Offer, type ProgressPage, type SubscriptionQuote
} from "../../../../shared/real-estate/subscription";

export function WorkspaceSubscription({ area }: { area: Workspace }) {
  const [offer, setOffer] = useState<Offer>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const expired = area.serviceStatus === "READ_ONLY";
  if (!area.canRenew && !expired) return null;
  const run = async (operation: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setError("");
    setBusy(true);
    try { await operation(); } catch (e) { setError(workspaceError(e)); }
    finally { lock.current = false; setBusy(false); }
  };
  const pay = (current: Offer, channel: CheckoutChannel) => run(async () => {
    if (!window.confirm(current.summary + "，确认创建续费订单并前往" + paymentNames[channel] + "？")) return;
    window.location.assign(await startCheckout(current, channel, createRequestId, createPayOrder));
  });
  return <section aria-label="空间服务期限" className="grid gap-2 text-xs text-fg-secondary">
    <p>{expired ? "已停止新增和对外分享。原资料按权限只读，仍可切换空间。" :
      area.serviceStatus === "TRIAL" ? "试用期 14 天，到期后仅可查看资料，不会自动扣款。" : "续费需本人确认，不会自动扣款。"}</p>
    {area.canRenew ? <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="xs" disabled={busy} onClick={() => void run(async () => {
        setOffer(undefined);
        const res = await http.get<ApiResponse<SubscriptionQuote>>("/pay/subscription-quote");
        setOffer(subscriptionOffer(area, res.data.data));
      })}>{offer ? "重新核价" : "查看续费报价"}</Button>
      {expired && <Button variant="outline" size="xs" disabled={busy} onClick={() => void run(async () => {
        const summary = await progressSummary(async page =>
          (await http.get<ApiResponse<ProgressPage>>("/real-estate/opportunities/paged", { params: { page, size: 100 } })).data.data);
        downloadSummary(summary);
      })}>导出商机进度摘要</Button>}
      {expired && <p>摘要仅含商机编号、阶段和创建时间。完整资料归档请联系运营人员核实合同范围。</p>}
    </div> : <p>请联系团队负责人续费。</p>}
    {offer && <div className="grid gap-2 rounded-lg bg-surface-subtle p-3">
      <strong className="text-fg">{offer.summary}</strong>
      {offer.channels.length ? <><p>支付成功后请重新登录，核对更新后的服务期限。</p>
        {offer.channels.map(c => <Button size="xs" key={c} disabled={busy} onClick={() => void pay(offer,c)}>{paymentNames[c]}续费</Button>)}</>
        : <p>暂未开通在线支付，请联系运营人员续费。</p>}
    </div>}
    {error && <InlineAlert tone="danger">{error}</InlineAlert>}
  </section>;
}
