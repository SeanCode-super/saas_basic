import { useState } from "react";
import { Button, Input, Textarea } from "@saas-basics/ui";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { saveSalesSignal } from "../../api/real-estate";
import { InventoryChanges } from "./InventoryChanges";
import type { SalesBrief } from "../../../../../shared/real-estate/sales-brief";
import { ended, feedbackPayload, notePrompt, price, quoteDraft, quoteView, responseOptions, responses,
  signalPath, stamp, type QuoteDraft, type SalesSignals } from "../../../../../shared/real-estate/sales-signals";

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
  const [all, setAll] = useState(false);
  const canEdit = book.canEdit && !disabled && !saving;

  async function submit(changeId?: number) {
    if (!canEdit || (!changeId && !draft)) return;
    setError("");
    setSaving(true);
    try {
      const data = await saveSalesSignal(signalPath(id,changeId), changeId ? {} : feedbackPayload(draft!));
      if (!data?.plan) throw new Error("未确认保存结果，请刷新核对");
      setDraft(undefined);
      onSave(data);
      window.dispatchEvent(new CustomEvent("re-sales-signals-changed"));
    } catch (e) {
      setError(extractApiErrorMessage(e,e instanceof Error ? e.message : "请刷新客户档案后重试"));
    } finally { setSaving(false); }
  }

  if (!book.changes.length && !book.quotes.length) return null;
  return <section aria-label="房源变化与报价跟进" className="min-w-0 space-y-2 border-t border-line pt-2 text-xs leading-5">
    <InventoryChanges items={book.changes} canEdit={book.canEdit && !draft} saving={saving || disabled}
      onReview={item => void submit(item.id)} />
    {error && !draft && <p role="alert" className="text-danger">{error}</p>}
    {!!book.quotes.length && <h3 className="font-semibold text-fg">报价跟进 · {book.quotes.length} 份</h3>}
    {book.quotes.slice(0, all ? undefined : 3).map(q => {
      const v = quoteView(q);
      return <article key={q.quoteId} className="min-w-0 space-y-1.5 break-words rounded-lg border border-line bg-surface p-3">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <strong className="text-sm text-fg">{q.projectName} {q.unitLabel}</strong>
          <span className="font-semibold tabular-nums text-fg">{price(q.amount,q.currency)}</span>
        </div>
        <p className="text-fg-muted">{v.reference} · 有效至 {stamp(q.validUntil)}</p>
        {v.warning && <p className="text-danger">{v.warning}</p>}
        <div className="flex flex-wrap items-center justify-between gap-1">
          <strong className="text-brand-text">{v.status}</strong>
          {v.current?.nextAt && <span className={v.overdue ? "text-danger":"text-fg-secondary"}>
            {v.overdue ? "跟进已到期" : "下次跟进"}　{stamp(v.current.nextAt)}</span>}
        </div>
        {v.current && <p className="whitespace-pre-wrap"><span className="text-fg-muted">{stamp(v.current.recordedAt)}　</span>{v.current.note}</p>}
        {q.events.length>1 && <details>
          <summary className="cursor-pointer text-fg-secondary">更早记录（{q.events.length-1}）</summary>
          {q.events.slice(1).map(e => <div className="mt-1 border-l-2 border-line pl-2" key={e.id}>
            <p>{stamp(e.recordedAt)} · {e.label}</p>
            <p className="whitespace-pre-wrap text-fg-secondary">{e.note}</p>
            {e.nextAt && <p className="text-fg-muted">安排跟进　{stamp(e.nextAt)}</p>}
          </div>)}
        </details>}
        {canEdit && !draft && v.button && <Button type="button" size="xs" variant="soft"
          onClick={() => { setDraft(quoteDraft(q)); setError(""); }}>{v.button}</Button>}
        {draft?.quoteId===q.quoteId && <div className="space-y-2 border-t border-line pt-2">
          {draft.previousId>0 ? <fieldset disabled={saving} className="flex flex-wrap gap-1.5">
            <legend className="mb-1 font-medium">本次跟进结果</legend>
            {responseOptions.map(code => <Button key={code} type="button" size="xs"
              aria-pressed={code===draft.response} variant={code===draft.response ? "primary" : "outline"}
              onClick={()=>{setError("");setDraft({...draft,response:code});}}>{responses[code]}</Button>)}
          </fieldset> : <p className="font-semibold">确认已将这份报价发给客户</p>}
          <Textarea disabled={saving} aria-label="跟进说明" maxLength={360} rows={2}
            placeholder={notePrompt(draft.response)} value={draft.note} onChange={e=>setDraft({...draft,note:e.target.value})}/>
          {!ended(draft.response) && <label className="block space-y-1">下次跟进时间
            <Input type="datetime-local" disabled={saving} aria-label="下次跟进时间" className="min-w-0"
              value={draft.date && draft.time ? draft.date+"T"+draft.time : ""}
              onChange={e=>setDraft({...draft,date:e.target.value.slice(0,10),time:e.target.value.slice(11,16)})} />
          </label>}
          <p className="text-fg-muted">{draft.response==="DECLINED" ? "停止本单跟进及该房号的变化提醒，请先确认客户已明确拒绝。" :
            ended(draft.response) ? "结束这份报价的提醒，保留跟进记录。" :
            "仅登记跟进，系统不会发送报价或修改原回访。"}</p>
          {error && <p className="text-danger" role="alert">{error}</p>}
          <div className="flex gap-2">
            <Button type="button" size="xs" variant="primary" disabled={!canEdit}
              onClick={() => void submit()}>{saving ? "保存中…" : "保存记录"}</Button>
            <Button type="button" size="xs" variant="outline" disabled={saving}
              onClick={() => {setDraft(undefined);setError("");}}>返回</Button>
          </div>
        </div>}
      </article>;
    })}
    {book.quotes.length>3 && !draft && <Button type="button" size="xs" variant="link"
      onClick={()=>setAll(!all)}>{all ? "收起" : "查看全部报价"}</Button>}
  </section>;
}
