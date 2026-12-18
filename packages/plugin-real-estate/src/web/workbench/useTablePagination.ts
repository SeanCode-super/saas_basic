import { useCallback, useEffect, useMemo, useState } from "react";

/**
 * 轻量客户端分页 Hook（1:1 复刻原 Vue `useClientPagination`）。
 * 支持直接传入数组或 getter 函数，自动在总数/页大小变化时收敛页码。
 */
export function useClientPagination<T>(
  source: T[] | (() => T[]),
  defaultSize = 20
) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(defaultSize);

  const allRows = useMemo<T[]>(() => {
    const val = typeof source === "function" ? source() : source;
    return Array.isArray(val) ? val : [];
  }, [source]);

  const total = allRows.length;
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, size)));

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const pagedRows = useMemo<T[]>(() => {
    const safePage = Math.min(Math.max(1, page), totalPages);
    const start = (safePage - 1) * size;
    return allRows.slice(start, start + size);
  }, [allRows, page, size, totalPages]);

  const reset = useCallback(() => {
    setPage(1);
  }, []);

  return {
    page,
    setPage,
    size,
    setSize,
    total,
    totalPages,
    pagedRows,
    reset
  };
}
