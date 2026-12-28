import { extractNote } from "./dictation";

export interface NoteProfile {
  id: number;
  version: number;
  budgetCurrency?: string;
  budgetMin?: number;
  budgetMax?: number;
  blockersText?: string;
  nextAction?: string;
  nextActionDueAt?: string;
  familyMembers: { id: number; salutation: string; roles: string[] }[];
}
export const channels = [
  { value: "CALL", label: "电话" }, { value: "WECHAT", label: "微信" }, { value: "ONSITE", label: "面谈" }
];
export const edits = [
  { key: "budgetMax", label: "更新总价上限（元）", limit: 15 },
  { key: "preference", label: "新增优先需求", limit: 200 },
  { key: "concern", label: "追加顾虑", limit: 200 }
] as const;
export type Patch = typeof edits[number]["key"] | "decider" | "plan";

export function reviewNote(text: string, now = new Date()) {
  const parsed = extractNote(text.trim(), now);
  return {
    budgetMax: parsed.budgetMax || "", preference: parsed.preference || "", concern: parsed.concern || "",
    decider: parsed.decider || "", member: "", nextAction: parsed.nextAction || "",
    date: parsed.nextDueAt?.slice(0,10) || "", time: parsed.nextDueAt?.slice(11,16) || "",
    selected: {} as Partial<Record<Patch, boolean>>
  };
}
export type Review = ReturnType<typeof reviewNote>;

export function currentPlan(p: NoteProfile) {
  return [p.nextActionDueAt?.replace("T"," ").slice(0,16),p.nextAction].filter(Boolean).join(" · ") || "暂无回访安排";
}
export function fieldHint(key: Patch, p: NoteProfile) {
  if (key === "budgetMax") return p.budgetMax == null ? "原上限未填" : "原上限 " + p.budgetMax + " 元";
  if (key === "concern" && p.blockersText) return "保留原顾虑 · " + p.blockersText;
  return "";
}
export function deciderChoices(p: NoteProfile) {
  return [{value:"",label:"请核对家庭成员"}, ...p.familyMembers.map((m,i) => ({
    value:String(m.id), label:(m.salutation || "成员") + " · 家庭成员 " + (i+1)
  })),{value:"new",label:"新增家庭成员"}];
}

export function reviewedPayload(profile: NoteProfile, text: string, channel: string, review: Review,
    confirmed: boolean, canUpdate: boolean, now = Date.now()) {
  const summary = text.trim();
  const { selected, member } = review;
  if (!confirmed || !summary || summary.length > 500 || !channels.some(c => c.value === channel))
    throw new Error("请核对沟通摘要、渠道并确认有效沟通");
  if (!canUpdate && (selected.budgetMax || selected.preference || selected.concern || selected.decider))
    throw new Error("当前无权修改客户档案");
  const patch: Record<string, string | number> = {};
  for (const field of edits) {
    if (!selected[field.key]) continue;
    const value = review[field.key].trim();
    if (!value || value.length > field.limit) throw new Error("请核对" + field.label);
    if (field.key === "budgetMax" && (profile.budgetCurrency !== "CNY" ||
        !/^[0-9]{1,12}(?:\.[0-9]{1,2})?$/.test(value) || Number(value) <= 0 ||
        (profile.budgetMin != null && Number(value) < profile.budgetMin)))
      throw new Error("请以元填写预算上限，不得低于原下限");
    patch[field.key] = value;
  }
  if (selected.decider) {
    if (member === "new") {
      const name = review.decider.trim();
      if (!name || name.length > 30 || profile.familyMembers.some(m => m.salutation === name))
        throw new Error("请填写新成员称谓，已有成员请直接选择");
      patch.newDecider = name;
    } else {
      const existing = profile.familyMembers.find(m => String(m.id) === member);
      if (!existing) throw new Error("请核对决策人对应的家庭成员");
      patch.deciderId = existing.id;
    }
  }
  if (selected.plan) {
    const due = review.date + "T" + review.time + ":00";
    if (!review.nextAction.trim() || review.nextAction.length > 150 || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:00$/.test(due) ||
      !(Date.parse(due) > now)) throw new Error("请填写下一步并选择未来的回访时间");
    patch.nextDueAt = due;
    patch.nextAction = review.nextAction.trim();
    if (profile.nextAction != null) patch.priorAction = profile.nextAction;
    if (profile.nextActionDueAt) patch.priorDueAt = profile.nextActionDueAt.replace(" ","T");
  }
  return { expectedVersion:profile.version, summary, channel, confirmedEffective:true, ...patch };
}

interface Recognition {
  lang: string;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: () => void;
  onend: () => void;
  start(): void;
  stop(): void;
  abort(): void;
}

export function speechEngine() {
  type Speech = new () => Recognition;
  const browser = globalThis as typeof globalThis & { SpeechRecognition?: Speech; webkitSpeechRecognition?: Speech };
  return browser.SpeechRecognition || browser.webkitSpeechRecognition;
}
export function dictate(onText: (value: string) => void, onError: (reason: string) => void, onEnd: () => void) {
  const Engine = speechEngine();
  if (!Engine) throw new Error("请用输入法语音或粘贴文字");
  const mic = new Engine();
  mic.lang = "zh-CN";
  let active = true;
  mic.onresult = e => {
    if (active) onText(Array.from(e.results, row => row[0].transcript).join(""));
  };
  mic.onerror = () => { if (active) onError("语音识别失败，请检查麦克风权限或用输入法语音"); };
  mic.onend = () => { if (active) onEnd(); active = false; };
  mic.start();
  return { stop: () => mic.stop(), cancel: () => { active = false; mic.abort(); } };
}
