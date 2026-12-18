import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../utils/cn";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11.5px] font-medium leading-4 whitespace-nowrap transition-colors",
  {
    variants: {
      tone: {
        neutral: "bg-surface-subtle text-fg-secondary border-line",
        primary: "bg-brand-soft text-brand-text border-brand-border",
        success: "bg-success-soft text-success border-success-border",
        warning: "bg-warning-soft text-warning border-warning-border",
        danger: "bg-danger-soft text-danger border-danger-border",
        solidPrimary: "bg-brand text-brand-fg border-transparent",
        solidDanger: "bg-danger text-white border-transparent"
      }
    },
    defaultVariants: {
      tone: "neutral"
    }
  }
);

export interface StatusBadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {
  dot?: boolean;
}

export function StatusBadge({ className, tone, dot = false, children, ...props }: StatusBadgeProps) {
  return (
    <span className={cn(badgeVariants({ tone }), className)} {...props}>
      {dot && (
        <span
          className={cn(
            "h-1.5 w-1.5 rounded-full shrink-0",
            tone === "success" && "bg-success",
            tone === "warning" && "bg-warning",
            tone === "danger" && "bg-danger",
            tone === "primary" && "bg-brand",
            tone === "solidPrimary" && "bg-brand-fg",
            tone === "solidDanger" && "bg-white",
            (!tone || tone === "neutral") && "bg-fg-muted"
          )}
        />
      )}
      {children}
    </span>
  );
}
