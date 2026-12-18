import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Bell, CheckCircle2, Plus, Sparkles } from "lucide-react";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  Input,
  KpiStrip,
  ModalDialog,
  ProDataTable,
  Select,
  StatusBadge,
  SurfaceCard
} from "@saas-basics/ui";
import {
  completeReWorkPlan,
  createReWorkPlan,
  getAdvisorDailyActions,
  listReAlerts,
  listReDailyVisits,
  listReNotifications,
  listReWorkPlans,
  type ReWorkPlanRow
} from "../../api";

interface Props {
  onOpenAi: (opportunityId?: number, label?: string) => void;
}

const REMINDER_PAGE_SIZE = 5;

function resolveReminderTarget(category?: string, bizType?: string): string {
  const key = `${category || ""}_${bizType || ""}`.toUpperCase();
  if (key.includes("POOL") || key.includes("CLAIM")) return "/apps/real_estate/customers/pool";
  if (key.includes("VISIT") || key.includes("INVIT")) return "/apps/real_estate/visits/records";
  if (key.includes("ORDER") || key.includes("CONTRACT") || key.includes("QUOTE")) return "/apps/real_estate/contracts/orders";
  if (key.includes("PROJECT") || key.includes("UNIT")) return "/apps/real_estate/projects/list";
  if (key.includes("FUND") || key.includes("RECEIPT")) return "/apps/real_estate/funds/receipts";
  return "/apps/real_estate/customers/families";
}

export function ReWorkbenchSection({ onOpenAi }: Props) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [reminderPage, setReminderPage] = useState(1);
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [planForm, setPlanForm] = useState({
    title: "",
    taskType: "FOLLOW_UP",
    planDate: today,
    priority: "HIGH"
  });

  const plansQ = useQuery({ queryKey: ["re", "work-plans", today], queryFn: () => listReWorkPlans(today) });
  const visitsQ = useQuery({ queryKey: ["re", "daily-visits", today], queryFn: () => listReDailyVisits(today) });
  const alertsQ = useQuery({ queryKey: ["re", "alerts"], queryFn: listReAlerts });
  const notifsQ = useQuery({ queryKey: ["re", "notifications"], queryFn: () => listReNotifications({}) });
  const aiActionsQ = useQuery({ queryKey: ["re", "advisor-daily-actions"], queryFn: getAdvisorDailyActions });

  const completePlanMut = useMutation({
    mutationFn: (id: number) => completeReWorkPlan(id, "已完成处理"),
    onSuccess: () => {
      toast.success("待办任务已完成，工作台与菜单计数已同步刷新");
      void qc.invalidateQueries({ queryKey: ["re", "work-plans"] });
      void qc.invalidateQueries({ queryKey: ["re", "alerts"] });
      void qc.invalidateQueries({ queryKey: ["re", "notifications"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "完成待办失败"))
  });

  const createPlanMut = useMutation({
    mutationFn: () =>
      createReWorkPlan({
        title: planForm.title.trim(),
        taskType: planForm.taskType,
        planDate: planForm.planDate,
        priority: planForm.priority,
        allDay: true
      }),
    onSuccess: () => {
      toast.success("工作计划已添加");
      setPlanModalOpen(false);
      setPlanForm({ title: "", taskType: "FOLLOW_UP", planDate: today, priority: "HIGH" });
      void qc.invalidateQueries({ queryKey: ["re", "work-plans"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "新建计划失败"))
  });

  const plans = plansQ.data ?? [];
  const pendingPlans = plans.filter((p) => p.status !== "DONE" && p.status !== "COMPLETED");
  const reminders = useMemo(() => {
    const list: Array<{ id: string; title: string; subtitle: string; target: string; level: string }> = [];
    (notifsQ.data ?? []).forEach((n, idx) => {
      list.push({
        id: `n-${n.id ?? idx}`,
        title: n.title || "业务提醒",
        subtitle: n.sanitizedBody || n.createdAt || "",
        target: resolveReminderTarget(n.eventType, n.target?.kind),
        level: n.readFlag ? "INFO" : "HIGH"
      });
    });
    (alertsQ.data ?? []).forEach((a, idx) => {
      list.push({
        id: `a-${idx}`,
        title: a.title || a.category || "业务预警",
        subtitle: `${a.targetType} #${a.targetId}`,
        target: resolveReminderTarget(a.category, a.targetType),
        level: a.severity || "HIGH"
      });
    });
    return list;
  }, [notifsQ.data, alertsQ.data]);

  const totalReminderPages = Math.max(1, Math.ceil(reminders.length / REMINDER_PAGE_SIZE));
  const pagedReminders = reminders.slice((reminderPage - 1) * REMINDER_PAGE_SIZE, reminderPage * REMINDER_PAGE_SIZE);

  const planCols: ColumnDef<ReWorkPlanRow, unknown>[] = [
    {
      accessorKey: "title",
      header: "待办事项",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.title}</div>
          <div className="text-[11px] text-fg-muted">{row.original.planDate} · {row.original.taskType}</div>
        </div>
      )
    },
    {
      accessorKey: "priority",
      header: "优先级",
      size: 86,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.priority === "HIGH" || row.original.priority === "URGENT" ? "danger" : "neutral"}>
          {row.original.priority}
        </StatusBadge>
      )
    },
    {
      accessorKey: "status",
      header: "状态",
      size: 92,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.status === "DONE" || row.original.status === "COMPLETED" ? "success" : "warning"}>
          {row.original.status}
        </StatusBadge>
      )
    },
    {
      id: "ops",
      header: "操作",
      size: 100,
      meta: { align: "right" },
      cell: ({ row }) =>
        row.original.status !== "DONE" && row.original.status !== "COMPLETED" ? (
          <Button variant="soft" size="xs" loading={completePlanMut.isPending} onClick={() => completePlanMut.mutate(row.original.id)}>
            <CheckCircle2 className="h-3.5 w-3.5" />
            完成
          </Button>
        ) : (
          <span className="text-xs text-fg-muted">已闭环</span>
        )
    }
  ];

  return (
    <div className="flex flex-col gap-4">
      <KpiStrip
        columns={4}
        items={[
          { label: "今日待处理计划", value: pendingPlans.length, tone: "brand" },
          { label: "今日排期带看", value: visitsQ.data?.length ?? 0, tone: "success" },
          { label: "智能业务提醒", value: reminders.length, tone: "warning" },
          { label: "AI 建议推进动作", value: aiActionsQ.data?.items?.length ?? 0, tone: "brand" }
        ]}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px] items-start">
        {/* Left: Today's Work Plans + AI Priority Queue */}
        <div className="flex flex-col gap-4 min-w-0">
          <SurfaceCard>
            <ProDataTable
              tableId="re-work-plans"
              data={pendingPlans}
              columns={planCols}
              loading={plansQ.isLoading}
              enableColumnToggle={false}
              emptyText="今日待办已全部清零"
              toolbarRight={
                <Button variant="primary" size="xs" onClick={() => setPlanModalOpen(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  新建待办
                </Button>
              }
            />
          </SurfaceCard>

          {(aiActionsQ.data?.items ?? []).length > 0 && (
            <SurfaceCard className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                  <Sparkles className="h-4 w-4 text-brand" />
                  AI 顾问今日优先动作清单
                </div>
                <Button variant="soft" size="xs" onClick={() => onOpenAi()}>
                  打开 AI 工具箱
                </Button>
              </div>
              <div className="flex flex-col gap-2">
                {(aiActionsQ.data?.items ?? []).slice(0, 5).map((act, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between gap-2 rounded-xl border border-line-subtle bg-surface-subtle px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-fg">{act.customerName} · {act.actionGoal}</div>
                      <div className="truncate text-fg-secondary">{act.whyNow}</div>
                    </div>
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => onOpenAi(act.opportunityId, act.customerName)}
                    >
                      AI 辅助
                    </Button>
                  </div>
                ))}
              </div>
            </SurfaceCard>
          )}
        </div>

        {/* Right: Paginated Smart Reminder Center with Clean Direct Entry Buttons */}
        <SurfaceCard className="flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-line-subtle pb-2.5">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-fg">
              <Bell className="h-4 w-4 text-brand" />
              智能业务提醒中心 ({reminders.length})
            </div>
            <span className="text-[11px] text-fg-muted">
              {reminderPage} / {totalReminderPages}
            </span>
          </div>
          {pagedReminders.length === 0 ? (
            <div className="py-8 text-center text-xs text-fg-muted">暂无未处理业务提醒</div>
          ) : (
            <div className="flex flex-col gap-2">
              {pagedReminders.map((r) => (
                <div
                  key={r.id}
                  onClick={() => navigate(r.target)}
                  className="flex flex-col gap-1 rounded-xl border border-line-subtle bg-surface-subtle p-3 text-xs transition-colors hover:border-brand-border hover:bg-brand-soft/40 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-fg">{r.title}</span>
                    <StatusBadge tone={r.level === "HIGH" || r.level === "URGENT" ? "danger" : "primary"}>
                      前往处理
                    </StatusBadge>
                  </div>
                  {r.subtitle && <div className="line-clamp-2 text-[11.5px] text-fg-secondary">{r.subtitle}</div>}
                </div>
              ))}
            </div>
          )}
          {totalReminderPages > 1 && (
            <div className="flex items-center justify-between border-t border-line-subtle pt-2.5">
              <Button
                variant="outline"
                size="xs"
                disabled={reminderPage <= 1}
                onClick={() => setReminderPage((p) => Math.max(1, p - 1))}
              >
                上一页
              </Button>
              <Button
                variant="outline"
                size="xs"
                disabled={reminderPage >= totalReminderPages}
                onClick={() => setReminderPage((p) => Math.min(totalReminderPages, p + 1))}
              >
                下一页
              </Button>
            </div>
          )}
        </SurfaceCard>
      </div>

      <ModalDialog
        open={planModalOpen}
        onOpenChange={setPlanModalOpen}
        title="新建今日工作待办"
        footer={
          <>
            <Button variant="outline" onClick={() => setPlanModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={createPlanMut.isPending} onClick={() => createPlanMut.mutate()}>
              保存计划
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input value={planForm.title} onChange={(e) => setPlanForm({ ...planForm, title: e.target.value })} placeholder="待办任务标题" />
          <div className="grid grid-cols-2 gap-3">
            <Select
              value={planForm.taskType}
              onValueChange={(v) => setPlanForm({ ...planForm, taskType: v })}
              options={[
                { value: "FOLLOW_UP", label: "客户回访" },
                { value: "VISIT", label: "预约带看" },
                { value: "SIGNING", label: "签约推进" }
              ]}
            />
            <Select
              value={planForm.priority}
              onValueChange={(v) => setPlanForm({ ...planForm, priority: v })}
              options={[
                { value: "HIGH", label: "高优先" },
                { value: "MEDIUM", label: "普通" },
                { value: "LOW", label: "低优先" }
              ]}
            />
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
