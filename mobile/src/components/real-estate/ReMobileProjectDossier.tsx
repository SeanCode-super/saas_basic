import { useState } from "react";
import { Button, Input, Picker, Text, View } from "@tarojs/components";
import {
  measurementFields,
  projectFieldGroups,
  roomTypes,
  type BuildingProfile,
  type OpeningRoom,
  type ProjectDossier
} from "../../../../shared/real-estate/project";
import "./batch-b.scss";

export interface ReMobileProjectDossierProps {
  value: ProjectDossier;
  editable?: boolean;
  rooms?: OpeningRoom[];
  onChange?: (v: ProjectDossier) => void;
  onRoomsChange?: (v: OpeningRoom[]) => void;
}

const GROUP_ACCENTS = ["#2563eb", "#0ea5e9", "#8b5cf6", "#10b981", "#f59e0b"];
const STATES = ["待售", "在售", "停售", "售罄"];

const BUILDING_FIELDS: { key: keyof BuildingProfile; label: string; numeric?: boolean }[] = [
  { key: "code", label: "楼栋编号" },
  { key: "phase", label: "分期" },
  { key: "permit", label: "本栋预售证" },
  { key: "useType", label: "物业类型" },
  { key: "floors", label: "地上层数", numeric: true },
  { key: "undergroundFloors", label: "地下层数", numeric: true },
  { key: "unitCount", label: "单元数", numeric: true },
  { key: "elevators", label: "每单元几梯", numeric: true },
  { key: "homesPerFloor", label: "每单元每层几户", numeric: true },
  { key: "floorHeight", label: "标准层高(米)", numeric: true },
  { key: "structure", label: "建筑结构" },
  { key: "notes", label: "梯户差异说明" }
];

const ROOM_FIELDS: { key: keyof OpeningRoom; label: string }[] = [
  { key: "buildingCode", label: "楼栋" },
  { key: "unitNo", label: "单元" },
  { key: "roomNo", label: "房号" },
  { key: "floorNo", label: "楼层" },
  { key: "layoutText", label: "户型" },
  { key: "batchCode", label: "放盘批次" },
  { key: "phaseCode", label: "分期" },
  { key: "orientation", label: "朝向" },
  { key: "areaSqm", label: "建筑面积(㎡)" },
  { key: "totalPrice", label: "总价(元)" }
];

export default function ReMobileProjectDossier({
  value,
  editable,
  rooms,
  onChange,
  onRoomsChange
}: ReMobileProjectDossierProps) {
  const [open, setOpen] = useState<string>(editable ? "" : projectFieldGroups[0]?.label || "");

  function factVal(key: string): string {
    const facts = value?.facts;
    if (!facts || !Object.prototype.hasOwnProperty.call(facts, key)) return "";
    const v = facts[key];
    return v === undefined || v === null || typeof v === "function" ? "" : String(v);
  }

  function filledCount(fields: { key: string }[]) {
    return fields.filter((f) => factVal(f.key).trim() !== "").length;
  }

  function toggle(key: string) {
    setOpen((prev) => (prev === key ? "" : key));
  }

  function setFact(key: string, val: string) {
    onChange?.({
      ...value,
      facts: { ...value.facts, [key]: val }
    });
  }

  function setBuilding(i: number, key: string, val: any) {
    onChange?.({
      ...value,
      buildings: value.buildings.map((b, n) => (n === i ? { ...b, [key]: val } : b))
    });
  }

  function setRoom(i: number, key: string, val: any) {
    onRoomsChange?.((rooms || []).map((r, n) => (n === i ? { ...r, [key]: val } : r)));
  }

  const roomTypeKeys = Object.keys(roomTypes);
  const roomTypeLabels = Object.values(roomTypes);

  return (
    <View className="dos-root">
      {projectFieldGroups.map((g, gi) => {
        const isOpen = open === g.label;
        const count = filledCount(g.fields);
        return (
          <View key={g.label} className={`dos-card${isOpen ? " expanded" : ""}`}>
            <View className="dos-head" onClick={() => toggle(g.label)}>
              <View className="dos-head-left">
                <View className="dos-dot" style={{ background: GROUP_ACCENTS[gi % GROUP_ACCENTS.length] }} />
                <Text className="dos-title">{g.label}</Text>
              </View>
              <View className="dos-head-right">
                <Text className="dos-count-pill">
                  {count}/{g.fields.length}
                </Text>
                <Text className="dos-chevron">{isOpen ? "▾" : "›"}</Text>
              </View>
            </View>

            {isOpen && (
              <View className="dos-body">
                {g.fields.map((f) => {
                  const val = factVal(f.key);
                  if (!editable && !val) return null;
                  return (
                    <View key={f.key} className="dos-row">
                      <Text className="dos-key">
                        {f.label}
                        {f.unit && <Text className="dos-unit">({f.unit})</Text>}
                      </Text>
                      {!editable ? (
                        <Text className="dos-val">{val}</Text>
                      ) : f.type === "select" ? (
                        <Picker
                          mode="selector"
                          className="dos-ctrl"
                          range={f.options || []}
                          value={Math.max(0, (f.options || []).indexOf(val))}
                          onChange={(e) => setFact(f.key, (f.options || [])[Number(e.detail.value)] || "")}
                        >
                          <View className="dos-picker-val">{val || "请选择"} ›</View>
                        </Picker>
                      ) : f.type === "date" ? (
                        <Picker
                          mode="date"
                          className="dos-ctrl"
                          value={val}
                          onChange={(e) => setFact(f.key, String(e.detail.value))}
                        >
                          <View className="dos-picker-val">{val || "选择日期"} ›</View>
                        </Picker>
                      ) : (
                        <Input
                          className="dos-input"
                          value={val}
                          type={["integer", "number", "percent"].includes(f.type) ? "digit" : "text"}
                          placeholder="待补充"
                          onInput={(e) => setFact(f.key, e.detail.value)}
                        />
                      )}
                    </View>
                  );
                })}
                {!editable && !count && <Text className="dos-empty">该分组暂无已登记资料</Text>}
              </View>
            )}
          </View>
        );
      })}

      {/* 楼栋与梯户分组 */}
      <View className={`dos-card${open === "buildings" ? " expanded" : ""}`}>
        <View className="dos-head" onClick={() => toggle("buildings")}>
          <View className="dos-head-left">
            <View className="dos-dot" style={{ background: "#0f766e" }} />
            <Text className="dos-title">楼栋与梯户</Text>
          </View>
          <View className="dos-head-right">
            <Text className="dos-count-pill teal">{value.buildings.length} 栋</Text>
            <Text className="dos-chevron">{open === "buildings" ? "▾" : "›"}</Text>
          </View>
        </View>

        {open === "buildings" && (
          <View className="dos-body">
            {!value.buildings.length && <Text className="dos-empty">尚未登记楼栋信息</Text>}

            {!editable ? (
              <>
                {value.buildings.map((b, i) => (
                  <View key={i} className="bld-card">
                    <View className="bld-top">
                      <Text className="bld-name">{b.code || `楼栋 ${i + 1}`}</Text>
                      <Text className="bld-state">{b.status || "在售"}</Text>
                    </View>
                    <View className="bld-chips">
                      {b.floors && <Text className="bld-chip">地上 {b.floors} 层</Text>}
                      {(b.elevators || b.homesPerFloor) && (
                        <Text className="bld-chip">
                          {b.elevators || "-"} 梯 {b.homesPerFloor || "-"} 户
                        </Text>
                      )}
                      {b.floorHeight && <Text className="bld-chip">层高 {b.floorHeight}m</Text>}
                      {b.unitCount && <Text className="bld-chip">{b.unitCount} 单元</Text>}
                      {b.useType && <Text className="bld-chip">{b.useType}</Text>}
                      {b.structure && <Text className="bld-chip">{b.structure}</Text>}
                    </View>
                    {(b.permit || b.deliveryDate) && (
                      <Text className="bld-foot">
                        {[
                          b.permit ? `预售证：${b.permit}` : "",
                          b.deliveryDate ? `交付：${b.deliveryDate}` : ""
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                    )}
                    {b.notes && <Text className="bld-foot">{b.notes}</Text>}
                  </View>
                ))}
              </>
            ) : (
              <>
                {value.buildings.map((b, i) => (
                  <View key={i} className="bld-edit-card">
                    <View className="bld-top">
                      <Text className="bld-name">{b.code || "新楼栋"}</Text>
                      <Button
                        className="dos-del-btn"
                        onClick={() =>
                          onChange?.({
                            ...value,
                            buildings: value.buildings.filter((_, n) => n !== i)
                          })
                        }
                      >
                        移除
                      </Button>
                    </View>
                    {BUILDING_FIELDS.map((f) => (
                      <View key={f.key} className="dos-row">
                        <Text className="dos-key">{f.label}</Text>
                        <Input
                          className="dos-input"
                          value={b[f.key] != null ? String(b[f.key]) : ""}
                          type={f.numeric ? "digit" : "text"}
                          onInput={(e) =>
                            setBuilding(
                              i,
                              f.key,
                              f.numeric
                                ? e.detail.value
                                  ? Number(e.detail.value)
                                  : undefined
                                : e.detail.value
                            )
                          }
                        />
                      </View>
                    ))}
                    <View className="dos-row">
                      <Text className="dos-key">销售状态</Text>
                      <Picker
                        mode="selector"
                        className="dos-ctrl"
                        range={STATES}
                        value={Math.max(0, STATES.indexOf(b.status || ""))}
                        onChange={(e) => setBuilding(i, "status", STATES[Number(e.detail.value)])}
                      >
                        <View className="dos-picker-val">{b.status || "选择状态"} ›</View>
                      </Picker>
                    </View>
                    <View className="dos-row">
                      <Text className="dos-key">交付日期</Text>
                      <Picker
                        mode="date"
                        className="dos-ctrl"
                        value={b.deliveryDate || ""}
                        onChange={(e) => setBuilding(i, "deliveryDate", String(e.detail.value))}
                      >
                        <View className="dos-picker-val">{b.deliveryDate || "选择日期"} ›</View>
                      </Picker>
                    </View>
                  </View>
                ))}
                <Button
                  className="dos-add-btn"
                  onClick={() => onChange?.({ ...value, buildings: [...value.buildings, { code: "" }] })}
                >
                  + 添加楼栋资料
                </Button>
              </>
            )}
          </View>
        )}
      </View>

      {/* 编辑模式：首批在售房号 */}
      {editable && rooms && (
        <View className={`dos-card${open === "rooms" ? " expanded" : ""}`}>
          <View className="dos-head" onClick={() => toggle("rooms")}>
            <View className="dos-head-left">
              <View className="dos-dot" style={{ background: "#dc2626" }} />
              <Text className="dos-title">首批在售房号</Text>
            </View>
            <View className="dos-head-right">
              <Text className="dos-count-pill">{rooms.length} 套</Text>
              <Text className="dos-chevron">{open === "rooms" ? "▾" : "›"}</Text>
            </View>
          </View>

          {open === "rooms" && (
            <View className="dos-body">
              {rooms.map((r, i) => (
                <View key={i} className="bld-edit-card">
                  <View className="bld-top">
                    <Text className="bld-name">
                      {r.buildingCode || "楼栋"} - {r.roomNo || `房号 ${i + 1}`}
                    </Text>
                    <Button
                      className="dos-del-btn"
                      onClick={() => onRoomsChange?.(rooms.filter((_, n) => n !== i))}
                    >
                      移除
                    </Button>
                  </View>
                  {ROOM_FIELDS.map((f) => {
                    const rv = r[f.key];
                    return (
                      <View key={f.key} className="dos-row">
                        <Text className="dos-key">{f.label}</Text>
                        <Input
                          className="dos-input"
                          value={rv != null ? String(rv) : ""}
                          onInput={(e) =>
                            setRoom(
                              i,
                              f.key,
                              ["totalPrice", "floorNo", "areaSqm"].includes(f.key)
                                ? Number(e.detail.value)
                                : e.detail.value
                            )
                          }
                        />
                      </View>
                    );
                  })}
                  <View className="dos-row">
                    <Text className="dos-key">用途</Text>
                    <Picker
                      mode="selector"
                      className="dos-ctrl"
                      range={roomTypeLabels}
                      value={Math.max(0, roomTypeKeys.indexOf(r.productType || "RESIDENTIAL"))}
                      onChange={(e) => setRoom(i, "productType", roomTypeKeys[Number(e.detail.value)])}
                    >
                      <View className="dos-picker-val">
                        {roomTypes[r.productType || "RESIDENTIAL"] || "住宅"} ›
                      </View>
                    </Picker>
                  </View>
                  {measurementFields.map((f) => {
                    const mv = r.measurements?.[f.key];
                    return (
                      <View key={f.key} className="dos-row">
                        <Text className="dos-key">{f.label}</Text>
                        <Input
                          className="dos-input"
                          value={mv != null ? String(mv) : ""}
                          type={f.numeric ? "digit" : "text"}
                          onInput={(e) =>
                            setRoom(i, "measurements", {
                              ...r.measurements,
                              [f.key]: f.numeric
                                ? e.detail.value === ""
                                  ? undefined
                                  : Number(e.detail.value)
                                : e.detail.value
                            })
                          }
                        />
                      </View>
                    );
                  })}
                </View>
              ))}
              <Button
                className="dos-add-btn"
                onClick={() =>
                  onRoomsChange?.([
                    ...rooms,
                    { buildingCode: value.buildings[0]?.code || "", roomNo: "", unitNo: "1" }
                  ])
                }
              >
                + 添加在售房号
              </Button>
            </View>
          )}
        </View>
      )}
    </View>
  );
}
