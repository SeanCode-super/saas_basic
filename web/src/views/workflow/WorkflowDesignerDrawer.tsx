import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type EdgeChange,
  type NodeChange,
  type NodeProps,
  type NodeTypes
} from "@xyflow/react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FileText,
  GitBranch,
  LayoutGrid,
  Maximize2,
  Play,
  Plus,
  Send,
  Settings2,
  Trash2,
  UserCheck,
  Workflow
} from "lucide-react";
import { toast } from "sonner";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import { fetchIamRoles, fetchIamUsers, type IamRoleRow, type IamUserRow } from "@saas-basics/core-sdk/api/iam";
import {
  createWorkflowDefinition,
  updateWorkflowDefinition,
  type ConditionRule,
  type FormFieldConfig,
  type ProcessDefinitionRow,
  type ProcessDefinitionSavePayload
} from "@saas-basics/core-sdk/api/workflow";
import {
  Button,
  EmptyState,
  Input,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Switch,
  Textarea,
  WorkspaceDrawer,
  cn
} from "@saas-basics/ui";
import { useThemeStore } from "@/stores/theme";
import {
  autoLayoutGraph,
  buildStyledEdge,
  CATEGORY_OPTIONS,
  COLOR_SWATCHES,
  createDefaultFlowTree,
  createDefaultFormFields,
  createUniqueNodeId,
  DEFINITION_STATUS_OPTIONS,
  FIELD_TYPE_OPTIONS,
  flowTreeToGraph,
  formatConditionEdgeLabel,
  generatePreviewBpmnXml,
  graphToFlowTree,
  ICON_OPTIONS,
  OPERATOR_OPTIONS,
  parseFlowNodes,
  parseFormSchema,
  validateWorkflowGraph,
  type WorkflowEdgeData,
  type WorkflowFlowEdge,
  type WorkflowFlowNode,
  type WorkflowNodeData,
  type WorkflowNodeKind
} from "./workflowGraph";

export interface WorkflowDesignerDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  definition: ProcessDefinitionRow | null;
  onSaved?: (saved: ProcessDefinitionRow) => void;
}

type DesignerTab = "canvas" | "form" | "meta";

// ----------------------------------------------------------------------------
// Custom Enterprise React Flow Nodes
// ----------------------------------------------------------------------------

const StartFlowNode = memo(function StartFlowNode({ data, selected }: NodeProps<WorkflowFlowNode>) {
  return (
    <div
      className={cn(
        "w-[248px] rounded-xl border bg-surface shadow-xs transition-all",
        selected ? "border-brand ring-2 ring-brand/25 shadow-sm" : "border-line hover:border-line-strong"
      )}
    >
      <div className="flex items-center justify-between gap-2 rounded-t-[11px] border-b border-line-subtle bg-success-soft px-3 py-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-success">
          <Play className="h-3.5 w-3.5" />
          发起节点
        </span>
        <span className="rounded bg-surface/80 px-1.5 py-0.5 text-[10px] font-mono text-fg-muted">START</span>
      </div>
      <div className="px-3 py-2.5">
        <div className="truncate text-[13px] font-semibold text-fg">{data.label || "发起人"}</div>
        <div className="mt-1 text-[11.5px] text-fg-muted">所有具备发起权限的租户成员</div>
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-2.5 !w-2.5 !border-2 !border-surface !bg-success"
      />
    </div>
  );
});

const ApproverFlowNode = memo(function ApproverFlowNode({ data, selected }: NodeProps<WorkflowFlowNode>) {
  const modeLabel = data.approvalMode === "ALL" ? "会签" : "或签";
  return (
    <div
      className={cn(
        "w-[248px] rounded-xl border bg-surface shadow-xs transition-all",
        selected ? "border-brand ring-2 ring-brand/25 shadow-sm" : "border-line hover:border-line-strong"
      )}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!h-2.5 !w-2.5 !border-2 !border-surface !bg-brand"
      />
      <div className="flex items-center justify-between gap-2 rounded-t-[11px] border-b border-line-subtle bg-brand-soft px-3 py-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-text">
          <UserCheck className="h-3.5 w-3.5" />
          审批节点
        </span>
        <span className="rounded-full border border-brand-border bg-surface px-2 py-0.5 text-[10.5px] font-medium text-brand-text">
          {modeLabel}
        </span>
      </div>
      <div className="px-3 py-2.5">
        <div className="truncate text-[13px] font-semibold text-fg">{data.label || "指定审批人"}</div>
        <div className="mt-1 truncate text-[11.5px] text-fg-muted">
          办理人：{data.assigneeSummary || "直属部门主管"}
        </div>
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-2.5 !w-2.5 !border-2 !border-surface !bg-brand"
      />
    </div>
  );
});

const ConditionFlowNode = memo(function ConditionFlowNode({ data, selected }: NodeProps<WorkflowFlowNode>) {
  return (
    <div
      className={cn(
        "w-[248px] rounded-xl border bg-surface shadow-xs transition-all",
        selected ? "border-warning ring-2 ring-warning/25 shadow-sm" : "border-line hover:border-line-strong"
      )}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!h-2.5 !w-2.5 !border-2 !border-surface !bg-warning"
      />
      <div className="flex items-center justify-between gap-2 rounded-t-[11px] border-b border-line-subtle bg-warning-soft px-3 py-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-warning">
          <GitBranch className="h-3.5 w-3.5" />
          条件网关
        </span>
        <span className="rounded bg-surface/80 px-1.5 py-0.5 text-[10.5px] tabular-nums text-warning">
          {data.branchCount ?? 0} 条分支
        </span>
      </div>
      <div className="px-3 py-2.5">
        <div className="truncate text-[13px] font-semibold text-fg">{data.label || "条件分流"}</div>
        <div className="mt-1 text-[11.5px] text-fg-muted">按表单字段条件自动路由分支</div>
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-2.5 !w-2.5 !border-2 !border-surface !bg-warning"
      />
    </div>
  );
});

const CcFlowNode = memo(function CcFlowNode({ data, selected }: NodeProps<WorkflowFlowNode>) {
  return (
    <div
      className={cn(
        "w-[248px] rounded-xl border bg-surface shadow-xs transition-all",
        selected ? "border-brand ring-2 ring-brand/25 shadow-sm" : "border-line hover:border-line-strong"
      )}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!h-2.5 !w-2.5 !border-2 !border-surface !bg-brand"
      />
      <div className="flex items-center justify-between gap-2 rounded-t-[11px] border-b border-line-subtle bg-surface-subtle px-3 py-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-fg-secondary">
          <Send className="h-3.5 w-3.5 text-brand" />
          抄送节点
        </span>
        <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] font-mono text-fg-muted">CC</span>
      </div>
      <div className="px-3 py-2.5">
        <div className="truncate text-[13px] font-semibold text-fg">{data.label || "抄送知会"}</div>
        <div className="mt-1 truncate text-[11.5px] text-fg-muted">
          抄送人：{data.assigneeSummary || "直属部门主管"}
        </div>
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-2.5 !w-2.5 !border-2 !border-surface !bg-brand"
      />
    </div>
  );
});

const EndFlowNode = memo(function EndFlowNode({ data, selected }: NodeProps<WorkflowFlowNode>) {
  return (
    <div
      className={cn(
        "w-[248px] rounded-xl border bg-surface shadow-xs transition-all",
        selected ? "border-brand ring-2 ring-brand/25 shadow-sm" : "border-line hover:border-line-strong"
      )}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!h-2.5 !w-2.5 !border-2 !border-surface !bg-fg-muted"
      />
      <div className="flex items-center justify-between gap-2 rounded-t-[11px] border-b border-line-subtle bg-surface-subtle px-3 py-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-fg-secondary">
          <CheckCircle2 className="h-3.5 w-3.5 text-success" />
          办结归档
        </span>
        <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] font-mono text-fg-muted">END</span>
      </div>
      <div className="px-3 py-2.5">
        <div className="truncate text-[13px] font-semibold text-fg">{data.label || "流程办结"}</div>
        <div className="mt-1 text-[11.5px] text-fg-muted">生成归档记录并推送结果通知</div>
      </div>
    </div>
  );
});

const NODE_TYPES: NodeTypes = {
  START: StartFlowNode,
  APPROVER: ApproverFlowNode,
  CONDITION: ConditionFlowNode,
  CC: CcFlowNode,
  END: EndFlowNode
};

function resolveAssigneeSummary(
  data: WorkflowNodeData,
  roles: IamRoleRow[],
  users: IamUserRow[]
): string {
  const type = data.assigneeType ?? "DEPT_LEADER";
  if (type === "DEPT_LEADER") return "发起人直属部门主管";
  if (type === "ROLE") {
    if (!data.assigneeValue) return "待选择审批角色";
    const match = roles.find((r) => String(r.id) === String(data.assigneeValue));
    return match ? `角色: ${match.roleName}` : `角色 #${data.assigneeValue}`;
  }
  if (type === "USER") {
    if (!data.assigneeValue) return "待选择指定成员";
    const match = users.find((u) => String(u.id) === String(data.assigneeValue));
    return match ? `成员: ${match.nickname || match.username}` : `成员 #${data.assigneeValue}`;
  }
  return "直属部门主管";
}

// ----------------------------------------------------------------------------
// Inner React Flow Canvas Pane (Needs ReactFlowProvider context)
// ----------------------------------------------------------------------------

interface FlowCanvasPaneProps {
  nodes: WorkflowFlowNode[];
  edges: WorkflowFlowEdge[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onNodesChange: (changes: NodeChange<WorkflowFlowNode>[]) => void;
  onEdgesChange: (changes: EdgeChange<WorkflowFlowEdge>[]) => void;
  onConnect: (connection: Connection) => void;
  onSelectNode: (id: string | null) => void;
  onSelectEdge: (id: string | null) => void;
  onAddNode: (kind: "APPROVER" | "CONDITION" | "CC") => void;
  onAutoLayout: () => void;
}

function FlowCanvasPane({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onSelectNode,
  onSelectEdge,
  onAddNode,
  onAutoLayout
}: FlowCanvasPaneProps) {
  const { fitView } = useReactFlow();
  const isDark = useThemeStore((s) => s.isDark);

  const handleFitView = useCallback(() => {
    window.requestAnimationFrame(() => {
      void fitView({ padding: 0.22, duration: 240 });
    });
  }, [fitView]);

  const handleLayoutClick = useCallback(() => {
    onAutoLayout();
    window.setTimeout(() => {
      void fitView({ padding: 0.22, duration: 240 });
    }, 30);
  }, [onAutoLayout, fitView]);

  return (
    <div className="relative h-full w-full min-h-[520px] flex-1 bg-canvas">
      <ReactFlow<WorkflowFlowNode, WorkflowFlowEdge>
        colorMode={isDark ? "dark" : "light"}
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeClick={(_evt, node) => {
          onSelectEdge(null);
          onSelectNode(node.id);
        }}
        onEdgeClick={(_evt, edge) => {
          onSelectNode(null);
          onSelectEdge(edge.id);
        }}
        onPaneClick={() => {
          onSelectNode(null);
          onSelectEdge(null);
        }}
        fitView
        fitViewOptions={{ padding: 0.22 }}
        minZoom={0.35}
        maxZoom={1.6}
        proOptions={{ hideAttribution: true }}
        className="bg-canvas"
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} color="var(--border-strong)" />
        <Controls
          showInteractive={false}
          className="!rounded-lg !border !border-line !bg-surface !shadow-sm"
        />
        <MiniMap
          zoomable
          pannable
          nodeStrokeWidth={2}
          className="!rounded-lg !border !border-line !bg-surface/95 !shadow-sm"
          nodeColor={(node) => {
            const kind = (node.data as WorkflowNodeData | undefined)?.kind;
            if (kind === "START") return "#059669";
            if (kind === "APPROVER") return "#1677ff";
            if (kind === "CONDITION") return "#d97706";
            if (kind === "CC") return "#0f766e";
            return "#64748b";
          }}
        />

        <Panel position="top-left">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-surface/95 p-1.5 shadow-sm backdrop-blur-xs">
            <Button variant="soft" size="xs" onClick={() => onAddNode("APPROVER")}>
              <UserCheck className="h-3.5 w-3.5" />
              审批节点
            </Button>
            <Button variant="outline" size="xs" onClick={() => onAddNode("CONDITION")}>
              <GitBranch className="h-3.5 w-3.5 text-warning" />
              条件分支
            </Button>
            <Button variant="outline" size="xs" onClick={() => onAddNode("CC")}>
              <Send className="h-3.5 w-3.5 text-brand" />
              抄送节点
            </Button>
            <span className="mx-0.5 h-4 w-px bg-line" />
            <Button variant="ghost" size="xs" onClick={handleLayoutClick}>
              <LayoutGrid className="h-3.5 w-3.5" />
              自动排版
            </Button>
            <Button variant="ghost" size="xs" onClick={handleFitView}>
              <Maximize2 className="h-3.5 w-3.5" />
              适应画布
            </Button>
          </div>
        </Panel>

        <Panel position="bottom-center">
          <div className="flex items-center gap-2 rounded-lg border border-line bg-surface/92 px-2.5 py-1 text-[11.5px] text-fg-muted shadow-xs backdrop-blur-xs">
            <span className="tabular-nums font-medium text-fg">
              {nodes.length} 节点 · {edges.length} 连线
            </span>
            <span className="h-3 w-px bg-line" />
            <span>点击节点或分支连线即可在右侧面板配置属性</span>
          </div>
        </Panel>
      </ReactFlow>
    </div>
  );
}

// ----------------------------------------------------------------------------
// Main Workflow Designer Drawer
// ----------------------------------------------------------------------------

interface MetaState {
  processCode: string;
  processName: string;
  category: string;
  icon: string;
  color: string;
  status: "DRAFT" | "PUBLISHED" | "DISABLED";
  sortNo: number;
  description: string;
}

export function WorkflowDesignerDrawer({
  open,
  onOpenChange,
  definition,
  onSaved
}: WorkflowDesignerDrawerProps) {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<DesignerTab>("canvas");

  const [meta, setMeta] = useState<MetaState>({
    processCode: "",
    processName: "",
    category: "GENERAL",
    icon: "Document",
    color: "#1677ff",
    status: "PUBLISHED",
    sortNo: 10,
    description: ""
  });

  const [nodes, setNodes] = useState<WorkflowFlowNode[]>([]);
  const [edges, setEdges] = useState<WorkflowFlowEdge[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  const [formFields, setFormFields] = useState<FormFieldConfig[]>([]);
  const [selectedFieldIdx, setSelectedFieldIdx] = useState<number>(0);
  const [optionsDraft, setOptionsDraft] = useState<string>("");

  // Load IAM Roles & Users for assignee dropdowns via TanStack Query
  const rolesQuery = useQuery({
    queryKey: queryKeys.iam.roles({ scope: "workflow-designer" }),
    queryFn: async () => {
      try {
        return await fetchIamRoles();
      } catch {
        return [];
      }
    },
    enabled: open,
    staleTime: 60_000,
    retry: false
  });

  const usersQuery = useQuery({
    queryKey: queryKeys.iam.users({ scope: "workflow-designer" }),
    queryFn: async () => {
      try {
        return await fetchIamUsers();
      } catch {
        return [];
      }
    },
    enabled: open,
    staleTime: 60_000,
    retry: false
  });

  const roles = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const users = useMemo(() => usersQuery.data ?? [], [usersQuery.data]);

  // Hydrate designer state whenever drawer opens or definition changes
  useEffect(() => {
    if (!open) return;
    setActiveTab("canvas");
    setSelectedNodeId(null);
    setSelectedEdgeId(null);

    if (!definition) {
      setMeta({
        processCode: `WF_${Date.now().toString(36).toUpperCase()}`,
        processName: "新建企业审批流",
        category: "GENERAL",
        icon: "Document",
        color: "#1677ff",
        status: "PUBLISHED",
        sortNo: 10,
        description: "适用于常规事项的在线表单流转与多级审批"
      });
      const defaultFields = createDefaultFormFields();
      setFormFields(defaultFields);
      setSelectedFieldIdx(0);
      setOptionsDraft((defaultFields[0]?.options ?? []).join("\n"));
      const graph = flowTreeToGraph(createDefaultFlowTree());
      setNodes(graph.nodes);
      setEdges(graph.edges);
      return;
    }

    setMeta({
      processCode: definition.processCode,
      processName: definition.processName,
      category: definition.category || "GENERAL",
      icon: definition.icon || "Document",
      color: definition.color || "#1677ff",
      status: definition.status || "PUBLISHED",
      sortNo: definition.sortNo ?? 10,
      description: definition.description || ""
    });

    const parsedFields = parseFormSchema(definition.formSchemaJson);
    setFormFields(parsedFields);
    setSelectedFieldIdx(parsedFields.length > 0 ? 0 : -1);
    setOptionsDraft((parsedFields[0]?.options ?? []).join("\n"));

    const parsedTree = parseFlowNodes(definition.flowNodesJson);
    const graph = flowTreeToGraph(parsedTree);
    setNodes(graph.nodes);
    setEdges(graph.edges);
  }, [open, definition]);

  // Enrich rendered nodes with live IAM display labels and branch counts
  const enrichedNodes = useMemo<WorkflowFlowNode[]>(() => {
    const outCountMap = new Map<string, number>();
    for (const e of edges) {
      outCountMap.set(e.source, (outCountMap.get(e.source) ?? 0) + 1);
    }
    return nodes.map((n) => ({
      ...n,
      selected: n.id === selectedNodeId,
      data: {
        ...n.data,
        assigneeSummary: resolveAssigneeSummary(n.data, roles, users),
        branchCount: n.data.kind === "CONDITION" ? outCountMap.get(n.id) ?? 0 : undefined
      }
    }));
  }, [nodes, edges, roles, users, selectedNodeId]);

  const enrichedEdges = useMemo<WorkflowFlowEdge[]>(() => {
    return edges.map((e) => ({
      ...e,
      selected: e.id === selectedEdgeId
    }));
  }, [edges, selectedEdgeId]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );

  const selectedEdge = useMemo(
    () => edges.find((e) => e.id === selectedEdgeId) ?? null,
    [edges, selectedEdgeId]
  );

  const selectedEdgeSourceNode = useMemo(
    () => (selectedEdge ? nodes.find((n) => n.id === selectedEdge.source) ?? null : null),
    [nodes, selectedEdge]
  );

  const selectedNodeOutgoingEdges = useMemo(
    () => (selectedNode ? edges.filter((e) => e.source === selectedNode.id) : []),
    [edges, selectedNode]
  );

  const onNodesChange = useCallback((changes: NodeChange<WorkflowFlowNode>[]) => {
    setNodes((prev) => applyNodeChanges(changes, prev));
  }, []);

  const onEdgesChange = useCallback((changes: EdgeChange<WorkflowFlowEdge>[]) => {
    setEdges((prev) => applyEdgeChanges(changes, prev));
  }, []);

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target || connection.source === connection.target) return;
      const sourceNode = nodes.find((n) => n.id === connection.source);
      if (sourceNode?.data.kind === "END") {
        toast.warning("办结节点不可再连接后续节点");
        return;
      }
      const alreadyExists = edges.some(
        (e) => e.source === connection.source && e.target === connection.target
      );
      if (alreadyExists) return;

      const edgeData: WorkflowEdgeData | undefined =
        sourceNode?.data.kind === "CONDITION"
          ? {
              branchName: `分支 ${edges.filter((e) => e.source === sourceNode.id).length + 1}`,
              isDefaultBranch: false,
              condition: {
                field: formFields[0]?.fieldCode || "amount",
                operator: ">",
                value: 0
              }
            }
          : undefined;

      const styled = buildStyledEdge(connection.source, connection.target, edgeData);
      setEdges((prev) => addEdge(styled, prev));
    },
    [nodes, edges, formFields]
  );

  const handleAutoLayout = useCallback(() => {
    setNodes((prev) => autoLayoutGraph(prev, edges));
  }, [edges]);

  const handleAddNode = useCallback(
    (kind: "APPROVER" | "CONDITION" | "CC", explicitAnchorId?: string) => {
      const endNode = nodes.find((n) => n.data.kind === "END");
      const startNode = nodes.find((n) => n.data.kind === "START");

      // Pick insertion anchor
      let anchor: WorkflowFlowNode | undefined;
      if (explicitAnchorId) {
        anchor = nodes.find((n) => n.id === explicitAnchorId && n.data.kind !== "END");
      } else if (selectedNode && selectedNode.data.kind !== "END") {
        anchor = selectedNode;
      } else if (endNode) {
        const incomingToEnd = edges.find((e) => e.target === endNode.id);
        anchor = incomingToEnd ? nodes.find((n) => n.id === incomingToEnd.source) : startNode;
      } else {
        anchor = startNode ?? nodes[0];
      }

      if (!anchor) return;

      const anchorOutEdges = edges.filter((e) => e.source === anchor.id);
      const fallbackTargetId = endNode?.id ?? "end";

      const newNodeId = createUniqueNodeId(kind.toLowerCase());
      const defaultField = formFields[0]?.fieldCode || "amount";

      let nextNodes = [...nodes];
      let nextEdges = [...edges];

      if (kind === "CONDITION") {
        const condNode: WorkflowFlowNode = {
          id: newNodeId,
          type: "CONDITION",
          position: { x: anchor.position.x, y: anchor.position.y + 130 },
          data: {
            kind: "CONDITION",
            label: "条件分支网关"
          }
        };

        const branchApproverId = createUniqueNodeId("branch_approver");
        const branchApprover: WorkflowFlowNode = {
          id: branchApproverId,
          type: "APPROVER",
          position: { x: anchor.position.x - 140, y: anchor.position.y + 260 },
          data: {
            kind: "APPROVER",
            label: "高阶审批人",
            assigneeType: roles[0] ? "ROLE" : "DEPT_LEADER",
            assigneeValue: roles[0] ? String(roles[0].id) : "",
            approvalMode: "ANY"
          }
        };

        nextNodes.push(condNode, branchApprover);

        const existingTargetId = anchorOutEdges[0]?.target ?? fallbackTargetId;
        if (anchor.data.kind !== "CONDITION" && anchorOutEdges[0]) {
          nextEdges = nextEdges.filter((e) => e.id !== anchorOutEdges[0].id);
        }

        const edgeFromAnchor = buildStyledEdge(
          anchor.id,
          newNodeId,
          anchor.data.kind === "CONDITION"
            ? {
                branchName: `分支 ${anchorOutEdges.length + 1}`,
                isDefaultBranch: false,
                condition: { field: defaultField, operator: ">", value: 1000 }
              }
            : undefined
        );

        const branch1Edge = buildStyledEdge(newNodeId, branchApproverId, {
          branchName: "满足条件",
          isDefaultBranch: false,
          condition: { field: defaultField, operator: ">", value: 1000 }
        });
        const branch1ToTarget = buildStyledEdge(branchApproverId, existingTargetId);
        const defaultBranchEdge = buildStyledEdge(newNodeId, existingTargetId, {
          branchName: "默认直通",
          isDefaultBranch: true
        });

        nextEdges.push(edgeFromAnchor, branch1Edge, branch1ToTarget, defaultBranchEdge);
      } else {
        const newNode: WorkflowFlowNode = {
          id: newNodeId,
          type: kind,
          position: { x: anchor.position.x, y: anchor.position.y + 130 },
          data:
            kind === "APPROVER"
              ? {
                  kind: "APPROVER",
                  label: "指定审批人",
                  assigneeType: "DEPT_LEADER",
                  assigneeValue: "",
                  approvalMode: "ANY"
                }
              : {
                  kind: "CC",
                  label: "抄送知会人",
                  assigneeType: roles[0] ? "ROLE" : "DEPT_LEADER",
                  assigneeValue: roles[0] ? String(roles[0].id) : ""
                }
        };

        nextNodes.push(newNode);

        if (anchor.data.kind === "CONDITION") {
          const branchEdge = buildStyledEdge(anchor.id, newNodeId, {
            branchName: `分支条件 ${anchorOutEdges.length + 1}`,
            isDefaultBranch: false,
            condition: { field: defaultField, operator: ">=", value: 1 }
          });
          const toEndEdge = buildStyledEdge(newNodeId, fallbackTargetId);
          nextEdges.push(branchEdge, toEndEdge);
        } else {
          const oldEdge = anchorOutEdges[0];
          const oldTargetId = oldEdge?.target ?? fallbackTargetId;
          if (oldEdge) {
            nextEdges = nextEdges.filter((e) => e.id !== oldEdge.id);
          }
          nextEdges.push(buildStyledEdge(anchor.id, newNodeId), buildStyledEdge(newNodeId, oldTargetId));
        }
      }

      nextNodes = autoLayoutGraph(nextNodes, nextEdges);
      setNodes(nextNodes);
      setEdges(nextEdges);
      setSelectedEdgeId(null);
      setSelectedNodeId(newNodeId);
    },
    [nodes, edges, selectedNode, formFields, roles]
  );

  const handleUpdateSelectedNode = useCallback(
    (patch: Partial<WorkflowNodeData>, nextKind?: WorkflowNodeKind) => {
      if (!selectedNodeId) return;
      setNodes((prev) =>
        prev.map((n) => {
          if (n.id !== selectedNodeId) return n;
          const resolvedKind = nextKind ?? n.data.kind;
          const nextData: WorkflowNodeData = {
            ...n.data,
            ...patch,
            kind: resolvedKind
          };
          if (resolvedKind === "APPROVER" && !nextData.approvalMode) {
            nextData.approvalMode = "ANY";
          }
          if ((resolvedKind === "APPROVER" || resolvedKind === "CC") && !nextData.assigneeType) {
            nextData.assigneeType = "DEPT_LEADER";
          }
          return {
            ...n,
            type: resolvedKind,
            data: nextData
          };
        })
      );
    },
    [selectedNodeId]
  );

  const handleDeleteNode = useCallback(
    (targetId: string) => {
      const target = nodes.find((n) => n.id === targetId);
      if (!target || target.data.kind === "START" || target.data.kind === "END") {
        toast.warning("发起节点与办结节点为流程必备端点，不可删除");
        return;
      }

      const incoming = edges.filter((e) => e.target === targetId);
      const outgoing = edges.filter((e) => e.source === targetId);
      const remainingNodes = nodes.filter((n) => n.id !== targetId);
      const remainingEdges = edges.filter((e) => e.source !== targetId && e.target !== targetId);

      // Reconnect linear parents cleanly to the first outgoing child
      const primaryNextId = outgoing[0]?.target;
      if (primaryNextId) {
        for (const inc of incoming) {
          const exists = remainingEdges.some((e) => e.source === inc.source && e.target === primaryNextId);
          if (!exists && inc.source !== primaryNextId) {
            remainingEdges.push(buildStyledEdge(inc.source, primaryNextId, inc.data));
          }
        }
      }

      const layouted = autoLayoutGraph(remainingNodes, remainingEdges);
      setNodes(layouted);
      setEdges(remainingEdges);
      if (selectedNodeId === targetId) setSelectedNodeId(null);
    },
    [nodes, edges, selectedNodeId]
  );

  const handleUpdateSelectedEdge = useCallback(
    (updater: (prev: WorkflowEdgeData) => WorkflowEdgeData) => {
      if (!selectedEdgeId) return;
      setEdges((prev) =>
        prev.map((edge) => {
          if (edge.id !== selectedEdgeId) return edge;
          const nextData = updater(edge.data ?? {});
          return buildStyledEdge(edge.source, edge.target, nextData, edge.id);
        })
      );
    },
    [selectedEdgeId]
  );

  const handleDeleteEdge = useCallback(
    (edgeId: string) => {
      setEdges((prev) => prev.filter((e) => e.id !== edgeId));
      if (selectedEdgeId === edgeId) setSelectedEdgeId(null);
    },
    [selectedEdgeId]
  );

  // ----------------------------------------------------------------------------
  // Dynamic Form Fields Builder Actions
  // ----------------------------------------------------------------------------

  const selectedField = selectedFieldIdx >= 0 ? formFields[selectedFieldIdx] ?? null : null;
  const selectedFieldKey = selectedField
    ? `${selectedFieldIdx}:${selectedField.fieldCode}:${selectedField.fieldType}:${formFields.length}`
    : "";

  useEffect(() => {
    if (!open) return;
    setOptionsDraft((selectedField?.options ?? []).join("\n"));
    // Sync raw draft only when switching fields or field structure, never on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, definition, selectedFieldKey]);

  const addFormField = () => {
    const idx = formFields.length + 1;
    const nextField: FormFieldConfig = {
      fieldCode: `field_${idx}`,
      fieldName: `表单字段 ${idx}`,
      fieldType: "TEXT",
      required: false,
      placeholder: "请输入内容"
    };
    setFormFields((prev) => [...prev, nextField]);
    setSelectedFieldIdx(formFields.length);
  };

  const updateFormField = (index: number, patch: Partial<FormFieldConfig>) => {
    setFormFields((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const removeFormField = (index: number) => {
    setFormFields((prev) => prev.filter((_, i) => i !== index));
    setSelectedFieldIdx((curr) => {
      if (formFields.length <= 1) return -1;
      if (curr >= formFields.length - 1) return formFields.length - 2;
      return curr;
    });
  };

  const moveFormField = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= formFields.length) return;
    setFormFields((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
    setSelectedFieldIdx(target);
  };

  // Live OMG BPMN 2.0 XML preview derived from the visual React Flow graph
  const bpmnXmlPreview = useMemo(
    () =>
      generatePreviewBpmnXml(
        meta.processCode,
        meta.processName,
        meta.description,
        nodes,
        edges
      ),
    [meta.processCode, meta.processName, meta.description, nodes, edges]
  );

  const copyBpmnXml = async () => {
    try {
      await navigator.clipboard.writeText(bpmnXmlPreview);
      toast.success("BPMN 2.0 XML 已复制至剪贴板");
    } catch {
      toast.error("复制失败，请手动复制文本内容");
    }
  };

  const downloadBpmnXml = () => {
    const blob = new Blob([bpmnXmlPreview], { type: "application/xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${meta.processCode || "workflow"}.bpmn20.xml`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("已导出标准 BPMN 2.0 XML 文件");
  };

  // Save Mutation
  const saveMutation = useMutation({
    mutationFn: async (payload: ProcessDefinitionSavePayload) => {
      if (definition?.id) {
        return updateWorkflowDefinition(definition.id, {
          ...payload,
          expectedVersion: definition.version
        });
      }
      return createWorkflowDefinition(payload);
    },
    onSuccess: (saved) => {
      toast.success(definition?.id ? "流程模板已更新并部署至 Flowable 引擎" : "新建流程模板已发布生效");
      void qc.invalidateQueries({ queryKey: queryKeys.workflow.all });
      onSaved?.(saved);
      onOpenChange(false);
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, "保存流程模板失败"));
    }
  });

  const handleSave = () => {
    if (!meta.processCode.trim()) {
      toast.warning("请填写流程编码");
      setActiveTab("meta");
      return;
    }
    if (!meta.processName.trim()) {
      toast.warning("请填写流程名称");
      setActiveTab("meta");
      return;
    }

    const validationError = validateWorkflowGraph(nodes, edges, formFields);
    if (validationError) {
      toast.warning(validationError);
      return;
    }

    const serializedTree = graphToFlowTree(nodes, edges);
    const payload: ProcessDefinitionSavePayload = {
      processCode: meta.processCode.trim(),
      processName: meta.processName.trim(),
      category: meta.category,
      icon: meta.icon,
      color: meta.color,
      description: meta.description.trim() || undefined,
      formSchemaJson: JSON.stringify(formFields),
      flowNodesJson: JSON.stringify(serializedTree),
      status: meta.status,
      sortNo: meta.sortNo
    };

    saveMutation.mutate(payload);
  };

  const roleSelectOptions = useMemo(
    () =>
      roles.map((r) => ({
        value: String(r.id),
        label: `${r.roleName} (${r.roleCode})`
      })),
    [roles]
  );

  const userSelectOptions = useMemo(
    () =>
      users.map((u) => ({
        value: String(u.id),
        label: `${u.nickname || u.username} (${u.username})`
      })),
    [users]
  );

  const fieldSelectOptions = useMemo(
    () =>
      formFields
        .filter((f) => f.fieldCode.trim().length > 0)
        .map((f) => ({
          value: f.fieldCode,
          label: `${f.fieldName} (${f.fieldCode})`
        })),
    [formFields]
  );

  return (
    <WorkspaceDrawer
      open={open}
      onOpenChange={onOpenChange}
      width="min(1440px, 96vw)"
      title={
        <div className="flex flex-wrap items-center gap-2">
          <Workflow className="h-4 w-4 text-brand shrink-0" />
          <span>{definition ? `流程设计器 · ${meta.processName || definition.processName}` : "新建流程模板设计器"}</span>
          <StatusBadge tone="primary">{meta.processCode || "NEW"}</StatusBadge>
          {definition && <StatusBadge tone="neutral">v{definition.version}.0</StatusBadge>}
        </div>
      }
      subtitle="基于 React Flow 与 Flowable 7 引擎的双向可视化流程与表单设计器"
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saveMutation.isPending}>
            取消
          </Button>
          <Button variant="primary" loading={saveMutation.isPending} onClick={handleSave}>
            保存并部署生效
          </Button>
        </>
      }
    >
      <div className="-mx-5 -my-4 flex h-[calc(100%+2rem)] min-h-[560px] flex-col overflow-hidden">
        {/* Designer Workspace Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle bg-surface px-5 py-2.5 shrink-0">
          <SegmentedTabs<DesignerTab>
            size="sm"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              {
                value: "canvas",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <Workflow className="h-3.5 w-3.5" />
                    可视化流程图
                  </span>
                ),
                badge: nodes.length
              },
              {
                value: "form",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5" />
                    动态申请表单
                  </span>
                ),
                badge: formFields.length
              },
              {
                value: "meta",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <Settings2 className="h-3.5 w-3.5" />
                    基础属性与 BPMN
                  </span>
                )
              }
            ]}
          />
          <div className="flex items-center gap-2 text-xs text-fg-muted">
            <span>分类：{CATEGORY_OPTIONS.find((c) => c.value === meta.category)?.label ?? meta.category}</span>
          </div>
        </div>

        {/* Tab 1: React Flow Visual Canvas + Right Inspector */}
        {activeTab === "canvas" && (
          <div className="flex min-h-0 flex-1 overflow-hidden">
            <ReactFlowProvider>
              <FlowCanvasPane
                nodes={enrichedNodes}
                edges={enrichedEdges}
                selectedNodeId={selectedNodeId}
                selectedEdgeId={selectedEdgeId}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onSelectNode={setSelectedNodeId}
                onSelectEdge={setSelectedEdgeId}
                onAddNode={(kind) => handleAddNode(kind)}
                onAutoLayout={handleAutoLayout}
              />
            </ReactFlowProvider>

            {/* Right-Side Crisp Inspector Panel */}
            <aside className="flex w-[340px] shrink-0 flex-col border-l border-line bg-surface overflow-y-auto">
              {selectedNode ? (
                <div className="flex flex-col gap-4 p-4">
                  <div className="flex items-center justify-between gap-2 border-b border-line-subtle pb-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold uppercase tracking-wider text-fg-muted">
                        节点属性配置
                      </div>
                      <div className="mt-0.5 truncate text-sm font-semibold text-fg">
                        {selectedNode.data.label}
                      </div>
                    </div>
                    {selectedNode.data.kind !== "START" && selectedNode.data.kind !== "END" && (
                      <Button
                        variant="dangerOutline"
                        size="xs"
                        onClick={() => handleDeleteNode(selectedNode.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        删除
                      </Button>
                    )}
                  </div>

                  <div className="flex flex-col gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-fg-secondary">节点名称</label>
                      <Input
                        value={selectedNode.data.label}
                        onChange={(e) => handleUpdateSelectedNode({ label: e.target.value })}
                        placeholder="请输入节点显示名称"
                      />
                    </div>

                    {selectedNode.data.kind !== "START" && selectedNode.data.kind !== "END" && (
                      <div>
                        <label className="mb-1 block text-xs font-medium text-fg-secondary">节点类型</label>
                        <Select
                          value={selectedNode.data.kind}
                          onValueChange={(val) =>
                            handleUpdateSelectedNode(
                              {},
                              val as "APPROVER" | "CONDITION" | "CC"
                            )
                          }
                          options={[
                            { value: "APPROVER", label: "审批节点 (APPROVER)" },
                            { value: "CONDITION", label: "条件分支网关 (CONDITION)" },
                            { value: "CC", label: "抄送知会节点 (CC)" }
                          ]}
                        />
                      </div>
                    )}

                    {(selectedNode.data.kind === "APPROVER" || selectedNode.data.kind === "CC") && (
                      <>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-fg-secondary">
                            {selectedNode.data.kind === "APPROVER" ? "审批人指派规则" : "抄送对象规则"}
                          </label>
                          <Select
                            value={selectedNode.data.assigneeType ?? "DEPT_LEADER"}
                            onValueChange={(val) =>
                              handleUpdateSelectedNode({
                                assigneeType: val as "DEPT_LEADER" | "ROLE" | "USER",
                                assigneeValue: ""
                              })
                            }
                            options={[
                              { value: "DEPT_LEADER", label: "发起人直属部门主管" },
                              { value: "ROLE", label: "指定系统角色" },
                              { value: "USER", label: "指定企业成员" }
                            ]}
                          />
                        </div>

                        {selectedNode.data.assigneeType === "ROLE" && (
                          <div>
                            <label className="mb-1 block text-xs font-medium text-fg-secondary">
                              选择系统角色
                            </label>
                            {roleSelectOptions.length > 0 ? (
                              <Select
                                value={selectedNode.data.assigneeValue || undefined}
                                onValueChange={(val) => {
                                  const found = roles.find((r) => String(r.id) === val);
                                  handleUpdateSelectedNode({
                                    assigneeValue: val,
                                    assigneeTitle: found?.roleName
                                  });
                                }}
                                options={roleSelectOptions}
                                placeholder="请选择审批角色"
                              />
                            ) : (
                              <Input
                                value={selectedNode.data.assigneeValue ?? ""}
                                onChange={(e) => handleUpdateSelectedNode({ assigneeValue: e.target.value })}
                                placeholder="请输入角色 ID（正整数）"
                              />
                            )}
                          </div>
                        )}

                        {selectedNode.data.assigneeType === "USER" && (
                          <div>
                            <label className="mb-1 block text-xs font-medium text-fg-secondary">
                              选择指定成员
                            </label>
                            {userSelectOptions.length > 0 ? (
                              <Select
                                value={selectedNode.data.assigneeValue || undefined}
                                onValueChange={(val) => {
                                  const found = users.find((u) => String(u.id) === val);
                                  handleUpdateSelectedNode({
                                    assigneeValue: val,
                                    assigneeTitle: found ? found.nickname || found.username : undefined
                                  });
                                }}
                                options={userSelectOptions}
                                placeholder="请选择指定成员"
                              />
                            ) : (
                              <Input
                                value={selectedNode.data.assigneeValue ?? ""}
                                onChange={(e) => handleUpdateSelectedNode({ assigneeValue: e.target.value })}
                                placeholder="请输入成员 ID（正整数）"
                              />
                            )}
                          </div>
                        )}

                        {(!selectedNode.data.assigneeType ||
                          selectedNode.data.assigneeType === "DEPT_LEADER") && (
                          <div className="rounded-lg border border-line-subtle bg-surface-subtle p-2.5 text-xs leading-relaxed text-fg-muted">
                            运行时将根据发起人所属组织架构动态定位直属部门负责人，支持跨组织复用同一流程模板。
                          </div>
                        )}

                        {selectedNode.data.kind === "APPROVER" && (
                          <div>
                            <label className="mb-1 block text-xs font-medium text-fg-secondary">
                              多人审批方式
                            </label>
                            <Select
                              value={selectedNode.data.approvalMode ?? "ANY"}
                              onValueChange={(val) =>
                                handleUpdateSelectedNode({ approvalMode: val as "ANY" | "ALL" })
                              }
                              options={[
                                { value: "ANY", label: "或签（任一审批人同意即流转）" },
                                { value: "ALL", label: "会签（需全部审批人同意）" }
                              ]}
                            />
                          </div>
                        )}
                      </>
                    )}

                    {selectedNode.data.kind === "CONDITION" && (
                      <div className="flex flex-col gap-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-fg-secondary">
                            条件分支列表 ({selectedNodeOutgoingEdges.length})
                          </span>
                          <Button
                            variant="soft"
                            size="xs"
                            onClick={() => handleAddNode("APPROVER", selectedNode.id)}
                          >
                            <Plus className="h-3 w-3" />
                            新增分支
                          </Button>
                        </div>
                        {selectedNodeOutgoingEdges.length === 0 ? (
                          <div className="rounded-lg border border-dashed border-line p-3 text-xs text-fg-muted">
                            暂无出向分支，请点击上方按钮新增分支或在画布上拖拽连线。
                          </div>
                        ) : (
                          <div className="flex flex-col gap-1.5">
                            {selectedNodeOutgoingEdges.map((edge, idx) => {
                              const targetLabel =
                                nodes.find((n) => n.id === edge.target)?.data.label ?? edge.target;
                              return (
                                <button
                                  key={edge.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedNodeId(null);
                                    setSelectedEdgeId(edge.id);
                                  }}
                                  className="flex flex-col gap-1 rounded-lg border border-line bg-surface-subtle/70 p-2.5 text-left transition-colors hover:border-brand hover:bg-brand-soft/40 cursor-pointer"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-medium text-fg">
                                      {edge.data?.branchName || `分支 ${idx + 1}`}
                                    </span>
                                    <StatusBadge tone={edge.data?.isDefaultBranch ? "neutral" : "warning"}>
                                      {edge.data?.isDefaultBranch ? "默认兜底" : "条件匹配"}
                                    </StatusBadge>
                                  </div>
                                  <div className="text-[11px] text-fg-muted">
                                    {formatConditionEdgeLabel(edge.data) || "无条件表达式"} → {targetLabel}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {selectedNode.data.kind !== "END" && (
                      <div className="border-t border-line-subtle pt-3">
                        <div className="mb-2 text-xs font-medium text-fg-muted">在此节点后插入</div>
                        <div className="grid grid-cols-3 gap-1.5">
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => handleAddNode("APPROVER", selectedNode.id)}
                          >
                            审批人
                          </Button>
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => handleAddNode("CONDITION", selectedNode.id)}
                          >
                            条件
                          </Button>
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => handleAddNode("CC", selectedNode.id)}
                          >
                            抄送人
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : selectedEdge ? (
                <div className="flex flex-col gap-4 p-4">
                  <div className="flex items-center justify-between gap-2 border-b border-line-subtle pb-3">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-fg-muted">
                        流转连线配置
                      </div>
                      <div className="mt-0.5 text-xs text-fg-secondary">
                        {(selectedEdgeSourceNode?.data.label ?? selectedEdge.source)} →{" "}
                        {nodes.find((n) => n.id === selectedEdge.target)?.data.label ?? selectedEdge.target}
                      </div>
                    </div>
                    <Button
                      variant="dangerOutline"
                      size="xs"
                      onClick={() => handleDeleteEdge(selectedEdge.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      断开
                    </Button>
                  </div>

                  {selectedEdgeSourceNode?.data.kind === "CONDITION" ? (
                    <div className="flex flex-col gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-fg-secondary">分支名称</label>
                        <Input
                          value={selectedEdge.data?.branchName ?? ""}
                          onChange={(e) =>
                            handleUpdateSelectedEdge((prev) => ({
                              ...prev,
                              branchName: e.target.value
                            }))
                          }
                          placeholder="如：大额经费审批"
                        />
                      </div>

                      <div className="flex items-center justify-between rounded-lg border border-line-subtle bg-surface-subtle px-3 py-2">
                        <div>
                          <div className="text-xs font-medium text-fg">默认兜底分支</div>
                          <div className="text-[11px] text-fg-muted">其余条件不匹配时走此分支</div>
                        </div>
                        <Switch
                          checked={Boolean(selectedEdge.data?.isDefaultBranch)}
                          onCheckedChange={(checked) =>
                            handleUpdateSelectedEdge((prev) => ({
                              ...prev,
                              isDefaultBranch: checked,
                              condition: checked
                                ? undefined
                                : prev.condition ?? {
                                    field: formFields[0]?.fieldCode || "amount",
                                    operator: ">",
                                    value: 0
                                  }
                            }))
                          }
                        />
                      </div>

                      {!selectedEdge.data?.isDefaultBranch && (
                        <>
                          <div>
                            <label className="mb-1 block text-xs font-medium text-fg-secondary">
                              判定表单字段
                            </label>
                            {fieldSelectOptions.length > 0 ? (
                              <Select
                                value={selectedEdge.data?.condition?.field || fieldSelectOptions[0]?.value}
                                onValueChange={(val) =>
                                  handleUpdateSelectedEdge((prev) => ({
                                    ...prev,
                                    condition: {
                                      field: val,
                                      operator: prev.condition?.operator ?? ">",
                                      value: prev.condition?.value ?? ""
                                    }
                                  }))
                                }
                                options={fieldSelectOptions}
                                placeholder="请选择表单字段"
                              />
                            ) : (
                              <Input
                                value={selectedEdge.data?.condition?.field ?? ""}
                                onChange={(e) =>
                                  handleUpdateSelectedEdge((prev) => ({
                                    ...prev,
                                    condition: {
                                      field: e.target.value,
                                      operator: prev.condition?.operator ?? ">",
                                      value: prev.condition?.value ?? ""
                                    }
                                  }))
                                }
                                placeholder="如：days / amount"
                              />
                            )}
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-medium text-fg-secondary">运算符</label>
                            <Select
                              value={selectedEdge.data?.condition?.operator ?? ">"}
                              onValueChange={(val) =>
                                handleUpdateSelectedEdge((prev) => ({
                                  ...prev,
                                  condition: {
                                    field: prev.condition?.field ?? formFields[0]?.fieldCode ?? "amount",
                                    operator: val as ConditionRule["operator"],
                                    value: prev.condition?.value ?? ""
                                  }
                                }))
                              }
                              options={OPERATOR_OPTIONS}
                            />
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-medium text-fg-secondary">判定阈值</label>
                            <Input
                              value={String(selectedEdge.data?.condition?.value ?? "")}
                              onChange={(e) =>
                                handleUpdateSelectedEdge((prev) => ({
                                  ...prev,
                                  condition: {
                                    field: prev.condition?.field ?? formFields[0]?.fieldCode ?? "amount",
                                    operator: prev.condition?.operator ?? ">",
                                    value: e.target.value
                                  }
                                }))
                              }
                              placeholder="如：5000、3、紧急"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-line-subtle bg-surface-subtle p-3 text-xs leading-relaxed text-fg-muted">
                      该连线为标准顺序流转路径。仅从「条件网关」引出的连线支持配置动态路由表达式。
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-4 p-4">
                  <div className="border-b border-line-subtle pb-3">
                    <div className="text-xs font-semibold uppercase tracking-wider text-fg-muted">
                      流程概览与快捷配置
                    </div>
                    <div className="mt-1 text-xs text-fg-muted">
                      点击画布上的任意节点或连线，可在此处实时编辑审批人、审批模式及条件分支规则。
                    </div>
                  </div>

                  <div className="flex flex-col gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-fg-secondary">流程名称</label>
                      <Input
                        value={meta.processName}
                        onChange={(e) => setMeta((prev) => ({ ...prev, processName: e.target.value }))}
                        placeholder="请输入流程模板名称"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-fg-secondary">流程编码</label>
                      <Input
                        value={meta.processCode}
                        disabled={Boolean(definition?.id)}
                        onChange={(e) => setMeta((prev) => ({ ...prev, processCode: e.target.value }))}
                        placeholder="如：LEAVE_REQUEST"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-fg-secondary">业务分类</label>
                      <Select
                        value={meta.category}
                        onValueChange={(val) => setMeta((prev) => ({ ...prev, category: val }))}
                        options={[...CATEGORY_OPTIONS]}
                      />
                    </div>
                  </div>

                  <div className="rounded-xl border border-line-subtle bg-surface-subtle p-3 text-xs text-fg-secondary">
                    <div className="font-medium text-fg">当前结构统计</div>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-fg-muted">
                      <div>审批节点：{nodes.filter((n) => n.data.kind === "APPROVER").length}</div>
                      <div>条件网关：{nodes.filter((n) => n.data.kind === "CONDITION").length}</div>
                      <div>抄送节点：{nodes.filter((n) => n.data.kind === "CC").length}</div>
                      <div>表单字段：{formFields.length}</div>
                    </div>
                  </div>
                </div>
              )}
            </aside>
          </div>
        )}

        {/* Tab 2: Dynamic Form Fields Builder & Live Preview */}
        {activeTab === "form" && (
          <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto bg-canvas p-5 lg:grid-cols-12 lg:gap-5">
            {/* Field List + Editor */}
            <div className="flex flex-col gap-4 lg:col-span-5">
              <SurfaceCard padding="md" className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold text-fg">表单字段列表</div>
                    <div className="text-xs text-fg-muted">支持文本、数字、下拉单选、日期与多行说明</div>
                  </div>
                  <Button variant="primary" size="xs" onClick={addFormField}>
                    <Plus className="h-3.5 w-3.5" />
                    添加字段
                  </Button>
                </div>

                {formFields.length === 0 ? (
                  <EmptyState
                    title="暂未配置申请表单字段"
                    description="添加表单字段后，发起审批时将自动渲染动态表单并支持条件分支判定。"
                    className="py-8"
                  />
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {formFields.map((field, idx) => (
                      <div
                        key={`${field.fieldCode}_${idx}`}
                        onClick={() => setSelectedFieldIdx(idx)}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-colors cursor-pointer",
                          selectedFieldIdx === idx
                            ? "border-brand bg-brand-soft/60"
                            : "border-line-subtle bg-surface-subtle/60 hover:border-line-strong"
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[13px] font-medium text-fg">
                              {field.fieldName || "未命名字段"}
                            </span>
                            {field.required && <span className="text-xs text-danger">*</span>}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-fg-muted">
                            <span className="font-mono">{field.fieldCode}</span>
                            <span>·</span>
                            <span>{field.fieldType}</span>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            variant="ghost"
                            size="iconSm"
                            disabled={idx === 0}
                            onClick={() => moveFormField(idx, -1)}
                            aria-label="上移字段"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="iconSm"
                            disabled={idx === formFields.length - 1}
                            onClick={() => moveFormField(idx, 1)}
                            aria-label="下移字段"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="iconSm"
                            onClick={() => removeFormField(idx)}
                            aria-label="删除字段"
                            className="text-danger hover:bg-danger-soft"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </SurfaceCard>

              {selectedField && (
                <SurfaceCard padding="md" className="flex flex-col gap-3">
                  <div className="text-sm font-semibold text-fg">字段属性配置</div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-fg-secondary">显示标题</label>
                      <Input
                        value={selectedField.fieldName}
                        onChange={(e) => updateFormField(selectedFieldIdx, { fieldName: e.target.value })}
                        placeholder="如：报销金额、请假天数"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-fg-secondary">字段标识 (Key)</label>
                      <Input
                        value={selectedField.fieldCode}
                        onChange={(e) => updateFormField(selectedFieldIdx, { fieldCode: e.target.value })}
                        placeholder="如：amount, days"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-fg-secondary">控件类型</label>
                      <Select
                        value={selectedField.fieldType}
                        onValueChange={(val) =>
                          updateFormField(selectedFieldIdx, {
                            fieldType: val as FormFieldConfig["fieldType"]
                          })
                        }
                        options={FIELD_TYPE_OPTIONS}
                      />
                    </div>
                    <div className="flex items-end pb-1">
                      <Switch
                        label="设为必填字段"
                        checked={Boolean(selectedField.required)}
                        onCheckedChange={(checked) =>
                          updateFormField(selectedFieldIdx, { required: checked })
                        }
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-fg-secondary">占位提示文本</label>
                    <Input
                      value={selectedField.placeholder ?? ""}
                      onChange={(e) => updateFormField(selectedFieldIdx, { placeholder: e.target.value })}
                      placeholder="请输入填写引导提示"
                    />
                  </div>

                  {selectedField.fieldType === "SELECT" && (
                    <div>
                      <label className="mb-1 block text-xs font-medium text-fg-secondary">
                        可选项列表（每行一个或用英文逗号分隔）
                      </label>
                      <Textarea
                        rows={3}
                        value={optionsDraft}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setOptionsDraft(raw);
                          const opts = Array.from(
                            new Set(
                              raw
                                .split(/[\n,]+/)
                                .map((s) => s.trim())
                                .filter(Boolean)
                            )
                          );
                          updateFormField(selectedFieldIdx, { options: opts });
                        }}
                        onBlur={() => {
                          const opts = Array.from(
                            new Set(
                              optionsDraft
                                .split(/[\n,]+/)
                                .map((s) => s.trim())
                                .filter(Boolean)
                            )
                          );
                          updateFormField(selectedFieldIdx, { options: opts });
                          setOptionsDraft(opts.join("\n"));
                        }}
                        placeholder={"年假\n事假\n病假\n调休"}
                      />
                    </div>
                  )}
                </SurfaceCard>
              )}
            </div>

            {/* Live Form Preview */}
            <div className="mt-4 lg:col-span-7 lg:mt-0">
              <SurfaceCard padding="lg" className="flex flex-col gap-4">
                <div className="flex items-center justify-between border-b border-line-subtle pb-3">
                  <div>
                    <div className="text-sm font-semibold text-fg">
                      发起申请表单实时预览 · {meta.processName || "申请单"}
                    </div>
                    <div className="mt-0.5 text-xs text-fg-muted">
                      {meta.description || "业务发起人在提交申请时将看到以下表单结构"}
                    </div>
                  </div>
                  <StatusBadge tone="primary">预览态</StatusBadge>
                </div>

                <div className="flex flex-col gap-3.5">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-fg-secondary">
                      审批单标题 <span className="text-danger">*</span>
                    </label>
                    <Input disabled value={`申请: ${meta.processName || "新流程"}`} />
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    {formFields.map((field, idx) => (
                      <div
                        key={`preview_${field.fieldCode}_${idx}`}
                        className={cn(field.fieldType === "TEXTAREA" && "sm:col-span-2")}
                      >
                        <label className="mb-1 block text-xs font-medium text-fg-secondary">
                          {field.fieldName}
                          {field.required && <span className="ml-0.5 text-danger">*</span>}
                        </label>
                        {field.fieldType === "TEXTAREA" ? (
                          <Textarea
                            disabled
                            rows={3}
                            placeholder={field.placeholder || `请填写${field.fieldName}`}
                          />
                        ) : field.fieldType === "SELECT" ? (
                          (() => {
                            const dedupedOptions = Array.from(
                              new Set((field.options ?? []).map((opt) => opt.trim()).filter(Boolean))
                            );
                            return (
                              <Select
                                disabled
                                options={
                                  dedupedOptions.length > 0
                                    ? dedupedOptions.map((opt) => ({ value: opt, label: opt }))
                                    : [{ value: "__placeholder", label: "请在左侧配置下拉选项" }]
                                }
                                placeholder={field.placeholder || `请选择${field.fieldName}`}
                              />
                            );
                          })()
                        ) : field.fieldType === "DATE" ? (
                          <Input type="date" disabled />
                        ) : field.fieldType === "NUMBER" ? (
                          <Input
                            type="number"
                            disabled
                            placeholder={field.placeholder || "0"}
                          />
                        ) : (
                          <Input
                            disabled
                            placeholder={field.placeholder || `请输入${field.fieldName}`}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </SurfaceCard>
            </div>
          </div>
        )}

        {/* Tab 3: Base Metadata & BPMN 2.0 XML Preview */}
        {activeTab === "meta" && (
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 overflow-y-auto bg-canvas p-5 lg:grid-cols-12">
            <SurfaceCard padding="lg" className="flex flex-col gap-4 lg:col-span-5">
              <div className="text-sm font-semibold text-fg">基础属性设置</div>
              <div className="flex flex-col gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-fg-secondary">
                    流程编码 <span className="text-danger">*</span>
                  </label>
                  <Input
                    value={meta.processCode}
                    disabled={Boolean(definition?.id)}
                    onChange={(e) => setMeta((prev) => ({ ...prev, processCode: e.target.value }))}
                    placeholder="如：EXPENSE_REIMBURSE"
                  />
                  <div className="mt-1 text-[11px] text-fg-muted">
                    租户内唯一编码，创建后自动映射至 Flowable Process Key
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-fg-secondary">
                    流程名称 <span className="text-danger">*</span>
                  </label>
                  <Input
                    value={meta.processName}
                    onChange={(e) => setMeta((prev) => ({ ...prev, processName: e.target.value }))}
                    placeholder="如：财务经费报销审批"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-fg-secondary">所属业务分类</label>
                    <Select
                      value={meta.category}
                      onValueChange={(val) => setMeta((prev) => ({ ...prev, category: val }))}
                      options={[...CATEGORY_OPTIONS]}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-fg-secondary">模板状态</label>
                    <Select
                      value={meta.status}
                      onValueChange={(val) =>
                        setMeta((prev) => ({
                          ...prev,
                          status: val as "DRAFT" | "PUBLISHED" | "DISABLED"
                        }))
                      }
                      options={[...DEFINITION_STATUS_OPTIONS]}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-fg-secondary">模板图标</label>
                    <Select
                      value={meta.icon}
                      onValueChange={(val) => setMeta((prev) => ({ ...prev, icon: val }))}
                      options={[...ICON_OPTIONS]}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-fg-secondary">排序权重</label>
                    <Input
                      type="number"
                      value={String(meta.sortNo)}
                      onChange={(e) =>
                        setMeta((prev) => ({ ...prev, sortNo: Number(e.target.value) || 0 }))
                      }
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-fg-secondary">主题标识色</label>
                  <div className="flex flex-wrap items-center gap-2">
                    {COLOR_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setMeta((prev) => ({ ...prev, color: hex }))}
                        style={{ backgroundColor: hex }}
                        aria-label={`选择颜色 ${hex}`}
                        className={cn(
                          "h-6 w-6 rounded-full border-2 transition-transform cursor-pointer",
                          meta.color === hex ? "scale-110 border-fg" : "border-transparent"
                        )}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-fg-secondary">流程说明与发起须知</label>
                  <Textarea
                    rows={4}
                    value={meta.description}
                    onChange={(e) => setMeta((prev) => ({ ...prev, description: e.target.value }))}
                    placeholder="填写流程适用范围、所需材料及审批 SLA 说明"
                  />
                </div>
              </div>
            </SurfaceCard>

            <SurfaceCard padding="lg" className="flex flex-col gap-3 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Code2 className="h-4 w-4 text-brand" />
                  <span className="text-sm font-semibold text-fg">OMG BPMN 2.0 规范实时编译预览</span>
                  <StatusBadge tone="success">Flowable 7.0 兼容</StatusBadge>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button variant="outline" size="xs" onClick={() => void copyBpmnXml()}>
                    <Copy className="h-3.5 w-3.5" />
                    复制 XML
                  </Button>
                  <Button variant="soft" size="xs" onClick={downloadBpmnXml}>
                    <Download className="h-3.5 w-3.5" />
                    导出 .bpmn20.xml
                  </Button>
                </div>
              </div>
              <p className="text-xs text-fg-muted">
                保存模板时，服务端将依据最新可视化节点树自动编译标准 OMG BPMN 2.0 DI 坐标并热部署至 Flowable 引擎。
              </p>
              <pre className="flex-1 overflow-auto rounded-xl border border-line bg-surface-subtle p-3.5 font-mono text-[12px] leading-relaxed text-fg-secondary">
                {bpmnXmlPreview}
              </pre>
            </SurfaceCard>
          </div>
        )}
      </div>
    </WorkspaceDrawer>
  );
}
