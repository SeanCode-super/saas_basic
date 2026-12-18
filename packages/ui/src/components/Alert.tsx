import * as React from "react";
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from "lucide-react";
import { cn } from "../utils/cn";

export interface InlineAlertProps {
  tone?: "info" | "success" | "warning" | "danger";
  title?: React.ReactNode;
  children?: React.ReactNode;
  closable?: boolean;
  onClose?: () => void;
  className?: string;
}

const iconMap = {
  info: Info,
  success: CheckCircle2,
  warning: TriangleAlert,
  danger: AlertCircle
};

export function InlineAlert({
  tone = "info",
  title,
  children,
  closable,
  onClose,
  className
}: InlineAlertProps) {
  const Icon = iconMap[tone];
  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-[13px]",
        tone === "info" && "border-brand-border bg-brand-soft text-brand-text",
        tone === "success" && "border-success-border bg-success-soft text-success",
        tone === "warning" && "border-warning-border bg-warning-soft text-warning",
        tone === "danger" && "border-danger-border bg-danger-soft text-danger",
        className
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">
        {title && <div className="font-medium leading-5">{title}</div>}
        {children && <div className="mt-0.5 text-xs opacity-90">{children}</div>}
      </div>
      {closable && onClose && (
        <button
          type="button"
          onClick={onClose}
          className="rounded p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
          aria-label="关闭提示"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
