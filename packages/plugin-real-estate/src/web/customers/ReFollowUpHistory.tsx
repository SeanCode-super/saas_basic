import { useEffect, useRef, useState } from "react";
import { Button } from "@saas-basics/ui";
import { pageReFollowUps } from "../../api";
import {
  createFollowUpHistory,
  followUpChannel,
  followUpDetails,
  followUpTime,
  newFollowUpHistoryState,
  type FollowUpHistoryState
} from "../../../../../shared/real-estate/follow-up-history";

export interface ReFollowUpHistoryProps {
  opportunityId: number;
  revision: number;
}

export function ReFollowUpHistory({ opportunityId, revision }: ReFollowUpHistoryProps) {
  const [state, setState] = useState<FollowUpHistoryState>(() => newFollowUpHistoryState());
  const historyRef = useRef<ReturnType<typeof createFollowUpHistory> | null>(null);

  if (!historyRef.current) {
    historyRef.current = createFollowUpHistory(pageReFollowUps, (next) => {
      setState(next);
    });
  }

  useEffect(() => {
    void historyRef.current?.open(opportunityId);
  }, [opportunityId, revision]);

  useEffect(() => {
    const h = historyRef.current;
    return () => {
      h?.clear();
    };
  }, []);

  return (
    <section className="mb-4" aria-label="跟进记录">
      {state.items.length > 0 && (
        <div className="max-h-[360px] overflow-auto rounded-lg border border-line">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-surface-subtle text-fg-muted">
              <tr className="border-b border-line">
                <th className="w-[145px] px-3 py-2 font-medium">跟进时间</th>
                <th className="w-[85px] px-3 py-2 font-medium">方式</th>
                <th className="min-w-[180px] px-3 py-2 font-medium">沟通摘要</th>
                <th className="min-w-[110px] px-3 py-2 font-medium">约定下一步</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((row) => {
                const details = followUpDetails(row);
                return (
                  <tr key={String(row.id)} className="border-b border-line-subtle align-top last:border-b-0 hover:bg-surface-hover/40">
                    <td className="px-3 py-2 tabular-nums text-fg-secondary whitespace-nowrap">
                      {followUpTime(row.occurredAt)}
                    </td>
                    <td className="px-3 py-2 text-fg whitespace-nowrap">{followUpChannel(row.channel)}</td>
                    <td className="px-3 py-2 text-fg">
                      <div>{row.quoteOrSummary}</div>
                      {details.length > 0 && (
                        <details className="mt-1">
                          <summary className="cursor-pointer py-1 text-brand-text select-none">查看详情</summary>
                          <dl className="my-1.5 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-2.5 gap-y-1">
                            {details.map((field) => (
                              <div key={field.label} className="contents">
                                <dt className="text-fg-muted">{field.label}</dt>
                                <dd className="m-0 break-words text-fg-secondary">{field.value}</dd>
                              </div>
                            ))}
                          </dl>
                        </details>
                      )}
                    </td>
                    <td className="px-3 py-2 text-fg-secondary">{row.nextAction || "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 py-2.5 text-xs text-fg-secondary" aria-live="polite">
        {state.items.length > 0 && (
          <span>
            {state.cursor ? "已显示" : "共"} {state.items.length} 条
          </span>
        )}
        {state.loading ? (
          <span className="sb-delayed-loading">正在读取跟进记录…</span>
        ) : state.error ? (
          <span role="alert" className="text-danger">
            {state.error}
          </span>
        ) : state.restricted ? (
          <span>当前只可查看客户摘要</span>
        ) : state.loaded && !state.items.length ? (
          <span>还没有跟进记录</span>
        ) : null}

        {!state.restricted && (state.error || state.cursor) && (
          <Button variant="outline" size="xs" disabled={state.loading} onClick={() => void historyRef.current?.more()}>
            {state.error ? "重新读取" : "查看更早记录"}
          </Button>
        )}
      </div>
    </section>
  );
}

export default ReFollowUpHistory;
