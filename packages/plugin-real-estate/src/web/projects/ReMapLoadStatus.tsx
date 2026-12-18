import type { ReactNode } from "react";
import type { BasemapStatus } from "../../../../../shared/real-estate/city-basemap";
import "../../../../../shared/real-estate/map-entry-progress.css";
import "./real-estate-map.css";

export interface ReMapLoadStatusProps {
  status: BasemapStatus;
  onRetry?: () => void;
  children?: ReactNode;
}

export function ReMapLoadStatus({ status, onRetry, children }: ReMapLoadStatusProps) {
  if (status.progress) {
    return (
      <div
        className="estate-map-progress"
        role="progressbar"
        aria-label={status.progress.label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={status.progress.percent ?? undefined}
      >
        <div className="estate-map-progress-label">
          <span>{status.progress.label}</span>
          {status.progress.percent != null && <span>{status.progress.percent}%</span>}
        </div>
        <div className="estate-map-progress-track">
          <span
            className={`estate-map-progress-fill${status.progress.percent == null ? " is-indeterminate" : ""}`}
            style={{ width: status.progress.percent == null ? undefined : `${status.progress.percent}%` }}
          />
        </div>
      </div>
    );
  }

  if (status.warning) {
    return (
      <div className="re-map-warning" role="status">
        <span>{status.warning}</span>
        <button type="button" onClick={onRetry}>
          重试
        </button>
        {children}
      </div>
    );
  }

  return null;
}

export default ReMapLoadStatus;
