import { comparisonRows, type ComparisonRoom } from "../../../../../shared/real-estate/comparison";

interface ComparisonPanelProps {
  rooms: readonly ComparisonRoom[];
}

export default function ComparisonPanel({ rooms }: ComparisonPanelProps) {
  const rows = comparisonRows(rooms);
  if (rows.length === 0) return null;

  return (
    <section
      aria-label="选房对比"
      className="w-full rounded-xl border border-line bg-surface p-3 sm:p-4 text-fg"
    >
      <div className="mb-2.5 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold tracking-tight text-fg">选房对比</h2>
        <span className="shrink-0 text-xs text-fg-muted">共 {rows.length} 套</span>
      </div>
      <ul className="space-y-2">
        {rows.map((row) => (
          <li
            key={row.unitId}
            className="flex flex-col gap-1 rounded-lg border border-line bg-surface-subtle px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
          >
            <div className="min-w-0">
              <p className="break-words text-sm font-medium text-fg">{row.title}</p>
              {row.detail && (
                <p className="mt-0.5 break-words text-xs text-fg-muted">{row.detail}</p>
              )}
            </div>
            <div className="min-w-0 sm:shrink-0 sm:text-right">
              <p className="text-sm font-semibold tabular-nums text-fg">{row.price}</p>
              {row.delta && (
                <p className="mt-0.5 break-words text-xs tabular-nums text-fg-muted">
                  {row.delta}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-2.5 text-xs leading-relaxed text-fg-muted">
        以上总价为当前房源标价，仅供参考，正式报价及交易条件请以确认结果为准。
      </p>
    </section>
  );
}
