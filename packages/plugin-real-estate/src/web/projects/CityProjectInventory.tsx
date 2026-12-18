import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState
} from "react";
import { ChevronDown, RefreshCw, Search } from "lucide-react";
import { Select } from "@saas-basics/ui";
import { readReProjectInventory } from "../../api/real-estate";
import { roomTypes } from "../../../../../shared/real-estate/project";
import {
  roomAreaLabel,
  roomAvailabilityLabel,
  roomNumberLabel,
  roomPriceLabel,
  type ProjectInventoryPage,
  type ProjectInventoryRoom
} from "../../../../../shared/real-estate/project-inventory";
import { useProjectsAuth } from "./_projectsHelpers";

export interface CityProjectInventoryProps {
  projectId: number;
  initialBuilding?: string;
  initialSaleable?: boolean;
  active?: boolean;
  onBuildingChange?: (building: string) => void;
  onSaleableChange?: (value: boolean) => void;
  onInventory?: (summary: Pick<ProjectInventoryPage, "projectId" | "totalUnits" | "availableUnits">) => void;
}

export interface CityProjectInventoryHandle {
  refresh: () => Promise<void>;
}

function failureMessage(error: unknown): string {
  const err = error as { response?: { status?: number; data?: { code?: string } } };
  if (err?.response?.status === 403) return "当前账号没有查看此项目房源的权限。";
  if (err?.response?.status === 401) return "登录已过期，请重新登录。";
  if (err?.response?.data?.code === "PROJECT_NOT_FOUND") return "这个项目已删除或不在当前企业的可见范围内。";
  return "房态更新失败，请检查网络后重试。";
}

export const CityProjectInventory = forwardRef<CityProjectInventoryHandle, CityProjectInventoryProps>(
  function CityProjectInventory(
    {
      projectId,
      initialBuilding = "",
      initialSaleable = false,
      active = true,
      onBuildingChange,
      onSaleableChange,
      onInventory
    },
    ref
  ) {
    const { identity, hasPermission } = useProjectsAuth();
    const canView = hasPermission("biz_real_estate:query");

    const [building, setBuildingState] = useState(initialBuilding.trim());
    const [searchInput, setSearchInput] = useState("");
    const [keyword, setKeyword] = useState("");
    const [saleableOnly, setSaleableOnlyState] = useState(initialSaleable);
    const [cursors, setCursors] = useState<(number | undefined)[]>([undefined]);
    const [page, setPage] = useState<ProjectInventoryPage | undefined>(undefined);
    const [roomsReady, setRoomsReady] = useState(false);
    const [pending, setPending] = useState(false);
    const [issue, setIssue] = useState("");
    const [expanded, setExpanded] = useState<number | undefined>(undefined);

    const cursor = cursors[cursors.length - 1];
    const noBuildingRow = Boolean(building && !page?.buildings.some((row) => row.buildingCode === building));

    const requestRef = useRef<AbortController | undefined>(undefined);
    const searchTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const pollRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

    const latestRef = useRef({
      projectId,
      canView,
      active,
      building,
      keyword,
      saleableOnly,
      cursor,
      pending,
      issue,
      expanded,
      onInventory
    });
    latestRef.current = {
      projectId,
      canView,
      active,
      building,
      keyword,
      saleableOnly,
      cursor,
      pending,
      issue,
      expanded,
      onInventory
    };

    const setBuilding = useCallback(
      (code: string) => {
        const next = code.trim();
        setBuildingState(next);
        setCursors([undefined]);
        setExpanded(undefined);
        onBuildingChange?.(next);
      },
      [onBuildingChange]
    );

    const setSaleable = useCallback(
      (val: boolean) => {
        setSaleableOnlyState(val);
        setCursors([undefined]);
        setExpanded(undefined);
        onSaleableChange?.(val);
      },
      [onSaleableChange]
    );

    const applySearchNow = useCallback((val: string) => {
      clearTimeout(searchTimerRef.current);
      const trimmed = val.trim();
      setKeyword((prev) => {
        if (prev === trimmed) return prev;
        setCursors([undefined]);
        return trimmed;
      });
    }, []);

    const queueSearch = (val: string) => {
      setSearchInput(val);
      clearTimeout(searchTimerRef.current);
      searchTimerRef.current = setTimeout(() => applySearchNow(val), 250);
    };

    const resetFilters = () => {
      setSearchInput("");
      applySearchNow("");
      setSaleable(false);
      setBuilding("");
    };

    const reload = useCallback(async (background = false) => {
      requestRef.current?.abort();
      requestRef.current = undefined;
      setPending(false);

      const cur = latestRef.current;
      if (!cur.canView) {
        setPage(undefined);
        setRoomsReady(false);
        setIssue("当前账号没有查看房源的权限。");
        return;
      }
      if (!cur.active) return;

      const controller = new AbortController();
      requestRef.current = controller;
      const pid = cur.projectId;
      setPending(true);
      setIssue("");
      if (!background) setRoomsReady(false);
      try {
        const result = await readReProjectInventory(
          pid,
          {
            buildingCode: cur.building || undefined,
            keyword: cur.keyword || undefined,
            saleableOnly: cur.saleableOnly,
            beforeId: cur.cursor,
            size: 12
          },
          controller.signal
        );
        if (controller.signal.aborted || pid !== latestRef.current.projectId) return;
        if (result?.projectId !== pid) throw new Error("房源所属项目与请求不符");
        setPage(result);
        setRoomsReady(true);
        if (!result.items.some((room) => room.id === latestRef.current.expanded)) {
          setExpanded(undefined);
        }
        latestRef.current.onInventory?.({
          projectId: pid,
          totalUnits: result.totalUnits,
          availableUnits: result.availableUnits
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        setPage(undefined);
        setRoomsReady(false);
        setExpanded(undefined);
        setIssue(failureMessage(error));
      } finally {
        if (requestRef.current === controller) setPending(false);
      }
    }, []);

    useImperativeHandle(ref, () => ({ refresh: () => reload(true) }), [reload]);

    // Reset filters on projectId or identity change
    const prevKeyRef = useRef(`${projectId}|${identity}`);
    useEffect(() => {
      const nextKey = `${projectId}|${identity}`;
      if (prevKeyRef.current !== nextKey) {
        prevKeyRef.current = nextKey;
        clearTimeout(searchTimerRef.current);
        setPage(undefined);
        setRoomsReady(false);
        setIssue("");
        setSearchInput("");
        setKeyword("");
        setSaleable(initialSaleable);
        setBuilding(initialBuilding || "");
      }
    }, [projectId, identity, initialBuilding, initialSaleable, setBuilding, setSaleable]);

    useEffect(() => {
      const trimmed = (initialBuilding || "").trim();
      if (trimmed !== building) setBuildingState(trimmed);
    }, [initialBuilding, building]);

    useEffect(() => {
      if (initialSaleable !== saleableOnly) setSaleableOnlyState(initialSaleable);
    }, [initialSaleable, saleableOnly]);

    useEffect(() => {
      if (active) setCursors([undefined]);
    }, [active]);

    // Reload whenever query inputs change
    useEffect(() => {
      void reload();
    }, [projectId, identity, canView, active, building, keyword, saleableOnly, cursor, reload]);

    // Polling every 15s when active & document visible
    useEffect(() => {
      const refreshWhenVisible = () => {
        const cur = latestRef.current;
        if (cur.active && !document.hidden && !cur.pending && !cur.issue) {
          void reload(true);
        }
      };
      const updatePolling = () => {
        clearInterval(pollRef.current);
        if (active && !document.hidden) {
          pollRef.current = setInterval(refreshWhenVisible, 15_000);
        }
      };
      const onVis = () => {
        updatePolling();
        refreshWhenVisible();
      };
      updatePolling();
      document.addEventListener("visibilitychange", onVis);
      return () => {
        clearInterval(pollRef.current);
        document.removeEventListener("visibilitychange", onVis);
      };
    }, [active, reload]);

    useEffect(() => {
      return () => {
        requestRef.current?.abort();
        clearTimeout(searchTimerRef.current);
      };
    }, []);

    const movePage = (forward: boolean) => {
      if (pending) return;
      if (forward) {
        const next = page?.nextBeforeId;
        if (!page?.hasMore || next == null || (cursor != null && next >= cursor)) return;
        setCursors((prev) => [...prev, next]);
      } else if (cursors.length > 1) {
        setCursors((prev) => prev.slice(0, -1));
      }
    };

    const inspect = (room: ProjectInventoryRoom) => {
      setExpanded((prev) => (prev === room.id ? undefined : room.id));
    };

    const buildingOptions = [
      { value: "__ALL__", label: "全部楼栋" },
      ...(noBuildingRow ? [{ value: building, label: building }] : []),
      ...(page?.buildings || []).map((item) => ({
        value: item.buildingCode,
        label: `${item.buildingCode}（可售 ${item.availableUnits}）`
      }))
    ];

    return (
      <section className="text-[13.5px] text-fg" aria-label="项目房源">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {page ? (
            <div className="flex flex-wrap items-baseline gap-1">
              <span>当前可售</span>
              <strong className="text-[22px] leading-none tabular-nums">{page.availableUnits}</strong>
              <span>个</span>
              <span className="ml-1 text-xs text-fg-secondary">共 {page.totalUnits} 个房源</span>
            </div>
          ) : (
            <div className="font-medium">项目库存</div>
          )}
          <button
            type="button"
            disabled={pending || !canView}
            onClick={() => void reload(true)}
            className="inline-flex items-center gap-1 border-0 bg-transparent py-1 text-xs text-brand-text cursor-pointer disabled:opacity-45 disabled:cursor-default"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            刷新房态
          </button>
        </div>

        {page && (
          <details className="my-2 text-xs text-fg-secondary">
            <summary className="w-fit cursor-pointer py-1">哪些房源计入可售？</summary>
            <p className="my-1.5 leading-relaxed">
              项目在售、房号可售且无房态冲突，并已在
              {page.inventoryFreshnessHours == null
                ? "项目要求的时限"
                : `最近 ${page.inventoryFreshnessHours} 小时`}
              内核验。
            </p>
          </details>
        )}

        {canView && Boolean(page?.totalUnits || building || keyword || saleableOnly) && (
          <div className="grid grid-cols-2 gap-2.5">
            <label className="grid min-w-0 gap-1">
              <span className="text-xs text-fg-secondary">楼栋</span>
              <Select
                size="sm"
                value={building || "__ALL__"}
                onValueChange={(v) => setBuilding(v === "__ALL__" ? "" : v)}
                options={buildingOptions}
              />
            </label>
            <label className="grid min-w-0 gap-1">
              <span className="text-xs text-fg-secondary">房号</span>
              <span className="flex h-8 w-full min-w-0 items-center gap-1.5 rounded-lg border border-line bg-surface px-2 text-fg-muted focus-within:border-brand">
                <Search className="h-3.5 w-3.5 shrink-0" />
                <input
                  type="search"
                  value={searchInput}
                  maxLength={128}
                  placeholder="输入房号"
                  aria-label="搜索房号"
                  onChange={(e) => queueSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      applySearchNow(searchInput);
                    }
                  }}
                  className="w-full min-w-0 border-0 bg-transparent text-xs text-fg focus:outline-none"
                />
              </span>
            </label>
            <label className="col-span-2 flex w-fit min-h-[28px] cursor-pointer items-center gap-1.5 text-xs select-none">
              <input
                type="checkbox"
                checked={saleableOnly}
                onChange={(e) => setSaleable(e.target.checked)}
                className="h-4 w-4 accent-brand"
              />
              <span>仅看可售</span>
            </label>
          </div>
        )}

        {issue ? (
          <p role="alert" className="my-2 text-xs text-danger">
            {issue}{" "}
            {canView && (
              <button
                type="button"
                onClick={() => void reload()}
                className="border-0 bg-transparent text-brand-text underline cursor-pointer"
              >
                重试
              </button>
            )}
          </p>
        ) : !roomsReady ? (
          <p role="status" className="sb-delayed-loading my-2 text-xs text-fg-muted">
            正在读取房源…
          </p>
        ) : page ? (
          <>
            {(page.hasMore || cursors.length > 1) && (
              <nav className="my-1.5 flex items-center justify-end gap-2 text-xs" aria-label="房源分页">
                <span className="mr-auto text-fg-muted">第 {cursors.length} 页</span>
                <button
                  type="button"
                  disabled={cursors.length === 1 || pending}
                  onClick={() => movePage(false)}
                  className="rounded border border-line bg-surface px-2 py-1 text-xs cursor-pointer disabled:opacity-45 disabled:cursor-default"
                >
                  上一页
                </button>
                <button
                  type="button"
                  disabled={!page.hasMore || pending}
                  onClick={() => movePage(true)}
                  className="rounded border border-line bg-surface px-2 py-1 text-xs cursor-pointer disabled:opacity-45 disabled:cursor-default"
                >
                  下一页
                </button>
              </nav>
            )}

            {page.items.length > 0 ? (
              <ul className="mt-1 list-none p-0">
                {page.items.map((room) => {
                  const isExpanded = expanded === room.id;
                  const isSaleable = room.availability === "SALEABLE";
                  return (
                    <li key={room.id} className="border-t border-line-subtle">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => inspect(room)}
                        className={`block w-full border-0 px-1 py-2.5 text-left transition-colors cursor-pointer ${
                          isExpanded ? "bg-brand-soft" : "bg-transparent hover:bg-surface-hover"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <strong className="mr-auto text-fg">{roomNumberLabel(room)}</strong>
                          <span
                            className={`flex items-center gap-1 text-xs ${
                              isSaleable ? "font-semibold text-fg-secondary" : "text-fg-muted"
                            }`}
                          >
                            {isSaleable && <span className="h-1.5 w-1.5 rounded-full bg-success" />}
                            {roomAvailabilityLabel(room)}
                          </span>
                          <ChevronDown
                            className={`h-3.5 w-3.5 shrink-0 text-fg-muted transition-transform ${
                              isExpanded ? "rotate-180" : ""
                            }`}
                          />
                        </span>
                        <span className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2.5 gap-y-0.5 text-xs text-fg-secondary">
                          <span>
                            {[room.layoutText || roomTypes[room.productType], roomAreaLabel(room)]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                          <b className="font-semibold tabular-nums text-fg">
                            {room.totalPrice == null ? "总价待录" : `总价 ${roomPriceLabel(room)}`}
                          </b>
                        </span>
                      </button>

                      {isExpanded && (
                        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 px-1 pb-3 pt-1 text-xs">
                          {room.phaseCode && (
                            <>
                              <dt className="text-fg-muted">分期</dt>
                              <dd className="m-0">{room.phaseCode}</dd>
                            </>
                          )}
                          <dt className="text-fg-muted">楼栋 / 单元</dt>
                          <dd className="m-0">
                            {[room.buildingCode, room.unitNo && `${room.unitNo}单元`].filter(Boolean).join(" · ")}
                          </dd>
                          {room.floorNo != null && (
                            <>
                              <dt className="text-fg-muted">所在楼层</dt>
                              <dd className="m-0">{room.floorNo} 层</dd>
                            </>
                          )}
                          {room.orientation && (
                            <>
                              <dt className="text-fg-muted">朝向</dt>
                              <dd className="m-0">{room.orientation}</dd>
                            </>
                          )}
                          {roomTypes[room.productType] && (
                            <>
                              <dt className="text-fg-muted">用途</dt>
                              <dd className="m-0">{roomTypes[room.productType]}</dd>
                            </>
                          )}
                          {room.unitPrice != null && (
                            <>
                              <dt className="text-fg-muted">单价</dt>
                              <dd className="m-0">
                                {roomPriceLabel({ totalPrice: room.unitPrice, currency: room.currency })}/㎡
                              </dd>
                            </>
                          )}
                          <dt className="text-fg-muted">最近核验</dt>
                          <dd className="m-0">
                            {room.lastVerifiedAt?.replace("T", " ").slice(0, 16) || "尚未核验"}
                          </dd>
                          {room.availability === "STALE" && (
                            <>
                              <dt className="text-fg-muted">待核验原因</dt>
                              <dd className="m-0">当前缺少有效期内的核验记录。</dd>
                            </>
                          )}
                          {room.availability === "CONFLICT" && (
                            <>
                              <dt className="text-fg-muted">冲突说明</dt>
                              <dd className="m-0">案场房态与台账存在冲突，需核实。</dd>
                            </>
                          )}
                        </dl>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : page.totalUnits === 0 ? (
              <p className="py-2 text-xs text-fg-muted" role="status">
                这个项目还没有录入房源。
              </p>
            ) : (
              <p className="py-2 text-xs text-fg-muted" role="status">
                {building || keyword || saleableOnly ? "没有符合当前筛选条件的房源。" : "本页房态已发生变化。"}{" "}
                <button
                  type="button"
                  onClick={resetFilters}
                  className="border-0 bg-transparent text-brand-text underline cursor-pointer"
                >
                  查看全部房源
                </button>
              </p>
            )}
          </>
        ) : null}
      </section>
    );
  }
);

export default CityProjectInventory;
