import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button, Input, SegmentedTabs, Select, Textarea } from "@saas-basics/ui";
import {
  addReFollowUp,
  listProjectFloorPlans,
  listRecentVisitorRadar,
  listReOpportunities,
  listReProjects,
  runAdvisorReplyCopilot,
  type ProjectFloorPlanItem,
  type ReOpportunitySummary,
  type ReProjectRow,
  type ReplyCopilotResponse,
  type VisitorRadarItem
} from "../../api";
import { ReSalesPosterDialog, type PosterPayload } from "../projects/ReSalesPosterDialog";
import { SENTINEL_NONE, errMsg, useCurrentAuth } from "./_shared";
import "./FullPublicPages.css";

type SidebarTab = "reply" | "floorplans" | "radar" | "followup";

export function FullReWecomSidebarView() {
  const navigate = useNavigate();
  const { user } = useCurrentAuth();
  const [tab, setTab] = useState<SidebarTab>("reply");

  // 1. AI 秒回
  const [clientMsg, setClientMsg] = useState("");
  const [replyLoading, setReplyLoading] = useState(false);
  const [replyData, setReplyData] = useState<ReplyCopilotResponse | null>(null);
  const [selectedOppId, setSelectedOppId] = useState<number | undefined>(undefined);
  const [opportunities, setOpportunities] = useState<ReOpportunitySummary[]>([]);

  // 2. 户型图速查
  const [projects, setProjects] = useState<ReProjectRow[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number | undefined>(undefined);
  const [floorPlans, setFloorPlans] = useState<ProjectFloorPlanItem[]>([]);
  const [fpLoading, setFpLoading] = useState(false);
  const [posterVisible, setPosterVisible] = useState(false);
  const [posterPayload, setPosterPayload] = useState<PosterPayload | null>(null);

  // 3. 访客雷达
  const [radarList, setRadarList] = useState<VisitorRadarItem[]>([]);

  // 4. 快捷跟进
  const [fuChannel, setFuChannel] = useState("WECHAT");
  const [fuSummary, setFuSummary] = useState("");
  const [fuNextAction, setFuNextAction] = useState("");
  const [fuSaving, setFuSaving] = useState(false);

  const loadFloorPlans = useCallback(async (pid?: number) => {
    if (!pid) return;
    setFpLoading(true);
    try {
      setFloorPlans(await listProjectFloorPlans(pid));
    } catch {
      setFloorPlans([]);
    } finally {
      setFpLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [opps, projs, radars] = await Promise.all([
          listReOpportunities({ page: 1, size: 30 }),
          listReProjects(),
          listRecentVisitorRadar(undefined, 10)
        ]);
        if (!active) return;
        setOpportunities(opps || []);
        setSelectedOppId(opps?.[0]?.id);
        setProjects(projs || []);
        const defaultPid = projs?.find((p) => p.id === 2)?.id || projs?.[0]?.id;
        setSelectedProjectId(defaultPid);
        setRadarList(radars || []);
        if (defaultPid) {
          await loadFloorPlans(defaultPid);
        }
      } catch {
        // ignore initial load failures
      }
    })();
    return () => {
      active = false;
    };
  }, [loadFloorPlans]);

  const generateReply = async () => {
    if (!clientMsg.trim()) {
      toast.warning("请粘贴客户刚发的微信消息");
      return;
    }
    setReplyLoading(true);
    try {
      setReplyData(
        await runAdvisorReplyCopilot({
          opportunityId: selectedOppId,
          customerMessage: clientMsg.trim(),
          scene: "WECHAT"
        })
      );
    } catch (e: unknown) {
      toast.error(errMsg(e, "生成失败"));
    } finally {
      setReplyLoading(false);
    }
  };

  const copyScript = async (text: string, label = "话术") => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label}已复制，直接粘贴发客户`);
    } catch {
      toast.info(text);
    }
  };

  const openFpPoster = (fp: ProjectFloorPlanItem) => {
    setPosterPayload({
      kind: "FLOOR_PLAN",
      projectName: fp.projectName,
      headline: `${fp.layoutCode} · ${fp.layoutName}`,
      imageUrl: fp.imageUrl,
      priceLabel: fp.priceMin ? `参考约 ${(fp.priceMin / 10000).toFixed(0)}万起` : "一房一价",
      metrics: [
        { label: "居室", value: fp.roomStructure },
        { label: "建面", value: fp.areaSqm ? `${fp.areaSqm}㎡` : "-" },
        { label: "朝向", value: (fp.orientation || "南北通透").split("·")[0] }
      ],
      highlights: fp.highlights || [],
      pitchSummary: fp.aiPitchScript,
      shareUrl: `${window.location.origin}/public/re-floor-plan/${fp.id}${
        user?.userId ? `?advisor=${user.userId}` : ""
      }`
    });
    setPosterVisible(true);
  };

  const submitQuickFollowUp = async () => {
    if (!selectedOppId || !fuSummary.trim()) {
      toast.warning("请选择客户并填写沟通摘要");
      return;
    }
    setFuSaving(true);
    try {
      await addReFollowUp({
        opportunityId: selectedOppId,
        channel: fuChannel,
        quoteOrSummary: fuSummary.trim(),
        nextAction: fuNextAction.trim() || undefined
      });
      toast.success("跟进已归档到 CRM");
      setFuSummary("");
      setFuNextAction("");
    } catch (e: unknown) {
      toast.error(errMsg(e, "保存失败"));
    } finally {
      setFuSaving(false);
    }
  };

  return (
    <div className="sb-shell">
      <div className="sb-frame">
        <header className="sb-header">
          <div>
            <strong>天枢 · 企微聊天侧边栏</strong>
          </div>
          <Button
            size="xs"
            variant="link"
            className="text-sky-300"
            onClick={() => navigate("/apps/real_estate/work/today")}
          >
            返回工作台
          </Button>
        </header>

        <div className="sb-customer-bar">
          <Select
            size="sm"
            className="w-full"
            placeholder="选择当前聊天客户"
            value={selectedOppId ? String(selectedOppId) : SENTINEL_NONE}
            onValueChange={(v) => setSelectedOppId(v === SENTINEL_NONE ? undefined : Number(v))}
            options={[
              { value: SENTINEL_NONE, label: "选择当前聊天客户" },
              ...opportunities.map((o) => ({ value: String(o.id), label: `${o.title} (${o.stage})` }))
            ]}
          />
        </div>

        <nav className="sb-tabs">
          <button type="button" className={tab === "reply" ? "active" : ""} onClick={() => setTab("reply")}>
            AI 秒回
          </button>
          <button
            type="button"
            className={tab === "floorplans" ? "active" : ""}
            onClick={() => setTab("floorplans")}
          >
            发户型
          </button>
          <button type="button" className={tab === "radar" ? "active" : ""} onClick={() => setTab("radar")}>
            访客雷达
          </button>
          <button type="button" className={tab === "followup" ? "active" : ""} onClick={() => setTab("followup")}>
            记跟进
          </button>
        </nav>

        <div className="sb-body">
          {/* Tab 1: AI 秒回 */}
          {tab === "reply" && (
            <div className="sb-pane">
              <Textarea
                rows={3}
                value={clientMsg}
                onChange={(e) => setClientMsg(e.target.value)}
                placeholder="粘贴客户刚发来的微信话术，例如：你们单价还是有点贵，隔壁二手房才8万多..."
              />
              <Button
                variant="primary"
                size="sm"
                className="mt-2 w-full"
                loading={replyLoading}
                onClick={() => void generateReply()}
              >
                3 秒生成 3 版高情商回复
              </Button>

              {replyData && (
                <div className="sb-replies">
                  <div className="sb-subtext">潜台词：{replyData.customerSubtext}</div>
                  {replyData.replies.map((opt) => (
                    <div key={opt.styleKey} className="sb-reply-card">
                      <div className="sb-reply-head">
                        <strong>{opt.styleLabel}</strong>
                        <Button
                          size="xs"
                          variant="link"
                          onClick={() => void copyScript(opt.script, opt.styleLabel)}
                        >
                          一键复制
                        </Button>
                      </div>
                      <p>{opt.script}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: 发户型图 */}
          {tab === "floorplans" && (
            <div className="sb-pane">
              <div className="mb-2.5">
                <Select
                  size="sm"
                  className="w-full"
                  value={selectedProjectId ? String(selectedProjectId) : SENTINEL_NONE}
                  onValueChange={(v) => {
                    const pid = v === SENTINEL_NONE ? undefined : Number(v);
                    setSelectedProjectId(pid);
                    void loadFloorPlans(pid);
                  }}
                  options={[
                    { value: SENTINEL_NONE, label: "选择在售项目" },
                    ...projects.map((p) => ({ value: String(p.id), label: p.projectName }))
                  ]}
                />
              </div>
              {fpLoading ? (
                <div className="sb-delayed-loading sb-empty">正在加载户型...</div>
              ) : floorPlans.length === 0 ? (
                <div className="sb-empty">该项目暂无维护户型图</div>
              ) : (
                floorPlans.map((fp) => (
                  <div key={fp.id} className="sb-fp-card">
                    <img
                      src={fp.imageUrl || "/floor-plans/layout-3r2h2b.svg"}
                      alt={fp.layoutName}
                      className="sb-fp-img"
                    />
                    <div className="sb-fp-info">
                      <strong>
                        {fp.layoutCode} · {fp.layoutName}
                      </strong>
                      <span>
                        {fp.roomStructure} · {fp.areaSqm}㎡ · 可售 {fp.availableUnitCount} 套
                      </span>
                      <div className="sb-fp-btns">
                        <Button size="xs" variant="soft" onClick={() => openFpPoster(fp)}>
                          生成海报发客户
                        </Button>
                        <Button
                          size="xs"
                          variant="link"
                          onClick={() => void copyScript(fp.aiPitchScript || fp.layoutName, "户型讲盘话术")}
                        >
                          复制话术
                        </Button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Tab 3: 访客雷达 */}
          {tab === "radar" && (
            <div className="sb-pane">
              {radarList.length === 0 ? (
                <div className="sb-empty">暂无客户访客动态</div>
              ) : (
                radarList.map((r) => (
                  <div key={r.id} className="sb-radar-card">
                    <div className="sb-radar-top">
                      <strong>{r.opportunityTitle}</strong>
                      <span>{String(r.createdAt || "").replace("T", " ").slice(5, 16)}</span>
                    </div>
                    <p>{r.detailText}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Tab 4: 快捷记跟进 */}
          {tab === "followup" && (
            <div className="sb-pane">
              <div className="mb-2">
                <SegmentedTabs
                  size="sm"
                  value={fuChannel}
                  onChange={setFuChannel}
                  options={[
                    { value: "WECHAT", label: "微信" },
                    { value: "PHONE", label: "电话" },
                    { value: "ONSITE", label: "面谈" }
                  ]}
                />
              </div>
              <Textarea
                rows={4}
                value={fuSummary}
                onChange={(e) => setFuSummary(e.target.value)}
                placeholder="记录本次微信核心沟通结论..."
              />
              <Input
                className="mt-2"
                value={fuNextAction}
                onChange={(e) => setFuNextAction(e.target.value)}
                placeholder="下一步待办（选填）"
              />
              <Button
                variant="primary"
                size="sm"
                className="mt-2.5 w-full"
                loading={fuSaving}
                onClick={() => void submitQuickFollowUp()}
              >
                一键归档跟进
              </Button>
            </div>
          )}
        </div>
      </div>

      <ReSalesPosterDialog open={posterVisible} onOpenChange={setPosterVisible} payload={posterPayload} />
    </div>
  );
}

export default FullReWecomSidebarView;
