import { useEffect, useMemo, useRef, useState } from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Picker, Text, View } from "@tarojs/components";
import { request } from "@/services/request";
import { hasReAction } from "@/utils/re-navigation";
import { apiCreateOrUpdateReProject, apiGetReProject } from "@/services/real-estate";
import { roomTypes, type BuildingProfile, type Sandtable } from "../../../../shared/real-estate/project";
import ReMobileModelEditor from "./ReMobileModelEditor";
import "./mobile-extra-c.scss";

export interface ReProjectLedgerEntryProps {
  project: any;
  onSaved?: (action: string, roomId?: number) => void;
}

const PRODUCTS = Object.keys(roomTypes);

function createNewRoom(buildingCode = "") {
  return {
    buildingCode,
    unitNo: "1",
    roomNo: "",
    floorNo: "",
    layoutText: "",
    areaSqm: "",
    totalPrice: "",
    productType: "RESIDENTIAL"
  };
}

function parseNum(v: string, positive: boolean, integer = false) {
  if (!v.trim()) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || (positive && n <= 0) || (integer && !Number.isInteger(n))) {
    throw new Error("请核对填写的数字");
  }
  return n;
}

export function ReProjectLedgerEntry({ project, onSaved }: ReProjectLedgerEntryProps) {
  const [active, setActive] = useState<"building" | "room" | "model" | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [model, setModel] = useState<Sandtable | null>(null);
  const [source, setSource] = useState<any>(undefined);
  const [room, setRoom] = useState(() => createNewRoom());
  const [building, setBuilding] = useState({ code: "", floors: "", elevators: "", homesPerFloor: "" });
  const revisionRef = useRef(0);

  const names = useMemo(
    () => ((project?.dossier?.buildings || []) as BuildingProfile[]).map((b) => b.code),
    [project]
  );

  useEffect(() => {
    revisionRef.current++;
    setActive(undefined);
    setBusy(false);
    setProblem("");
  }, [project?.id]);

  if (!hasReAction("unit")) return null;

  const open = async (mode: "building" | "room" | "model") => {
    if (!hasReAction("unit") || busy) return;
    if (active === mode) {
      setActive(undefined);
      return;
    }
    const generation = ++revisionRef.current;
    setActive(mode);
    setProblem("");
    setSource(undefined);
    setModel(null);
    setBuilding({ code: "", floors: "", elevators: "", homesPerFloor: "" });
    setRoom(createNewRoom(names.length === 1 ? names[0] : ""));
    if (mode === "model") {
      setBusy(true);
      try {
        const p = await apiGetReProject(project.id, true, true);
        if (generation === revisionRef.current) {
          setSource(p);
          setModel(p.sandtable || null);
        }
      } catch (e: any) {
        if (generation === revisionRef.current) setProblem(e?.message || "无法读取项目沙盘");
      } finally {
        if (generation === revisionRef.current) setBusy(false);
      }
    }
  };

  const save = async () => {
    if (busy || !hasReAction("unit") || !active) return;
    const action = active;
    const id = project.id;
    const generation = revisionRef.current;
    try {
      let roomId: number | undefined;
      setBusy(true);
      setProblem("");
      if (action === "building") {
        if (!building.code.trim()) throw new Error("请填写楼栋编号");
        await request({
          url: `/api/real-estate/projects/${id}/buildings`,
          method: "POST",
          silent: true,
          data: {
            code: building.code.trim(),
            floors: parseNum(building.floors, true, true),
            elevators: parseNum(building.elevators, true, true),
            homesPerFloor: parseNum(building.homesPerFloor, true, true)
          }
        });
      } else if (action === "room") {
        if (
          !room.buildingCode.trim() ||
          !room.roomNo.trim() ||
          !/^\d+(\.\d{1,2})?$/.test(room.totalPrice) ||
          Number(room.totalPrice) <= 0
        ) {
          throw new Error("请填写楼栋、房号和大于零的总价（最多两位小数）");
        }
        const row = await request<{ id: number }>({
          url: `/api/real-estate/projects/${id}/units`,
          method: "POST",
          silent: true,
          data: {
            ...room,
            buildingCode: room.buildingCode.trim(),
            unitNo: room.unitNo.trim() || "1",
            roomNo: room.roomNo.trim(),
            totalPrice: Number(room.totalPrice),
            currency: "CNY",
            floorNo: parseNum(room.floorNo, false, true),
            areaSqm: parseNum(room.areaSqm, true)
          }
        });
        roomId = row.id;
      } else if (action === "model") {
        if (!source || !model) throw new Error("请先上传楼盘图片并核对楼栋");
        await apiCreateOrUpdateReProject({
          ...source,
          registration: {
            expectedVersion: source.version,
            dossier: source.dossier,
            model
          }
        });
      }
      if (generation !== revisionRef.current) return;
      setActive(undefined);
      onSaved?.(action, roomId);
      void Taro.showToast({
        title: action === "room" ? "房号已录入" : action === "building" ? "楼栋已新增" : "沙盘已保存",
        icon: "success"
      });
    } catch (e: any) {
      if (generation === revisionRef.current) setProblem(e?.message || "保存失败，填写内容已保留");
    } finally {
      if (generation === revisionRef.current) setBusy(false);
    }
  };

  return (
    <View className="le-root">
      <View className="le-bar">
        <Button className={`le-tab-btn${active === "building" ? " active" : ""}`} onClick={() => void open("building")}>
          + 新增楼栋
        </Button>
        <Button className={`le-tab-btn${active === "room" ? " active" : ""}`} onClick={() => void open("room")}>
          + 录入房号
        </Button>
        <Button className={`le-tab-btn${active === "model" ? " active" : ""}`} onClick={() => void open("model")}>
          {project?.sandtable ? "维护沙盘" : "上传沙盘"}
        </Button>
      </View>

      {active && (
        <View className="le-sheet">
          <View className="le-sheet-head">
            <Text className="le-sheet-title">
              {active === "building" ? "新增楼栋" : active === "room" ? "录入单个房号" : "项目 3D 沙盘维护"}
            </Text>
            <Button className="le-close" onClick={() => setActive(undefined)}>
              收起
            </Button>
          </View>

          {active === "building" ? (
            <View className="le-grid-2">
              <View className="le-field">
                <Text className="le-label">楼栋编号 *</Text>
                <Input
                  value={building.code}
                  onInput={(e) => setBuilding((p) => ({ ...p, code: e.detail.value }))}
                  className="le-input"
                  maxlength={60}
                  placeholder="如 1# / 17栋"
                />
              </View>
              <View className="le-field">
                <Text className="le-label">地上层数</Text>
                <Input
                  value={building.floors}
                  onInput={(e) => setBuilding((p) => ({ ...p, floors: e.detail.value }))}
                  className="le-input"
                  type="number"
                  placeholder="如 18"
                />
              </View>
              <View className="le-field">
                <Text className="le-label">每单元梯数</Text>
                <Input
                  value={building.elevators}
                  onInput={(e) => setBuilding((p) => ({ ...p, elevators: e.detail.value }))}
                  className="le-input"
                  type="number"
                  placeholder="如 2"
                />
              </View>
              <View className="le-field">
                <Text className="le-label">每层户数</Text>
                <Input
                  value={building.homesPerFloor}
                  onInput={(e) => setBuilding((p) => ({ ...p, homesPerFloor: e.detail.value }))}
                  className="le-input"
                  type="number"
                  placeholder="如 2"
                />
              </View>
            </View>
          ) : active === "room" ? (
            <>
              <View className="le-grid-2">
                <View className="le-field">
                  <Text className="le-label">楼栋编号 *</Text>
                  <Input
                    value={room.buildingCode}
                    onInput={(e) => setRoom((p) => ({ ...p, buildingCode: e.detail.value }))}
                    className="le-input"
                    maxlength={60}
                    placeholder="如 1#"
                  />
                </View>
                <View className="le-field">
                  <Text className="le-label">单元号</Text>
                  <Input
                    value={room.unitNo}
                    onInput={(e) => setRoom((p) => ({ ...p, unitNo: e.detail.value }))}
                    className="le-input"
                    maxlength={32}
                    placeholder="如 1"
                  />
                </View>
              </View>
              {names.length > 0 && (
                <Picker
                  mode="selector"
                  range={names}
                  value={Math.max(0, names.indexOf(room.buildingCode))}
                  onChange={(e) => setRoom((p) => ({ ...p, buildingCode: names[Number(e.detail.value)] }))}
                >
                  <View className="le-picker-bar">
                    <Text>从已登记楼栋快速选择</Text>
                    <Text className="le-arrow">›</Text>
                  </View>
                </Picker>
              )}
              <View className="le-grid-2">
                <View className="le-field">
                  <Text className="le-label">房号 *</Text>
                  <Input
                    value={room.roomNo}
                    onInput={(e) => setRoom((p) => ({ ...p, roomNo: e.detail.value }))}
                    className="le-input"
                    maxlength={32}
                    placeholder="如 1602"
                  />
                </View>
                <View className="le-field">
                  <Text className="le-label">总价(元) *</Text>
                  <Input
                    value={room.totalPrice}
                    onInput={(e) => setRoom((p) => ({ ...p, totalPrice: e.detail.value }))}
                    className="le-input"
                    type="digit"
                    placeholder="如 12800000"
                  />
                </View>
                <View className="le-field">
                  <Text className="le-label">面积(㎡)</Text>
                  <Input
                    value={room.areaSqm}
                    onInput={(e) => setRoom((p) => ({ ...p, areaSqm: e.detail.value }))}
                    className="le-input"
                    type="digit"
                    placeholder="如 136"
                  />
                </View>
                <View className="le-field">
                  <Text className="le-label">所在楼层</Text>
                  <Input
                    value={room.floorNo}
                    onInput={(e) => setRoom((p) => ({ ...p, floorNo: e.detail.value }))}
                    className="le-input"
                    type="number"
                    placeholder="如 16"
                  />
                </View>
              </View>
              <View className="le-field">
                <Text className="le-label">户型描述</Text>
                <Input
                  value={room.layoutText}
                  onInput={(e) => setRoom((p) => ({ ...p, layoutText: e.detail.value }))}
                  className="le-input"
                  maxlength={60}
                  placeholder="如 4室2厅2卫"
                />
              </View>
              <Picker
                mode="selector"
                range={PRODUCTS.map((p) => roomTypes[p])}
                value={Math.max(0, PRODUCTS.indexOf(room.productType))}
                onChange={(e) => setRoom((p) => ({ ...p, productType: PRODUCTS[Number(e.detail.value)] }))}
              >
                <View className="le-picker-bar">
                  <Text>物业类型：{roomTypes[room.productType]}</Text>
                  <Text className="le-arrow">›</Text>
                </View>
              </Picker>
            </>
          ) : (
            <>
              {busy && !source && <Text className="le-hint">正在读取项目沙盘配置…</Text>}
              {source && (
                <ReMobileModelEditor value={model} buildings={source.dossier?.buildings} onChange={setModel} />
              )}
            </>
          )}

          {problem && <Text className="le-error">{problem}</Text>}
          <View className="le-footer">
            <Button className="le-btn cancel" disabled={busy} onClick={() => setActive(undefined)}>
              取消
            </Button>
            <Button
              className="le-btn primary"
              disabled={busy || (active === "model" && !model)}
              onClick={() => void save()}
            >
              {active === "building" ? "保存楼栋" : active === "room" ? "保存房号" : "保存沙盘"}
            </Button>
          </View>
        </View>
      )}
    </View>
  );
}

export default ReProjectLedgerEntry;
