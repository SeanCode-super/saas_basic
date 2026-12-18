import { useEffect, useState } from "react";
import { toast } from "sonner";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { Button, ConfirmDialog, Input, ModalDialog, Select } from "@saas-basics/ui";
import {
  batchHandoverOpportunities,
  listHandoverLogs,
  type HandoverLogItem
} from "../../api";

export interface ReBatchHandoverDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teamUsers: Array<{ id: number; username?: string; nickname?: string }>;
  onDone?: () => void;
}

export function ReBatchHandoverDialog({ open, onOpenChange, teamUsers, onDone }: ReBatchHandoverDialogProps) {
  const [saving, setSaving] = useState(false);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logs, setLogs] = useState<HandoverLogItem[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [fromUserId, setFromUserId] = useState<number | undefined>();
  const [toUserId, setToUserId] = useState<number | undefined>();
  const [reason, setReason] = useState("顾问离职/调岗，在途客户资产全量交接");

  const loadLogs = async () => {
    setLoadingLogs(true);
    try {
      setLogs(await listHandoverLogs());
    } catch {
      setLogs([]);
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    if (open) {
      void loadLogs();
    }
  }, [open]);

  const requestSubmit = () => {
    if (!fromUserId || !toUserId) {
      toast.warning("请选择转出顾问和接手顾问");
      return;
    }
    if (fromUserId === toUserId) {
      toast.warning("转出顾问与接手顾问不能为同一人");
      return;
    }
    if (!reason.trim()) {
      toast.warning("请填写交接原因（写入审计台账）");
      return;
    }
    setConfirmOpen(true);
  };

  const executeHandover = async () => {
    if (!fromUserId || !toUserId) return;
    setConfirmOpen(false);
    setSaving(true);
    try {
      const res = await batchHandoverOpportunities({
        fromUserId,
        toUserId,
        reason: reason.trim()
      });
      toast.success(
        `交接完成：已移交客户 ${res.opportunityCount} 位、待办计划 ${res.planCount} 条、预约带看 ${res.visitCount} 场`
      );
      await loadLogs();
      onDone?.();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "交接失败"));
    } finally {
      setSaving(false);
    }
  };

  const userOptions = [
    { value: "__NONE__", label: "请选择顾问" },
    ...teamUsers.map((u) => ({
      value: String(u.id),
      label: `${u.nickname || u.username} (#${u.id})`
    }))
  ];

  return (
    <>
      <ModalDialog
        open={open}
        onOpenChange={onOpenChange}
        title="防飞单 · 离职/调岗一键客户资产交接"
        maxWidth="720px"
      >
        <div className="flex flex-col gap-3 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">转出顾问 *</label>
              <Select
                size="sm"
                value={fromUserId ? String(fromUserId) : "__NONE__"}
                onValueChange={(v) => setFromUserId(v === "__NONE__" ? undefined : Number(v))}
                placeholder="选择转出人"
                options={userOptions}
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">接手顾问 *</label>
              <Select
                size="sm"
                value={toUserId ? String(toUserId) : "__NONE__"}
                onValueChange={(v) => setToUserId(v === "__NONE__" ? undefined : Number(v))}
                placeholder="选择接手人"
                options={userOptions}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">交接说明 *</label>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="填写离职/调岗原因，写入审计日志"
            />
          </div>

          <div>
            <Button variant="primary" size="sm" loading={saving} onClick={requestSubmit}>
              立即执行一键全量交接
            </Button>
          </div>

          <div className="mt-1 border-t border-line pt-3">
            <h4 className="mb-2 text-[13.5px] font-semibold text-fg">历史交接审计台账</h4>
            {loadingLogs ? (
              <div className="sb-delayed-loading py-6 text-center text-fg-muted">正在读取历史交接台账…</div>
            ) : (
              <div className="max-h-[220px] overflow-auto rounded-lg border border-line">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-surface-subtle text-fg-muted">
                    <tr className="border-b border-line">
                      <th className="w-[145px] px-2.5 py-1.5 font-medium">时间</th>
                      <th className="w-[95px] px-2.5 py-1.5 font-medium">转出人</th>
                      <th className="w-[95px] px-2.5 py-1.5 font-medium">接手人</th>
                      <th className="w-[165px] px-2.5 py-1.5 font-medium">移交资产</th>
                      <th className="px-2.5 py-1.5 font-medium">交接原因</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-fg-muted">
                          暂无历史交接记录
                        </td>
                      </tr>
                    ) : (
                      logs.map((row) => (
                        <tr key={row.id} className="border-b border-line-subtle last:border-b-0">
                          <td className="px-2.5 py-1.5 tabular-nums text-fg-secondary">
                            {String(row.createdAt || "").replace("T", " ").slice(0, 16)}
                          </td>
                          <td className="px-2.5 py-1.5 text-fg">{row.fromUserName}</td>
                          <td className="px-2.5 py-1.5 text-fg">{row.toUserName}</td>
                          <td className="px-2.5 py-1.5 tabular-nums text-fg-secondary">
                            客户 {row.opportunityCount} · 计划 {row.planCount} · 带看 {row.visitCount}
                          </td>
                          <td className="max-w-[200px] truncate px-2.5 py-1.5 text-fg-secondary" title={row.reason}>
                            {row.reason}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="确认一键交接"
        description="确认将该顾问名下全部在途客户、待办跟进计划及未完成预约带看一键交接给目标顾问吗？此操作将写入防飞单审计日志。"
        confirmLabel="确认执行"
        danger
        loading={saving}
        onConfirm={() => void executeHandover()}
      />
    </>
  );
}

export default ReBatchHandoverDialog;
