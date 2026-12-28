import { useRef, useState } from "react";
import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";
import { Button, ConfirmDialog, InlineAlert, Input } from "@saas-basics/ui";
import { gift, jobStates, scenes } from "../../../../shared/real-estate/usage";
import { workspaceError } from "./WorkspaceForms";

type Proof = {
  jobId: string; attemptId: string; period: string; scene: string; units: number; giftTicks: number; state: string;
  model?: string; providerRef?: string; promptTokens?: number; completionTokens?: number; costCny?: number | string;
};
const labels = { COST: "登记采购成本", FAILED: "确认失败并释放", REVERSED: "冲正已用额度" };
type Action = keyof typeof labels;
const validId = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/;
const path = (workspace: string) => "/workspaces/" + encodeURIComponent(workspace) + "/ai-receipts";

export function UsageReceipts() {
  const [space, setSpace] = useState("");
  const [job, setJob] = useState("");
  const [rows, setRows] = useState<Proof[]>();
  const [pending, setPending] = useState<{ row: Proof; action: Action }>();
  const [source, setSource] = useState("");
  const [cost, setCost] = useState("");
  const [verify, setVerify] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  function reset() {
    setRows(undefined);
    setPending(undefined);
    setError("");
    setSuccess("");
  }

  async function run(post: boolean) {
    if (lock.current || !validId.test(space) || (job && !validId.test(job))) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setSuccess("");
    setVerify(false);
    try {
      if (post && pending) {
        const { row, action } = pending;
        const res = await http.post<ApiResponse<boolean>>(path(space), {
          jobId: row.jobId, attemptId: row.attemptId, action, source, costCny: action === "COST" ? cost : undefined
        });
        setSuccess(res.data.data ? "凭据已登记。" : "此前已登记，没有重复记账。");
      }
      setRows(undefined);
      setPending(undefined);
      const result = await http.get<ApiResponse<Proof[]>>(path(space) + (job ? "?jobId=" + encodeURIComponent(job) : ""));
      setRows(result.data.data);
    } catch (e) {
      setError(workspaceError(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const edit = (row: Proof, action: Action) => {
    setSource("");
    setCost("");
    setPending({ row, action });
  };
  const validCost = /^(0|[1-9]\d{0,9})(\.\d{1,8})?$/.test(cost);
  return <fieldset disabled={busy} className="grid min-w-0 gap-3">
    <p className="text-xs text-fg-secondary">输入顾问用量页的空间号。默认显示最多 100 条待核记录，填写任务号可追查已核账记录。没有交付结果的任务只核采购成本，请用独立的核验单释放预留。不从客户账户扣款。</p>
    <Input value={space} aria-label="核账空间号" placeholder="核账空间号" maxLength={36}
      onChange={(e) => { reset(); setSpace(e.target.value.trim()); }} />
    <Input value={job} aria-label="任务号" placeholder="任务号（可选）" maxLength={36}
      onChange={(e) => { reset(); setJob(e.target.value.trim()); }} />
    <Button variant="outline" loading={busy} disabled={!validId.test(space) || Boolean(job && !validId.test(job))}
      onClick={() => void run(false)}>查询核账记录</Button>
    {error && <InlineAlert tone="danger">{error}</InlineAlert>}
    {success && <p role="status" className="text-sm">{success}</p>}
    {rows?.length === 0 && <p className="text-fg-muted">{job ? "没有可核对的任务" : "暂无待核账记录"}</p>}
    {rows?.map((row) => <section key={row.attemptId} className="grid min-w-0 gap-2 rounded-lg border border-line p-3 text-xs">
      <strong>{row.period} · {scenes[row.scene]} · {jobStates[row.state]} · {row.giftTicks ? gift(row.giftTicks) : "基础包"}</strong>
      <div className="break-all text-fg-secondary">任务 {row.jobId}<br />调用 {row.attemptId}<br />
        模型 {row.model || "未回传"} · 上游单号 {row.providerRef || "未回传"}<br />
        输入 / 输出词元 {row.promptTokens ?? "—"} / {row.completionTokens ?? "—"} · 采购 {row.costCny == null ? "待核" : row.costCny + " 元"}
      </div>
      <div className="flex flex-wrap gap-2">
        {(["COST", "FAILED", "REVERSED"] as const).filter((action) =>
          action === "COST" ? row.costCny == null : action === "REVERSED" ? row.state === "SETTLED" : row.state === "UNKNOWN"
        ).map((action) => <Button key={action} variant="outline" size="xs" onClick={() => edit(row, action)}>{labels[action]}</Button>)}
      </div>
      {pending?.row === row && <>
        <strong>{labels[pending.action]}</strong>
        <Input placeholder="供应商账单行号或核验单号" aria-label="凭据编号" value={source} maxLength={96}
          onChange={(e) => setSource(e.target.value.trim())} />
        <span className="text-fg-muted">8 至 96 位，使用字母、数字或 - _ . / :，请勿填写客户资料。</span>
        {pending.action === "COST" && <Input value={cost} onChange={(e) => setCost(e.target.value.trim())}
          placeholder="采购金额（人民币，最多 8 位小数）" aria-label="采购金额" inputMode="decimal" />}
        <Button variant="primary" disabled={!/^[A-Za-z0-9_./:-]{8,96}$/.test(source) || (pending.action === "COST" && !validCost)}
          onClick={() => setVerify(true)}>核对并提交</Button>
      </>}
    </section>)}
    <ConfirmDialog open={verify} onOpenChange={setVerify} danger={pending?.action !== "COST"}
      title={pending ? labels[pending.action] : "核对凭据"} onConfirm={() => void run(true)}
      description={pending ? "任务尾号 " + pending.row.jobId.slice(-8) + "，凭据 " + source +
        (pending.action === "COST" ? "，采购成本 " + cost + " 元。登记后不可重复填报。" : "。将更新原账期的可用额度，请确认已核对上游结果。") : ""} />
  </fieldset>;
}
