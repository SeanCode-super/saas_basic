import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "../utils/cn";

export interface WorkspaceDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  width?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

export function WorkspaceDrawer({
  open,
  onOpenChange,
  title,
  subtitle,
  width = "560px",
  children,
  footer,
  className
}: WorkspaceDrawerProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="sb-overlay-enter fixed inset-0 z-50 bg-slate-950/35 backdrop-blur-[1.5px]" />
        <DialogPrimitive.Content
          style={{ maxWidth: width }}
          aria-describedby={subtitle ? undefined : undefined}
          className={cn(
            "sb-drawer-enter fixed right-0 top-0 bottom-0 z-50 flex w-full flex-col border-l border-line bg-surface-elevated shadow-2xl focus:outline-none",
            className
          )}
        >
          <div className="flex items-start justify-between gap-3 border-b border-line-subtle px-5 py-4">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-[15px] font-semibold text-fg leading-6 truncate">
                {title}
              </DialogPrimitive.Title>
              {subtitle && (
                <DialogPrimitive.Description className="mt-0.5 text-xs text-fg-muted truncate">
                  {subtitle}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                aria-label="关闭抽屉"
                className="rounded-md p-1 text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </DialogPrimitive.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && (
            <div className="flex items-center justify-end gap-2 border-t border-line-subtle bg-surface-subtle/60 px-5 py-3">
              {footer}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
