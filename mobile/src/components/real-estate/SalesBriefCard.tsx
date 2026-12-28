import SalesSignalsPanel from "./SalesSignalsPanel";
import { CustomerPromises } from "./CustomerPromises";
import { promiseSuggestions } from "../../../../shared/real-estate/customer-promises";
import ReviewedNote from "./ReviewedNote";
import type { NoteProfile } from "../../../../shared/real-estate/reviewed-note";
import { signalLines } from "../../../../shared/real-estate/feedback-signal";
import ComparisonShare from "./ComparisonShare";
import { useState, useRef, useEffect } from "react";
import { Button, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { hasReAction as can,mobileWorkUrl } from "@/utils/re-navigation";
import { reGet, rePost } from "@/utils/re-queues";
import { obstacleFollowUp, briefView, type DealSection, type SalesBrief } from "../../../../shared/real-estate/sales-brief";

function loadSalesBrief(id: number, question: boolean) {
  const url = "opportunities/" + id + "/sales-brief";
  return question ? rePost<SalesBrief>(url + "/question") : reGet<SalesBrief>(url);
}

interface Props {
  id: number;
  profile?: NoteProfile;
  onSaved?: () => void;
  onAction: (action: SalesBrief["plan"]["action"], view: ReturnType<typeof briefView>) => void;
}

export default function SalesBriefCard({ id, profile, onSaved, onAction }: Props) {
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

  if (!brief) return busy ? <Text className="re-meta">正在核对跟进记录…</Text> :
    <Button size="mini" onClick={() => void load()}>{error}，点此重试</Button>;
  const view = briefView(brief, can);
  const { plan } = brief;
  const sheet = plan.action === "STOP" ? null : brief.sheet;
  const obstacles = sheet?.obstacles ?? [];
  const obstacle = obstacles.find(item => item.code === issue) ?? obstacles[0];
  const follow = obstacle && obstacleFollowUp(brief, obstacle, can);
  const checks = plan.question ? sheet?.checks ?? [] : [];
  const check = checks.find(item => item.topic === topic);
  return (
    <View className="re-inline-card re-sales-brief">
      <Text className="re-meta">跟进建议 · 根据现有记录</Text>
      <Text className="re-card-title">{plan.title}</Text>
      {view.promise && <Text className="re-promise">{view.promise}</Text>}
      <Text>{plan.step}</Text>
      {signalLines(brief.signal).map(line => <Text className="re-promise" key={line}>{line}</Text>)}
      <Text>准备好　{plan.materials}</Text>
      {plan.question && <Text>可以问　{plan.question}</Text>}
      {brief.draft && <Text>AI 草稿，使用前请核实　{brief.draft}</Text>}
      {expanded && brief.evidence.map((line, i) => <Text key={i} className="re-meta">{line}</Text>)}
      <View className="re-brief-buttons">
        {view.label && <Button disabled={busy} className="re-act-pill primary"
          onClick={() => onAction(plan.action, briefView(brief, can))}>{view.label}</Button>}
        {view.canLog && <Button size="mini" disabled={busy}
          onClick={() => onAction("FOLLOW", briefView(brief, can))}>记录跟进</Button>}
        <Button size="mini" onClick={() => setExpanded(!expanded)}>{expanded ? "收起依据" : "查看依据"}</Button>
        {plan.question && can("ai") && <Button size="mini" disabled={busy}
          onClick={() => void load(true)}>{busy ? "生成中…" : "AI 换个问法"}</Button>}
        {process.env.TARO_ENV==="h5"&&can("ai")&&can("query")&&<Button size="mini" onClick={()=>void Taro.navigateTo({url:mobileWorkUrl("matching","selection")+"&opportunityId="+id+"&panel=advisor"})}>销售副驾</Button>}
        <Button size="mini" disabled={busy} onClick={() => void load()}>刷新</Button>
      </View>
      {sheet?.signals && <SalesSignalsPanel key={"signals"+id} id={id} book={sheet.signals}
        disabled={busy || !can("followup")} onSave={data => setBrief(prev => prev===brief ? data : prev)} />}
      {sheet?.promises && <CustomerPromises key={id} id={id} book={sheet.promises}
        suggestions={promiseSuggestions(brief)} disabled={busy || !can("followup")}
        onSave={promises => setBrief(prev => prev?.sheet ? {...prev, sheet:{...prev.sheet,promises}} : prev)} />}
      {obstacle && <View className="re-deal-checks">
        <Text className="re-card-title">成交障碍分析</Text>
        <View className="re-brief-buttons">
          {obstacles.map(item => <Button key={item.code} size="mini"
            type={item.code === obstacle.code ? "primary" : undefined}
            onClick={() => setIssue(item.code)}>{item.title}</Button>)}
        </View>
        <Text className="re-meta">{obstacle.evidence}</Text>
        <Text>下一步　{obstacle.step}</Text>
        {!!obstacle.question && <Text className="re-promise">可以问　{obstacle.question}</Text>}
        <Text>解决标准　{obstacle.doneWhen}</Text>
        {follow && <Button size="mini" disabled={busy}
          onClick={() => onAction("FOLLOW", follow)}>带入跟进计划</Button>}
      </View>}
      {profile && profile.id === id && onSaved && can("followup") && plan.action !== "STOP" &&
        <ReviewedNote key={id} profile={profile} canUpdate={can("update")} onSaved={onSaved} />}
      {!!checks.length && <View className="re-deal-checks">
        <Text className="re-card-title">还需确认 · 点选一个话题</Text>
        <View className="re-brief-buttons">
          {checks.map(item => <Button key={item.topic} size="mini" type={topic === item.topic ? "primary" : undefined}
            onClick={() => setTopic(topic === item.topic ? "" : item.topic)}>{item.topic}</Button>)}
        </View>
        {!!check && <Text className="re-promise">{check.question}</Text>}
      </View>}
      {sheet && <MobileDealFacts sections={sheet.sections} />}
      {!!brief.recap?.length && <>
        <Text className="re-card-title">最近一次带看复盘</Text>
        {brief.recap.map((line,i) => <Text key={i}>{line}</Text>)}
      </>}
      {!busy && can("trade") && !!brief.choices?.length &&
        <ComparisonShare key={id} id={id} choices={brief.choices} />}
    </View>
  );
}


function MobileDealFacts({ sections }: { sections: DealSection[] }) {
  const [open, setOpen] = useState<string[]>([]);
  return <View className="re-deal-facts">
    {sections.map(({ title, lines, emptyHint }) => {
      const expanded = open.includes(title);
      return <View key={title} className="re-deal-section">
        <Text className="re-card-title">{title}</Text>
        {!lines.length && <Text className="re-meta">{emptyHint}</Text>}
        {(expanded ? lines : lines.slice(0,2)).map((line,i) => <Text key={i}>{line}</Text>)}
        {lines.length > 2 && <Button size="mini" onClick={() =>
          setOpen(expanded ? open.filter(t => t !== title) : [...open,title])}>
          {expanded ? "收起" : "另有 " + (lines.length - 2) + " 项，展开"}
        </Button>}
      </View>;
    })}
  </View>;
}
