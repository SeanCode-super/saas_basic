import * as React from "react";
import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
  type VisibilityState
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Columns3, Search } from "lucide-react";
import * as Popover from "@radix-ui/react-popover";
import { cn } from "../utils/cn";
import { Button } from "./Button";
import { Input } from "./Input";
import { EmptyState, Skeleton, useDeferredLoading } from "./Feedback";

export interface ProDataTableProps<TData> {
  tableId?: string;
  data: TData[];
  columns: ColumnDef<TData, unknown>[];
  loading?: boolean;
  emptyText?: string;
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  toolbarLeft?: React.ReactNode;
  toolbarRight?: React.ReactNode;
  enableColumnToggle?: boolean;
  pageSize?: number;
  total?: number;
  page?: number;
  onPageChange?: (nextPage: number) => void;
  className?: string;
  onRowClick?: (row: TData) => void;
}

function readStoredVisibility(tableId?: string): VisibilityState {
  if (!tableId || typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(`sb-col-vis:${tableId}`);
    return raw ? (JSON.parse(raw) as VisibilityState) : {};
  } catch {
    return {};
  }
}

export function ProDataTable<TData>({
  tableId,
  data,
  columns,
  loading = false,
  emptyText = "暂无数据",
  searchPlaceholder,
  searchValue,
  onSearchChange,
  toolbarLeft,
  toolbarRight,
  enableColumnToggle = true,
  pageSize = 15,
  total,
  page,
  onPageChange,
  className,
  onRowClick
}: ProDataTableProps<TData>) {
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [columnVisibility, setColumnVisibility] = React.useState<VisibilityState>(() =>
    readStoredVisibility(tableId)
  );

  React.useEffect(() => {
    if (!tableId || typeof localStorage === "undefined") return;
    try {
      localStorage.setItem(`sb-col-vis:${tableId}`, JSON.stringify(columnVisibility));
    } catch {
      // ignore storage quota errors
    }
  }, [tableId, columnVisibility]);

  const isServerPaginated = total !== undefined && page !== undefined && onPageChange !== undefined;

  const table = useReactTable({
    data,
    columns,
    state: { sorting, columnVisibility },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    ...(isServerPaginated ? {} : { getPaginationRowModel: getPaginationRowModel() }),
    initialState: {
      pagination: { pageSize }
    }
  });

  const rows = table.getRowModel().rows;
  const showEmptySkeleton = useDeferredLoading(loading && rows.length === 0, 320);
  const showRefreshBar = useDeferredLoading(loading && rows.length > 0, 380);
  const pageCount = isServerPaginated
    ? Math.max(1, Math.ceil((total ?? 0) / pageSize))
    : Math.max(1, table.getPageCount());
  const currentPage = isServerPaginated ? page ?? 1 : table.getState().pagination.pageIndex + 1;
  const totalCount = isServerPaginated ? total ?? 0 : data.length;

  const showToolbar = Boolean(
    onSearchChange || toolbarLeft || toolbarRight || (enableColumnToggle && columns.length > 3)
  );

  return (
    <div className={cn("flex min-w-0 flex-col gap-3", className)}>
      {showToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
            {onSearchChange && (
              <Input
                value={searchValue ?? ""}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder || "搜索关键词..."}
                leadingIcon={<Search className="h-3.5 w-3.5" />}
                className="w-60 max-w-full"
              />
            )}
            {toolbarLeft}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {toolbarRight}
            {enableColumnToggle && columns.length > 3 && (
              <Popover.Root>
                <Popover.Trigger asChild>
                  <Button variant="outline" size="sm">
                    <Columns3 className="h-3.5 w-3.5" />
                    列设置
                  </Button>
                </Popover.Trigger>
                <Popover.Portal>
                  <Popover.Content
                    align="end"
                    sideOffset={6}
                    className="z-50 w-48 rounded-xl border border-line bg-surface-elevated p-2 shadow-lg"
                  >
                    <div className="mb-1.5 px-2 text-[11px] font-semibold text-fg-muted">显示列</div>
                    <div className="flex flex-col gap-0.5 max-h-64 overflow-y-auto">
                      {table
                        .getAllLeafColumns()
                        .filter((col) => col.getCanHide())
                        .map((col) => (
                          <label
                            key={col.id}
                            className="flex items-center gap-2 rounded-md px-2 py-1 text-xs text-fg hover:bg-surface-hover cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={col.getIsVisible()}
                              onChange={col.getToggleVisibilityHandler()}
                              className="h-3.5 w-3.5 accent-brand rounded"
                            />
                            <span className="truncate">
                              {typeof col.columnDef.header === "string" ? col.columnDef.header : col.id}
                            </span>
                          </label>
                        ))}
                    </div>
                  </Popover.Content>
                </Popover.Portal>
              </Popover.Root>
            )}
          </div>
        </div>
      )}

      <div className="relative w-full overflow-x-auto rounded-xl border border-line bg-surface">
        {showRefreshBar && (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[2px] overflow-hidden bg-brand/10">
            <div className="sb-table-progress-bar h-full w-1/3 rounded-full bg-brand/70" />
          </div>
        )}
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id} className="border-b border-line bg-surface-subtle/85">
                {headerGroup.headers.map((header) => {
                  const canSort = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  const meta = header.column.columnDef.meta as
                    | { align?: "left" | "center" | "right"; className?: string }
                    | undefined;
                  return (
                    <th
                      key={header.id}
                      style={{
                        width: header.column.columnDef.size ? `${header.column.columnDef.size}px` : undefined
                      }}
                      className={cn(
                        "whitespace-nowrap px-3 py-2.5 text-[12px] font-medium text-fg-muted select-none",
                        meta?.align === "center" && "text-center",
                        meta?.align === "right" && "text-right",
                        canSort && "cursor-pointer hover:text-fg",
                        meta?.className
                      )}
                      onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                    >
                      <span
                        className={cn(
                          "inline-flex items-center gap-1",
                          meta?.align === "center" && "justify-center",
                          meta?.align === "right" && "justify-end"
                        )}
                      >
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                        {canSort &&
                          (sorted === "asc" ? (
                            <ArrowUp className="h-3 w-3 text-brand" />
                          ) : sorted === "desc" ? (
                            <ArrowDown className="h-3 w-3 text-brand" />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 opacity-35" />
                          ))}
                      </span>
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-line-subtle">
            {rows.length === 0 && loading ? (
              showEmptySkeleton ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    {table.getVisibleLeafColumns().map((col) => (
                      <td key={col.id} className="px-3.5 py-3">
                        <Skeleton className="h-4 w-full max-w-[160px]" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : (
                <tr aria-busy="true">
                  <td colSpan={table.getVisibleLeafColumns().length} className="h-40" />
                </tr>
              )
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={table.getVisibleLeafColumns().length} className="p-0">
                  <EmptyState title={emptyText} />
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={row.id}
                  onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                  className={cn(
                    "transition-colors hover:bg-surface-hover/65",
                    onRowClick && "cursor-pointer"
                  )}
                >
                  {row.getVisibleCells().map((cell) => {
                    const meta = cell.column.columnDef.meta as
                      | { align?: "left" | "center" | "right"; className?: string }
                      | undefined;
                    return (
                      <td
                        key={cell.id}
                        style={{ paddingTop: "var(--row-py)", paddingBottom: "var(--row-py)" }}
                        className={cn(
                          "px-3 text-fg align-middle",
                          meta?.align === "center" && "text-center",
                          meta?.align === "right" && "text-right",
                          meta?.className
                        )}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalCount > pageSize && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-fg-muted">
          <span className="tabular-nums">
            共 <strong className="font-medium text-fg">{totalCount}</strong> 条 · 第 {currentPage} / {pageCount} 页
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="xs"
              disabled={currentPage <= 1}
              onClick={() => {
                if (isServerPaginated) onPageChange?.(currentPage - 1);
                else table.previousPage();
              }}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              上一页
            </Button>
            <Button
              variant="outline"
              size="xs"
              disabled={currentPage >= pageCount}
              onClick={() => {
                if (isServerPaginated) onPageChange?.(currentPage + 1);
                else table.nextPage();
              }}
            >
              下一页
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
