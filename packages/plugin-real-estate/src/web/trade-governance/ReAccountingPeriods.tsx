import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { toast } from "sonner";
import { http } from "@saas-basics/core-sdk/http";
import {
  Button,
  InlineAlert,
  Input,
  ModalDialog,
  SegmentedTabs,
  Select,
  StatusBadge,
  Textarea
} from "@saas-basics/ui";
import { localWorkDate } from "../../../../../shared/real-estate/calendar";
import { ReLedgerPolicies } from "./ReLedgerPolicies";
import { ReVoucherSources, VOUCHER_STATES, readVoucherTotals, voucherAmount } from "./ReVoucherSources";
import { DataTableShell, SENTINEL_NONE, TD_CLS, TH_CLS, errMsg } from "./_shared";

type Batch = {
  id: number;
  batchNo: string;
  legalEntityName: string;
  settlementMonth: string;
  reconcileStatus: string;
  voucherKey?: string;
  latestAttemptKey?: string;
  externalPostingRef?: string;
  totalsByCurrencyJson?: string;
  appliedPoliciesJson?: string;
};
type Period = { month: string; status: string; evidence?: string };

export interface ReAccountingPeriodsHandle {
  reload: () => Promise<void>;
  showBatch: (entity: string, month: string) => Promise<void>;
}

export const ReAccountingPeriods = forwardRef<ReAccountingPeriodsHandle, object>(
  function ReAccountingPeriods(_props, ref) {
    const [names, setNames] = useState<string[]>([]);
    const [legal, setLegal] = useState("");
    const [period, setPeriod] = useState(() => localWorkDate().slice(0, 7));
    const [periods, setPeriods] = useState<Period[]>([]);
    const [batches, setBatches] = useState<Batch[]>([]);
    const [busy, setBusy] = useState(false);
    const [dialog, setDialog] = useState<"close" | "dispatch" | "receipt" | undefined>(undefined);
    const [selected, setSelected] = useState<Batch | undefined>(undefined);
    const [note, setNote] = useState("");
    const [reference, setReference] = useState("");
    const [accepted, setAccepted] = useState(true);
    const [errorMessage, setErrorMessage] = useState("");
    const [more, setMore] = useState(false);

    const revisionRef = useRef(0);
    const legalRef = useRef(legal);
    legalRef.current = legal;
    const periodRef = useRef(period);
    periodRef.current = period;

    const refresh = useCallback(async (overrideLegal?: string, overridePeriod?: string) => {
      const current = ++revisionRef.current;
      const entity = overrideLegal ?? legalRef.current;
      const month = overridePeriod ?? periodRef.current;
      setBatches([]);
      setPeriods([]);
      setMore(false);
      setErrorMessage("");
      if (!entity) {
        setBusy(false);
        return;
      }
      setBusy(true);
      try {
        const [a, b] = await Promise.all([
          http.get("/real-estate/accounting/periods", { params: { legal: entity } }),
          http.get("/real-estate/accounting/batches", { params: { legal: entity, month } })
        ]);
        if (current === revisionRef.current) {
          const batchList: Batch[] = b.data.data || [];
          setPeriods(a.data.data || []);
          setBatches(batchList);
          setMore(batchList.length === 100);
        }
      } catch (e) {
        if (current === revisionRef.current) setErrorMessage(errMsg(e, "法人账期未能加载"));
      } finally {
        if (current === revisionRef.current) setBusy(false);
      }
    }, []);

    const older = async () => {
      if (!more || busy || !batches.length) return;
      const current = revisionRef.current;
      setBusy(true);
      setErrorMessage("");
      try {
        const result = await http.get("/real-estate/accounting/batches", {
          params: { legal, month: period, beforeId: batches[batches.length - 1].id }
        });
        if (current === revisionRef.current) {
          const extra: Batch[] = result.data.data || [];
          setBatches((prev) => [...prev, ...extra]);
          setMore(extra.length === 100);
        }
      } catch (e) {
        if (current === revisionRef.current) setErrorMessage(errMsg(e, "更早的凭证未能加载"));
      } finally {
        if (current === revisionRef.current) setBusy(false);
      }
    };

    const reload = useCallback(async () => {
      const current = ++revisionRef.current;
      setBusy(true);
      setErrorMessage("");
      try {
        const response = await http.get("/real-estate/accounting/companies");
        if (current !== revisionRef.current) return;
        const list: string[] = response.data.data || [];
        setNames(list);
        const next = list.includes(legalRef.current) ? legalRef.current : list[0] || "";
        if (next !== legalRef.current) {
          setLegal(next);
          await refresh(next, periodRef.current);
        } else {
          await refresh(next, periodRef.current);
        }
      } catch (e) {
        if (current === revisionRef.current) setErrorMessage(errMsg(e, "可核算法人未能加载"));
      } finally {
        if (current === revisionRef.current) setBusy(false);
      }
    }, [refresh]);

    const showBatch = useCallback(
      async (entity: string, month: string) => {
        setLegal(entity);
        setPeriod(month);
        await refresh(entity, month);
      },
      [refresh]
    );

    useImperativeHandle(ref, () => ({ reload, showBatch }), [reload, showBatch]);

    useEffect(() => {
      void reload();
    }, [reload]);

    const openDialog = (kind: "close" | "dispatch" | "receipt", row?: Batch) => {
      setDialog(kind);
      setSelected(row);
      setReference("");
      setNote("");
      setAccepted(true);
    };

    const submit = async () => {
      if (!reference.trim() && dialog !== "close") {
        toast.warning("请填写交接编号或外部回执号");
        return;
      }
      if (dialog === "close" && !note.trim()) {
        toast.warning("请填写核对依据");
        return;
      }
      setBusy(true);
      try {
        if (dialog === "close") {
          await http.post("/real-estate/accounting/periods/close", {
            legal,
            month: period,
            evidence: note.trim()
          });
        } else if (dialog === "dispatch" && selected) {
          await http.post(`/real-estate/accounting/batches/${selected.id}/deliveries`, {
            legal,
            attemptKey: reference.trim()
          });
        } else if (dialog === "receipt" && selected) {
          await http.post(`/real-estate/accounting/batches/${selected.id}/ack`, {
            legal,
            voucherKey: selected.voucherKey,
            attemptKey: selected.latestAttemptKey,
            accepted,
            externalRef: reference.trim(),
            note: note.trim()
          });
        }
        setDialog(undefined);
        toast.success("已登记");
        await refresh();
      } catch (e) {
        toast.error(errMsg(e, "登记失败"));
      } finally {
        setBusy(false);
      }
    };

    const download = async (row: Batch) => {
      try {
        const { data } = await http.get<Blob>(`/real-estate/accounting/batches/${row.id}/export`, {
          params: { legal: row.legalEntityName },
          responseType: "blob"
        });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(data);
        a.download = `${row.batchNo}-${row.legalEntityName}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      } catch (e) {
        toast.error(errMsg(e, "导出凭证失败"));
      }
    };

    const currentPeriodClosed = periods.find((p) => p.month === period)?.status === "CLOSED";

    return (
      <div className="mt-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="mr-auto text-sm font-semibold text-fg">法人账期与凭证</h3>
          <Select
            size="sm"
            className="w-[190px]"
            placeholder="选择法人"
            value={legal || SENTINEL_NONE}
            onValueChange={(v) => {
              const next = v === SENTINEL_NONE ? "" : v;
              setLegal(next);
              void refresh(next, period);
            }}
            options={[
              { value: SENTINEL_NONE, label: names.length ? "选择法人" : "暂无可核算法人" },
              ...names.map((n) => ({ value: n, label: n }))
            ]}
          />
          <Input
            type="month"
            className="h-8 w-[145px] text-xs"
            value={period}
            onChange={(e) => {
              const next = e.target.value;
              setPeriod(next);
              void refresh(legal, next);
            }}
          />
          {legal && (
            <StatusBadge tone={currentPeriodClosed ? "neutral" : "success"}>
              {currentPeriodClosed ? "已关账" : "开放记账"}
            </StatusBadge>
          )}
          {legal && !errorMessage && !currentPeriodClosed && (
            <Button variant="outline" size="xs" onClick={() => openDialog("close")}>
              办理关账
            </Button>
          )}
          <Button variant="outline" size="xs" loading={busy} onClick={() => void reload()}>
            刷新
          </Button>
        </div>

        {errorMessage && <InlineAlert tone="danger" title={errorMessage} />}

        <DataTableShell>
          <thead>
            <tr>
              <th className={TH_CLS}>批次</th>
              <th className={TH_CLS}>会计期间</th>
              <th className={TH_CLS}>实收净额 / 佣金</th>
              <th className={TH_CLS}>入账状态</th>
              <th className={TH_CLS}>来源</th>
              <th className={TH_CLS}>适用政策</th>
              <th className={TH_CLS}>办理</th>
            </tr>
          </thead>
          <tbody>
            {!batches.length ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-xs text-fg-muted">
                  {errorMessage
                    ? "凭证未能显示，请点击刷新"
                    : legal
                      ? "该法人当月尚无凭证批次"
                      : "当前范围没有具备完整核算权限的收款法人"}
                </td>
              </tr>
            ) : (
              batches.map((row) => {
                const totals = readVoucherTotals(row.totalsByCurrencyJson);
                return (
                  <tr key={row.id} className="hover:bg-surface-hover/50">
                    <td className={`${TD_CLS} font-mono`}>{row.batchNo}</td>
                    <td className={TD_CLS}>{row.settlementMonth}</td>
                    <td className={`${TD_CLS} tabular-nums`}>
                      {totals.length ? (
                        totals.map((t) => (
                          <div key={t.currency}>
                            {voucherAmount(t.receipts, t.currency)} / {voucherAmount(t.commissions, t.currency)}
                          </div>
                        ))
                      ) : (
                        <span className="text-fg-muted">该批次未登记币种明细</span>
                      )}
                    </td>
                    <td className={TD_CLS}>
                      <div>{VOUCHER_STATES[row.reconcileStatus] || row.reconcileStatus}</div>
                      {row.externalPostingRef && (
                        <div className="text-[11px] text-fg-muted">{row.externalPostingRef}</div>
                      )}
                    </td>
                    <td className={TD_CLS}>
                      {row.voucherKey ? <ReVoucherSources batch={row} /> : <span>历史汇总</span>}
                    </td>
                    <td className={TD_CLS}>
                      <ReLedgerPolicies snapshot={row.appliedPoliciesJson} />
                    </td>
                    <td className={TD_CLS}>
                      {row.voucherKey && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button variant="link" size="xs" onClick={() => void download(row)}>
                            导出凭证
                          </Button>
                          {["READY", "FAILED"].includes(row.reconcileStatus) && (
                            <Button variant="link" size="xs" onClick={() => openDialog("dispatch", row)}>
                              {row.reconcileStatus === "FAILED" ? "登记重送" : "登记投递"}
                            </Button>
                          )}
                          {row.reconcileStatus === "AWAITING_ACK" && (
                            <Button variant="link" size="xs" onClick={() => openDialog("receipt", row)}>
                              登记回执
                            </Button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </DataTableShell>

        {more && (
          <div>
            <Button variant="outline" size="xs" disabled={busy} onClick={() => void older()}>
              查看更早的凭证
            </Button>
          </div>
        )}

        <ModalDialog
          open={Boolean(dialog)}
          onOpenChange={(o) => {
            if (!o) setDialog(undefined);
          }}
          title={
            dialog === "close" ? "确认法人关账" : dialog === "dispatch" ? "登记凭证交接" : "登记外部账簿回执"
          }
          maxWidth="460px"
          footer={
            <>
              <Button variant="outline" size="sm" onClick={() => setDialog(undefined)}>
                取消
              </Button>
              <Button variant="primary" size="sm" loading={busy} onClick={() => void submit()}>
                确认登记
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3 text-xs">
            <p className="font-medium text-fg">
              {legal} · {selected?.settlementMonth || period}
            </p>
            {dialog === "receipt" && (
              <div className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">外部接收结果</span>
                <SegmentedTabs
                  size="sm"
                  value={accepted ? "YES" : "NO"}
                  onChange={(v) => setAccepted(v === "YES")}
                  options={[
                    { value: "YES", label: "确认入账" },
                    { value: "NO", label: "退回" }
                  ]}
                />
              </div>
            )}
            {dialog !== "close" && (
              <label className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">
                  {dialog === "receipt" ? "外部回执号" : "本次交接编号"}
                </span>
                <Input value={reference} maxLength={80} onChange={(e) => setReference(e.target.value)} />
              </label>
            )}
            {dialog !== "dispatch" && (
              <label className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">
                  {dialog === "close" ? "关账核对依据" : "回执说明"}
                </span>
                <Textarea rows={3} maxLength={250} value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
            )}
          </div>
        </ModalDialog>
      </div>
    );
  }
);
