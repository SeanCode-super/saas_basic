import { useMemo, useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import "./workbench.css";

export interface ReTablePagerProps {
  total: number;
  page: number;
  size: number;
  pageSizes?: number[];
  hideWhenEmpty?: boolean;
  compact?: boolean;
  onPageChange?: (page: number) => void;
  onSizeChange?: (size: number) => void;
  onChange?: (payload: { page: number; size: number }) => void;
}

const DEFAULT_PAGE_SIZES = [10, 20, 50, 100];

function buildPageWindow(current: number, totalPages: number, maxButtons = 5): Array<number | "ellipsis-left" | "ellipsis-right"> {
  if (totalPages <= maxButtons + 2) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const result: Array<number | "ellipsis-left" | "ellipsis-right"> = [1];
  const half = Math.floor(maxButtons / 2);
  let start = Math.max(2, current - half);
  let end = Math.min(totalPages - 1, start + maxButtons - 1);
  if (end - start + 1 < maxButtons) {
    start = Math.max(2, end - maxButtons + 1);
  }
  if (start > 2) result.push("ellipsis-left");
  for (let p = start; p <= end; p++) result.push(p);
  if (end < totalPages - 1) result.push("ellipsis-right");
  result.push(totalPages);
  return result;
}

export function ReTablePager({
  total,
  page,
  size,
  pageSizes = DEFAULT_PAGE_SIZES,
  hideWhenEmpty = true,
  compact = false,
  onPageChange,
  onSizeChange,
  onChange
}: ReTablePagerProps) {
  const [jumpInput, setJumpInput] = useState("");
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, size)));

  const pages = useMemo(() => buildPageWindow(page, totalPages, compact ? 3 : 5), [page, totalPages, compact]);

  if (hideWhenEmpty && total <= 0) {
    return null;
  }

  const goPage = (target: number) => {
    const next = Math.min(totalPages, Math.max(1, target));
    if (next === page) return;
    onPageChange?.(next);
    onChange?.({ page: next, size });
  };

  const handleSizeChange = (nextSize: number) => {
    onSizeChange?.(nextSize);
    onPageChange?.(1);
    onChange?.({ page: 1, size: nextSize });
  };

  const commitJump = () => {
    const num = Number(jumpInput.trim());
    if (Number.isFinite(num) && num >= 1) {
      goPage(Math.floor(num));
    }
    setJumpInput("");
  };

  const onJumpKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      commitJump();
    }
  };

  return (
    <div className="re-table-pager" role="navigation" aria-label="分页导航">
      {!compact && <span className="re-pager-total re-tabular">共 {total} 条</span>}

      {!compact && (
        <select
          aria-label="每页条数"
          className="re-pager-size-select"
          value={size}
          onChange={(e) => handleSizeChange(Number(e.target.value))}
        >
          {pageSizes.map((s) => (
            <option key={s} value={s}>
              {s} 条/页
            </option>
          ))}
        </select>
      )}

      <button
        type="button"
        className="re-pager-btn"
        disabled={page <= 1}
        aria-label="上一页"
        onClick={() => goPage(page - 1)}
      >
        <ChevronLeft className="h-3.5 w-3.5" />
      </button>

      {pages.map((item) =>
        typeof item === "number" ? (
          <button
            key={item}
            type="button"
            className={`re-pager-btn re-tabular ${item === page ? "is-active" : ""}`}
            aria-current={item === page ? "page" : undefined}
            onClick={() => goPage(item)}
          >
            {item}
          </button>
        ) : (
          <span key={item} className="re-pager-ellipsis">
            ···
          </span>
        )
      )}

      <button
        type="button"
        className="re-pager-btn"
        disabled={page >= totalPages}
        aria-label="下一页"
        onClick={() => goPage(page + 1)}
      >
        <ChevronRight className="h-3.5 w-3.5" />
      </button>

      {!compact && totalPages > 1 && (
        <label className="re-pager-jumper">
          <span>前往</span>
          <input
            type="text"
            inputMode="numeric"
            value={jumpInput}
            placeholder={String(page)}
            aria-label="跳转页码"
            onChange={(e) => setJumpInput(e.target.value.replace(/[^\d]/g, ""))}
            onKeyDown={onJumpKeyDown}
            onBlur={commitJump}
          />
          <span>页</span>
        </label>
      )}
    </div>
  );
}

export default ReTablePager;
