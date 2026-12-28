import { AdvisorMemoPanel } from "../workbench/AdvisorMemoPanel";
import { advisorMemoApi } from "../workbench/advisorMemoApi";
import { useEffect, useRef, useState } from "react";
import { Button, Input, Textarea } from "@saas-basics/ui";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { saveReviewedNote } from "../../api/real-estate";
import { channels, currentPlan, deciderChoices, edits, fieldHint, reviewNote, reviewedPayload,
  type NoteProfile, type Patch, type Review } from "../../../../../shared/real-estate/reviewed-note";

interface Props { profile: NoteProfile; canUpdate: boolean; onSaved: () => void }

export default function ReviewedNote({ profile, canUpdate, onSaved }: Props) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [channel, setChannel] = useState("");
  const [draft, setDraft] = useState<Review>();
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shortMemo, setShortMemo] = useState(false);
  const [done, setDone] = useState(false);
  const mounted = useRef(true);
  const saving = useRef(false);
  const members = deciderChoices(profile);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function changeText(value: string) {
    setText(value);
    setDraft(undefined);
    setConfirmed(false);
    setError("");
  }

  function change(update: Partial<Review>) {
    if (draft) setDraft({ ...draft, ...update });
    setConfirmed(false);
    setError("");
  }

  function toggle(key: Patch) {
    if (draft) change({ selected: { ...draft.selected, [key]: !draft.selected[key] } });
  }

  async function save() {
    if (!draft || saving.current || done) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const payload = reviewedPayload(profile,text,channel,draft,confirmed,canUpdate);
      const saved = await saveReviewedNote(profile.id,payload);
      if (!saved) throw new Error("保存未确认，请刷新核对记录");
    } catch (e) {
      setError(extractApiErrorMessage(e, e instanceof Error ? e.message : "保存失败，请核对后重试"));
      saving.current = false;
      setBusy(false);
      return;
    }
    if (mounted.current) {
      setDone(true);
      onSaved();
    }
  }

  if (done) return <p>跟进已保存，请刷新查看最新档案。</p>;
  const pick = (key: Patch, label: string) => <label className="flex items-center gap-2 font-medium">
    <input type="checkbox" disabled={busy} checked={!!draft?.selected[key]} onChange={() => toggle(key)} />{label}
  </label>;
  return <div className="space-y-2">
    <Button size="xs" variant="soft" disabled={busy} aria-expanded={open}
      onClick={() => setOpen(!open)}>{open ? "收起口述跟进" : "口述跟进"}</Button>
    {open && <div className="space-y-3 rounded-lg border border-line bg-surface p-3">
      <p>仅记录已完成的有效沟通。摘要会同步到 CRM，保存前请核对。</p>
      <Button size="xs" variant="outline" disabled={busy} onClick={() => setShortMemo(!shortMemo)}>
        {shortMemo ? "返回有效沟通记录" : "带看后两分钟复盘"}
      </Button>
      {shortMemo ? <AdvisorMemoPanel key={profile.id} opportunity={profile.id} call={advisorMemoApi} onSaved={onSaved} /> : <>
      <Textarea rows={3} value={text} disabled={busy} maxLength={500}
        placeholder="用输入法语音或粘贴文字，例如：预算上限230万，想要朝南三居，明天下午三点发户型图"
        onChange={e => changeText(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        {channels.map(c => <Button key={c.value} size="xs" disabled={busy} variant={c.value === channel ? "soft" : "outline"}
          aria-pressed={c.value === channel} onClick={() => {setChannel(c.value);setConfirmed(false);}}>{c.label}</Button>)}
        {!draft && <Button size="xs" variant="primary" disabled={!text.trim()}
          onClick={() => setDraft(reviewNote(text))}>提取并核对</Button>}
      </div>
      {draft && <>
        {canUpdate ? <>
          <p className="font-semibold">只更新勾选的项目，修改摘要后需重新提取</p>
          {edits.map(field => (field.key !== "budgetMax" || profile.budgetCurrency === "CNY") &&
            <div key={field.key} className="space-y-1">
              {pick(field.key,field.label)}
              {fieldHint(field.key,profile) && <p className="text-fg-secondary">{fieldHint(field.key,profile)}</p>}
              <Input value={draft[field.key]} disabled={busy} maxLength={field.limit} placeholder="未提取，可手动补充"
                onChange={e => change({[field.key]:e.target.value})} />
            </div>)}
          {pick("decider","补充决策人（保留原角色）")}
          {draft.decider && draft.member !== "new" && <p>口述提到　{draft.decider}</p>}
          <select className="w-full rounded-md border border-line bg-surface p-2" disabled={busy} value={draft.member}
            onChange={e => change({member:e.target.value})}>
            {members.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
          {draft.member === "new" && <Input disabled={busy} maxLength={30} value={draft.decider}
            placeholder="新成员称谓" onChange={e => change({decider:e.target.value})}/>}
        </> : <p>当前权限可保存跟进与计划，不能修改客户资料。</p>}
        {pick("plan","新增回访待办并更新下一步")}
        <p className="text-fg-secondary">原计划　{currentPlan(profile)}。已有待办会保留。</p>
        <Input disabled={busy} value={draft.nextAction} maxLength={150} placeholder="下一步安排"
          onChange={e => change({nextAction:e.target.value})} />
        <div className="flex flex-wrap gap-2">
          <Input className="w-auto" type="date" disabled={busy} value={draft.date} onChange={e => change({date:e.target.value})} />
          <Input className="w-auto" type="time" disabled={busy} value={draft.time} onChange={e => change({time:e.target.value})} />
        </div>
        <label className="flex gap-2"><input type="checkbox" checked={confirmed} disabled={busy || !channel}
          onChange={() => setConfirmed(!confirmed)} />{channel ? "已核对本次有效沟通和勾选项" : "请先选择联系渠道"}</label>
        <Button size="sm" variant="primary" disabled={busy || !confirmed} onClick={() => void save()}>
          {busy ? "正在保存…" : "保存跟进及勾选项"}
        </Button>
      </>}
      {error && <p role="alert" className="text-danger">{error}</p>}
      </>}
    </div>}
  </div>;
}
