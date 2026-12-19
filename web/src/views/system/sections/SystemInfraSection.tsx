import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Cpu, Database, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import {
  clearSlowSql,
  deleteRedisKey,
  fetchJvmInfo,
  fetchRedisInfo,
  fetchRedisKeys,
  fetchSlowSqlReport,
  reloadRedisCache,
  updateSlowSqlThreshold,
  type RedisKeyItem,
  type SlowSqlRecord
} from "@saas-basics/core-sdk/api/system";
import {
  fetchTrashAppSummaries,
  fetchTrashList,
  purgeTrashItem,
  restoreTrashItem,
  type TrashItem
} from "@saas-basics/core-sdk/api/trash";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { formatDateTime } from "@saas-basics/shared-domain";
import {
  Button,
  ConfirmDialog,
  Input,
  KpiStrip,
  ProDataTable,
  SegmentedTabs,
  StatusBadge,
  SurfaceCard
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";

export function SystemInfraSection() {
  const qc = useQueryClient();
  const canWrite = useAuthStore((s) => s.hasPermission("system:config:write"));
  const [subTab, setSubTab] = useState<"redis" | "jvm" | "slowsql" | "trash">("redis");
  const [keyPattern, setKeyPattern] = useState("*");
  const [thresholdInput, setThresholdInput] = useState("500");
  const [trashAppFilter, setTrashAppFilter] = useState<string>("ALL");
  const [purgingTrash, setPurgingTrash] = useState<TrashItem | null>(null);

  const redisInfoQuery = useQuery({ queryKey: ["system", "redis-info"], queryFn: fetchRedisInfo });
  const jvmQuery = useQuery({
    queryKey: ["system", "jvm-info"],
    queryFn: fetchJvmInfo,
    enabled: subTab === "jvm"
  });
  const trashSummariesQuery = useQuery({
    queryKey: ["system", "trash-summaries"],
    queryFn: async () => (await fetchTrashAppSummaries()).data ?? [],
    enabled: subTab === "trash"
  });
  const redisKeysQuery = useQuery({
    queryKey: ["system", "redis-keys", keyPattern],
    queryFn: () => fetchRedisKeys(keyPattern || "*"),
    enabled: subTab === "redis"
  });
  const slowSqlQuery = useQuery({
    queryKey: ["system", "slow-sql"],
    queryFn: fetchSlowSqlReport,
    enabled: subTab === "slowsql"
  });
  const trashQuery = useQuery({
    queryKey: ["system", "trash"],
    queryFn: async () => (await fetchTrashList()).data ?? [],
    enabled: subTab === "trash"
  });

  const delKeyMut = useMutation({
    mutationFn: (key: string) => deleteRedisKey(key),
    onSuccess: () => {
      toast.success("缓存 Key 已删除");
      void qc.invalidateQueries({ queryKey: ["system", "redis-keys"] });
    }
  });

  const reloadCacheMut = useMutation({
    mutationFn: reloadRedisCache,
    onSuccess: (res) => {
      toast.success(res.message || `已清理 ${res.clearedKeys} 个业务缓存`);
      void qc.invalidateQueries({ queryKey: ["system", "redis-keys"] });
    }
  });

  const thresholdMut = useMutation({
    mutationFn: () => updateSlowSqlThreshold(Number(thresholdInput) || 500),
    onSuccess: (val) => {
      toast.success(`慢 SQL 阈值已调整为 ${val}ms`);
      void qc.invalidateQueries({ queryKey: ["system", "slow-sql"] });
    }
  });

  const clearSlowMut = useMutation({
    mutationFn: clearSlowSql,
    onSuccess: () => {
      toast.success("慢 SQL 采样队列已清空");
      void qc.invalidateQueries({ queryKey: ["system", "slow-sql"] });
    }
  });

  const restoreMut = useMutation({
    mutationFn: (row: TrashItem) => restoreTrashItem(row.tableName, row.recordId, true),
    onSuccess: (res) => {
      toast.success(res.data?.message || "数据已级联恢复");
      void qc.invalidateQueries({ queryKey: ["system", "trash"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "恢复失败"))
  });

  const purgeMut = useMutation({
    mutationFn: (row: TrashItem) => purgeTrashItem(row.tableName, row.recordId),
    onSuccess: () => {
      toast.success("记录已彻底物理销毁");
      setPurgingTrash(null);
      void qc.invalidateQueries({ queryKey: ["system", "trash"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "物理销毁失败"))
  });

  const redisCols: ColumnDef<RedisKeyItem, unknown>[] = [
    {
      accessorKey: "key",
      header: "缓存 Key",
      cell: ({ row }) => <span className="font-mono text-xs text-fg">{row.original.key}</span>
    },
    { accessorKey: "type", header: "类型", size: 88, meta: { align: "center" } },
    {
      accessorKey: "ttlSeconds",
      header: "TTL (秒)",
      size: 100,
      meta: { align: "right" },
      cell: ({ row }) => (
        <span className="tabular-nums text-xs">
          {row.original.ttlSeconds < 0 ? "永不过期" : `${row.original.ttlSeconds}s`}
        </span>
      )
    },
    { accessorKey: "size", header: "大小", size: 90, meta: { align: "right" } },
    {
      id: "ops",
      header: "操作",
      size: 76,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <Button variant="ghost" size="iconSm" onClick={() => delKeyMut.mutate(row.original.key)} title="删除 Key">
            <Trash2 className="h-3.5 w-3.5 text-danger" />
          </Button>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const slowCols: ColumnDef<SlowSqlRecord, unknown>[] = [
    {
      accessorKey: "sql",
      header: "SQL 语句",
      cell: ({ row }) => (
        <span className="block max-w-[420px] truncate font-mono text-xs text-fg-secondary" title={row.original.sql}>
          {row.original.sql}
        </span>
      )
    },
    {
      accessorKey: "costMillis",
      header: "耗时",
      size: 92,
      meta: { align: "right" },
      cell: ({ row }) => <StatusBadge tone="warning">{row.original.costMillis}ms</StatusBadge>
    },
    { accessorKey: "threadName", header: "线程", size: 140 },
    {
      accessorKey: "executedAt",
      header: "采样时间",
      size: 155,
      cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{formatDateTime(row.original.executedAt)}</span>
    }
  ];

  const trashCols: ColumnDef<TrashItem, unknown>[] = [
    {
      accessorKey: "moduleName",
      header: "所属模块",
      size: 120,
      cell: ({ row }) => <StatusBadge tone="primary">{row.original.moduleName || row.original.appName}</StatusBadge>
    },
    { accessorKey: "title", header: "被删数据标题" },
    {
      accessorKey: "tableName",
      header: "物理表",
      size: 145,
      cell: ({ row }) => <span className="font-mono text-xs text-fg-muted">{row.original.tableName}</span>
    },
    {
      accessorKey: "deletedAt",
      header: "删除时间",
      size: 155,
      cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{formatDateTime(row.original.deletedAt)}</span>
    },
    {
      id: "ops",
      header: "操作",
      size: 136,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <div className="inline-flex gap-1">
            <Button variant="soft" size="xs" onClick={() => restoreMut.mutate(row.original)}>
              <RotateCcw className="h-3 w-3" />
              恢复
            </Button>
            <Button variant="ghost" size="iconSm" onClick={() => setPurgingTrash(row.original)} title="彻底销毁">
              <Trash2 className="h-3.5 w-3.5 text-danger" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const ri = redisInfoQuery.data;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedTabs
          value={subTab}
          onChange={setSubTab}
          options={[
            { value: "redis", label: "Redis 缓存观测" },
            { value: "jvm", label: "JVM 运行态" },
            { value: "slowsql", label: "慢 SQL 治理" },
            { value: "trash", label: "全局数据回收站" }
          ]}
        />
      </div>

      {subTab === "redis" && (
        <div className="flex flex-col gap-4">
          <KpiStrip
            columns={4}
            items={[
              { label: "Redis 状态", value: ri?.available ? `v${ri.redisVersion}` : "离线", tone: ri?.available ? "success" : "danger" },
              { label: "已用内存", value: ri?.usedMemoryHuman || "-" },
              { label: "缓存 Key 总数", value: Number(ri?.totalKeys ?? 0).toLocaleString(), tone: "brand" },
              { label: "缓存命中率", value: `${Number(ri?.hitRate ?? 0).toFixed(1)}%` }
            ]}
          />
          <SurfaceCard>
            <ProDataTable
              tableId="system-redis-keys"
              data={redisKeysQuery.data ?? []}
              columns={redisCols}
              loading={redisKeysQuery.isLoading}
              toolbarLeft={
                <div className="flex items-center gap-1.5">
                  <Input
                    className="w-56 font-mono text-xs"
                    value={keyPattern}
                    onChange={(e) => setKeyPattern(e.target.value)}
                    placeholder="通配符如 saas:*"
                  />
                  <Button variant="outline" size="xs" onClick={() => void redisKeysQuery.refetch()}>
                    <Database className="h-3.5 w-3.5" />
                    扫描 Key
                  </Button>
                </div>
              }
              toolbarRight={
                canWrite ? (
                  <Button variant="soft" size="xs" loading={reloadCacheMut.isPending} onClick={() => reloadCacheMut.mutate()}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    重载业务缓存
                  </Button>
                ) : undefined
              }
            />
          </SurfaceCard>
        </div>
      )}

      {subTab === "slowsql" && (
        <SurfaceCard>
          <ProDataTable
            tableId="system-slow-sql"
            data={slowSqlQuery.data?.recentSlowQueries ?? []}
            columns={slowCols}
            loading={slowSqlQuery.isLoading}
            emptyText="当前阈值下未捕获到慢 SQL 查询"
            toolbarLeft={
              canWrite ? (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-fg-secondary">阈值(ms):</span>
                  <Input
                    className="w-24"
                    type="number"
                    value={thresholdInput}
                    onChange={(e) => setThresholdInput(e.target.value)}
                  />
                  <Button variant="outline" size="xs" loading={thresholdMut.isPending} onClick={() => thresholdMut.mutate()}>
                    更新阈值
                  </Button>
                </div>
              ) : undefined
            }
            toolbarRight={
              canWrite ? (
                <Button variant="dangerOutline" size="xs" loading={clearSlowMut.isPending} onClick={() => clearSlowMut.mutate()}>
                  清空记录
                </Button>
              ) : undefined
            }
          />
        </SurfaceCard>
      )}

      {subTab === "jvm" && (
        <div className="space-y-4">
          <KpiStrip
            columns={4}
            items={[
              { label: "JDK 版本", value: jvmQuery.data?.javaVersion || "-", tone: "brand" },
              {
                label: "堆内存占用率",
                value: `${Number(jvmQuery.data?.heapUsedPercent ?? 0).toFixed(1)}%`,
                tone: Number(jvmQuery.data?.heapUsedPercent ?? 0) > 80 ? "danger" : "success"
              },
              { label: "活跃 / 峰值线程", value: `${jvmQuery.data?.activeThreads ?? 0} / ${jvmQuery.data?.peakThreads ?? 0}` },
              { label: "CPU 可用核心", value: jvmQuery.data?.availableProcessors ?? 0 }
            ]}
          />
          <SurfaceCard className="space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-line-subtle pb-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                <Cpu className="h-4 w-4 text-brand" />
                JVM 内存池与运行态摘要
              </div>
              <Button variant="outline" size="xs" onClick={() => void jvmQuery.refetch()}>
                <RefreshCw className="h-3.5 w-3.5" />
                刷新采样
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-line-subtle bg-surface-subtle/50 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-fg">堆内存使用情况</span>
                  <span className="font-mono text-fg-secondary">
                    {Number(jvmQuery.data?.heapUsedPercent ?? 0).toFixed(1)}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                  <div
                    className="h-full rounded-full bg-brand transition-all"
                    style={{ width: `${Math.min(100, Number(jvmQuery.data?.heapUsedPercent ?? 0))}%` }}
                  />
                </div>
                <div className="text-[11px] text-fg-muted">
                  已用 {Math.round((jvmQuery.data?.heapUsedBytes ?? 0) / 1048576)} MB / 最大{" "}
                  {Math.round((jvmQuery.data?.heapMaxBytes ?? 0) / 1048576)} MB
                </div>
              </div>
              <div className="rounded-xl border border-line-subtle bg-surface-subtle/50 p-3.5 space-y-1.5">
                <div className="font-medium text-fg">JVM 与运行参数</div>
                <div className="text-fg-secondary">
                  虚拟机：{jvmQuery.data?.jvmName || "-"} ({jvmQuery.data?.javaVendor || "-"})
                </div>
                <div className="text-fg-secondary">
                  已运行时长：{Math.floor((jvmQuery.data?.uptimeSeconds ?? 0) / 3600)}h{" "}
                  {Math.floor(((jvmQuery.data?.uptimeSeconds ?? 0) % 3600) / 60)}m
                </div>
                <div className="text-fg-muted">
                  非堆内存已用：{Math.round((jvmQuery.data?.nonHeapUsedBytes ?? 0) / 1048576)} MB · GC 器{" "}
                  {(jvmQuery.data?.gcMetrics ?? []).length} 个
                </div>
              </div>
            </div>
          </SurfaceCard>
        </div>
      )}

      {subTab === "trash" && (
        <div className="space-y-3">
          {(trashSummariesQuery.data ?? []).length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTrashAppFilter("ALL")}
                className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer ${
                  trashAppFilter === "ALL"
                    ? "border-brand bg-brand-soft text-brand-text"
                    : "border-line bg-surface text-fg-secondary"
                }`}
              >
                全部应用 ({(trashQuery.data ?? []).length})
              </button>
              {(trashSummariesQuery.data ?? []).map((app) => (
                <button
                  key={app.appCode}
                  type="button"
                  onClick={() => setTrashAppFilter(app.appCode)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer ${
                    trashAppFilter === app.appCode
                      ? "border-brand bg-brand-soft text-brand-text"
                      : "border-line bg-surface text-fg-secondary"
                  }`}
                >
                  {app.appName} ({app.count})
                </button>
              ))}
            </div>
          )}
          <SurfaceCard>
            <ProDataTable
              tableId="system-trash"
              data={
                trashAppFilter === "ALL"
                  ? (trashQuery.data ?? [])
                  : (trashQuery.data ?? []).filter((item) => item.appCode === trashAppFilter)
              }
              columns={trashCols}
              loading={trashQuery.isLoading}
              searchPlaceholder="搜索模块、表名或标题..."
              emptyText="回收站为空，暂无逻辑删除数据"
            />
          </SurfaceCard>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(purgingTrash)}
        onOpenChange={(o) => !o && setPurgingTrash(null)}
        title="确认彻底物理销毁？"
        description={`物理删除「${purgingTrash?.title}」后将无法找回，请谨慎确认。`}
        danger
        loading={purgeMut.isPending}
        onConfirm={() => {
          if (purgingTrash) purgeMut.mutate(purgingTrash);
        }}
      />
    </div>
  );
}
