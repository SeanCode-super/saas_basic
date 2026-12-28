import { REVIEW_LABELS } from "../../../../../shared/real-estate/daily-queue";


export default function ReviewTabs({
  counts,
  value,
  onChange,
}: {
  counts: number[];
  value: number;
  onChange: (index: number) => void;
}) {
  return (
    <div
      role="group"
      aria-label="销售日报复盘分类"
      className="grid w-full grid-cols-3 gap-1 rounded-lg border border-border p-1"
    >
      {REVIEW_LABELS.map((label, index) => {
        const isSelected = value === index;
        const count = counts[index] ?? 0;

        return (
          <button
            key={label}
            type="button"
            aria-pressed={isSelected}
            aria-label={`${label}，${count}组客户`}
            onClick={() => onChange(index)}
            className={[
              'min-w-0 flex min-h-[44px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md px-1.5 py-1.5 text-center transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1',
              isSelected
                ? 'bg-brand-soft text-brand-text'
                : 'text-fg-secondary hover:bg-brand-soft hover:text-brand-text',
            ].join(' ')}
          >
            <span className="max-w-full truncate text-xs font-medium leading-tight">
              {label}
            </span>
            <span className="max-w-full truncate text-sm font-semibold tabular-nums leading-tight">
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
