import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { Button, Input, ModalDialog, Select, Textarea } from "@saas-basics/ui";
import { upsertReProjectUnits } from "../../api/real-estate";
import { extractErrorMessage } from "./_projectsHelpers";

interface FloorUnitTemplate {
  suffix: string;
  layoutText: string;
  areaSqm: number;
  baseTotalPrice: number;
  floorStepPrice: number;
  orientation: string;
}

interface EditableBatchUnit {
  buildingCode: string;
  unitNo: string;
  floorNo: number;
  roomNo: string;
  layoutText: string;
  areaSqm: number;
  totalPrice: number;
  filedPrice?: number;
  unitStatus: string;
  productType: string;
  orientation: string;
  phaseCode?: string;
  batchCode?: string;
}

export interface ReBatchGenerateUnitsDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  projectId: number;
  projectName: string;
  buildings: string[];
  defaultBuilding?: string;
  onGenerated?: () => void;
}

const DEFAULT_TEMPLATES: FloorUnitTemplate[] = [
  { suffix: "01", layoutText: "两室两厅一卫", areaSqm: 89, baseTotalPrice: 880000, floorStepPrice: 5000, orientation: "朝南" },
  { suffix: "02", layoutText: "三室两厅两卫", areaSqm: 115, baseTotalPrice: 1150000, floorStepPrice: 6000, orientation: "南北通透" },
  { suffix: "03", layoutText: "四室两厅两卫", areaSqm: 138, baseTotalPrice: 1420000, floorStepPrice: 8000, orientation: "南北通透" }
];

export function ReBatchGenerateUnitsDialog({
  open,
  onOpenChange,
  projectId,
  projectName,
  buildings,
  defaultBuilding,
  onGenerated
}: ReBatchGenerateUnitsDialogProps) {
  const [saving, setSaving] = useState(false);
  const [showPastePrices, setShowPastePrices] = useState(false);
  const [pastePricesText, setPastePricesText] = useState("");
  const [filterFloor, setFilterFloor] = useState<number | undefined>(undefined);

  const [form, setForm] = useState({
    buildingCode: defaultBuilding || buildings[0] || "1栋",
    unitNo: "1",
    startFloor: 1,
    endFloor: 30,
    skipFloorsText: "",
    unitStatus: "AVAILABLE",
    productType: "RESIDENTIAL",
    phaseCode: "",
    batchCode: ""
  });

  const [templates, setTemplates] = useState<FloorUnitTemplate[]>(() => DEFAULT_TEMPLATES.map((t) => ({ ...t })));
  const [editableUnits, setEditableUnits] = useState<EditableBatchUnit[]>([]);

  const buildUnitsFromTemplate = useCallback(
    (
      nextForm: typeof form,
      nextTemplates: FloorUnitTemplate[],
      preserveExisting: EditableBatchUnit[]
    ) => {
      const bld = nextForm.buildingCode.trim();
      const unitNo = nextForm.unitNo.trim() || "1";
      const start = Math.max(1, Math.min(200, Number(nextForm.startFloor) || 1));
      const end = Math.max(start, Math.min(200, Number(nextForm.endFloor) || start));
      const skipSet = new Set<number>();
      nextForm.skipFloorsText
        .split(/[,，\s]+/)
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0)
        .forEach((n) => skipSet.add(n));

      if (!bld) {
        toast.warning("请先填写楼栋编号");
        return;
      }

      const prevPriceMap = new Map(
        preserveExisting.map((u) => [u.roomNo, { totalPrice: u.totalPrice, filedPrice: u.filedPrice }])
      );
      const out: EditableBatchUnit[] = [];
      for (let floor = start; floor <= end; floor++) {
        if (skipSet.has(floor)) continue;
        for (const tpl of nextTemplates) {
          const suffix = tpl.suffix.trim();
          if (!suffix) continue;
          const roomNo = `${floor}${suffix}`;
          const prev = prevPriceMap.get(roomNo);
          const calcPrice = Math.max(
            1,
            Math.round((Number(tpl.baseTotalPrice) || 0) + (floor - start) * (Number(tpl.floorStepPrice) || 0))
          );
          out.push({
            buildingCode: bld,
            unitNo,
            floorNo: floor,
            roomNo,
            layoutText: tpl.layoutText.trim() || "标准户型",
            areaSqm: Math.max(1, Number(tpl.areaSqm) || 90),
            totalPrice: prev ? prev.totalPrice : calcPrice,
            filedPrice: prev?.filedPrice,
            unitStatus: nextForm.unitStatus,
            productType: nextForm.productType,
            orientation: tpl.orientation.trim() || "南北通透",
            phaseCode: nextForm.phaseCode.trim() || undefined,
            batchCode: nextForm.batchCode.trim() || undefined
          });
        }
      }
      if (out.length > 500) {
        toast.warning("单次生成上限 500 套，已截断前 500 套，建议分单元生成");
        setEditableUnits(out.slice(0, 500));
      } else {
        setEditableUnits(out);
      }
      setFilterFloor(undefined);
    },
    []
  );

  useEffect(() => {
    if (open) {
      const initForm = {
        ...form,
        buildingCode: defaultBuilding || form.buildingCode || buildings[0] || "1栋"
      };
      setForm(initForm);
      buildUnitsFromTemplate(initForm, templates, []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const addTemplate = () => {
    const nextNum = String(templates.length + 1).padStart(2, "0");
    setTemplates((prev) => [
      ...prev,
      {
        suffix: nextNum,
        layoutText: "三室两厅两卫",
        areaSqm: 110,
        baseTotalPrice: 1100000,
        floorStepPrice: 5000,
        orientation: "南北通透"
      }
    ]);
  };

  const removeTemplate = (index: number) => {
    if (templates.length <= 1) {
      toast.warning("至少保留 1 个标准层户型模板");
      return;
    }
    setTemplates((prev) => prev.filter((_, i) => i !== index));
  };

  const updateTemplate = (index: number, patch: Partial<FloorUnitTemplate>) => {
    setTemplates((prev) => prev.map((t, i) => (i === index ? { ...t, ...patch } : t)));
  };

  const resetPricesByTemplate = () => {
    buildUnitsFromTemplate(form, templates, []);
    toast.success("已按标准层模板与楼层差价重算全部房源价格");
  };

  const applyPastedPrices = () => {
    const lines = pastePricesText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) {
      toast.warning("请粘贴价格数据");
      return;
    }
    const nextUnits = editableUnits.map((u) => ({ ...u }));
    const byRoom = new Map(nextUnits.map((u) => [u.roomNo, u]));
    let matched = 0;

    const hasRoomKey = lines.some((l) => /[\t,，\s]+/.test(l));
    if (hasRoomKey) {
      for (const line of lines) {
        const cols = line.split(/[\t,，\s]+/).filter(Boolean);
        if (cols.length < 2) continue;
        const roomKey = cols[0].replace(/[^\dA-Za-z]/g, "");
        const price = Number(cols[1].replace(/[,¥￥]/g, ""));
        const filed = cols[2] ? Number(cols[2].replace(/[,¥￥]/g, "")) : undefined;
        const target = byRoom.get(roomKey);
        if (target && Number.isFinite(price) && price > 0) {
          target.totalPrice = Math.round(price);
          if (filed && Number.isFinite(filed) && filed > 0) {
            target.filedPrice = Math.round(filed);
          }
          matched++;
        }
      }
    } else {
      for (let i = 0; i < Math.min(lines.length, nextUnits.length); i++) {
        const price = Number(lines[i].replace(/[,¥￥]/g, ""));
        if (Number.isFinite(price) && price > 0) {
          nextUnits[i].totalPrice = Math.round(price);
          matched++;
        }
      }
    }

    if (matched > 0) {
      setEditableUnits(nextUnits);
      toast.success(`已成功匹配并写入 ${matched} 套房源的一房一价`);
      setShowPastePrices(false);
      setPastePricesText("");
    } else {
      toast.warning("未匹配到有效房号或价格，请检查格式（如：101  885000）");
    }
  };

  const updateEditableUnit = (roomNo: string, patch: Partial<EditableBatchUnit>) => {
    setEditableUnits((prev) => prev.map((u) => (u.roomNo === roomNo ? { ...u, ...patch } : u)));
  };

  const removeEditableUnit = (roomNo: string) => {
    setEditableUnits((prev) => prev.filter((u) => u.roomNo !== roomNo));
  };

  const displayedUnits = useMemo(
    () => (filterFloor == null ? editableUnits : editableUnits.filter((u) => u.floorNo === filterFloor)),
    [editableUnits, filterFloor]
  );

  const floorOptions = useMemo(
    () => Array.from(new Set(editableUnits.map((u) => u.floorNo))).sort((a, b) => a - b),
    [editableUnits]
  );

  const submitBatch = async () => {
    if (!editableUnits.length) {
      toast.warning("请先生成一房一价房源列表");
      return;
    }
    if (editableUnits.some((u) => !(Number(u.totalPrice) > 0))) {
      toast.warning("存在总价为空或小于等于 0 的房源，请核对一房一价表");
      return;
    }
    setSaving(true);
    try {
      await upsertReProjectUnits(projectId, {
        previewOnly: false,
        units: editableUnits.map((u) => ({
          buildingCode: u.buildingCode,
          unitNo: u.unitNo,
          floorNo: u.floorNo,
          roomNo: u.roomNo,
          layoutText: u.layoutText,
          areaSqm: u.areaSqm,
          totalPrice: Number(u.totalPrice),
          filedPrice: u.filedPrice && Number(u.filedPrice) > 0 ? Number(u.filedPrice) : undefined,
          unitStatus: u.unitStatus,
          productType: u.productType,
          orientation: u.orientation,
          phaseCode: u.phaseCode,
          batchCode: u.batchCode
        }))
      });
      toast.success(`已按一房一价批量入库 ${editableUnits.length} 套房源`);
      onGenerated?.();
      onOpenChange(false);
    } catch (e) {
      toast.error(extractErrorMessage(e, "整栋批量入库失败"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      maxWidth="1060px"
      title={
        <span className="inline-flex items-center gap-2 text-[15px] font-bold">
          <Sparkles className="h-4 w-4 text-brand" />
          <span>整栋批量生成房号（标准层模板 + 一房一价逐套核价）· {projectName}</span>
        </span>
      }
      footer={
        <>
          <Button variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            variant="primary"
            loading={saving}
            disabled={!editableUnits.length}
            onClick={() => void submitBatch()}
          >
            按一房一价一键入库（{editableUnits.length} 套）
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {/* 1. 楼栋与楼层范围 */}
        <section className="rounded-xl border border-line-subtle bg-surface-subtle p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h4 className="m-0 text-[13px] font-bold text-fg">1. 楼栋与楼层范围</h4>
            <Button
              variant="primary"
              size="xs"
              onClick={() => buildUnitsFromTemplate(form, templates, editableUnits)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              更新下方房号列表
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-6">
            <label className="flex flex-col gap-1 text-xs text-fg-secondary">
              <span>楼栋编号 *</span>
              <Input
                className="h-8 text-xs"
                value={form.buildingCode}
                placeholder="如 24栋"
                onChange={(e) => setForm({ ...form, buildingCode: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-fg-secondary">
              <span>单元号</span>
              <Input
                className="h-8 text-xs"
                value={form.unitNo}
                placeholder="1"
                onChange={(e) => setForm({ ...form, unitNo: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-fg-secondary">
              <span>起始层</span>
              <Input
                type="number"
                min={1}
                max={200}
                className="h-8 text-xs"
                value={form.startFloor}
                onChange={(e) => setForm({ ...form, startFloor: Number(e.target.value) || 1 })}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-fg-secondary">
              <span>结束层</span>
              <Input
                type="number"
                min={1}
                max={200}
                className="h-8 text-xs"
                value={form.endFloor}
                onChange={(e) => setForm({ ...form, endFloor: Number(e.target.value) || 1 })}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-fg-secondary">
              <span>跳过楼层（可选）</span>
              <Input
                className="h-8 text-xs"
                value={form.skipFloorsText}
                placeholder="如 4,14,18"
                onChange={(e) => setForm({ ...form, skipFloorsText: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-fg-secondary">
              <span>初始房态</span>
              <Select
                size="sm"
                value={form.unitStatus}
                onValueChange={(v) => setForm({ ...form, unitStatus: v })}
                options={[
                  { value: "AVAILABLE", label: "可售" },
                  { value: "OFF_SHELF", label: "暂不销售" }
                ]}
              />
            </label>
          </div>
        </section>

        {/* 2. 标准层每户户型模板 */}
        <section className="rounded-xl border border-line-subtle bg-surface-subtle p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h4 className="m-0 text-[13px] font-bold text-fg">
              2. 标准层每户户型与基准价模板（一键铺底后，下方支持一房一价逐套修改）
            </h4>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="xs" onClick={resetPricesByTemplate}>
                按模板重算全部价格
              </Button>
              <Button variant="soft" size="xs" onClick={addTemplate}>
                <Plus className="h-3.5 w-3.5" />
                增加一户
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-line bg-surface-subtle text-left text-fg-secondary">
                  <th className="w-20 px-2 py-1.5 font-medium">户号后缀</th>
                  <th className="min-w-[130px] px-2 py-1.5 font-medium">户型</th>
                  <th className="w-24 px-2 py-1.5 font-medium">建面(㎡)</th>
                  <th className="w-36 px-2 py-1.5 font-medium">起始层基准总价(元)</th>
                  <th className="w-32 px-2 py-1.5 font-medium">楼层差价(元/层)</th>
                  <th className="w-28 px-2 py-1.5 font-medium">朝向</th>
                  <th className="w-12 px-2 py-1.5 text-center font-medium">删</th>
                </tr>
              </thead>
              <tbody>
                {templates.map((tpl, idx) => (
                  <tr key={idx} className="border-t border-line-subtle">
                    <td className="p-1.5">
                      <Input
                        className="h-7 text-xs"
                        value={tpl.suffix}
                        onChange={(e) => updateTemplate(idx, { suffix: e.target.value })}
                      />
                    </td>
                    <td className="p-1.5">
                      <Input
                        className="h-7 text-xs"
                        value={tpl.layoutText}
                        onChange={(e) => updateTemplate(idx, { layoutText: e.target.value })}
                      />
                    </td>
                    <td className="p-1.5">
                      <Input
                        type="number"
                        min={1}
                        step="0.01"
                        className="h-7 text-xs"
                        value={tpl.areaSqm}
                        onChange={(e) => updateTemplate(idx, { areaSqm: Number(e.target.value) || 0 })}
                      />
                    </td>
                    <td className="p-1.5">
                      <Input
                        type="number"
                        min={1}
                        className="h-7 text-xs"
                        value={tpl.baseTotalPrice}
                        onChange={(e) => updateTemplate(idx, { baseTotalPrice: Number(e.target.value) || 0 })}
                      />
                    </td>
                    <td className="p-1.5">
                      <Input
                        type="number"
                        className="h-7 text-xs"
                        value={tpl.floorStepPrice}
                        onChange={(e) => updateTemplate(idx, { floorStepPrice: Number(e.target.value) || 0 })}
                      />
                    </td>
                    <td className="p-1.5">
                      <Input
                        className="h-7 text-xs"
                        value={tpl.orientation}
                        onChange={(e) => updateTemplate(idx, { orientation: e.target.value })}
                      />
                    </td>
                    <td className="p-1.5 text-center">
                      <Button variant="ghost" size="iconSm" onClick={() => removeTemplate(idx)} title="删除模板">
                        <Trash2 className="h-3.5 w-3.5 text-danger" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 3. 一房一价逐套核价明细表 */}
        <section className="rounded-xl border border-line-subtle bg-surface-subtle p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h4 className="m-0 text-[13px] font-bold text-fg">
              3. 一房一价逐套核价表（共 <strong className="text-brand">{editableUnits.length}</strong>{" "}
              套 · 每套总价/备案价/面积均可单独修改）
            </h4>
            <div className="flex items-center gap-2">
              <div className="w-28">
                <Select
                  size="sm"
                  value={filterFloor == null ? "__ALL__" : String(filterFloor)}
                  onValueChange={(v) => setFilterFloor(v === "__ALL__" ? undefined : Number(v))}
                  options={[
                    { value: "__ALL__", label: "全部楼层" },
                    ...floorOptions.map((fl) => ({ value: String(fl), label: `${fl} 层` }))
                  ]}
                />
              </div>
              <Button variant="soft" size="xs" onClick={() => setShowPastePrices((s) => !s)}>
                从 Excel 粘贴一房一价
              </Button>
            </div>
          </div>

          {showPastePrices && (
            <div className="mb-2.5 rounded-lg border border-dashed border-brand-border bg-surface p-2.5">
              <p className="mb-1.5 text-xs text-fg-secondary">
                直接从 Excel 复制两列「<code>房号 在售总价</code>」（或三列「
                <code>房号 在售总价 备案价</code>」），也可仅复制单列总价按顺序覆盖：
              </p>
              <Textarea
                rows={4}
                value={pastePricesText}
                onChange={(e) => setPastePricesText(e.target.value)}
                placeholder={"示例：\n101\t865000\t890000\n102\t1120000\t1160000\n201\t882000\t910000"}
              />
              <div className="mt-2 flex justify-end gap-2">
                <Button variant="outline" size="xs" onClick={() => setShowPastePrices(false)}>
                  取消
                </Button>
                <Button variant="primary" size="xs" onClick={applyPastedPrices}>
                  一键匹配填入价格
                </Button>
              </div>
            </div>
          )}

          <div className="max-h-[260px] overflow-auto rounded-lg border border-line bg-surface">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-surface-subtle">
                <tr className="border-b border-line text-left text-fg-secondary">
                  <th className="w-12 px-2 py-1.5 text-center font-medium">层</th>
                  <th className="w-20 px-2 py-1.5 font-medium">房号</th>
                  <th className="min-w-[115px] px-2 py-1.5 font-medium">户型</th>
                  <th className="w-24 px-2 py-1.5 font-medium">建面(㎡)</th>
                  <th className="w-36 px-2 py-1.5 font-medium">一房一价·在售总价(元)</th>
                  <th className="w-24 px-2 py-1.5 text-right font-medium">折合单价</th>
                  <th className="w-36 px-2 py-1.5 font-medium">备案价(元，可选)</th>
                  <th className="w-24 px-2 py-1.5 font-medium">房态</th>
                  <th className="w-12 px-2 py-1.5 text-center font-medium">删</th>
                </tr>
              </thead>
              <tbody>
                {displayedUnits.map((row) => (
                  <tr key={row.roomNo} className="border-t border-line-subtle">
                    <td className="px-2 py-1 text-center tabular-nums">{row.floorNo}</td>
                    <td className="px-2 py-1 font-medium">{row.roomNo}</td>
                    <td className="p-1">
                      <Input
                        className="h-7 text-xs"
                        value={row.layoutText}
                        onChange={(e) => updateEditableUnit(row.roomNo, { layoutText: e.target.value })}
                      />
                    </td>
                    <td className="p-1">
                      <Input
                        type="number"
                        min={1}
                        step="0.01"
                        className="h-7 text-xs"
                        value={row.areaSqm}
                        onChange={(e) =>
                          updateEditableUnit(row.roomNo, { areaSqm: Number(e.target.value) || 0 })
                        }
                      />
                    </td>
                    <td className="p-1">
                      <Input
                        type="number"
                        min={1}
                        className="h-7 text-xs"
                        value={row.totalPrice}
                        onChange={(e) =>
                          updateEditableUnit(row.roomNo, { totalPrice: Number(e.target.value) || 0 })
                        }
                      />
                    </td>
                    <td className="px-2 py-1 text-right font-semibold text-brand-text tabular-nums">
                      ¥{row.areaSqm > 0 ? Math.round(row.totalPrice / row.areaSqm) : 0}/㎡
                    </td>
                    <td className="p-1">
                      <Input
                        type="number"
                        min={1}
                        placeholder="可选"
                        className="h-7 text-xs"
                        value={row.filedPrice ?? ""}
                        onChange={(e) =>
                          updateEditableUnit(row.roomNo, {
                            filedPrice: e.target.value === "" ? undefined : Number(e.target.value)
                          })
                        }
                      />
                    </td>
                    <td className="p-1">
                      <Select
                        size="sm"
                        value={row.unitStatus}
                        onValueChange={(v) => updateEditableUnit(row.roomNo, { unitStatus: v })}
                        options={[
                          { value: "AVAILABLE", label: "可售" },
                          { value: "OFF_SHELF", label: "暂不售" }
                        ]}
                      />
                    </td>
                    <td className="p-1 text-center">
                      <Button
                        variant="ghost"
                        size="iconSm"
                        onClick={() => removeEditableUnit(row.roomNo)}
                        title="移除此房"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-danger" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </ModalDialog>
  );
}

export default ReBatchGenerateUnitsDialog;
