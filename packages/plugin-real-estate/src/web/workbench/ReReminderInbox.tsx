import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { CheckCheck, CheckCircle2, ExternalLink, RefreshCw, Sparkles } from "lucide-react";
import { getAuthBridge } from "@saas-basics/core-sdk";
import { Button, InlineAlert } from "@saas-basics/ui";
import {
  claimRePoolOpportunity,
  completeReWorkPlan,
  getReMenuBadges,
  listReNotifications,
  markAllReNotificationsRead,
  markReNotificationRead,
  type ReBusinessReminderItem
} from "../../api";
import {
  reminderDate,
  reminderDestination,
  type Reminder,
  type ReminderDestination
} from "../../../../../shared/real-estate/notifications";
import {
  dispatchReBadgesUpdate,
  extractErrMsg,
  useWorkbenchAuth
} from "./_workbenchHelpers";
import { ReTablePager } from "./ReTablePager";
import "./workbench.css";

export type ReminderCategoryFilter = "ALL" | "POOL" | "FOLLOWUP" | "APPROVAL" | "FINANCE" | "RISK";

export interface ReReminderInboxProps {
  recordId?: number;
  revision?: number;
  embedded?: boolean;
  compactRail?: boolean;
  pageSize?: number;
  onRead?: () => void;
  onNavigate?: (path: string, query?: Record<string, string>) => void;
}

const CATEGORY_TABS: Array<{ key: ReminderCategoryFilter; label: string }> = [
  { key: "ALL", label: "全部" },
  { key: "FOLLOWUP", label: "跟进/带看" },
  { key: "POOL", label: "公海抢客" },
  { key: "APPROVAL", label: "审批" },
  { key: "FINANCE", label: "资金/佣金" },
  { key: "RISK", label: "预警" }
];

function classifyReminder(row: Reminder): ReminderCategoryFilter {
  const ev = (row.eventType || "").toUpperCase();
  const title = row.title || "";
  if (ev.includes("POOL") || title.includes("公海")) return "POOL";
  if (ev.includes("APPROVAL") || ev.includes("OA") || ev.includes("LEAVE") || title.includes("审批") || title.includes("请假")) {
    return "APPROVAL";
  }
  if (ev.includes("COMMISSION") || ev.includes("PAYMENT") || ev.includes("RECEIPT") || title.includes("佣金") || title.includes("回款")) {
    return "FINANCE";
  }
  if (ev.includes("RISK") || ev.includes("OVERDUE") || title.includes("逾期") || title.includes("预警")) {
    return "RISK";
  }
  if (
    ev.startsWith("PLAN_") ||
    ev.startsWith("VISIT") ||
    ev.includes("RADAR") ||
    ev.includes("LEAD") ||
    ev.includes("OPPORTUNITY") ||
    title.includes("计划") ||
    title.includes("待办") ||
    title.includes("带看") ||
    title.includes("客户")
  ) {
    return "FOLLOWUP";
  }
  return "ALL";
}

function categoryMatches(filter: ReminderCategoryFilter, bizCat: ReBusinessReminderItem["category"]): boolean {
  if (filter === "ALL") return true;
  if (filter === "FOLLOWUP") return bizCat === "FOLLOWUP" || bizCat === "VISIT";
  return bizCat === filter;
}

function shortDate(row: Reminder): string {
  const full = reminderDate(row);
  return full.length >= 16 ? full.slice(5, 16) : full;
}

function extractPlanId(row: Reminder): number | undefined {
  const ev = (row.eventType || "").toUpperCase();
  if (!ev.startsWith("PLAN_")) return undefined;
  const match = /#(\d+)/.exec(`${row.title || ""} ${row.sanitizedBody || ""}`);
  if (match) {
    const id = Number(match[1]);
    return Number.isSafeInteger(id) && id > 0 ? id : undefined;
  }
  return undefined;
}

export function ReReminderInbox({
  recordId,
  revision = 0,
  embedded = false,
  compactRail = false,
  pageSize = 5,
  onRead,
  onNavigate
}: ReReminderInboxProps) {
  const navigate = useNavigate();
  const { enabledRealEstatePaths, workspaceKind } = useWorkbenchAuth();
  const canPool = workspaceKind !== "PERSONAL" && enabledRealEstatePaths.has("customers/pool");
  const allowedCategory = useCallback((key: ReminderCategoryFilter | "VISIT") => {
    if (key === "POOL") return canPool;
    if (key === "APPROVAL") return enabledRealEstatePaths.has("oa/approvals");
    if (key === "FINANCE") return enabledRealEstatePaths.has("commissions/mine") || enabledRealEstatePaths.has("funds/receipts");
    return true;
  }, [canPool, enabledRealEstatePaths]);

  const [allRows, setRows] = useState<Reminder[]>([]);
  const [allBizItems, setBizItems] = useState<ReBusinessReminderItem[]>([]);
  const rows = useMemo(() => allRows.filter((row) => allowedCategory(classifyReminder(row))), [allRows, allowedCategory]);
  const bizItems = useMemo(() => allBizItems.filter((item) => {
    if (!allowedCategory(item.category)) return false;
    if (!item.routePath) return true;
    const route = /^\/apps\/real_estate\/([^/?#]+\/[^/?#]+)/.exec(item.routePath);
    return !!route && enabledRealEstatePaths.has(route[1]);
  }), [allBizItems, allowedCategory, enabledRealEstatePaths]);
  const [unreadOnly, setUnreadOnly] = useState(true);
  const [category, setCategory] = useState<ReminderCategoryFilter>("ALL");
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const [markingIds, setMarkingIds] = useState<number[]>([]);
  const [claimingId, setClaimingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  const sequenceRef = useRef(0);
  const cursorRef = useRef<number | undefined>(undefined);
  const lastScopeRef = useRef("");

  const syncBadges = useCallback(async () => {
    if (!getAuthBridge().getAccessToken()) return;
    try {
      const res = await getReMenuBadges();
      setBizItems(res?.items || []);
      window.dispatchEvent(new CustomEvent("re-badges-updated", { detail: res?.badges || {} }));
    } catch {
      // 静默容错
    }
  }, []);

  const load = useCallback(
    async (append = false) => {
      if (!getAuthBridge().getAccessToken()) return;
      const beforeId = append ? cursorRef.current : undefined;
      if (append && (!beforeId || busy)) return;
      const callId = ++sequenceRef.current;
      setBusy(true);
      setError("");

      const scope = JSON.stringify([recordId ?? null, unreadOnly]);
      if (!append && lastScopeRef.current !== scope) {
        setRows([]);
        setMore(false);
        cursorRef.current = undefined;
      }
      if (!append) lastScopeRef.current = scope;

      try {
        const fetched = await listReNotifications({
          recordId,
          beforeId,
          unreadOnly: recordId ? false : unreadOnly
        });
        if (callId !== sequenceRef.current) return;

        cursorRef.current = fetched[fetched.length - 1]?.id;
        setRows((prev) => {
          const base = append ? [...prev] : [];
          const seen = new Set(base.map((r) => r.id));
          for (const item of fetched) {
            if (!seen.has(item.id) && (recordId || !unreadOnly || !item.readFlag)) {
              base.push(item);
            }
          }
          return base;
        });
        setMore(!recordId && fetched.length === 50);
        if (!append && !recordId) {
          void syncBadges();
        }
      } catch (err: unknown) {
        if (callId === sequenceRef.current) {
          const status = (err as { statusCode?: number; response?: { status?: number } })?.statusCode ??
            (err as { response?: { status?: number } })?.response?.status;
          if (status && [401, 403, 404].includes(status)) {
            setRows([]);
            setMore(false);
            cursorRef.current = undefined;
          }
          setError(extractErrMsg(err, "提醒读取失败，请重试"));
        }
      } finally {
        if (callId === sequenceRef.current) {
          setBusy(false);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recordId, unreadOnly, syncBadges]
  );

  useEffect(() => {
    setCurrentPage(1);
    void load(false);
  }, [recordId, revision, unreadOnly, load]);

  useEffect(() => {
    const onExternalRefresh = () => {
      void load(false);
    };
    window.addEventListener("re-refresh-reminders", onExternalRefresh);
    return () => window.removeEventListener("re-refresh-reminders", onExternalRefresh);
  }, [load]);

  const filteredBizItems = useMemo(() => {
    if (recordId || embedded) return [];
    return bizItems.filter((item) => categoryMatches(category, item.category));
  }, [bizItems, category, embedded, recordId]);

  const entries = useMemo(() => {
    return rows
      .filter((row) => category === "ALL" || classifyReminder(row) === category)
      .map((row) => ({
        row,
        destination: reminderDestination(row.target, enabledRealEstatePaths, row)
      }));
  }, [rows, category, enabledRealEstatePaths]);

  const unreadCount = useMemo(
    () => rows.filter((r) => !r.readFlag).length,
    [rows]
  );

  const categoryCounts = useMemo(() => {
    const map: Record<ReminderCategoryFilter, number> = {
      ALL: rows.length + (recordId || embedded ? 0 : bizItems.length),
      FOLLOWUP: 0,
      POOL: 0,
      APPROVAL: 0,
      FINANCE: 0,
      RISK: 0
    };
    for (const r of rows) {
      const c = classifyReminder(r);
      if (c !== "ALL") map[c] += 1;
    }
    if (!recordId && !embedded) {
      for (const b of bizItems) {
        if (b.category === "VISIT" || b.category === "FOLLOWUP") map.FOLLOWUP += 1;
        else if (b.category === "POOL") map.POOL += 1;
        else if (b.category === "APPROVAL") map.APPROVAL += 1;
        else if (b.category === "FINANCE") map.FINANCE += 1;
        else if (b.category === "RISK") map.RISK += 1;
      }
    }
    return map;
  }, [rows, bizItems, recordId, embedded]);

  const effectivePageSize = Math.max(1, pageSize || (embedded ? 4 : 5));
  const totalPages = Math.max(1, Math.ceil(entries.length / effectivePageSize));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const pagedEntries = useMemo(() => {
    const start = (currentPage - 1) * effectivePageSize;
    return entries.slice(start, start + effectivePageSize);
  }, [entries, currentPage, effectivePageSize]);

  const openDestination = useCallback(
    (destination: ReminderDestination) => {
      const basePath =
        "/apps/real_estate/" +
        destination.domain +
        "/" +
        destination.page +
        (destination.recordId ? "/" + destination.recordId : "");
      const qs = destination.query
        ? "?" + new URLSearchParams(destination.query).toString()
        : "";
      navigate(basePath + qs);
      onNavigate?.(basePath, destination.query);
    },
    [navigate, onNavigate]
  );

  const openBizItem = useCallback(
    (item: ReBusinessReminderItem) => {
      if (!item.routePath) return;
      navigate(item.routePath);
      onNavigate?.(item.routePath);
    },
    [navigate, onNavigate]
  );

  const handleQuickClaim = async (item: ReBusinessReminderItem) => {
    if (!canPool || !item.opportunityId || claimingId) return;
    setClaimingId(item.opportunityId);
    try {
      await claimRePoolOpportunity(item.opportunityId);
      toast.success("抢入成功！客户已归入您的「我的客户」");
      await dispatchReBadgesUpdate();
      onRead?.();
      navigate(`/apps/real_estate/customers/opportunities/${item.opportunityId}`);
      onNavigate?.(`/apps/real_estate/customers/opportunities/${item.opportunityId}`);
    } catch (err: unknown) {
      toast.error(extractErrMsg(err, "手慢一步，客户已被其他顾问抢入"));
      await dispatchReBadgesUpdate();
    } finally {
      setClaimingId(null);
    }
  };

  const handleMarkRead = async (row: Reminder) => {
    if (row.readFlag || markingIds.includes(row.id)) return;
    setMarkingIds((prev) => [...prev, row.id]);
    try {
      await markReNotificationRead(row.id);
      setRows((prev) => {
        const next = prev.map((r) => (r.id === row.id ? { ...r, readFlag: true } : r));
        return !recordId && unreadOnly ? next.filter((r) => !r.readFlag) : next;
      });
      toast.success("已标为已读");
      onRead?.();
      await dispatchReBadgesUpdate();
    } catch (err: unknown) {
      toast.error(extractErrMsg(err, "标记失败，请重试"));
    } finally {
      setMarkingIds((prev) => prev.filter((id) => id !== row.id));
    }
  };

  const handleCompleteAndRead = async (row: Reminder) => {
    if (markingIds.includes(row.id)) return;
    setMarkingIds((prev) => [...prev, row.id]);
    try {
      const planId = extractPlanId(row);
      if (planId) {
        await completeReWorkPlan(planId, "在智能提醒中心完成处理").catch(() => undefined);
      }
      if (!row.readFlag) {
        await markReNotificationRead(row.id);
      }
      setRows((prev) => {
        const next = prev.map((r) => (r.id === row.id ? { ...r, readFlag: true } : r));
        return !recordId && unreadOnly ? next.filter((r) => !r.readFlag) : next;
      });
      toast.success(planId ? "已标记完成并同步消除提醒" : "已处理并标为已读");
      onRead?.();
      await dispatchReBadgesUpdate();
    } catch (err: unknown) {
      toast.error(extractErrMsg(err, "处理提醒失败"));
    } finally {
      setMarkingIds((prev) => prev.filter((id) => id !== row.id));
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllReNotificationsRead();
      toast.success("全部提醒已标为已读");
      setCurrentPage(1);
      onRead?.();
      await dispatchReBadgesUpdate();
      await load(false);
    } catch (err: unknown) {
      toast.error(extractErrMsg(err, "全部已读操作失败"));
    }
  };

  const handleLoadMoreHistory = async () => {
    const prevCount = entries.length;
    await load(true);
    setCurrentPage(Math.floor(prevCount / effectivePageSize) + 1);
  };

  return (
    <section
      className={`re-inbox-shell ${embedded ? "is-embedded" : "is-card"} ${compactRail ? "is-compact-rail" : ""}`}
    >
      {!embedded && (
        <header className="re-inbox-head">
          <div className="re-inbox-title-group">
            <strong className="re-inbox-heading">{recordId ? "提醒详情" : "智能提醒中心"}</strong>
            {!recordId && (unreadCount + bizItems.length) > 0 && (
              <span className="re-inbox-count-pill re-tabular">
                {unreadCount > 0 ? `${unreadCount} 未读` : `${bizItems.length} 待办`}
              </span>
            )}
          </div>
          <div className="re-inbox-tools">
            {!recordId && (
              <label className="re-inbox-unread-filter">
                <input
                  type="checkbox"
                  checked={unreadOnly}
                  onChange={(e) => setUnreadOnly(e.target.checked)}
                />
                <span>只看未读</span>
              </label>
            )}
            {!recordId && unreadCount > 0 && (
              <Button variant="link" size="xs" onClick={() => void handleMarkAllRead()}>
                <CheckCheck className="h-3.5 w-3.5" />
                全部已读
              </Button>
            )}
            <Button variant="outline" size="xs" disabled={busy} onClick={() => void load(false)}>
              <RefreshCw className={`h-3 w-3 ${busy ? "animate-spin" : ""}`} />
              刷新
            </Button>
          </div>
        </header>
      )}

      {embedded && (
        <div className="re-inbox-embedded-bar">
          <div className="re-inbox-embedded-title">
            <span>消息提醒记录</span>
            {unreadCount > 0 && <span className="re-inbox-count-pill re-tabular">{unreadCount} 未读</span>}
          </div>
          {!recordId && (
            <label className="re-inbox-unread-filter is-compact">
              <input
                type="checkbox"
                checked={unreadOnly}
                onChange={(e) => setUnreadOnly(e.target.checked)}
              />
              <span>只看未读</span>
            </label>
          )}
        </div>
      )}

      {!embedded && !recordId && (
        <div className="re-inbox-cat-bar" role="tablist" aria-label="提醒分类筛选">
          {CATEGORY_TABS.filter((tab) => allowedCategory(tab.key)).map((t) => {
            const cnt = categoryCounts[t.key] || 0;
            const active = category === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                className={`re-inbox-cat-pill ${active ? "is-active" : ""}`}
                onClick={() => {
                  setCategory(t.key);
                  setCurrentPage(1);
                }}
              >
                <span>{t.label}</span>
                {cnt > 0 && <span className="re-tabular opacity-75">({cnt})</span>}
              </button>
            );
          })}
        </div>
      )}

      <div className="re-inbox-body-wrap">
        {error ? (
          <InlineAlert tone="danger" title={error}>
            <Button variant="link" size="xs" onClick={() => void load(false)}>
              重新读取
            </Button>
          </InlineAlert>
        ) : (
          <>
            {/* 实时聚合业务提醒（来自工作台徽标引擎，支持直达业务页或公海一键抢入） */}
            {filteredBizItems.length > 0 && (
              <div className="re-inbox-list" style={{ marginBottom: entries.length > 0 ? 6 : 0 }}>
                {filteredBizItems.slice(0, compactRail ? 2 : 4).map((item) => (
                  <article
                    key={`biz-${item.id}`}
                    className={`re-inbox-row ${item.routePath ? "clickable" : ""}`}
                    onClick={() => openBizItem(item)}
                  >
                    <div className="re-inbox-row-top">
                      <div className="re-inbox-row-heading">
                        <span className={`re-inbox-state-dot ${item.critical ? "is-critical" : "is-unread"}`} />
                        <strong className="re-inbox-row-title">{item.title}</strong>
                      </div>
                      <span className={`re-inbox-unread-tag ${item.critical ? "is-critical" : ""}`}>
                        {item.critical ? "紧急" : "实时待办"}
                      </span>
                    </div>
                    {item.summary && <p className="re-inbox-body">{item.summary}</p>}
                    <div className="re-inbox-foot">
                      <div className="re-inbox-meta">
                        <span>{item.timeText}</span>
                      </div>
                      <div className="re-inbox-actions" onClick={(e) => e.stopPropagation()}>
                        {item.category === "POOL" && item.opportunityId && (
                          <Button
                            variant="primary"
                            size="xs"
                            loading={claimingId === item.opportunityId}
                            onClick={() => void handleQuickClaim(item)}
                          >
                            <Sparkles className="h-3 w-3" />
                            立即抢入
                          </Button>
                        )}
                        {item.routePath && (
                          <Button variant="link" size="xs" onClick={() => openBizItem(item)}>
                            直达办理
                            <ExternalLink className="h-3 w-3" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {/* 消息提醒列表 */}
            {entries.length === 0 && filteredBizItems.length === 0 ? (
              <div className="re-inbox-empty" role="status">
                <span className={busy ? "sb-delayed-loading" : undefined}>
                  {busy
                    ? "正在读取提醒…"
                    : recordId
                      ? "找不到这条提醒，或当前账号无权查看。"
                      : unreadOnly
                        ? "暂无未读提醒"
                        : "还没有收到提醒"}
                </span>
              </div>
            ) : entries.length > 0 ? (
              <div className="re-inbox-list">
                {pagedEntries.map(({ row, destination }) => {
                  const isMarking = markingIds.includes(row.id);
                  const planId = extractPlanId(row);
                  return (
                    <article
                      key={row.id}
                      className={`re-inbox-row ${destination ? "clickable" : ""} ${!row.readFlag ? "is-unread" : ""}`}
                      onClick={() => destination && openDestination(destination)}
                    >
                      <div className="re-inbox-row-top">
                        <div className="re-inbox-row-heading">
                          <span className={`re-inbox-state-dot ${!row.readFlag ? "is-unread" : ""}`} />
                          <strong className={`re-inbox-row-title ${row.readFlag ? "is-read" : ""}`}>
                            {row.title}
                          </strong>
                        </div>
                        {!row.readFlag && <span className="re-inbox-unread-tag">未读</span>}
                      </div>

                      {row.sanitizedBody && <p className="re-inbox-body">{row.sanitizedBody}</p>}

                      <div className="re-inbox-foot">
                        <div className="re-inbox-meta">
                          <time dateTime={row.sentAt || row.createdAt} title={reminderDate(row)}>
                            {shortDate(row)}
                          </time>
                          {destination && row.target?.reference && (
                            <span className="re-inbox-ref">
                              · {row.target.kind === "OPPORTUNITY" ? "客户 " : ""}
                              {row.target.reference}
                            </span>
                          )}
                        </div>
                        {(destination || !row.readFlag) && (
                          <div className="re-inbox-actions" onClick={(e) => e.stopPropagation()}>
                            {destination && (
                              <Button variant="link" size="xs" onClick={() => openDestination(destination)}>
                                {destination.label}
                              </Button>
                            )}
                            {!row.readFlag && planId && (
                              <Button
                                variant="link"
                                size="xs"
                                disabled={isMarking}
                                onClick={() => void handleCompleteAndRead(row)}
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                完成处理
                              </Button>
                            )}
                            {!row.readFlag && (
                              <Button
                                variant="link"
                                size="xs"
                                disabled={isMarking}
                                onClick={() => void handleMarkRead(row)}
                              >
                                标为已读
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : null}

            {/* 分页与游标加载更早 */}
            {entries.length > 0 && (totalPages > 1 || more) && (
              <div className="re-inbox-pager">
                <div className="re-inbox-pager-left">
                  <span className="re-inbox-pager-summary re-tabular">
                    共 {entries.length}
                    {more ? "+" : ""} 条
                  </span>
                  {more && currentPage === totalPages && (
                    <Button
                      variant="link"
                      size="xs"
                      loading={busy}
                      onClick={() => void handleLoadMoreHistory()}
                    >
                      加载更早
                    </Button>
                  )}
                </div>
                <ReTablePager
                  total={entries.length}
                  page={currentPage}
                  size={effectivePageSize}
                  compact
                  onPageChange={setCurrentPage}
                />
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

export default ReReminderInbox;
