import { signalLines } from "../../../../../shared/real-estate/feedback-signal";
import { dailyQueueDateNote, reviewEmpty, refreshOnNewDay, advisorLabel, reasons } from "../../../../../shared/real-estate/daily-queue";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  Bot,
  Copy,
  Film,
  MessageSquareText,
  PenTool,
  RefreshCw,
  Sparkles,
  Swords
} from "lucide-react";
import { Button } from "@saas-basics/ui";
import {
  getAdvisorDailyActions,
  listReProjects,
  type DailyActionItem,
  type DailyActionQueueResponse
} from "../../api";
import { useWorkbenchDataStore } from "./_workbenchHelpers";
import { ReAdvisorAiToolkitDrawer, type AdvisorAiTab } from "./ReAdvisorAiToolkitDrawer";
import ReviewTabs from "./ReviewTabs";
import "./workbench.css";

export interface ReAdvisorAiWorkbenchCardProps {
  personal?: boolean;
  team?: boolean;
  deptId?: number;
  refreshKey?: unknown;
  onCoach?: (item: DailyActionItem) => void;
  onVisit?: (id: number) => void;
  onMatch?: (id: number) => void;
  onFollow?: (id: number) => void;
  onOpenCustomer?: (oppId: number) => void;
}

export function ReAdvisorAiWorkbenchCard({ personal, onOpenCustomer, team = false, deptId, refreshKey, onCoach, onVisit, onMatch, onFollow }: ReAdvisorAiWorkbenchCardProps) {
  const navigate = useNavigate();
  const { selectedProjectId } = useWorkbenchDataStore();
  const [loading, setLoading] = useState(false);
  const [queue, setQueue] = useState<DailyActionQueueResponse | null>(null);

  const [drawerVisible, setDrawerVisible] = useState(false);
  const [drawerTab, setDrawerTab] = useState<AdvisorAiTab>("battle");
  const [drawerOppId, setDrawerOppId] = useState<number | undefined>(undefined);
  const [drawerCustName, setDrawerCustName] = useState<string | undefined>(undefined);

  const [ownerId, setOwner] = useState<number>();
  const [review, setReview] = useState<number>();
  const selectView = (value?: number) => { setReview(value); setPage(1); };
  const [page, setPage] = useState(1);
  const [error, setError] = useState(false);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const request = ++seq.current;
    setLoading(true);
    setError(false);
    setQueue(null);
    try {
      const data = await getAdvisorDailyActions({ team, deptId, ownerId, page, ...(review == null ? {} : { review }) });
      if (review != null && !data.reviewCounts) throw new Error("复盘数据不可用");
      if (request === seq.current) setQueue(data);
    } catch {
      if (request === seq.current) setError(true);
    } finally {
      if (request === seq.current) setLoading(false);
    }
  }, [team, deptId, ownerId, page, review]);

  useEffect(() => refreshOnNewDay(() => void load()), [load]);

  useEffect(() => {
    const reload = () => void load();
    window.addEventListener("re-customer-promises-changed", reload);
    window.addEventListener("re-sales-signals-changed", reload);
    return () => {
      window.removeEventListener("re-customer-promises-changed", reload);
      window.removeEventListener("re-sales-signals-changed", reload);
    };
  }, [load]);

  useEffect(() => {
    void load();
    return () => { seq.current++; };
  }, [load, refreshKey]);

  const selected = queue?.advisors.find(a => a.ownerUserId === ownerId);

  const openFloorPlanStudio = async () => {
    let targetProjectId = selectedProjectId;
    if (!targetProjectId) {
      try {
        const projects = await listReProjects();
        targetProjectId = projects?.[0]?.id;
      } catch {
        // fallback to project list
      }
    }
    if (targetProjectId) {
      navigate(`/apps/real_estate/projects/list/${targetProjectId}?tab=floorplans`);
    } else {
      navigate("/apps/real_estate/projects/list");
    }
  };

  const openToolkit = (tab: AdvisorAiTab, item?: DailyActionItem) => {
    setDrawerTab(tab);
    setDrawerOppId(item?.opportunityId);
    setDrawerCustName(item?.customerName);
    setDrawerVisible(true);
  };

  const copyScript = async (txt: string, name: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      toast.success(`已复制「${name}」专属微信话术`);
    } catch {
      toast.info(txt);
    }
  };

  return (
    <section className="re-ai-daily-card" aria-busy={loading}>
      <div className="re-ad-head">
        <div className="re-ad-identity">
          <div className="re-ad-emblem" aria-hidden="true">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="re-ad-title">
            <span>{review != null ? "晚间复盘" : team ? "团队今日重点" : "今日重点客户"} · {queue?.dateLabel || "今日"}</span>
          </div>
        </div>
        <div className="re-ad-actions">
          {!team && <>
          <Button size="xs" variant="primary" onClick={() => openToolkit("agent")}>
            <Bot className="h-3.5 w-3.5" />
            一句话 AI 代办
          </Button>
          <Button size="xs" variant="soft" onClick={() => openToolkit("reply")}>
            <MessageSquareText className="h-3.5 w-3.5" />
            谈单话术助手
          </Button>
          <Button size="xs" variant="outline" onClick={() => void openFloorPlanStudio()}>
            <PenTool className="h-3.5 w-3.5" />
            <Film className="h-3.5 w-3.5" />
            户型画笔 / 动图
          </Button>
          <Button size="xs" variant="outline" onClick={() => openToolkit("roleplay")}>
            <Swords className="h-3.5 w-3.5" />
            客户实战对练
          </Button>
          </>}
          <Button size="xs" variant="outline" loading={loading} onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </Button>
        </div>
      </div>

      <div className="space-y-2 px-4 py-2 text-xs text-fg-secondary" aria-live="polite">
        <div className="flex gap-2">
          <Button size="xs" variant={review == null ? "primary" : "outline"} onClick={() => selectView()}>{personal ? "今日重点" : "晨会重点"}</Button>
          <Button size="xs" variant={review != null ? "primary" : "outline"} onClick={() => selectView(0)}>晚间复盘</Button>
        </div>
        {queue?.reviewCounts && review != null && <ReviewTabs counts={queue.reviewCounts} value={review} onChange={selectView}/>}
        {loading && "正在核对客户安排…"}
        {error && <span role="alert">客户安排读取失败，请刷新重试。</span>}
        {queue && <p>{dailyQueueDateNote(queue.dateLabel)}{queue.headlineSummary}{review == null && " · 按回访期限、带看和待核事项排序"}</p>}
        {team && queue && (
          <div className="flex max-h-32 flex-wrap gap-2 overflow-auto">
            <Button size="xs" variant={!ownerId ? "primary" : "outline"} onClick={() => {setOwner(undefined); setPage(1);}}>全部顾问</Button>
            {queue.advisors.map(a => <Button key={a.ownerUserId} size="xs"
              variant={ownerId === a.ownerUserId ? "primary" : "outline"}
              onClick={() => { setOwner(a.ownerUserId); setPage(1); }}>{advisorLabel(a)}</Button>)}
          </div>
        )}
        {selected && review == null && <p className="leading-5">{reasons(selected)}</p>}
        {queue?.total === 0 && <p>{review == null ? "当前范围暂无重点客户。" : reviewEmpty[review]}</p>}
      </div>
      {queue?.items && queue.items.length > 0 && (
        <div className="re-ad-list">
          {queue.items.slice(0, 5).map((item) => (
            <div key={item.opportunityId} className="re-ad-row">
              <div className="re-ad-rank re-tabular">{item.rank}</div>
              <div className="re-ad-main">
                <div className="re-ad-top">
                  <Button
                    variant="link"
                    size="xs"
                    className="p-0 text-[14px] font-semibold"
                    onClick={() => onOpenCustomer?.(item.opportunityId)}
                  >
                    {item.customerName}
                  </Button>
                  <span className={"re-ad-badge " + (item.urgencyCode === "OVERDUE" ? "bad" : "warn")}>{item.urgencyLabel}</span>
                  {team && <span className="re-ad-muted">{item.ownerUserName || "顾问 #" + item.ownerUserId}</span>}
                </div>
                <div className="mt-1 text-xs leading-5 text-fg">
                  <strong>{item.whyNow}</strong>　{item.actionGoal}
                  {signalLines(item.signal).map(line => <p className="break-words text-brand-text" key={line}>{line}</p>)}
                  {item.promiseLines?.map((line,i) => <p key={i} className="break-words text-brand-text">{line}</p>)}
                  {item.signalLines?.map((line,i) => <p key={"sales"+i} className="break-words text-brand-text">{line}</p>)}
                  {item.commitment && <p className="text-fg-secondary">原计划　{item.commitment}</p>}
                </div>
              </div>
              <div className="re-ad-ops">
                <Button size="xs" variant="soft" onClick={() => onOpenCustomer?.(item.opportunityId)}>{item.signalLines?.length ? "查看进展" : item.promiseLines?.length ? "查看承诺" : "看档案"}</Button>
                {team && item.action !== "STOP" && onCoach && <Button size="xs" variant="outline" onClick={() => onCoach(item)}>安排辅导</Button>}
                {!team && item.action !== "STOP" && <>
                  {item.action === "MATCH" && onMatch && <Button size="xs" variant="outline" onClick={() => onMatch(item.opportunityId)}>选房</Button>}
                  {item.action === "VISIT" && onVisit && <Button size="xs" variant="outline" onClick={() => onVisit(item.opportunityId)}>约复看</Button>}
                  {onFollow && <Button size="xs" variant="outline" onClick={() => onFollow(item.opportunityId)}>记跟进</Button>}
                  <Button size="xs" variant="link" onClick={() => openToolkit("battle", item)}>跟进速览</Button>
                  <Button size="xs" variant="link" onClick={() => openToolkit("proposal", item)}>算价方案</Button>
                  {item.readyWechatScript && <Button size="xs" variant="link"
                    onClick={() => void copyScript(item.readyWechatScript!, item.customerName)}>
                    <Copy className="h-3 w-3" />复制问句
                  </Button>}
                </>}
              </div>
            </div>
          ))}
        </div>
      )}

      {queue && queue.pages > 1 && <div className="flex items-center justify-end gap-3 p-3 text-xs">
        <Button size="xs" variant="outline" disabled={queue.page <= 1} onClick={() => setPage(queue.page - 1)}>上一页</Button>
        {queue.page} / {queue.pages} · 共 {queue.total} 组
        <Button size="xs" variant="outline" disabled={queue.page >= queue.pages} onClick={() => setPage(queue.page + 1)}>下一页</Button>
      </div>}
      <ReAdvisorAiToolkitDrawer
        open={drawerVisible}
        onOpenChange={setDrawerVisible}
        initialTab={drawerTab}
        opportunityId={drawerOppId}
        customerName={drawerCustName}
        onSynced={() => void load()}
      />
    </section>
  );
}

export default ReAdvisorAiWorkbenchCard;
