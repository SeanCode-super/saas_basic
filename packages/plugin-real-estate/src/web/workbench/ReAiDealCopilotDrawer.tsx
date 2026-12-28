import { getAuthBridge } from "@saas-basics/core-sdk";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Copy, RefreshCw, Sparkles, UserCheck } from "lucide-react";
import { Button, InlineAlert, StatusBadge, WorkspaceDrawer } from "@saas-basics/ui";
import { generateReDealCopilot, type ReAiDealCopilot } from "../../api";
import { extractErrMsg } from "./_workbenchHelpers";
import "./workbench.css";

export interface ReAiDealCopilotDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  opportunityId?: number | null;
  opportunityTitle?: string;
}

export function ReAiDealCopilotDrawer({
  open,
  onOpenChange,
  opportunityId,
  opportunityTitle
}: ReAiDealCopilotDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<ReAiDealCopilot | null>(null);
  const [errorText, setErrorText] = useState("");

  const temperatureMeta = useMemo(() => {
    const t = data?.temperature || "";
    if (t === "HOT") return { label: "高意向 · 建议推进签约", tone: "success" as const };
    if (t === "WARM") return { label: "稳步升温 · 重点推进", tone: "primary" as const };
    if (t === "AT_RISK") return { label: "流失风险 · 需重点回访", tone: "danger" as const };
    return { label: "低活跃度 · 建议重新触达", tone: "warning" as const };
  }, [data?.temperature]);

  const runCopilot = useCallback(async () => {
    if (!opportunityId) return;
    setLoading(true);
    setErrorText("");
    try {
      setData(await generateReDealCopilot(opportunityId));
    } catch (e: unknown) {
      setErrorText(extractErrMsg(e, "生成 AI 签单诊断失败"));
    } finally {
      setLoading(false);
    }
  }, [opportunityId]);

  useEffect(() => {
    if (open && opportunityId) {
      if (data?.opportunityId !== opportunityId) {
        setData(null);
      }
      void runCopilot();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, opportunityId]);

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`已复制${label}`);
    } catch {
      toast.warning("请手动选中文本复制");
    }
  };

  return (
    <WorkspaceDrawer
      open={open}
      onOpenChange={onOpenChange}
      width="680px"
      title={
        <div className="flex items-center justify-between gap-3 pr-2">
          <span className="inline-flex items-center gap-2 font-bold">
            <Sparkles className="h-4 w-4 text-blue-600" />
            AI 签单副驾驶 · {opportunityTitle || data?.opportunityTitle || "客户商机"}
          </span>
          <Button size="xs" variant="outline" loading={loading} onClick={() => void runCopilot()}>
            <RefreshCw className="h-3 w-3" />
            重新诊断
          </Button>
        </div>
      }
    >
      <div className="re-copilot-body">
        {errorText && <InlineAlert tone="danger" title={errorText} />}

        {loading && !data && (
          <div className="rounded-xl border border-line bg-surface-subtle p-6 text-center text-xs text-fg-muted">
            AI 正在综合历史跟进、拒单与谈单记录进行签单诊断…
          </div>
        )}

        {data && (
          <>
            {/* 1. 动态赢单率与温度 */}
            <section className="re-copilot-hero">
              <div className="re-copilot-score-ring">
                <span className="re-copilot-score-num re-tabular">{data.winProbability} 分</span>
                <span className="re-copilot-score-cap">跟进规则评分</span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <StatusBadge tone={temperatureMeta.tone}>{temperatureMeta.label}</StatusBadge>
                  <StatusBadge tone="neutral">
                    {data.aiSource === "LLM" ? `大模型 · ${data.modelId}` : "实时量化推理引擎"}
                  </StatusBadge>
                </div>
                <p className="mb-2 text-[13px] text-fg">
                  <strong>下一步推进：</strong>
                  {data.nextBestAction}
                </p>
                <div className="re-copilot-drivers">
                  {data.scoreDrivers.map((d) => (
                    <span key={d} className="re-copilot-driver-chip">
                      {d}
                    </span>
                  ))}
                </div>
              </div>
            </section>

            {/* 2. 可直接复制的微信高情商跟进文案 */}
            <section className="re-copilot-card is-highlight">
              <header className="re-copilot-card-head">
                <h4>推荐微信跟进文案</h4>
                <Button
                  variant="primary"
                  size="xs"
                  onClick={() => void copyText(data.wechatFollowUpCopy, "微信跟进文案")}
                >
                  <Copy className="h-3 w-3" />
                  一键复制发微信
                </Button>
              </header>
              <p className="re-copilot-wechat-box">{data.wechatFollowUpCopy}</p>
            </section>

            {/* 3. 客户真实抗性诊断 */}
            <section className="re-copilot-card">
              <header className="re-copilot-card-head">
                <h4>客户真实抗性诊断（基于跟进与拒单记录）</h4>
              </header>
              <div className="flex flex-col gap-2">
                {data.buyerResistances.map((r, idx) => (
                  <div key={idx} className="flex items-center gap-2.5 text-[13px]">
                    <StatusBadge
                      tone={r.severity === "HIGH" ? "danger" : r.severity === "MEDIUM" ? "warning" : "neutral"}
                    >
                      {r.category}
                    </StatusBadge>
                    <span className="text-fg-secondary">{r.signal}</span>
                  </div>
                ))}
              </div>
            </section>

            {/* 4. 销冠异议化解话术 */}
            <section className="re-copilot-card">
              <header className="re-copilot-card-head">
                <h4>异议应对参考话术</h4>
              </header>
              <div className="flex flex-col gap-2">
                {data.objectionPlaybooks.map((p, idx) => (
                  <article key={idx} className="re-copilot-playbook">
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-[13px]">
                      <strong>
                        抗性 {idx + 1}：{p.objection}
                      </strong>
                      <Button
                        variant="link"
                        size="xs"
                        onClick={() => void copyText(p.responseScript, "化解话术")}
                      >
                        <Copy className="h-3 w-3" />
                        复制话术
                      </Button>
                    </div>
                    <p className="mb-1.5 text-[13px] leading-relaxed text-fg">{p.responseScript}</p>
                    <small className="text-[11px] text-fg-muted">战术目标：{p.tacticalGoal}</small>
                  </article>
                ))}
              </div>
            </section>

            {/* 5. 主管 1 分钟陪访救单简报 */}
            {data.managerBrief && getAuthBridge().getWorkspaceContext?.()?.kind !== "PERSONAL" && <section className="re-copilot-card is-manager">
              <header className="re-copilot-card-head">
                <h4>
                  <UserCheck className="h-4 w-4 text-amber-600" />
                  主管陪访协谈简报
                </h4>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => void copyText(data.managerBrief.managerOpeningScript, "主管切入话术")}
                >
                  <Copy className="h-3 w-3" />
                  复制切入话术
                </Button>
              </header>
              <p className="mb-2 text-[13px] leading-relaxed text-fg">
                <strong>客户定性：</strong>
                {data.managerBrief.buyerProfile}
              </p>
              <div className="mb-2 text-[13px] text-fg">
                <strong>需主管现场核实的盲区：</strong>
                <ul className="mt-1 list-disc pl-5 space-y-0.5 text-fg-secondary">
                  {data.managerBrief.blindSpots.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              </div>
              <p className="re-copilot-mgr-opening">{data.managerBrief.managerOpeningScript}</p>
              <p className="m-0 text-[13px] leading-relaxed text-fg">
                <strong>管理干预建议：</strong>
                {data.managerBrief.recommendedIntervention}
              </p>
            </section>}
          </>
        )}
      </div>
    </WorkspaceDrawer>
  );
}

export default ReAiDealCopilotDrawer;
