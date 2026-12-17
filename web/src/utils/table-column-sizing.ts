export type AutoColumnRole = "special" | "action" | "compact" | "flexible";

export interface MeasuredColumnInput {
  id: string;
  label: string;
  property?: string;
  type?: string;
  sortable?: boolean | string;
  fixed?: boolean | string;
  declaredWidth?: number;
  declaredMinWidth?: number;
  headerTextWidth: number;
  contentMaxWidth: number;
  hasButtons?: boolean;
  hasTag?: boolean;
  hasWidget?: boolean;
  hasProgress?: boolean;
  hasSwitch?: boolean;
  userPinned?: boolean;
  pinnedWidth?: number;
}

export interface ComputedColumnWidth {
  id: string;
  role: AutoColumnRole;
  /** undefined 表示交给 Element Plus 按 minWidth 比例弹性分配 */
  width?: number;
  minWidth: number;
}

const CELL_H_PADDING = 28;
const SORT_CARET_WIDTH = 26;
const FILTER_ICON_WIDTH = 16;

const ACTION_LABEL_RE = /^(操作|动作|处理|快捷操作|一键.*)$/;
const COMPACT_LABEL_RE =
  /^(排名|序号|排序|状态|级别|等级|结果|开关|启用|导航|图标|版本|类型|身份类型|手机号|联系电话|手机|电话|日期|结单日|到账日期|入职日期|人数|套数|带看|已发布)$/;
const CODE_OR_TIME_LABEL_RE = /(编号|单号|工号|编码|时间|周期|日期|跟进|创建|更新|维护)/;
const MONEY_LABEL_RE = /(金额|产值|回款|总价|单价|预算|费用|佣金)/;
const LONG_TEXT_LABEL_RE = /(名称|标题|事项|说明|备注|描述|摘要|意见|地址|路由|路径|组件|内容|话术|客户|楼盘|项目|合同|商机|部门|组织|岗位)/;

export function classifyColumnRole(col: MeasuredColumnInput): AutoColumnRole {
  if (col.type && col.type !== "default") {
    return "special";
  }
  const label = (col.label || "").trim();
  if (ACTION_LABEL_RE.test(label) || (col.hasButtons && (col.fixed === "right" || label.includes("操作")))) {
    return "action";
  }
  if (col.hasSwitch && !col.hasButtons) {
    return "compact";
  }
  if (COMPACT_LABEL_RE.test(label) && !col.hasProgress && !col.hasWidget) {
    return "compact";
  }
  return "flexible";
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.ceil(val)));
}

/**
 * 动态自适应列宽纯计算核心（0 DOM 依赖，可单元测试）：
 * - 表头 + 排序箭头永不折行；
 * - 宽屏（totalIdeal <= containerWidth）：紧凑/操作列保持精致固定宽，所有弹性列通过 minWidth 比例分摊剩余空间，消灭“单列吞空白”；
 * - 窄屏（totalIdeal > containerWidth）：紧凑/状态/手机/日期/操作列锁定底线不被挤压，仅柔性压缩长文本列，超出再平滑横向滚动。
 */
export function computeAutoColumnPlan(
  columns: MeasuredColumnInput[],
  containerWidth: number
): ComputedColumnWidth[] {
  if (!columns.length || containerWidth <= 0) return [];

  const meta = columns.map((col) => {
    const role = classifyColumnRole(col);
    const label = (col.label || "").trim();

    if (col.userPinned && col.pinnedWidth && col.pinnedWidth > 0) {
      const pinned = Math.ceil(col.pinnedWidth);
      return {
        col,
        role,
        pinned: true,
        headerFloor: pinned,
        compressFloor: pinned,
        ideal: pinned
      };
    }

    if (role === "special") {
      const w = col.declaredWidth || (col.type === "selection" ? 44 : 56);
      return {
        col,
        role,
        pinned: true,
        headerFloor: w,
        compressFloor: w,
        ideal: w
      };
    }

    const isSortable = Boolean(col.sortable);
    const headerFloor = Math.ceil(
      col.headerTextWidth + CELL_H_PADDING + (isSortable ? SORT_CARET_WIDTH : 0)
    );

    const declared = col.declaredWidth || col.declaredMinWidth || 0;
    const rawContent = col.contentMaxWidth > 0 ? Math.ceil(col.contentMaxWidth + CELL_H_PADDING) : 0;

    if (role === "action") {
      const floor = Math.max(headerFloor, declared || 72, 68);
      const ideal = clamp(Math.max(floor, rawContent), 68, 300);
      return {
        col,
        role,
        pinned: false,
        headerFloor,
        compressFloor: ideal,
        ideal
      };
    }

    if (role === "compact") {
      const tagFloor = col.hasTag ? (isSortable ? 90 : 84) : 0;
      const mobileFloor = /手机|电话/.test(label) ? 124 : 0;
      const dateFloor = /日期|结单日/.test(label) ? 114 : 0;
      const ideal = clamp(
        Math.max(headerFloor, rawContent, tagFloor, mobileFloor, dateFloor, Math.min(declared, 144)),
        62,
        172
      );
      return {
        col,
        role,
        pinned: false,
        headerFloor,
        compressFloor: ideal,
        ideal
      };
    }

    // flexible columns (titles, codes, owners, industries, datetimes, money, progress, descriptions)
    const isCodeOrTime = CODE_OR_TIME_LABEL_RE.test(label);
    const isMoney = MONEY_LABEL_RE.test(label);
    const isLongText = LONG_TEXT_LABEL_RE.test(label);
    const maxCap = col.hasWidget ? 220 : isCodeOrTime ? 240 : isLongText ? 260 : 210;

    const widgetFloor = col.hasWidget ? Math.max(declared || 132, 128) : 0;
    const progressFloor = col.hasProgress ? 118 : 0;
    const tagFloor = col.hasTag ? Math.max(88, Math.min(rawContent, 118)) : 0;

    const ideal = clamp(
      Math.max(headerFloor, rawContent, widgetFloor, progressFloor, tagFloor, Math.min(declared, maxCap)),
      Math.max(headerFloor, 76),
      maxCap
    );

    // 窄屏压缩底线：控件/标签/金额/编码时间优先保完整可读，长说明列允许回收到 128px 走 Tooltip
    const compressFloor = col.hasWidget
      ? ideal
      : col.hasProgress
        ? Math.max(headerFloor, 112)
        : isMoney
          ? clamp(Math.max(headerFloor, Math.min(ideal, 136)), headerFloor, ideal)
          : col.hasTag && !isLongText
            ? clamp(Math.max(headerFloor, Math.min(ideal, 112)), headerFloor, ideal)
            : isCodeOrTime
              ? clamp(Math.max(headerFloor, Math.min(ideal, 152)), headerFloor, ideal)
              : isLongText
                ? clamp(Math.max(headerFloor, 128), headerFloor, ideal)
                : clamp(Math.max(headerFloor, 92), headerFloor, ideal);

    return {
      col,
      role,
      pinned: false,
      headerFloor,
      compressFloor,
      ideal
    };
  });

  const totalIdeal = meta.reduce((sum, item) => sum + item.ideal, 0);
  const flexItems = meta.filter((item) => !item.pinned && item.role === "flexible");

  // Case 1: 宽屏或恰好容纳（totalIdeal <= containerWidth）
  if (totalIdeal <= containerWidth) {
    // 若整表全是固定列而仍有富裕空间，提拔最宽的非特殊/非操作列做弹性填充，避免表格右侧留空洞
    let promotedId: string | null = null;
    if (flexItems.length === 0 && totalIdeal < containerWidth) {
      const candidate = [...meta]
        .filter((item) => !item.pinned && item.role === "compact")
        .sort((a, b) => b.ideal - a.ideal)[0];
      if (candidate) promotedId = candidate.col.id;
    }

    return meta.map((item) => {
      if (item.pinned || (item.role !== "flexible" && item.col.id !== promotedId)) {
        return {
          id: item.col.id,
          role: item.role,
          width: item.ideal,
          minWidth: item.ideal
        };
      }
      return {
        id: item.col.id,
        role: item.role,
        width: undefined,
        minWidth: item.ideal
      };
    });
  }

  // Case 2: 窄屏拥挤（totalIdeal > containerWidth）
  // 仅柔性压缩 flexible 列（可压缩余量 = ideal - compressFloor），绝不挤压 compact / action / special 列
  const overflow = totalIdeal - containerWidth;
  const totalShrinkable = flexItems.reduce((sum, item) => sum + Math.max(0, item.ideal - item.compressFloor), 0);
  const shrinkRatio = totalShrinkable > 0 ? Math.min(1, overflow / totalShrinkable) : 0;

  return meta.map((item) => {
    if (item.pinned || item.role !== "flexible") {
      return {
        id: item.col.id,
        role: item.role,
        width: item.ideal,
        minWidth: item.ideal
      };
    }
    const shrinkable = Math.max(0, item.ideal - item.compressFloor);
    const adjustedMin = Math.max(item.compressFloor, Math.floor(item.ideal - shrinkable * shrinkRatio));
    return {
      id: item.col.id,
      role: item.role,
      width: undefined,
      minWidth: adjustedMin
    };
  });
}

export const TABLE_AUTO_LAYOUT_CONSTANTS = {
  CELL_H_PADDING,
  SORT_CARET_WIDTH,
  FILTER_ICON_WIDTH
};
