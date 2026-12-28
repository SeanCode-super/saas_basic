import { useState } from "react";
import { price, stamp, type InventoryChange } from "../../../../../shared/real-estate/sales-signals";

export function InventoryChanges({
  items,
  canEdit,
  saving,
  onReview,
}: {
  items: InventoryChange[];
  canEdit: boolean;
  saving: boolean;
  onReview: (item: InventoryChange) => void;
}) {
  const [all,setAll]=useState(false);
  if (items.length === 0) {
    return null;
  }

  return (
    <section className="w-full min-w-0 rounded-lg border border-line bg-surface">
      <header className="border-b border-line px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <h2 className="min-w-0 text-sm font-semibold leading-snug text-fg break-words">
            房源变化
          </h2>
          <span className="shrink-0 rounded border border-line px-1.5 py-0.5 text-xs font-medium leading-tight text-fg-muted tabular-nums">
            {items.length}
          </span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-fg-muted break-words">
          核实当前房态后标记，系统只移除本次提醒。
        </p>
      </header>

      <ul className="m-0 list-none p-0">
        {items.slice(0, all ? undefined : 3).map((item) => {
          const hasPriceDrop =
            item.beforePrice !== null && Number(item.beforePrice) > Number(item.price);

          return (
            <li
              key={item.id}
              className="min-w-0 border-t border-line px-3 py-2.5 first:border-t-0"
            >
              <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                <div className="min-w-0 flex-1 text-sm leading-snug break-words">
                  <span className="font-medium text-fg">{item.projectName}</span>
                  {item.unitLabel ? (
                    <span className="ml-1.5 text-fg-muted">{item.unitLabel}</span>
                  ) : null}
                </div>
                {item.reason ? (
                  <span className="max-w-full shrink-0 rounded border border-line px-1.5 py-0.5 text-xs font-medium leading-tight text-brand-text break-words">
                    {item.reason}
                  </span>
                ) : null}
              </div>

              <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <div className="min-w-0 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 tabular-nums">
                  {hasPriceDrop ? (
                    <>
                      <span className="text-xs text-fg-muted line-through break-all">
                        {price(item.beforePrice!, item.currency)}
                      </span>
                      <span className="text-xs text-fg-muted" aria-hidden="true">
                        →
                      </span>
                      <span className="text-sm font-semibold text-fg break-all">
                        {price(item.price, item.currency)}
                      </span>
                    </>
                  ) : (
                    <span className="text-sm font-semibold text-fg break-all">
                      {price(item.price, item.currency)}
                    </span>
                  )}
                </div>
                <time
                  dateTime={item.changeTime}
                  className="shrink-0 text-xs text-fg-muted tabular-nums break-words"
                >
                  {stamp(item.changeTime)}
                </time>
              </div>

              {item.evidence ? (
                <p className="mt-1.5 text-xs leading-relaxed text-fg-muted break-words">
                  <span className="font-medium text-fg">依据　</span>
                  {item.evidence}
                </p>
              ) : null}

              {canEdit ? (
                <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    aria-busy={saving}
                    onClick={() => onReview(item)}
                    className="shrink-0 cursor-pointer rounded border border-line bg-surface px-2.5 py-1 text-xs font-medium leading-tight text-brand-text transition-colors hover:border-current focus:outline-none focus-visible:ring-1 focus-visible:ring-current disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    已核对
                  </button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {items.length>3 && <button type="button" className="mx-3 mb-2 text-brand-text"
        onClick={()=>setAll(!all)}>{all ? "收起房源" : "查看全部房源变化"}</button>}
    </section>
  );
}
