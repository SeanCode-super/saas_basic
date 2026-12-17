import { watch, type App, type WatchStopHandle } from "vue";
import { computeAutoColumnPlan, type MeasuredColumnInput } from "./table-column-sizing";

interface ElTableColumnLike {
  id: string;
  label?: string;
  property?: string;
  type?: string;
  sortable?: boolean | string;
  fixed?: boolean | string;
  width?: number | string;
  minWidth?: number | string;
  realWidth?: number | null;
}

interface ElTableProxyLike {
  $options?: { name?: string };
  $el?: HTMLElement;
  layout?: {
    getFlattenColumns: () => ElTableColumnLike[];
    updateColumnsWidth: () => void;
  };
  store?: {
    states?: {
      data?: { value: unknown[] };
      columns?: { value: ElTableColumnLike[] };
    };
  };
  __sbAutoLayoutCleanup?: () => void;
}

interface ColumnOriginalSpec {
  declaredWidth?: number;
  declaredMinWidth?: number;
  lastAppliedWidth?: number;
  lastAppliedMinWidth?: number;
  userPinned: boolean;
  pinnedWidth?: number;
}

const MAX_SAMPLE_ROWS = 36;

let measureCtx: CanvasRenderingContext2D | null = null;
function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  if (!measureCtx) {
    const canvas = document.createElement("canvas");
    measureCtx = canvas.getContext("2d");
  }
  return measureCtx;
}

function measureTextPx(text: string, font: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  const ctx = getMeasureCtx();
  if (!ctx) return clean.length * 10;
  ctx.font = font;
  return ctx.measureText(clean).width;
}

function toNumberWidth(val: number | string | undefined): number | undefined {
  if (typeof val === "number" && Number.isFinite(val) && val > 0) return val;
  if (typeof val === "string") {
    const n = Number.parseFloat(val);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return undefined;
}

function measureCellContentWidth(
  cellEl: HTMLElement,
  bodyFont: string,
  boldFont: string
): {
  width: number;
  hasButtons: boolean;
  hasTag: boolean;
  hasWidget: boolean;
  hasProgress: boolean;
  hasSwitch: boolean;
} {
  const hasProgress = Boolean(cellEl.querySelector(".el-progress"));
  const hasSwitch = Boolean(cellEl.querySelector(".el-switch"));
  const hasWidget = Boolean(
    cellEl.querySelector(".el-select, .el-input, .el-input-number, .el-date-editor")
  );
  const buttons = Array.from(cellEl.querySelectorAll<HTMLElement>(".el-button"));
  const hasButtons = buttons.length > 0;
  const tags = Array.from(cellEl.querySelectorAll<HTMLElement>(".el-tag"));
  const hasTag = tags.length > 0;

  if (hasWidget) {
    return { width: 120, hasButtons, hasTag, hasWidget, hasProgress, hasSwitch };
  }

  if (hasProgress) {
    return { width: 108, hasButtons, hasTag, hasWidget, hasProgress, hasSwitch };
  }

  if (hasButtons && buttons.length > 0) {
    // 精确估算同一行内联操作按钮总宽（文字 + 按钮内边距 + 按钮间 gap）
    let totalBtnW = 0;
    for (const btn of buttons) {
      const txt = (btn.textContent || "").trim();
      const hasIcon = Boolean(btn.querySelector("svg, .el-icon"));
      const textW = measureTextPx(txt, boldFont);
      totalBtnW += textW + 14 + (hasIcon ? 16 : 0);
    }
    totalBtnW += Math.max(0, buttons.length - 1) * 8;
    return { width: totalBtnW, hasButtons, hasTag, hasWidget, hasProgress, hasSwitch };
  }

  if (hasSwitch) {
    return { width: 48, hasButtons, hasTag, hasWidget, hasProgress, hasSwitch };
  }

  // 计算树形表格缩进 / 展开图标 / 头像带来的额外水平占位
  let extraLeading = 0;
  const indentEl = cellEl.querySelector<HTMLElement>(".el-table__indent");
  if (indentEl) {
    const padLeft = Number.parseFloat(indentEl.style.paddingLeft || "0");
    if (Number.isFinite(padLeft)) extraLeading += padLeft;
  }
  if (cellEl.querySelector(".el-table__expand-icon, .el-table__placeholder")) {
    extraLeading += 24;
  }
  if (cellEl.querySelector(".el-avatar, img")) {
    extraLeading += 34;
  }

  // 多行堆叠单元格只取最长单行，避免把两行拼接成双倍宽度
  const rawText = (cellEl.innerText || cellEl.textContent || "").trim();
  if (!rawText) {
    return { width: extraLeading, hasButtons, hasTag, hasWidget, hasProgress, hasSwitch };
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  let maxLineW = 0;
  for (const line of lines) {
    const w = measureTextPx(line, bodyFont);
    if (w > maxLineW) maxLineW = w;
  }

  // 若单元格含胶囊标签（如 "未成交" / "直属部门负责人审批" / 名称 + 锁定标签），补足胶囊左右内边距与间距
  let tagBonus = 0;
  if (hasTag) {
    tagBonus = tags.length === 1 && lines.length <= 1 ? 22 : tags.length * 24;
  }

  return {
    width: maxLineW + extraLeading + tagBonus,
    hasButtons,
    hasTag,
    hasWidget,
    hasProgress,
    hasSwitch
  };
}

function attachTableAutoLayout(proxy: ElTableProxyLike): void {
  const rootEl = proxy.$el;
  if (!rootEl || !(rootEl instanceof HTMLElement)) return;
  if (rootEl.hasAttribute("data-manual-columns")) return;

  const columnMemory = new WeakMap<ElTableColumnLike, ColumnOriginalSpec>();
  let rafId: number | null = null;
  let lastContainerWidth = 0;
  let disposed = false;

  function runAutoFit() {
    rafId = null;
    if (disposed || !proxy.layout || !proxy.$el) return;

    const el = proxy.$el;
    const containerWidth = Math.floor(el.clientWidth || 0);
    if (containerWidth <= 60) return; // 隐藏在未激活 Tab 中时暂不计算，待 ResizeObserver 显露时立即重算

    const columns = proxy.layout.getFlattenColumns?.() || [];
    if (columns.length < 2) return;

    const computedStyle = getComputedStyle(el);
    const fontFamily = computedStyle.fontFamily || "sans-serif";
    const fontSize = computedStyle.fontSize || "13px";
    const headerFont = `600 12px ${fontFamily}`;
    const bodyFont = `400 ${fontSize} ${fontFamily}`;
    const boldFont = `600 ${fontSize} ${fontFamily}`;

    const bodyRows = Array.from(
      el.querySelectorAll<HTMLElement>(".el-table__body-wrapper tbody tr.el-table__row")
    )
      .filter((row) => row.closest(".el-table") === el)
      .slice(0, MAX_SAMPLE_ROWS);

    const measuredInputs: MeasuredColumnInput[] = columns.map((col) => {
      let mem = columnMemory.get(col);
      if (!mem) {
        mem = {
          declaredWidth: toNumberWidth(col.width),
          declaredMinWidth: toNumberWidth(col.minWidth),
          userPinned: false
        };
        columnMemory.set(col, mem);
      } else if (!mem.userPinned) {
        // 检测用户是否通过拖拽表头边框手动修改了列宽
        const currentW = toNumberWidth(col.width);
        if (currentW !== undefined && currentW !== mem.lastAppliedWidth) {
          mem.userPinned = true;
          mem.pinnedWidth = currentW;
        }
      }

      const headerEl = el.querySelector<HTMLElement>(`.el-table__header-wrapper th.${col.id}`);
      const headerLabel = (col.label || headerEl?.textContent || "").trim();
      const headerTextWidth = measureTextPx(headerLabel, headerFont);

      let contentMaxWidth = 0;
      let hasButtons = false;
      let hasTag = false;
      let hasWidget = false;
      let hasProgress = false;
      let hasSwitch = false;

      for (const row of bodyRows) {
        const td = row.querySelector<HTMLElement>(`td.${col.id}`);
        if (!td) continue;
        const cellInner = (td.querySelector<HTMLElement>(".cell") || td) as HTMLElement;
        const m = measureCellContentWidth(cellInner, bodyFont, boldFont);
        if (m.width > contentMaxWidth) contentMaxWidth = m.width;
        if (m.hasButtons) hasButtons = true;
        if (m.hasTag) hasTag = true;
        if (m.hasWidget) hasWidget = true;
        if (m.hasProgress) hasProgress = true;
        if (m.hasSwitch) hasSwitch = true;
      }

      return {
        id: col.id,
        label: headerLabel,
        property: col.property,
        type: col.type,
        sortable: col.sortable,
        fixed: col.fixed,
        declaredWidth: mem.declaredWidth,
        declaredMinWidth: mem.declaredMinWidth,
        headerTextWidth,
        contentMaxWidth,
        hasButtons,
        hasTag,
        hasWidget,
        hasProgress,
        hasSwitch,
        userPinned: mem.userPinned,
        pinnedWidth: mem.pinnedWidth
      };
    });

    const plan = computeAutoColumnPlan(measuredInputs, containerWidth);
    let changed = lastContainerWidth !== containerWidth;
    lastContainerWidth = containerWidth;

    for (let i = 0; i < columns.length; i++) {
      const col = columns[i];
      const next = plan[i];
      const mem = columnMemory.get(col);
      if (!next || !mem || mem.userPinned) continue;

      const curW = toNumberWidth(col.width);
      const curMin = toNumberWidth(col.minWidth);

      if (curW !== next.width || curMin !== next.minWidth) {
        col.width = next.width as any;
        col.minWidth = next.minWidth;
        mem.lastAppliedWidth = next.width;
        mem.lastAppliedMinWidth = next.minWidth;
        changed = true;
      }
    }

    if (changed) {
      proxy.layout.updateColumnsWidth();
    }
  }

  let fitTimer: ReturnType<typeof setTimeout> | null = null;

  function scheduleAutoFit(doubleFrame = false) {
    if (disposed || typeof requestAnimationFrame === "undefined") return;
    if (rafId !== null) cancelAnimationFrame(rafId);
    if (fitTimer !== null) {
      clearTimeout(fitTimer);
      fitTimer = null;
    }
    const deferRun = () => {
      rafId = null;
      fitTimer = setTimeout(() => {
        fitTimer = null;
        runAutoFit();
      }, 0);
    };
    if (doubleFrame) {
      rafId = requestAnimationFrame(() => {
        rafId = requestAnimationFrame(deferRun);
      });
    } else {
      rafId = requestAnimationFrame(deferRun);
    }
  }

  const stops: WatchStopHandle[] = [];
  if (proxy.store?.states?.data) {
    stops.push(
      watch(
        () => proxy.store?.states?.data?.value,
        () => scheduleAutoFit(),
        { flush: "post" }
      )
    );
  }
  if (proxy.store?.states?.columns) {
    stops.push(
      watch(
        () => proxy.store?.states?.columns?.value?.length,
        () => scheduleAutoFit(true),
        { flush: "post" }
      )
    );
  }

  let ro: ResizeObserver | null = null;
  let roTimer: ReturnType<typeof setTimeout> | null = null;
  if (typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      const nextW = Math.floor(entry?.contentRect?.width || 0);
      if (nextW > 60 && Math.abs(nextW - lastContainerWidth) >= 2) {
        if (roTimer !== null) clearTimeout(roTimer);
        roTimer = setTimeout(() => {
          roTimer = null;
          scheduleAutoFit();
        }, 16);
      }
    });
    ro.observe(rootEl);
  }

  scheduleAutoFit();

  proxy.__sbAutoLayoutCleanup = () => {
    disposed = true;
    if (roTimer !== null) {
      clearTimeout(roTimer);
      roTimer = null;
    }
    if (fitTimer !== null) {
      clearTimeout(fitTimer);
      fitTimer = null;
    }
    if (rafId !== null && typeof cancelAnimationFrame !== "undefined") {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    ro?.disconnect();
    ro = null;
    stops.forEach((stop) => stop());
  };
}

/**
 * 安装全站 ElTable 动态列宽自适应引擎（覆盖全部 80+ 业务表格）。
 * 单个表格如需完全手工锁死像素宽度，可添加 data-manual-columns 属性豁免。
 */
export function installGlobalTableAutoLayout(app: App): void {
  app.mixin({
    mounted() {
      const self = this as unknown as ElTableProxyLike;
      if (self?.$options?.name === "ElTable") {
        attachTableAutoLayout(self);
      }
    },
    beforeUnmount() {
      const self = this as unknown as ElTableProxyLike;
      if (self?.__sbAutoLayoutCleanup) {
        self.__sbAutoLayoutCleanup();
        delete self.__sbAutoLayoutCleanup;
      }
    }
  });
}
