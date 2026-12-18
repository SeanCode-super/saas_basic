/**
 * 动态表格列宽估算引擎（1:1 迁移自归档版 table-column-sizing.ts）。
 * 防止窄屏与多列台账出现文字挤压、表头折行错位或按钮被裁切。
 */
export interface ColumnWidthSample {
  key: string;
  label: string;
  values: Array<unknown>;
  minWidth?: number;
  maxWidth?: number;
  isBadge?: boolean;
  isAction?: boolean;
}

const CJK_RE = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/;

export function estimateTextPixelWidth(text: string, fontSizePx = 13): number {
  let units = 0;
  for (const ch of text) {
    if (CJK_RE.test(ch)) {
      units += 1.05;
    } else if (/[A-Z0-9]/.test(ch)) {
      units += 0.64;
    } else if (ch === " " || ch === "." || ch === "," || ch === ":") {
      units += 0.34;
    } else {
      units += 0.56;
    }
  }
  return Math.ceil(units * fontSizePx);
}

export function computeRecommendedColumnWidth(sample: ColumnWidthSample): number {
  const minW = sample.minWidth ?? (sample.isAction ? 120 : 84);
  const maxW = sample.maxWidth ?? (sample.isAction ? 280 : 340);

  const headerW = estimateTextPixelWidth(sample.label, 12.5) + 34; // sort icon + horizontal cell padding
  let contentW = 0;
  const subset = sample.values.slice(0, 40);
  for (const raw of subset) {
    if (raw === null || raw === undefined) continue;
    const str = String(raw).trim();
    if (!str) continue;
    const base = estimateTextPixelWidth(str.slice(0, 48), 13);
    const extra = sample.isBadge ? 28 : 24;
    if (base + extra > contentW) contentW = base + extra;
  }

  return Math.max(minW, Math.min(maxW, Math.max(headerW, contentW)));
}

export function computeTableColumnWidths(samples: ColumnWidthSample[]): Record<string, number> {
  const result: Record<string, number> = {};
  for (const sample of samples) {
    result[sample.key] = computeRecommendedColumnWidth(sample);
  }
  return result;
}
