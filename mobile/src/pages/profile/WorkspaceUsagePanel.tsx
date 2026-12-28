import { Button, Text, View } from "@tarojs/components";
import { useEffect, useState } from "react";
import { request } from "@/services/request";
import {
  describeUsage, gift, jobStates, previousPeriod, quotas, usageHint, verifyUsage, type WorkspaceUsage
} from "../../../../shared/real-estate/usage";

export function WorkspaceUsagePanel({ workspace }: { workspace: string }) {
  const [open, setOpen] = useState(false);
  const [period, setPeriod] = useState<string>();
  const [current, setCurrent] = useState("");
  const [value, setValue] = useState<WorkspaceUsage>();
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!open) return;
    let running = true;
    setValue(undefined);
    setFailed(false);
    const url = "/api/real-estate/usage" + (period ? "?period=" + encodeURIComponent(period) : "");
    void request<WorkspaceUsage>({ url, silent: true }).then((data) => {
      if (!running) return;
      const summary = verifyUsage(data, workspace, period);
      if (!period) setCurrent(summary.period);
      setValue(summary);
    }).catch(() => { if (running) setFailed(true); });
    return () => { running = false; };
  }, [workspace, open, period, revision]);
  const data = value?.workspaceId === workspace && value?.period === (period || current) ? value : undefined;
  return <View className="m-card">
    <View className="ws-row">
      <Text className="ws-title">AI 用量与赠额</Text>
      <Button className="ws-action" onClick={() => { setOpen(!open); setValue(undefined); }}>{open ? "收起明细" : "查看用量"}</Button>
    </View>
    {open && <>
      <View className="ws-row">
        <Text className="ws-muted">{period || current} · 北京时间</Text>
        {current && <Button className="ws-action" onClick={() => setPeriod(period ? undefined : previousPeriod(current))}>{period ? "本月" : "上月"}</Button>}
        <Button className="ws-action" onClick={() => setRevision((v) => v + 1)}>重新核对</Button>
      </View>
      {failed ? <Text className="ws-muted">无法读取用量，请重新核对。</Text> :
        !data ? <Text className="ws-muted">正在读取…</Text> : !data.seats ? <Text className="ws-muted">此账期暂无任务</Text> : <>
          <Text className="ws-title">剩余赠额 {gift(data.giftTicks.remaining)}</Text>
          <Text className="ws-muted">已用 {gift(data.giftTicks.used)} · 预留 {gift(data.giftTicks.pending)}</Text>
          <Text className="ws-muted">基础包 · {data.seats} 席共享</Text>
          {quotas(data).map(({ title, unit, balance: b }) => <View className="ws-row" key={title}>
            <Text>{title}</Text><Text className="ws-muted">余 {b.remaining} / {b.allowance} {unit}{b.pending ? " · 预留 " + b.pending : ""}</Text>
          </View>)}
          <Text className="ws-muted">{usageHint} 任务待核时请勿重复提交。</Text>
          <Text className="ws-title">{data.teamView ? "团队" : "本人"}近期任务 · 最多 30 条</Text>
          {!data.recent.length && <Text className="ws-muted">此账期暂无任务</Text>}
          {data.recent.map((job) => <View key={job.jobId} className="ws-detail">
            <Text className="ws-name">{describeUsage(job)} · {jobStates[job.state]}</Text>
            <Text className="ws-muted">{job.created.replace("T", " ").slice(0, 19)} {job.model || ""}</Text>
            <Text selectable className="ws-muted">任务号 {job.jobId}</Text>
          </View>)}
          <Text selectable className="ws-muted">核账用空间号 {workspace}</Text>
        </>}
    </>}
  </View>;
}
