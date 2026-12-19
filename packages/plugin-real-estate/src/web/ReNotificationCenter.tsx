import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  AlertTriangle,
  Bell,
  Calendar,
  CircleCheck,
  Clock,
  Coins,
  RefreshCw,
  Stamp
} from "lucide-react";
import { getAuthBridge } from "@saas-basics/core-sdk";
import { Button, Popover, PopoverContent, PopoverTrigger, cn } from "@saas-basics/ui";
import {
  claimRePoolOpportunity,
  getReMenuBadges,
  markAllReNotificationsRead,
  type ReBusinessReminderItem
} from "../api/real-estate";
import { ReReminderInbox } from "./workbench/ReReminderInbox";

type BizCategory = "ALL" | "POOL" | "FOLLOWUP" | "APPROVAL" | "FINANCE";

const CATEGORY_PORTAL_MAP: Record<BizCategory, { label: string; path: string }> = {
  ALL: { label: "进入今日工作台", path: "/apps/real_estate/work/today" },
  POOL: { label: "进入公海抢客池", path: "/apps/real_estate/customers/pool" },
  FOLLOWUP: { label: "进入跟进与带看", path: "/apps/real_estate/visits/schedule" },
  APPROVAL: { label: "进入审批中心", path: "/apps/real_estate/oa/approvals" },
  FINANCE: { label: "进入资金佣金", path: "/apps/real_estate/commissions/mine" }
};

export function ReNotificationCenter() {
  const navigate = useNavigate();
  const location = useLocation();

  const [open, setOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<BizCategory>("ALL");
  const [loading, setLoading] = useState(false);
  const [claimingId, setClaimingId] = useState<number | null>(null);
  const [estateRevision, setEstateRevision] = useState(0);
  const [totalUnread, setTotalUnread] = useState(0);
  const [bizItems, setBizItems] = useState<ReBusinessReminderItem[]>([]);

  const poolCount = useMemo(
    () => bizItems.filter((i) => i.category === "POOL").length,
    [bizItems]
  );

  const filteredBizItems = useMemo(() => {
    if (activeCategory === "ALL") return bizItems;
    if (activeCategory === "FOLLOWUP") {
      return bizItems.filter((i) => i.category === "FOLLOWUP" || i.category === "VISIT");
    }
    return bizItems.filter((i) => i.category === activeCategory);
  }, [activeCategory, bizItems]);

  const refreshBusinessReminders = useCallback(async () => {
    if (!getAuthBridge().getAccessToken()) return;
    setLoading(true);
    try {
      const res = await getReMenuBadges();
      setBizItems(res?.items || []);
      setTotalUnread(Number(res?.totalCount || 0));
      window.dispatchEvent(new CustomEvent("re-badges-updated", { detail: res?.badges || {} }));
    } catch {
      // 静默容错，避免非房产空间报错
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (getAuthBridge().getAccessToken()) {
      void refreshBusinessReminders();
    }
    const onExternal = () => {
      if (getAuthBridge().getAccessToken()) {
        void refreshBusinessReminders();
      }
    };
    window.addEventListener("re-refresh-reminders", onExternal);
    window.addEventListener("re-badges-refresh", onExternal);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && getAuthBridge().getAccessToken()) {
        void refreshBusinessReminders();
      }
    }, 60_000);
    return () => {
      window.removeEventListener("re-refresh-reminders", onExternal);
      window.removeEventListener("re-badges-refresh", onExternal);
      window.clearInterval(timer);
    };
  }, [refreshBusinessReminders]);

  useEffect(() => {
    if (getAuthBridge().getAccessToken()) {
      void refreshBusinessReminders();
    }
  }, [location.pathname, refreshBusinessReminders]);

  useEffect(() => {
    if (open && getAuthBridge().getAccessToken()) {
      setEstateRevision((v) => v + 1);
      void refreshBusinessReminders();
    }
  }, [open, refreshBusinessReminders]);

  const handleReadAll = async () => {
    try {
      await markAllReNotificationsRead();
      setEstateRevision((v) => v + 1);
      await refreshBusinessReminders();
      toast.success("业务提醒已全部标为已读");
    } catch {
      toast.error("标记已读失败");
    }
  };

  const handleBizItemClick = (item: ReBusinessReminderItem) => {
    if (item.routePath) {
      navigate(item.routePath);
    }
    setOpen(false);
  };

  const goCategoryPortal = (cat: BizCategory) => {
    const target = CATEGORY_PORTAL_MAP[cat] || CATEGORY_PORTAL_MAP.ALL;
    navigate(target.path);
    setOpen(false);
  };

  const handleQuickClaim = async (item: ReBusinessReminderItem) => {
    if (!item.opportunityId || claimingId) return;
    setClaimingId(item.opportunityId);
    try {
      await claimRePoolOpportunity(item.opportunityId);
      toast.success("抢入成功！客户已归入您的「我的客户」");
      setOpen(false);
      await refreshBusinessReminders();
      navigate(`/apps/real_estate/customers/opportunities/${item.opportunityId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "手慢一步，客户已被其他顾问抢入");
      await refreshBusinessReminders();
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="业务提醒中心"
          className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-fg-secondary transition-colors hover:border-line hover:bg-surface-hover hover:text-brand-text cursor-pointer"
        >
          <Bell className="h-4 w-4" />
          {totalUnread > 0 && (
            <span className="absolute -right-1.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold text-white ring-2 ring-surface tabular-nums">
              {totalUnread > 99 ? "99+" : totalUnread}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="flex w-[410px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden p-0"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line-subtle px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="text-[14px] font-semibold text-fg">业务提醒中心</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              实时同步
            </span>
          </div>
          <Button
            variant="ghost"
            size="xs"
            disabled={totalUnread === 0}
            onClick={() => void handleReadAll()}
          >
            全部已读
          </Button>
        </div>

        {/* Business category tabs */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-line-subtle bg-surface-subtle/60 px-3 py-1.5 [scrollbar-width:none]">
          {(
            [
              { key: "ALL", label: "全部" },
              { key: "POOL", label: `公海抢客${poolCount > 0 ? `(${poolCount})` : ""}` },
              { key: "FOLLOWUP", label: "跟进带看" },
              { key: "APPROVAL", label: "待我审批" },
              { key: "FINANCE", label: "回款预警" }
            ] as Array<{ key: BizCategory; label: string }>
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveCategory(tab.key)}
              className={cn(
                "shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                activeCategory === tab.key
                  ? "bg-surface text-brand-text shadow-2xs"
                  : "text-fg-muted hover:text-fg"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Reminders body */}
        <div className="max-h-[400px] divide-y divide-line-subtle overflow-y-auto">
          {filteredBizItems.map((item) => (
            <div
              key={item.id}
              onClick={() => handleBizItemClick(item)}
              className="flex items-start gap-2.5 px-4 py-3 transition-colors hover:bg-surface-hover cursor-pointer"
            >
              <span
                className={cn(
                  "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                  item.category === "RISK"
                    ? "bg-red-500/10 text-red-600"
                    : item.category === "APPROVAL"
                      ? "bg-indigo-500/10 text-indigo-600"
                      : item.category === "FINANCE"
                        ? "bg-amber-500/10 text-amber-600"
                        : "bg-brand-soft text-brand-text"
                )}
              >
                {item.category === "RISK" ? (
                  <AlertTriangle className="h-3.5 w-3.5" />
                ) : item.category === "APPROVAL" ? (
                  <Stamp className="h-3.5 w-3.5" />
                ) : item.category === "VISIT" ? (
                  <Calendar className="h-3.5 w-3.5" />
                ) : item.category === "FINANCE" ? (
                  <Coins className="h-3.5 w-3.5" />
                ) : (
                  <Clock className="h-3.5 w-3.5" />
                )}
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[12.5px] font-medium text-fg">{item.title}</span>
                  {item.critical && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-danger" />}
                </div>
                <p className="line-clamp-2 text-xs text-fg-muted leading-relaxed">{item.summary}</p>
                <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-fg-muted">
                  <span>{item.timeText}</span>
                  {item.category === "POOL" && item.opportunityId ? (
                    <Button
                      variant="primary"
                      size="xs"
                      loading={claimingId === item.opportunityId}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleQuickClaim(item);
                      }}
                    >
                      立即抢入
                    </Button>
                  ) : item.routePath ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleBizItemClick(item);
                      }}
                      className="font-medium text-brand-text hover:underline cursor-pointer"
                    >
                      前往办理
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ))}

          {open && activeCategory === "ALL" && (
            <div className="p-2">
              <ReReminderInbox
                embedded
                pageSize={4}
                revision={estateRevision}
                onRead={() => void refreshBusinessReminders()}
                onNavigate={() => setOpen(false)}
              />
            </div>
          )}

          {filteredBizItems.length === 0 && activeCategory !== "ALL" && (
            <div className="flex flex-col items-center gap-2 py-10 text-center text-xs text-fg-muted">
              <CircleCheck className="h-7 w-7 text-emerald-500/80" />
              <span>当前分类暂无待处理业务提醒</span>
              <Button variant="secondary" size="xs" onClick={() => goCategoryPortal(activeCategory)}>
                {CATEGORY_PORTAL_MAP[activeCategory].label}
              </Button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-line-subtle bg-surface-subtle/60 px-3 py-2">
          <button
            type="button"
            onClick={() => goCategoryPortal(activeCategory)}
            className="text-xs font-medium text-brand-text hover:underline cursor-pointer"
          >
            {CATEGORY_PORTAL_MAP[activeCategory].label}
          </button>
          <Button variant="ghost" size="xs" loading={loading} onClick={() => void refreshBusinessReminders()}>
            <RefreshCw className="h-3 w-3" />
            刷新
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
