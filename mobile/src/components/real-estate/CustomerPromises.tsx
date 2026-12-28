import { useState } from "react";
import { Button, Input, Picker, Text, Textarea, View } from "@tarojs/components";
import { rePost } from "@/utils/re-queues";
import { selectPromiseSuggestion, promiseDraft, promiseLabels, promisePayload, historyLabel, displayTime,
  type PromiseBook, type Suggestion } from "../../../../shared/real-estate/customer-promises";

interface Props {
  id: number;
  book: PromiseBook;
  suggestions: Suggestion[];
  disabled: boolean;
  onSave: (data: PromiseBook) => void;
}

export function CustomerPromises({ id, book, suggestions, disabled, onSave }: Props) {
  const [draft,setDraft] = useState<ReturnType<typeof promiseDraft>>();
  const [saving,setSaving] = useState(false);
  const [history,setHistory] = useState(false);
  const [error,setError] = useState("");
  const pending = book.items.filter(p => p.status==="TODO");
  const closed = book.items.filter(p => p.status!=="TODO");
  const canEdit = book.canEdit && !disabled && !saving;

  async function submit() {
    if (!canEdit || !draft) return;
    setSaving(true);
    setError("");
    try {
      const result = await rePost<PromiseBook>("opportunities/"+id+"/sales-brief/promises", promisePayload(draft));
      if (!result?.items) throw new Error("未确认保存结果，请刷新核对");
      onSave(result);
      setDraft(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败，请刷新核对后重试");
    } finally { setSaving(false); }
  }

  if (!book.canEdit && !book.items.length) return null;
  return <View className="re-deal-checks re-customer-promises">
    <View className="promises-head">
      <Text className="re-card-title">客户承诺 · {pending.length} 项待答复</Text>
      {canEdit && !draft && <Button className="promise-add" size="mini"
        onClick={() => {setError(""); setDraft(promiseDraft("create"));}}>新增承诺</Button>}
    </View>
    {draft && <View className="re-note-review">
      <Text>{promiseLabels[draft.kind]}　{draft.kind!=="create" && draft.title}</Text>
      {draft.kind === "create" ? <>
        {suggestions.map((v,i) => <Button size="mini" key={i} disabled={saving}
          onClick={() => setDraft(selectPromiseSuggestion(draft,v))}>{v.label} · {v.title.slice(0,14)}{v.title.length>14 && "…"}</Button>)}
        <Input value={draft.title} disabled={saving} maxlength={180} placeholder="填写答应客户的事项"
          onInput={e => setDraft({...draft,title:e.detail.value})}/>
      </> : <Textarea value={draft.note} maxlength={240} disabled={saving} autoHeight
        placeholder={draft.kind==="answer" ? "填写已答复内容" : "请填写变更原因"}
        onInput={e => setDraft({...draft,note:e.detail.value})}/>}
      {(draft.kind==="create" || draft.kind==="postpone") && <>
        <Text>答复期限</Text>
        <Picker mode="date" disabled={saving} value={draft.date} onChange={e => setDraft({...draft,date:String(e.detail.value)})}>
          <View className="note-choice">{draft.date || "选择日期"}</View>
        </Picker>
        <Picker mode="time" disabled={saving} value={draft.time} onChange={e => setDraft({...draft,time:String(e.detail.value)})}>
          <View className="note-choice">{draft.time || "选择时间"}</View>
        </Picker>
      </>}
      <Text className="re-meta">仅记入内部计划，不发送消息，不修改原回访。</Text>
      {!!error && <Text className="note-error">{error}</Text>}
      <View className="promise-edit-actions">
        <Button size="mini" className="promise-primary" disabled={!canEdit} onClick={() => void submit()}>{saving ? "保存中…" : "确认保存"}</Button>
        <Button size="mini" disabled={saving} onClick={() => setDraft(undefined)}>返回</Button>
      </View>
    </View>}
    {pending.map(item => <View className="re-deal-section" key={item.id}>
      <View className="promise-time">
        <Text className={item.overdue ? "note-error" : "re-meta"}>{displayTime(item.dueAt)}</Text>
        {item.overdue && <Text className="promise-late">已逾期</Text>}
        <Text className="promise-source">{item.source}</Text>
      </View>
      <Text className="promise-title">{item.title}</Text>
      {!!item.note && <Text className="re-meta">改期原因　{item.note}</Text>}
      {canEdit && !draft && <View className="re-brief-buttons">
        {(["answer","postpone","cancel"] as const).map(kind => <Button key={kind} size="mini"
          className={kind==="answer" ? "promise-primary" : ""}
          onClick={() => {setError(""); setDraft(promiseDraft(kind,item));}}>{promiseLabels[kind]}</Button>)}
      </View>}
    </View>)}
    {closed.length>0 && <Button className="promise-history" size="mini" onClick={() => setHistory(!history)}>{history ? "收起" : "查看"}处理记录（{closed.length}）</Button>}
    {history && closed.map(p => <View key={p.id} className="re-deal-section">
      <Text>{historyLabel[p.status]} · {p.title}</Text>
      <Text className="re-meta">{p.source} · 原定 {displayTime(p.dueAt)}{p.resolvedAt && " · 处理于 " + displayTime(p.resolvedAt)}</Text>
      <Text>{p.note}</Text>
    </View>)}
  </View>;
}
