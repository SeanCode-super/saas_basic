import { useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import {
  fetchMyNotificationsPage,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead
} from "@saas-basics/core-sdk/api/notify";
import { queryKeys } from "@saas-basics/core-sdk";
import { formatDateTime } from "@saas-basics/shared-domain";
import { Button, Popover, PopoverContent, PopoverTrigger, StatusBadge } from "@saas-basics/ui";

export function NotificationPopover() {
  const [open, setOpen] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const qc = useQueryClient();

  const unreadQuery = useQuery({
    queryKey: queryKeys.notify.unreadCount(),
    queryFn: fetchUnreadCount,
    refetchInterval: 45_000
  });

  const listQuery = useInfiniteQuery({
    queryKey: queryKeys.notify.inbox({ unreadOnly, size: 20 }),
    queryFn: ({ pageParam }) => fetchMyNotificationsPage({ unreadOnly, page: pageParam, size: 20 }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    enabled: open
  });

  const markReadMutation = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.notify.all });
    }
  });

  const markAllMutation = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: () => {
      toast.success("已全部标记为已读");
      void qc.invalidateQueries({ queryKey: queryKeys.notify.all });
    }
  });

  const unreadCount = listQuery.data?.pages[0]?.unreadCount ?? unreadQuery.data ?? 0;
  const totalCount = listQuery.data?.pages[0]?.total ?? 0;
  const seen = new Set<number>();
  const items = (listQuery.data?.pages.flatMap((p) => p.records) ?? []).filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="消息通知"
          className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-fg-secondary transition-colors hover:border-line hover:bg-surface-hover hover:text-fg cursor-pointer"
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span className="absolute -right-1.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold text-white ring-2 ring-surface tabular-nums">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="flex w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden"
      >
          <div className="flex items-center justify-between border-b border-line-subtle px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-[13.5px] font-semibold text-fg">消息通知</span>
              {unreadCount > 0 && <StatusBadge tone="danger">{unreadCount} 未读</StatusBadge>}
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setUnreadOnly((v) => !v)}
              >
                {unreadOnly ? "看全部" : "仅未读"}
              </Button>
              <Button
                variant="ghost"
                size="xs"
                loading={markAllMutation.isPending}
                disabled={unreadCount === 0}
                onClick={() => markAllMutation.mutate()}
              >
                <CheckCheck className="h-3.5 w-3.5" />
                全读
              </Button>
            </div>
          </div>

          <div className="max-h-[360px] divide-y divide-line-subtle overflow-y-auto">
            {listQuery.isLoading && items.length === 0 ? (
              <div className="sb-delayed-loading py-10 text-center text-xs text-fg-muted">加载消息中...</div>
            ) : items.length === 0 ? (
              <div className="py-10 text-center text-xs text-fg-muted">暂无消息通知</div>
            ) : (
              <>
                {items.map((msg) => (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => {
                      if (msg.readStatus === 0) markReadMutation.mutate(msg.id);
                    }}
                    className="flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors hover:bg-surface-hover cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 truncate text-[13px] font-medium text-fg">
                        {msg.readStatus === 0 && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />}
                        <span className="truncate">{msg.title}</span>
                      </span>
                      <span className="shrink-0 text-[11px] text-fg-muted tabular-nums">
                        {formatDateTime(msg.createdAt, false)}
                      </span>
                    </div>
                    <p className="line-clamp-2 text-xs text-fg-muted leading-relaxed">{msg.content}</p>
                  </button>
                ))}
                {listQuery.hasNextPage && (
                  <div className="px-4 py-2.5 text-center">
                    <Button
                      variant="ghost"
                      size="xs"
                      loading={listQuery.isFetchingNextPage}
                      onClick={() => void listQuery.fetchNextPage()}
                    >
                      加载更多（已显示 {items.length} / {totalCount}）
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
      </PopoverContent>
    </Popover>
  );
}
