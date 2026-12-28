import { useEffect, useState } from "react";
import { Button, Picker, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { mobileWorkUrl } from "@/utils/re-navigation";
import { reGet } from "@/utils/re-queues";
import "./funnel.scss";
import { bucketTitle, funnelNote, ownerLabel, type FunnelProps, type FunnelPage, type FunnelQuery, type FunnelSelection }
  from "../../../../shared/real-estate/funnel";

export default function FunnelPanel({ stages, month, deptId }: FunnelProps) {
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
    reGet<FunnelPage>("cockpit/funnel", { ...query }).then(page => {
      if (active) setData(page);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [query]);

  return <View className="mc-card mc-cohort">
    <Text className="mc-title">{month} 建档客户 · 成交进度</Text>
    <Text className="cohort-note">{funnelNote}</Text>
    <View className="cohort-line"><Text>阶段</Text><Text>达成 / 占比</Text><Text>推进中</Text><Text>已流失</Text></View>
    {stages.map(s => <View key={s.stageKey} className="cohort-line">
      <Text>{s.stageLabel}</Text><Text>{s.count} / {Number(s.conversionPct)}%</Text>
      {(["OPEN","LOST"] as const).map(status => {
        const count = status === "OPEN" ? s.openCount : s.lostCount;
        return <Button key={status} disabled={!Number(count)} size="mini"
          className={query?.stage === s.stageKey && query.status === status ? "picked" : ""}
          onClick={() => select({ stage: s.stageKey, status })}>{count}</Button>;
      })}
    </View>)}
    {!query && <Text className="cohort-note">点推进中或已流失的数字查看客户</Text>}
    {query && <>
      <Text className="mc-strong">{bucketTitle(stages,query)}</Text>
      {failed ? <Button size="mini" onClick={() => load({...query})}>读取失败，重试</Button> :
        !data ? <Text>正在读取名单…</Text> : <>
          <Picker mode="selector" range={["全部顾问",...data.owners.map(ownerLabel)]}
            value={data.owners.findIndex(o => o.ownerId === query.ownerId)+1}
            onChange={e => load({...query,page:1,ownerId:data.owners[Number(e.detail.value)-1]?.ownerId})}>
            <View className="mc-pick">{data.owners.find(o => o.ownerId === query.ownerId)?.ownerName || "选择顾问"} · {data.total} 组 ⌄</View>
          </Picker>
          {!data.total && <Text>名单已变化，请刷新看板</Text>}
          {data.items.map(r => <View className="cohort-person" key={r.id}
            onClick={() => void Taro.navigateTo({url:mobileWorkUrl("customers","opportunities",r.id)})}>
            <Text className="mc-strong">{r.title} · {r.ownerName || "顾问未命名"} ›</Text>
            <Text>{r.nextStep}</Text>
          </View>)}
          {data.pages > 1 && <View className="mc-between">
            <Button size="mini" disabled={data.page <= 1} onClick={() => load({...query,page:data.page-1})}>上一页</Button>
            <Text>{data.page} / {data.pages}</Text>
            <Button size="mini" disabled={data.page >= data.pages} onClick={() => load({...query,page:data.page+1})}>下一页</Button>
          </View>}
        </>}
    </>}
  </View>;
}
