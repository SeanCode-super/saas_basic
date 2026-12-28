import { useId, useState } from "react";
import type { DealSection } from "../../../../../shared/real-estate/sales-brief";

const DEFAULT_VISIBLE_LINES = 2;

export default function DealFacts({ sections }: { sections: DealSection[] }) {
  const baseId = useId();
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  if (sections.length === 0) {
    return null;
  }

  const toggleSection = (key: string) => {
    setExpandedKeys((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  return (
    <section aria-label="客户已记录资料摘要" className="w-full">
      <div className="grid w-full grid-cols-[repeat(auto-fit,minmax(min(100%,max(200px,45%)),1fr))] gap-2.5">
        {sections.map((section, index) => {
          const sectionKey = `${index}-${section.title}`;
          const listId = `${baseId}-section-${index}`;
          const lines = section.lines.map((line) => line.trim()).filter(Boolean);
          const totalCount = lines.length;
          const isOverflow = totalCount > DEFAULT_VISIBLE_LINES;
          const isExpanded = Boolean(expandedKeys[sectionKey]);
          const visibleLines =
            isOverflow && !isExpanded
              ? lines.slice(0, DEFAULT_VISIBLE_LINES)
              : lines;
          const hiddenCount = totalCount - DEFAULT_VISIBLE_LINES;

          return (
            <article
              key={sectionKey}
              className="flex min-w-0 flex-col rounded-lg border border-line bg-surface px-3 py-2.5"
            >
              <header className="flex items-baseline justify-between gap-2 border-b border-line pb-1.5">
                <h3 className="min-w-0 break-words [overflow-wrap:anywhere] text-[13px] font-semibold leading-5 text-fg">
                  {section.title}
                </h3>
                {totalCount > 0 && (
                  <span className="shrink-0 text-xs leading-4 text-fg-secondary tabular-nums">
                    {totalCount} 项
                  </span>
                )}
              </header>

              {totalCount === 0 ? (
                <p className="mt-2 break-words [overflow-wrap:anywhere] text-xs leading-5 text-fg-secondary">
                  {section.emptyHint}
                </p>
              ) : (
                <>
                  <ul id={listId} className="mt-2 space-y-1.5">
                    {visibleLines.map((line, lineIndex) => (
                      <li
                        key={`${lineIndex}-${line}`}
                        className="flex items-start gap-1.5 text-[13px] leading-[1.55] text-fg"
                      >
                        <span
                          aria-hidden="true"
                          className="shrink-0 select-none text-fg-secondary"
                        >
                          ·
                        </span>
                        <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] tabular-nums">
                          {line}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {isOverflow && (
                    <div className="mt-2">
                      <button
                        type="button"
                        aria-label={(isExpanded ? "收起" : "展开") + section.title}
                        aria-expanded={isExpanded}
                        aria-controls={listId}
                        onClick={() => toggleSection(sectionKey)}
                        className="-ml-1 inline-flex cursor-pointer items-center rounded px-1 py-0.5 text-xs font-medium leading-4 text-brand-text underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
                      >
                        {isExpanded
                          ? "收起"
                          : `另有 ${hiddenCount} 项，展开`}
                      </button>
                    </div>
                  )}
                </>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
