import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import DOMPurify from "dompurify";
import { toast } from "sonner";
import {
  BookOpen,
  FileSearch,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload
} from "lucide-react";
import {
  askKnowledge,
  deleteKnowledgeDoc,
  fetchKnowledgeBases,
  fetchKnowledgeChunks,
  fetchKnowledgeDocs,
  ingestKnowledgeText,
  reviewDocumentCompliance,
  saveKnowledgeBase,
  submitRagTraceFeedback,
  updateKnowledgeDocAcl,
  uploadKnowledgeDoc,
  type DocumentReviewResponse,
  type KnowledgeAskResponse,
  type KnowledgeChunkRow,
  type KnowledgeDocRow
} from "@saas-basics/core-sdk/api/ai";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import { pluginRegistry } from "@saas-basics/plugin-sdk";
import {
  Button,
  ConfirmDialog,
  ControlSurface,
  EmptyState,
  InlineAlert,
  Input,
  ModalDialog,
  ProDataTable,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Switch,
  Textarea,
  WorkspaceDrawer,
  cn
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import { RagEvaluationTab } from "./components/RagEvaluationTab";
import { RagEngineObservabilityTab } from "./components/RagEngineObservabilityTab";

type RightTab = "docs" | "rag" | "review" | "eval" | "engine";

const CATEGORY_LABELS: Record<string, string> = {
  COMPLIANCE: "法务合规",
  OPERATIONS: "运营制度",
  ENGINEERING: "技术研发",
  GENERAL: "通用知识",
  REAL_ESTATE: "房产业务"
};

const VISIBILITY_LABELS: Record<string, string> = {
  ALL: "全员可见",
  DEPT: "指定部门",
  ROLE: "指定角色",
  MANAGEMENT_ONLY: "仅管理层"
};

const SECURITY_LABELS: Record<string, string> = {
  PUBLIC: "公开",
  INTERNAL: "内部",
  CONFIDENTIAL: "机密",
  RESTRICTED: "绝密"
};

function securityTone(level?: string) {
  const u = (level || "INTERNAL").toUpperCase();
  if (u === "RESTRICTED") return "danger" as const;
  if (u === "CONFIDENTIAL") return "warning" as const;
  if (u === "PUBLIC") return "success" as const;
  return "neutral" as const;
}

function renderSafeHtml(raw?: string): string {
  const html = (raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, '<code class="rounded bg-surface-subtle px-1 py-0.5 text-xs font-mono">$1</code>')
    .replace(/\n/g, "<br/>");
  return DOMPurify.sanitize(html);
}

export default function KnowledgeBaseView() {
  const qc = useQueryClient();
  const { hasPermission, hasFeature } = useAuthStore();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeKbId, setActiveKbId] = useState<number | undefined>();
  const [activeTab, setActiveTab] = useState<RightTab>("docs");

  // Modals / Drawers
  const [kbModalOpen, setKbModalOpen] = useState(false);
  const [textModalOpen, setTextModalOpen] = useState(false);
  const [aclDoc, setAclDoc] = useState<KnowledgeDocRow | null>(null);
  const [chunkDoc, setChunkDoc] = useState<KnowledgeDocRow | null>(null);
  const [deletingDoc, setDeletingDoc] = useState<KnowledgeDocRow | null>(null);

  const [kbForm, setKbForm] = useState({
    kbName: "",
    category: "OPERATIONS",
    chunkStrategy: "LAYOUT_AWARE",
    defaultSecurityLevel: "INTERNAL",
    chunkSize: 480,
    remark: ""
  });

  const [textForm, setTextForm] = useState({
    docName: "",
    fileType: "MD",
    visibilityScope: "ALL",
    securityLevel: "INTERNAL",
    allowedDeptIds: "",
    allowedRoleCodes: "",
    content: ""
  });

  const [aclForm, setAclForm] = useState({
    visibilityScope: "ALL",
    securityLevel: "INTERNAL",
    allowedDeptIds: "",
    allowedRoleCodes: ""
  });

  // Multi-turn RAG Q&A state
  const [askInput, setAskInput] = useState("");
  const [askResult, setAskResult] = useState<KnowledgeAskResponse | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [enableQueryRewrite, setEnableQueryRewrite] = useState(true);
  const [enableRerank, setEnableRerank] = useState(true);
  const [feedbackMap, setFeedbackMap] = useState<Record<number, number>>({});

  // Contract Compliance Review state
  const [reviewTitle, setReviewTitle] = useState("某企业补充合作协议（待审版）");
  const [reviewText, setReviewText] = useState(
    "第一条 付款方式：合同总价 800,000 元，签署后首付款 10%，其余 90% 在验收后 90 天支付。\n第二条 违约责任：乙方承担甲方全部间接损失及无限连带责任。"
  );
  const [reviewResult, setReviewResult] = useState<DocumentReviewResponse | null>(null);

  const kbsQuery = useQuery({
    queryKey: queryKeys.ai.knowledgeBases(),
    queryFn: fetchKnowledgeBases
  });

  const kbs = useMemo(() => kbsQuery.data ?? [], [kbsQuery.data]);

  useEffect(() => {
    if (!activeKbId && kbs.length > 0) {
      const preferred = kbs.find((k) => (k.docCount || 0) > 0) ?? kbs[0];
      setActiveKbId(preferred.id);
    }
  }, [kbs, activeKbId]);

  const activeKb = useMemo(() => kbs.find((k) => k.id === activeKbId), [kbs, activeKbId]);

  const docsQuery = useQuery({
    queryKey: queryKeys.ai.knowledgeDocs(activeKbId),
    queryFn: () => fetchKnowledgeDocs(activeKbId),
    enabled: Boolean(activeKbId)
  });

  const chunksQuery = useQuery({
    queryKey: queryKeys.ai.knowledgeChunks(chunkDoc?.id),
    queryFn: () => fetchKnowledgeChunks(chunkDoc!.id),
    enabled: Boolean(chunkDoc?.id)
  });

  const createKbMut = useMutation({
    mutationFn: () =>
      saveKnowledgeBase({
        kbName: kbForm.kbName.trim(),
        category: kbForm.category,
        chunkStrategy: kbForm.chunkStrategy,
        defaultSecurityLevel: kbForm.defaultSecurityLevel,
        chunkSize: kbForm.chunkSize,
        remark: kbForm.remark.trim() || undefined
      }),
    onSuccess: (created) => {
      toast.success(`知识库「${created.kbName}」已创建`);
      setKbModalOpen(false);
      setActiveKbId(created.id);
      setKbForm({ kbName: "", category: "OPERATIONS", chunkStrategy: "LAYOUT_AWARE", defaultSecurityLevel: "INTERNAL", chunkSize: 480, remark: "" });
      void qc.invalidateQueries({ queryKey: queryKeys.ai.knowledgeBases() });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "创建知识库失败"))
  });

  const uploadMut = useMutation({
    mutationFn: (file: File) => uploadKnowledgeDoc(activeKbId!, file),
    onSuccess: (doc) => {
      toast.success(`文档《${doc.docName}》已解析入库（${doc.chunkCount} 个切片）`);
      void qc.invalidateQueries({ queryKey: queryKeys.ai.knowledgeBases() });
      void qc.invalidateQueries({ queryKey: queryKeys.ai.knowledgeDocs(activeKbId) });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "上传解析失败"))
  });

  const ingestTextMut = useMutation({
    mutationFn: () =>
      ingestKnowledgeText({
        kbId: activeKbId!,
        docName: textForm.docName.trim(),
        fileType: textForm.fileType,
        visibilityScope: textForm.visibilityScope,
        securityLevel: textForm.securityLevel,
        allowedDeptIds: textForm.allowedDeptIds.trim() || undefined,
        allowedRoleCodes: textForm.allowedRoleCodes.trim() || undefined,
        content: textForm.content.trim()
      }),
    onSuccess: (doc) => {
      toast.success(`已索引入库（${doc.chunkCount} 个切片）`);
      setTextModalOpen(false);
      setTextForm({ docName: "", fileType: "MD", visibilityScope: "ALL", securityLevel: "INTERNAL", allowedDeptIds: "", allowedRoleCodes: "", content: "" });
      void qc.invalidateQueries({ queryKey: queryKeys.ai.knowledgeBases() });
      void qc.invalidateQueries({ queryKey: queryKeys.ai.knowledgeDocs(activeKbId) });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "录入文档失败"))
  });

  const saveAclMut = useMutation({
    mutationFn: () =>
      updateKnowledgeDocAcl(aclDoc!.id, {
        visibilityScope: aclForm.visibilityScope,
        securityLevel: aclForm.securityLevel,
        allowedDeptIds: aclForm.allowedDeptIds.trim() || undefined,
        allowedRoleCodes: aclForm.allowedRoleCodes.trim() || undefined
      }),
    onSuccess: () => {
      toast.success("文档 ACL 与密级已更新，检索前预过滤即时生效");
      setAclDoc(null);
      void qc.invalidateQueries({ queryKey: queryKeys.ai.knowledgeDocs(activeKbId) });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "更新权限失败"))
  });

  const deleteDocMut = useMutation({
    mutationFn: (id: number) => deleteKnowledgeDoc(id),
    onSuccess: () => {
      toast.success("文档已删除");
      setDeletingDoc(null);
      void qc.invalidateQueries({ queryKey: queryKeys.ai.knowledgeBases() });
      void qc.invalidateQueries({ queryKey: queryKeys.ai.knowledgeDocs(activeKbId) });
    }
  });

  const askMut = useMutation({
    mutationFn: (question: string) =>
      askKnowledge({
        kbId: activeKbId,
        question,
        topK: 4,
        conversationHistory: history.slice(-4),
        enableQueryRewrite,
        enableRerank
      }),
    onSuccess: (res, question) => {
      setAskResult(res);
      if (!res.injectionBlocked) {
        setHistory((prev) => [...prev.slice(-5), question]);
      }
      void qc.invalidateQueries({ queryKey: queryKeys.ai.ragTraces(activeKbId) });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "混合检索问答失败"))
  });

  const feedbackMut = useMutation({
    mutationFn: ({ traceId, rating }: { traceId: number; rating: 1 | -1 }) =>
      submitRagTraceFeedback(traceId, rating),
    onSuccess: (_data, vars) => {
      setFeedbackMap((prev) => ({ ...prev, [vars.traceId]: vars.rating }));
      toast.success(vars.rating > 0 ? "已记录正向质量反馈" : "已记录改进反馈，进入评测回归队列");
      void qc.invalidateQueries({ queryKey: queryKeys.ai.ragTraces(activeKbId) });
    }
  });

  const reviewMut = useMutation({
    mutationFn: () =>
      reviewDocumentCompliance({
        kbId: activeKbId,
        documentTitle: reviewTitle.trim() || "待审协议",
        documentText: reviewText.trim()
      }),
    onSuccess: setReviewResult,
    onError: (e) => toast.error(extractApiErrorMessage(e, "合规审查失败"))
  });

  const docCols: ColumnDef<KnowledgeDocRow, unknown>[] = [
    {
      accessorKey: "docName",
      header: "文档标题",
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5 min-w-0 max-w-[200px]">
          <span className="truncate font-medium text-fg" title={row.original.docName}>
            {row.original.docName}
          </span>
          {(row.original.docVersion ?? 1) > 1 && (
            <StatusBadge tone="primary">v{row.original.docVersion}</StatusBadge>
          )}
        </div>
      )
    },
    {
      id: "format",
      header: "格式",
      size: 92,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone="neutral">{row.original.fileType || "TXT"}</StatusBadge>
      )
    },
    {
      id: "acl",
      header: "可见范围 / 密级",
      size: 142,
      meta: { align: "center" },
      cell: ({ row }) => (
        <div className="inline-flex items-center gap-1">
          <StatusBadge tone={row.original.visibilityScope === "MANAGEMENT_ONLY" ? "warning" : "neutral"}>
            {VISIBILITY_LABELS[(row.original.visibilityScope || "ALL").toUpperCase()] || "全员"}
          </StatusBadge>
          <StatusBadge tone={securityTone(row.original.securityLevel)}>
            {SECURITY_LABELS[(row.original.securityLevel || "INTERNAL").toUpperCase()] || "内部"}
          </StatusBadge>
        </div>
      )
    },
    {
      accessorKey: "chunkCount",
      header: "切片",
      size: 52,
      meta: { align: "center" },
      cell: ({ row }) => <span className="tabular-nums text-fg-secondary">{row.original.chunkCount}</span>
    },
    {
      id: "actions",
      header: "操作",
      size: 132,
      meta: { align: "right" },
      cell: ({ row }) => (
        <div className="inline-flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              setAclDoc(row.original);
              setAclForm({
                visibilityScope: row.original.visibilityScope || "ALL",
                securityLevel: row.original.securityLevel || "INTERNAL",
                allowedDeptIds: row.original.allowedDeptIds || "",
                allowedRoleCodes: row.original.allowedRoleCodes || ""
              });
            }}
          >
            <Lock className="h-3 w-3" />
            权限
          </Button>
          <Button variant="ghost" size="xs" onClick={() => setChunkDoc(row.original)}>
            切片
          </Button>
          <Button variant="ghost" size="iconSm" onClick={() => setDeletingDoc(row.original)} title="删除">
            <Trash2 className="h-3.5 w-3.5 text-danger" />
          </Button>
        </div>
      )
    }
  ];

  // Plugin header slots (e.g., Real Estate live SHA-256 sync injects cleanly here without coupling main!)
  const kbPluginHeaderSlots = pluginRegistry.getSlots("ai.knowledge.header-actions");

  const handleRefreshAll = () => {
    void qc.invalidateQueries({ queryKey: queryKeys.ai.knowledgeBases() });
    void qc.invalidateQueries({ queryKey: queryKeys.ai.knowledgeDocs(activeKbId) });
  };

  return (
    <ControlSurface
      title="企业知识库 (RAG V2)"
      actions={
        <>
          {kbPluginHeaderSlots.map((slot) => (
            <div key={slot.id}>
              {slot.render({
                activeKbId,
                activeKbCode: activeKb?.kbCode,
                activeKbCategory: activeKb?.category,
                hasPermission,
                hasFeature,
                onKnowledgeSynced: (kbId) => {
                  if (kbId) {
                    setActiveKbId(kbId);
                    setActiveTab("docs");
                  }
                  handleRefreshAll();
                }
              })}
            </div>
          ))}
          <Button variant="outline" size="sm" loading={kbsQuery.isFetching} onClick={handleRefreshAll}>
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </Button>
          <Button variant="primary" size="sm" onClick={() => setKbModalOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            新建知识库
          </Button>
        </>
      }
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.pptx,.xlsx,.xls,.txt,.md,.csv,.json,.html,.htm,.png,.jpg,.jpeg,.webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file && activeKbId) uploadMut.mutate(file);
        }}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[248px_minmax(0,1fr)] items-start">
        {/* Left KB Selector */}
        <SurfaceCard padding="sm" className="lg:sticky lg:top-0">
          <div className="mb-2.5 flex items-center justify-between px-1">
            <h2 className="text-[13px] font-semibold text-fg">知识库 ({kbs.length})</h2>
          </div>
          <div className="flex flex-col gap-1">
            {kbs.map((kb) => {
              const active = kb.id === activeKbId;
              return (
                <button
                  key={kb.id}
                  type="button"
                  onClick={() => {
                    setActiveKbId(kb.id);
                    setAskResult(null);
                    setHistory([]);
                  }}
                  className={cn(
                    "flex flex-col gap-1 rounded-lg border px-3 py-2.5 text-left transition-colors cursor-pointer",
                    active
                      ? "border-brand-border bg-brand-soft"
                      : "border-transparent hover:border-line hover:bg-surface-subtle"
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <BookOpen className={cn("h-3.5 w-3.5 shrink-0", active ? "text-brand" : "text-fg-muted")} />
                    <span className="truncate text-[13px] font-semibold text-fg">{kb.kbName}</span>
                  </div>
                  <div className="flex items-center justify-between pl-5.5 text-[11.5px] text-fg-muted">
                    <span>{CATEGORY_LABELS[(kb.category || "").toUpperCase()] || kb.category || "通用"}</span>
                    <span className="tabular-nums">
                      {kb.docCount} 篇 · {kb.chunkCount} 块
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </SurfaceCard>

        {/* Right 5-Tab RAG Workbench */}
        <SurfaceCard className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-3">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="truncate text-[15px] font-semibold text-fg">{activeKb?.kbName || "选择知识库"}</h2>
              {activeKb?.vectorStoreType && (
                <StatusBadge tone="neutral">
                  {activeKb.vectorStoreType === "QDRANT"
                    ? "Qdrant HNSW"
                    : activeKb.vectorStoreType === "PGVECTOR"
                      ? "pgvector"
                      : "混合索引"}
                </StatusBadge>
              )}
            </div>
            <SegmentedTabs
              value={activeTab}
              onChange={setActiveTab}
              options={[
                { value: "docs", label: "文档与权限", badge: docsQuery.data?.length ?? 0 },
                { value: "rag", label: "混合问答" },
                { value: "review", label: "合同审查" },
                { value: "eval", label: "评测基准" },
                { value: "engine", label: "引擎与追踪" }
              ]}
            />
          </div>

          {activeTab === "docs" && (
            <ProDataTable
              tableId="rag-kb-docs"
              data={docsQuery.data ?? []}
              columns={docCols}
              loading={docsQuery.isLoading}
              enableColumnToggle={false}
              emptyText="当前知识库暂无文档，支持上传 PDF/Word/PPT/Excel/图片 OCR 或直接录入"
              toolbarRight={
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    loading={uploadMut.isPending}
                    disabled={!activeKbId}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    上传文件 (PDF/Office/图)
                  </Button>
                  <Button
                    variant="soft"
                    size="sm"
                    disabled={!activeKbId}
                    onClick={() => setTextModalOpen(true)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    录入文本
                  </Button>
                </>
              }
            />
          )}

          {activeTab === "rag" && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-surface-subtle p-3.5">
                <div className="flex gap-2">
                  <Input
                    value={askInput}
                    onChange={(e) => setAskInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && askInput.trim() && !askMut.isPending) {
                        askMut.mutate(askInput.trim());
                      }
                    }}
                    placeholder="输入业务问题进行多轮权限感知混合检索问答..."
                    leadingIcon={<Search className="h-4 w-4" />}
                  />
                  <Button
                    variant="primary"
                    size="md"
                    loading={askMut.isPending}
                    onClick={() => {
                      if (!askInput.trim()) {
                        toast.warning("请输入提问内容");
                        return;
                      }
                      askMut.mutate(askInput.trim());
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    检索作答
                  </Button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-4">
                    <Switch checked={enableQueryRewrite} onCheckedChange={setEnableQueryRewrite} label="多轮查询改写" />
                    <Switch checked={enableRerank} onCheckedChange={setEnableRerank} label="交叉精排 (Rerank)" />
                  </div>
                  {history.length > 0 && (
                    <div className="flex items-center gap-2 text-fg-muted">
                      <span>已记忆 {history.length} 轮上下文</span>
                      <Button
                        variant="link"
                        size="xs"
                        onClick={() => {
                          setHistory([]);
                          setAskResult(null);
                        }}
                      >
                        清空对话
                      </Button>
                    </div>
                  )}
                </div>
              </div>

              {askResult ? (
                <div className="flex flex-col gap-3">
                  {/* Telemetry & Security Bar */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {askResult.injectionBlocked ? (
                      <StatusBadge tone="danger">
                        <ShieldAlert className="h-3 w-3" />
                        防提示词注入已拦截
                      </StatusBadge>
                    ) : askResult.hallucinationFlagged ? (
                      <StatusBadge tone="warning">低证据忠实度提示</StatusBadge>
                    ) : (
                      <StatusBadge tone="success">
                        忠实度 {((askResult.faithfulnessScore ?? 1) * 100).toFixed(0)}%
                      </StatusBadge>
                    )}
                    {askResult.aclFilterSummary && <StatusBadge tone="neutral">{askResult.aclFilterSummary}</StatusBadge>}
                    <span className="text-[11.5px] text-fg-muted tabular-nums">
                      总耗时 {askResult.latencyMs}ms（改写 {askResult.rewriteMs ?? 0} · 检索 {askResult.retrieveMs ?? 0} · 重排 {askResult.rerankMs ?? 0} · 生成 {askResult.llmMs ?? 0}ms）
                    </span>
                  </div>

                  {askResult.rewrittenQuestion && askResult.rewrittenQuestion !== askResult.question && (
                    <InlineAlert tone="info" title={`多轮查询改写：${askResult.rewrittenQuestion}`} />
                  )}

                  <div
                    className={cn(
                      "rounded-xl border p-4",
                      askResult.injectionBlocked
                        ? "border-danger-border bg-danger-soft/60"
                        : "border-line bg-surface"
                    )}
                  >
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-2 text-xs text-fg-muted">
                      <span>
                        命中 {askResult.citations.length} 条权威依据 · {askResult.vectorStoreType || "MYSQL_HYBRID"} / {askResult.rerankEngine || "LOCAL"}
                      </span>
                      {askResult.traceId && !askResult.injectionBlocked && (
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="xs"
                            variant={feedbackMap[askResult.traceId] === 1 ? "primary" : "outline"}
                            loading={feedbackMut.isPending}
                            onClick={() => feedbackMut.mutate({ traceId: askResult.traceId!, rating: 1 })}
                          >
                            {feedbackMap[askResult.traceId] === 1 ? "已标记准确" : "回答准确"}
                          </Button>
                          <Button
                            size="xs"
                            variant={feedbackMap[askResult.traceId] === -1 ? "danger" : "outline"}
                            loading={feedbackMut.isPending}
                            onClick={() => feedbackMut.mutate({ traceId: askResult.traceId!, rating: -1 })}
                          >
                            {feedbackMap[askResult.traceId] === -1 ? "已标记需改进" : "需改进"}
                          </Button>
                        </div>
                      )}
                    </div>
                    <div
                      className="text-[13.5px] leading-7 text-fg"
                      dangerouslySetInnerHTML={{ __html: renderSafeHtml(askResult.answer) }}
                    />
                  </div>

                  {askResult.citations.length > 0 && (
                    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                      {askResult.citations.map((cit) => (
                        <div key={cit.chunkId} className="rounded-xl border border-line bg-surface-subtle p-3">
                          <div className="mb-1.5 flex items-center gap-1.5 text-xs">
                            <StatusBadge tone="solidPrimary">[{cit.citationNo}]</StatusBadge>
                            <span className="truncate font-semibold text-fg">《{cit.docName}》</span>
                            <span className="shrink-0 text-[11px] text-fg-muted">P{cit.pageNo}</span>
                          </div>
                          <p className="line-clamp-3 text-xs leading-relaxed text-fg-secondary">{cit.excerpt}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <EmptyState title="输入问题开始混合检索问答" description="支持多轮指代改写、文档级 ACL 预过滤、防注入护栏与可追溯引用" />
              )}
            </div>
          )}

          {activeTab === "review" && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-3">
                <Input value={reviewTitle} onChange={(e) => setReviewTitle(e.target.value)} placeholder="协议标题" />
                <Textarea value={reviewText} onChange={(e) => setReviewText(e.target.value)} rows={5} />
                <div className="flex justify-end">
                  <Button
                    variant="primary"
                    loading={reviewMut.isPending}
                    onClick={() => reviewMut.mutate()}
                  >
                    <FileSearch className="h-3.5 w-3.5" />
                    启动知识库合规审查
                  </Button>
                </div>
              </div>
              {reviewResult && (
                <div className="flex flex-col gap-3">
                  <InlineAlert
                    tone={reviewResult.highRiskCount > 0 ? "danger" : "success"}
                    title={`合规分 ${reviewResult.complianceScore} · 高风险 ${reviewResult.highRiskCount} 项 · 中风险 ${reviewResult.mediumRiskCount} 项`}
                  >
                    {reviewResult.summary}
                  </InlineAlert>
                  <div className="flex flex-col gap-2.5">
                    {reviewResult.risks.map((risk, idx) => (
                      <div key={idx} className="rounded-xl border border-line bg-surface-subtle p-3.5 text-xs flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <StatusBadge tone={risk.riskLevel === "HIGH" ? "danger" : risk.riskLevel === "MEDIUM" ? "warning" : "success"}>
                            {risk.riskLevel} · {risk.category}
                          </StatusBadge>
                          <span className="text-fg-muted">依据：{risk.policyCitation}</span>
                        </div>
                        <div className="text-fg-secondary">原文：{risk.clauseExcerpt}</div>
                        <div className="font-medium text-danger">风险：{risk.issueSummary}</div>
                        <div className="text-brand-text">建议：{risk.suggestedRevision}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === "eval" && <RagEvaluationTab kbId={activeKbId} kbName={activeKb?.kbName} />}
          {activeTab === "engine" && <RagEngineObservabilityTab kb={activeKb} onUpdated={handleRefreshAll} />}
        </SurfaceCard>
      </div>

      {/* Create KB Modal */}
      <ModalDialog
        open={kbModalOpen}
        onOpenChange={setKbModalOpen}
        title="新建企业知识库"
        footer={
          <>
            <Button variant="outline" onClick={() => setKbModalOpen(false)}>取消</Button>
            <Button
              variant="primary"
              loading={createKbMut.isPending}
              onClick={() => {
                if (!kbForm.kbName.trim()) {
                  toast.warning("请填写知识库名称");
                  return;
                }
                createKbMut.mutate();
              }}
            >
              创建知识库
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">知识库名称</label>
            <Input value={kbForm.kbName} onChange={(e) => setKbForm({ ...kbForm, kbName: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">领域分类</label>
              <Select
                value={kbForm.category}
                onValueChange={(v) => setKbForm({ ...kbForm, category: v })}
                options={[
                  { value: "OPERATIONS", label: "产品与运营 SOP" },
                  { value: "COMPLIANCE", label: "法务与风控合规" },
                  { value: "ENGINEERING", label: "技术与研发规范" },
                  { value: "GENERAL", label: "通用知识库" }
                ]}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">默认文档密级</label>
              <Select
                value={kbForm.defaultSecurityLevel}
                onValueChange={(v) => setKbForm({ ...kbForm, defaultSecurityLevel: v })}
                options={[
                  { value: "PUBLIC", label: "公开 (PUBLIC)" },
                  { value: "INTERNAL", label: "内部 (INTERNAL)" },
                  { value: "CONFIDENTIAL", label: "机密 (CONFIDENTIAL)" }
                ]}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">说明备注</label>
            <Textarea value={kbForm.remark} onChange={(e) => setKbForm({ ...kbForm, remark: e.target.value })} rows={2} />
          </div>
        </div>
      </ModalDialog>

      {/* Ingest Text Modal */}
      <ModalDialog
        open={textModalOpen}
        onOpenChange={setTextModalOpen}
        title="录入企业文档与 ACL 权限"
        maxWidth="620px"
        footer={
          <>
            <Button variant="outline" onClick={() => setTextModalOpen(false)}>取消</Button>
            <Button
              variant="primary"
              loading={ingestTextMut.isPending}
              onClick={() => {
                if (!textForm.docName.trim() || !textForm.content.trim()) {
                  toast.warning("请填写文档标题与正文");
                  return;
                }
                ingestTextMut.mutate();
              }}
            >
              立即切分并索引
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input
            placeholder="文档标题（如：2026企业信息安全红线.md）"
            value={textForm.docName}
            onChange={(e) => setTextForm({ ...textForm, docName: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              value={textForm.visibilityScope}
              onValueChange={(v) => setTextForm({ ...textForm, visibilityScope: v })}
              options={[
                { value: "ALL", label: "全员可见" },
                { value: "MANAGEMENT_ONLY", label: "仅管理层可见" },
                { value: "DEPT", label: "指定部门可见" },
                { value: "ROLE", label: "指定角色可见" }
              ]}
            />
            <Select
              value={textForm.securityLevel}
              onValueChange={(v) => setTextForm({ ...textForm, securityLevel: v })}
              options={[
                { value: "PUBLIC", label: "公开 (PUBLIC)" },
                { value: "INTERNAL", label: "内部 (INTERNAL)" },
                { value: "CONFIDENTIAL", label: "机密 (CONFIDENTIAL)" },
                { value: "RESTRICTED", label: "绝密 (RESTRICTED)" }
              ]}
            />
          </div>
          <Textarea
            rows={8}
            placeholder="粘贴 Markdown 或纯文本内容..."
            value={textForm.content}
            onChange={(e) => setTextForm({ ...textForm, content: e.target.value })}
          />
        </div>
      </ModalDialog>

      {/* Document ACL Drawer */}
      <WorkspaceDrawer
        open={Boolean(aclDoc)}
        onOpenChange={(open) => !open && setAclDoc(null)}
        title="配置文档级 ACL 与密级"
        subtitle={aclDoc?.docName}
        width="460px"
        footer={
          <>
            <Button variant="outline" onClick={() => setAclDoc(null)}>取消</Button>
            <Button variant="primary" loading={saveAclMut.isPending} onClick={() => saveAclMut.mutate()}>
              保存并即时生效
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">可见范围</label>
            <Select
              value={aclForm.visibilityScope}
              onValueChange={(v) => setAclForm({ ...aclForm, visibilityScope: v })}
              options={[
                { value: "ALL", label: "全员可见（租户内全部成员可检索）" },
                { value: "MANAGEMENT_ONLY", label: "仅管理层（阻断普通成员与顾问召回）" },
                { value: "DEPT", label: "指定部门可见" },
                { value: "ROLE", label: "指定角色可见" }
              ]}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">安全密级</label>
            <Select
              value={aclForm.securityLevel}
              onValueChange={(v) => setAclForm({ ...aclForm, securityLevel: v })}
              options={[
                { value: "PUBLIC", label: "公开 (PUBLIC)" },
                { value: "INTERNAL", label: "内部 (INTERNAL)" },
                { value: "CONFIDENTIAL", label: "机密 (CONFIDENTIAL · 管理层以上)" },
                { value: "RESTRICTED", label: "绝密 (RESTRICTED · 仅超管)" }
              ]}
            />
          </div>
          {aclForm.visibilityScope === "DEPT" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">允许部门 ID（逗号分隔）</label>
              <Input
                value={aclForm.allowedDeptIds}
                onChange={(e) => setAclForm({ ...aclForm, allowedDeptIds: e.target.value })}
                placeholder="如：101, 102"
              />
            </div>
          )}
          {aclForm.visibilityScope === "ROLE" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">允许角色编码（逗号分隔）</label>
              <Input
                value={aclForm.allowedRoleCodes}
                onChange={(e) => setAclForm({ ...aclForm, allowedRoleCodes: e.target.value })}
                placeholder="如：director, manager"
              />
            </div>
          )}
        </div>
      </WorkspaceDrawer>

      {/* Chunk Inspector Drawer */}
      <WorkspaceDrawer
        open={Boolean(chunkDoc)}
        onOpenChange={(open) => !open && setChunkDoc(null)}
        title="语义切片透视"
        subtitle={chunkDoc?.docName}
        width="600px"
      >
        <div className="flex flex-col gap-3">
          {(chunksQuery.data ?? []).map((ch: KnowledgeChunkRow) => (
            <div key={ch.id} className="rounded-xl border border-line bg-surface-subtle p-3.5 text-xs flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge tone="primary">#{ch.chunkIndex}</StatusBadge>
                <StatusBadge tone="neutral">第 {ch.pageNo} 页</StatusBadge>
                <StatusBadge tone="neutral">
                  {ch.embeddingModel || "local"} · {ch.embeddingDims || 128}d
                </StatusBadge>
                <strong className="text-fg">{ch.sectionTitle || "正文段落"}</strong>
              </div>
              <p className="whitespace-pre-wrap leading-relaxed text-fg-secondary">{ch.content}</p>
              {ch.keywords && <div className="text-[11px] text-fg-muted">关键词：{ch.keywords}</div>}
            </div>
          ))}
        </div>
      </WorkspaceDrawer>

      <ConfirmDialog
        open={Boolean(deletingDoc)}
        onOpenChange={(open) => !open && setDeletingDoc(null)}
        title="确认删除文档？"
        description={`将永久移除《${deletingDoc?.docName}》及其全部语义切片与向量索引。`}
        danger
        confirmLabel="确认删除"
        loading={deleteDocMut.isPending}
        onConfirm={() => {
          if (deletingDoc) deleteDocMut.mutate(deletingDoc.id);
        }}
      />
    </ControlSurface>
  );
}
