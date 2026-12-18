import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { BookOpen, RefreshCw, Send, ShieldAlert, Sparkles, Swords } from "lucide-react";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  EmptyState,
  InlineAlert,
  Input,
  SegmentedTabs,
  StatusBadge,
  SurfaceCard,
  Textarea,
  WorkspaceDrawer
} from "@saas-basics/ui";
import {
  getAdvisorBattleCard,
  getReKnowledgeStatus,
  runAdvisorCallRoleplay,
  searchReKnowledge,
  streamAdvisorReplyCopilot,
  syncReKnowledgeBase,
  type BattleCardResponse,
  type RagCitationItem
} from "../api";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  opportunityId?: number;
  customerLabel?: string;
}

export function ReAdvisorAiToolkitDrawer({ open, onOpenChange, opportunityId, customerLabel }: Props) {
  const [tab, setTab] = useState<"copilot" | "battle" | "roleplay" | "kb">("copilot");

  // SSE Reply Copilot
  const [buyerMessage, setBuyerMessage] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [streamReply, setStreamReply] = useState("");
  const [streamStage, setStreamStage] = useState("");
  const [citations, setCitations] = useState<RagCitationItem[]>([]);

  // Battle card
  const [battleCard, setBattleCard] = useState<BattleCardResponse | null>(null);

  // Roleplay
  const [roleplayInput, setRoleplayInput] = useState("客户嫌总价偏高且担心后期学区划片变动，应该如何切入？");
  const [roleplayReply, setRoleplayReply] = useState("");

  // KB Search
  const [kbQuery, setKbQuery] = useState("");
  const [kbHits, setKbHits] = useState<RagCitationItem[]>([]);

  const kbStatusQ = useQuery({
    queryKey: ["re", "kb-status"],
    queryFn: getReKnowledgeStatus,
    enabled: open && tab === "kb"
  });

  const syncKbMut = useMutation({
    mutationFn: syncReKnowledgeBase,
    onSuccess: (res) => {
      toast.success(res.message || `已同步 ${res.docCount} 份实时房产文档`);
      void kbStatusQ.refetch();
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "同步知识库失败"))
  });

  const battleMut = useMutation({
    mutationFn: () => getAdvisorBattleCard(opportunityId!, true),
    onSuccess: (res) => {
      setBattleCard(res);
      toast.success("AI 客户战情卡已生成");
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "生成战情卡失败"))
  });

  const roleplayMut = useMutation({
    mutationFn: () =>
      runAdvisorCallRoleplay({
        opportunityId,
        advisorReply: roleplayInput
      }),
    onSuccess: (res) => {
      setRoleplayReply(
        `【模拟客户回应】${res.buyerReply}\n\n【教练评分 (${res.coachScore} 分)】${res.coachGoodPoints.join("；")}\n【推荐销冠话术】${res.championCounterScript}`
      );
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "AI 对练执行失败"))
  });

  const searchKbMut = useMutation({
    mutationFn: () => searchReKnowledge(kbQuery.trim(), 5),
    onSuccess: (hits) => setKbHits(hits ?? []),
    onError: (e) => toast.error(extractApiErrorMessage(e, "检索知识库失败"))
  });

  const handleStreamCopilot = async () => {
    if (!buyerMessage.trim() || streaming) return;
    setStreaming(true);
    setStreamReply("");
    setStreamStage("正在检索楼盘政策与历史对话...");
    setCitations([]);
    try {
      await streamAdvisorReplyCopilot(
        {
          opportunityId,
          customerMessage: buyerMessage.trim(),
          scene: "WECHAT_REPLY"
        },
        {
          onStatus: (st) => setStreamStage(st.message || st.stage || ""),
          onCitations: (c) => setCitations((c.citations as RagCitationItem[]) ?? []),
          onDelta: (chunk) => setStreamReply((prev) => prev + chunk),
          onResult: (res) => {
            if (!streamReply && res?.replies?.[0]?.script) {
              setStreamReply(res.replies.map((r) => `【${r.styleLabel}】\n${r.script}`).join("\n\n"));
            }
          },
          onError: (msg) => toast.error(msg),
          onDone: () => setStreamStage("流式生成完毕")
        }
      );
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "AI 流式回复失败"));
    } finally {
      setStreaming(false);
    }
  };

  return (
    <WorkspaceDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={`AI 销售顾问全链路赋能中心${customerLabel ? ` · ${customerLabel}` : ""}`}
      width="680px"
    >
      <div className="flex flex-col gap-4">
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: "copilot", label: "SSE 谈单副驾驶" },
            { value: "battle", label: "客户战情卡" },
            { value: "roleplay", label: "AI 异议对练" },
            { value: "kb", label: "房产知识库" }
          ]}
        />

        {tab === "copilot" && (
          <div className="flex flex-col gap-3">
            <Textarea
              rows={3}
              value={buyerMessage}
              onChange={(e) => setBuyerMessage(e.target.value)}
              placeholder="粘贴客户微信/电话原话（例如：你们这个户型公摊太大了，隔壁盘单价便宜 2000...）"
            />
            <div className="flex items-center justify-between">
              <span className="text-xs text-fg-muted">{streamStage || "支持实时流式生成 + 企业 RAG 政策溯源"}</span>
              <Button variant="primary" size="xs" loading={streaming} onClick={() => void handleStreamCopilot()}>
                <Send className="h-3.5 w-3.5" />
                生成高情商回复
              </Button>
            </div>
            {streamReply && (
              <SurfaceCard className="whitespace-pre-wrap text-xs leading-relaxed text-fg">
                {streamReply}
              </SurfaceCard>
            )}
            {citations.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <div className="text-xs font-semibold text-fg-muted">RAG 知识库依据 ({citations.length})</div>
                {citations.map((c) => (
                  <div key={c.citationNo} className="rounded-lg border border-line bg-surface-subtle p-2.5 text-xs">
                    <div className="font-semibold text-brand-text">[{c.citationNo}] {c.docName} · {c.sectionTitle}</div>
                    <div className="mt-1 text-fg-secondary">{c.excerpt}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "battle" && (
          <div className="flex flex-col gap-3">
            {opportunityId ? (
              <>
                <div className="flex justify-end">
                  <Button variant="primary" size="xs" loading={battleMut.isPending} onClick={() => battleMut.mutate()}>
                    <Sparkles className="h-3.5 w-3.5" />
                    刷新 AI 战情分析
                  </Button>
                </div>
                {battleCard ? (
                  <div className="flex flex-col gap-3 text-xs">
                    <InlineAlert tone="info" title={`${battleCard.customerName} · 预计赢单率 ${battleCard.winProbabilityPct}%`}>
                      {battleCard.oneLineStatus}
                    </InlineAlert>
                    {battleCard.openingHook && (
                      <SurfaceCard padding="sm">
                        <div className="font-semibold text-fg">黄金开场白</div>
                        <div className="mt-1 text-fg-secondary">{battleCard.openingHook}</div>
                      </SurfaceCard>
                    )}
                    {battleCard.threeMustAskQuestions?.length > 0 && (
                      <SurfaceCard padding="sm">
                        <div className="font-semibold text-fg">必问挖掘清单</div>
                        <ul className="mt-1 list-disc pl-4 space-y-1 text-fg-secondary">
                          {battleCard.threeMustAskQuestions.map((q, i) => <li key={i}>{q}</li>)}
                        </ul>
                      </SurfaceCard>
                    )}
                    {battleCard.redLinesDoNotMention?.length > 0 && (
                      <SurfaceCard padding="sm">
                        <div className="flex items-center gap-1 font-semibold text-danger">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          避坑红线
                        </div>
                        <ul className="mt-1 list-disc pl-4 space-y-1 text-fg-secondary">
                          {battleCard.redLinesDoNotMention.map((r, i) => <li key={i}>{r}</li>)}
                        </ul>
                      </SurfaceCard>
                    )}
                  </div>
                ) : (
                  <EmptyState title="点击上方按钮生成实时战情卡" description="综合分析家庭决策链、顾虑点与高匹配房源" />
                )}
              </>
            ) : (
              <EmptyState title="请先从客户列表选择一位客户" description="在「客户与资源」点击任意客户的「AI 赋能」即可直达战情卡" />
            )}
          </div>
        )}

        {tab === "roleplay" && (
          <div className="flex flex-col gap-3">
            <Textarea rows={3} value={roleplayInput} onChange={(e) => setRoleplayInput(e.target.value)} />
            <div className="flex justify-end">
              <Button variant="primary" size="xs" loading={roleplayMut.isPending} onClick={() => roleplayMut.mutate()}>
                <Swords className="h-3.5 w-3.5" />
                发起 AI 实战演练评分
              </Button>
            </div>
            {roleplayReply && (
              <SurfaceCard className="whitespace-pre-wrap text-xs leading-relaxed text-fg">
                {roleplayReply}
              </SurfaceCard>
            )}
          </div>
        )}

        {tab === "kb" && (
          <div className="flex flex-col gap-3">
            <SurfaceCard padding="sm" className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <BookOpen className="h-4 w-4 text-brand" />
                <span>
                  房产专属知识库：{kbStatusQ.data?.ready ? `已连接 (${kbStatusQ.data.docCount} 篇 / ${kbStatusQ.data.chunkCount} 切片)` : "待同步"}
                </span>
              </div>
              <Button variant="soft" size="xs" loading={syncKbMut.isPending} onClick={() => syncKbMut.mutate()}>
                <RefreshCw className="h-3.5 w-3.5" />
                同步实时房产数据
              </Button>
            </SurfaceCard>
            <div className="flex gap-2">
              <Input value={kbQuery} onChange={(e) => setKbQuery(e.target.value)} placeholder="检索楼盘价格、首付政策、户型亮点..." />
              <Button variant="primary" size="md" loading={searchKbMut.isPending} onClick={() => searchKbMut.mutate()}>
                检索
              </Button>
            </div>
            <div className="flex flex-col gap-2">
              {kbHits.map((h) => (
                <div key={h.citationNo} className="rounded-xl border border-line bg-surface-subtle p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-fg">{h.docName}</span>
                    <StatusBadge tone="primary">{(Number(h.score ?? 0) * 100).toFixed(0)}%</StatusBadge>
                  </div>
                  <div className="mt-1 text-fg-secondary">{h.excerpt}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </WorkspaceDrawer>
  );
}
