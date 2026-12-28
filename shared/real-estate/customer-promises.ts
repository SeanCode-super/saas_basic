import type { SalesBrief } from "./sales-brief";

export interface CustomerPromise {
  id: number;
  title: string;
  dueAt: string;
  status: "TODO" | "DONE" | "CANCELLED" | "DEFERRED_NEXT_DAY";
  note?: string | null;
  source: string;
  overdue: boolean;
  resolvedAt?: string | null;
  priorId?: number | null;
}

export interface PromiseBook { canEdit: boolean; items: CustomerPromise[] }
export const promiseLabels = { create: "新增承诺", answer: "登记答复", postpone: "改期", cancel: "取消承诺" };
export type PromiseKind = keyof typeof promiseLabels;
type Source = "MANUAL" | "VISIT" | "MESSAGE" | "OBSTACLE" | "CALL";
export interface Suggestion { title: string; source: Source; label: string; dueAt?: string }
export const displayTime = (time: string) => time.replace("T", " ").slice(0,16);
export const historyLabel = { TODO: "待答复", DONE: "已答复", CANCELLED: "已取消", DEFERRED_NEXT_DAY: "已改期" };

// Only a deliberate selection copies a suggestion. Never copy private family notes into a task.
export function promiseSuggestions(brief: SalesBrief) {
  const options: Suggestion[] = [];
  if (brief.plan.action === "STOP") return options;
  if (brief.commitment?.trim()) {
    options.push({title:brief.commitment.trim(), source:"CALL", label:"原跟进",
      dueAt: brief.dueAt && Date.parse(brief.dueAt.replace(" ","T"))>Date.now() ? brief.dueAt : undefined});
  }
  for (const item of brief.recap ?? []) {
    const agreement = item.match(/^现场约定 · (.+)$/s)?.[1]?.trim();
    if (agreement) options.push({ title: agreement, source: "VISIT", label: "现场约定" });
    const question = item.match(/^带看时待答复 · (.+)$/s)?.[1]?.trim();
    if (question) options.push({ title: "核实并回复 · " + question, source: "VISIT", label: "带看" });
  }
  if (brief.signal?.hasNote) options.push({ title: "核对选房留言并答复客户", source: "MESSAGE", label: "留言" });
  for (const item of brief.sheet?.obstacles ?? []) {
    if (item.code !== "VISIT") options.push({title: item.step, source: item.code === "CONTACT" ? "CALL" : "OBSTACLE", label: item.title});
  }
  const existing = new Set(brief.sheet?.promises?.items.filter(p => p.status === "TODO").map(p => p.title));
  return options.filter(item => {
    if (existing.has(item.title) || item.title.length>180) return false;
    existing.add(item.title);
    return true;
  }).slice(0,6);
}

export function promiseDraft(kind: PromiseKind, item?: CustomerPromise) {
  return { kind, id: item?.id, title: item?.title || "", source: "MANUAL" as Source, note: "",
    date: item?.dueAt.slice(0,10) || "", time: item?.dueAt.slice(11,16) || "" };
}

export function selectPromiseSuggestion(draft: ReturnType<typeof promiseDraft>, option: Suggestion) {
  return {...draft, title:option.title,source:option.source,
    date:option.dueAt?.slice(0,10) ?? "", time:option.dueAt?.slice(11,16) ?? ""};
}

export function promisePayload(draft: ReturnType<typeof promiseDraft>, now = Date.now()) {
  const {kind, title, note, date, time, source, id} = draft;
  if (kind === "create" && !title.trim()) throw new Error("请填写承诺事项");
  if (kind !== "create" && (!id || !note.trim())) throw new Error(kind === "answer" ? "请填写实际答复" : "请填写变更原因");
  const needsDate = kind === "postpone" || kind === "create";
  const dueAt = date + "T" + time + ":00";
  if (needsDate && (!date || !time || !(Date.parse(dueAt) > now))) throw new Error("请选择未来的答复时间");
  return { action: kind.toUpperCase(), ...(needsDate ? {dueAt} : {}),
    ...(kind === "create" ? {title: title.trim(), source} : {planId: id, note: note.trim()}) };
}
