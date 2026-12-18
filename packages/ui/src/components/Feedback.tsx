import * as React from "react";
import { AlertTriangle, Inbox, RefreshCw } from "lucide-react";
import { cn } from "../utils/cn";
import { Button } from "./Button";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("sb-skeleton rounded-md bg-line-subtle", className)} />;
}

/**
 * Delays showing a loading indicator by `delayMs` so fast fetches (<320ms)
 * render cleanly with zero skeleton/spinner flash.
 */
export function useDeferredLoading(loading: boolean, delayMs = 320): boolean {
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    if (!loading) {
      setVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [loading, delayMs]);

  return loading && visible;
}

/**
 * Tracks explicit user-triggered refresh state so Refresh buttons NEVER spin
 * on initial mount, tab switch, or silent background revalidation.
 */
export function useManualRefresh(action: () => unknown | Promise<unknown>) {
  const [refreshing, setRefreshing] = React.useState(false);
  const actionRef = React.useRef(action);
  actionRef.current = action;

  const trigger = React.useCallback(async () => {
    setRefreshing(true);
    try {
      await actionRef.current();
    } finally {
      setRefreshing(false);
    }
  }, []);

  return { refreshing, trigger } as const;
}

/**
 * Atomic drawer/modal opener: triggers data prefetch and waits up to `maxWaitMs`
 * (default 150ms) before opening so the panel appears 100% populated on frame 1
 * without showing an empty/loading body, while never feeling sluggish on slow APIs.
 */
export async function gateOpen(
  prefetch: () => Promise<unknown> | void,
  open: () => void,
  maxWaitMs = 150
): Promise<void> {
  try {
    const pending = prefetch();
    if (pending && typeof (pending as Promise<unknown>).then === "function") {
      await Promise.race([
        (pending as Promise<unknown>).catch(() => undefined),
        new Promise<void>((resolve) => globalThis.setTimeout(resolve, maxWaitMs))
      ]);
    }
  } catch {
    // ignore prefetch failures; still open panel cleanly
  }
  open();
}

export interface EmptyStateProps {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  title = "暂无数据",
  description,
  action,
  icon,
  className
}: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center justify-center py-12 text-center", className)}>
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface-subtle text-fg-muted">
        {icon ?? <Inbox className="h-5 w-5" />}
      </div>
      <div className="text-[13.5px] font-medium text-fg">{title}</div>
      {description && <p className="mt-1 max-w-sm text-xs text-fg-muted">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  /** When this key changes, any captured error is cleared without unmounting children. */
  resetKey?: string | number;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || "页面渲染异常" };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, message: "" });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[280px] flex-col items-center justify-center rounded-xl border border-danger-border bg-surface p-8 text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-danger-soft text-danger">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h3 className="text-sm font-semibold text-fg">{this.props.fallbackTitle || "当前视图加载异常"}</h3>
          <p className="mt-1 max-w-md text-xs text-fg-muted">{this.state.message}</p>
          <Button
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => this.setState({ hasError: false, message: "" })}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            重新渲染
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
