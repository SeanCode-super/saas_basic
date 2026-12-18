import * as React from "react";
import { cn } from "../utils/cn";

export interface ControlSurfaceProps {
  title: React.ReactNode;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function ControlSurface({ title, badge, actions, children, className }: ControlSurfaceProps) {
  return (
    <div className={cn("mx-auto flex w-full max-w-[1680px] flex-col gap-4", className)}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <h1 className="truncate text-[18px] font-semibold tracking-tight text-fg">{title}</h1>
          {badge}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
