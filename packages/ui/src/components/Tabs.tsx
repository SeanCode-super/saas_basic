import * as React from "react";
import { cn } from "../utils/cn";

export interface TabOption<T extends string = string> {
  value: T;
  label: React.ReactNode;
  badge?: number | string;
  disabled?: boolean;
}

export interface SegmentedTabsProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: TabOption<T>[];
  className?: string;
  size?: "sm" | "md";
}

export function SegmentedTabs<T extends string = string>({
  value,
  onChange,
  options,
  className,
  size = "md"
}: SegmentedTabsProps<T>) {
  return (
    <div
      role="tablist"
      className={cn(
        "inline-flex items-center gap-0.5 rounded-lg border border-line-subtle bg-surface-subtle p-0.5 max-w-full overflow-x-auto",
        className
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={opt.disabled}
            onClick={() => onChange(opt.value)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-all duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed",
              size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-[13px]",
              active
                ? "bg-surface text-fg shadow-xs ring-1 ring-line/60"
                : "text-fg-muted hover:text-fg"
            )}
          >
            <span>{opt.label}</span>
            {opt.badge !== undefined && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[11px] leading-none tabular-nums",
                  active ? "bg-brand-soft text-brand-text" : "bg-line-subtle text-fg-muted"
                )}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
