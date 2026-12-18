import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Input, Select, cn } from "@saas-basics/ui";
import { listReOrders, type ReOrderRow } from "../../api";
import { SENTINEL_NONE, errMsg } from "./_shared";

export interface ReFinanceOrderPickerProps {
  value?: number;
  onChange?: (id: number) => void;
  onSelect?: (order: ReOrderRow) => void;
  options: ReOrderRow[];
  projectId?: number;
  scope?: "active" | "agency" | "cancelled";
  disabled?: boolean;
  className?: string;
}

const PAGE_SIZE = 100;

export function ReFinanceOrderPicker({
  value,
  onChange,
  onSelect,
  options,
  projectId,
  scope,
  disabled = false,
  className
}: ReFinanceOrderPickerProps) {
  const [matches, setMatches] = useState<ReOrderRow[] | undefined>(undefined);
  const [picked, setPicked] = useState<ReOrderRow | undefined>(undefined);
  const [prefix, setPrefix] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const reqRef = useRef(0);

  const current = matches ?? options;
  const canLoadMore = matches ? hasMore : options.length >= PAGE_SIZE;

  const choices = useMemo(() => {
    const map = new Map(current.map((row) => [row.id, row]));
    const selected = picked?.id === value ? picked : options.find((row) => row.id === value);
    if (selected) map.set(selected.id, selected);
    return [...map.values()].filter((row) => {
      if (scope === "agency") return row.saleMode === "AGENCY";
      if (scope === "active") return row.orderStatus !== "CANCELLED";
      return scope !== "cancelled" || row.orderStatus === "CANCELLED";
    });
  }, [current, picked, value, options, scope]);

  const reset = useCallback(() => {
    ++reqRef.current;
    setMatches(undefined);
    setPrefix("");
    setBusy(false);
    setFailure("");
  }, []);

  useEffect(() => {
    reset();
    setPicked(undefined);
  }, [projectId, reset]);

  const read = useCallback(
    async (term: string, append = false) => {
      const version = ++reqRef.current;
      const needle = term.trim();
      const sorted = [...current].sort((a, b) => b.id - a.id);
      const beforeId = append ? (matches ? sorted : sorted.slice(0, PAGE_SIZE)).at(-1)?.id : undefined;
      const previous = append ? current : [];
      setPrefix(needle);
      setBusy(true);
      setFailure("");
      if (!append) setMatches([]);
      try {
        const rows = await listReOrders(projectId, undefined, {
          orderNo: needle || undefined,
          beforeId,
          size: PAGE_SIZE
        });
        if (version === reqRef.current) {
          const merged = [...new Map([...previous, ...rows].map((row) => [row.id, row])).values()];
          setMatches(merged);
          setHasMore(rows.length === PAGE_SIZE);
        }
      } catch (e) {
        if (version === reqRef.current) setFailure(errMsg(e, "成交单未能读取"));
      } finally {
        if (version === reqRef.current) setBusy(false);
      }
    },
    [current, matches, projectId]
  );

  const choose = (val: string) => {
    if (val === SENTINEL_NONE) return;
    const id = Number(val);
    const row = choices.find((order) => order.id === id);
    if (row) {
      setPicked(row);
      onSelect?.(row);
      onChange?.(id);
    }
  };

  return (
    <div className={cn("flex w-full flex-col gap-1", className)}>
      <div className="flex items-center gap-1.5">
        <Select
          size="sm"
          disabled={disabled}
          className="min-w-0 flex-1"
          value={value ? String(value) : SENTINEL_NONE}
          onValueChange={choose}
          placeholder="输入成交单号查找"
          options={[
            { value: SENTINEL_NONE, label: choices.length ? "选择成交单" : "没有符合条件的成交单" },
            ...choices.map((o) => ({
              value: String(o.id),
              label: o.orderNo + (o.unitLabel ? ` · ${o.unitLabel}` : "")
            }))
          ]}
        />
        <Input
          className="h-8 w-[112px] shrink-0 text-xs"
          disabled={disabled}
          value={prefix}
          placeholder="单号前缀"
          onChange={(e) => setPrefix(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              if (prefix.trim()) void read(prefix, false);
              else reset();
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={disabled}
          loading={busy}
          onClick={() => (prefix.trim() ? void read(prefix, false) : reset())}
        >
          查
        </Button>
      </div>
      {(canLoadMore || failure) && (
        <div className="flex items-center gap-2 text-xs">
          {failure && (
            <span role="alert" className="text-danger">
              {failure}
            </span>
          )}
          <Button
            type="button"
            variant="link"
            size="xs"
            disabled={busy || disabled}
            onClick={() => void read(prefix, !failure)}
          >
            {failure ? "重新查询" : "载入较早的成交单"}
          </Button>
        </div>
      )}
    </div>
  );
}
