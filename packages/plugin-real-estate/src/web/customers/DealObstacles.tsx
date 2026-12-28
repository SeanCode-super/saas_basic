import { Button } from "@saas-basics/ui";
import type { DealObstacle } from "../../../../../shared/real-estate/sales-brief";

export function DealObstacles({ items, selected, setSelectedCode, onFollow }: {
  items: DealObstacle[];
  selected: DealObstacle;
  setSelectedCode: (code: string) => void;
  onFollow?: () => void;
}) {
  const evidence = selected.evidence.trim();
  const question = selected.question?.trim();

  return (
    <section
      aria-label="成交障碍分析"
      className="rounded-lg border border-line p-3"
    >
      <h3 className="text-xs font-medium text-fg-muted">成交障碍分析</h3>

      <div
        className="mt-2 flex flex-wrap gap-1.5"
        role="group"
        aria-label="选择成交障碍"
      >
        {items.map((item) => {
          const isSelected = item === selected;
          return (
            <Button
              key={item.code}
              type="button"
              size="xs"
              variant={isSelected ? "soft" : "outline"}
              aria-pressed={isSelected}
              onClick={() => setSelectedCode(item.code)}
              className={
                isSelected
                  ? "bg-brand-soft text-brand-text"
                  : "border-line text-fg-muted"
              }
            >
              {item.title}
            </Button>
          );
        })}
      </div>

      <div className="mt-2.5 space-y-2 border-t border-line pt-2.5">
        {evidence ? (
          <p className="text-xs leading-relaxed text-fg">{evidence}</p>
        ) : null}

        <dl className="space-y-1.5 text-xs">
          <div className="rounded-md bg-brand-soft px-2.5 py-2">
            <dt className="font-medium text-brand-text">下一步</dt>
            <dd className="mt-0.5 leading-relaxed text-fg">{selected.step}</dd>
          </div>

          {question ? (
            <div className="flex gap-2">
              <dt className="shrink-0 font-medium text-fg-muted">可以问</dt>
              <dd className="leading-relaxed text-fg">{question}</dd>
            </div>
          ) : null}

          <div className="flex gap-2">
            <dt className="shrink-0 font-medium text-fg-muted">解决标准</dt>
            <dd className="leading-relaxed text-fg">{selected.doneWhen}</dd>
          </div>
        </dl>
        {onFollow && <Button type="button" size="xs" variant="outline" onClick={onFollow}>带入跟进计划</Button>}
      </div>
    </section>
  );
}
