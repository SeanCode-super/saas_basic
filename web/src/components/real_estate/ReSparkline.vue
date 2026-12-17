<script setup lang="ts">
import { computed, ref } from "vue";

export type SparkTone = "blue" | "emerald" | "indigo" | "violet" | "amber" | "cyan" | "rose";

const props = withDefaults(
  defineProps<{
    values: number[];
    labels?: string[];
    tone?: SparkTone;
    height?: number;
    unit?: string;
    interactive?: boolean;
  }>(),
  {
    tone: "blue",
    height: 36,
    unit: "",
    interactive: true
  }
);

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

const uid = `sp-${Math.random().toString(36).slice(2, 9)}`;
const W = 148;
const H = computed(() => props.height);
const padX = 5;
const padY = 6;

const palette = computed(() => TONE_MAP[props.tone] || TONE_MAP.blue);

const safeValues = computed(() => {
  const arr = (props.values || []).map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0));
  if (arr.length >= 2) return arr;
  if (arr.length === 1) return [arr[0] * 0.65, arr[0]];
  return [0, 0, 0, 0, 0, 0];
});

const points = computed(() => {
  const vals = safeValues.value;
  const max = Math.max(...vals);
  const min = Math.min(...vals);
  const span = max - min;
  const innerW = W - padX * 2;
  const innerH = H.value - padY * 2;

  return vals.map((v, i) => {
    const x = padX + (innerW * i) / Math.max(1, vals.length - 1);
    const norm = span > 0 ? (v - min) / span : 0.22;
    const y = padY + innerH * (1 - norm);
    return {
      x: Number(x.toFixed(1)),
      y: Number(y.toFixed(1)),
      value: v,
      label: props.labels?.[i] || ""
    };
  });
});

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

const linePath = computed(() => buildSmoothPath(points.value));

const areaPath = computed(() => {
  const pts = points.value;
  if (pts.length < 2) return "";
  const first = pts[0];
  const last = pts[pts.length - 1];
  return `${linePath.value} L ${last.x} ${H.value} L ${first.x} ${H.value} Z`;
});

const hasData = computed(() => safeValues.value.some((v) => v !== 0));
const lastPoint = computed(() => points.value[points.value.length - 1]);
const hoverIdx = ref<number | null>(null);
const activePoint = computed(() => (hoverIdx.value !== null ? points.value[hoverIdx.value] : null));

function onMove(ev: PointerEvent) {
  if (!props.interactive || !points.value.length) return;
  const svg = ev.currentTarget as SVGSVGElement | null;
  if (!svg) return;
  const rect = svg.getBoundingClientRect();
  if (rect.width <= 0) return;
  const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
  hoverIdx.value = Math.round(ratio * (points.value.length - 1));
}

function onLeave() {
  hoverIdx.value = null;
}

function fmtVal(v: number): string {
  if (Math.abs(v) >= 10000) return `${(v / 10000).toFixed(1).replace(/\.0$/, "")}万`;
  return `${Number.isInteger(v) ? v : v.toFixed(1)}${props.unit}`;
}
</script>

<template>
  <div class="re-sparkline" :style="{ height: `${height}px` }">
    <svg
      :viewBox="`0 0 ${W} ${H}`"
      preserveAspectRatio="none"
      class="re-sparkline__svg"
      @pointermove="onMove"
      @pointerleave="onLeave"
    >
      <defs>
        <linearGradient :id="`${uid}-fill`" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" :stop-color="palette.fillTop" />
          <stop offset="100%" :stop-color="palette.fillBottom" />
        </linearGradient>
      </defs>

      <path v-if="hasData" :d="areaPath" :fill="`url(#${uid}-fill)`" class="re-sparkline__area" />
      <path
        :d="linePath"
        fill="none"
        :stroke="hasData ? palette.stroke : '#cbd5e1'"
        :stroke-width="hasData ? 2 : 1.25"
        :stroke-dasharray="hasData ? undefined : '3 3'"
        stroke-linecap="round"
        stroke-linejoin="round"
        :class="hasData ? 're-sparkline__line' : 're-sparkline__flat'"
      />

      <!-- 悬停垂直准星线 -->
      <line
        v-if="activePoint"
        :x1="activePoint.x"
        :x2="activePoint.x"
        y1="2"
        :y2="H - 2"
        :stroke="palette.stroke"
        stroke-opacity="0.35"
        stroke-width="1"
        stroke-dasharray="2 2"
      />

      <!-- 末端呼吸信标 / 悬停焦点圆点（无数据时仅悬停显示，避免像禁用滑块） -->
      <g v-if="activePoint || (hasData && lastPoint)">
        <circle
          :cx="(activePoint || lastPoint).x"
          :cy="(activePoint || lastPoint).y"
          r="6"
          :fill="palette.glow"
          class="re-sparkline__pulse"
        />
        <circle
          :cx="(activePoint || lastPoint).x"
          :cy="(activePoint || lastPoint).y"
          r="2.8"
          :fill="palette.stroke"
          stroke="#ffffff"
          stroke-width="1.2"
        />
      </g>
    </svg>

    <transition name="sp-tip">
      <div v-if="activePoint" class="re-sparkline__tip re-tabular">
        <span v-if="activePoint.label">{{ activePoint.label }}</span>
        <strong>{{ fmtVal(activePoint.value) }}</strong>
      </div>
    </transition>
  </div>
</template>

<style scoped>
.re-sparkline {
  position: relative;
  width: 100%;
  user-select: none;
}
.re-sparkline__svg {
  width: 100%;
  height: 100%;
  display: block;
  overflow: visible;
  cursor: crosshair;
}
.re-sparkline__line {
  stroke-dasharray: 260;
  stroke-dashoffset: 0;
  animation: spDraw 820ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.re-sparkline__area {
  animation: spFade 700ms ease both;
}
.re-sparkline__pulse {
  transform-box: fill-box;
  transform-origin: center;
  animation: spBeacon 2.2s ease-in-out infinite;
}
.re-sparkline__tip {
  position: absolute;
  top: -20px;
  right: 0;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border-radius: 99px;
  background: rgba(15, 23, 42, 0.86);
  color: #f8fafc;
  font-size: 10.5px;
  line-height: 1.25;
  pointer-events: none;
  box-shadow: 0 4px 10px rgba(15, 23, 42, 0.18);
  white-space: nowrap;
}
.re-sparkline__tip span {
  opacity: 0.72;
}
.sp-tip-enter-active,
.sp-tip-leave-active {
  transition: opacity 120ms ease, transform 120ms ease;
}
.sp-tip-enter-from,
.sp-tip-leave-to {
  opacity: 0;
  transform: translateY(3px);
}
@keyframes spDraw {
  from {
    stroke-dashoffset: 260;
  }
  to {
    stroke-dashoffset: 0;
  }
}
@keyframes spFade {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@keyframes spBeacon {
  0%, 100% {
    opacity: 0.45;
    transform: scale(0.85);
  }
  50% {
    opacity: 0.9;
    transform: scale(1.25);
  }
}
@media (prefers-reduced-motion: reduce) {
  .re-sparkline__line,
  .re-sparkline__area,
  .re-sparkline__pulse {
    animation: none !important;
  }
}
</style>
