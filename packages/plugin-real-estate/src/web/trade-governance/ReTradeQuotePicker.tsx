import { useCallback, useEffect, useRef, useState } from "react";
import { Button, ModalDialog } from "@saas-basics/ui";
import { listReQuotes, type ReQuoteRow } from "../../api";

export interface ReTradeQuotePickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId?: number;
  opportunityId?: number;
  projectName: (id: number) => string;
  opportunityName: (id: number) => string;
  canQuote: boolean;
  onSelect: (quote: ReQuoteRow) => void;
  onCreate: () => void;
}

export function ReTradeQuotePicker({
  open,
  onOpenChange,
  projectId,
  opportunityId,
  projectName,
  opportunityName,
  canQuote,
  onSelect,
  onCreate
}: ReTradeQuotePickerProps) {
  const [rows, setRows] = useState<ReQuoteRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const requestRef = useRef<AbortController | undefined>(undefined);
  const rowsRef = useRef<ReQuoteRow[]>([]);
  rowsRef.current = rows;

  const load = useCallback(
    async (append = false) => {
      requestRef.current?.abort();
      const current = new AbortController();
      requestRef.current = current;
      setBusy(true);
      setIssue("");
      if (!append) {
        setRows([]);
        setHasMore(false);
      }
      try {
        const beforeId = append ? rowsRef.current[rowsRef.current.length - 1]?.id : undefined;
        const found = await listReQuotes(projectId, opportunityId, undefined, {
          size: 21,
          subscribable: true,
          beforeId,
          signal: current.signal
        });
        if (current.signal.aborted) return;
        setRows((prev) => (append ? [...prev, ...found.slice(0, 20)] : found.slice(0, 20)));
        setHasMore(found.length > 20);
      } catch (e) {
        if (!current.signal.aborted) {
          setIssue(e instanceof Error ? e.message : "报价暂时无法读取");
        }
      } finally {
        if (!current.signal.aborted) setBusy(false);
      }
    },
    [projectId, opportunityId]
  );

  useEffect(() => {
    if (open) void load(false);
    else requestRef.current?.abort();
    return () => requestRef.current?.abort();
  }, [open, load]);

  const choose = (row: ReQuoteRow) => {
    onOpenChange(false);
    onSelect(row);
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title="选择认购报价"
      maxWidth="680px"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
          {canQuote && (
            <Button variant="soft" size="sm" onClick={onCreate}>
              去报价
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3 text-xs">
        {busy && !rows.length && (
          <p role="status" className="sb-delayed-loading text-fg-secondary">
            正在读取可认购报价…
          </p>
        )}
        {issue && (
          <p role="alert" className="text-danger">
            {issue}{" "}
            <Button variant="link" size="xs" onClick={() => void load(Boolean(rows.length))}>
              重试
            </Button>
          </p>
        )}
        {!issue && !busy && !rows.length && (
          <p className="leading-relaxed text-fg-secondary">
            当前范围没有可认购报价。报价通过审批、仍在有效期内，且房号可以认购时会列在这里。
          </p>
        )}
        {rows.length > 0 && (
          <ul className="max-h-[52vh] divide-y divide-line-subtle overflow-y-auto">
            {rows.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <strong className="block text-fg">{opportunityName(row.opportunityId)}</strong>
                  <span className="mt-1 block text-fg-secondary">
                    {projectName(row.projectId)} · {row.unitLabel || `房号 #${row.unitId}`}
                  </span>
                  <small className="mt-1 block text-[11px] text-fg-muted">
                    报价 #{row.id} · {row.currency} {Number(row.payableTotalPrice).toLocaleString("zh-CN")} · 有效至{" "}
                    {String(row.validUntil || "").replace("T", " ")}
                  </small>
                </div>
                <Button variant="soft" size="xs" className="shrink-0" onClick={() => choose(row)}>
                  按此报价认购
                </Button>
              </li>
            ))}
          </ul>
        )}
        {hasMore && (
          <div>
            <Button variant="outline" size="xs" loading={busy} onClick={() => void load(true)}>
              继续查看报价
            </Button>
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
