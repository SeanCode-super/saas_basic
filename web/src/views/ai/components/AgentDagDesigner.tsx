import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type NodeProps,
  type ReactFlowInstance
} from "@xyflow/react";
import { toast } from "sonner";
import {
  BookOpen,
  Bot,
  Code2,
  GitBranch,
  GitFork,
  Globe,
  Play,
  Plus,
  Repeat,
  Rocket,
  Save,
  Sparkles,
  Trash2,
  Wrench
} from "lucide-react";
import {
  deleteAgentWorkflow,
  executeAgentWorkflow,
  fetchAgentWorkflowRuns,
  fetchAgentWorkflows,
  fetchAiModels,
  fetchKnowledgeBases,
  publishAgentWorkflow,
  saveAgentWorkflow,
  type AgentWorkflowEdge,
  type AgentWorkflowNode,
  type AgentWorkflowNodeType,
  type AgentWorkflowRow,
  type AgentWorkflowRunRow
} from "@saas-basics/core-sdk/api/ai";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  Select,
  StatusBadge,
  SurfaceCard,
  Textarea,
  WorkspaceDrawer,
  cn
} from "@saas-basics/ui";
import { useThemeStore } from "@/stores/theme";

interface DagNodeData extends Record<string, unknown> {
  label: string;
  nodeType: AgentWorkflowNodeType | string;
  config: Record<string, unknown>;
}

const NODE_TYPE_META: Record<
  string,
  { label: string; color: string; bg: string; icon: typeof Bot }
> = {
  START: { label: "开始输入", color: "#059669", bg: "bg-success-soft", icon: Play },
  LLM: { label: "大模型推理", color: "#1677ff", bg: "bg-brand-soft", icon: Sparkles },
  KNOWLEDGE_RAG: { label: "知识库检索", color: "#0284c7", bg: "bg-sky-500/10", icon: BookOpen },
  TOOL_MCP: { label: "MCP 工具调用", color: "#7c3aed", bg: "bg-violet-500/10", icon: Wrench },
  CONDITION: { label: "条件路由", color: "#d97706", bg: "bg-warning-soft", icon: GitBranch },
  PARALLEL: { label: "并行分发", color: "#0ea5e9", bg: "bg-sky-500/10", icon: GitFork },
  LOOP: { label: "循环迭代", color: "#db2777", bg: "bg-pink-500/10", icon: Repeat },
  HTTP_REQUEST: { label: "HTTP 请求", color: "#0f766e", bg: "bg-teal-500/10", icon: Globe },
  SUB_AGENT: { label: "子智能体", color: "#2563eb", bg: "bg-brand-soft", icon: Bot },
  CODE_TEMPLATE: { label: "脚本模板", color: "#475569", bg: "bg-surface-subtle", icon: Code2 },
  END: { label: "输出结果", color: "#334155", bg: "bg-surface-subtle", icon: Rocket }
};

function DagFlowNode({ data, selected }: NodeProps<Node<DagNodeData>>) {
  const meta = NODE_TYPE_META[data.nodeType] ?? NODE_TYPE_META.LLM;
  const Icon = meta.icon;
  return (
    <div
      className={cn(
        "min-w-[186px] max-w-[230px] rounded-xl border bg-surface px-3 py-2.5 shadow-xs transition-all",
        selected ? "border-brand ring-2 ring-brand/25" : "border-line hover:border-line-strong"
      )}
    >
      {data.nodeType !== "START" && (
        <Handle type="target" position={Position.Left} className="!h-2.5 !w-2.5 !bg-brand !border-surface" />
      )}
      <div className="flex items-center gap-2">
        <span
          className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-lg", meta.bg)}
          style={{ color: meta.color }}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-fg">{data.label}</div>
          <div className="text-[10.5px] text-fg-muted">{meta.label}</div>
        </div>
      </div>
      {data.nodeType !== "END" && (
        <Handle type="source" position={Position.Right} className="!h-2.5 !w-2.5 !bg-brand !border-surface" />
      )}
    </div>
  );
}

const nodeTypes = { dagNode: DagFlowNode };

function toReactFlow(wf: AgentWorkflowRow): { nodes: Node<DagNodeData>[]; edges: Edge[] } {
  const rawNodes = wf.graph?.nodes ?? [];
  const rawEdges = wf.graph?.edges ?? [];
  const nodes: Node<DagNodeData>[] = rawNodes.map((n, idx) => ({
    id: n.id,
    type: "dagNode",
    position: { x: n.x ?? idx * 240 + 40, y: n.y ?? 140 },
    data: {
      label: n.label || n.type,
      nodeType: n.type,
      config: (n.config ?? {}) as Record<string, unknown>
    }
  }));
  const edges: Edge[] = rawEdges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    label: e.label,
    animated: true,
    markerEnd: { type: MarkerType.ArrowClosed, color: "#1677ff" },
    style: { stroke: "#1677ff", strokeWidth: 1.5 }
  }));
  return { nodes, edges };
}

function defaultStarterGraph(): { nodes: Node<DagNodeData>[]; edges: Edge[] } {
  return {
    nodes: [
      { id: "start_1", type: "dagNode", position: { x: 40, y: 150 }, data: { label: "用户提问输入", nodeType: "START", config: {} } },
      { id: "rag_1", type: "dagNode", position: { x: 290, y: 150 }, data: { label: "知识库混合检索", nodeType: "KNOWLEDGE_RAG", config: { topK: 4 } } },
      { id: "llm_1", type: "dagNode", position: { x: 540, y: 150 }, data: { label: "专家大模型汇总", nodeType: "LLM", config: { prompt: "请结合知识库依据严谨作答" } } },
      { id: "end_1", type: "dagNode", position: { x: 790, y: 150 }, data: { label: "返回最终答案", nodeType: "END", config: {} } }
    ],
    edges: [
      { id: "e1", source: "start_1", target: "rag_1", animated: true, markerEnd: { type: MarkerType.ArrowClosed, color: "#1677ff" }, style: { stroke: "#1677ff", strokeWidth: 1.5 } },
      { id: "e2", source: "rag_1", target: "llm_1", animated: true, markerEnd: { type: MarkerType.ArrowClosed, color: "#1677ff" }, style: { stroke: "#1677ff", strokeWidth: 1.5 } },
      { id: "e3", source: "llm_1", target: "end_1", animated: true, markerEnd: { type: MarkerType.ArrowClosed, color: "#1677ff" }, style: { stroke: "#1677ff", strokeWidth: 1.5 } }
    ]
  };
}

export function AgentDagDesigner() {
  const qc = useQueryClient();
  const isDark = useThemeStore((s) => s.isDark);
  const [selectedWfId, setSelectedWfId] = useState<number | undefined>();
  const [wfName, setWfName] = useState("企业多步 RAG 编排流");
  const [nodes, setNodes] = useState<Node<DagNodeData>[]>(() => defaultStarterGraph().nodes);
  const [edges, setEdges] = useState<Edge[]>(() => defaultStarterGraph().edges);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [runDrawerOpen, setRunDrawerOpen] = useState(false);
  const [runInputText, setRunInputText] = useState("请汇总企业合规审查要点");
  const [latestRun, setLatestRun] = useState<AgentWorkflowRunRow | null>(null);
  const [deletingWf, setDeletingWf] = useState<AgentWorkflowRow | null>(null);
  const [rfInstance, setRfInstance] = useState<ReactFlowInstance<Node<DagNodeData>, Edge> | null>(null);

  const workflowsQuery = useQuery({
    queryKey: ["ai", "agent-workflows"],
    queryFn: fetchAgentWorkflows
  });
  const modelsQuery = useQuery({
    queryKey: queryKeys.ai.models(),
    queryFn: () => fetchAiModels()
  });
  const kbsQuery = useQuery({
    queryKey: queryKeys.ai.knowledgeBases(),
    queryFn: fetchKnowledgeBases
  });
  const runsQuery = useQuery({
    queryKey: ["ai", "agent-workflow-runs", selectedWfId ?? 0],
    queryFn: () => fetchAgentWorkflowRuns(selectedWfId),
    enabled: Boolean(selectedWfId && runDrawerOpen)
  });

  const workflows = useMemo(() => workflowsQuery.data ?? [], [workflowsQuery.data]);
  const activeWf = useMemo(() => workflows.find((w) => w.id === selectedWfId) ?? null, [workflows, selectedWfId]);

  useEffect(() => {
    if (!selectedWfId && workflows.length > 0) {
      const first = workflows[0];
      setSelectedWfId(first.id);
      setWfName(first.workflowName);
      const rf = toReactFlow(first);
      setNodes(rf.nodes.length > 0 ? rf.nodes : defaultStarterGraph().nodes);
      setEdges(rf.edges);
    }
  }, [workflows, selectedWfId]);

  useEffect(() => {
    if (!rfInstance) return;
    const id = window.requestAnimationFrame(() => {
      void rfInstance.fitView({ padding: 0.16, duration: 200 });
    });
    return () => window.cancelAnimationFrame(id);
  }, [rfInstance, selectedWfId]);

  const onNodesChange = useCallback(
    (changes: NodeChange<Node<DagNodeData>>[]) => setNodes((nds) => applyNodeChanges(changes, nds)),
    []
  );
  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => setEdges((eds) => applyEdgeChanges(changes, eds)),
    []
  );
  const onConnect = useCallback(
    (conn: Connection) =>
      setEdges((eds) =>
        addEdge(
          {
            ...conn,
            animated: true,
            markerEnd: { type: MarkerType.ArrowClosed, color: "#1677ff" },
            style: { stroke: "#1677ff", strokeWidth: 1.5 }
          },
          eds
        )
      ),
    []
  );

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );

  const serializeGraph = () => {
    const outNodes: AgentWorkflowNode[] = nodes.map((n) => ({
      id: n.id,
      type: n.data.nodeType,
      label: n.data.label,
      x: Math.round(n.position.x),
      y: Math.round(n.position.y),
      config: n.data.config
    }));
    const outEdges: AgentWorkflowEdge[] = edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      label: typeof e.label === "string" ? e.label : undefined
    }));
    return { nodes: outNodes, edges: outEdges };
  };

  const saveMut = useMutation({
    mutationFn: () =>
      saveAgentWorkflow({
        id: activeWf?.id,
        workflowCode: activeWf?.workflowCode,
        workflowName: wfName.trim() || "未命名 AI 工作流",
        triggerMode: "MANUAL",
        graph: serializeGraph()
      }),
    onSuccess: (saved) => {
      toast.success(`编排工作流「${saved.workflowName}」已保存`);
      setSelectedWfId(saved.id);
      void qc.invalidateQueries({ queryKey: ["ai", "agent-workflows"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存工作流失败"))
  });

  const publishMut = useMutation({
    mutationFn: (id: number) => publishAgentWorkflow(id),
    onSuccess: (wf) => {
      toast.success(`已发布 v${wf.publishedVersion}`);
      void qc.invalidateQueries({ queryKey: ["ai", "agent-workflows"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "发布工作流失败"))
  });

  const execMut = useMutation({
    mutationFn: (id: number) =>
      executeAgentWorkflow(id, {
        inputs: { query: runInputText, input: runInputText },
        overrideGraph: serializeGraph(),
        triggerSource: "STUDIO_DEBUG"
      }),
    onSuccess: (run) => {
      setLatestRun(run);
      toast.success(`试运行完成：${run.executedNodes} 个节点 · ${run.totalLatencyMs}ms`);
      void qc.invalidateQueries({ queryKey: ["ai", "agent-workflow-runs", selectedWfId ?? 0] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "试运行失败"))
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteAgentWorkflow(id),
    onSuccess: () => {
      toast.success("编排流已删除");
      setDeletingWf(null);
      setSelectedWfId(undefined);
      void qc.invalidateQueries({ queryKey: ["ai", "agent-workflows"] });
    }
  });

  const addNode = (nodeType: AgentWorkflowNodeType) => {
    const meta = NODE_TYPE_META[nodeType] ?? NODE_TYPE_META.LLM;
    const id = `${nodeType.toLowerCase()}_${Date.now().toString(36).slice(-4)}`;
    const nextNode: Node<DagNodeData> = {
      id,
      type: "dagNode",
      position: { x: 180 + (nodes.length % 4) * 210, y: 90 + Math.floor(nodes.length / 4) * 130 },
      data: { label: meta.label, nodeType, config: {} }
    };
    setNodes((prev) => [...prev, nextNode]);
    setSelectedNodeId(id);
  };

  const updateSelectedNode = (patch: Partial<DagNodeData>) => {
    if (!selectedNodeId) return;
    setNodes((prev) =>
      prev.map((n) => (n.id === selectedNodeId ? { ...n, data: { ...n.data, ...patch } } : n))
    );
  };

  return (
    <div className="flex flex-col gap-3 min-w-0">
      {/* Compact Horizontal Flow Selector Bar */}
      <SurfaceCard padding="sm" className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="text-xs font-semibold text-fg-muted pr-1">DAG 编排流 ({workflows.length})</span>
          {workflows.map((wf) => {
            const active = wf.id === selectedWfId;
            return (
              <div
                key={wf.id}
                onClick={() => {
                  setSelectedWfId(wf.id);
                  setWfName(wf.workflowName);
                  const rf = toReactFlow(wf);
                  setNodes(rf.nodes.length > 0 ? rf.nodes : defaultStarterGraph().nodes);
                  setEdges(rf.edges);
                  setSelectedNodeId(null);
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer transition-colors",
                  active
                    ? "border-brand-border bg-brand-soft font-semibold text-brand-text"
                    : "border-line bg-surface-subtle text-fg-secondary hover:bg-surface-hover"
                )}
              >
                <span className="max-w-[200px] truncate">{wf.workflowName}</span>
                <StatusBadge tone={wf.status === "PUBLISHED" ? "success" : "neutral"}>
                  {wf.status === "PUBLISHED" ? `v${wf.publishedVersion}` : "草稿"}
                </StatusBadge>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeletingWf(wf);
                  }}
                  className="text-danger opacity-65 hover:opacity-100"
                  title="删除工作流"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            );
          })}
          <Button
            variant="soft"
            size="xs"
            onClick={() => {
              setSelectedWfId(undefined);
              setWfName(`新建编排流 ${workflows.length + 1}`);
              const starter = defaultStarterGraph();
              setNodes(starter.nodes);
              setEdges(starter.edges);
              setSelectedNodeId(null);
            }}
          >
            <Plus className="h-3 w-3" />
            新建编排流
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Input
            value={wfName}
            onChange={(e) => setWfName(e.target.value)}
            className="h-8 w-52 font-medium"
            placeholder="工作流名称"
          />
          <Button variant="outline" size="xs" loading={saveMut.isPending} onClick={() => saveMut.mutate()}>
            <Save className="h-3.5 w-3.5" />
            保存草稿
          </Button>
          {activeWf && (
            <>
              <Button variant="soft" size="xs" loading={publishMut.isPending} onClick={() => publishMut.mutate(activeWf.id)}>
                <Rocket className="h-3.5 w-3.5" />
                发布上线
              </Button>
              <Button variant="primary" size="xs" onClick={() => setRunDrawerOpen(true)}>
                <Play className="h-3.5 w-3.5" />
                调试运行
              </Button>
            </>
          )}
        </div>
      </SurfaceCard>

      {/* React Flow Canvas + Side-by-Side Node Inspector */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_270px]">
          <div className="h-[520px] w-full overflow-hidden rounded-xl border border-line bg-surface">
            <ReactFlow
              colorMode={isDark ? "dark" : "light"}
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onInit={setRfInstance}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_ev, node) => setSelectedNodeId(node.id)}
              onPaneClick={() => setSelectedNodeId(null)}
              fitView
              fitViewOptions={{ padding: 0.16 }}
            >
              <Background gap={18} size={1} />
              <Controls />
              <MiniMap pannable zoomable />
              <Panel position="top-left">
                <div className="flex flex-wrap gap-1 rounded-xl border border-line bg-surface-elevated/95 p-1.5 shadow-sm backdrop-blur">
                  {(["LLM", "KNOWLEDGE_RAG", "TOOL_MCP", "PARALLEL", "CONDITION", "HTTP_REQUEST"] as AgentWorkflowNodeType[]).map(
                    (type) => (
                      <Button key={type} variant="ghost" size="xs" onClick={() => addNode(type)}>
                        <Plus className="h-3 w-3" />
                        {NODE_TYPE_META[type].label}
                      </Button>
                    )
                  )}
                </div>
              </Panel>
            </ReactFlow>
          </div>

          {/* Right Node Property Panel */}
          <SurfaceCard padding="sm" className="h-[520px] overflow-y-auto flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-line-subtle pb-2 text-xs font-semibold text-fg">
              <span>节点配置属性</span>
              {selectedNode && (
                <StatusBadge tone="primary">
                  {(NODE_TYPE_META[selectedNode.data.nodeType] ?? NODE_TYPE_META.LLM).label}
                </StatusBadge>
              )}
            </div>
            {selectedNode ? (
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[11.5px] font-medium text-fg-secondary">节点名称</label>
                  <Input
                    value={selectedNode.data.label}
                    onChange={(e) => updateSelectedNode({ label: e.target.value })}
                  />
                </div>
                {selectedNode.data.nodeType === "LLM" && (
                  <>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11.5px] font-medium text-fg-secondary">绑定模型</label>
                      <Select
                        value={String(selectedNode.data.config.modelId ?? "")}
                        onValueChange={(v) =>
                          updateSelectedNode({ config: { ...selectedNode.data.config, modelId: v } })
                        }
                        options={(modelsQuery.data ?? []).map((m) => ({ value: m.modelId, label: m.modelName }))}
                        placeholder="使用默认模型"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11.5px] font-medium text-fg-secondary">提示词模板</label>
                      <Textarea
                        rows={4}
                        value={String(selectedNode.data.config.userPromptTemplate ?? selectedNode.data.config.prompt ?? "")}
                        onChange={(e) =>
                          updateSelectedNode({
                            config: { ...selectedNode.data.config, userPromptTemplate: e.target.value, prompt: e.target.value }
                          })
                        }
                        placeholder="支持 {{input.query}} / {{rag.context}} 变量引用"
                      />
                    </div>
                  </>
                )}
                {selectedNode.data.nodeType === "KNOWLEDGE_RAG" && (
                  <>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11.5px] font-medium text-fg-secondary">关联知识库</label>
                      <Select
                        value={String(selectedNode.data.config.kbId ?? "")}
                        onValueChange={(v) =>
                          updateSelectedNode({ config: { ...selectedNode.data.config, kbId: Number(v) } })
                        }
                        options={(kbsQuery.data ?? []).map((kb) => ({ value: String(kb.id), label: kb.kbName }))}
                        placeholder="选择目标知识库"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11.5px] font-medium text-fg-secondary">检索 TopK</label>
                      <Input
                        type="number"
                        value={Number(selectedNode.data.config.topK ?? 4)}
                        onChange={(e) =>
                          updateSelectedNode({ config: { ...selectedNode.data.config, topK: Number(e.target.value) || 4 } })
                        }
                      />
                    </div>
                  </>
                )}
                {selectedNode.data.nodeType === "PARALLEL" && (
                  <div className="rounded-lg border border-line-subtle bg-surface-subtle p-2.5 text-[11.5px] text-fg-secondary">
                    并行扇出网关：自动并发执行所有下游连线分支，并在汇合节点合并多路上下文输出。
                  </div>
                )}
                {selectedNode.data.nodeType === "CONDITION" && (
                  <div className="flex flex-col gap-1">
                    <label className="text-[11.5px] font-medium text-fg-secondary">分支判断变量</label>
                    <Input
                      value={String(selectedNode.data.config.variable ?? "input.bizType")}
                      onChange={(e) =>
                        updateSelectedNode({ config: { ...selectedNode.data.config, variable: e.target.value } })
                      }
                    />
                  </div>
                )}
                {selectedNode.data.nodeType === "TOOL_MCP" && (
                  <div className="flex flex-col gap-1">
                    <label className="text-[11.5px] font-medium text-fg-secondary">MCP 工具标识</label>
                    <Input
                      value={String(selectedNode.data.config.toolCode ?? "nl2sql_query")}
                      onChange={(e) =>
                        updateSelectedNode({ config: { ...selectedNode.data.config, toolCode: e.target.value } })
                      }
                    />
                  </div>
                )}
                {selectedNode.data.nodeType === "HTTP_REQUEST" && (
                  <>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11.5px] font-medium text-fg-secondary">HTTP 方法</label>
                      <Select
                        value={String(selectedNode.data.config.method ?? "GET")}
                        onValueChange={(v) =>
                          updateSelectedNode({ config: { ...selectedNode.data.config, method: v } })
                        }
                        options={[
                          { value: "GET", label: "GET" },
                          { value: "POST", label: "POST" }
                        ]}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11.5px] font-medium text-fg-secondary">请求 URL</label>
                      <Input
                        value={String(selectedNode.data.config.url ?? "")}
                        onChange={(e) =>
                          updateSelectedNode({ config: { ...selectedNode.data.config, url: e.target.value } })
                        }
                        placeholder="https://api.example.com/..."
                      />
                    </div>
                  </>
                )}
                {selectedNode.data.nodeType === "CODE_TEMPLATE" && (
                  <div className="flex flex-col gap-1">
                    <label className="text-[11.5px] font-medium text-fg-secondary">合并模板</label>
                    <Textarea
                      rows={4}
                      value={String(selectedNode.data.config.template ?? "")}
                      onChange={(e) =>
                        updateSelectedNode({ config: { ...selectedNode.data.config, template: e.target.value } })
                      }
                      placeholder="{{llm_1.text}}"
                    />
                  </div>
                )}
                {selectedNode.data.nodeType === "END" && (
                  <div className="flex flex-col gap-1">
                    <label className="text-[11.5px] font-medium text-fg-secondary">最终输出映射</label>
                    <Textarea
                      rows={3}
                      value={String(selectedNode.data.config.outputTemplate ?? "")}
                      onChange={(e) =>
                        updateSelectedNode({ config: { ...selectedNode.data.config, outputTemplate: e.target.value } })
                      }
                    />
                  </div>
                )}
                {selectedNode.data.nodeType !== "START" && selectedNode.data.nodeType !== "END" && (
                  <Button
                    variant="dangerOutline"
                    size="xs"
                    onClick={() => {
                      setNodes((prev) => prev.filter((n) => n.id !== selectedNode.id));
                      setEdges((prev) =>
                        prev.filter((e) => e.source !== selectedNode.id && e.target !== selectedNode.id)
                      );
                      setSelectedNodeId(null);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    移除该节点
                  </Button>
                )}
              </div>
            ) : (
              <EmptyState title="点击画布节点配置参数" description="拖拽节点端口即可连线编排多步 AI 执行图" />
            )}
          </SurfaceCard>
      </div>

      {/* Debug Run Drawer */}
      <WorkspaceDrawer
        open={runDrawerOpen}
        onOpenChange={setRunDrawerOpen}
        title={`试运行编排流 · ${activeWf?.workflowName || ""}`}
        width="580px"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium text-fg-secondary">测试输入内容</label>
            <Textarea value={runInputText} onChange={(e) => setRunInputText(e.target.value)} rows={3} />
            <div className="flex justify-end">
              <Button
                variant="primary"
                size="sm"
                loading={execMut.isPending}
                disabled={!activeWf}
                onClick={() => activeWf && execMut.mutate(activeWf.id)}
              >
                <Play className="h-3.5 w-3.5" />
                立即执行 DAG
              </Button>
            </div>
          </div>

          {latestRun && (
            <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-surface-subtle p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <StatusBadge tone={latestRun.status === "SUCCEEDED" ? "success" : "danger"}>
                  {latestRun.status}
                </StatusBadge>
                <span className="tabular-nums text-fg-muted">
                  {latestRun.executedNodes} 节点 · {latestRun.totalTokens} tok · {latestRun.totalLatencyMs}ms
                </span>
              </div>
              <div className="flex flex-col gap-2">
                {(latestRun.nodeTraces ?? []).map((tr) => (
                  <div key={tr.nodeId} className="rounded-lg border border-line bg-surface p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-fg">{tr.nodeLabel} ({tr.nodeType})</span>
                      <span className="tabular-nums text-[11px] text-fg-muted">{tr.latencyMs}ms</span>
                    </div>
                    {tr.errorMessage && <div className="mt-1 text-danger">{tr.errorMessage}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {(runsQuery.data ?? []).length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="text-xs font-semibold text-fg-muted">历史执行记录</div>
              <div className="divide-y divide-line-subtle rounded-xl border border-line">
                {(runsQuery.data ?? []).slice(0, 8).map((r) => (
                  <button
                    key={r.runNo}
                    type="button"
                    onClick={() => setLatestRun(r)}
                    className="flex w-full items-center justify-between px-3 py-2 text-xs hover:bg-surface-hover cursor-pointer"
                  >
                    <span className="font-mono text-fg">{r.runNo}</span>
                    <span className="tabular-nums text-fg-muted">{r.totalLatencyMs}ms · {r.status}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </WorkspaceDrawer>

      <ConfirmDialog
        open={Boolean(deletingWf)}
        onOpenChange={(open) => !open && setDeletingWf(null)}
        title="确认删除编排流？"
        description={`将删除「${deletingWf?.workflowName}」及其画布定义。`}
        danger
        loading={deleteMut.isPending}
        onConfirm={() => {
          if (deletingWf) deleteMut.mutate(deletingWf.id);
        }}
      />
    </div>
  );
}
