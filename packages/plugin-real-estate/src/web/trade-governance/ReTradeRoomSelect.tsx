import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Input, Select, cn } from "@saas-basics/ui";
import { listReProjectUnits, readReProjectInventory } from "../../api";
import { roomPriceLabel } from "../../../../../shared/real-estate/project-inventory";
import { SENTINEL_NONE } from "./_shared";

type Choice = { id: number; label: string };

export interface ReTradeRoomSelectProps {
  value?: number;
  onChange?: (id: number | undefined) => void;
  projectId?: number;
  linkedHold?: boolean;
  className?: string;
}

export function ReTradeRoomSelect({
  value,
  onChange,
  projectId,
  linkedHold = false,
  className
}: ReTradeRoomSelectProps) {
  const [rows, setRows] = useState<Choice[]>([]);
  const [pinned, setPinned] = useState<Choice | undefined>(undefined);
  const [keyword, setKeyword] = useState("");
  const [cursor, setCursor] = useState<number | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");

  const requestRef = useRef<AbortController | undefined>(undefined);
  const identityRef = useRef(0);
  const prevProjectIdRef = useRef<number | undefined>(undefined);
  const rowsRef = useRef<Choice[]>([]);
  rowsRef.current = rows;

  const choices = useMemo(
    () => (pinned && !rows.some((u) => u.id === pinned.id) ? [pinned, ...rows] : rows),
    [pinned, rows]
  );

  const refresh = useCallback(
    async (search = "", append = false, overrideCursor?: number) => {
      requestRef.current?.abort();
      setKeyword(search);
      if (!append) {
        setRows([]);
        setCursor(undefined);
      }
      if (!projectId) return;
      const current = new AbortController();
      requestRef.current = current;
      setBusy(true);
      setIssue("");
      try {
        const result = await readReProjectInventory(
          projectId,
          {
            keyword: search.trim() || undefined,
            beforeId: append ? overrideCursor : undefined,
            size: 30,
            saleableOnly: true
          },
          current.signal
        );
        if (current.signal.aborted) return;
        const mapped = result.items.map((u) => ({
          id: u.id,
          label: `${u.unitLabel} · ${roomPriceLabel(u)}`
        }));
        setRows((prev) => (append ? [...prev, ...mapped] : mapped));
        setCursor(result.hasMore ? (result.nextBeforeId ?? undefined) : undefined);
      } catch (e) {
        if (!current.signal.aborted) {
          setIssue(e instanceof Error ? e.message : "房表读取失败");
        }
      } finally {
        if (!current.signal.aborted) setBusy(false);
      }
    },
    [projectId]
  );

  useEffect(() => {
    const revision = ++identityRef.current;
    setPinned(undefined);
    if (projectId !== prevProjectIdRef.current) {
      prevProjectIdRef.current = projectId;
      requestRef.current?.abort();
      setKeyword("");
      setCursor(undefined);
      setRows([]);
      setIssue("");
      setBusy(false);
      if (projectId) void refresh("", false);
    }
    if (!projectId || !value || rowsRef.current.some((u) => u.id === value)) return;

    void (async () => {
      try {
        const [room] = await listReProjectUnits(projectId, undefined, value);
        if (revision !== identityRef.current) return;
        if (
          room?.id === value &&
          !room.externalConflictFlag &&
          (room.unitStatus === "AVAILABLE" || (linkedHold && room.unitStatus === "HELD"))
        ) {
          setPinned({
            id: value,
            label: `${room.unitLabel} · ${roomPriceLabel({ totalPrice: room.totalPrice, currency: room.currency || "CNY" })}`
          });
        } else {
          onChange?.(undefined);
          setIssue("所选房号已不可办理，请重新选房。");
        }
      } catch (e) {
        if (revision === identityRef.current) {
          setIssue(e instanceof Error ? e.message : "房号暂时无法读取");
        }
      }
    })();
  }, [projectId, value, linkedHold, onChange, refresh]);

  useEffect(() => {
    return () => {
      identityRef.current++;
      requestRef.current?.abort();
    };
  }, []);

  const handleSelect = (val: string) => {
    const id = val === SENTINEL_NONE ? undefined : Number(val);
    setPinned(choices.find((r) => r.id === id));
    onChange?.(id);
  };

  return (
    <div className={cn("flex w-full flex-col gap-1.5", className)}>
      <div className="flex items-center gap-1.5">
        <Input
          className="h-8 w-[140px] shrink-0 text-xs"
          disabled={!projectId}
          value={keyword}
          placeholder="筛选楼栋/房号"
          onChange={(e) => setKeyword(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void refresh(keyword, false);
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={!projectId}
          loading={busy}
          onClick={() => void refresh(keyword, false)}
        >
          搜房
        </Button>
        <Select
          size="sm"
          className="min-w-0 flex-1"
          disabled={!projectId}
          value={value ? String(value) : SENTINEL_NONE}
          onValueChange={handleSelect}
          placeholder={projectId ? "选择可售房号" : "先选楼盘"}
          options={[
            {
              value: SENTINEL_NONE,
              label: busy
                ? "正在读取房号..."
                : !projectId
                  ? "先选楼盘"
                  : choices.length
                    ? "请选择房号"
                    : "未查到可售房号"
            },
            ...choices.map((u) => ({ value: String(u.id), label: u.label }))
          ]}
        />
      </div>
      {cursor && (
        <div>
          <Button
            type="button"
            variant="link"
            size="xs"
            loading={busy}
            onClick={() => void refresh(keyword, true, cursor)}
          >
            查看更多可售房号
          </Button>
        </div>
      )}
      {issue && (
        <small role="alert" className="text-xs text-danger">
          {issue}{" "}
          <button
            type="button"
            className="underline cursor-pointer"
            onClick={() => void refresh(keyword, false)}
          >
            重试
          </button>
        </small>
      )}
    </div>
  );
}
