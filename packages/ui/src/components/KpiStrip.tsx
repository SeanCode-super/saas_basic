import * as React from "react";
import { cn } from "../utils/cn";

export interface KpiItem {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: "default" | "brand" | "success" | "warning" | "danger";
}

export interface KpiStripProps {
  items: KpiItem[];
  columns?: 3 | 4 | 5 | 6;
  className?: string;
}

export function KpiStrip({ items, columns = 4, className }: KpiStripProps) {
  const colsClass =
    columns === 3
      ? "grid-cols-1 sm:grid-cols-3"
      : columns === 5
        ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
        : columns === 6
          ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6"
          : "grid-cols-2 lg:grid-cols-4";

  return (
    <div className={cn("grid gap-3", colsClass, className)}>
      {items.map((item) => (
        <div
          key={item.label}
          className="flex flex-col gap-1 rounded-xl border border-line bg-surface px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.02)]"
        >
          <span className="text-xs font-medium text-fg-muted">{item.label}</span>
          <div
            className={cn(
              "text-xl font-semibold tracking-tight tabular-nums leading-7",
              item.tone === "brand" && "text-brand-text",
              item.tone === "success" && "text-success",
              item.tone === "warning" && "text-warning",
              item.tone === "danger" && "text-danger",
              (!item.tone || item.tone === "default") && "text-fg"
            )}
          >
            {item.value}
          </div>
          {item.hint && <span className="text-[11.5px] text-fg-muted">{item.hint}</span>}
        </div>
      ))}
    </div>
  );
}
