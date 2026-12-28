import ReMobileAdvisorMemo from "./ReMobileAdvisorMemo";
import { useEffect, useRef, useState } from "react";
import { Button, Input, Picker, Text, Textarea, View } from "@tarojs/components";
import { rePost } from "@/utils/re-queues";
import { channels, currentPlan, deciderChoices, edits, fieldHint, reviewNote, reviewedPayload,
  type NoteProfile, type Patch, type Review } from "../../../../shared/real-estate/reviewed-note";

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
      const saved = await rePost<boolean>("opportunities/" + profile.id + "/sales-brief/reviewed-note",payload);
      if (!saved) throw new Error("保存未确认，请刷新核对记录");
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败，请核对后重试");
      saving.current = false;
      setBusy(false);
      return;
    }
    if (mounted.current) {
      setDone(true);
      onSaved();
    }
  }

  if (done) return <Text>跟进已保存，请刷新查看最新档案。</Text>;
  const pick = (key: Patch, label: string) => <Button size="mini" disabled={busy}
    type={draft?.selected[key] ? "primary" : undefined} onClick={() => toggle(key)}>
    {draft?.selected[key] ? "✓ " : "□ "}{label}
  </Button>;
  return <View className="re-note-review">
    <Button size="mini"  disabled={busy}
      onClick={() => setOpen(!open)}>{open ? "收起口述跟进" : "口述跟进"}</Button>
    {open && <View>
      <Text>仅记录已完成的有效沟通。摘要会同步到 CRM，保存前请核对。</Text>
      {process.env.TARO_ENV === "h5" && <>
        <Button size="mini" disabled={busy} onClick={() => setShortMemo(!shortMemo)}>
          {shortMemo ? "返回有效沟通记录" : "带看后两分钟复盘"}
        </Button>
        {shortMemo && <ReMobileAdvisorMemo key={profile.id} opportunity={profile.id} onSaved={onSaved} />}
      </>}
      {!shortMemo && <>
      <Textarea autoHeight value={text} disabled={busy} maxlength={500}
        placeholder="用输入法语音或粘贴文字，例如：预算上限230万，想要朝南三居，明天下午三点发户型图"
        onInput={e => changeText(e.detail.value)} />
      <View>
        {channels.map(c => <Button key={c.value} size="mini" disabled={busy} type={c.value === channel ? "primary" : undefined}
          onClick={() => {setChannel(c.value);setConfirmed(false);}}>{c.label}</Button>)}
        {!draft && <Button size="mini" type="primary" disabled={!text.trim()}
          onClick={() => setDraft(reviewNote(text))}>提取并核对</Button>}
      </View>
      {draft && <>
        {canUpdate ? <>
          <Text>只更新勾选的项目，修改摘要后需重新提取</Text>
          {edits.map(field => (field.key !== "budgetMax" || profile.budgetCurrency === "CNY") &&
            <View key={field.key}>
              {pick(field.key,field.label)}
              {fieldHint(field.key,profile) && <Text>{fieldHint(field.key,profile)}</Text>}
              <Input value={draft[field.key]} disabled={busy} maxlength={field.limit} placeholder="未提取，可手动补充"
                onInput={e => change({[field.key]:e.detail.value})} />
            </View>)}
          {pick("decider","补充决策人（保留原角色）")}
          {draft.decider && draft.member !== "new" && <Text>口述提到　{draft.decider}</Text>}
          <Picker mode="selector" disabled={busy} range={members.map(m => m.label)}
            value={members.findIndex(m => m.value === draft.member)}
            onChange={e => change({member:members[Number(e.detail.value)].value})}>
            <View className="note-choice">{members.find(m => m.value === draft.member)?.label} ⌄</View>
          </Picker>
          {draft.member === "new" && <Input disabled={busy} maxlength={30} value={draft.decider}
            placeholder="新成员称谓" onInput={e => change({decider:e.detail.value})}/>}
        </> : <Text>当前权限可保存跟进与计划，不能修改客户资料。</Text>}
        {pick("plan","新增回访待办并更新下一步")}
        <Text>原计划　{currentPlan(profile)}。已有待办会保留。</Text>
        <Input disabled={busy} value={draft.nextAction} maxlength={150} placeholder="下一步安排"
          onInput={e => change({nextAction:e.detail.value})} />
        <View>
          <Picker mode="date" disabled={busy} value={draft.date} onChange={e => change({date:String(e.detail.value)})}>
            <View className="note-choice">{draft.date || "选择日期"}</View>
          </Picker>
          <Picker mode="time" disabled={busy} value={draft.time} onChange={e => change({time:String(e.detail.value)})}>
            <View className="note-choice">{draft.time || "选择时间"}</View>
          </Picker>
        </View>
        <Button size="mini" disabled={busy || !channel} type={confirmed ? "primary" : undefined}
          onClick={() => setConfirmed(!confirmed)}>{channel ? (confirmed ? "✓ " : "□ ") + "已核对本次有效沟通和勾选项" : "请先选择联系渠道"}</Button>
        <Button size="mini" type="primary" disabled={busy || !confirmed} onClick={() => void save()}>
          {busy ? "正在保存…" : "保存跟进及勾选项"}
        </Button>
      </>}
      {error && <Text className="note-error">{error}</Text>}
      </>}
    </View>}
  </View>;
}
