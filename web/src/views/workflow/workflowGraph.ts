import { MarkerType, type Edge, type Node } from "@xyflow/react";
import type {
  ConditionBranch,
  ConditionRule,
  FlowNodeConfig,
  FormFieldConfig
} from "@saas-basics/core-sdk/api/workflow";

// ----------------------------------------------------------------------------
// Shared Domain Constants & Labels (Zero Emojis, Strict Typing)
// ----------------------------------------------------------------------------

export type WorkflowNodeKind = "START" | "APPROVER" | "CONDITION" | "CC" | "END";

export type BadgeTone = "neutral" | "primary" | "success" | "warning" | "danger";

export interface WorkflowNodeData extends Record<string, unknown> {
  kind: WorkflowNodeKind;
  label: string;
  assigneeType?: "DEPT_LEADER" | "ROLE" | "USER";
  assigneeValue?: string;
  assigneeTitle?: string;
  approvalMode?: "ANY" | "ALL";
  /** Display hint injected by designer using IAM roles/users lookup */
  assigneeSummary?: string;
  /** Number of outgoing branches for CONDITION nodes */
  branchCount?: number;
}

export interface WorkflowEdgeData extends Record<string, unknown> {
  branchName?: string;
  condition?: ConditionRule;
  isDefaultBranch?: boolean;
}

export type WorkflowFlowNode = Node<WorkflowNodeData, WorkflowNodeKind>;
export type WorkflowFlowEdge = Edge<WorkflowEdgeData>;

export const CATEGORY_OPTIONS = [
  { value: "HR", label: "人事考勤" },
  { value: "FINANCE", label: "财务报销" },
  { value: "GENERAL", label: "通用审批" },
  { value: "IT", label: "IT与权限" },
  { value: "LEGAL", label: "法务合同" }
] as const;

export const CATEGORY_META: Record<string, { label: string; tone: BadgeTone }> = {
  HR: { label: "人事考勤", tone: "primary" },
  FINANCE: { label: "财务报销", tone: "success" },
  GENERAL: { label: "通用审批", tone: "neutral" },
  IT: { label: "IT与权限", tone: "warning" },
  LEGAL: { label: "法务合同", tone: "danger" },
  LEAVE_REQUEST: { label: "请假申请", tone: "primary" },
  EXPENSE_REIMBURSE: { label: "费用报销", tone: "success" }
};

const WORKFLOW_CODE_LABELS: Record<string, string> = {
  LEAVE_REQUEST: "请假申请",
  EXPENSE_REIMBURSE: "费用报销",
  GENERAL_APPROVAL: "通用审批",
  DATA_PERMISSION_APPLY: "数据权限申请",
  PROCUREMENT_APPLY: "采购申请",
  CONTRACT_REVIEW: "合同评审",
  REIMBURSEMENT: "费用报销",
  GENERAL: "通用审批",
  HR: "人事考勤",
  FINANCE: "财务报销",
  IT: "IT与权限",
  LEGAL: "法务合同"
};

const WORKFLOW_NODE_LABELS: Record<string, string> = {
  START: "开始节点",
  STARTEVENT: "开始节点",
  START_EVENT: "开始节点",
  END: "结束节点",
  ENDEVENT: "结束节点",
  END_EVENT: "结束节点",
  APPROVER: "审批节点",
  USERTASK: "审批节点",
  USER_TASK: "审批节点",
  CONDITION: "条件网关",
  CONDITION_BRANCH: "条件网关",
  EXCLUSIVEGATEWAY: "条件网关",
  EXCLUSIVE_GATEWAY: "条件网关",
  CC: "抄送节点",
  SEQUENCEFLOW: "流转连线",
  SEQUENCE_FLOW: "流转连线"
};

export function localizeWorkflowCode(code?: string | null): string {
  if (!code) return "-";
  const key = code.trim().toUpperCase();
  return WORKFLOW_CODE_LABELS[key] ?? code;
}

export function localizeWorkflowNodeName(name?: string | null): string {
  if (!name) return "-";
  const key = name.trim().toUpperCase();
  return WORKFLOW_NODE_LABELS[key] ?? name;
}

export function getCategoryMeta(category?: string): { label: string; tone: BadgeTone } {
  if (!category) return { label: "常规业务", tone: "neutral" };
  const key = category.trim().toUpperCase();
  return CATEGORY_META[key] ?? { label: localizeWorkflowCode(category), tone: "neutral" };
}

export const INSTANCE_STATUS_OPTIONS = [
  { value: "ALL", label: "全部状态" },
  { value: "RUNNING", label: "流转中" },
  { value: "APPROVED", label: "已通过" },
  { value: "REJECTED", label: "已驳回" },
  { value: "CANCELLED", label: "已撤回" }
] as const;

export const DEFINITION_STATUS_OPTIONS = [
  { value: "PUBLISHED", label: "已发布 (启用)" },
  { value: "DRAFT", label: "草稿" },
  { value: "DISABLED", label: "已停用" }
] as const;

export const FIELD_TYPE_OPTIONS: Array<{ value: FormFieldConfig["fieldType"]; label: string }> = [
  { value: "TEXT", label: "单行文本 (TEXT)" },
  { value: "NUMBER", label: "数字 / 金额 (NUMBER)" },
  { value: "TEXTAREA", label: "多行文本 (TEXTAREA)" },
  { value: "SELECT", label: "下拉单选 (SELECT)" },
  { value: "DATE", label: "日期选择 (DATE)" }
];

export const OPERATOR_OPTIONS: Array<{ value: ConditionRule["operator"]; label: string }> = [
  { value: ">", label: "大于 (>)" },
  { value: ">=", label: "大于等于 (>=)" },
  { value: "<", label: "小于 (<)" },
  { value: "<=", label: "小于等于 (<=)" },
  { value: "==", label: "等于 (==)" },
  { value: "!=", label: "不等于 (!=)" },
  { value: "contains", label: "包含 (contains)" }
];

export const ICON_OPTIONS = [
  { value: "Document", label: "通用表单 (Document)" },
  { value: "Calendar", label: "考勤日程 (Calendar)" },
  { value: "Money", label: "财务报销 (Money)" },
  { value: "Key", label: "权限审批 (Key)" }
] as const;

export const COLOR_SWATCHES = [
  "#1677ff",
  "#059669",
  "#d97706",
  "#dc2626",
  "#7c3aed",
  "#0f766e",
  "#334155"
] as const;

export function getStatusMeta(status?: string): { label: string; tone: BadgeTone } {
  switch (status) {
    case "PENDING":
      return { label: "待处理", tone: "warning" };
    case "RUNNING":
      return { label: "流转中", tone: "primary" };
    case "APPROVED":
      return { label: "已通过", tone: "success" };
    case "COMPLETED":
    case "AGREED":
      return { label: "已办结", tone: "success" };
    case "REJECTED":
      return { label: "已驳回", tone: "danger" };
    case "CANCELLED":
    case "CANCELED":
      return { label: "已撤回", tone: "neutral" };
    case "ROLLBACK":
      return { label: "已退回", tone: "warning" };
    case "TRANSFERRED":
      return { label: "已转办", tone: "primary" };
    case "DELEGATED":
      return { label: "已委派", tone: "primary" };
    case "READ":
      return { label: "已查阅", tone: "success" };
    case "PUBLISHED":
      return { label: "已发布", tone: "success" };
    case "DRAFT":
      return { label: "草稿", tone: "warning" };
    case "DISABLED":
      return { label: "已停用", tone: "neutral" };
    default:
      return { label: status || "未知", tone: "neutral" };
  }
}

export function getActionMeta(action?: string): { label: string; tone: BadgeTone } {
  switch (action) {
    case "SUBMIT":
      return { label: "发起申请", tone: "primary" };
    case "AGREE":
      return { label: "审批同意", tone: "success" };
    case "REJECT":
      return { label: "驳回申请", tone: "danger" };
    case "TRANSFER":
      return { label: "转办他人", tone: "primary" };
    case "DELEGATE":
      return { label: "委派代审", tone: "primary" };
    case "DELEGATE_RESOLVE":
      return { label: "完成代审", tone: "success" };
    case "ADD_SIGN":
      return { label: "加签会签", tone: "primary" };
    case "ROLLBACK_PREVIOUS":
    case "ROLLBACK_INITIATOR":
    case "ROLLBACK_TARGET":
      return { label: "退回重审", tone: "warning" };
    case "URGE":
      return { label: "加急催办", tone: "warning" };
    case "CANCEL":
      return { label: "撤回单据", tone: "neutral" };
    case "READ":
      return { label: "抄送已阅", tone: "success" };
    case "END":
      return { label: "流程办结", tone: "success" };
    default:
      return { label: action || "流转记录", tone: "neutral" };
  }
}

// ----------------------------------------------------------------------------
// Safe Parsers & Default Factories
// ----------------------------------------------------------------------------

export function createDefaultFormFields(): FormFieldConfig[] {
  return [
    {
      fieldCode: "reason",
      fieldName: "申请事由",
      fieldType: "TEXT",
      required: true,
      placeholder: "请输入申请事由摘要"
    },
    {
      fieldCode: "detail",
      fieldName: "详细说明",
      fieldType: "TEXTAREA",
      required: false,
      placeholder: "补充背景、依据及附件说明"
    }
  ];
}

export function createDefaultFlowTree(): FlowNodeConfig {
  return {
    id: "root",
    type: "START",
    name: "发起人",
    next: {
      id: "approver_dept_leader",
      type: "APPROVER",
      name: "部门主管审批",
      assigneeType: "DEPT_LEADER",
      assigneeValue: "",
      approvalMode: "ANY",
      next: {
        id: "end",
        type: "END",
        name: "流程办结"
      }
    }
  };
}

export function parseFormSchema(raw?: string): FormFieldConfig[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
      .map((item, idx) => {
        const rawType = String(item.fieldType || "TEXT").toUpperCase();
        const fieldType: FormFieldConfig["fieldType"] =
          rawType === "TEXTAREA" || rawType === "NUMBER" || rawType === "SELECT" || rawType === "DATE"
            ? rawType
            : "TEXT";
        const options = Array.isArray(item.options)
          ? item.options.map((o) => String(o)).filter((o) => o.trim().length > 0)
          : undefined;
        return {
          fieldCode: String(item.fieldCode || `field_${idx + 1}`),
          fieldName: String(item.fieldName || `字段 ${idx + 1}`),
          fieldType,
          required: Boolean(item.required),
          placeholder: item.placeholder !== undefined ? String(item.placeholder) : undefined,
          options,
          defaultValue: item.defaultValue
        };
      });
  } catch {
    return [];
  }
}

/**
 * Parses backend `flowNodesJson` into a normalized `FlowNodeConfig` tree.
 * Supports both the standard backend linked tree object and an array of nodes.
 */
export function parseFlowNodes(raw?: string): FlowNodeConfig {
  if (!raw || !raw.trim()) return createDefaultFlowTree();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const list = parsed.filter(
        (item): item is FlowNodeConfig => Boolean(item) && typeof item === "object" && "type" in item
      );
      if (list.length === 0) return createDefaultFlowTree();
      let head: FlowNodeConfig | undefined;
      for (let i = list.length - 1; i >= 0; i--) {
        const cur = { ...list[i] };
        if (head && cur.type !== "END" && !cur.next) {
          cur.next = head;
        }
        head = cur;
      }
      if (!head) return createDefaultFlowTree();
      if (head.type !== "START") {
        return { id: "root", type: "START", name: "发起人", next: head };
      }
      return head;
    }
    if (parsed && typeof parsed === "object" && "type" in parsed) {
      return parsed as FlowNodeConfig;
    }
    return createDefaultFlowTree();
  } catch {
    return createDefaultFlowTree();
  }
}

// ----------------------------------------------------------------------------
// Helpers for Edge Labels & Node IDs
// ----------------------------------------------------------------------------

let idCounter = 1;
export function createUniqueNodeId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

export function formatConditionEdgeLabel(data?: WorkflowEdgeData): string | undefined {
  if (!data) return undefined;
  if (data.isDefaultBranch) {
    return data.branchName ? `${data.branchName} (默认)` : "默认分支";
  }
  if (data.condition && data.condition.field) {
    const expr = `${data.condition.field} ${data.condition.operator} ${String(data.condition.value ?? "")}`;
    return data.branchName ? `${data.branchName}: ${expr}` : expr;
  }
  return data.branchName || undefined;
}

export function buildStyledEdge(
  source: string,
  target: string,
  data?: WorkflowEdgeData,
  edgeId?: string
): WorkflowFlowEdge {
  const label = formatConditionEdgeLabel(data);
  const isDefault = Boolean(data?.isDefaultBranch);
  return {
    id: edgeId || `e_${source}_${target}_${createUniqueNodeId("edge")}`,
    source,
    target,
    type: "smoothstep",
    animated: true,
    label,
    labelStyle: label
      ? {
          fontSize: 11,
          fontWeight: 600,
          fill: isDefault ? "var(--text-secondary)" : "var(--brand-text)"
        }
      : undefined,
    labelBgStyle: label
      ? {
          fill: "var(--surface)",
          fillOpacity: 0.96,
          stroke: isDefault ? "var(--border)" : "var(--brand-border)",
          strokeWidth: 1
        }
      : undefined,
    labelBgPadding: [6, 3],
    labelBgBorderRadius: 6,
    style: {
      stroke: isDefault ? "var(--text-muted)" : "var(--brand)",
      strokeWidth: 1.75
    },
    markerEnd: {
      type: MarkerType.ArrowClosed,
      width: 16,
      height: 16,
      color: isDefault ? "var(--text-muted)" : "var(--brand)"
    },
    data
  };
}

// ----------------------------------------------------------------------------
// Deterministic Hierarchical DAG Auto-Layout Engine (Top -> Bottom)
// ----------------------------------------------------------------------------

const NODE_WIDTH = 248;
const H_GAP = 120;
const V_GAP = 140;

export function autoLayoutGraph(
  nodes: WorkflowFlowNode[],
  edges: WorkflowFlowEdge[]
): WorkflowFlowNode[] {
  if (nodes.length === 0) return nodes;

  const nodeMap = new Map<string, WorkflowFlowNode>();
  const outgoing = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const n of nodes) {
    nodeMap.set(n.id, n);
    outgoing.set(n.id, []);
    inDegree.set(n.id, 0);
  }

  for (const e of edges) {
    if (!nodeMap.has(e.source) || !nodeMap.has(e.target)) continue;
    outgoing.get(e.source)?.push(e.target);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }

  // Assign longest-path topological layer from START / roots
  const layerMap = new Map<string, number>();
  const startNode = nodes.find((n) => n.data.kind === "START");
  const roots = startNode
    ? [startNode.id, ...nodes.filter((n) => n.id !== startNode.id && (inDegree.get(n.id) ?? 0) === 0).map((n) => n.id)]
    : nodes.filter((n) => (inDegree.get(n.id) ?? 0) === 0).map((n) => n.id);

  if (roots.length === 0) {
    roots.push(nodes[0].id);
  }

  const queue: string[] = [];
  for (const r of roots) {
    layerMap.set(r, 0);
    queue.push(r);
  }

  // Guard against accidental cycles in user-connected graphs
  let iterations = 0;
  const maxIterations = Math.max(50, nodes.length * nodes.length * 2);

  while (queue.length > 0 && iterations < maxIterations) {
    iterations += 1;
    const currentId = queue.shift();
    if (!currentId) break;
    const currentLayer = layerMap.get(currentId) ?? 0;
    const children = outgoing.get(currentId) ?? [];

    for (const childId of children) {
      const existing = layerMap.get(childId);
      const nextLayer = currentLayer + 1;
      if (existing === undefined || (nextLayer > existing && nextLayer <= nodes.length)) {
        layerMap.set(childId, nextLayer);
        queue.push(childId);
      }
    }
  }

  // Push END nodes to the bottom-most layer
  let maxLayer = 0;
  for (const n of nodes) {
    if (n.data.kind !== "END") {
      const l = layerMap.get(n.id) ?? 0;
      if (l > maxLayer) maxLayer = l;
    }
  }
  for (const n of nodes) {
    if (!layerMap.has(n.id)) {
      layerMap.set(n.id, maxLayer + 1);
    }
    if (n.data.kind === "END") {
      const cur = layerMap.get(n.id) ?? maxLayer + 1;
      layerMap.set(n.id, Math.max(cur, maxLayer + 1));
    }
  }

  // Group nodes by layer
  const layers = new Map<number, WorkflowFlowNode[]>();
  for (const n of nodes) {
    const l = layerMap.get(n.id) ?? 0;
    const bucket = layers.get(l) ?? [];
    bucket.push(n);
    layers.set(l, bucket);
  }

  // Position nodes symmetrically around X = 380
  const centerX = 380;
  const positioned = new Map<string, { x: number; y: number }>();

  const sortedLayerIndices = Array.from(layers.keys()).sort((a, b) => a - b);
  for (const layerIdx of sortedLayerIndices) {
    const row = layers.get(layerIdx) ?? [];
    const totalWidth = row.length * NODE_WIDTH + Math.max(0, row.length - 1) * H_GAP;
    const startX = centerX - totalWidth / 2;
    const y = 40 + layerIdx * V_GAP;

    row.forEach((node, idx) => {
      positioned.set(node.id, {
        x: Math.round(startX + idx * (NODE_WIDTH + H_GAP)),
        y
      });
    });
  }

  return nodes.map((n) => ({
    ...n,
    position: positioned.get(n.id) ?? n.position
  }));
}

// ----------------------------------------------------------------------------
// Bidirectional Conversion: FlowNodeConfig Tree <-> React Flow Graph
// ----------------------------------------------------------------------------

function backendTypeToKind(type: FlowNodeConfig["type"]): WorkflowNodeKind {
  if (type === "CONDITION_BRANCH") return "CONDITION";
  return type;
}

export function flowTreeToGraph(root: FlowNodeConfig): {
  nodes: WorkflowFlowNode[];
  edges: WorkflowFlowEdge[];
} {
  const nodes: WorkflowFlowNode[] = [];
  const edges: WorkflowFlowEdge[] = [];
  const addedNodes = new Set<string>();
  const addedEdgePairs = new Set<string>();

  function ensureNode(cfg: FlowNodeConfig): string {
    const kind = backendTypeToKind(cfg.type);
    const normalizedId =
      kind === "END" ? "end" : cfg.id && cfg.id.trim() ? cfg.id.trim() : createUniqueNodeId(kind.toLowerCase());

    if (!addedNodes.has(normalizedId)) {
      addedNodes.add(normalizedId);
      nodes.push({
        id: normalizedId,
        type: kind,
        position: { x: 0, y: 0 },
        data: {
          kind,
          label: cfg.name || (kind === "START" ? "发起人" : kind === "END" ? "流程办结" : "审批节点"),
          assigneeType: cfg.assigneeType,
          assigneeValue: cfg.assigneeValue,
          assigneeTitle: cfg.assigneeTitle,
          approvalMode: cfg.approvalMode ?? (kind === "APPROVER" ? "ANY" : undefined),
          branchCount: kind === "CONDITION" ? cfg.branches?.length ?? 0 : undefined
        }
      });
    }
    return normalizedId;
  }

  function link(sourceId: string, targetId: string, edgeData?: WorkflowEdgeData) {
    const sig = `${sourceId}->${targetId}:${edgeData?.branchName ?? ""}`;
    if (addedEdgePairs.has(sig)) return;
    addedEdgePairs.add(sig);
    edges.push(buildStyledEdge(sourceId, targetId, edgeData));
  }

  const visitedSubtrees = new Set<string>();

  function walk(cfg: FlowNodeConfig | undefined): string | null {
    if (!cfg) return null;
    const nodeId = ensureNode(cfg);
    if (visitedSubtrees.has(nodeId)) {
      return nodeId;
    }
    visitedSubtrees.add(nodeId);

    if (cfg.type === "END") {
      return nodeId;
    }

    if (cfg.type === "CONDITION_BRANCH") {
      const branches = cfg.branches ?? [];
      if (branches.length === 0 && cfg.next) {
        const nextId = walk(cfg.next);
        if (nextId) link(nodeId, nextId, { branchName: "默认分支", isDefaultBranch: true });
      } else {
        branches.forEach((branch, index) => {
          const targetCfg = branch.next ?? cfg.next ?? { id: "end", type: "END" as const, name: "流程办结" };
          const targetId = walk(targetCfg);
          if (targetId) {
            const cond = branch.condition && branch.condition.field ? { ...branch.condition } : undefined;
            const isDefault = !cond;
            link(nodeId, targetId, {
              branchName: branch.name || `分支 ${index + 1}`,
              condition: cond,
              isDefaultBranch: isDefault
            });
          }
        });
      }
      return nodeId;
    }

    if (cfg.next) {
      const nextId = walk(cfg.next);
      if (nextId) {
        link(nodeId, nextId);
      }
    } else {
      // Ensure terminal node links to END
      const endId = ensureNode({ id: "end", type: "END", name: "流程办结" });
      link(nodeId, endId);
    }

    return nodeId;
  }

  walk(root);

  if (!nodes.some((n) => n.data.kind === "END")) {
    const endId = ensureNode({ id: "end", type: "END", name: "流程办结" });
    if (nodes.length > 1) {
      const lastNonEnd = nodes[nodes.length - 2];
      link(lastNonEnd.id, endId);
    }
  }

  return {
    nodes: autoLayoutGraph(nodes, edges),
    edges
  };
}

function normalizeConditionValue(value: unknown): unknown {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed !== "" && !Number.isNaN(Number(trimmed))) {
      return Number(trimmed);
    }
    return trimmed;
  }
  return value;
}

export function graphToFlowTree(
  nodes: WorkflowFlowNode[],
  edges: WorkflowFlowEdge[]
): FlowNodeConfig {
  const nodeMap = new Map<string, WorkflowFlowNode>(nodes.map((n) => [n.id, n]));
  const outgoingEdges = new Map<string, WorkflowFlowEdge[]>();
  for (const e of edges) {
    const list = outgoingEdges.get(e.source) ?? [];
    list.push(e);
    outgoingEdges.set(e.source, list);
  }

  const startNode = nodes.find((n) => n.data.kind === "START") ?? nodes[0];
  if (!startNode) {
    return createDefaultFlowTree();
  }

  function buildNode(nodeId: string, pathVisited: Set<string>): FlowNodeConfig {
    const node = nodeMap.get(nodeId);
    if (!node || pathVisited.has(nodeId)) {
      return { id: "end", type: "END", name: "流程办结" };
    }

    const kind = node.data.kind;
    if (kind === "END") {
      return {
        id: "end",
        type: "END",
        name: node.data.label || "流程办结"
      };
    }

    const nextPathVisited = new Set(pathVisited);
    nextPathVisited.add(nodeId);
    const out = outgoingEdges.get(nodeId) ?? [];

    if (kind === "CONDITION") {
      // Put conditional branches before default fallback branches so backend WorkflowEngine evaluates rules first
      const sortedEdges = [...out].sort((a, b) => {
        const aDefault = a.data?.isDefaultBranch || !a.data?.condition?.field ? 1 : 0;
        const bDefault = b.data?.isDefaultBranch || !b.data?.condition?.field ? 1 : 0;
        return aDefault - bDefault;
      });

      const branches: ConditionBranch[] = sortedEdges.map((edge, idx) => {
        const isDefault = Boolean(edge.data?.isDefaultBranch) || !edge.data?.condition?.field;
        const condition: ConditionRule | undefined =
          !isDefault && edge.data?.condition
            ? {
                field: edge.data.condition.field,
                operator: edge.data.condition.operator,
                value: normalizeConditionValue(edge.data.condition.value)
              }
            : undefined;
        return {
          name: edge.data?.branchName || (isDefault ? "默认分支" : `分支条件 ${idx + 1}`),
          condition,
          next: buildNode(edge.target, nextPathVisited)
        };
      });

      return {
        id: node.id,
        type: "CONDITION_BRANCH",
        name: node.data.label || "条件分支",
        branches:
          branches.length > 0
            ? branches
            : [
                {
                  name: "默认分支",
                  next: { id: "end", type: "END", name: "流程办结" }
                }
              ]
      };
    }

    const nextEdge = out[0];
    const nextConfig: FlowNodeConfig = nextEdge
      ? buildNode(nextEdge.target, nextPathVisited)
      : { id: "end", type: "END", name: "流程办结" };

    if (kind === "START") {
      return {
        id: "root",
        type: "START",
        name: node.data.label || "发起人",
        next: nextConfig
      };
    }

    if (kind === "CC") {
      return {
        id: node.id,
        type: "CC",
        name: node.data.label || "抄送节点",
        assigneeType: node.data.assigneeType ?? "DEPT_LEADER",
        assigneeValue: node.data.assigneeValue ?? "",
        assigneeTitle: node.data.assigneeTitle,
        next: nextConfig
      };
    }

    // APPROVER
    return {
      id: node.id,
      type: "APPROVER",
      name: node.data.label || "审批节点",
      assigneeType: node.data.assigneeType ?? "DEPT_LEADER",
      assigneeValue: node.data.assigneeValue ?? "",
      assigneeTitle: node.data.assigneeTitle,
      approvalMode: node.data.approvalMode ?? "ANY",
      next: nextConfig
    };
  }

  return buildNode(startNode.id, new Set<string>());
}

// ----------------------------------------------------------------------------
// Validation & BPMN Preview Generator
// ----------------------------------------------------------------------------

export function validateWorkflowGraph(
  nodes: WorkflowFlowNode[],
  edges: WorkflowFlowEdge[],
  formFields: FormFieldConfig[]
): string | null {
  const startNodes = nodes.filter((n) => n.data.kind === "START");
  if (startNodes.length !== 1) {
    return "流程图必须包含且仅包含一个【发起人】开始节点";
  }
  const endNodes = nodes.filter((n) => n.data.kind === "END");
  if (endNodes.length === 0) {
    return "流程图必须包含【流程办结】结束节点";
  }

  for (const node of nodes) {
    if (!node.data.label.trim()) {
      return "存在未命名的流程节点，请补充节点名称";
    }
    if (node.data.kind === "APPROVER" || node.data.kind === "CC") {
      const aType = node.data.assigneeType ?? "DEPT_LEADER";
      if ((aType === "ROLE" || aType === "USER") && !node.data.assigneeValue?.trim()) {
        return `节点「${node.data.label}」已设为指定${aType === "ROLE" ? "角色" : "成员"}，请先选择办理对象`;
      }
    }
    if (node.data.kind === "CONDITION") {
      const outEdges = edges.filter((e) => e.source === node.id);
      if (outEdges.length === 0) {
        return `条件分支节点「${node.data.label}」至少需要连接一条分支路径`;
      }
    }
  }

  const seenCodes = new Set<string>();
  for (const field of formFields) {
    const code = field.fieldCode.trim();
    if (!code || !field.fieldName.trim()) {
      return "动态表单存在字段标识或显示标题为空的配置项";
    }
    if (seenCodes.has(code)) {
      return `动态表单存在重复字段标识「${code}」，请修改为唯一键`;
    }
    seenCodes.add(code);
  }

  return null;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function generatePreviewBpmnXml(
  processCode: string,
  processName: string,
  description: string,
  nodes: WorkflowFlowNode[],
  edges: WorkflowFlowEdge[]
): string {
  const safeCode = escapeXml(processCode.trim() || "WF_PROCESS");
  const safeName = escapeXml(processName.trim() || "企业审批流程");
  const safeDesc = escapeXml(description.trim() || "Flowable 7.0 标准 BPMN 2.0 业务审批流程");

  const elements: string[] = [];
  for (const n of nodes) {
    const id = escapeXml(n.id);
    const label = escapeXml(n.data.label || n.id);
    if (n.data.kind === "START") {
      elements.push(`    <startEvent id="${id}" name="${label}" />`);
    } else if (n.data.kind === "END") {
      elements.push(`    <endEvent id="${id}" name="${label}" />`);
    } else if (n.data.kind === "CONDITION") {
      elements.push(`    <exclusiveGateway id="${id}" name="${label}" />`);
    } else if (n.data.kind === "CC") {
      elements.push(`    <manualTask id="${id}" name="抄送: ${label}" />`);
    } else {
      const aType = n.data.assigneeType ?? "DEPT_LEADER";
      const attr =
        aType === "ROLE"
          ? `flowable:candidateGroups="ROLE_${escapeXml(n.data.assigneeValue || "APPROVER")}"`
          : aType === "USER"
            ? `flowable:assignee="${escapeXml(n.data.assigneeValue || "${initiator}")}"`
            : `flowable:assignee="\${initiatorDeptLeader}"`;
      elements.push(`    <userTask id="${id}" name="${label}" ${attr} />`);
    }
  }

  edges.forEach((e, idx) => {
    const flowId = `flow_${idx + 1}`;
    const src = escapeXml(e.source);
    const tgt = escapeXml(e.target);
    const cond = !e.data?.isDefaultBranch ? e.data?.condition : undefined;
    if (cond && cond.field) {
      const op = cond.operator === "contains" ? "==" : cond.operator;
      const valStr = String(cond.value ?? "");
      const expr =
        op === ">" || op === ">=" || op === "<" || op === "<="
          ? `\${${cond.field} ${op} ${valStr || "0"}}`
          : `\${${cond.field} ${op} '${valStr}'}`;
      elements.push(
        `    <sequenceFlow id="${flowId}" sourceRef="${src}" targetRef="${tgt}">\n` +
          `      <conditionExpression xsi:type="tFormalExpression"><![CDATA[${expr}]]></conditionExpression>\n` +
          `    </sequenceFlow>`
      );
    } else {
      elements.push(`    <sequenceFlow id="${flowId}" sourceRef="${src}" targetRef="${tgt}" />`);
    }
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
             xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
             xmlns:flowable="http://flowable.org/bpmn"
             targetNamespace="http://www.flowable.org/processdef">
  <process id="${safeCode}" name="${safeName}" isExecutable="true">
    <documentation>${safeDesc}</documentation>
${elements.join("\n")}
  </process>
</definitions>`;
}
