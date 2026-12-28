import type { FunnelStage, FunnelSelection } from "../../../../../shared/real-estate/funnel";

const formatCount = (n: number) => Number(n).toLocaleString("zh-CN");
const formatPct = (n: number) => Number(n) + "%";
const clampPct = (n: number) => Math.max(0, Math.min(100, Number(n)));

interface StatusCellButtonProps {
  stageLabel: string;
  statusLabel: string;
  count: number;
  selected: boolean;
  onClick: () => void;
}

function StatusCellButton({
  stageLabel,
  statusLabel,
  count,
  selected,
  onClick,
}: StatusCellButtonProps) {
  const disabled = !(Number(count) > 0);
  const formatted = formatCount(count);

  const stateClass = disabled
    ? "cursor-not-allowed border-transparent bg-transparent text-fg-secondary opacity-50"
    : selected
      ? "cursor-pointer border-transparent bg-brand-soft font-semibold text-brand-text"
      : "cursor-pointer border-line bg-transparent font-medium text-fg hover:bg-surface-subtle hover:text-brand-text active:bg-brand-soft";

  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      aria-label={`${stageLabel}${statusLabel}${formatted}组`}
      onClick={disabled ? undefined : onClick}
      className={`relative inline-flex h-7 w-full min-w-0 items-center justify-end rounded-md border px-1.5 text-xs tabular-nums transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-current sm:h-8 sm:px-2.5 sm:text-sm ${stateClass}`}
    >
      <span className="truncate">{formatted}</span>
      {selected && !disabled ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-1.5 bottom-0.5 h-0.5 rounded-full bg-brand sm:inset-x-2"
        />
      ) : null}
    </button>
  );
}

export default function FunnelGrid({
  stages,
  selected,
  onSelect,
}: {
  stages: FunnelStage[];
  selected?: FunnelSelection;
  onSelect: (s: FunnelSelection) => void;
}) {
  return (
    <div className="w-full min-w-0 overflow-hidden rounded-lg border border-line">
      <div className="grid grid-cols-[3.25rem_minmax(0,1fr)_3.25rem_3.25rem] items-center gap-x-1.5 border-b border-line bg-surface-subtle px-2 py-2 text-[11px] font-medium text-fg-secondary sm:grid-cols-[4.5rem_minmax(0,1fr)_4.75rem_4.75rem] sm:gap-x-4 sm:px-4 sm:text-xs">
        <div className="truncate">阶段</div>
        <div className="grid min-w-0 grid-cols-[auto_1fr] items-center gap-x-1.5 sm:grid-cols-[4.25rem_minmax(0,1fr)_3.5rem] sm:gap-x-3">
          <span className="truncate text-left sm:text-right">达成</span>
          <span className="truncate text-right sm:col-span-2">占建档比</span>
        </div>
        <div className="truncate text-right">推进中</div>
        <div className="truncate text-right">已流失</div>
      </div>

      <ol className="m-0 list-none p-0">
        {stages.map((stage) => {
          const barWidth = clampPct(stage.conversionPct);
          const isOpenSelected =
            selected?.stage === stage.stageKey && selected?.status === "OPEN";
          const isLostSelected =
            selected?.stage === stage.stageKey && selected?.status === "LOST";
          const isRowSelected = isOpenSelected || isLostSelected;

          return (
            <li
              key={stage.stageKey}
              className="grid grid-cols-[3.25rem_minmax(0,1fr)_3.25rem_3.25rem] items-center gap-x-1.5 border-b border-line px-2 py-2 last:border-b-0 sm:grid-cols-[4.5rem_minmax(0,1fr)_4.75rem_4.75rem] sm:gap-x-4 sm:px-4 sm:py-2.5"
            >
              <div
                className={`truncate whitespace-nowrap text-xs sm:text-sm ${
                  isRowSelected ? "font-semibold text-fg" : "font-medium text-fg"
                }`}
              >
                {stage.stageLabel}
              </div>

              <div className="grid min-w-0 grid-cols-[auto_1fr] items-baseline gap-x-1.5 gap-y-1 sm:grid-cols-[4.25rem_minmax(0,1fr)_3.5rem] sm:items-center sm:gap-x-3 sm:gap-y-0">
                <span className="col-start-1 row-start-1 truncate text-left text-xs font-semibold tabular-nums text-fg sm:text-right sm:text-sm">
                  {formatCount(stage.count)}
                </span>

                <span className="col-start-2 row-start-1 truncate text-right text-[11px] tabular-nums text-fg-secondary sm:col-start-3 sm:text-xs">
                  {formatPct(stage.conversionPct)}
                </span>

                <div
                  aria-hidden="true"
                  className="col-span-2 row-start-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:h-2"
                >
                  <div
                    className={`h-full rounded-full bg-brand transition-[width] duration-300 ${
                      barWidth > 0 ? "min-w-[2px]" : ""
                    }`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
              </div>

              <div className="min-w-0">
                <StatusCellButton
                  stageLabel={stage.stageLabel}
                  statusLabel="推进中"
                  count={stage.openCount}
                  selected={isOpenSelected}
                  onClick={() =>
                    onSelect({ stage: stage.stageKey, status: "OPEN" })
                  }
                />
              </div>

              <div className="min-w-0">
                <StatusCellButton
                  stageLabel={stage.stageLabel}
                  statusLabel="已流失"
                  count={stage.lostCount}
                  selected={isLostSelected}
                  onClick={() =>
                    onSelect({ stage: stage.stageKey, status: "LOST" })
                  }
                />
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
