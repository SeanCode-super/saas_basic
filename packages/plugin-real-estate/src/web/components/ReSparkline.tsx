import { useId, useMemo, useState, type CSSProperties, type PointerEvent } from "react";
import "./ReSparkline.css";

export type SparkTone = "blue" | "emerald" | "indigo" | "violet" | "amber" | "cyan" | "rose";

const TONE_MAP: Record<SparkTone, { stroke: string; glow: string; fillTop: string; fillBottom: string }> = {
  blue: {
    stroke: "#1677ff",
    glow: "rgba(22, 119, 255, 0.35)",
    fillTop: "rgba(22, 119, 255, 0.24)",
    fillBottom: "rgba(22, 119, 255, 0.01)"
  },
  emerald: {
    stroke: "#10b981",
    glow: "rgba(16, 185, 129, 0.35)",
    fillTop: "rgba(16, 185, 129, 0.24)",
    fillBottom: "rgba(16, 185, 129, 0.01)"
  },
  indigo: {
    stroke: "#6366f1",
    glow: "rgba(99, 102, 241, 0.35)",
    fillTop: "rgba(99, 102, 241, 0.24)",
    fillBottom: "rgba(99, 102, 241, 0.01)"
  },
  violet: {
    stroke: "#8b5cf6",
    glow: "rgba(139, 92, 246, 0.35)",
    fillTop: "rgba(139, 92, 246, 0.24)",
    fillBottom: "rgba(139, 92, 246, 0.01)"
  },
  amber: {
    stroke: "#f59e0b",
    glow: "rgba(245, 158, 11, 0.35)",
    fillTop: "rgba(245, 158, 11, 0.24)",
    fillBottom: "rgba(245, 158, 11, 0.01)"
  },
  cyan: {
    stroke: "#0ea5e9",
    glow: "rgba(14, 165, 233, 0.35)",
    fillTop: "rgba(14, 165, 233, 0.24)",
    fillBottom: "rgba(14, 165, 233, 0.01)"
  },
  rose: {
    stroke: "#f43f5e",
    glow: "rgba(244, 63, 94, 0.35)",
    fillTop: "rgba(244, 63, 94, 0.24)",
    fillBottom: "rgba(244, 63, 94, 0.01)"
  }
};

export interface ReSparklineProps {
  values: number[];
  labels?: string[];
  tone?: SparkTone;
  height?: number;
  unit?: string;
  interactive?: boolean;
  className?: string;
  style?: CSSProperties;
}

const W = 148;
const PAD_X = 5;
const PAD_Y = 6;

function buildSmoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length < 2) return "";
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = Number(((p0.x + p1.x) / 2).toFixed(1));
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export function ReSparkline({
  values,
  labels,
  tone = "blue",
  height = 36,
  unit = "",
  interactive = true,
  className,
  style
}: ReSparklineProps) {
  const uid = useId().replace(/:/g, "");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const palette = TONE_MAP[tone] || TONE_MAP.blue;

  const safeValues = useMemo(() => {
    const arr = (values || []).map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0));
    if (arr.length >= 2) return arr;
    if (arr.length === 1) return [arr[0] * 0.65, arr[0]];
    return [0, 0, 0, 0, 0, 0];
  }, [values]);

  const points = useMemo(() => {
    const max = Math.max(...safeValues);
    const min = Math.min(...safeValues);
    const span = max - min;
    const innerW = W - PAD_X * 2;
    const innerH = height - PAD_Y * 2;
    return safeValues.map((v, i) => {
      const x = PAD_X + (innerW * i) / Math.max(1, safeValues.length - 1);
      const norm = span > 0 ? (v - min) / span : 0.22;
      const y = PAD_Y + innerH * (1 - norm);
      return {
        x: Number(x.toFixed(1)),
        y: Number(y.toFixed(1)),
        value: v,
        label: labels?.[i] || ""
      };
    });
  }, [safeValues, height, labels]);

  const linePath = useMemo(() => buildSmoothPath(points), [points]);
  const areaPath = useMemo(() => {
    if (points.length < 2) return "";
    const first = points[0];
    const last = points[points.length - 1];
    return `${linePath} L ${last.x} ${height} L ${first.x} ${height} Z`;
  }, [points, linePath, height]);

  const hasData = safeValues.some((v) => v !== 0);
  const lastPoint = points[points.length - 1];
  const activePoint = hoverIdx !== null ? points[hoverIdx] : null;
  const focusPoint = activePoint || (hasData ? lastPoint : null);

  const onMove = (ev: PointerEvent<SVGSVGElement>) => {
    if (!interactive || !points.length) return;
    const rect = ev.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    setHoverIdx(Math.round(ratio * (points.length - 1)));
  };

  const fmtVal = (v: number): string => {
    if (Math.abs(v) >= 10000) return `${(v / 10000).toFixed(1).replace(/\.0$/, "")}万`;
    return `${Number.isInteger(v) ? v : v.toFixed(1)}${unit}`;
  };

  return (
    <div className={`re-sparkline${className ? ` ${className}` : ""}`} style={{ height: `${height}px`, ...style }}>
      <svg
        viewBox={`0 0 ${W} ${height}`}
        preserveAspectRatio="none"
        className="re-sparkline__svg"
        onPointerMove={onMove}
        onPointerLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={`${uid}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={palette.fillTop} />
            <stop offset="100%" stopColor={palette.fillBottom} />
          </linearGradient>
        </defs>

        {hasData && <path d={areaPath} fill={`url(#${uid}-fill)`} className="re-sparkline__area" />}
        <path
          d={linePath}
          fill="none"
          stroke={hasData ? palette.stroke : "#cbd5e1"}
          strokeWidth={hasData ? 2 : 1.25}
          strokeDasharray={hasData ? undefined : "3 3"}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={hasData ? "re-sparkline__line" : "re-sparkline__flat"}
        />

        {activePoint && (
          <line
            x1={activePoint.x}
            x2={activePoint.x}
            y1={2}
            y2={height - 2}
            stroke={palette.stroke}
            strokeOpacity={0.35}
            strokeWidth={1}
            strokeDasharray="2 2"
          />
        )}

        {focusPoint && (
          <g>
            <circle cx={focusPoint.x} cy={focusPoint.y} r={6} fill={palette.glow} className="re-sparkline__pulse" />
            <circle cx={focusPoint.x} cy={focusPoint.y} r={2.8} fill={palette.stroke} stroke="#ffffff" strokeWidth={1.2} />
          </g>
        )}
      </svg>

      {activePoint && (
        <div className="re-sparkline__tip">
          {activePoint.label && <span>{activePoint.label}</span>}
          <strong>{fmtVal(activePoint.value)}</strong>
        </div>
      )}
    </div>
  );
}
