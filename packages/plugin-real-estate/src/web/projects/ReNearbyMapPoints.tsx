import { useMemo } from "react";
import type { ReProjectPoiRow } from "../../api/real-estate";
import { nearbyDistance } from "../../../../../shared/real-estate/project-nearby";
import "./real-estate-map.css";

export interface ReNearbyMapPointsProps {
  rows: ReProjectPoiRow[];
  positions: { id: number; x: number; y: number }[];
  selectedId?: number;
  origin?: { x: number; y: number };
  picking: boolean;
  onSelect: (id: number) => void;
}

export function ReNearbyMapPoints({
  rows,
  positions,
  selectedId,
  origin,
  picking,
  onSelect
}: ReNearbyMapPointsProps) {
  const byId = useMemo(() => new Map(positions.map((p) => [p.id, p])), [positions]);
  const visible = useMemo(
    () =>
      rows.flatMap((row, index) => {
        const p = byId.get(row.id);
        return p ? [{ ...p, row, number: index + 1 }] : [];
      }),
    [rows, byId]
  );
  const chosen = useMemo(() => visible.find((p) => p.id === selectedId), [visible, selectedId]);

  return (
    <div
      className={`re-nearby-map-points${picking ? " picking" : ""}`}
      role="group"
      aria-label="楼盘周边地点"
    >
      {chosen && origin && (
        <svg width="100%" height="100%" aria-hidden="true">
          <line x1={origin.x} y1={origin.y} x2={chosen.x} y2={chosen.y} />
        </svg>
      )}
      {visible.map((p) => {
        const isActive = p.id === selectedId;
        const dist = nearbyDistance(p.row.distanceMeters);
        return (
          <button
            key={p.id}
            type="button"
            className={`nearby-dot${p.row.adverseFlag ? " adverse" : ""}${isActive ? " active" : ""}`}
            style={{ left: `${p.x}px`, top: `${p.y}px` }}
            aria-pressed={isActive}
            aria-label={`${p.row.poiName}，${dist}`}
            title={`${p.row.poiName} · ${dist}`}
            tabIndex={picking ? -1 : 0}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(p.id);
            }}
          >
            {p.row.adverseFlag ? "!" : p.number}
          </button>
        );
      })}
      {chosen && !picking && (
        <span className="point-caption" style={{ left: `${chosen.x}px`, top: `${chosen.y}px` }}>
          {chosen.row.poiName} · {nearbyDistance(chosen.row.distanceMeters)}
        </span>
      )}
    </div>
  );
}

export default ReNearbyMapPoints;
