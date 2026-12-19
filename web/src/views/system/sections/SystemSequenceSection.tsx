import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Pencil, Play, RotateCcw } from "lucide-react";
import {
  fetchSequenceRules,
  generateNextSequence,
  resetSequenceRule,
  updateSequenceRule,
  type SequenceRuleItem
} from "@saas-basics/core-sdk/api/system";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  ConfirmDialog,
  Input,
  ModalDialog,
  ProDataTable,
  Select,
  StatusBadge,
  SurfaceCard
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";

export function SystemSequenceSection() {
  const qc = useQueryClient();
  const canWrite = useAuthStore(
    (s) => s.hasPermission("system:sequence:write") || s.hasPermission("system:config:write")
  );
  const [editing, setEditing] = useState<SequenceRuleItem | null>(null);
  const [resetting, setResetting] = useState<SequenceRuleItem | null>(null);
  const [form, setForm] = useState({
    name: "",
    prefix: "",
    datePattern: "yyyyMMdd",
    seqLength: 4,
    step: 1,
    resetCycle: "DAILY",
    status: "ENABLED"
  });

  const seqQuery = useQuery({
    queryKey: ["system", "sequences"],
    queryFn: fetchSequenceRules
  });

  const saveMut = useMutation({
    mutationFn: () => updateSequenceRule(editing!.id, form),
    onSuccess: () => {
      toast.success("编码规则已更新");
      setEditing(null);
      void qc.invalidateQueries({ queryKey: ["system", "sequences"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "更新编码规则失败"))
  });

  const nextMut = useMutation({
    mutationFn: (code: string) => generateNextSequence(code),
    onSuccess: (res) => {
      toast.success(`已取号：${res.generatedValue}`);
      void qc.invalidateQueries({ queryKey: ["system", "sequences"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "模拟取号失败"))
  });

  const resetMut = useMutation({
    mutationFn: (code: string) => resetSequenceRule(code),
    onSuccess: () => {
      toast.success("流水号计数器已归零");
      setResetting(null);
      void qc.invalidateQueries({ queryKey: ["system", "sequences"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "归零失败"))
  });

  const columns: ColumnDef<SequenceRuleItem, unknown>[] = [
    {
      accessorKey: "name",
      header: "规则名称 / 编码",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.name}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.code}</div>
        </div>
      )
    },
    {
      accessorKey: "sample",
      header: "格式样例",
      cell: ({ row }) => <span className="font-mono text-xs text-brand-text">{row.original.sample || row.original.pattern}</span>
    },
    {
      accessorKey: "currentSeq",
      header: "当前序号",
      size: 96,
      meta: { align: "right" },
      cell: ({ row }) => <span className="tabular-nums font-medium">{Number(row.original.currentSeq ?? 0).toLocaleString()}</span>
    },
    {
      accessorKey: "resetCycle",
      header: "重置周期",
      size: 98,
      meta: { align: "center" },
      cell: ({ row }) => <StatusBadge tone="neutral">{row.original.resetCycle}</StatusBadge>
    },
    {
      accessorKey: "status",
      header: "状态",
      size: 86,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.status === "ENABLED" ? "success" : "neutral"} dot>
          {row.original.status === "ENABLED" ? "启用" : "停用"}
        </StatusBadge>
      )
    },
    {
      id: "ops",
      header: "操作",
      size: 168,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <div className="inline-flex gap-1">
            <Button
              variant="soft"
              size="xs"
              loading={nextMut.isPending}
              onClick={() => nextMut.mutate(row.original.code)}
            >
              <Play className="h-3 w-3" />
              取号
            </Button>
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() => {
                setEditing(row.original);
                setForm({
                  name: row.original.name,
                  prefix: row.original.prefix,
                  datePattern: row.original.datePattern,
                  seqLength: row.original.seqLength,
                  step: row.original.step,
                  resetCycle: row.original.resetCycle,
                  status: row.original.status
                });
              }}
              title="编辑规则"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() => setResetting(row.original)}
              title="计数器归零"
            >
              <RotateCcw className="h-3.5 w-3.5 text-warning" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  return (
    <SurfaceCard>
      <ProDataTable
        tableId="system-sequences"
        data={seqQuery.data ?? []}
        columns={columns}
        loading={seqQuery.isLoading}
        searchPlaceholder="搜索业务单号规则名称或编码..."
      />

      <ModalDialog
        open={Boolean(editing)}
        onOpenChange={(o) => !o && setEditing(null)}
        title={`编辑编码规则 · ${editing?.code ?? ""}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setEditing(null)}>取消</Button>
            <Button variant="primary" loading={saveMut.isPending} onClick={() => saveMut.mutate()}>保存规则</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="规则名称" />
          <div className="grid grid-cols-2 gap-3">
            <Input value={form.prefix} onChange={(e) => setForm({ ...form, prefix: e.target.value })} placeholder="前缀如 ORD-" />
            <Input value={form.datePattern} onChange={(e) => setForm({ ...form, datePattern: e.target.value })} placeholder="日期格式 yyyyMMdd" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Input type="number" value={form.seqLength} onChange={(e) => setForm({ ...form, seqLength: Number(e.target.value) || 4 })} placeholder="长度" />
            <Input type="number" value={form.step} onChange={(e) => setForm({ ...form, step: Number(e.target.value) || 1 })} placeholder="步长" />
            <Select
              value={form.resetCycle}
              onValueChange={(v) => setForm({ ...form, resetCycle: v })}
              options={[
                { value: "DAILY", label: "按日重置" },
                { value: "MONTHLY", label: "按月重置" },
                { value: "YEARLY", label: "按年重置" },
                { value: "NEVER", label: "永不重置" }
              ]}
            />
          </div>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(resetting)}
        onOpenChange={(o) => !o && setResetting(null)}
        title="确认重置流水号计数器？"
        description={`将规则「${resetting?.name} (${resetting?.code})」的当前序号归零，请确认不会引发历史单号冲突。`}
        danger
        loading={resetMut.isPending}
        onConfirm={() => {
          if (resetting) resetMut.mutate(resetting.code);
        }}
      />
    </SurfaceCard>
  );
}
