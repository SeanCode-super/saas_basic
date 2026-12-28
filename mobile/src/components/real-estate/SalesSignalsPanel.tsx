import { useState } from "react";
import { Button, Picker, Text, Textarea, View } from "@tarojs/components";
import { rePost } from "@/utils/re-queues";
import type { SalesBrief } from "../../../../shared/real-estate/sales-brief";
import { ended, feedbackPayload, notePrompt, price, quoteDraft, quoteView, responseOptions, responses,
  signalPath, stamp, type QuoteDraft, type SalesSignals } from "../../../../shared/real-estate/sales-signals";

interface Props {
  id: number;
  book: SalesSignals;
  disabled: boolean;
  onSave: (data: SalesBrief) => void;
}

export default function SalesSignalsPanel({ id, book, disabled, onSave }: Props) {
  const [draft, setDraft] = useState<QuoteDraft>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [allChanges,setAllChanges] = useState(false);
  const [history, setHistory] = useState<number>();
  const [all, setAll] = useState(false);
  const canEdit = book.canEdit && !disabled && !saving;

  async function submit(changeId?: number) {
    if (!canEdit || (!changeId && !draft)) return;
    setError("");
    setSaving(true);
    try {
      const data = await rePost<SalesBrief>(signalPath(id,changeId), changeId ? {} : feedbackPayload(draft!));
      if (!data?.plan) throw new Error("未确认保存结果，请刷新核对");
      setDraft(undefined);
      onSave(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "请刷新客户档案后重试");
    } finally { setSaving(false); }
  }

  if (!book.changes.length && !book.quotes.length) return null;
  return <View className="re-deal-checks re-customer-promises re-sales-signals">
    {book.changes.length>0 && <>
      <Text className="re-card-title">房源变化 · {book.changes.length} 套</Text>
      <Text className="re-meta">核实当前房态后标记，系统只移除本次提醒。</Text>
    </>}
    {book.changes.slice(0,allChanges ? undefined : 3).map(c=><View key={c.id} className="re-deal-section">
      <View className="promises-head">
        <Text className="promise-title">{c.projectName} {c.unitLabel}</Text>
        <Text className="promise-source">{c.reason}</Text>
      </View>
      <Text className="change-price">{c.beforePrice!=null && Number(c.beforePrice)>Number(c.price)
        ? price(c.beforePrice,c.currency)+" → " : ""}{price(c.price,c.currency)}</Text>
      <Text className="re-meta">{c.evidence}</Text>
      <View className="promises-head">
        <Text className="re-meta">{stamp(c.changeTime)}</Text>
        {book.canEdit && !draft && <Button size="mini" className="promise-add" disabled={!canEdit}
          onClick={()=>void submit(c.id)}>已核对</Button>}
      </View>
    </View>)}
    {book.changes.length>3 && <Button className="promise-history" size="mini"
      onClick={()=>setAllChanges(!allChanges)}>{allChanges ? "收起房源" : "查看全部房源变化"}</Button>}
    {!!error && !draft && <Text className="note-error">{error}</Text>}
    {book.quotes.length>0 && <Text className="re-card-title">报价跟进 · {book.quotes.length} 份</Text>}
    {book.quotes.slice(0,all ? undefined : 3).map(q => {
      const v=quoteView(q);
      return <View key={q.quoteId} className="re-deal-section">
        <View className="promises-head">
          <Text className="promise-title">{q.projectName} {q.unitLabel}</Text>
          <Text className="change-price">{price(q.amount,q.currency)}</Text>
        </View>
        <Text className="re-meta">{v.reference} · 有效至 {stamp(q.validUntil)}</Text>
        {!!v.warning && <Text className="note-error">{v.warning}</Text>}
        <View className="promise-time">
          <Text className="promise-source">{v.status}</Text>
          {!!v.current?.nextAt && <Text className={v.overdue ? "note-error" : "re-meta"}>
            {v.overdue ? "跟进已到期" : "下次跟进"}　{stamp(v.current.nextAt)}</Text>}
        </View>
        {!!v.current && <Text><Text className="re-meta">{stamp(v.current.recordedAt)}　</Text>{v.current.note}</Text>}
        <View className="promise-time">
          {canEdit && !draft && !!v.button && <Button size="mini" className="promise-add"
            onClick={()=>{setDraft(quoteDraft(q));setError("");}}>{v.button}</Button>}
          {q.events.length>1 && <Button size="mini" onClick={()=>setHistory(history===q.quoteId ? undefined : q.quoteId)}>
            {history===q.quoteId ? "收起" : "更早记录"}（{q.events.length-1}）</Button>}
        </View>
        {history===q.quoteId && q.events.slice(1).map(e=><View key={e.id} className="feedback-log">
          <Text className="re-meta">{stamp(e.recordedAt)} · {e.label}</Text>
          <Text>{e.note}</Text>
          {!!e.nextAt && <Text className="re-meta">安排跟进　{stamp(e.nextAt)}</Text>}
        </View>)}
        {draft?.quoteId===q.quoteId && <View className="re-note-review">
          {draft.previousId>0 ? <>
            <Text>本次跟进结果</Text>
            <View className="promise-edit-actions">
              {responseOptions.map(code=><Button key={code} size="mini" disabled={saving}
                className={code===draft.response ? "promise-primary" : ""}
                onClick={()=>{setError("");setDraft({...draft,response:code});}}>{responses[code]}</Button>)}
            </View>
          </> : <Text>确认已将这份报价发给客户</Text>}
          <Textarea autoHeight disabled={saving} maxlength={360} value={draft.note}
            placeholder={notePrompt(draft.response)} onInput={e=>setDraft({...draft,note:e.detail.value})}/>
          {!ended(draft.response) && <>
            <Text>下次跟进时间</Text>
            <Picker mode="date" disabled={saving} value={draft.date}
              onChange={e=>setDraft({...draft,date:String(e.detail.value)})}>
              <View className="note-choice">{draft.date || "选择日期"}</View>
            </Picker>
            <Picker mode="time" disabled={saving} value={draft.time}
              onChange={e=>setDraft({...draft,time:String(e.detail.value)})}>
              <View className="note-choice">{draft.time || "选择时间"}</View>
            </Picker>
          </>}
          <Text className="re-meta">{draft.response==="DECLINED" ? "停止本单跟进及该房号的变化提醒，请先确认客户已明确拒绝。" :
            ended(draft.response) ? "结束这份报价的提醒，保留跟进记录。" :
            "仅登记跟进，系统不会发送报价或修改原回访。"}</Text>
          {!!error && <Text className="note-error">{error}</Text>}
          <View className="promise-edit-actions">
            <Button size="mini" className="promise-primary" disabled={!canEdit}
              onClick={()=>void submit()}>{saving ? "保存中…" : "保存记录"}</Button>
            <Button size="mini" disabled={saving} onClick={()=>{setDraft(undefined); setError("");}}>返回</Button>
          </View>
        </View>}
      </View>;
    })}
    {book.quotes.length>3 && !draft && <Button size="mini" className="promise-history"
      onClick={()=>setAll(!all)}>{all ? "收起" : "查看全部报价"}</Button>}
  </View>;
}
