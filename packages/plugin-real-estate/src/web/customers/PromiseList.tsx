import { useId, useState } from "react";
import { Button } from "@saas-basics/ui";
import { displayTime, historyLabel, type CustomerPromise } from "../../../../../shared/real-estate/customer-promises";

type PromiseActionKind = "answer" | "postpone" | "cancel";

interface PromiseListProps {
  items: CustomerPromise[];
  canEdit: boolean;
  onAction: (item: CustomerPromise, kind: PromiseActionKind) => void;
}

export function PromiseList({ items, canEdit, onAction }: PromiseListProps) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyListId = useId();

  const pendingItems = items.filter((item) => item.status === "TODO");
  const historyItems = items.filter((item) => item.status !== "TODO");

  if (items.length === 0) {
    return (
      <div className="min-w-0 rounded-md border border-line bg-surface px-3 py-3 text-center text-xs text-fg-muted">
        暂无客户承诺
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-2">
      {pendingItems.length > 0 ? (
        <ul aria-label="待答复承诺" className="min-w-0 space-y-2">
          {pendingItems.map((item) => {
            const noteText = item.note?.trim();

            return (
              <li
                key={item.id}
                className="min-w-0 rounded-md border border-line bg-surface px-3 py-2.5"
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  <time
                    dateTime={item.dueAt}
                    className={
                      item.overdue
                        ? "font-medium tabular-nums text-danger"
                        : "tabular-nums text-fg-muted"
                    }
                  >
                    {displayTime(item.dueAt)}
                  </time>
                  {item.overdue && (
                    <span className="inline-flex shrink-0 items-center rounded border border-line px-1.5 py-0.5 text-[11px] font-medium leading-tight text-danger">
                      已逾期
                    </span>
                  )}
                  {item.source && (
                    <span className="inline-flex max-w-full items-center break-words rounded bg-brand-soft px-1.5 py-0.5 text-[11px] font-medium leading-tight text-brand-text">
                      {item.source}
                    </span>
                  )}
                </div>

                <p className="mt-1.5 break-words text-sm font-medium leading-snug">
                  {item.title}
                </p>

                {noteText && (
                  <p className="mt-1 break-words text-xs leading-snug text-fg-muted">
                    {noteText}
                  </p>
                )}

                {canEdit && (
                  <div
                    role="group"
                    aria-label={`操作　${item.title}`}
                    className="mt-2 flex flex-wrap items-center gap-1.5"
                  >
                    <Button
                      type="button"
                      size="xs"
                      variant="soft"
                      onClick={() => onAction(item, "answer")}
                    >
                      登记答复
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => onAction(item, "postpone")}
                    >
                      改期
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => onAction(item, "cancel")}
                    >
                      取消
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg-muted">
          暂无待答复承诺
        </p>
      )}

      {historyItems.length > 0 && (
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => setHistoryOpen((prev) => !prev)}
            aria-expanded={historyOpen}
            aria-controls={historyListId}
            className="flex w-full min-w-0 items-center justify-between gap-2 rounded-md border border-line bg-surface px-2.5 py-1.5 text-left text-xs text-fg-muted transition-colors hover:text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <span className="truncate">
              历史记录（{historyItems.length}）
            </span>
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              fill="none"
              className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                historyOpen ? "rotate-180" : ""
              }`}
            >
              <path
                d="M4 6l4 4 4-4"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          {historyOpen && (
            <ul
              id={historyListId}
              aria-label="历史承诺记录"
              className="mt-1.5 min-w-0 space-y-1.5"
            >
              {historyItems.map((item) => {
                const noteText = item.note?.trim();
                const isDone = item.status === "DONE";
                const isCancelled = item.status === "CANCELLED";

                return (
                  <li
                    key={item.id}
                    className="min-w-0 rounded-md border border-line bg-surface px-3 py-2"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span
                        className={
                          isDone
                            ? "inline-flex shrink-0 items-center rounded bg-brand-soft px-1.5 py-0.5 text-[11px] font-medium leading-tight text-brand-text"
                            : "inline-flex shrink-0 items-center rounded border border-line px-1.5 py-0.5 text-[11px] font-medium leading-tight text-fg-muted"
                        }
                      >
                        {historyLabel[item.status]}
                      </span>
                      <time
                        dateTime={item.dueAt}
                        className="tabular-nums text-fg-muted"
                      >
                        {displayTime(item.dueAt)}
                      </time>
                      {item.source && (
                        <span className="max-w-full break-words text-[11px] text-fg-muted">
                          {item.source}
                        </span>
                      )}
                    </div>

                    <p
                      className={
                        isCancelled
                          ? "mt-1 break-words text-xs leading-snug text-fg-muted line-through"
                          : "mt-1 break-words text-xs leading-snug text-fg-muted"
                      }
                    >
                      {item.title}
                    </p>

                    {item.resolvedAt && <p className="mt-1 text-xs text-fg-muted">处理于 {displayTime(item.resolvedAt)}</p>}
                    {noteText && (
                      <p className="mt-1 break-words border-t border-line pt-1 text-xs leading-snug text-fg-muted">
                        <span className="font-medium">结果　</span>
                        {noteText}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
