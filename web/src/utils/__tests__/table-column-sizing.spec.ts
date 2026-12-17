import { describe, expect, it } from "vitest";
import { computeAutoColumnPlan, type MeasuredColumnInput } from "../table-column-sizing";

function sampleCrmLeadColumns(): MeasuredColumnInput[] {
  return [
    {
      id: "c1",
      label: "线索名称",
      declaredMinWidth: 136,
      headerTextWidth: 48,
      contentMaxWidth: 210
    },
    {
      id: "c2",
      label: "联系人",
      declaredWidth: 84,
      headerTextWidth: 36,
      contentMaxWidth: 42
    },
    {
      id: "c3",
      label: "手机号",
      declaredWidth: 108,
      headerTextWidth: 36,
      contentMaxWidth: 86
    },
    {
      id: "c4",
      label: "渠道",
      declaredWidth: 84,
      headerTextWidth: 24,
      contentMaxWidth: 54
    },
    {
      id: "c5",
      label: "状态",
      declaredWidth: 70,
      sortable: true,
      hasTag: true,
      headerTextWidth: 24,
      contentMaxWidth: 58
    },
    {
      id: "c6",
      label: "负责人",
      declaredWidth: 80,
      headerTextWidth: 36,
      contentMaxWidth: 68
    },
    {
      id: "c7",
      label: "下次跟进",
      declaredWidth: 114,
      sortable: true,
      headerTextWidth: 48,
      contentMaxWidth: 116
    },
    {
      id: "c8",
      label: "操作",
      declaredWidth: 144,
      fixed: "right",
      hasButtons: true,
      headerTextWidth: 24,
      contentMaxWidth: 130
    }
  ];
}

describe("computeAutoColumnPlan", () => {
  it("expands flexible columns proportionally on 1920px wide screens while keeping compact/action columns crisp", () => {
    const plan = computeAutoColumnPlan(sampleCrmLeadColumns(), 1560);
    const byId = Object.fromEntries(plan.map((p) => [p.id, p]));

    // 手机号自动保底 >= 122px，绝不把 139****2222 截断
    expect(byId.c3.width).toBeGreaterThanOrEqual(122);
    // 状态带排序箭头与胶囊，自动保底 >= 84px，表头绝不折行
    expect(byId.c5.width).toBeGreaterThanOrEqual(84);
    // 操作列固定在真实按钮宽，不膨胀吃空白
    expect(byId.c8.width).toBeGreaterThanOrEqual(144);
    expect(byId.c8.width).toBeLessThanOrEqual(170);
    // 线索名称、联系人、渠道、负责人、下次跟进全部转为弹性列 (width === undefined)，按 minWidth 均匀分摊 1920px 宽屏空间
    expect(byId.c1.width).toBeUndefined();
    expect(byId.c6.width).toBeUndefined();
    expect(byId.c7.width).toBeUndefined();
    expect(byId.c6.minWidth).toBeGreaterThanOrEqual(94);
    expect(byId.c7.minWidth).toBeGreaterThanOrEqual(142);
  });

  it("compresses only flexible long-text columns on narrow 1366px viewports without crushing compact/action columns", () => {
    const cols: MeasuredColumnInput[] = [
      { id: "code", label: "单据编号", headerTextWidth: 48, contentMaxWidth: 148, sortable: true },
      { id: "title", label: "申请事项", headerTextWidth: 48, contentMaxWidth: 380 },
      { id: "desc", label: "审批说明", headerTextWidth: 48, contentMaxWidth: 420 },
      { id: "status", label: "状态", headerTextWidth: 24, contentMaxWidth: 56, sortable: true, hasTag: true },
      { id: "time", label: "到达时间", headerTextWidth: 48, contentMaxWidth: 118, sortable: true },
      { id: "act", label: "操作", headerTextWidth: 24, contentMaxWidth: 132, hasButtons: true, fixed: "right" }
    ];

    const plan = computeAutoColumnPlan(cols, 840);
    const byId = Object.fromEntries(plan.map((p) => [p.id, p]));

    // 超长说明列在宽屏也封顶 <= 260，窄屏柔和压缩到可读底线 >= 128
    expect(byId.title.minWidth).toBeGreaterThanOrEqual(128);
    expect(byId.title.minWidth).toBeLessThan(260);
    expect(byId.desc.minWidth).toBeGreaterThanOrEqual(128);
    expect(byId.desc.minWidth).toBeLessThan(260);
    // 状态与操作列锁死底线不挤压
    expect(byId.status.width).toBeGreaterThanOrEqual(84);
    expect(byId.act.width).toBeGreaterThanOrEqual(156);
  });

  it("never overrides user-pinned columns after manual drag-resizing", () => {
    const cols = sampleCrmLeadColumns();
    cols[0].userPinned = true;
    cols[0].pinnedWidth = 315;

    const plan = computeAutoColumnPlan(cols, 1560);
    expect(plan[0].width).toBe(315);
    expect(plan[0].minWidth).toBe(315);
  });

  it("preserves special selection/index columns untouched", () => {
    const cols: MeasuredColumnInput[] = [
      { id: "sel", label: "", type: "selection", declaredWidth: 44, headerTextWidth: 0, contentMaxWidth: 0 },
      { id: "name", label: "项目名称", headerTextWidth: 48, contentMaxWidth: 150 },
      { id: "status", label: "状态", headerTextWidth: 24, contentMaxWidth: 48, hasTag: true }
    ];

    const plan = computeAutoColumnPlan(cols, 1200);
    expect(plan[0].width).toBe(44);
    expect(plan[1].width).toBeUndefined();
    expect(plan[2].width).toBeGreaterThanOrEqual(84);
  });

  it("protects inline select widgets, 4-char tags, and 8-digit currency values from clipping on narrow screens", () => {
    const cols: MeasuredColumnInput[] = [
      { id: "name", label: "商机名称", headerTextWidth: 48, contentMaxWidth: 240 },
      { id: "money", label: "预计金额", headerTextWidth: 48, contentMaxWidth: 102 },
      { id: "stage", label: "阶段", headerTextWidth: 24, contentMaxWidth: 80, hasTag: true },
      { id: "pos", label: "显示位置", declaredWidth: 130, headerTextWidth: 48, contentMaxWidth: 120, hasWidget: true },
      { id: "act", label: "操作", headerTextWidth: 24, contentMaxWidth: 120, hasButtons: true, fixed: "right" }
    ];

    const plan = computeAutoColumnPlan(cols, 580);
    const byId = Object.fromEntries(plan.map((p) => [p.id, p]));

    expect(byId.money.minWidth).toBeGreaterThanOrEqual(130);
    expect(byId.stage.minWidth).toBeGreaterThanOrEqual(108);
    expect(byId.pos.minWidth).toBeGreaterThanOrEqual(130);
  });
});
