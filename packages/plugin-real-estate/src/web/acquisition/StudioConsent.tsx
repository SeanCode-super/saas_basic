import { useEffect, useState } from "react";
import { Button, Input } from "@saas-basics/ui";
import { message } from "./studio";

type Decision = {
  state: "AVAILABLE" | "VERIFY" | "ACTIVE" | "EXPIRED" | "REVOKED" | "INELIGIBLE";
  expiresAt?: string;
};

export function StudioConsent({
  call,
  token,
  receipt,
  name,
  recoverable,
  previous = false
}: {
  call: <T>(token: string, path: string, data: unknown) => Promise<T>;
  token: string;
  receipt: string;
  name?: string;
  recoverable: boolean;
  previous?: boolean;
}) {
  const [decision, setDecision] = useState<Decision>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [mobile, setMobile] = useState("");
  const [reload, retry] = useState(0);
  const path = "/selection-consent";
  useEffect(() => {
    let live = true;
    setError("");
    setAccepted(false);
    setMobile("");
    void call<Decision>(token, path, { requestKey: receipt, action: "STATUS" })
      .then((result) => {
        if (live) setDecision(result);
      })
      .catch((e) => {
        if (live) setError(message(e));
      });
    return () => {
      live = false;
    };
  }, [call, token, receipt, name, reload]);
  async function confirm(action: "GRANT" | "REVOKE") {
    setBusy(true);
    try {
      const result = await call<Decision>(token, path, {
        requestKey: receipt,
        action,
        ...(action === "GRANT"
          ? { version: "studio-selection-v1", advisor: name, mobile: decision?.state === "VERIFY" ? mobile : undefined }
          : {})
      });
      setDecision(result);
      setAccepted(false);
      setMobile("");
      setError("");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  if (error)
    return (
      <div className="rs-row" role="status">
        <span>选盘授权未确认。{error}</span>
        <Button onClick={() => retry((n) => n + 1)}>重新核对</Button>
      </div>
    );
  if (!decision) return <small>正在核对本次选盘授权…</small>;
  if (decision.state === "ACTIVE")
    return (
      <div className="rs-stack">
        <h3>{previous ? "此前申请的选盘授权" : "已同意本次选盘"}</h3>
        <p>
          仅限原顾问为这次新建档案准备一份方案，有效至 {new Date(decision.expiresAt!).toLocaleString()}。
          撤回后将清除该方案，顾问不能继续查看或保存。联系申请仍单独保留。
        </p>
        <Button disabled={busy} variant="dangerOutline" onClick={() => void confirm("REVOKE")}>
          撤回选盘授权
        </Button>
      </div>
    );
  if (decision.state === "REVOKED") return <p>已撤回选盘授权，原方案不可再用。</p>;
  if (previous) return <small>此申请没有可用的选盘授权。</small>;
  if (decision.state === "EXPIRED") return <p>本次选盘授权期限已过。</p>;
  if (!name || !["VERIFY", "AVAILABLE"].includes(decision.state)) return null;
  if (!recoverable) return <p>浏览器未保存申请回执，暂无法开通可撤回的选盘授权。</p>;
  return (
    <div className="rs-stack">
      <h3>请顾问做一份选房方案 · 自愿</h3>
      <p>
        仅当 {name} 本人接手并新建客户档案时生效。有效期 7 天，可在原浏览器打开此页撤回。
        不授权也能收到本次咨询回复。请保留本机回执，勿清除网站数据。
      </p>
      {decision.state === "VERIFY" && (
        <label>
          核对原申请手机号
          <Input value={mobile} type="tel" maxLength={11} onChange={(e) => setMobile(e.target.value)} />
        </label>
      )}
      <label className="rs-check">
        <input type="checkbox" checked={accepted} disabled={busy} onChange={(e) => setAccepted(e.target.checked)} />
        <span>我同意 {name} 仅按这次需求筛选房源、保存和修改一份方案，不授权转交、对外分享或交给 AI。</span>
      </label>
      <Button
        variant="primary"
        disabled={busy || !accepted || (decision.state === "VERIFY" && !/^1[3-9][0-9]{9}$/.test(mobile))}
        onClick={() => void confirm("GRANT")}
      >
        授权本次选盘
      </Button>
    </div>
  );
}
