import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Plug, RefreshCw, Save } from "lucide-react";
import {
  fetchRagQueryTraces,
  reindexKnowledgeBase,
  saveKnowledgeBase,
  testRagVectorStore,
  type KnowledgeBaseRow,
  type RagQueryTraceRow,
  type VectorStoreHealthResult
} from "@saas-basics/core-sdk/api/ai";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import { formatDateTime } from "@saas-basics/shared-domain";
import {
  Button,
  InlineAlert,
  Input,
  ProDataTable,
  Select,
  StatusBadge,
  SurfaceCard,
  Switch
} from "@saas-basics/ui";

function stagePct(part: number, total: number): string {
  const safe = Math.max(1, total);
  return `${Math.max(4, Math.min(100, Math.round((part / safe) * 100)))}%`;
}

export function RagEngineObservabilityTab({
  kb,
  onUpdated
}: {
  kb?: KnowledgeBaseRow;
  onUpdated: () => void;
}) {
  const qc = useQueryClient();
  const [probe, setProbe] = useState<VectorStoreHealthResult | null>(null);

  const [cfg, setCfg] = useState({
    chunkStrategy: "LAYOUT_AWARE",
    chunkSize: 480,
    chunkOverlap: 80,
    embeddingModel: "hybrid-bm25-bge",
    rerankModel: "local-cross-rerank",
    vectorStoreType: "MYSQL_HYBRID",
    vectorEndpoint: "",
    vectorCollection: "",
    vectorApiKey: "",
    defaultSecurityLevel: "INTERNAL",
    enableOcr: true,
    enableQueryRewrite: true,
    enableHallucinationGuard: true
  });

  useEffect(() => {
    if (!kb) return;
    setCfg({
      chunkStrategy: kb.chunkStrategy || "LAYOUT_AWARE",
      chunkSize: kb.chunkSize || 480,
      chunkOverlap: kb.chunkOverlap ?? 80,
      embeddingModel: kb.embeddingModel || "hybrid-bm25-bge",
      rerankModel: kb.rerankModel || "local-cross-rerank",
      vectorStoreType: kb.vectorStoreType || "MYSQL_HYBRID",
      vectorEndpoint: kb.vectorEndpoint || "",
      vectorCollection: kb.vectorCollection || "",
      vectorApiKey: "",
      defaultSecurityLevel: kb.defaultSecurityLevel || "INTERNAL",
      enableOcr: kb.enableOcr !== false,
      enableQueryRewrite: kb.enableQueryRewrite !== false,
      enableHallucinationGuard: kb.enableHallucinationGuard !== false
    });
    setProbe(null);
  }, [kb]);

  const tracesQuery = useQuery({
    queryKey: queryKeys.ai.ragTraces(kb?.id),
    queryFn: () => fetchRagQueryTraces(kb!.id, 30),
    enabled: Boolean(kb?.id)
  });

  const saveMut = useMutation({
    mutationFn: () =>
      saveKnowledgeBase({
        id: kb!.id,
        kbName: kb!.kbName,
        category: kb!.category,
        remark: kb!.remark,
        chunkStrategy: cfg.chunkStrategy,
        chunkSize: cfg.chunkSize,
        chunkOverlap: cfg.chunkOverlap,
        embeddingModel: cfg.embeddingModel,
        rerankModel: cfg.rerankModel,
        vectorStoreType: cfg.vectorStoreType,
        vectorEndpoint: cfg.vectorEndpoint.trim() || undefined,
        vectorCollection: cfg.vectorCollection.trim() || undefined,
        ...(cfg.vectorApiKey.trim() ? { vectorApiKey: cfg.vectorApiKey.trim() } : {}),
        defaultSecurityLevel: cfg.defaultSecurityLevel,
        enableOcr: cfg.enableOcr,
        enableQueryRewrite: cfg.enableQueryRewrite,
        enableHallucinationGuard: cfg.enableHallucinationGuard
      }),
    onSuccess: () => {
      toast.success("RAG 引擎与向量库配置已保存");
      setCfg((prev) => ({ ...prev, vectorApiKey: "" }));
      onUpdated();
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存配置失败"))
  });

  const probeMut = useMutation({
    mutationFn: () =>
      testRagVectorStore({
        vectorStoreType: cfg.vectorStoreType,
        vectorEndpoint: cfg.vectorEndpoint.trim() || undefined,
        vectorCollection: cfg.vectorCollection.trim() || undefined,
        vectorApiKey: cfg.vectorApiKey.trim() || undefined
      }),
    onSuccess: (res) => {
      setProbe(res);
      if (res.reachable) toast.success(res.message);
      else toast.warning(res.message);
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "连通性检测失败"))
  });

  const reindexMut = useMutation({
    mutationFn: () => reindexKnowledgeBase(kb!.id),
    onSuccess: (res) => {
      toast.success(
        `索引重建完成：${res.reindexedDocs} 篇 / ${res.reindexedChunks} 切片（${res.embeddingEngine} · ${res.durationMs}ms）`
      );
      onUpdated();
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "全量重建索引失败"))
  });

  const traceCols: ColumnDef<RagQueryTraceRow, unknown>[] = [
    {
      id: "createdAt",
      header: "时间",
      size: 114,
      cell: ({ row }) => (
        <span className="tabular-nums text-[11.5px] text-fg-muted whitespace-nowrap">
          {formatDateTime(row.original.createdAt, false)}
        </span>
      )
    },
    {
      id: "question",
      header: "用户提问 / 改写",
      cell: ({ row }) => (
        <div className="min-w-0 max-w-[200px]">
          <div className="truncate text-xs font-medium text-fg">{row.original.rawQuestion}</div>
          {row.original.rewrittenQuestion && row.original.rewrittenQuestion !== row.original.rawQuestion && (
            <div className="truncate text-[11px] text-brand-text">改写：{row.original.rewrittenQuestion}</div>
          )}
        </div>
      )
    },
    {
      id: "waterfall",
      header: "阶段耗时瀑布",
      size: 148,
      cell: ({ row }) => (
        <div className="flex flex-col gap-1">
          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-line-subtle gap-[1px]">
            <span className="bg-slate-400" style={{ width: stagePct(row.original.rewriteMs, row.original.totalMs) }} />
            <span className="bg-blue-600" style={{ width: stagePct(row.original.retrieveMs, row.original.totalMs) }} />
            <span className="bg-sky-400" style={{ width: stagePct(row.original.rerankMs, row.original.totalMs) }} />
            <span className="bg-emerald-500" style={{ width: stagePct(row.original.llmMs, row.original.totalMs) }} />
          </div>
          <span className="text-[11px] text-fg-muted tabular-nums whitespace-nowrap">
            {row.original.totalMs}ms ({row.original.retrieveMs}/{row.original.rerankMs}/{row.original.llmMs})
          </span>
        </div>
      )
    },
    {
      id: "hit",
      header: "命中 / 忠实度",
      size: 96,
      meta: { align: "center" },
      cell: ({ row }) =>
        row.original.injectionBlocked ? (
          <StatusBadge tone="danger">已拦截</StatusBadge>
        ) : (
          <span className="text-xs tabular-nums whitespace-nowrap">
            {row.original.hitCount}条·{(row.original.faithfulnessScore * 100).toFixed(0)}%
          </span>
        )
    },
    {
      id: "feedback",
      header: "反馈",
      size: 62,
      meta: { align: "center" },
      cell: ({ row }) =>
        row.original.feedbackRating !== 0 ? (
          <StatusBadge tone={row.original.feedbackRating > 0 ? "success" : "warning"}>
            {row.original.feedbackRating > 0 ? "有用" : "需改进"}
          </StatusBadge>
        ) : (
          <span className="text-xs text-fg-muted">-</span>
        )
    }
  ];

  return (
    <div className="flex flex-col gap-4">
      <SurfaceCard className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-fg">检索、分块与可插拔向量库配置</h3>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" loading={probeMut.isPending} onClick={() => probeMut.mutate()}>
              <Plug className="h-3.5 w-3.5" />
              连通性检测
            </Button>
            <Button variant="outline" size="sm" loading={reindexMut.isPending} onClick={() => reindexMut.mutate()}>
              <RefreshCw className="h-3.5 w-3.5" />
              全量重建索引
            </Button>
            <Button variant="primary" size="sm" loading={saveMut.isPending} onClick={() => saveMut.mutate()}>
              <Save className="h-3.5 w-3.5" />
              保存配置
            </Button>
          </div>
        </div>

        {probe && (
          <InlineAlert
            tone={probe.reachable ? "success" : "warning"}
            closable
            onClose={() => setProbe(null)}
            title={`${probe.driverType} · ${probe.latencyMs}ms · ${probe.message}`}
          />
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">分块策略</label>
            <Select
              value={cfg.chunkStrategy}
              onValueChange={(v) => setCfg({ ...cfg, chunkStrategy: v })}
              options={[
                { value: "LAYOUT_AWARE", label: "感知布局分块（保留表格/标题/代码块）" },
                { value: "PARENT_CHILD", label: "父子层级分块（子块召回 + 父块上下文）" },
                { value: "SEMANTIC", label: "语义主题分块（句子相似度边界）" },
                { value: "FIXED", label: "固定窗口分块（滑动重叠）" }
              ]}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">默认文档密级</label>
            <Select
              value={cfg.defaultSecurityLevel}
              onValueChange={(v) => setCfg({ ...cfg, defaultSecurityLevel: v })}
              options={[
                { value: "PUBLIC", label: "公开（PUBLIC）" },
                { value: "INTERNAL", label: "内部（INTERNAL）" },
                { value: "CONFIDENTIAL", label: "机密（CONFIDENTIAL）" },
                { value: "RESTRICTED", label: "绝密（RESTRICTED）" }
              ]}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">切片长度 / 重叠字符</label>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <Input
                type="number"
                min={150}
                max={2000}
                step={60}
                value={cfg.chunkSize}
                onChange={(e) => setCfg({ ...cfg, chunkSize: Number(e.target.value) || 480 })}
              />
              <span className="text-xs text-fg-muted">/</span>
              <Input
                type="number"
                min={0}
                max={400}
                step={20}
                value={cfg.chunkOverlap}
                onChange={(e) => setCfg({ ...cfg, chunkOverlap: Number(e.target.value) || 0 })}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">向量存储驱动</label>
            <Select
              value={cfg.vectorStoreType}
              onValueChange={(v) => setCfg({ ...cfg, vectorStoreType: v })}
              options={[
                { value: "MYSQL_HYBRID", label: "MySQL 内置混合索引（零依赖默认）" },
                { value: "QDRANT", label: "Qdrant 独立向量数据库（REST HNSW）" },
                { value: "PGVECTOR", label: "PostgreSQL pgvector 扩展" }
              ]}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">Embedding 向量模型</label>
            <Select
              value={cfg.embeddingModel}
              onValueChange={(v) => setCfg({ ...cfg, embeddingModel: v })}
              options={[
                { value: "hybrid-bm25-bge", label: "自动 / 本地混合向量 (hybrid-bm25-bge)" },
                { value: "text-embedding-v3", label: "通义千问 text-embedding-v3 (1024d)" },
                { value: "text-embedding-3-small", label: "OpenAI text-embedding-3-small (1536d)" },
                { value: "bge-m3", label: "Ollama 本地 bge-m3 (1024d)" }
              ]}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">Rerank 重排模型</label>
            <Select
              value={cfg.rerankModel}
              onValueChange={(v) => setCfg({ ...cfg, rerankModel: v })}
              options={[
                { value: "local-cross-rerank", label: "内置交叉词项重排 (local-cross-rerank)" },
                { value: "gte-rerank", label: "通义千问 gte-rerank" },
                { value: "BAAI/bge-reranker-v2-m3", label: "BGE-Reranker-v2-M3 (私有/vLLM)" }
              ]}
            />
          </div>

          {cfg.vectorStoreType !== "MYSQL_HYBRID" && (
            <>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-fg-secondary">向量服务地址</label>
                <Input
                  value={cfg.vectorEndpoint}
                  onChange={(e) => setCfg({ ...cfg, vectorEndpoint: e.target.value })}
                  placeholder={
                    cfg.vectorStoreType === "QDRANT"
                      ? "http://127.0.0.1:6333"
                      : "postgresql://127.0.0.1:5432/rag_db"
                  }
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-fg-secondary">集合 / 表名称</label>
                <Input
                  value={cfg.vectorCollection}
                  onChange={(e) => setCfg({ ...cfg, vectorCollection: e.target.value })}
                  placeholder="留空自动按租户+知识库创建"
                />
              </div>
              <div className="flex flex-col gap-1.5 md:col-span-2">
                <label className="text-xs font-medium text-fg-secondary">访问密钥 (Vault KMS 加密)</label>
                <Input
                  type="password"
                  value={cfg.vectorApiKey}
                  onChange={(e) => setCfg({ ...cfg, vectorApiKey: e.target.value })}
                  placeholder={kb?.hasVectorApiKey ? "已加密存储（留空保持不变）" : "可选，写入时自动 KMS 加密"}
                />
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap gap-6 border-t border-line-subtle pt-3.5">
          <Switch
            checked={cfg.enableOcr}
            onCheckedChange={(v) => setCfg({ ...cfg, enableOcr: v })}
            label="扫描 PDF / 图片自动 OCR 识别"
          />
          <Switch
            checked={cfg.enableQueryRewrite}
            onCheckedChange={(v) => setCfg({ ...cfg, enableQueryRewrite: v })}
            label="多轮对话自动查询改写"
          />
          <Switch
            checked={cfg.enableHallucinationGuard}
            onCheckedChange={(v) => setCfg({ ...cfg, enableHallucinationGuard: v })}
            label="防提示词注入 + 引用忠实度核验"
          />
        </div>
      </SurfaceCard>

      <SurfaceCard className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-fg">
            在线检索链路追踪与阶段耗时瀑布 ({tracesQuery.data?.length ?? 0})
          </h3>
          <Button
            variant="outline"
            size="xs"
            loading={tracesQuery.isFetching}
            onClick={() => void qc.invalidateQueries({ queryKey: queryKeys.ai.ragTraces(kb?.id) })}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            刷新日志
          </Button>
        </div>
        <ProDataTable
          tableId="rag-query-traces"
          data={tracesQuery.data ?? []}
          columns={traceCols}
          loading={tracesQuery.isLoading}
          enableColumnToggle={false}
          emptyText="在「混合问答」发起提问后将在此记录全链路耗时与质量指标"
        />
      </SurfaceCard>
    </div>
  );
}
