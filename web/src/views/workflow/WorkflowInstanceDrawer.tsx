import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Bell,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  CornerUpLeft,
  Forward,
  History,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
  X,
  XCircle
} from "lucide-react";
import { toast } from "sonner";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import { reviewWorkflowWithAi } from "@saas-basics/core-sdk/api/ai";
import { fetchIamUsers } from "@saas-basics/core-sdk/api/iam";
import {
  cancelWorkflowInstance,
  fetchFlowableTrace,
  fetchRollbackNodes,
  getWorkflowInstanceDetail,
  handleWorkflowTask,
  urgeWorkflowInstance,
  type RollbackTargetNode,
  type TaskHandlePayload,
  type WorkflowTaskRow
} from "@saas-basics/core-sdk/api/workflow";
import { formatDateTime, formatDurationMs } from "@saas-basics/shared-domain";
import {
  Button,
  EmptyState,
  InlineAlert,
  ModalDialog,
  SegmentedTabs,
  Select,
  Skeleton,
  StatusBadge,
  SurfaceCard,
  Textarea,
  WorkspaceDrawer,
  cn
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import {
  getActionMeta,
  getCategoryMeta,
  getStatusMeta,
  localizeWorkflowCode,
  localizeWorkflowNodeName,
  parseFormSchema
} from "./workflowGraph";

export interface WorkflowInstanceDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  instanceId: number | null;
  onMutated?: () => void;
}

type TraceTab = "logs" | "flowable";
type CollabMode = "TRANSFER" | "DELEGATE" | "ADD_SIGN" | null;
type AuxActionMode = "URGE" | "CANCEL" | null;

interface ProgressStep {
  key: string;
  name: string;
  assignee: string;
  status: "COMPLETED" | "RUNNING" | "REJECTED" | "ROLLBACK" | "PENDING";
  stateText: string;
  time?: string;
  comment?: string;
}

export function WorkflowInstanceDrawer({
  open,
  onOpenChange,
  instanceId,
  onMutated
}: WorkflowInstanceDrawerProps) {
  const qc = useQueryClient();
  const currentUser = useAuthStore((s) => s.currentUser);
  const canWriteInstance = useAuthStore((s) => s.hasPermission("workflow:instance:write"));
  const canWriteTask = useAuthStore((s) => s.hasPermission("workflow:task:write"));
  const isSuperAdmin = useAuthStore((s) => s.isSuperAdmin);
  const currentUserId = Number(currentUser?.userId ?? 0);

  const [traceTab, setTraceTab] = useState<TraceTab>("logs");
  const [comment, setComment] = useState("");
  const [rollbackExpanded, setRollbackExpanded] = useState(false);
  const [selectedRollbackValue, setSelectedRollbackValue] = useState("");
  const [activeStepKey, setActiveStepKey] = useState<string | null>(null);

  // Collaboration modal (Transfer / Delegate / AddSign)
  const [collabMode, setCollabMode] = useState<CollabMode>(null);
  const [collabUserId, setCollabUserId] = useState("");
  const [addSignType, setAddSignType] = useState<"BEFORE" | "AFTER">("AFTER");
  const [collabComment, setCollabComment] = useState("");

  // Urge / Cancel modal
  const [auxMode, setAuxMode] = useState<AuxActionMode>(null);
  const [auxComment, setAuxComment] = useState("");

  useEffect(() => {
    if (!open) {
      setComment("");
      setRollbackExpanded(false);
      setSelectedRollbackValue("");
      setActiveStepKey(null);
      setCollabMode(null);
      setAuxMode(null);
    }
  }, [open, instanceId]);

  const detailQuery = useQuery({
    queryKey: ["workflow", "instance-detail", instanceId ?? 0],
    queryFn: () => getWorkflowInstanceDetail(instanceId as number),
    enabled: open && Boolean(instanceId),
    placeholderData: undefined
  });

  const traceQuery = useQuery({
    queryKey: ["workflow", "flowable-trace", instanceId ?? 0],
    queryFn: async () => {
      try {
        return await fetchFlowableTrace(instanceId as number);
      } catch {
        return null;
      }
    },
    enabled: open && Boolean(instanceId),
    placeholderData: undefined,
    retry: false
  });

  const detail = detailQuery.data;
  const flowableTrace = traceQuery.data;

  const aiReviewQuery = useQuery({
    queryKey: ["workflow", "ai-review", instanceId ?? 0],
    queryFn: () => reviewWorkflowWithAi(instanceId as number),
    enabled: open && Boolean(instanceId) && Boolean(detail),
    staleTime: 60_000,
    retry: false
  });
  const aiReview = aiReviewQuery.data;

  const myPendingTask = useMemo<WorkflowTaskRow | undefined>(() => {
    if (!detail) return undefined;
    return detail.tasks.find(
      (t) =>
        t.status === "PENDING" &&
        (t.nodeType === "APPROVER" || t.nodeType === "DELEGATE") &&
        Number(t.assigneeId) === currentUserId
    );
  }, [detail, currentUserId]);

  const myPendingCcTask = useMemo<WorkflowTaskRow | undefined>(() => {
    if (!detail) return undefined;
    return detail.tasks.find(
      (t) => t.status === "PENDING" && t.nodeType === "CC" && Number(t.assigneeId) === currentUserId
    );
  }, [detail, currentUserId]);

  const rollbackNodesQuery = useQuery({
    queryKey: ["workflow", "rollback-nodes", instanceId ?? 0],
    queryFn: () => fetchRollbackNodes(instanceId as number),
    enabled: open && Boolean(instanceId) && Boolean(myPendingTask) && rollbackExpanded
  });

  const usersQuery = useQuery({
    queryKey: queryKeys.iam.users({ scope: "workflow-collab" }),
    queryFn: async () => {
      try {
        return await fetchIamUsers();
      } catch {
        return [];
      }
    },
    enabled: open && collabMode !== null,
    staleTime: 60_000,
    retry: false
  });

  const rollbackNodes = useMemo<RollbackTargetNode[]>(
    () => rollbackNodesQuery.data ?? [],
    [rollbackNodesQuery.data]
  );

  useEffect(() => {
    if (rollbackExpanded && rollbackNodes.length > 0 && !selectedRollbackValue) {
      const latest = rollbackNodes[rollbackNodes.length - 1];
      setSelectedRollbackValue(`${latest.nodeId}::${latest.nodeName}`);
    }
  }, [rollbackExpanded, rollbackNodes, selectedRollbackValue]);

  const candidateUsers = useMemo(
    () =>
      (usersQuery.data ?? []).filter(
        (u) => Number(u.id) !== currentUserId && u.status !== "DISABLED"
      ),
    [usersQuery.data, currentUserId]
  );

  const canCancel = useMemo(() => {
    if (!detail || !canWriteInstance) return false;
    return (
      detail.instance.status === "RUNNING" && Number(detail.instance.initiatorId) === currentUserId
    );
  }, [detail, canWriteInstance, currentUserId]);

  const canUrge = useMemo(() => {
    if (!detail || !canWriteInstance) return false;
    if (detail.instance.status !== "RUNNING") return false;
    return (
      Number(detail.instance.initiatorId) === currentUserId ||
      isSuperAdmin() ||
      canWriteInstance
    );
  }, [detail, canWriteInstance, currentUserId, isSuperAdmin]);

  const parsedFormEntries = useMemo<Array<{ code: string; label: string; value: string }>>(() => {
    if (!detail?.formDataJson) return [];
    const fallbackFieldLabels: Record<string, string> = {
      type: "申请类型",
      category: "申请分类",
      priority: "紧急程度",
      urgency: "紧急程度",
      reason: "申请事由",
      remark: "备注说明",
      amount: "申请金额",
      days: "天数",
      startDate: "开始日期",
      endDate: "结束日期",
      title: "标题",
      description: "详细说明",
      department: "申请部门"
    };
    const fallbackValueLabels: Record<string, string> = {
      EXPENSE: "费用报销",
      REIMBURSE: "费用报销",
      LEAVE: "请假申请",
      GENERAL: "通用审批",
      PURCHASE: "采购申请",
      URGENT: "加急",
      HIGH: "高",
      MEDIUM: "中",
      NORMAL: "普通",
      LOW: "低"
    };
    try {
      const parsed: unknown = JSON.parse(detail.formDataJson);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return [];
      const schema = parseFormSchema(detail.definition?.formSchemaJson);
      return Object.entries(parsed as Record<string, unknown>).map(([key, val]) => {
        const matched = schema.find((f) => f.fieldCode === key);
        const rawValue =
          val === null || val === undefined || val === ""
            ? "-"
            : typeof val === "object"
              ? JSON.stringify(val)
              : String(val);
        const value = fallbackValueLabels[rawValue.trim().toUpperCase()] || rawValue;
        return {
          code: key,
          label: matched?.fieldName || fallbackFieldLabels[key] || key,
          value
        };
      });
    } catch {
      return [];
    }
  }, [detail]);

  const progressSteps = useMemo<ProgressStep[]>(() => {
    if (!detail) return [];
    const inst = detail.instance;
    const steps: ProgressStep[] = [
      {
        key: "start",
        name: "发起申请",
        assignee: inst.initiatorName,
        status: "COMPLETED",
        stateText: "已提交",
        time: inst.startTime
      }
    ];

    const seen = new Set<string>();
    for (const task of detail.tasks) {
      if (task.nodeType !== "APPROVER" && task.nodeType !== "DELEGATE") continue;
      const stepKey = `${task.nodeId || task.nodeName}_${task.id}`;
      if (seen.has(task.nodeName) && task.status !== "PENDING") continue;
      seen.add(task.nodeName);

      let status: ProgressStep["status"] = "PENDING";
      let stateText = "待处理";
      if (task.status === "COMPLETED") {
        status = "COMPLETED";
        stateText = "已同意";
      } else if (task.status === "PENDING") {
        status = "RUNNING";
        stateText = task.nodeType === "DELEGATE" ? "代审中" : "审批中";
      } else if (task.status === "REJECTED") {
        status = "REJECTED";
        stateText = "已驳回";
      } else if (task.status === "ROLLBACK") {
        status = "ROLLBACK";
        stateText = "已退回";
      } else if (task.status === "TRANSFERRED" || task.status === "DELEGATED") {
        status = "COMPLETED";
        stateText = task.status === "DELEGATED" ? "已委派" : "已转办";
      }

      steps.push({
        key: stepKey,
        name: localizeWorkflowNodeName(task.nodeName),
        assignee: task.assigneeName,
        status,
        stateText,
        time: task.finishTime || task.createdAt,
        comment: task.comment
      });
    }

    if (steps.length === 1 && inst.currentNodeName) {
      steps.push({
        key: "current",
        name: localizeWorkflowNodeName(inst.currentNodeName),
        assignee: "系统路由",
        status: inst.status === "RUNNING" ? "RUNNING" : "COMPLETED",
        stateText: inst.status === "RUNNING" ? "审批中" : "已流转"
      });
    }

    let endStatus: ProgressStep["status"] = "PENDING";
    let endText = "待办结";
    if (inst.status === "APPROVED") {
      endStatus = "COMPLETED";
      endText = "已通过办结";
    } else if (inst.status === "REJECTED") {
      endStatus = "REJECTED";
      endText = "审批终止";
    } else if (inst.status === "CANCELLED") {
      endStatus = "ROLLBACK";
      endText = "发起人撤回";
    }

    steps.push({
      key: "end",
      name: "流程办结",
      assignee: "系统归档",
      status: endStatus,
      stateText: endText,
      time: inst.endTime
    });

    return steps;
  }, [detail]);

  const activeStep = useMemo(
    () => progressSteps.find((s) => s.key === activeStepKey) ?? null,
    [progressSteps, activeStepKey]
  );

  const refreshAfterMutation = () => {
    void qc.invalidateQueries({ queryKey: queryKeys.workflow.all });
    void qc.invalidateQueries({ queryKey: ["workflow", "instance-detail", instanceId ?? 0] });
    void qc.invalidateQueries({ queryKey: ["workflow", "flowable-trace", instanceId ?? 0] });
    void qc.invalidateQueries({ queryKey: ["workflow", "rollback-nodes", instanceId ?? 0] });
    onMutated?.();
  };

  const handleTaskMutation = useMutation({
    mutationFn: ({ taskId, payload }: { taskId: number; payload: TaskHandlePayload }) =>
      handleWorkflowTask(taskId, payload),
    onSuccess: (_data, variables) => {
      const label = getActionMeta(variables.payload.action).label;
      toast.success(`任务已处理：${label}`);
      setComment("");
      setRollbackExpanded(false);
      setSelectedRollbackValue("");
      setCollabMode(null);
      refreshAfterMutation();
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, "提交审批操作失败"));
    }
  });

  const urgeMutation = useMutation({
    mutationFn: ({ id, note }: { id: number; note?: string }) => urgeWorkflowInstance(id, note),
    onSuccess: () => {
      toast.success("加急催办指令已发送至当前审批人");
      setAuxMode(null);
      setAuxComment("");
      refreshAfterMutation();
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
      setAuxMode(null);
      setAuxComment("");
      refreshAfterMutation();
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, "撤回流程实例失败"));
    }
  });

  const submitPrimaryAction = (action: "AGREE" | "REJECT" | "DELEGATE_RESOLVE") => {
    if (!myPendingTask) return;
    if (action === "REJECT" && !comment.trim()) {
      toast.warning("驳回申请时请务必填写驳回原因");
      return;
    }
    const defaultComment =
      action === "AGREE"
        ? "同意，审核通过。"
        : action === "DELEGATE_RESOLVE"
          ? "已完成受托初审并交回原主审人。"
          : "驳回申请。";
    handleTaskMutation.mutate({
      taskId: myPendingTask.id,
      payload: {
        action,
        comment: comment.trim() || defaultComment
      }
    });
  };

  const submitRollback = () => {
    if (!myPendingTask) return;
    if (!comment.trim()) {
      toast.warning("退回修改时请先填写退回原因与修改意见");
      return;
    }

    if (rollbackNodes.length === 0) {
      handleTaskMutation.mutate({
        taskId: myPendingTask.id,
        payload: {
          action: "ROLLBACK_PREVIOUS",
          comment: comment.trim()
        }
      });
      return;
    }

    const [nodeId, nodeName] = selectedRollbackValue.split("::");
    if (!nodeName) {
      toast.warning("请选择退回目标节点");
      return;
    }

    const isInitiator = nodeId === "root" || nodeName.includes("发起");
    handleTaskMutation.mutate({
      taskId: myPendingTask.id,
      payload: {
        action: isInitiator ? "ROLLBACK_INITIATOR" : "ROLLBACK_TARGET",
        targetNodeId: nodeId,
        targetNodeName: nodeName,
        comment: comment.trim()
      }
    });
  };

  const submitCollab = () => {
    if (!myPendingTask || !collabMode) return;
    const picked = candidateUsers.find((u) => String(u.id) === collabUserId);
    if (!picked) {
      toast.warning("请在企业成员列表中选择协作目标人");
      return;
    }
    const targetName = picked.nickname || picked.username;
    const note = collabComment.trim() || comment.trim();

    if (collabMode === "TRANSFER") {
      handleTaskMutation.mutate({
        taskId: myPendingTask.id,
        payload: {
          action: "TRANSFER",
          transferToUserId: picked.id,
          transferToUserName: targetName,
          comment: note || `转交由 ${targetName} 全权办理。`
        }
      });
    } else if (collabMode === "DELEGATE") {
      handleTaskMutation.mutate({
        taskId: myPendingTask.id,
        payload: {
          action: "DELEGATE",
          delegateUserId: picked.id,
          delegateUserName: targetName,
          comment: note || `委托 ${targetName} 协助初审核验。`
        }
      });
    } else {
      handleTaskMutation.mutate({
        taskId: myPendingTask.id,
        payload: {
          action: "ADD_SIGN",
          addSignUserId: picked.id,
          addSignUserName: targetName,
          addSignType,
          comment: note || `邀请 ${targetName} 参与${addSignType === "BEFORE" ? "前加签" : "后加签"}会签。`
        }
      });
    }
  };

  const statusMeta = getStatusMeta(detail?.instance.status);
  const categoryMeta = getCategoryMeta(detail?.instance.category);

  return (
    <>
      <WorkspaceDrawer
        open={open}
        onOpenChange={onOpenChange}
        width="min(820px, 94vw)"
        title={
          detail ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate">{detail.instance.title}</span>
              <StatusBadge tone={statusMeta.tone} dot>
                {statusMeta.label}
              </StatusBadge>
            </div>
          ) : (
            "审批单据详情"
          )
        }
        subtitle={
          detail
            ? `${detail.instance.instanceNo} · ${localizeWorkflowCode(detail.instance.processName)} · 发起人：${detail.instance.initiatorName}`
            : undefined
        }
      >
        {detailQuery.isLoading && !detail ? (
          <div className="flex flex-col gap-4">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-32 w-full rounded-xl" />
            <Skeleton className="h-44 w-full rounded-xl" />
          </div>
        ) : detailQuery.isError || !detail ? (
          <InlineAlert tone="danger" title="加载审批实例详情失败">
            {extractApiErrorMessage(detailQuery.error, "未能获取流程实例信息，请刷新重试")}
          </InlineAlert>
        ) : (
          <div className="flex flex-col gap-4">
            {/* Instance Meta Summary + Quick Actions */}
            <SurfaceCard padding="md" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone={categoryMeta.tone}>{categoryMeta.label}</StatusBadge>
                  <span className="font-mono text-xs text-fg-muted">{detail.instance.instanceNo}</span>
                  {detail.instance.flowableProcInstId && (
                    <StatusBadge tone="neutral">
                      Flowable #{detail.instance.flowableProcInstId.slice(0, 8)}
                    </StatusBadge>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {canUrge && (
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        setAuxComment("业务推进需要，请优先核准处理，谢谢。");
                        setAuxMode("URGE");
                      }}
                    >
                      <Bell className="h-3.5 w-3.5 text-warning" />
                      催办
                    </Button>
                  )}
                  {canCancel && (
                    <Button
                      variant="dangerOutline"
                      size="xs"
                      onClick={() => {
                        setAuxComment("");
                        setAuxMode("CANCEL");
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      撤回申请
                    </Button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-line-subtle pt-3 text-xs sm:grid-cols-4">
                <div>
                  <div className="text-fg-muted">申请发起人</div>
                  <div className="mt-0.5 font-medium text-fg">
                    {detail.instance.initiatorName}
                    {detail.instance.initiatorDeptName ? ` (${detail.instance.initiatorDeptName})` : ""}
                  </div>
                </div>
                <div>
                  <div className="text-fg-muted">当前办理环节</div>
                  <div className="mt-0.5 font-medium text-fg">
                    {detail.instance.currentNodeName
                      ? localizeWorkflowNodeName(detail.instance.currentNodeName)
                      : detail.instance.status === "APPROVED"
                        ? "已办结"
                        : "-"}
                  </div>
                </div>
                <div>
                  <div className="text-fg-muted">发起时间</div>
                  <div className="mt-0.5 tabular-nums text-fg">
                    {formatDateTime(detail.instance.startTime)}
                  </div>
                </div>
                <div>
                  <div className="text-fg-muted">办结时间</div>
                  <div className="mt-0.5 tabular-nums text-fg">
                    {detail.instance.endTime ? formatDateTime(detail.instance.endTime) : "流转中"}
                  </div>
                </div>
              </div>
            </SurfaceCard>

            {/* Interactive Visual Progress Timeline */}
            <SurfaceCard padding="md" className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold text-fg">流转进度可视化轨道</span>
                <span className="text-[11.5px] text-fg-muted">点击阶段节点可查看办理快照</span>
              </div>

              <div className="overflow-x-auto pb-1">
                <div className="flex min-w-max items-start gap-2">
                  {progressSteps.map((step, idx) => {
                    const isLast = idx === progressSteps.length - 1;
                    const isSelected = activeStepKey === step.key;
                    return (
                      <div key={step.key} className="flex items-start gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveStepKey(isSelected ? null : step.key)}
                          className={cn(
                            "flex w-[156px] flex-col gap-1 rounded-xl border p-2.5 text-left transition-all cursor-pointer",
                            isSelected
                              ? "border-brand bg-brand-soft/60 ring-2 ring-brand/20"
                              : "border-line-subtle bg-surface-subtle/70 hover:border-line-strong"
                          )}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span
                              className={cn(
                                "flex h-5 w-5 items-center justify-center rounded-full shrink-0",
                                step.status === "COMPLETED" && "bg-success-soft text-success",
                                step.status === "RUNNING" && "bg-brand-soft text-brand-text ring-2 ring-brand/30",
                                step.status === "REJECTED" && "bg-danger-soft text-danger",
                                step.status === "ROLLBACK" && "bg-warning-soft text-warning",
                                step.status === "PENDING" && "bg-line-subtle text-fg-muted"
                              )}
                            >
                              {step.status === "COMPLETED" ? (
                                <Check className="h-3 w-3" />
                              ) : step.status === "REJECTED" ? (
                                <X className="h-3 w-3" />
                              ) : step.status === "ROLLBACK" ? (
                                <CornerUpLeft className="h-3 w-3" />
                              ) : (
                                <Clock className="h-3 w-3" />
                              )}
                            </span>
                            <span className="truncate text-[11px] font-medium text-fg-muted">
                              {step.stateText}
                            </span>
                          </div>
                          <div className="mt-1 truncate text-xs font-semibold text-fg">{step.name}</div>
                          <div className="truncate text-[11px] text-fg-muted">{step.assignee}</div>
                        </button>
                        {!isLast && (
                          <div className="mt-6 h-px w-6 shrink-0 bg-line-strong" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {activeStep && (
                <div className="rounded-lg border border-brand-border bg-brand-soft/40 px-3 py-2 text-xs text-fg-secondary">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-fg">
                      {activeStep.name} · {activeStep.assignee} ({activeStep.stateText})
                    </span>
                    {activeStep.time && (
                      <span className="tabular-nums text-fg-muted">{formatDateTime(activeStep.time)}</span>
                    )}
                  </div>
                  {activeStep.comment && (
                    <div className="mt-1 text-fg-secondary">办理意见：{activeStep.comment}</div>
                  )}
                </div>
              )}
            </SurfaceCard>

            {/* Form Data Snapshot */}
            <SurfaceCard padding="md" className="flex flex-col gap-3">
              <div className="text-[13px] font-semibold text-fg">申请表单数据快照</div>
              {parsedFormEntries.length === 0 ? (
                <div className="text-xs text-fg-muted">该单据未附带自定义表单字段数据</div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {parsedFormEntries.map((entry) => (
                    <div
                      key={entry.code}
                      className={cn(
                        "rounded-lg border border-line-subtle bg-surface-subtle/60 px-3 py-2",
                        entry.value.length > 48 && "sm:col-span-2"
                      )}
                    >
                      <div className="text-[11.5px] text-fg-muted">{entry.label}</div>
                      <div className="mt-0.5 break-words whitespace-pre-wrap text-[13px] font-medium text-fg">
                        {entry.value}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>

            {/* Embedded AI Risk Reviewer Card */}
            <SurfaceCard
              padding="md"
              className={cn(
                "flex flex-col gap-3 border-brand-border/70",
                aiReview?.riskLevel === "HIGH"
                  ? "bg-danger-soft/20"
                  : aiReview?.riskLevel === "MEDIUM"
                    ? "bg-warning-soft/20"
                    : "bg-brand-soft/20"
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-brand" />
                  <span className="text-[13px] font-semibold text-fg">AI 审单风控助手</span>
                  {aiReview && (
                    <>
                      <StatusBadge
                        tone={
                          aiReview.riskLevel === "HIGH"
                            ? "danger"
                            : aiReview.riskLevel === "MEDIUM"
                              ? "warning"
                              : "success"
                        }
                        dot
                      >
                        {aiReview.riskLevel === "HIGH"
                          ? "高风险警惕"
                          : aiReview.riskLevel === "MEDIUM"
                            ? "中风险提醒"
                            : "低风险合规"}
                        {" · "}
                        {aiReview.confidenceScore}分
                      </StatusBadge>
                      <StatusBadge tone={aiReview.recommendation === "APPROVE" ? "success" : "warning"}>
                        {aiReview.recommendation === "APPROVE" ? "AI 建议通过" : "建议谨慎复核"}
                      </StatusBadge>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {aiReview?.suggestedComment && myPendingTask && canWriteTask && (
                    <Button
                      variant="primary"
                      size="xs"
                      onClick={() => {
                        setComment(aiReview.suggestedComment);
                        toast.success("已将 AI 建议审批意见填入办理台");
                      }}
                    >
                      一键填入审批意见
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="xs"
                    loading={aiReviewQuery.isFetching}
                    onClick={() => void aiReviewQuery.refetch()}
                  >
                    <RefreshCw className="h-3 w-3" />
                    重新审单
                  </Button>
                </div>
              </div>

              {aiReviewQuery.isLoading ? (
                <div className="text-xs text-fg-muted">AI 正在核验表单要素、金额红线、重复提报与制度知识库…</div>
              ) : aiReview ? (
                <div className="flex flex-col gap-2.5 text-xs">
                  <p className="leading-relaxed text-fg">{aiReview.summary}</p>
                  {aiReview.checkItems.length > 0 && (
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {aiReview.checkItems.map((item) => (
                        <div
                          key={item.code}
                          className="flex items-start gap-2 rounded-lg border border-line-subtle bg-surface/90 p-2"
                        >
                          {item.status === "PASS" ? (
                            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          ) : item.status === "FAIL" ? (
                            <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" />
                          ) : (
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                          )}
                          <div className="min-w-0">
                            <div className="font-medium text-fg">{item.title}</div>
                            <div className="mt-0.5 text-[11px] leading-relaxed text-fg-muted">{item.detail}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {aiReview.citations && aiReview.citations.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] text-fg-muted">
                      <BookOpen className="h-3 w-3 text-brand" />
                      <span>制度依据：</span>
                      {aiReview.citations.map((c) => (
                        <span
                          key={c.citationNo}
                          className="rounded-full border border-line bg-surface px-2 py-0.5 text-fg-secondary"
                          title={c.excerpt}
                        >
                          [{c.citationNo}] {c.docName}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-fg-muted">点击「重新审单」获取 AI 合规风控结论</div>
              )}
            </SurfaceCard>

            {/* Pending CC Notice Quick Mark Read */}
            {myPendingCcTask && canWriteTask && (
              <InlineAlert tone="info" title="您有一条抄送知会待阅">
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span>抄送环节：{myPendingCcTask.nodeName}</span>
                  <Button
                    variant="primary"
                    size="xs"
                    loading={handleTaskMutation.isPending}
                    onClick={() =>
                      handleTaskMutation.mutate({
                        taskId: myPendingCcTask.id,
                        payload: { action: "READ", comment: "已查阅知悉" }
                      })
                    }
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    确认已阅
                  </Button>
                </div>
              </InlineAlert>
            )}

            {/* Inline Task Action Workbench */}
            {myPendingTask && canWriteTask && (
              <SurfaceCard padding="md" className="border-brand-border bg-brand-soft/25">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <UserCheck className="h-4 w-4 text-brand" />
                    <span className="text-[13.5px] font-semibold text-fg">
                      待办审批办理台 · {myPendingTask.nodeName}
                    </span>
                  </div>
                  <StatusBadge tone="warning" dot>
                    {myPendingTask.nodeType === "DELEGATE" ? "受托代审任务" : "当前待您处理"}
                  </StatusBadge>
                </div>

                <div className="mt-3 flex flex-col gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-fg-secondary">
                      审批意见（驳回或退回时必填）
                    </label>
                    <Textarea
                      rows={3}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="请输入您的审批核验意见、补充要求或驳回原因..."
                    />
                  </div>

                  {/* Primary & Collaboration Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {myPendingTask.nodeType === "DELEGATE" ? (
                        <Button
                          variant="primary"
                          size="sm"
                          loading={handleTaskMutation.isPending}
                          onClick={() => submitPrimaryAction("DELEGATE_RESOLVE")}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          完成代审并交回主审人
                        </Button>
                      ) : (
                        <>
                          <Button
                            variant="primary"
                            size="sm"
                            loading={handleTaskMutation.isPending}
                            onClick={() => submitPrimaryAction("AGREE")}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            同意通过
                          </Button>
                          <Button
                            variant="dangerOutline"
                            size="sm"
                            loading={handleTaskMutation.isPending}
                            onClick={() => submitPrimaryAction("REJECT")}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            驳回终止
                          </Button>
                          <Button
                            variant={rollbackExpanded ? "soft" : "outline"}
                            size="sm"
                            onClick={() => setRollbackExpanded((prev) => !prev)}
                          >
                            <CornerUpLeft className="h-3.5 w-3.5" />
                            退回节点
                          </Button>
                        </>
                      )}
                    </div>

                    {myPendingTask.nodeType !== "DELEGATE" && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => {
                            setCollabUserId("");
                            setCollabComment(comment);
                            setCollabMode("TRANSFER");
                          }}
                        >
                          <Forward className="h-3.5 w-3.5" />
                          转办
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => {
                            setCollabUserId("");
                            setCollabComment(comment);
                            setCollabMode("DELEGATE");
                          }}
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          委派
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => {
                            setCollabUserId("");
                            setAddSignType("AFTER");
                            setCollabComment(comment);
                            setCollabMode("ADD_SIGN");
                          }}
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          加签
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Inline Rollback Target Node Picker */}
                  {rollbackExpanded && (
                    <div className="flex flex-col gap-2.5 rounded-xl border border-warning-border bg-surface p-3">
                      <div className="text-xs font-semibold text-fg">选择退回目标历史节点</div>
                      {rollbackNodesQuery.isLoading ? (
                        <Skeleton className="h-9 w-full" />
                      ) : rollbackNodes.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="min-w-[240px] flex-1">
                            <Select
                              value={selectedRollbackValue}
                              onValueChange={setSelectedRollbackValue}
                              placeholder="请选择退回目标节点"
                              options={rollbackNodes.map((node) => ({
                                value: `${node.nodeId}::${node.nodeName}`,
                                label: `${node.nodeName}${node.assigneeName ? ` · ${node.assigneeName}` : ""}`
                              }))}
                            />
                          </div>
                          <Button
                            variant="danger"
                            size="sm"
                            loading={handleTaskMutation.isPending}
                            onClick={submitRollback}
                          >
                            确认退回
                          </Button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted">
                          <span>暂无可选历史指定节点，可直接退回至上一办理环节。</span>
                          <Button
                            variant="dangerOutline"
                            size="xs"
                            loading={handleTaskMutation.isPending}
                            onClick={submitRollback}
                          >
                            退回上一环节
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </SurfaceCard>
            )}

            {/* Approval Audit Logs & Flowable Engine Execution Trace */}
            <SurfaceCard padding="md" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SegmentedTabs<TraceTab>
                  size="sm"
                  value={traceTab}
                  onChange={setTraceTab}
                  options={[
                    {
                      value: "logs",
                      label: (
                        <span className="inline-flex items-center gap-1.5">
                          <History className="h-3.5 w-3.5" />
                          审批流转日志
                        </span>
                      ),
                      badge: detail.logs.length
                    },
                    {
                      value: "flowable",
                      label: (
                        <span className="inline-flex items-center gap-1.5">
                          <Activity className="h-3.5 w-3.5" />
                          Flowable 引擎轨迹
                        </span>
                      ),
                      badge: flowableTrace?.traceList?.length ?? 0
                    }
                  ]}
                />
                {flowableTrace?.engineType && (
                  <StatusBadge tone="primary">{flowableTrace.engineType}</StatusBadge>
                )}
              </div>

              {traceTab === "logs" ? (
                detail.logs.length === 0 ? (
                  <EmptyState title="暂无审批日志记录" className="py-6" />
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {detail.logs.map((log) => {
                      const actionMeta = getActionMeta(log.action);
                      return (
                        <div
                          key={log.id}
                          className="flex items-start justify-between gap-3 rounded-lg border border-line-subtle bg-surface-subtle/50 px-3 py-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <StatusBadge tone={actionMeta.tone}>
                                {log.actionLabel || actionMeta.label}
                              </StatusBadge>
                              <span className="text-[13px] font-medium text-fg">
                                {localizeWorkflowNodeName(log.nodeName)}
                              </span>
                              <span className="text-xs text-fg-muted">经办人：{log.operatorName}</span>
                            </div>
                            {log.comment && (
                              <p className="mt-1.5 text-xs leading-relaxed text-fg-secondary">
                                {log.comment}
                              </p>
                            )}
                          </div>
                          <span className="shrink-0 text-[11.5px] tabular-nums text-fg-muted">
                            {formatDateTime(log.createdAt)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : traceQuery.isLoading ? (
                <Skeleton className="h-28 w-full" />
              ) : !flowableTrace || flowableTrace.traceList.length === 0 ? (
                <EmptyState
                  title="暂无 Flowable 引擎轨迹数据"
                  description="该流程实例可能尚未同步底层引擎历史节点或未关联 Flowable 实例号。"
                  className="py-6"
                />
              ) : (
                <div className="flex flex-col gap-2">
                  {flowableTrace.traceList.map((item, idx) => (
                    <div
                      key={`${item.activityId}_${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-subtle bg-surface-subtle/50 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge tone={item.completed ? "success" : "warning"} dot>
                            {item.completed ? "已完成" : "执行中"}
                          </StatusBadge>
                          <span className="font-medium text-fg">
                            {localizeWorkflowNodeName(item.activityName || item.activityId)}
                          </span>
                          <span className="rounded bg-surface px-1.5 py-0.5 text-[10.5px] text-fg-muted">
                            {localizeWorkflowNodeName(item.activityType)}
                          </span>
                          {item.assignee && (
                            <span className="text-fg-muted">办理人：{item.assignee}</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 tabular-nums text-[11.5px] text-fg-muted">
                        <span>{formatDateTime(item.startTime)}</span>
                        {item.durationInMillis !== undefined && (
                          <span className="font-medium text-fg-secondary">
                            耗时 {formatDurationMs(item.durationInMillis)}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>
          </div>
        )}
      </WorkspaceDrawer>

      {/* Enterprise Collaboration Modal: Transfer / Delegate / Add Sign */}
      <ModalDialog
        open={collabMode !== null}
        onOpenChange={(v) => {
          if (!v) setCollabMode(null);
        }}
        maxWidth="460px"
        title={
          collabMode === "TRANSFER"
            ? "转办审批任务"
            : collabMode === "DELEGATE"
              ? "委派他人代审"
              : "加签会签协作"
        }
        description={
          collabMode === "TRANSFER"
            ? "将当前审批任务全权移交由其他企业成员办理"
            : collabMode === "DELEGATE"
              ? "委托同事协助核验并出具意见，完成后交回原主审人终审"
              : "在当前审批环节前或后临时增加协办会签人"
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setCollabMode(null)}>
              取消
            </Button>
            <Button
              variant="primary"
              loading={handleTaskMutation.isPending}
              onClick={submitCollab}
            >
              确认提交
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">
              选择目标企业成员 <span className="text-danger">*</span>
            </label>
            <Select
              value={collabUserId || undefined}
              onValueChange={setCollabUserId}
              placeholder={usersQuery.isLoading ? "加载企业通讯录..." : "请选择协作人员"}
              options={candidateUsers.map((u) => ({
                value: String(u.id),
                label: `${u.nickname || u.username} (${u.username})`
              }))}
            />
          </div>

          {collabMode === "ADD_SIGN" && (
            <div>
              <label className="mb-1 block text-xs font-medium text-fg-secondary">加签方式</label>
              <Select
                value={addSignType}
                onValueChange={(val) => setAddSignType(val as "BEFORE" | "AFTER")}
                options={[
                  { value: "AFTER", label: "后加签（我审批后再由协办人确认）" },
                  { value: "BEFORE", label: "前加签（先由协办人审批再回到我）" }
                ]}
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">协作说明</label>
            <Textarea
              rows={3}
              value={collabComment}
              onChange={(e) => setCollabComment(e.target.value)}
              placeholder="补充业务背景或协办要求（选填）"
            />
          </div>
        </div>
      </ModalDialog>

      {/* Urge / Cancel Modal */}
      <ModalDialog
        open={auxMode !== null}
        onOpenChange={(v) => {
          if (!v) setAuxMode(null);
        }}
        maxWidth="440px"
        title={auxMode === "URGE" ? "加急催办审批" : "确认撤回申请"}
        description={
          auxMode === "URGE"
            ? "系统将通过站内通知实时提醒当前待办环节的审批负责人"
            : "撤回后当前流转中的审批单将终止，不可恢复"
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setAuxMode(null)}>
              取消
            </Button>
            <Button
              variant={auxMode === "CANCEL" ? "danger" : "primary"}
              loading={urgeMutation.isPending || cancelMutation.isPending}
              onClick={() => {
                if (!detail) return;
                if (auxMode === "URGE") {
                  urgeMutation.mutate({ id: detail.instance.id, note: auxComment.trim() || undefined });
                } else if (auxMode === "CANCEL") {
                  cancelMutation.mutate({
                    id: detail.instance.id,
                    reason: auxComment.trim() || undefined
                  });
                }
              }}
            >
              {auxMode === "URGE" ? "发送催办" : "确认撤回"}
            </Button>
          </>
        }
      >
        <div>
          <label className="mb-1 block text-xs font-medium text-fg-secondary">
            {auxMode === "URGE" ? "催办附言" : "撤回理由（选填）"}
          </label>
          <Textarea
            rows={3}
            value={auxComment}
            onChange={(e) => setAuxComment(e.target.value)}
            placeholder={auxMode === "URGE" ? "请输入催办留言" : "请输入撤回原因说明"}
          />
        </div>
      </ModalDialog>
    </>
  );
}
