import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import {
  projectInventoryLabel,
  projectMapPriceLabel,
  projectSaleModeLabel,
  projectSaleStatusLabel,
  type ProjectDirectoryItem
} from "../../../../../shared/real-estate/project-directory";
import "./real-estate-map.css";

export interface ProjectPixel {
  projectId: number;
  x: number;
  y: number;
}

interface LabelProject {
  id: number;
  name: string;
  meta: string;
  inventory: string;
  price: string;
  hasStock: boolean;
  hasPrice: boolean;
  hasModel: boolean;
}

interface CardBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface Placement {
  left: number;
  top: number;
  below: boolean;
  tailLeft: number;
  tip: number;
  bounds: CardBounds;
}

interface Group {
  anchor: ProjectPixel;
  placement: Placement;
  projects: LabelProject[];
}

export interface ReCityProjectLabelsProps {
  items: ProjectDirectoryItem[];
  positions: ProjectPixel[];
  selectedId?: number | null;
  width: number;
  height: number;
  onSelect: (id: number) => void;
}

const CARD_HEIGHT = 76;
const TAIL_HEIGHT = 9;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function cells(bounds: CardBounds) {
  const keys: string[] = [];
  for (let x = Math.floor(bounds.left / 204); x <= Math.floor(bounds.right / 204); x++) {
    for (let y = Math.floor(bounds.top / 92); y <= Math.floor(bounds.bottom / 92); y++) {
      keys.push(`${x},${y}`);
    }
  }
  return keys;
}

function overlaps(a: CardBounds, b: CardBounds) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

export function ReCityProjectLabels({
  items,
  positions,
  selectedId,
  width,
  height,
  onSelect
}: ReCityProjectLabelsProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const chooserRef = useRef<HTMLDivElement>(null);
  const [openId, setOpenId] = useState<number | undefined>(undefined);
  const cardWidth = Math.min(width > 580 ? 192 : 172, Math.max(0, width - 8));

  const projects = useMemo(() => {
    const indexed = new Map<number, LabelProject>();
    for (const p of items) {
      const meta = [p.district?.trim() || p.city?.trim(), projectSaleModeLabel(p.saleMode), projectSaleStatusLabel(p.saleStatus)]
        .filter(Boolean)
        .join(" · ");
      indexed.set(p.projectId, {
        id: p.projectId,
        name: p.projectName,
        meta,
        inventory: projectInventoryLabel(p),
        price: projectMapPriceLabel(p),
        hasStock: p.totalUnitCount > 0 && p.availableUnitCount > 0,
        hasPrice: Number(p.minTotalPrice) > 0 || Number(p.maxTotalPrice) > 0,
        hasModel: p.hasModel === true
      });
    }
    return indexed;
  }, [items]);

  const place = useCallback(
    (point: ProjectPixel): Placement => {
      const w = cardWidth;
      const margin = Math.min(4, point.x, width - point.x);
      const left = clamp(point.x - w / 2, margin, width - w - margin);
      const below = point.y < CARD_HEIGHT + TAIL_HEIGHT + 3;
      const top = below ? point.y + TAIL_HEIGHT : point.y - TAIL_HEIGHT - CARD_HEIGHT;
      const tailLeft = clamp(point.x - left - 9, 0, w - 18);
      // Collision geometry includes the pointer; opposing callouts near a viewport edge can touch even when their pins are far apart.
      const bounds = {
        left: left - 4,
        right: left + w + 4,
        top: Math.min(point.y, top) - 4,
        bottom: Math.max(point.y, top + CARD_HEIGHT) + 4
      };
      return { left, top, below, tailLeft, tip: point.x - left - tailLeft, bounds };
    },
    [cardWidth, width]
  );

  const groups = useMemo(() => {
    const buckets = new Map<string, Group[]>();
    const result: Group[] = [];
    const visible = positions.filter((p) => p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height);
    // A selected nearby project becomes the actual pin, even if another project shares the group at this zoom.
    visible.sort(
      (a, b) => Number(b.projectId === selectedId) - Number(a.projectId === selectedId) || a.projectId - b.projectId
    );
    for (const p of visible) {
      const project = projects.get(p.projectId);
      if (!project) continue;
      const placement = place(p);
      const keys = cells(placement.bounds);
      let match: Group | undefined;
      for (const key of keys) {
        match = buckets.get(key)?.find((group) => overlaps(group.placement.bounds, placement.bounds));
        if (match) break;
      }
      if (match) {
        match.projects.push(project);
        continue;
      }
      const group: Group = { anchor: p, placement, projects: [project] };
      for (const key of keys) {
        const bucket = buckets.get(key);
        if (bucket) bucket.push(group);
        else buckets.set(key, [group]);
      }
      result.push(group);
    }
    return result;
  }, [positions, width, height, selectedId, projects, place]);

  const active = useMemo(
    () => groups.find((g) => g.anchor.projectId === openId && g.projects.length > 1),
    [groups, openId]
  );

  useEffect(() => {
    if (!active && openId !== undefined) {
      setOpenId(undefined);
    }
  }, [active, openId]);

  const chooserStyle = useMemo<CSSProperties>(() => {
    if (!active) return {};
    const w = Math.min(288, Math.max(0, width - 12));
    const h = Math.min(312, Math.max(0, height - 16), 45 + active.projects.length * 64);
    const bottom = active.placement.bounds.bottom + 2;
    const top =
      bottom + h <= height - 8 ? bottom : clamp(active.placement.bounds.top - 2 - h, 8, height - h - 8);
    return {
      width: `${w}px`,
      maxHeight: `${h}px`,
      left: `${clamp(active.anchor.x - w / 2, 6, width - w - 6)}px`,
      top: `${top}px`
    };
  }, [active, width, height]);

  const focusAnchor = useCallback(
    (id: number) => {
      const group = groups.find((g) => g.projects.some((p) => p.id === id));
      if (group) {
        surfaceRef.current
          ?.querySelector<HTMLButtonElement>(`[data-anchor="${group.anchor.projectId}"]`)
          ?.focus({ preventScroll: true });
      }
    },
    [groups]
  );

  const close = useCallback(
    (restore = false) => {
      const id = openId;
      setOpenId(undefined);
      if (restore && id !== undefined) {
        requestAnimationFrame(() => focusAnchor(id));
      }
    },
    [openId, focusAnchor]
  );

  const choose = useCallback(
    (project: LabelProject) => {
      const returnFocus = chooserRef.current?.contains(document.activeElement);
      setOpenId(undefined);
      onSelect(project.id);
      if (returnFocus) {
        requestAnimationFrame(() => {
          if (document.activeElement === document.body || surfaceRef.current?.contains(document.activeElement)) {
            focusAnchor(project.id);
          }
        });
      }
    },
    [onSelect, focusAnchor]
  );

  const open = useCallback(
    (group: Group, toggle = true) => {
      if (group.projects.length === 1) {
        choose(group.projects[0]);
        return;
      }
      if (toggle && openId === group.anchor.projectId) {
        close(true);
        return;
      }
      setOpenId(group.anchor.projectId);
      requestAnimationFrame(() => {
        chooserRef.current?.querySelector<HTMLElement>("[data-project-choice]")?.focus({ preventScroll: true });
      });
    },
    [choose, close, openId]
  );

  useEffect(() => {
    const outside = (event: Event) => {
      if (openId !== undefined && event.target instanceof Node && !surfaceRef.current?.contains(event.target)) {
        setOpenId(undefined);
      }
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [openId]);

  const cardStyle = (group: Group): CSSProperties => {
    const { left, top, tailLeft, tip } = group.placement;
    return {
      left: `${left}px`,
      top: `${top}px`,
      ["--tail-left" as string]: `${tailLeft}px`,
      ["--tip" as string]: `${tip}px`
    };
  };

  const summary = (project: LabelProject) =>
    [project.name, project.meta, project.inventory, project.price, project.hasModel && "有 3D 沙盘"]
      .filter(Boolean)
      .join("，");

  const accessibleName = (group: Group) => {
    const first = group.projects[0];
    return group.projects.length > 1
      ? `${first.name}附近，查看 ${group.projects.length} 个楼盘`
      : [first.name, first.inventory, first.price, first.meta, first.hasModel && "有 3D 沙盘", "查看楼盘资料"]
          .filter(Boolean)
          .join("，");
  };

  const contextKey = (event: KeyboardEvent, action: () => void) => {
    if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
    event.preventDefault();
    event.stopPropagation();
    action();
  };

  const moveChoice = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (!chooserRef.current || !["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    const choices = [...chooserRef.current.querySelectorAll<HTMLButtonElement>("[data-project-choice]")];
    const index = choices.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? choices.length - 1
          : (index + (event.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length;
    event.preventDefault();
    choices[next]?.focus();
  };

  return (
    <div
      ref={surfaceRef}
      className="re-project-labels"
      role="group"
      aria-label="楼盘位置"
      style={
        {
          "--pin-width": `${cardWidth}px`,
          "--pin-height": `${CARD_HEIGHT}px`
        } as CSSProperties
      }
    >
      {groups.map((group) => {
        const first = group.projects[0];
        const isSelected = group.anchor.projectId === selectedId;
        const isMulti = group.projects.length > 1;
        return (
          <button
            key={group.anchor.projectId}
            type="button"
            className={`map-card${isSelected ? " selected" : ""}${group.placement.below ? " below" : ""}`}
            data-anchor={group.anchor.projectId}
            style={cardStyle(group)}
            aria-label={accessibleName(group)}
            aria-current={isSelected || undefined}
            aria-expanded={isMulti ? openId === group.anchor.projectId : undefined}
            title={isMulti ? accessibleName(group) : summary(first)}
            onClick={() => open(group)}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              open(group, false);
            }}
            onKeyDown={(e) => contextKey(e, () => open(group, false))}
          >
            <span className="pin-heading">
              <strong>{first.name}</strong>
              {isMulti && (
                <span className="pin-count" aria-hidden="true">
                  {group.projects.length} 盘<span className="chevron" />
                </span>
              )}
            </span>
            <span className="pin-meta">{first.meta}</span>
            <span className="pin-facts">
              <span className={`pin-stock${first.hasStock ? " available" : ""}`}>{first.inventory}</span>
              {first.hasPrice ? (
                <span className="pin-price priced">{first.price}</span>
              ) : isMulti ? (
                <span className="pin-action">选楼盘</span>
              ) : first.hasModel ? (
                <span className="pin-action">3D 沙盘</span>
              ) : (
                <span className="pin-action">
                  看资料
                  <span className="action-chevron" aria-hidden="true">
                    ›
                  </span>
                </span>
              )}
            </span>
            <span className="pin-tail" aria-hidden="true" />
          </button>
        );
      })}

      {active && (
        <div
          ref={chooserRef}
          className="nearby-projects"
          role="group"
          aria-label="附近楼盘"
          style={chooserStyle}
          onKeyDown={moveChoice}
        >
          <header>
            <strong>附近 {active.projects.length} 个楼盘</strong>
            <button type="button" aria-label="关闭附近楼盘" onClick={() => close(true)}>
              ×
            </button>
          </header>
          <div className="nearby-list">
            {active.projects.map((p) => (
              <button
                key={p.id}
                type="button"
                data-project-choice=""
                aria-label={summary(p)}
                aria-current={p.id === selectedId || undefined}
                title={summary(p)}
                onClick={() => choose(p)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  choose(p);
                }}
                onKeyDown={(e) => contextKey(e, () => choose(p))}
              >
                <span className="choice-copy">
                  <strong>{p.name}</strong>
                  <span className="choice-meta">{p.meta}</span>
                </span>
                <span className="choice-data">
                  <span className={`choice-stock${p.hasStock ? " available" : ""}`}>{p.inventory}</span>
                  {p.price && <span>{p.price}</span>}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default ReCityProjectLabels;
