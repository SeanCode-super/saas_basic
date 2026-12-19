import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  Eye,
  FileCode2,
  Play,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  Workflow,
  X
} from "lucide-react";
import { toast } from "sonner";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import {
  cancelWorkflowInstance,
  checkWorkflowHealth,
  deleteWorkflowDefinition,
  fetchCcTasks,
  fetchMyCompletedTasks,
  fetchMyPendingTasks,
  fetchWorkflowBpmnXml,
  fetchWorkflowDefinitions,
  fetchWorkflowInstances,
  handleWorkflowTask,
  toggleWorkflowDefinitionStatus,
  urgeWorkflowInstance,
  type ProcessDefinitionRow,
  type ProcessInstanceRow,
  type WorkflowTaskRow
} from "@saas-basics/core-sdk/api/workflow";
import { formatDateTime } from "@saas-basics/shared-domain";
import {
  Button,
  ConfirmDialog,
  ControlSurface,
  InlineAlert,
  KpiStrip,
  ModalDialog,
  ProDataTable,
  SegmentedTabs,
  Select,
  Skeleton,
  StatusBadge,
  Switch,
  Textarea,
  type KpiItem,
  type ProDataTableProps
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import { WorkflowApplyModal } from "./WorkflowApplyModal";
import { WorkflowDesignerDrawer } from "./WorkflowDesignerDrawer";
import { WorkflowInstanceDrawer } from "./WorkflowInstanceDrawer";
import {
  CATEGORY_OPTIONS,
  getCategoryMeta,
  getStatusMeta,
  INSTANCE_STATUS_OPTIONS,
  localizeWorkflowCode,
  localizeWorkflowNodeName
} from "./workflowGraph";

type MainTab = "pending" | "instances" | "cc" | "definitions";
type CcSubTab = "cc" | "completed";

interface QuickTaskDialogState {
  task: WorkflowTaskRow;
  action: "AGREE" | "REJECT";
}

interface InstanceActionDialogState {
  instance: ProcessInstanceRow;
  mode: "URGE" | "CANCEL";
}

const CP1252_REVERSE: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86,
  0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c,
  0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95,
  0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
  0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f
};

/** Repairs legacy double-encoded CP1252/UTF-8 mojibake (e.g. "é€šç”¨...") in seeded workflow process names. */
function repairMojibake(input?: string | null): string {
  if (!input) return "";
  if (!/[ÃÂäåæçèéêëìíîïðñòóôõöøùúûü€š•”’‘]/.test(input)) return input;
  try {
    const rawBytes: number[] = [];
    for (const ch of input) {
      const code = ch.charCodeAt(0);
      if (code <= 0xff) {
        rawBytes.push(code);
      } else if (CP1252_REVERSE[code] !== undefined) {
        rawBytes.push(CP1252_REVERSE[code]);
      } else {
        return input;
      }
    }
    const decoded = new TextDecoder("utf-8", { fatal: false }).decode(new Uint8Array(rawBytes));
    const cleaned = decoded.replace(/\uFFFD/g, "");
    return /[\u4e00-\u9fff]{2,}/.test(cleaned) ? cleaned : input;
  } catch {
    return input;
  }
}

export default function WorkflowView() {
  const qc = useQueryClient();
  const currentUser = useAuthStore((s) => s.currentUser);
  const canWriteDef = useAuthStore((s) => s.hasPermission("workflow:definition:write"));
  const canWriteInstance = useAuthStore((s) => s.hasPermission("workflow:instance:write"));
  const canWriteTask = useAuthStore((s) => s.hasPermission("workflow:task:write"));
  const currentUserId = Number(currentUser?.userId ?? 0);

  const [activeTab, setActiveTab] = useState<MainTab>("pending");
  const [ccSubTab, setCcSubTab] = useState<CcSubTab>("cc");

  // Filter states
  const [pendingKeyword, setPendingKeyword] = useState("");
  const [instanceKeyword, setInstanceKeyword] = useState("");
  const [instanceStatus, setInstanceStatus] = useState("ALL");
  const [onlyMine, setOnlyMine] = useState(false);
  const [ccKeyword, setCcKeyword] = useState("");
  const [defKeyword, setDefKeyword] = useState("");
  const [defCategory, setDefCategory] = useState("ALL");

  // Drawers & Modals
  const [designerOpen, setDesignerOpen] = useState(false);
  const [editingDef, setEditingDef] = useState<ProcessDefinitionRow | null>(null);

  const [applyOpen, setApplyOpen] = useState(false);
  const [applyDef, setApplyDef] = useState<ProcessDefinitionRow | null>(null);

  const [detailInstanceId, setDetailInstanceId] = useState<number | null>(null);
  const [searchParams] = useSearchParams();
  const instanceIdParam = searchParams.get("instanceId");

  useEffect(() => {
    if (!instanceIdParam) return;
    const parsed = Number(instanceIdParam);
    if (Number.isFinite(parsed) && parsed > 0) {
      setDetailInstanceId(parsed);
    }
  }, [instanceIdParam]);

  const [quickTaskDialog, setQuickTaskDialog] = useState<QuickTaskDialogState | null>(null);
  const [quickComment, setQuickComment] = useState("");

  const [instanceActionDialog, setInstanceActionDialog] = useState<InstanceActionDialogState | null>(null);
  const [instanceActionComment, setInstanceActionComment] = useState("");

  const [deletingDef, setDeletingDef] = useState<ProcessDefinitionRow | null>(null);
  const [bpmnViewingDef, setBpmnViewingDef] = useState<ProcessDefinitionRow | null>(null);

  // --------------------------------------------------------------------------
  // Queries (100% TanStack Query)
  // --------------------------------------------------------------------------

  const healthQuery = useQuery({
    queryKey: ["workflow", "health"],
    queryFn: checkWorkflowHealth,
    refetchInterval: 30_000,
    retry: false
  });

  const pendingQuery = useQuery({
    queryKey: queryKeys.workflow.tasks({ scope: "pending" }),
    queryFn: fetchMyPendingTasks
  });

  const completedQuery = useQuery({
    queryKey: queryKeys.workflow.tasks({ scope: "completed" }),
    queryFn: fetchMyCompletedTasks
  });

  const ccQuery = useQuery({
    queryKey: queryKeys.workflow.tasks({ scope: "cc" }),
    queryFn: fetchCcTasks
  });

  const instancesQuery = useQuery({
    queryKey: queryKeys.workflow.instances({
      status: instanceStatus,
      onlyMine
    }),
    queryFn: () =>
      fetchWorkflowInstances({
        status: instanceStatus === "ALL" ? undefined : instanceStatus,
        onlyMine: onlyMine || undefined
      })
  });

  const definitionsQuery = useQuery({
    queryKey: queryKeys.workflow.definitions({}),
    queryFn: () => fetchWorkflowDefinitions()
  });

  const bpmnXmlQuery = useQuery({
    queryKey: ["workflow", "bpmn-xml", bpmnViewingDef?.id],
    queryFn: () => fetchWorkflowBpmnXml(bpmnViewingDef!.id),
    enabled: Boolean(bpmnViewingDef?.id)
  });

  const pendingTasks = useMemo(() => pendingQuery.data ?? [], [pendingQuery.data]);
  const completedTasks = useMemo(() => completedQuery.data ?? [], [completedQuery.data]);
  const ccTasks = useMemo(() => ccQuery.data ?? [], [ccQuery.data]);
  const instances = useMemo(() => instancesQuery.data ?? [], [instancesQuery.data]);
  const definitions = useMemo(() => definitionsQuery.data ?? [], [definitionsQuery.data]);

  const engineUp = healthQuery.data?.status === "UP";
  const engineOffline =
    healthQuery.isError || (healthQuery.data !== undefined && healthQuery.data.status !== "UP");

  // --------------------------------------------------------------------------
  // Client-side Keyword Filtering (Instant Zero-Latency Filtering)
  // --------------------------------------------------------------------------

  const filteredPending = useMemo(() => {
    const kw = pendingKeyword.trim().toLowerCase();
    if (!kw) return pendingTasks;
    return pendingTasks.filter(
      (t) =>
        t.instanceNo.toLowerCase().includes(kw) ||
        t.instanceTitle.toLowerCase().includes(kw) ||
        t.initiatorName.toLowerCase().includes(kw) ||
        t.nodeName.toLowerCase().includes(kw)
    );
  }, [pendingTasks, pendingKeyword]);

  const filteredInstances = useMemo(() => {
    const kw = instanceKeyword.trim().toLowerCase();
    if (!kw) return instances;
    return instances.filter(
      (item) =>
        item.instanceNo.toLowerCase().includes(kw) ||
        item.title.toLowerCase().includes(kw) ||
        item.processName.toLowerCase().includes(kw) ||
        item.initiatorName.toLowerCase().includes(kw)
    );
  }, [instances, instanceKeyword]);

  const filteredCc = useMemo(() => {
    const kw = ccKeyword.trim().toLowerCase();
    if (!kw) return ccTasks;
    return ccTasks.filter(
      (t) =>
        t.instanceNo.toLowerCase().includes(kw) ||
        t.instanceTitle.toLowerCase().includes(kw) ||
        t.initiatorName.toLowerCase().includes(kw)
    );
  }, [ccTasks, ccKeyword]);

  const filteredCompleted = useMemo(() => {
    const kw = ccKeyword.trim().toLowerCase();
    if (!kw) return completedTasks;
    return completedTasks.filter(
      (t) =>
        t.instanceNo.toLowerCase().includes(kw) ||
        t.instanceTitle.toLowerCase().includes(kw) ||
        t.initiatorName.toLowerCase().includes(kw) ||
        t.nodeName.toLowerCase().includes(kw)
    );
  }, [completedTasks, ccKeyword]);

  const filteredDefinitions = useMemo(() => {
    const kw = defKeyword.trim().toLowerCase();
    return definitions.filter((d) => {
      if (defCategory !== "ALL" && d.category !== defCategory) return false;
      if (!kw) return true;
      return (
        d.processName.toLowerCase().includes(kw) ||
        d.processCode.toLowerCase().includes(kw) ||
        (d.description || "").toLowerCase().includes(kw)
      );
    });
  }, [definitions, defCategory, defKeyword]);

  // --------------------------------------------------------------------------
  // Mutations
  // --------------------------------------------------------------------------

  const handleTaskMutation = useMutation({
    mutationFn: ({
      taskId,
      action,
      comment
    }: {
      taskId: number;
      action: "AGREE" | "REJECT" | "READ";
      comment?: string;
    }) => handleWorkflowTask(taskId, { action, comment }),
    onSuccess: (_data, vars) => {
      if (vars.action === "AGREE") toast.success("已审批同意");
      else if (vars.action === "REJECT") toast.warning("已驳回该审批申请");
      else toast.success("已标记抄送为已阅");
      setQuickTaskDialog(null);
      setQuickComment("");
      void qc.invalidateQueries({ queryKey: queryKeys.workflow.all });
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, "处理审批任务失败"));
    }
  });

  const urgeMutation = useMutation({
    mutationFn: ({ id, comment }: { id: number; comment?: string }) =>
      urgeWorkflowInstance(id, comment),
    onSuccess: () => {
      toast.success("催办提醒已发送至当前审批人");
      setInstanceActionDialog(null);
      setInstanceActionComment("");
      void qc.invalidateQueries({ queryKey: queryKeys.workflow.all });
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, "催办失败"));
    }
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason?: string }) =>
      cancelWorkflowInstance(id, reason),
    onSuccess: () => {
      toast.success("流程实例已撤回");
      setInstanceActionDialog(null);
      setInstanceActionComment("");
      void qc.invalidateQueries({ queryKey: queryKeys.workflow.all });
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, "撤回流程实例失败"));
    }
  });

  const toggleDefMutation = useMutation({
    mutationFn: (def: ProcessDefinitionRow) => toggleWorkflowDefinitionStatus(def.id),
    onSuccess: (updated) => {
      toast.success(
        updated.status === "PUBLISHED"
          ? `已启用流程模板「${updated.processName}」`
          : `已停用流程模板「${updated.processName}」`
      );
      void qc.invalidateQueries({ queryKey: queryKeys.workflow.all });
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, "切换流程模板状态失败"));
    }
  });

  const deleteDefMutation = useMutation({
    mutationFn: (id: number) => deleteWorkflowDefinition(id),
    onSuccess: () => {
      toast.success("流程模板已删除");
      setDeletingDef(null);
      void qc.invalidateQueries({ queryKey: queryKeys.workflow.all });
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, "删除流程模板失败"));
    }
  });

  // --------------------------------------------------------------------------
  // KPI Strip Metrics
  // --------------------------------------------------------------------------

  const kpiItems = useMemo<KpiItem[]>(() => {
    const runningCount = instances.filter((i) => i.status === "RUNNING").length;
    const publishedCount = definitions.filter((d) => d.status === "PUBLISHED").length;
    const unreadCcCount = ccTasks.filter((c) => c.status === "PENDING").length;
    return [
      {
        label: "我的待办任务",
        value: pendingTasks.length,
        tone: pendingTasks.length > 0 ? "warning" : "default",
        hint: pendingTasks.length > 0 ? "需及时审核流转" : "全部待办已清零"
      },
      {
        label: "流转中实例",
        value: runningCount,
        tone: "brand",
        hint: `共 ${instances.length} 条流程记录`
      },
      {
        label: "已发布模板",
        value: publishedCount,
        tone: "success",
        hint: `模板总数 ${definitions.length} 套`
      },
      {
        label: "抄送与已办",
        value: ccTasks.length + completedTasks.length,
        tone: "default",
        hint: `抄送 ${ccTasks.length}（未阅 ${unreadCcCount}）· 已办 ${completedTasks.length}`
      }
    ];
  }, [pendingTasks.length, instances, definitions, ccTasks, completedTasks.length]);

  // --------------------------------------------------------------------------
  // Helpers
  // --------------------------------------------------------------------------

  const handleRefreshAll = () => {
    void qc.invalidateQueries({ queryKey: queryKeys.workflow.all });
    void healthQuery.refetch();
  };

  const handleManualProbe = async () => {
    const res = await healthQuery.refetch();
    if (res.data?.status === "UP") {
      toast.success("工作流引擎已恢复在线");
      void qc.invalidateQueries({ queryKey: queryKeys.workflow.all });
    } else {
      toast.warning("工作流独立引擎暂未就绪，请稍后重试");
    }
  };

  const openQuickDialog = (task: WorkflowTaskRow, action: "AGREE" | "REJECT") => {
    setQuickTaskDialog({ task, action });
    setQuickComment(action === "AGREE" ? "同意，符合办理规范。" : "");
  };

  const openInstanceAction = (instance: ProcessInstanceRow, mode: "URGE" | "CANCEL") => {
    setInstanceActionDialog({ instance, mode });
    setInstanceActionComment(
      mode === "URGE" ? "业务推进需要，请各位审批人优先核准，谢谢。" : ""
    );
  };

  const copyViewedBpmn = async () => {
    if (!bpmnXmlQuery.data) return;
    try {
      await navigator.clipboard.writeText(bpmnXmlQuery.data);
      toast.success("BPMN 2.0 XML 已复制至剪贴板");
    } catch {
      toast.error("复制失败");
    }
  };

  const downloadViewedBpmn = () => {
    if (!bpmnXmlQuery.data || !bpmnViewingDef) return;
    const blob = new Blob([bpmnXmlQuery.data], { type: "application/xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${bpmnViewingDef.processCode}.bpmn20.xml`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`已导出「${bpmnViewingDef.processName}」BPMN 2.0 规范文件`);
  };

  // --------------------------------------------------------------------------
  // Compact Zero-Overflow Table Column Definitions
  // --------------------------------------------------------------------------

  const pendingColumns = useMemo<ProDataTableProps<WorkflowTaskRow>["columns"]>(
    () => [
      {
        accessorKey: "instanceNo",
        header: "单据编号",
        size: 148,
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => setDetailInstanceId(row.original.instanceId)}
            className="font-mono text-xs font-medium text-brand-text hover:underline cursor-pointer"
          >
            {row.original.instanceNo}
          </button>
        )
      },
      {
        accessorKey: "instanceTitle",
        header: "申请事项",
        cell: ({ row }) => {
          const cat = getCategoryMeta(row.original.category);
          return (
            <div className="flex min-w-0 max-w-[280px] flex-col gap-0.5">
              <span className="truncate font-medium text-fg" title={row.original.instanceTitle}>
                {row.original.instanceTitle}
              </span>
              <div className="flex items-center gap-1.5">
                <StatusBadge tone={cat.tone}>{cat.label}</StatusBadge>
                <span className="truncate text-[11px] text-fg-muted">
                  {localizeWorkflowCode(repairMojibake(row.original.processName))}
                </span>
              </div>
            </div>
          );
        }
      },
      {
        accessorKey: "initiatorName",
        header: "发起人",
        size: 100,
        cell: ({ row }) => <span className="whitespace-nowrap text-fg-secondary">{row.original.initiatorName}</span>
      },
      {
        accessorKey: "nodeName",
        header: "当前待办环节",
        size: 132,
        cell: ({ row }) => (
          <StatusBadge tone="warning" dot>
            {localizeWorkflowNodeName(row.original.nodeName)}
          </StatusBadge>
        )
      },
      {
        accessorKey: "createdAt",
        header: "到达时间",
        size: 152,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs tabular-nums text-fg-muted">
            {formatDateTime(row.original.createdAt, false)}
          </span>
        )
      },
      {
        id: "actions",
        header: "操作",
        size: 196,
        enableSorting: false,
        meta: { align: "right" },
        cell: ({ row }) => (
          <div className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
            {canWriteTask && (
              <>
                <Button
                  variant="soft"
                  size="xs"
                  onClick={() => openQuickDialog(row.original, "AGREE")}
                >
                  <Check className="h-3 w-3" />
                  同意
                </Button>
                <Button
                  variant="dangerOutline"
                  size="xs"
                  onClick={() => openQuickDialog(row.original, "REJECT")}
                >
                  <X className="h-3 w-3" />
                  驳回
                </Button>
              </>
            )}
            <Button
              variant="ghost"
              size="xs"
              onClick={() => setDetailInstanceId(row.original.instanceId)}
            >
              详情
            </Button>
          </div>
        )
      }
    ],
    [canWriteTask]
  );

  const instanceColumns = useMemo<ProDataTableProps<ProcessInstanceRow>["columns"]>(
    () => [
      {
        accessorKey: "instanceNo",
        header: "单据编号",
        size: 148,
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => setDetailInstanceId(row.original.id)}
            className="font-mono text-xs font-medium text-brand-text hover:underline cursor-pointer"
          >
            {row.original.instanceNo}
          </button>
        )
      },
      {
        accessorKey: "title",
        header: "申请事项",
        cell: ({ row }) => {
          const cat = getCategoryMeta(row.original.category);
          return (
            <div className="flex min-w-0 max-w-[260px] flex-col gap-0.5">
              <span className="truncate font-medium text-fg" title={row.original.title}>
                {row.original.title}
              </span>
              <div className="flex items-center gap-1.5">
                <StatusBadge tone={cat.tone}>{cat.label}</StatusBadge>
                <span className="truncate text-[11px] text-fg-muted">
                  {localizeWorkflowCode(repairMojibake(row.original.processName))}
                </span>
              </div>
            </div>
          );
        }
      },
      {
        accessorKey: "initiatorName",
        header: "发起人",
        size: 96,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-fg-secondary">{row.original.initiatorName}</span>
        )
      },
      {
        accessorKey: "currentNodeName",
        header: "当前环节",
        size: 126,
        cell: ({ row }) => (
          <span className="block max-w-[120px] truncate text-xs text-fg-secondary">
            {row.original.currentNodeName
              ? localizeWorkflowNodeName(row.original.currentNodeName)
              : row.original.status === "APPROVED"
                ? "已办结"
                : "-"}
          </span>
        )
      },
      {
        accessorKey: "status",
        header: "状态",
        size: 96,
        cell: ({ row }) => {
          const meta = getStatusMeta(row.original.status);
          return (
            <StatusBadge tone={meta.tone} dot>
              {meta.label}
            </StatusBadge>
          );
        }
      },
      {
        accessorKey: "startTime",
        header: "发起时间",
        size: 148,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs tabular-nums text-fg-muted">
            {formatDateTime(row.original.startTime, false)}
          </span>
        )
      },
      {
        id: "actions",
        header: "操作",
        size: 168,
        enableSorting: false,
        meta: { align: "right" },
        cell: ({ row }) => {
          const inst = row.original;
          const isRunning = inst.status === "RUNNING";
          const isInitiator = Number(inst.initiatorId) === currentUserId;
          return (
            <div className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
              <Button variant="ghost" size="xs" onClick={() => setDetailInstanceId(inst.id)}>
                <Eye className="h-3.5 w-3.5" />
                详情
              </Button>
              {isRunning && canWriteInstance && (
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => openInstanceAction(inst, "URGE")}
                >
                  <Bell className="h-3 w-3 text-warning" />
                  催办
                </Button>
              )}
              {isRunning && isInitiator && canWriteInstance && (
                <Button
                  variant="dangerOutline"
                  size="xs"
                  onClick={() => openInstanceAction(inst, "CANCEL")}
                >
                  <RotateCcw className="h-3 w-3" />
                  撤回
                </Button>
              )}
            </div>
          );
        }
      }
    ],
    [canWriteInstance, currentUserId]
  );

  const ccColumns = useMemo<ProDataTableProps<WorkflowTaskRow>["columns"]>(
    () => [
      {
        accessorKey: "instanceNo",
        header: "单据编号",
        size: 148,
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => setDetailInstanceId(row.original.instanceId)}
            className="font-mono text-xs font-medium text-brand-text hover:underline cursor-pointer"
          >
            {row.original.instanceNo}
          </button>
        )
      },
      {
        accessorKey: "instanceTitle",
        header: "申请事项",
        cell: ({ row }) => (
          <div className="flex min-w-0 max-w-[280px] flex-col gap-0.5">
            <span className="truncate font-medium text-fg" title={row.original.instanceTitle}>
              {row.original.instanceTitle}
            </span>
            <span className="truncate text-[11px] text-fg-muted">
              {localizeWorkflowCode(repairMojibake(row.original.processName))}
            </span>
          </div>
        )
      },
      {
        accessorKey: "initiatorName",
        header: "发起人",
        size: 100,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-fg-secondary">{row.original.initiatorName}</span>
        )
      },
      {
        accessorKey: "status",
        header: "查阅状态",
        size: 104,
        cell: ({ row }) => {
          const isPending = row.original.status === "PENDING";
          return (
            <StatusBadge tone={isPending ? "warning" : "success"} dot>
              {isPending ? "待查阅" : "已查阅"}
            </StatusBadge>
          );
        }
      },
      {
        accessorKey: "createdAt",
        header: "抄送时间",
        size: 152,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs tabular-nums text-fg-muted">
            {formatDateTime(row.original.createdAt, false)}
          </span>
        )
      },
      {
        id: "actions",
        header: "操作",
        size: 156,
        enableSorting: false,
        meta: { align: "right" },
        cell: ({ row }) => (
          <div className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
            {row.original.status === "PENDING" && canWriteTask && (
              <Button
                variant="soft"
                size="xs"
                loading={handleTaskMutation.isPending}
                onClick={() =>
                  handleTaskMutation.mutate({
                    taskId: row.original.id,
                    action: "READ",
                    comment: "抄送已阅"
                  })
                }
              >
                <CheckCircle2 className="h-3 w-3" />
                标记已阅
              </Button>
            )}
            <Button
              variant="ghost"
              size="xs"
              onClick={() => setDetailInstanceId(row.original.instanceId)}
            >
              查阅
            </Button>
          </div>
        )
      }
    ],
    [canWriteTask, handleTaskMutation]
  );

  const completedColumns = useMemo<ProDataTableProps<WorkflowTaskRow>["columns"]>(
    () => [
      {
        accessorKey: "instanceNo",
        header: "单据编号",
        size: 148,
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => setDetailInstanceId(row.original.instanceId)}
            className="font-mono text-xs font-medium text-brand-text hover:underline cursor-pointer"
          >
            {row.original.instanceNo}
          </button>
        )
      },
      {
        accessorKey: "instanceTitle",
        header: "申请事项",
        cell: ({ row }) => (
          <div className="flex min-w-0 max-w-[240px] flex-col gap-0.5">
            <span className="truncate font-medium text-fg" title={row.original.instanceTitle}>
              {row.original.instanceTitle}
            </span>
            <span className="truncate text-[11px] text-fg-muted">
              {localizeWorkflowNodeName(row.original.nodeName)} · 发起人：{row.original.initiatorName}
            </span>
          </div>
        )
      },
      {
        accessorKey: "status",
        header: "办理结果",
        size: 100,
        cell: ({ row }) => {
          const meta = getStatusMeta(row.original.status);
          return (
            <StatusBadge tone={meta.tone} dot>
              {meta.label}
            </StatusBadge>
          );
        }
      },
      {
        accessorKey: "comment",
        header: "审批附言",
        cell: ({ row }) => (
          <span
            className="block max-w-[200px] truncate text-xs text-fg-secondary"
            title={row.original.comment || ""}
          >
            {row.original.comment || "-"}
          </span>
        )
      },
      {
        accessorKey: "finishTime",
        header: "办理时间",
        size: 152,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs tabular-nums text-fg-muted">
            {formatDateTime(row.original.finishTime || row.original.createdAt, false)}
          </span>
        )
      },
      {
        id: "actions",
        header: "操作",
        size: 84,
        enableSorting: false,
        meta: { align: "right" },
        cell: ({ row }) => (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => setDetailInstanceId(row.original.instanceId)}
          >
            详情
          </Button>
        )
      }
    ],
    []
  );

  const definitionColumns = useMemo<ProDataTableProps<ProcessDefinitionRow>["columns"]>(
    () => [
      {
        accessorKey: "processName",
        header: "流程模板",
        cell: ({ row }) => {
          const def = row.original;
          return (
            <div className="flex min-w-0 max-w-[260px] items-center gap-2.5">
              <span
                style={{ backgroundColor: def.color || "#1677ff" }}
                className="h-2.5 w-2.5 shrink-0 rounded-full"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-medium text-fg" title={def.processName}>
                    {localizeWorkflowCode(repairMojibake(def.processName))}
                  </span>
                  <span className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[10.5px] text-fg-muted">
                    v{def.version}.0
                  </span>
                </div>
                <div className="truncate text-[11px] text-fg-muted" title={def.processCode}>
                  {localizeWorkflowCode(def.processCode)}
                </div>
              </div>
            </div>
          );
        }
      },
      {
        accessorKey: "category",
        header: "业务分类",
        size: 102,
        cell: ({ row }) => {
          const cat = getCategoryMeta(row.original.category);
          return <StatusBadge tone={cat.tone}>{cat.label}</StatusBadge>;
        }
      },
      {
        accessorKey: "status",
        header: "状态",
        size: 94,
        cell: ({ row }) => {
          const meta = getStatusMeta(row.original.status);
          return (
            <StatusBadge tone={meta.tone} dot>
              {meta.label}
            </StatusBadge>
          );
        }
      },
      {
        accessorKey: "updatedAt",
        header: "更新时间",
        size: 148,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs tabular-nums text-fg-muted">
            {formatDateTime(row.original.updatedAt || row.original.createdAt, false)}
          </span>
        )
      },
      {
        id: "actions",
        header: "操作",
        size: 320,
        enableSorting: false,
        meta: { align: "right" },
        cell: ({ row }) => {
          const def = row.original;
          const isPublished = def.status === "PUBLISHED";
          return (
            <div className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
              {canWriteDef && (
                <Button
                  variant="soft"
                  size="xs"
                  onClick={() => {
                    setEditingDef(def);
                    setDesignerOpen(true);
                  }}
                >
                  <Workflow className="h-3 w-3" />
                  可视化设计
                </Button>
              )}
              {canWriteInstance && (
                <Button
                  variant="outline"
                  size="xs"
                  disabled={!isPublished}
                  onClick={() => {
                    setApplyDef(def);
                    setApplyOpen(true);
                  }}
                >
                  <Play className="h-3 w-3" />
                  发起
                </Button>
              )}
              {canWriteDef && (
                <Button
                  variant="ghost"
                  size="xs"
                  loading={toggleDefMutation.isPending}
                  onClick={() => toggleDefMutation.mutate(def)}
                >
                  <Power className="h-3 w-3" />
                  {isPublished ? "停用" : "启用"}
                </Button>
              )}
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setBpmnViewingDef(def)}
                title="查看 OMG BPMN 2.0 XML"
              >
                <FileCode2 className="h-3.5 w-3.5" />
                XML
              </Button>
              {canWriteDef && (
                <Button
                  variant="ghost"
                  size="iconSm"
                  className="text-danger hover:bg-danger-soft"
                  onClick={() => setDeletingDef(def)}
                  aria-label="删除流程模板"
                  title="删除流程模板"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          );
        }
      }
    ],
    [canWriteDef, canWriteInstance, toggleDefMutation]
  );

  return (
    <>
      <ControlSurface
        title="审批与流程中心"
        badge={
          <button
            type="button"
            onClick={() => void handleManualProbe()}
            title="点击检测 Flowable 工作流引擎健康状态"
            className="cursor-pointer"
          >
            <StatusBadge
              tone={healthQuery.isLoading ? "neutral" : engineUp ? "success" : "danger"}
              dot
            >
              {healthQuery.isLoading
                ? "引擎检测中"
                : engineUp
                  ? "Flowable 引擎在线"
                  : "工作流引擎离线"}
            </StatusBadge>
          </button>
        }
        actions={
          <>
            {canWriteInstance && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setApplyDef(null);
                  setApplyOpen(true);
                }}
              >
                <Send className="h-3.5 w-3.5" />
                发起审批
              </Button>
            )}
            {canWriteDef && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setEditingDef(null);
                  setDesignerOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                新建流程模板
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={handleRefreshAll}>
              <RefreshCw className="h-3.5 w-3.5" />
              刷新
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {/* Fault Isolation Recovery Alert when Engine Offline */}
          {engineOffline && (
            <InlineAlert tone="warning" title="工作流独立引擎暂不可达（已启用平台故障隔离）">
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                <span>
                  核心 IAM、租户与审计能力运行正常；系统每 30 秒自动探测工作流引擎心跳。
                </span>
                <Button
                  variant="outline"
                  size="xs"
                  loading={healthQuery.isFetching}
                  onClick={() => void handleManualProbe()}
                >
                  立即探测恢复
                </Button>
              </div>
            </InlineAlert>
          )}

          {/* Enterprise KPI Strip */}
          <KpiStrip items={kpiItems} columns={4} />

          {/* Main 4 Segmented Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedTabs<MainTab>
              value={activeTab}
              onChange={setActiveTab}
              options={[
                { value: "pending", label: "我的待办", badge: pendingTasks.length },
                { value: "instances", label: "流程实例", badge: instances.length },
                {
                  value: "cc",
                  label: "抄送与已办",
                  badge: ccTasks.length + completedTasks.length
                },
                { value: "definitions", label: "流程模板管理", badge: definitions.length }
              ]}
            />
          </div>

          {/* Tab 1: Pending Tasks */}
          {activeTab === "pending" && (
            <ProDataTable
              tableId="workflow-pending-tasks"
              data={filteredPending}
              columns={pendingColumns}
              loading={pendingQuery.isLoading}
              searchValue={pendingKeyword}
              onSearchChange={setPendingKeyword}
              searchPlaceholder="搜索单据编号 / 申请事项 / 发起人..."
              emptyText="当前暂无待处理的审批任务"
            />
          )}

          {/* Tab 2: Workflow Instances */}
          {activeTab === "instances" && (
            <ProDataTable
              tableId="workflow-instances"
              data={filteredInstances}
              columns={instanceColumns}
              loading={instancesQuery.isLoading}
              searchValue={instanceKeyword}
              onSearchChange={setInstanceKeyword}
              searchPlaceholder="搜索单据编号 / 标题 / 模板名称..."
              emptyText="暂无符合条件的流程实例记录"
              toolbarLeft={
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="w-36">
                    <Select
                      size="sm"
                      value={instanceStatus}
                      onValueChange={setInstanceStatus}
                      options={[...INSTANCE_STATUS_OPTIONS]}
                    />
                  </div>
                  <Switch
                    label="仅看我发起的"
                    checked={onlyMine}
                    onCheckedChange={setOnlyMine}
                  />
                </div>
              }
              toolbarRight={
                canWriteInstance ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setApplyDef(null);
                      setApplyOpen(true);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    发起新流程
                  </Button>
                ) : undefined
              }
            />
          )}

          {/* Tab 3: CC & Completed Tasks */}
          {activeTab === "cc" && (
            <ProDataTable
              tableId={ccSubTab === "cc" ? "workflow-cc-tasks" : "workflow-completed-tasks"}
              data={ccSubTab === "cc" ? filteredCc : filteredCompleted}
              columns={ccSubTab === "cc" ? ccColumns : completedColumns}
              loading={ccSubTab === "cc" ? ccQuery.isLoading : completedQuery.isLoading}
              searchValue={ccKeyword}
              onSearchChange={setCcKeyword}
              searchPlaceholder="搜索单据编号 / 申请事项 / 发起人..."
              emptyText={ccSubTab === "cc" ? "暂无抄送给您的知会单据" : "暂无历史已办审批记录"}
              toolbarLeft={
                <SegmentedTabs<CcSubTab>
                  size="sm"
                  value={ccSubTab}
                  onChange={setCcSubTab}
                  options={[
                    { value: "cc", label: "抄送我的", badge: ccTasks.length },
                    { value: "completed", label: "我已办理", badge: completedTasks.length }
                  ]}
                />
              }
            />
          )}

          {/* Tab 4: Process Definitions Management */}
          {activeTab === "definitions" && (
            <ProDataTable
              tableId="workflow-definitions"
              data={filteredDefinitions}
              columns={definitionColumns}
              loading={definitionsQuery.isLoading}
              searchValue={defKeyword}
              onSearchChange={setDefKeyword}
              searchPlaceholder="搜索流程名称 / 编码 / 说明..."
              emptyText="暂无流程模板，点击右上角「新建流程模板」即可可视化编排"
              toolbarLeft={
                <div className="w-44">
                  <Select
                    size="sm"
                    value={defCategory}
                    onValueChange={setDefCategory}
                    options={[{ value: "ALL", label: "全部业务分类" }, ...CATEGORY_OPTIONS]}
                  />
                </div>
              }
              toolbarRight={
                canWriteDef ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setEditingDef(null);
                      setDesignerOpen(true);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    新建流程模板
                  </Button>
                ) : undefined
              }
            />
          )}
        </div>
      </ControlSurface>

      {/* React Flow Visual Workflow Designer Drawer */}
      <WorkflowDesignerDrawer
        open={designerOpen}
        onOpenChange={setDesignerOpen}
        definition={editingDef}
      />

      {/* Dynamic Workflow Application Modal */}
      <WorkflowApplyModal
        open={applyOpen}
        onOpenChange={setApplyOpen}
        definition={applyDef}
        definitions={definitions}
        onSuccess={(created) => {
          setActiveTab("instances");
          setDetailInstanceId(created.id);
        }}
      />

      {/* Workflow Instance Detail & Inline Approval Workbench Drawer */}
      <WorkflowInstanceDrawer
        open={detailInstanceId !== null}
        onOpenChange={(v) => {
          if (!v) setDetailInstanceId(null);
        }}
        instanceId={detailInstanceId}
      />

      {/* Quick Approve / Reject Modal */}
      <ModalDialog
        open={quickTaskDialog !== null}
        onOpenChange={(v) => {
          if (!v) setQuickTaskDialog(null);
        }}
        maxWidth="460px"
        title={quickTaskDialog?.action === "AGREE" ? "确认审批同意" : "确认驳回申请"}
        description={
          quickTaskDialog
            ? `${quickTaskDialog.task.instanceNo} · ${quickTaskDialog.task.instanceTitle}`
            : undefined
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setQuickTaskDialog(null)}>
              取消
            </Button>
            <Button
              variant={quickTaskDialog?.action === "REJECT" ? "danger" : "primary"}
              loading={handleTaskMutation.isPending}
              onClick={() => {
                if (!quickTaskDialog) return;
                if (quickTaskDialog.action === "REJECT" && !quickComment.trim()) {
                  toast.warning("驳回申请时请务必填写驳回原因");
                  return;
                }
                handleTaskMutation.mutate({
                  taskId: quickTaskDialog.task.id,
                  action: quickTaskDialog.action,
                  comment:
                    quickComment.trim() ||
                    (quickTaskDialog.action === "AGREE" ? "同意" : "驳回")
                });
              }}
            >
              {quickTaskDialog?.action === "AGREE" ? "确认同意" : "确认驳回"}
            </Button>
          </>
        }
      >
        <div>
          <label className="mb-1 block text-xs font-medium text-fg-secondary">
            {quickTaskDialog?.action === "AGREE" ? "审批意见（选填）" : "驳回原因（必填）"}
          </label>
          <Textarea
            rows={3}
            value={quickComment}
            onChange={(e) => setQuickComment(e.target.value)}
            placeholder={
              quickTaskDialog?.action === "AGREE"
                ? "请输入审批意见..."
                : "请说明具体的驳回理由与修改建议..."
            }
          />
        </div>
      </ModalDialog>

      {/* Instance Urge / Cancel Modal */}
      <ModalDialog
        open={instanceActionDialog !== null}
        onOpenChange={(v) => {
          if (!v) setInstanceActionDialog(null);
        }}
        maxWidth="460px"
        title={instanceActionDialog?.mode === "URGE" ? "加急催办流程" : "撤回流程申请"}
        description={
          instanceActionDialog
            ? `${instanceActionDialog.instance.instanceNo} · ${instanceActionDialog.instance.title}`
            : undefined
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setInstanceActionDialog(null)}>
              取消
            </Button>
            <Button
              variant={instanceActionDialog?.mode === "CANCEL" ? "danger" : "primary"}
              loading={urgeMutation.isPending || cancelMutation.isPending}
              onClick={() => {
                if (!instanceActionDialog) return;
                if (instanceActionDialog.mode === "URGE") {
                  urgeMutation.mutate({
                    id: instanceActionDialog.instance.id,
                    comment: instanceActionComment.trim() || undefined
                  });
                } else {
                  cancelMutation.mutate({
                    id: instanceActionDialog.instance.id,
                    reason: instanceActionComment.trim() || undefined
                  });
                }
              }}
            >
              {instanceActionDialog?.mode === "URGE" ? "立即催办" : "确认撤回"}
            </Button>
          </>
        }
      >
        <div>
          <label className="mb-1 block text-xs font-medium text-fg-secondary">
            {instanceActionDialog?.mode === "URGE" ? "催办留言" : "撤回原因（选填）"}
          </label>
          <Textarea
            rows={3}
            value={instanceActionComment}
            onChange={(e) => setInstanceActionComment(e.target.value)}
            placeholder={
              instanceActionDialog?.mode === "URGE"
                ? "请输入发送给审批人的加急催办留言"
                : "请输入撤回理由"
            }
          />
        </div>
      </ModalDialog>

      {/* BPMN 2.0 XML Inspection Modal */}
      <ModalDialog
        open={bpmnViewingDef !== null}
        onOpenChange={(v) => {
          if (!v) setBpmnViewingDef(null);
        }}
        maxWidth="780px"
        title={
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-brand" />
            <span>OMG BPMN 2.0 XML · {bpmnViewingDef?.processName}</span>
          </div>
        }
        description={
          bpmnViewingDef
            ? `流程编码：${bpmnViewingDef.processCode} · 版本 v${bpmnViewingDef.version}.0`
            : undefined
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setBpmnViewingDef(null)}>
              关闭
            </Button>
            <Button
              variant="outline"
              disabled={!bpmnXmlQuery.data}
              onClick={() => void copyViewedBpmn()}
            >
              <Copy className="h-3.5 w-3.5" />
              复制 XML
            </Button>
            <Button
              variant="primary"
              disabled={!bpmnXmlQuery.data}
              onClick={downloadViewedBpmn}
            >
              <Download className="h-3.5 w-3.5" />
              下载 .bpmn20.xml
            </Button>
          </>
        }
      >
        {bpmnXmlQuery.isLoading ? (
          <Skeleton className="h-64 w-full" />
        ) : bpmnXmlQuery.isError ? (
          <InlineAlert tone="danger" title="获取 BPMN XML 失败">
            {extractApiErrorMessage(bpmnXmlQuery.error, "未能加载该模板的 BPMN 2.0 定义文件")}
          </InlineAlert>
        ) : (
          <pre className="max-h-[55vh] overflow-auto rounded-xl border border-line bg-surface-subtle p-3.5 font-mono text-[12px] leading-relaxed text-fg-secondary">
            {bpmnXmlQuery.data || "当前流程模板尚未生成 BPMN 2.0 XML 内容"}
          </pre>
        )}
      </ModalDialog>

      {/* Delete Definition Confirmation */}
      <ConfirmDialog
        open={deletingDef !== null}
        onOpenChange={(v) => {
          if (!v) setDeletingDef(null);
        }}
        danger
        title="确认删除流程模板"
        description={
          deletingDef
            ? `确定要删除流程模板「${deletingDef.processName} (${deletingDef.processCode})」吗？删除后不可恢复，已发起的历史实例不受影响。`
            : undefined
        }
        confirmLabel="确认删除"
        loading={deleteDefMutation.isPending}
        onConfirm={() => {
          if (deletingDef) deleteDefMutation.mutate(deletingDef.id);
        }}
      />
    </>
  );
}
