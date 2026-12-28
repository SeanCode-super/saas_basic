import { DealObstacles } from "./DealObstacles";
import SalesSignalsPanel from "./SalesSignalsPanel";
import { CustomerPromises } from "./CustomerPromises";
import { promiseSuggestions } from "../../../../../shared/real-estate/customer-promises";
import ReviewedNote from "./ReviewedNote";
import type { NoteProfile } from "../../../../../shared/real-estate/reviewed-note";
import DealFacts from "./DealFacts";
import { signalLines } from "../../../../../shared/real-estate/feedback-signal";
import ComparisonShare from "./ComparisonShare";
import { useState, useRef, useEffect } from "react";
import { Button } from "@saas-basics/ui";
import { loadSalesBrief } from "../../api/real-estate";
import { obstacleFollowUp, briefView, type SalesBrief } from "../../../../../shared/real-estate/sales-brief";

interface Props {
  id: number;
  profile?: NoteProfile;
  onSaved?: () => void;
  openAdvisor?: () => void;
  can: (permission: string) => boolean;
  onAction: (action: SalesBrief["plan"]["action"], view: ReturnType<typeof briefView>) => void;
}

export function SalesBriefCard({ id, profile, onSaved, can, onAction, openAdvisor }: Props) {
  const [brief, setBrief] = useState<SalesBrief>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [issue, setIssue] = useState("");
  const [topic, setTopic] = useState("");
  const [expanded, setExpanded] = useState(false);
  const sequence = useRef(0);

  async function load(question = false) {
    const current = ++sequence.current;
    setBusy(true);
    setError("");
    if (!question) {
      setBrief(undefined);
      setTopic("");
      setIssue("");
      setExpanded(false);
    }
    try {
      const data = await loadSalesBrief(id, question);
      if (sequence.current === current) setBrief(data);
    } catch {
      if (sequence.current === current) {
        setBrief(undefined);
        setError(question ? "未生成问句，请刷新核对客户状态" : "跟进建议读取失败");
      }
    } finally {
      if (sequence.current === current) setBusy(false);
    }
  }

  useEffect(() => {
    void load();
    return () => { sequence.current++; };
  }, [id]);

  if (!brief) return busy ? <span>正在核对跟进记录…</span> :
    <div role="alert">{error} <Button size="xs" variant="link" onClick={() => void load()}>重新读取</Button></div>;
  const view = briefView(brief, can);
  const { plan } = brief;
  const sheet = plan.action === "STOP" ? null : brief.sheet;
  const obstacles = sheet?.obstacles ?? [];
  const obstacle = obstacles.find(item => item.code === issue) ?? obstacles[0];
  const follow = obstacle && obstacleFollowUp(brief, obstacle, can);
  const checks = plan.question ? sheet?.checks ?? [] : [];
  const check = checks.find(item => item.topic === topic);
  return (
    <section className="space-y-2 break-words rounded-xl border border-line bg-surface-subtle p-3.5 leading-5 text-fg">
      <div className="flex items-center justify-between">
        <span className="text-fg-muted">跟进建议 · 根据现有记录</span>
        {openAdvisor&&can("ai")&&can("query")&&<Button size="xs" variant="outline" onClick={openAdvisor}>销售副驾</Button>}
        <Button size="xs" variant="link" disabled={busy} onClick={() => void load()}>刷新</Button>
      </div>
      <h3 className="text-sm font-semibold">{plan.title}</h3>
      {view.promise && <div className="font-medium">原计划　{view.promise}</div>}
      <p>{plan.step}</p>
      {signalLines(brief.signal).map(line => <p className="font-medium text-brand-text" key={line}>{line}</p>)}
      <p>准备好　{plan.materials}</p>
      {plan.question && <p>可以问　{plan.question}</p>}
      {brief.draft && <p aria-live="polite">AI 草稿，使用前请核实　{brief.draft}</p>}
      {expanded && <ul className="list-disc space-y-1 pl-4 text-fg-muted">
        {brief.evidence.map((line, i) => <li key={i}>{line}</li>)}
      </ul>}
      <div className="flex flex-wrap items-center gap-2">
        {view.label && <Button size="xs" variant="primary" disabled={busy}
          onClick={() => onAction(plan.action, briefView(brief, can))}>{view.label}</Button>}
        {view.canLog && <Button size="xs" variant="outline" disabled={busy}
          onClick={() => onAction("FOLLOW", briefView(brief, can))}>记录跟进</Button>}
        <Button size="xs" variant="outline" aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}>{expanded ? "收起依据" : "查看依据"}</Button>
        {plan.question && can("ai") && <Button size="xs" variant="link" disabled={busy}
          onClick={() => void load(true)}>{busy ? "生成中…" : "AI 换个问法"}</Button>}
      </div>
      {sheet?.signals && <SalesSignalsPanel key={"signals"+id} id={id} book={sheet.signals}
        disabled={busy || !can("followup")} onSave={data => setBrief(prev => prev===brief ? data : prev)} />}
      {sheet?.promises && <CustomerPromises key={id} id={id} book={sheet.promises}
        suggestions={promiseSuggestions(brief)} disabled={busy || !can("followup")}
        onSave={promises => setBrief(prev => prev?.sheet ? {...prev, sheet:{...prev.sheet,promises}} : prev)} />}
      {obstacle && <DealObstacles items={obstacles} selected={obstacle} setSelectedCode={setIssue}
        onFollow={!busy && follow ? () => onAction("FOLLOW", follow) : undefined} />}
      {profile && profile.id === id && onSaved && can("followup") && plan.action !== "STOP" &&
        <ReviewedNote key={id} profile={profile} canUpdate={can("update")} onSaved={onSaved} />}
      {!!checks.length && <div className="space-y-2 border-t border-line pt-2">
        <p className="font-semibold">还需确认 · 点选一个话题</p>
        <div className="flex flex-wrap gap-2">
          {checks.map(item => <Button key={item.topic} size="xs" aria-pressed={topic === item.topic}
            variant={topic === item.topic ? "soft" : "outline"}
            onClick={() => setTopic(topic === item.topic ? "" : item.topic)}>{item.topic}</Button>)}
        </div>
        {check && <p className="font-medium text-brand-text" aria-live="polite">{check.question}</p>}
      </div>}
      {sheet && <DealFacts sections={sheet.sections} />}
      {!!brief.recap?.length && <div className="space-y-1 border-y border-line py-2">
        <strong>最近一次带看复盘</strong>
        {brief.recap.map((line,i) => <p key={i}>{line}</p>)}
      </div>}
      {!busy && can("trade") && !!brief.choices?.length &&
        <ComparisonShare key={id} id={id} choices={brief.choices} />}
    </section>
  );
}
