import { useRef, useState } from "react";
import { Button, Text, View } from "@tarojs/components";
import { request } from "@/services/request";
import { type Workspace } from "@/services/workspaces";
import { operationId } from "@/utils/operation-id";
import { ui } from "@/platform/bridge";
import {
  downloadSummary, paymentNames, progressSummary, startCheckout, subscriptionOffer,
  type Checkout, type CheckoutChannel, type Offer, type ProgressPage, type SubscriptionQuote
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
    try { await operation(); }
    catch (e) { setError(e instanceof Error ? e.message : "暂时无法核对，请稍后重试"); }
    finally { lock.current = false; setBusy(false); }
  };
  const pay = (current: Offer, channel: CheckoutChannel) => run(async () => {
    if (process.env.TARO_ENV !== "h5" || !await ui.confirm("确认续费", current.summary + "，确认下单并前往" + paymentNames[channel] + "？")) return;
    window.location.assign(await startCheckout(current, channel, operationId, intent =>
      request<Checkout>({ url: "/api/pay/create-order", method: "POST", data: intent, silent: true })));
  });
  return <View className="m-card">
    <Text className="ws-title">空间服务期限</Text>
    <Text className="ws-muted">{expired ? "已停止新增和对外分享。已有资料按权限只读，仍可切换空间。" :
      area.serviceStatus === "TRIAL" ? "试用期 14 天，到期仅可查看资料，不会自动扣款。" : "续费需本人确认，不会自动扣款。"}</Text>
    {area.canRenew ? <>
      <Button className="ws-action" disabled={busy} onClick={() => void run(async () => {
        setOffer(undefined);
        const quote = await request<SubscriptionQuote>({ url: "/api/pay/subscription-quote", silent: true });
        setOffer(subscriptionOffer(area, quote));
      })}>{offer ? "重新核价" : "查看续费报价"}</Button>
      {expired && process.env.TARO_ENV === "h5" && <>
        <Button className="ws-action" disabled={busy} onClick={() => void run(async () => {
          const summary = await progressSummary(page => request<ProgressPage>({
            url: "/api/real-estate/opportunities/paged", params: { page, size: 100 }, silent: true
          }));
          downloadSummary(summary);
        })}>导出商机进度摘要</Button>
        <Text className="ws-muted">仅含编号、阶段和创建时间。完整资料归档请联系运营人员核实合同范围。</Text>
      </>}
    </> : <Text className="ws-muted">请联系团队负责人续费。</Text>}
    {offer && <>
      <Text className="ws-name">{offer.summary}</Text>
      {offer.channels.length && process.env.TARO_ENV === "h5" ? <>
        <Text className="ws-muted">支付成功后请重新登录，核对更新后的服务期限。</Text>
        {offer.channels.map(c => <Button className="ws-primary" key={c} disabled={busy} onClick={() => void pay(offer,c)}>{paymentNames[c]}续费</Button>)}
      </> : <Text className="ws-muted">当前未开通在线支付，请联系运营人员续费。</Text>}
    </>}
    {!!error && <Text className="ws-warning">{error}</Text>}
  </View>;
}
