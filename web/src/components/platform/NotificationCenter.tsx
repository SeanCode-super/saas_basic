import { startTransition, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, CircleCheck, RefreshCw, Send, ShieldAlert, Workflow } from "lucide-react";
import { toast } from "sonner";
import {
  fetchMyNotificationsPage,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
  sendTestNotification,
  type NotifyCategory,
  type NotifyMessage
} from "@saas-basics/core-sdk/api/notify";
import { queryKeys } from "@saas-basics/core-sdk";
import { formatDateTime } from "@saas-basics/shared-domain";
import { Button, Popover, PopoverContent, PopoverTrigger, StatusBadge, cn } from "@saas-basics/ui";

const CATEGORY_TABS: Array<{ key: NotifyCategory; label: string }> = [
  { key: "ALL", label: "全部" },
  { key: "WORKFLOW", label: "流程审批" },
  { key: "AUDIT", label: "安全审计" },
  { key: "SYSTEM", label: "系统公告" }
];

export function NotificationCenter() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<NotifyCategory>("ALL");

  const unreadQuery = useQuery({
    queryKey: queryKeys.notify.unreadCount(),
    queryFn: fetchUnreadCount,
    refetchInterval: 45_000
  });

  const listQuery = useInfiniteQuery({
    queryKey: queryKeys.notify.inbox({ category: activeCategory, size: 20 }),
    queryFn: ({ pageParam }) =>
      fetchMyNotificationsPage({
        category: activeCategory === "ALL" ? undefined : activeCategory,
        page: pageParam,
        size: 20
      }),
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

  const testNotifyMutation = useMutation({
    mutationFn: async () => {
      const samples = [
        {
          category: "WORKFLOW",
          title: "【待办审批】紧急采买申请等待审批",
          content: `流程单号【WF-${Date.now().toString().slice(-6)}】发起人提交了审批申请，请尽快处理。`,
          bizType: "WORKFLOW_TASK",
          bizId: "1"
        },
        {
          category: "AUDIT",
          title: "【安全审计】检测到跨网段访问尝试",
          content: "安全防线已拦截一次非授权 IP 访问管理接口的操作，规则库已更新。",
          bizType: "SECURITY_ALERT",
          bizId: "SEC-LOG"
        },
        {
          category: "SYSTEM",
          title: "【系统公告】平台双令牌自动刷新验证通过",
          content: "用户无感凭据自动续期链路工作正常，会话持久度持续保持安全最优。",
          bizType: "SYSTEM_ANNOUNCE",
          bizId: "SYS-01"
        }
      ];
      await sendTestNotification(samples[Math.floor(Math.random() * samples.length)]);
    },
    onSuccess: () => {
      toast.success("已推送实时测试通知");
      void qc.invalidateQueries({ queryKey: queryKeys.notify.all });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "发送测试通知失败");
    }
  });

  const unreadCount = listQuery.data?.pages[0]?.unreadCount ?? unreadQuery.data ?? 0;
  const totalCount = listQuery.data?.pages[0]?.total ?? 0;

  const filteredItems = useMemo(() => {
    const seen = new Set<number>();
    const merged: NotifyMessage[] = [];
    for (const page of listQuery.data?.pages ?? []) {
      for (const item of page.records) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          merged.push(item);
        }
      }
    }
    return merged;
  }, [listQuery.data]);

  const handleCardClick = (item: NotifyMessage) => {
    if (item.readStatus === 0) {
      markReadMutation.mutate(item.id);
    }
    if (item.bizType === "WORKFLOW_TASK") {
      setOpen(false);
      startTransition(() => navigate("/workflow"));
    } else if (item.bizType === "SECURITY_ALERT") {
      setOpen(false);
      startTransition(() => navigate("/audit"));
    } else if (item.bizType === "EXPORT_TASK") {
      setOpen(false);
      startTransition(() => navigate("/file/download-center"));
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="消息通知中心"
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
        className="flex w-[400px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden p-0"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line-subtle px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="text-[14px] font-semibold text-fg">消息通知中心</span>
            {unreadCount > 0 && <StatusBadge tone="danger">{unreadCount} 未读</StatusBadge>}
          </div>
          <Button
            variant="ghost"
            size="xs"
            loading={markAllMutation.isPending}
            disabled={unreadCount === 0}
            onClick={() => markAllMutation.mutate()}
          >
            <CheckCheck className="h-3.5 w-3.5" />
            全部已读
          </Button>
        </div>

        {/* Category tabs */}
        <div className="flex items-center gap-1 border-b border-line-subtle bg-surface-subtle/60 px-3 py-1.5">
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveCategory(tab.key)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                activeCategory === tab.key
                  ? "bg-surface text-brand-text shadow-2xs"
                  : "text-fg-muted hover:text-fg"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* List */}
        <div className="max-h-[360px] divide-y divide-line-subtle overflow-y-auto">
          {listQuery.isLoading && filteredItems.length === 0 ? (
            <div className="sb-delayed-loading py-10 text-center text-xs text-fg-muted">加载消息中...</div>
          ) : filteredItems.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 py-10 text-center text-xs text-fg-muted">
              <CircleCheck className="h-6 w-6 text-emerald-500/80" />
              <span>当前分类暂无未处理消息</span>
            </div>
          ) : (
            <>
              {filteredItems.map((msg) => (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => handleCardClick(msg)}
                  className="flex w-full items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-surface-hover cursor-pointer"
                >
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-brand">
                    {msg.category === "AUDIT" ? (
                      <ShieldAlert className="h-3.5 w-3.5 text-danger" />
                    ) : msg.category === "WORKFLOW" ? (
                      <Workflow className="h-3.5 w-3.5 text-brand" />
                    ) : (
                      <Bell className="h-3.5 w-3.5 text-amber-500" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 truncate text-[12.5px] font-medium text-fg">
                        {msg.readStatus === 0 && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-danger" />}
                        <span className="truncate">{msg.title}</span>
                      </span>
                      <span className="shrink-0 text-[10.5px] text-fg-muted tabular-nums">
                        {formatDateTime(msg.createdAt, false)}
                      </span>
                    </div>
                    <p className="line-clamp-2 text-xs text-fg-muted leading-relaxed">{msg.content}</p>
                  </div>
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
                    加载更多（已显示 {filteredItems.length} / {totalCount}）
                  </Button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-line-subtle bg-surface-subtle/60 px-3 py-2">
          <Button
            variant="ghost"
            size="xs"
            loading={testNotifyMutation.isPending}
            onClick={() => testNotifyMutation.mutate()}
          >
            <Send className="h-3 w-3" />
            发送测试通知
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => void qc.invalidateQueries({ queryKey: queryKeys.notify.all })}
          >
            <RefreshCw className="h-3 w-3" />
            刷新
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
