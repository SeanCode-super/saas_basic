import { useEffect, useState } from "react";
import { Button } from "@saas-basics/ui";
import { getFunnelPage } from "../../api/real-estate";
import FunnelGrid from "./FunnelGrid";
import { bucketTitle, funnelNote, ownerLabel, type FunnelProps, type FunnelPage, type FunnelQuery, type FunnelSelection }
  from "../../../../../shared/real-estate/funnel";

export default function FunnelPanel({ stages, month, deptId, onOpen }: FunnelProps & { onOpen: (id: number) => void }) {
  const [query, setQuery] = useState<FunnelQuery>();
  const [data, setData] = useState<FunnelPage>();
  const [failed, setFailed] = useState(false);

  function load(next?: FunnelQuery) {
    setFailed(false);
    setData(undefined);
    setQuery(next);
  }

  function select(s: FunnelSelection) {
    const same = s.stage === query?.stage && s.status === query.status;
    load(same ? undefined : { ...s, month, deptId, page: 1 });
  }

  useEffect(() => {
    if (!query) return;
    let active = true;
    getFunnelPage(query).then(page => {
      if (active) setData(page);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [query]);

  return <section className="space-y-3 text-xs leading-5">
    <h3 className="text-sm font-semibold">{month} 建档客户 · 成交进度与流失</h3>
    <p className="text-fg-secondary">{funnelNote}</p>
    <FunnelGrid stages={stages} selected={query} onSelect={select} />
    {!query && <p className="text-fg-secondary">点击推进中或已流失的数字，按顾问查看客户名单。</p>}
    {query && <div className="space-y-2" aria-live="polite">
      <div className="flex items-center justify-between">
        <strong className="text-sm">{bucketTitle(stages,query)}</strong>
        <Button size="xs" variant="link" onClick={() => load()}>收起名单</Button>
      </div>
      {failed ? <div role="alert">名单读取失败 <Button size="xs" variant="link" onClick={() => load({...query})}>重试</Button></div> :
        !data ? <p>正在读取名单…</p> : <>
          <label>负责顾问
            <select className="mx-2 rounded-md border border-line bg-surface p-1.5" value={query.ownerId ?? ""}
              onChange={e => load({...query,page:1,ownerId:Number(e.target.value) || undefined})}>
              <option value="">全部顾问</option>
              {data.owners.map(o => <option key={o.ownerId} value={o.ownerId}>{ownerLabel(o)}</option>)}
            </select>
          </label>共 {data.total} 组
          {!data.total && <p>名单已变化，请刷新看板</p>}
          {data.items.map(r => <div key={r.id} className="flex items-center justify-between gap-2 border-t border-line pt-2">
            <div className="min-w-0 break-words">
              <strong>{r.title}</strong> · {r.ownerName || "顾问未命名"}
              <p className="text-fg-secondary">{r.nextStep}</p>
            </div>
            <Button size="xs" variant="soft" onClick={() => onOpen(r.id)}>看档案</Button>
          </div>)}
          {data.pages > 1 && <div className="flex items-center justify-end gap-3">
            <Button size="xs" variant="outline" disabled={data.page <= 1} onClick={() => load({...query,page:data.page-1})}>上一页</Button>
            {data.page} / {data.pages}
            <Button size="xs" variant="outline" disabled={data.page >= data.pages} onClick={() => load({...query,page:data.page+1})}>下一页</Button>
          </div>}
        </>}
    </div>}
  </section>;
}
