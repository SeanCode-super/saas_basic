import { useState } from "react";
import { Button, Input, Textarea } from "@saas-basics/ui";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { saveCustomerPromise } from "../../api/real-estate";
import { PromiseList } from "./PromiseList";
import { selectPromiseSuggestion, promiseDraft, promiseLabels, promisePayload, type PromiseBook, type Suggestion } from "../../../../../shared/real-estate/customer-promises";

interface Props {
  id: number;
  book: PromiseBook;
  suggestions: Suggestion[];
  disabled: boolean;
  onSave: (data: PromiseBook) => void;
}

export function CustomerPromises({ id, book, suggestions, disabled, onSave }: Props) {
  const [draft, setDraft] = useState<ReturnType<typeof promiseDraft>>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pending = book.items.filter(p => p.status === "TODO").length;
  const canEdit = book.canEdit && !disabled && !saving;

  async function submit() {
    if (!canEdit || !draft) return;
    setSaving(true);
    setError("");
    try {
      const result = await saveCustomerPromise(id, promisePayload(draft));
      if (!result?.items) throw new Error("未确认保存结果，请刷新核对");
      onSave(result);
      setDraft(undefined);
      window.dispatchEvent(new CustomEvent("re-refresh-reminders"));
      window.dispatchEvent(new CustomEvent("re-customer-promises-changed"));
    } catch (e) {
      setError(extractApiErrorMessage(e, e instanceof Error ? e.message : "请刷新核对后重试"));
    } finally { setSaving(false); }
  }

  if (!book.canEdit && !book.items.length) return null;
  return <section aria-label="客户承诺" className="space-y-2 border-t border-line pt-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">客户承诺 · {pending} 项待答复</h3>
      {canEdit && !draft && <Button type="button" size="xs" variant="soft"
        onClick={() => { setError(""); setDraft(promiseDraft("create")); }}>新增承诺</Button>}
    </div>
    {draft && <div className="space-y-2 rounded-lg border border-line bg-surface p-3">
      <p className="font-medium">{promiseLabels[draft.kind]}　{draft.kind !== "create" && draft.title}</p>
      {draft.kind === "create" ? <>
        {suggestions.length > 0 && <div className="flex flex-wrap gap-1.5">
          {suggestions.map((v,i) => <Button type="button" size="xs" variant="outline" key={i} disabled={saving}
            title={v.title} onClick={() => setDraft(selectPromiseSuggestion(draft,v))}>
            {v.label} · {v.title.slice(0,12)}{v.title.length > 12 && "…"}
          </Button>)}
        </div>}
        <Input aria-label="承诺事项" disabled={saving} maxLength={180} placeholder="例如，向案场核实车位租金后回复客户"
          value={draft.title} onChange={e => setDraft({...draft,title:e.target.value})} />
      </> : <Textarea aria-label={draft.kind==="answer" ? "实际答复" : "变更原因"} maxLength={240}
        disabled={saving} placeholder={draft.kind==="answer" ? "登记已向客户回复的内容" : "填写改期或取消的原因"}
        value={draft.note} onChange={e => setDraft({...draft,note:e.target.value})} />}
      {(draft.kind==="create" || draft.kind==="postpone") && <label className="block space-y-1">
        <span>答复期限</span>
        <Input className="min-w-0" type="datetime-local" aria-label="答复期限" disabled={saving}
          value={draft.date && draft.time ? draft.date+"T"+draft.time : ""}
          onChange={e => setDraft({...draft,date:e.target.value.slice(0,10),time:e.target.value.slice(11,16)})} />
      </label>}
      <p className="text-fg-muted">只记入内部计划，不发送消息，不修改原回访。</p>
      {error && <p role="alert" className="text-danger">{error}</p>}
      <div className="flex gap-2">
        <Button type="button" size="xs" variant="primary" disabled={!canEdit} onClick={() => void submit()}>{saving ? "保存中…" : "确认保存"}</Button>
        <Button type="button" size="xs" variant="outline" disabled={saving} onClick={() => setDraft(undefined)}>返回</Button>
      </div>
    </div>}
    {!!book.items.length && <PromiseList items={book.items} canEdit={canEdit && !draft}
      onAction={(item,kind) => {setError(""); setDraft(promiseDraft(kind,item));}} />}
  </section>;
}
