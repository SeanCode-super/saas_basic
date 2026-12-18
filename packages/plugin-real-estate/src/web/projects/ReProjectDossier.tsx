import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button, Input, Select } from "@saas-basics/ui";
import {
  projectFieldGroups,
  type BuildingProfile,
  type OpeningRoom,
  type ProjectDossier
} from "../../../../../shared/real-estate/project";
import { ReRoomFields } from "../trade-governance/ReRoomFields";

export interface ReProjectDossierProps {
  value: ProjectDossier;
  mode: "facts" | "buildings";
  editable?: boolean;
  creating?: boolean;
  rooms?: OpeningRoom[];
  singleBuilding?: boolean;
  onChange?: (v: ProjectDossier) => void;
  onRoomsChange?: (v: OpeningRoom[]) => void;
}

const NUMBER_FIELDS: { key: keyof BuildingProfile; label: string; min: number; max: number; step: number }[] = [
  { key: "floors", label: "地上层数", min: 1, max: 200, step: 1 },
  { key: "undergroundFloors", label: "地下层数", min: 0, max: 30, step: 1 },
  { key: "unitCount", label: "单元数", min: 1, max: 100, step: 1 },
  { key: "elevators", label: "每单元电梯数", min: 0, max: 90, step: 1 },
  { key: "homesPerFloor", label: "每单元标准层户数", min: 1, max: 200, step: 1 },
  { key: "floorHeight", label: "标准层高（米）", min: 0.1, max: 30, step: 0.1 }
];

const BUILDING_STATUSES = ["待售", "在售", "停售", "售罄"] as const;

export function ReProjectDossier({
  value,
  mode,
  editable,
  creating,
  rooms,
  singleBuilding,
  onChange,
  onRoomsChange
}: ReProjectDossierProps) {
  const [selected, setSelected] = useState(0);
  const [openGroups, setOpenGroups] = useState<string[]>(["物业、水电与日常费用"]);

  const toggleGroup = (label: string) => {
    setOpenGroups((prev) => (prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]));
  };

  const factVal = (key: string): string => {
    const facts = value?.facts;
    if (!facts || !Object.prototype.hasOwnProperty.call(facts, key)) return "";
    const v = facts[key];
    return v === undefined || v === null || typeof v === "function" ? "" : String(v);
  };

  const fact = (key: string, val: string) => {
    onChange?.({ ...value, facts: { ...value.facts, [key]: val } });
  };

  const row = (patch: Partial<BuildingProfile>) => {
    onChange?.({
      ...value,
      buildings: value.buildings.map((b, i) => (i === selected ? { ...b, ...patch } : b))
    });
  };

  const add = () => {
    setSelected(value.buildings.length);
    onChange?.({ ...value, buildings: [...value.buildings, { code: "" }] });
  };

  const remove = () => {
    const idx = selected;
    setSelected(Math.max(0, idx - 1));
    onChange?.({ ...value, buildings: value.buildings.filter((_, index) => idx !== index) });
  };

  const updateRoom = (idx: number, nextRoom: OpeningRoom) => {
    onRoomsChange?.((rooms || []).map((r, index) => (index === idx ? nextRoom : r)));
  };

  if (mode === "facts") {
    return (
      <div className="grid gap-2.5">
        {projectFieldGroups.map((group) => {
          const isOpen = openGroups.includes(group.label);
          const hasAnyFact = group.fields.some((f) => Boolean(factVal(f.key)));
          return (
            <div key={group.label} className="overflow-hidden rounded-lg border border-line bg-surface">
              <button
                type="button"
                onClick={() => toggleGroup(group.label)}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-[13px] font-semibold text-fg hover:bg-surface-hover cursor-pointer"
              >
                <span>{group.label}</span>
                <ChevronDown
                  className={`h-4 w-4 text-fg-muted transition-transform ${isOpen ? "rotate-180" : ""}`}
                />
              </button>
              {isOpen && (
                <div className="border-t border-line-subtle px-3.5 py-3">
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-x-4 gap-y-3 text-xs">
                    {group.fields.map((f) => {
                      const val = factVal(f.key);
                      if (!editable && !val) return null;
                      return (
                        <label key={f.key} className="grid gap-1.5">
                          <span className="text-fg-secondary">
                            {f.label}
                            {f.unit ? `（${f.unit}）` : ""}
                          </span>
                          {editable ? (
                            f.type === "select" ? (
                              <Select
                                size="sm"
                                value={val || "__NONE__"}
                                placeholder="待补充"
                                onValueChange={(v) => fact(f.key, v === "__NONE__" ? "" : v)}
                                options={[
                                  { value: "__NONE__", label: "待补充" },
                                  ...(f.options || []).map((opt) => ({ value: opt, label: opt }))
                                ]}
                              />
                            ) : f.type === "date" ? (
                              <Input
                                type="date"
                                className="h-8 text-xs"
                                value={val}
                                onChange={(e) => fact(f.key, e.target.value)}
                              />
                            ) : (
                              <Input
                                type={["integer", "number", "percent"].includes(f.type) ? "number" : "text"}
                                min={0}
                                maxLength={1000}
                                className="h-8 text-xs"
                                value={val}
                                onChange={(e) => fact(f.key, e.target.value)}
                              />
                            )
                          ) : (
                            <strong className="font-semibold text-fg">{val}</strong>
                          )}
                        </label>
                      );
                    })}
                  </div>
                  {!editable && !hasAnyFact && <span className="text-xs text-fg-muted">该组资料待补充</span>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  const currentBuilding = value.buildings[selected];

  return (
    <div className="grid gap-3">
      {!singleBuilding && (
        <div className="flex flex-wrap items-center gap-2">
          {value.buildings.length > 0 && (
            <div className="w-[170px]">
              <Select
                size="sm"
                value={String(selected)}
                onValueChange={(v) => setSelected(Number(v))}
                options={value.buildings.map((b, i) => ({
                  value: String(i),
                  label: b.code || "新增楼栋"
                }))}
              />
            </div>
          )}
          {editable && (
            <Button variant="outline" size="sm" onClick={add}>
              添加楼栋
            </Button>
          )}
          {editable && value.buildings.length > 0 && (
            <Button variant="ghost" size="sm" onClick={remove}>
              移除当前楼栋资料
            </Button>
          )}
        </div>
      )}

      {currentBuilding ? (
        editable ? (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-x-4 gap-y-3 text-xs">
            <label className="grid gap-1.5">
              <span className="text-fg-secondary">楼栋编号</span>
              <Input
                className="h-8 text-xs"
                value={currentBuilding.code || ""}
                placeholder="与房表一致，如 3栋"
                onChange={(e) => row({ code: e.target.value })}
              />
            </label>
            <label className="grid gap-1.5">
              <span className="text-fg-secondary">所属分期</span>
              <Input
                className="h-8 text-xs"
                value={currentBuilding.phase || ""}
                onChange={(e) => row({ phase: e.target.value })}
              />
            </label>
            <label className="grid gap-1.5">
              <span className="text-fg-secondary">楼栋销售状态</span>
              <Select
                size="sm"
                value={currentBuilding.status || "__NONE__"}
                onValueChange={(v) => row({ status: v === "__NONE__" ? undefined : v })}
                options={[
                  { value: "__NONE__", label: "请选择" },
                  ...BUILDING_STATUSES.map((s) => ({ value: s, label: s }))
                ]}
              />
            </label>
            <label className="grid gap-1.5">
              <span className="text-fg-secondary">物业类型</span>
              <Input
                className="h-8 text-xs"
                value={currentBuilding.useType || ""}
                onChange={(e) => row({ useType: e.target.value })}
              />
            </label>
            {NUMBER_FIELDS.map((n) => (
              <label key={n.key} className="grid gap-1.5">
                <span className="text-fg-secondary">{n.label}</span>
                <Input
                  type="number"
                  min={n.min}
                  max={n.max}
                  step={n.step}
                  className="h-8 text-xs"
                  value={currentBuilding[n.key] ?? ""}
                  onChange={(e) =>
                    row({ [n.key]: e.target.value === "" ? undefined : Number(e.target.value) })
                  }
                />
              </label>
            ))}
            <label className="grid gap-1.5">
              <span className="text-fg-secondary">建筑结构</span>
              <Input
                className="h-8 text-xs"
                value={currentBuilding.structure || ""}
                onChange={(e) => row({ structure: e.target.value })}
              />
            </label>
            <label className="grid gap-1.5">
              <span className="text-fg-secondary">本栋预售许可证</span>
              <Input
                className="h-8 text-xs"
                value={currentBuilding.permit || ""}
                onChange={(e) => row({ permit: e.target.value })}
              />
            </label>
            <label className="grid gap-1.5">
              <span className="text-fg-secondary">本栋交付日期</span>
              <Input
                type="date"
                className="h-8 text-xs"
                value={currentBuilding.deliveryDate || ""}
                onChange={(e) => row({ deliveryDate: e.target.value })}
              />
            </label>
            <label className="grid gap-1.5">
              <span className="text-fg-secondary">梯户或楼层差异说明</span>
              <Input
                className="h-8 text-xs"
                value={currentBuilding.notes || ""}
                onChange={(e) => row({ notes: e.target.value })}
              />
            </label>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-x-4 gap-y-2.5 text-xs text-fg-secondary">
            <p className="m-0">
              销售状态 <strong className="text-fg">{currentBuilding.status || "待核"}</strong>
            </p>
            <p className="m-0">
              标准层梯户{" "}
              <strong className="text-fg">
                {currentBuilding.elevators ?? "待核"} 梯 {currentBuilding.homesPerFloor ?? "待核"} 户
              </strong>
            </p>
            {NUMBER_FIELDS.map((n) => (
              <p key={n.key} className="m-0">
                {n.label} <strong className="text-fg">{String(currentBuilding[n.key] ?? "待核")}</strong>
              </p>
            ))}
            <p className="m-0">
              分期／用途{" "}
              <strong className="text-fg">
                {[currentBuilding.phase, currentBuilding.useType].filter(Boolean).join(" · ") || "待核"}
              </strong>
            </p>
            <p className="m-0">
              交付日 <strong className="text-fg">{currentBuilding.deliveryDate || "待核"}</strong>
            </p>
            <p className="m-0">
              许可证 <strong className="text-fg">{currentBuilding.permit || "待核"}</strong>
            </p>
            {currentBuilding.notes && <p className="m-0 col-span-full text-fg-muted">{currentBuilding.notes}</p>}
          </div>
        )
      ) : (
        <p className="m-0 text-xs text-fg-muted">尚未登记楼栋档案。已有房号可在销控表查询。</p>
      )}

      {editable && creating && (
        <div className="grid gap-2.5 pt-2">
          <h4 className="m-0 text-sm font-semibold text-fg">首批在售房号</h4>
          <p className="m-0 text-xs text-fg-muted">填写已确认可售的房号和总价，保存项目后直接进入销控表。</p>
          {(rooms || []).map((r, i) => (
            <div key={i} className="grid gap-2 border-t border-line-subtle pt-3">
              <ReRoomFields
                value={r}
                buildings={value.buildings.map((b) => b.code).filter(Boolean)}
                onChange={(next) => updateRoom(i, next)}
              />
              <div>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => onRoomsChange?.((rooms || []).filter((_, j) => j !== i))}
                >
                  移除此房号
                </Button>
              </div>
            </div>
          ))}
          <div>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                onRoomsChange?.([
                  ...(rooms || []),
                  { buildingCode: currentBuilding?.code || "", unitNo: "1", roomNo: "" }
                ])
              }
            >
              添加首批房号
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default ReProjectDossier;
