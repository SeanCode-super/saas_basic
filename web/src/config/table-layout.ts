/**
 * 全站统一表格语义列宽标准（与全局动态自适应列宽引擎配合使用）。
 * 新建表格优先使用 minWidth（比例弹性列）+ 操作列 fixed="right"，
 * 避免在可伸缩业务列上写死过窄的固定 width。
 */
export const TABLE_COL = {
  selection: { width: 44, align: "center" as const },
  index: { width: 64, align: "center" as const },
  code: { minWidth: 152 },
  title: { minWidth: 180 },
  person: { minWidth: 100 },
  mobile: { width: 124 },
  status: { width: 96, align: "center" as const },
  level: { width: 86, align: "center" as const },
  money: { minWidth: 124, align: "right" as const },
  count: { minWidth: 88, align: "center" as const },
  date: { width: 114 },
  datetime: { minWidth: 152 },
  actions(buttonCount: 1 | 2 | 3 | 4 = 2) {
    const map = { 1: 76, 2: 112, 3: 152, 4: 192 };
    return { width: map[buttonCount], align: "center" as const, fixed: "right" as const };
  }
} as const;
