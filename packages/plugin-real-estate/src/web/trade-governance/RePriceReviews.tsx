import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, InlineAlert, StatusBadge, SurfaceCard } from "@saas-basics/ui";
import { postReview, readReview, type PriceReview } from "../../api";
import { DataTableShell, PromptModal, TD_CLS, TH_CLS, errMsg, useCurrentAuth } from "./_shared";

const STATES: Record<string, { label: string; tone: "warning" | "success" | "danger" }> = {
  PENDING: { label: "待复核", tone: "warning" },
  APPROVED: { label: "已生效", tone: "success" },
  REJECTED: { label: "已退回", tone: "danger" }
};

export interface RePriceReviewsProps {
  projectId: number;
  onChanged?: () => void;
}

export function RePriceReviews({ projectId, onChanged }: RePriceReviewsProps) {
  const { hasPermission } = useCurrentAuth();
  const canReview = hasPermission("biz_real_estate:team") || hasPermission("biz_real_estate:governance");

  const [rows, setRows] = useState<PriceReview[]>([]);
  const [error, setError] = useState("");
  const [reviewAction, setReviewAction] = useState<{ row: PriceReview; approve: boolean } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!projectId) return;
    setError("");
    try {
      const data = await readReview<PriceReview[]>(`projects/${projectId}/price-proposals`);
      setRows(data || []);
    } catch (e) {
      setError(errMsg(e, "读取变价复核列表失败"));
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const confirmReview = async (note: string) => {
    if (!reviewAction) return;
    setSubmitting(true);
    try {
      await postReview(`price-proposals/${reviewAction.row.id}/review`, {
        approve: reviewAction.approve,
        note
      });
      setReviewAction(null);
      await load();
      onChanged?.();
      toast.success(reviewAction.approve ? "已更新房价并通知受影响的顾问" : "已退回");
    } catch (e) {
      toast.error(errMsg(e, "复核提交失败"));
    } finally {
      setSubmitting(false);
    }
  };

  const money = (n: number) => Number(n).toLocaleString("zh-CN");

  return (
    <SurfaceCard>
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-fg">变价复核</h3>
        <p className="mt-0.5 text-xs text-fg-secondary">导入已有房号的新价格后在这里复核。通过后房价才对销售生效。</p>
      </div>
      {error ? (
        <InlineAlert tone="danger" title={error} />
      ) : (
        <DataTableShell>
          <thead>
            <tr>
              <th className={TH_CLS}>房号</th>
              <th className={TH_CLS}>当前总价（元）</th>
              <th className={TH_CLS}>申请总价（元）</th>
              <th className={TH_CLS}>处理状态</th>
              <th className={TH_CLS}>审核依据</th>
              {canReview && <th className={TH_CLS}>办理</th>}
            </tr>
          </thead>
          <tbody>
            {!rows.length ? (
              <tr>
                <td colSpan={canReview ? 6 : 5} className="py-8 text-center text-xs text-fg-muted">
                  暂无变价申请
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const st = STATES[row.status];
                return (
                  <tr key={row.id} className="hover:bg-surface-hover/50">
                    <td className={TD_CLS}>{row.unitLabel}</td>
                    <td className={`${TD_CLS} tabular-nums`}>{money(row.oldTotal)}</td>
                    <td className={`${TD_CLS} tabular-nums font-medium`}>{money(row.totalPrice)}</td>
                    <td className={TD_CLS}>
                      <StatusBadge tone={st?.tone ?? "neutral"}>{st?.label ?? row.status}</StatusBadge>
                    </td>
                    <td className={TD_CLS}>{row.note || "-"}</td>
                    {canReview && (
                      <td className={TD_CLS}>
                        {row.status === "PENDING" && (
                          <div className="flex items-center gap-2">
                            <Button
                              variant="link"
                              size="xs"
                              onClick={() => setReviewAction({ row, approve: true })}
                            >
                              核准
                            </Button>
                            <Button
                              variant="ghost"
                              size="xs"
                              onClick={() => setReviewAction({ row, approve: false })}
                            >
                              退回
                            </Button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </DataTableShell>
      )}

      <PromptModal
        open={Boolean(reviewAction)}
        onOpenChange={(o) => {
          if (!o) setReviewAction(null);
        }}
        title={reviewAction?.approve ? "确认公布新价格" : "退回变价申请"}
        description="请填写核价依据"
        placeholder="请输入核价依据..."
        danger={reviewAction ? !reviewAction.approve : false}
        loading={submitting}
        onConfirm={confirmReview}
      />
    </SurfaceCard>
  );
}
