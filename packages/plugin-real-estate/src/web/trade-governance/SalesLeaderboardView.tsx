import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Monitor, RefreshCw } from "lucide-react";
import { Button, SegmentedTabs, Select, StatusBadge, SurfaceCard } from "@saas-basics/ui";
import {
  getReCockpitOrgTree,
  getReSalesRankings,
  type ReOrgTreeResponse,
  type ReSalesRankingsResponse
} from "../../api";
import { formatExactMoney } from "../../utils/re-money";
import {
  DataTableShell,
  ReTablePager,
  SENTINEL_ALL,
  TD_CLS,
  TH_CLS,
  errMsg,
  localMonth,
  useClientPagination
} from "./_shared";

type TabKey = "personal" | "team" | "project";
type SortOrder = "descending" | "ascending";
type PersonalSortKey = "signedGmv" | "signedUnits" | "cashReceived" | "visitCount" | "conversionPct" | "achievementPct";
type TeamSortKey = "signedGmv" | "signedUnits" | "perCapitaGmv" | "visitCount" | "achievementPct";
type ProjectSortKey = "signedGmv" | "signedUnits" | "sellThroughPct";

const SORT_OPTIONS: Record<TabKey, Array<{ value: string; label: string }>> = {
  personal: [
    { value: "signedGmv", label: "签约金额" },
    { value: "signedUnits", label: "签约套数" },
    { value: "cashReceived", label: "实收回款" },
    { value: "visitCount", label: "带看量" },
    { value: "conversionPct", label: "转化率" },
    { value: "achievementPct", label: "目标达成" }
  ],
  team: [
    { value: "signedGmv", label: "签约金额" },
    { value: "signedUnits", label: "签约套数" },
    { value: "perCapitaGmv", label: "人均产值" },
    { value: "visitCount", label: "带看量" },
    { value: "achievementPct", label: "目标达成" }
  ],
  project: [
    { value: "signedGmv", label: "签约金额" },
    { value: "signedUnits", label: "签约套数" },
    { value: "sellThroughPct", label: "累计去化率" }
  ]
};

function compareRows<T>(a: T, b: T, prop: string, order: SortOrder): number {
  const va = Number((a as Record<string, unknown>)[prop] || 0);
  const vb = Number((b as Record<string, unknown>)[prop] || 0);
  const diff = vb - va;
  return order === "descending" ? diff : -diff;
}

export function SalesLeaderboardView() {
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>("personal");
  const [periodType, setPeriodType] = useState<"MONTH" | "QUARTER" | "YEAR">("MONTH");
  const [periodMonth, setPeriodMonth] = useState(() => localMonth());
  const [selectedDeptId, setSelectedDeptId] = useState<number | undefined>(undefined);
  const [orgTree, setOrgTree] = useState<ReOrgTreeResponse | null>(null);
  const [data, setData] = useState<ReSalesRankingsResponse | null>(null);

  const [sortState, setSortState] = useState<{
    personal: { prop: PersonalSortKey; order: SortOrder };
    team: { prop: TeamSortKey; order: SortOrder };
    project: { prop: ProjectSortKey; order: SortOrder };
  }>({
    personal: { prop: "signedGmv", order: "descending" },
    team: { prop: "signedGmv", order: "descending" },
    project: { prop: "signedGmv", order: "descending" }
  });

  const loadRankings = useCallback(async () => {
    setLoading(true);
    try {
      const [tree, res] = await Promise.all([
        orgTree ? Promise.resolve(orgTree) : getReCockpitOrgTree(),
        getReSalesRankings(periodType, periodMonth, selectedDeptId)
      ]);
      setOrgTree(tree);
      setData(res);
    } catch (e) {
      toast.error(errMsg(e, "加载业绩排行失败"));
    } finally {
      setLoading(false);
    }
  }, [orgTree, periodType, periodMonth, selectedDeptId]);

  useEffect(() => {
    void loadRankings();
  }, [periodType, periodMonth, selectedDeptId]); // eslint-disable-line react-hooks/exhaustive-deps

  const sortedPersonal = useMemo(() => {
    const list = [...(data?.personalRankings || [])];
    const { prop, order } = sortState.personal;
    list.sort((a, b) => compareRows(a, b, prop, order));
    return list.map((item, idx) => ({ ...item, displayRank: idx + 1 }));
  }, [data, sortState.personal]);

  const sortedTeams = useMemo(() => {
    const list = [...(data?.teamRankings || [])];
    const { prop, order } = sortState.team;
    list.sort((a, b) => compareRows(a, b, prop, order));
    return list.map((item, idx) => ({ ...item, displayRank: idx + 1 }));
  }, [data, sortState.team]);

  const sortedProjects = useMemo(() => {
    const list = [...(data?.projectRankings || [])];
    const { prop, order } = sortState.project;
    list.sort((a, b) => compareRows(a, b, prop, order));
    return list.map((item, idx) => ({ ...item, displayRank: idx + 1 }));
  }, [data, sortState.project]);

  const persPager = useClientPagination(sortedPersonal, 20);
  const teamPager = useClientPagination(sortedTeams, 20);
  const projPager = useClientPagination(sortedProjects, 20);
  const top3Personal = sortedPersonal.slice(0, 3);

  const activeSort = sortState[activeTab];
  const personalMetricLabel =
    SORT_OPTIONS.personal.find((o) => o.value === sortState.personal.prop)?.label || "签约金额";

  const setActiveSortProp = (val: string) => {
    setSortState((prev) => ({
      ...prev,
      [activeTab]: { ...prev[activeTab], prop: val }
    }));
  };

  const toggleSortOrder = () => {
    setSortState((prev) => ({
      ...prev,
      [activeTab]: {
        ...prev[activeTab],
        order: prev[activeTab].order === "descending" ? "ascending" : "descending"
      }
    }));
  };

  const clickColumnSort = (tab: TabKey, prop: string) => {
    setSortState((prev) => {
      const cur = prev[tab];
      const nextOrder: SortOrder =
        cur.prop === prop ? (cur.order === "descending" ? "ascending" : "descending") : "descending";
      return { ...prev, [tab]: { prop, order: nextOrder } };
    });
  };

  const formatPrimaryMetric = (item: ReSalesRankingsResponse["personalRankings"][number]) => {
    switch (sortState.personal.prop) {
      case "signedUnits":
        return `${item.signedUnits} 套`;
      case "cashReceived":
        return formatExactMoney(item.cashReceived);
      case "visitCount":
        return `${item.visitCount} 次`;
      case "conversionPct":
        return `${item.conversionPct}%`;
      case "achievementPct":
        return `${item.achievementPct}%`;
      default:
        return formatExactMoney(item.signedGmv);
    }
  };

  const formatPersonalMeta = (item: ReSalesRankingsResponse["personalRankings"][number]) => {
    const prop = sortState.personal.prop;
    const parts: string[] = [];
    if (prop !== "signedGmv") parts.push(`签约 ${formatExactMoney(item.signedGmv)}`);
    if (prop !== "signedUnits") parts.push(`${prop === "signedGmv" ? "签约 " : ""}${item.signedUnits} 套`);
    if (prop !== "visitCount") parts.push(`带看 ${item.visitCount} 次`);
    if (prop !== "conversionPct") parts.push(`转化 ${item.conversionPct}%`);
    return parts.join(" · ");
  };

  const sortHeader = (tab: TabKey, prop: string, label: string, alignCenter = false) => {
    const isAct = sortState[tab].prop === prop;
    return (
      <th
        className={`${TH_CLS} cursor-pointer select-none hover:text-brand ${alignCenter ? "text-center" : ""}`}
        onClick={() => clickColumnSort(tab, prop)}
      >
        <span className="inline-flex items-center gap-1">
          {label}
          {isAct && (sortState[tab].order === "descending" ? "↓" : "↑")}
        </span>
      </th>
    );
  };

  return (
    <section className="space-y-3">
      {/* 顶部筛选栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedTabs
            size="sm"
            value={periodType}
            onChange={(v) => setPeriodType(v as "MONTH" | "QUARTER" | "YEAR")}
            options={[
              { value: "MONTH", label: "按月" },
              { value: "QUARTER", label: "按季" },
              { value: "YEAR", label: "按年" }
            ]}
          />
          <input
            type="month"
            value={periodMonth}
            onChange={(e) => e.target.value && setPeriodMonth(e.target.value)}
            className="h-7 rounded-md border border-line bg-surface px-2 text-xs text-fg"
          />
          <Select
            className="w-[180px]"
            size="sm"
            value={selectedDeptId ? String(selectedDeptId) : SENTINEL_ALL}
            onValueChange={(v) => setSelectedDeptId(v === SENTINEL_ALL ? undefined : Number(v))}
            options={[
              { value: SENTINEL_ALL, label: "全管辖范围" },
              ...(orgTree?.nodes || []).map((n) => ({ value: String(n.id), label: n.deptName }))
            ]}
          />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="xs" onClick={() => window.open("/real-estate-screen", "_blank")}>
            <Monitor className="h-3.5 w-3.5" />
            全屏经营大屏
          </Button>
          <Button variant="outline" size="xs" loading={loading} onClick={() => void loadRankings()}>
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </Button>
        </div>
      </div>

      {/* Tabs + 排序条 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedTabs
          value={activeTab}
          onChange={(v) => setActiveTab(v as TabKey)}
          options={[
            { value: "personal", label: `个人业绩排行 (${sortedPersonal.length})` },
            { value: "team", label: `团队 / 门店排行 (${sortedTeams.length})` },
            { value: "project", label: `热销楼盘排行 (${sortedProjects.length})` }
          ]}
        />
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-2 py-1 text-xs">
          <button
            type="button"
            onClick={toggleSortOrder}
            title={activeSort.order === "descending" ? "当前：从高到低（点击切换升序）" : "当前：从低到高（点击切换降序）"}
            className="inline-flex h-6 w-6 items-center justify-center rounded text-brand hover:bg-brand/10 cursor-pointer"
          >
            {activeSort.order === "descending" ? (
              <ArrowDownWideNarrow className="h-3.5 w-3.5" />
            ) : (
              <ArrowUpNarrowWide className="h-3.5 w-3.5" />
            )}
          </button>
          <span className="text-fg-muted">按</span>
          <Select
            className="w-[108px]"
            size="sm"
            value={activeSort.prop}
            onValueChange={setActiveSortProp}
            options={SORT_OPTIONS[activeTab]}
          />
        </div>
      </div>

      {/* 1. 个人业绩排行 */}
      {activeTab === "personal" && (
        <div className="space-y-3">
          {top3Personal.length > 0 && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {top3Personal.map((item) => (
                <div
                  key={item.userId}
                  className={`rounded-xl border p-4 text-center ${
                    item.displayRank === 1
                      ? "border-amber-300 bg-amber-50/60 dark:bg-amber-950/20"
                      : item.displayRank === 2
                        ? "border-slate-300 bg-slate-50/80 dark:bg-slate-900/30"
                        : "border-orange-200 bg-orange-50/50 dark:bg-orange-950/20"
                  }`}
                >
                  <div className="mb-1 text-xs font-bold text-amber-700">
                    {item.displayRank === 1 ? "第 1 名" : item.displayRank === 2 ? "第 2 名" : "第 3 名"}
                  </div>
                  <div className="text-[17px] font-bold text-fg">{item.userName}</div>
                  <div className="text-xs text-fg-muted">{item.deptName}</div>
                  <div className="mt-1.5 text-[20px] font-bold text-brand tabular-nums">
                    {formatPrimaryMetric(item)}
                  </div>
                  <div className="mb-1.5 text-[11px] text-fg-muted">{personalMetricLabel}</div>
                  <div className="text-xs text-fg-muted">{formatPersonalMeta(item)}</div>
                </div>
              ))}
            </div>
          )}

          <SurfaceCard className="p-3">
            <DataTableShell>
              <thead>
                <tr>
                  <th className={`${TH_CLS} text-center`}>排名</th>
                  <th className={TH_CLS}>销售顾问</th>
                  <th className={TH_CLS}>所属组织</th>
                  {sortHeader("personal", "signedGmv", "签约金额")}
                  {sortHeader("personal", "signedUnits", "套数", true)}
                  {sortHeader("personal", "cashReceived", "实收回款")}
                  {sortHeader("personal", "visitCount", "带看", true)}
                  {sortHeader("personal", "conversionPct", "转化率", true)}
                  {sortHeader("personal", "achievementPct", "目标达成")}
                </tr>
              </thead>
              <tbody>
                {persPager.pagedRows.map((row) => (
                  <tr key={row.userId} className="hover:bg-surface-subtle/50">
                    <td className={`${TD_CLS} text-center`}>
                      {row.displayRank <= 3 ? (
                        <StatusBadge tone={row.displayRank === 1 ? "danger" : row.displayRank === 2 ? "warning" : "success"}>
                          {row.displayRank}
                        </StatusBadge>
                      ) : (
                        row.displayRank
                      )}
                    </td>
                    <td className={`${TD_CLS} font-medium`}>{row.userName}</td>
                    <td className={TD_CLS}>{row.deptName}</td>
                    <td className={`${TD_CLS} tabular-nums ${sortState.personal.prop === "signedGmv" ? "font-semibold text-brand" : ""}`}>
                      {formatExactMoney(row.signedGmv)}
                    </td>
                    <td className={`${TD_CLS} text-center tabular-nums ${sortState.personal.prop === "signedUnits" ? "font-semibold text-brand" : ""}`}>
                      {row.signedUnits}
                    </td>
                    <td className={`${TD_CLS} tabular-nums ${sortState.personal.prop === "cashReceived" ? "font-semibold text-brand" : ""}`}>
                      {formatExactMoney(row.cashReceived)}
                    </td>
                    <td className={`${TD_CLS} text-center tabular-nums ${sortState.personal.prop === "visitCount" ? "font-semibold text-brand" : ""}`}>
                      {row.visitCount}
                    </td>
                    <td className={`${TD_CLS} text-center tabular-nums ${sortState.personal.prop === "conversionPct" ? "font-semibold text-brand" : ""}`}>
                      {row.conversionPct}%
                    </td>
                    <td className={TD_CLS}>
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-20 overflow-hidden rounded-full bg-surface-hover">
                          <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, Number(row.achievementPct || 0))}%` }} />
                        </div>
                        <span className="text-[11px] tabular-nums">{row.achievementPct}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTableShell>
            <ReTablePager
              total={persPager.total}
              page={persPager.page}
              size={persPager.size}
              onPageChange={persPager.setPage}
              onSizeChange={persPager.setSize}
            />
          </SurfaceCard>
        </div>
      )}

      {/* 2. 团队 / 门店业绩排行 */}
      {activeTab === "team" && (
        <SurfaceCard className="p-3">
          <DataTableShell>
            <thead>
              <tr>
                <th className={`${TH_CLS} text-center`}>排名</th>
                <th className={TH_CLS}>组织 / 门店名称</th>
                <th className={`${TH_CLS} text-center`}>人数</th>
                {sortHeader("team", "signedGmv", "签约金额")}
                {sortHeader("team", "signedUnits", "套数", true)}
                {sortHeader("team", "perCapitaGmv", "人均产值")}
                {sortHeader("team", "visitCount", "带看", true)}
                {sortHeader("team", "achievementPct", "目标达成")}
              </tr>
            </thead>
            <tbody>
              {teamPager.pagedRows.map((row) => (
                <tr key={row.deptId} className="hover:bg-surface-subtle/50">
                  <td className={`${TD_CLS} text-center`}>{row.displayRank}</td>
                  <td className={`${TD_CLS} font-medium`}>{row.deptName}</td>
                  <td className={`${TD_CLS} text-center tabular-nums`}>{row.memberCount}</td>
                  <td className={`${TD_CLS} tabular-nums ${sortState.team.prop === "signedGmv" ? "font-semibold text-brand" : ""}`}>
                    {formatExactMoney(row.signedGmv)}
                  </td>
                  <td className={`${TD_CLS} text-center tabular-nums ${sortState.team.prop === "signedUnits" ? "font-semibold text-brand" : ""}`}>
                    {row.signedUnits}
                  </td>
                  <td className={`${TD_CLS} tabular-nums ${sortState.team.prop === "perCapitaGmv" ? "font-semibold text-brand" : ""}`}>
                    {formatExactMoney(row.perCapitaGmv)}
                  </td>
                  <td className={`${TD_CLS} text-center tabular-nums ${sortState.team.prop === "visitCount" ? "font-semibold text-brand" : ""}`}>
                    {row.visitCount}
                  </td>
                  <td className={TD_CLS}>
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-20 overflow-hidden rounded-full bg-surface-hover">
                        <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, Number(row.achievementPct || 0))}%` }} />
                      </div>
                      <span className="text-[11px] tabular-nums">{row.achievementPct}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTableShell>
          <ReTablePager
            total={teamPager.total}
            page={teamPager.page}
            size={teamPager.size}
            onPageChange={teamPager.setPage}
            onSizeChange={teamPager.setSize}
          />
        </SurfaceCard>
      )}

      {/* 3. 热销楼盘排行 */}
      {activeTab === "project" && (
        <SurfaceCard className="p-3">
          <DataTableShell>
            <thead>
              <tr>
                <th className={`${TH_CLS} text-center`}>排名</th>
                <th className={TH_CLS}>楼盘名称</th>
                <th className={TH_CLS}>城市</th>
                {sortHeader("project", "signedUnits", "周期签约套数", true)}
                {sortHeader("project", "signedGmv", "周期签约金额")}
                {sortHeader("project", "sellThroughPct", "累计去化率")}
              </tr>
            </thead>
            <tbody>
              {projPager.pagedRows.map((row) => (
                <tr key={row.projectId} className="hover:bg-surface-subtle/50">
                  <td className={`${TD_CLS} text-center`}>{row.displayRank}</td>
                  <td className={`${TD_CLS} font-medium`}>{row.projectName}</td>
                  <td className={TD_CLS}>{row.city}</td>
                  <td className={`${TD_CLS} text-center tabular-nums ${sortState.project.prop === "signedUnits" ? "font-semibold text-brand" : ""}`}>
                    {row.signedUnits}
                  </td>
                  <td className={`${TD_CLS} tabular-nums ${sortState.project.prop === "signedGmv" ? "font-semibold text-brand" : ""}`}>
                    {formatExactMoney(row.signedGmv)}
                  </td>
                  <td className={TD_CLS}>
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-24 overflow-hidden rounded-full bg-surface-hover">
                        <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, Number(row.sellThroughPct || 0))}%` }} />
                      </div>
                      <span className="text-[11px] tabular-nums">{row.sellThroughPct}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTableShell>
          <ReTablePager
            total={projPager.total}
            page={projPager.page}
            size={projPager.size}
            onPageChange={projPager.setPage}
            onSizeChange={projPager.setSize}
          />
        </SurfaceCard>
      )}
    </section>
  );
}
