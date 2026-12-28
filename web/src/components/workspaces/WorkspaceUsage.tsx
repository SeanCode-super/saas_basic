import { useEffect, useState } from "react";
import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";
import { Button, InlineAlert } from "@saas-basics/ui";
import {
  describeUsage, gift, jobStates, previousPeriod, quotas, usageHint, verifyUsage, type WorkspaceUsage
} from "../../../../shared/real-estate/usage";
import { CopyValue } from "./WorkspaceForms";

export function WorkspaceUsagePanel({ workspace }: { workspace: string }) {
  const [period, setPeriod] = useState<string>();
  const [summary, setSummary] = useState<WorkspaceUsage>();
  const [current, setCurrent] = useState("");
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let live = true;
    const url = "/real-estate/usage" + (period ? "?period=" + encodeURIComponent(period) : "");
    setSummary(undefined);
    setFailed(false);
    void http.get<ApiResponse<WorkspaceUsage>>(url).then((result) => {
      if (!live) return;
      const s = verifyUsage(result.data.data, workspace, period);
      if (!period) setCurrent(s.period);
      setSummary(s);
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [workspace, period, refresh]);
  const item = summary?.workspaceId === workspace && summary?.period === (period || current) ? summary : undefined;
  return <section className="grid min-w-0 gap-3">
    <div className="flex items-center gap-2">
      <strong className="mr-auto">AI 用量与赠额</strong>
      {current && <Button variant="outline" size="xs" onClick={() => setPeriod(period ? undefined : previousPeriod(current))}>
        {period ? "本月" : "上月"}
      </Button>}
      <Button variant="ghost" size="xs" onClick={() => setRefresh((v) => v + 1)}>重新核对</Button>
    </div>
    {failed ? <InlineAlert tone="danger">无法读取当前空间用量，请重新核对。</InlineAlert> :
      !item ? <p role="status">正在核对用量…</p> : !item.seats ? <p>{item.period} · 此账期暂无任务</p> : <>
      <div className="rounded-lg border border-line p-3">
        <div className="text-xs text-fg-secondary">{item.period} · 北京时间 · {item.seats} 席共享</div>
        <div className="my-1 flex flex-wrap items-center justify-between gap-1">
          <span>剩余赠额</span><strong className="text-lg tabular-nums">{gift(item.giftTicks.remaining)}</strong>
        </div>
        <div className="text-xs text-fg-secondary">已用 {gift(item.giftTicks.used)} · 预留 {gift(item.giftTicks.pending)} · 月赠 {gift(item.giftTicks.allowance)}</div>
        <div className="mt-3 grid grid-cols-3 gap-1 border-t border-line-subtle pt-2 text-xs">
          {quotas(item).map(({ title, unit, balance: b }) => <div key={title}>
            <div className="text-fg-secondary">{title}</div>
            <div className="mt-1 tabular-nums">余 {b.remaining} / {b.allowance} {unit}</div>
            {b.pending > 0 && <div className="text-fg-muted">预留 {b.pending}</div>}
          </div>)}
        </div>
      </div>
      <p className="text-xs leading-5 text-fg-secondary">{usageHint} 任务待核时保留原额度，请勿重复提交。</p>
      <strong className="text-xs">{item.teamView ? "团队" : "本人"}近期任务 · 最多 30 条</strong>
      {!item.recent.length && <p className="py-3 text-center text-xs text-fg-secondary">此账期暂无任务</p>}
      {item.recent.map((job) => <details key={job.jobId} className="border-b border-line-subtle pb-2 text-xs">
        <summary className="cursor-pointer"><span className="float-right text-fg-secondary">{jobStates[job.state]}</span>{describeUsage(job)}</summary>
        <p className="my-2 break-all text-fg-secondary">{job.created.replace("T", " ").slice(0, 19)} {job.model || ""}</p>
        <CopyValue label="任务号" value={job.jobId} />
      </details>)}
      <CopyValue label="核账用空间号" value={workspace} />
    </>}
  </section>;
}
