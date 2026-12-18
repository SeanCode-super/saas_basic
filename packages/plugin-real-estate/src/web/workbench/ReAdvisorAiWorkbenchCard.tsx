import { useCallback, useEffect, useState } from "react";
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
import { ReMicroMotionBadge } from "../components/ReMicroMotionBadge";
import { useWorkbenchDataStore } from "./_workbenchHelpers";
import { ReAdvisorAiToolkitDrawer, type AdvisorAiTab } from "./ReAdvisorAiToolkitDrawer";
import "./workbench.css";

export interface ReAdvisorAiWorkbenchCardProps {
  onOpenCustomer?: (oppId: number) => void;
}

export function ReAdvisorAiWorkbenchCard({ onOpenCustomer }: ReAdvisorAiWorkbenchCardProps) {
  const navigate = useNavigate();
  const { selectedProjectId } = useWorkbenchDataStore();
  const [loading, setLoading] = useState(false);
  const [queue, setQueue] = useState<DailyActionQueueResponse | null>(null);

  const [drawerVisible, setDrawerVisible] = useState(false);
  const [drawerTab, setDrawerTab] = useState<AdvisorAiTab>("battle");
  const [drawerOppId, setDrawerOppId] = useState<number | undefined>(undefined);
  const [drawerCustName, setDrawerCustName] = useState<string | undefined>(undefined);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setQueue(await getAdvisorDailyActions());
    } catch {
      // 静默兜底避免干扰主日程
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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
            <span>今日重点客户行动清单 · {queue?.dateLabel || "今日"}</span>
            <span className="re-ad-live-pill">
              <ReMicroMotionBadge variant="ai-wave" label="AI 副驾驶" />
            </span>
          </div>
        </div>
        <div className="re-ad-actions">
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
          <Button size="xs" variant="outline" loading={loading} onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </Button>
        </div>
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
                  <span
                    className={`re-ad-badge ${
                      item.urgencyCode === "HOT_CLOSE"
                        ? "ok"
                        : item.urgencyCode === "POOL_WARNING"
                          ? "bad"
                          : "warn"
                    }`}
                  >
                    {item.urgencyLabel}
                  </span>
                  <span className="re-ad-win re-tabular">胜率 {item.winProbabilityPct}%</span>
                  <span className="re-ad-muted">
                    {item.phoneMasked || "-"} · 录音 {item.callCount} · 微信 {item.wechatCount}
                  </span>
                </div>
                <div className="re-ad-goal">
                  <span className="k">今日动作</span>
                  {item.actionGoal}
                </div>
              </div>
              <div className="re-ad-ops">
                <Button size="xs" variant="soft" onClick={() => openToolkit("battle", item)}>
                  跟进速览
                </Button>
                <Button size="xs" variant="outline" onClick={() => openToolkit("reply", item)}>
                  话术建议
                </Button>
                <Button size="xs" variant="outline" onClick={() => openToolkit("crm", item)}>
                  同步记录
                </Button>
                <Button size="xs" variant="outline" onClick={() => openToolkit("proposal", item)}>
                  算价方案
                </Button>
                <Button
                  size="xs"
                  variant="link"
                  onClick={() => void copyScript(item.readyWechatScript, item.customerName)}
                >
                  <Copy className="h-3 w-3" />
                  复制微信
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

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
