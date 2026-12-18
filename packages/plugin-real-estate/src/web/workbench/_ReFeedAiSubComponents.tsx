import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, Swords } from "lucide-react";
import {
  Button,
  Input,
  Select,
  StatusBadge,
  SurfaceCard,
  Switch,
  Textarea,
  WorkspaceDrawer
} from "@saas-basics/ui";
import {
  getAiAnalysisProfile,
  getCallDeepAnalysis,
  resolveWorkphoneAudioUrl,
  updateAiAnalysisProfile,
  type AiAnalysisProfileDto,
  type CallDeepAnalysisResponse,
  type PlaybookEntry
} from "../../api";
import { copyTextWithToast, extractErrMsg, useWorkbenchAuth } from "./_workbenchHelpers";
import { ReAdvisorAiToolkitDrawer } from "./ReAdvisorAiToolkitDrawer";
import "./workbench.css";

// ==================== 1. ReCallDeepAnalysisDrawer (1:1 from ReCallDeepAnalysisDrawer.vue) ====================
export interface ReCallDeepAnalysisDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  callId?: number;
}

export function ReCallDeepAnalysisDrawer({
  open,
  onOpenChange,
  callId
}: ReCallDeepAnalysisDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<CallDeepAnalysisResponse | null>(null);
  const [roleplayVisible, setRoleplayVisible] = useState(false);

  const loadAnalysis = useCallback(
    async (refresh = false) => {
      if (!callId) return;
      setLoading(true);
      try {
        setData(await getCallDeepAnalysis(callId, refresh));
      } catch (e: unknown) {
        toast.error(extractErrMsg(e, "双向录音深度分析加载失败"));
      } finally {
        setLoading(false);
      }
    },
    [callId]
  );

  useEffect(() => {
    if (open && callId) {
      void loadAnalysis(false);
    }
  }, [open, callId, loadAnalysis]);

  return (
    <>
      <WorkspaceDrawer
        open={open}
        onOpenChange={onOpenChange}
        title="AI 通话录音深度分析（顾问侧 · 客户侧 · 历史演变）"
        width="780px"
      >
        <div className="flex flex-col gap-3 min-h-[220px]">
          {loading && !data && (
            <div className="py-12 text-center text-xs text-fg-muted">正在分析通话录音…</div>
          )}

          {data && (
            <>
              <div className="re-deep-hero">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-sm text-fg">
                    <StatusBadge
                      tone={
                        data.sceneType === "NEGOTIATION"
                          ? "danger"
                          : data.sceneType === "VISIT_ONSITE"
                            ? "warning"
                            : "primary"
                      }
                    >
                      {data.sceneLabel || "电话外呼录音"}
                    </StatusBadge>
                    {data.projectName && <StatusBadge tone="neutral">{data.projectName}</StatusBadge>}
                    {data.aiSource && (
                      <StatusBadge tone={data.aiSource.startsWith("LLM:") ? "success" : "neutral"}>
                        {data.aiSource.startsWith("LLM:") ? `模型引擎：${data.aiSource.slice(4)}` : "规则引擎"}
                      </StatusBadge>
                    )}
                    <Button variant="link" size="xs" loading={loading} onClick={() => void loadAnalysis(true)}>
                      <RefreshCw className="h-3 w-3" />
                      重新剖析
                    </Button>
                    <Button variant="soft" size="xs" onClick={() => setRoleplayVisible(true)}>
                      <Swords className="h-3 w-3" />
                      拿这个客户实战对练
                    </Button>
                  </div>
                  <div className="text-sm text-fg">
                    <strong>{data.advisorName}</strong> ↔ <strong>{data.customerName}</strong> ({data.customerPhoneMasked})
                  </div>
                  {data.recordingUrl && (
                    <audio
                      src={resolveWorkphoneAudioUrl(data.recordingUrl)}
                      controls
                      style={{ height: 34, width: 320 }}
                    />
                  )}
                </div>

                <div className="flex gap-3">
                  <div className="re-deep-score-pill">
                    <span className="text-[11px] text-fg-muted">顾问 SOP 综合得分</span>
                    <strong
                      className={`text-xl re-tabular ${
                        data.overallAdvisorScore >= 80
                          ? "text-emerald-600"
                          : data.overallAdvisorScore >= 60
                            ? "text-amber-600"
                            : "text-red-600"
                      }`}
                    >
                      {data.overallAdvisorScore} 分
                    </strong>
                  </div>
                  <div className="re-deep-score-pill">
                    <span className="text-[11px] text-fg-muted">客户实时意向分</span>
                    <strong
                      className={`text-xl re-tabular ${
                        data.customerIntentScore >= 80
                          ? "text-emerald-600"
                          : data.customerIntentScore >= 60
                            ? "text-amber-600"
                            : "text-red-600"
                      }`}
                    >
                      {data.customerIntentScore} 分
                    </strong>
                  </div>
                </div>
              </div>

              <SurfaceCard padding="sm">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <strong className="text-xs text-fg">① 双向对话节奏（开口占比 Talk-to-Listen）</strong>
                  <StatusBadge tone="primary">{data.talkBalanceLabel}</StatusBadge>
                </div>
                <div className="re-deep-talk-bar">
                  <div className="re-deep-talk-adv" style={{ width: `${data.advisorTalkPct}%` }}>
                    顾问发言 {data.advisorTalkPct}%
                  </div>
                  <div className="re-deep-talk-cust" style={{ width: `${data.customerTalkPct}%` }}>
                    客户发言 {data.customerTalkPct}%
                  </div>
                </div>
              </SurfaceCard>

              <SurfaceCard padding="sm">
                <strong className="mb-2 block text-xs text-fg">② 销售顾问侧 · 5 维黄金动作 SOP 体检</strong>
                <div className="re-deep-sop-grid">
                  {data.advisorSopChecks.map((s) => (
                    <div key={s.key} className={`re-deep-sop-item ${!s.passed ? "failed" : ""}`}>
                      <div className="mb-1 flex justify-between text-xs font-semibold">
                        <span>
                          {s.passed ? "[达标]" : "[待补]"} {s.title}
                        </span>
                        <strong className="re-tabular">
                          {s.score}/{s.maxScore}
                        </strong>
                      </div>
                      <div className="text-xs text-fg-secondary leading-relaxed">{s.comment}</div>
                    </div>
                  ))}
                </div>
              </SurfaceCard>

              <SurfaceCard padding="sm">
                <strong className="mb-2 block text-xs text-fg">原话问题与参考话术对照</strong>
                <div className="space-y-2">
                  {data.championRewrites.map((rw, idx) => (
                    <div key={idx} className="rounded-lg border border-line bg-surface p-2.5 space-y-1.5">
                      <StatusBadge tone="danger">{rw.issueTag}</StatusBadge>
                      <div className="rounded bg-red-50 px-2 py-1.5 text-xs text-red-700">
                        <strong>原话/缺漏：</strong>
                        {rw.weakQuote}
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded bg-emerald-50 px-2 py-1.5 text-xs text-emerald-700">
                        <div>
                          <strong>参考改写：</strong>
                          {rw.championRewrite}
                        </div>
                        <Button
                          size="xs"
                          variant="link"
                          onClick={() => void copyTextWithToast(rw.championRewrite, "参考话术")}
                        >
                          一键复制
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </SurfaceCard>

              {((data.decisionMakerStances && data.decisionMakerStances.length > 0) ||
                (data.onsiteUnitFeedback && data.onsiteUnitFeedback.length > 0)) && (
                <SurfaceCard padding="sm" className="border-amber-300 bg-amber-50/60">
                  <strong className="mb-2 block text-xs text-fg">
                    现场多决策人站队拆解（支持派 vs 卡点人）& 房号真实好恶提取
                  </strong>
                  {data.decisionMakerStances && data.decisionMakerStances.length > 0 && (
                    <div className="re-deep-sop-grid mb-2">
                      {data.decisionMakerStances.map((st, i) => (
                        <div
                          key={i}
                          className={`re-deep-sop-item ${st.stance.includes("卡点") ? "failed" : ""}`}
                        >
                          <div className="mb-1 flex items-center justify-between text-xs font-semibold">
                            <span>{st.roleName}</span>
                            <StatusBadge
                              tone={
                                st.stance.includes("支持")
                                  ? "success"
                                  : st.stance.includes("卡点")
                                    ? "danger"
                                    : "warning"
                              }
                            >
                              {st.stance}
                            </StatusBadge>
                          </div>
                          <div className="text-xs text-fg-secondary">
                            <strong>核心关注：</strong>
                            {st.keyFocus}
                          </div>
                          <div className="mt-0.5 text-xs text-fg-secondary">
                            <strong>真实表态：</strong>
                            {st.concern}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {data.onsiteUnitFeedback && data.onsiteUnitFeedback.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {data.onsiteUnitFeedback.map((fb, i) => (
                        <StatusBadge key={i} tone="warning">
                          {fb}
                        </StatusBadge>
                      ))}
                    </div>
                  )}
                </SurfaceCard>
              )}

              <SurfaceCard padding="sm" className="space-y-2">
                <strong className="block text-xs text-fg">④ 客户侧 · 情绪温度、隐性抗性与自动提炼画像</strong>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-fg-muted">情绪走势：</span>
                  <strong className="text-blue-800">{data.customerSentimentTrajectory}</strong>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-semibold text-fg-muted">隐性抗性：</span>
                  {data.customerHiddenObjections.map((o) => (
                    <StatusBadge key={o} tone="danger">
                      {o}
                    </StatusBadge>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-semibold text-fg-muted">提炼画像：</span>
                  {data.extractedProfileTags.map((t) => (
                    <StatusBadge key={t} tone="success">
                      {t}
                    </StatusBadge>
                  ))}
                </div>
                <div className="rounded-md border-l-[3px] border-blue-600 bg-blue-50 px-2.5 py-2 text-xs text-blue-900">
                  <strong>AI 下一步跟进建议：</strong>
                  {data.nextWinningMove}
                </div>
              </SurfaceCard>

              <SurfaceCard padding="sm">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <strong className="text-xs text-fg">⑤ 单客户纵向多通电话演变轨迹</strong>
                  <StatusBadge tone="warning">{data.longitudinalTrendLabel}</StatusBadge>
                </div>
                <div className="flex flex-col gap-2">
                  {data.longitudinalPoints.map((pt) => (
                    <div
                      key={pt.callId}
                      className={`grid grid-cols-[60px_120px_1fr] items-center gap-2.5 rounded-md px-2 py-1.5 text-xs ${
                        pt.callId === data.callId ? "border border-blue-300 bg-blue-50" : "bg-surface-subtle"
                      }`}
                    >
                      <div className="font-bold text-fg-secondary">第 {pt.sequenceNo} 通</div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-slate-200">
                        <div className="h-full bg-blue-600" style={{ width: `${pt.customerIntentScore}%` }} />
                      </div>
                      <div className="text-fg-secondary">
                        <strong>
                          {pt.customerIntentScore}分 ({pt.sentimentLabel})
                        </strong>{" "}
                        · {pt.durationSec}秒 · {pt.keyShift}
                      </div>
                    </div>
                  ))}
                </div>
              </SurfaceCard>
            </>
          )}
        </div>
      </WorkspaceDrawer>

      <ReAdvisorAiToolkitDrawer
        open={roleplayVisible}
        onOpenChange={setRoleplayVisible}
        initialTab="roleplay"
        callId={data?.callId || callId}
        opportunityId={data?.opportunityId}
        customerName={data?.customerName}
      />
    </>
  );
}

// ==================== 2. ReAiStandardsConfigPanel (1:1 from ReAiStandardsConfigPanel.vue) ====================
export function ReAiStandardsConfigPanel() {
  const { isCompanyAdmin } = useWorkbenchAuth();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState<AiAnalysisProfileDto | null>(null);
  const [form, setForm] = useState({
    profileName: "",
    activeModelHint: "AUTO_PLATFORM_LLM",
    systemRolePrompt: "",
    sopWeights: { hook: 20, budget: 20, decisionChain: 20, objection: 20, closingInvite: 20 },
    companyPlaybook: [] as PlaybookEntry[],
    redlinesText: "",
    strictJsonSchemaEnabled: true
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = await getAiAnalysisProfile();
      setProfile(p);
      setForm({
        profileName: p.profileName,
        activeModelHint: p.activeModelHint || "AUTO_PLATFORM_LLM",
        systemRolePrompt: p.systemRolePrompt,
        sopWeights: { ...p.sopWeights },
        companyPlaybook: (p.companyPlaybook || []).map((x) => ({ ...x })),
        redlinesText: (p.forbiddenRedlines || []).join("\n"),
        strictJsonSchemaEnabled: p.strictJsonSchemaEnabled
      });
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "读取企业 AI 分析标准失败"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      const redlines = form.redlinesText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      const saved = await updateAiAnalysisProfile({
        profileName: form.profileName,
        activeModelHint: form.activeModelHint,
        systemRolePrompt: form.systemRolePrompt,
        sopWeights: { ...form.sopWeights },
        companyPlaybook: form.companyPlaybook.filter((x) => x.scenario.trim() && x.championScript.trim()),
        forbiddenRedlines: redlines,
        strictJsonSchemaEnabled: form.strictJsonSchemaEnabled
      });
      setProfile(saved);
      toast.success("多模型统一 AI 分析标准与底层话术库已保存！所有接入模型立即生效");
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "保存失败"));
    } finally {
      setSaving(false);
    }
  };

  if (loading && !profile) {
    return <div className="py-10 text-center text-xs text-fg-muted">正在读取企业 AI 分析标准…</div>;
  }

  return (
    <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
      <div className="lg:col-span-7">
        <SurfaceCard className="space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-line-subtle pb-2.5">
            <strong className="text-sm text-fg">企业 AI 分析标准与标准话术库</strong>
            {isCompanyAdmin ? (
              <Button variant="primary" size="xs" loading={saving} onClick={() => void save()}>
                保存并应用到全部模型
              </Button>
            ) : (
              <StatusBadge tone="neutral">当前角色只读（仅总管理侧/平台超管可修改）</StatusBadge>
            )}
          </div>

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-fg-secondary">规范版本名称</label>
              <Input
                disabled={!isCompanyAdmin}
                value={form.profileName}
                onChange={(e) => setForm((f) => ({ ...f, profileName: e.target.value }))}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-fg-secondary">首选接入大模型</label>
              <Select
                disabled={!isCompanyAdmin}
                value={form.activeModelHint}
                onValueChange={(v) => setForm((f) => ({ ...f, activeModelHint: v }))}
                options={[
                  { value: "AUTO_PLATFORM_LLM", label: "自动路由平台已配置大模型（推荐）" },
                  { value: "deepseek", label: "DeepSeek-V3 / R1（深度推理推荐）" },
                  { value: "qwen", label: "阿里通义千问 Qwen-Max" },
                  { value: "doubao", label: "字节豆包 Doubao-Pro" },
                  { value: "gemini", label: "Google Gemini 2.5 Pro" },
                  { value: "gpt", label: "OpenAI GPT-4o" }
                ]}
              />
            </div>

            <Switch
              disabled={!isCompanyAdmin}
              checked={form.strictJsonSchemaEnabled}
              onCheckedChange={(v) => setForm((f) => ({ ...f, strictJsonSchemaEnabled: v }))}
              label="开启严格 JSON Schema 校验 + 异常自动降级（确保任何模型输出 100% 结构化可渲染）"
            />

            <div>
              <label className="mb-1 block text-xs font-medium text-fg-secondary">底层分析方法论</label>
              <Textarea
                rows={4}
                disabled={!isCompanyAdmin}
                value={form.systemRolePrompt}
                onChange={(e) => setForm((f) => ({ ...f, systemRolePrompt: e.target.value }))}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-fg-secondary">顾问 5 维 SOP 权重</label>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["hook", "开场钩子"],
                    ["budget", "预算首付"],
                    ["decisionChain", "决策链"],
                    ["objection", "抗性化解"],
                    ["closingInvite", "邀约报备"]
                  ] as const
                ).map(([k, lbl]) => (
                  <label key={k} className="inline-flex items-center gap-1.5 text-xs text-fg-secondary">
                    <span>{lbl}</span>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      disabled={!isCompanyAdmin}
                      className="h-8 w-16 text-xs"
                      value={form.sopWeights[k]}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          sopWeights: { ...f.sopWeights, [k]: Number(e.target.value) || 0 }
                        }))
                      }
                    />
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-fg-secondary">企业底层话术库</label>
              <div className="space-y-2">
                {form.companyPlaybook.map((pb, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <Input
                      disabled={!isCompanyAdmin}
                      placeholder="适用抗性/场景（如：总价嫌贵）"
                      className="w-40 shrink-0"
                      value={pb.scenario}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          companyPlaybook: f.companyPlaybook.map((row, i) =>
                            i === idx ? { ...row, scenario: e.target.value } : row
                          )
                        }))
                      }
                    />
                    <Textarea
                      rows={2}
                      disabled={!isCompanyAdmin}
                      placeholder="企业标准回复话术"
                      className="flex-1"
                      value={pb.championScript}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          companyPlaybook: f.companyPlaybook.map((row, i) =>
                            i === idx ? { ...row, championScript: e.target.value } : row
                          )
                        }))
                      }
                    />
                    {isCompanyAdmin && (
                      <Button
                        variant="link"
                        size="xs"
                        className="text-danger"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            companyPlaybook: f.companyPlaybook.filter((_, i) => i !== idx)
                          }))
                        }
                      >
                        删
                      </Button>
                    )}
                  </div>
                ))}
                {isCompanyAdmin && (
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        companyPlaybook: [...f.companyPlaybook, { scenario: "", championScript: "" }]
                      }))
                    }
                  >
                    + 新增一条企业标准话术
                  </Button>
                )}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-fg-secondary">绝对合规红线</label>
              <Textarea
                rows={3}
                disabled={!isCompanyAdmin}
                placeholder="每行一条禁止 AI 或顾问触碰的红线"
                value={form.redlinesText}
                onChange={(e) => setForm((f) => ({ ...f, redlinesText: e.target.value }))}
              />
            </div>
          </div>
        </SurfaceCard>
      </div>

      <div className="lg:col-span-5">
        <SurfaceCard>
          <strong className="mb-2.5 block text-sm text-fg">
            实时编译预览 · 注入所有大模型的统一 System Prompt
          </strong>
          <pre className="re-feed-prompt-preview">{profile?.compiledSystemPromptPreview || ""}</pre>
        </SurfaceCard>
      </div>
    </div>
  );
}
