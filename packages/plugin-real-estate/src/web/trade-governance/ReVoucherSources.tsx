import { useCallback, useEffect, useRef, useState } from "react";
import { http } from "@saas-basics/core-sdk/http";
import { Button, ModalDialog } from "@saas-basics/ui";
import { DataTableShell, TD_CLS, TH_CLS, errMsg } from "./_shared";

type Id = string | number;
type SourceLine = {
  id: Id;
  kind: string;
  sourceId: Id;
  voucher?: string;
  amount: number | string;
  currency: string;
};
type SourcePage = { items: SourceLine[]; nextAfterId?: Id | null };

const SOURCE_NAMES: Record<string, string> = {
  RECEIPT: "实收",
  REFUND: "退款",
  NONCASH: "非现金结算",
  COMMISSION: "佣金"
};

export interface VoucherTotals {
  currency: string;
  receipts: string | number;
  commissions: string | number;
  countRows: number;
}

export const VOUCHER_STATES: Record<string, string> = {
  READY: "待投递",
  AWAITING_ACK: "等待外部回执",
  FAILED: "已退回，可重送",
  POSTED: "已入账",
  BALANCED: "历史对账摘要"
};

export function readVoucherTotals(raw?: string | null): VoucherTotals[] {
  if (!raw) return [];
  try {
    const rows: unknown = JSON.parse(raw);
    return Array.isArray(rows)
      ? rows.filter((row: any) => row && typeof row.currency === "string" && row.receipts != null && row.commissions != null)
      : [];
  } catch {
    return [];
  }
}

export function voucherAmount(amount: number | string | null | undefined, currency: string): string {
  if (amount == null || amount === "" || !Number.isFinite(Number(amount))) return "未登记";
  const value = Number(amount).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return [currency, value].filter(Boolean).join(" ");
}

export interface ReVoucherSourcesProps {
  batch: { id: Id; legalEntityName: string; batchNo: string };
}

export function ReVoucherSources({ batch }: ReVoucherSourcesProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState("");
  const [rows, setRows] = useState<SourceLine[]>([]);
  const [cursor, setCursor] = useState<Id | null>(null);
  const revisionRef = useRef(0);
  const cursorRef = useRef<Id | null>(null);
  cursorRef.current = cursor;

  const loadSources = useCallback(
    async (more = false) => {
      const current = ++revisionRef.current;
      const after = more ? cursorRef.current : null;
      if (!more) {
        setRows([]);
        setCursor(null);
      }
      setFailed("");
      setLoading(true);
      try {
        const response = await http.get<{ data: SourcePage }>(
          `/real-estate/accounting/batches/${batch.id}/sources`,
          { params: { legal: batch.legalEntityName, afterId: after ?? 0 } }
        );
        if (current !== revisionRef.current) return;
        const data = response.data.data;
        setRows((prev) => (more ? [...prev, ...(data.items || [])] : data.items || []));
        setCursor(data.nextAfterId ?? null);
      } catch (e) {
        if (current === revisionRef.current) setFailed(errMsg(e, "来源单据未能加载"));
      } finally {
        if (current === revisionRef.current) setLoading(false);
      }
    },
    [batch.id, batch.legalEntityName]
  );

  useEffect(() => {
    if (open) {
      void loadSources(false);
    } else {
      revisionRef.current++;
      setRows([]);
      setCursor(null);
      setFailed("");
    }
  }, [open, loadSources]);

  return (
    <>
      <Button variant="link" size="xs" onClick={() => setOpen(true)}>
        查看来源单据
      </Button>

      <ModalDialog
        open={open}
        onOpenChange={setOpen}
        title="对账来源单据"
        maxWidth="760px"
        footer={
          <>
            {cursor && !failed && (
              <Button variant="outline" size="sm" loading={loading} onClick={() => void loadSources(true)}>
                查看更多来源
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
              关闭
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <p className="font-medium text-fg">
            {batch.legalEntityName} · {batch.batchNo}
          </p>
          <DataTableShell>
            <thead>
              <tr>
                <th className={TH_CLS}>来源</th>
                <th className={TH_CLS}>业务单号</th>
                <th className={TH_CLS}>凭据或关联单号</th>
                <th className={TH_CLS}>原币金额</th>
              </tr>
            </thead>
            <tbody>
              {!rows.length ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-xs text-fg-muted">
                    {loading ? <span className="sb-delayed-loading">正在读取来源单据...</span> : failed ? "来源单据暂未显示" : "该批次没有来源单据"}
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={String(row.id)} className="hover:bg-surface-hover/50">
                    <td className={TD_CLS}>{SOURCE_NAMES[row.kind] || row.kind}</td>
                    <td className={`${TD_CLS} font-mono`}>{String(row.sourceId)}</td>
                    <td className={TD_CLS}>{row.voucher || "未登记"}</td>
                    <td className={`${TD_CLS} tabular-nums`}>{voucherAmount(row.amount, row.currency)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </DataTableShell>
          {failed && (
            <div role="alert" className="text-danger">
              {failed}{" "}
              <Button variant="link" size="xs" onClick={() => void loadSources(rows.length > 0)}>
                重试
              </Button>
            </div>
          )}
        </div>
      </ModalDialog>
    </>
  );
}
