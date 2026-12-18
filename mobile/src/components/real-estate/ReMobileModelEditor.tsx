import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Image, Input, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { request, uploadFile } from "@/services/request";
import {
  addModelNode,
  dossierFloorCounts,
  type BuildingProfile,
  type ModelNode,
  type Sandtable
} from "../../../../shared/real-estate/project";
import ReMobileModel from "./ReMobileModel";
import "./batch-b.scss";

export interface ReMobileModelEditorProps {
  value: Sandtable | null;
  buildings?: BuildingProfile[];
  onChange: (v: Sandtable) => void;
}

const GEOM_LABELS: Record<"x" | "z" | "width" | "depth" | "angle", string> = {
  x: "水平位置（%）",
  z: "纵向位置（%）",
  width: "楼宽（%）",
  depth: "进深（%）",
  angle: "方向（度）"
};

const GEOM_KEYS: Array<"x" | "z" | "width" | "depth" | "angle"> = ["x", "z", "width", "depth", "angle"];

export default function ReMobileModelEditor({ value, buildings, onChange }: ReMobileModelEditorProps) {
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState("");
  const [selected, setSelected] = useState("");
  const [issue, setIssue] = useState("");
  const [referenceMode, setReferenceMode] = useState(false);
  const requestNoRef = useRef(0);

  const current = useMemo(() => value?.nodes.find((n) => n.key === selected), [value, selected]);
  const registeredFloors = useMemo(
    () =>
      current?.verified && current.buildingCode
        ? dossierFloorCounts(buildings).get(current.buildingCode.trim())
        : undefined,
    [current, buildings]
  );

  useEffect(() => {
    const id = value?.assetId;
    const seq = ++requestNoRef.current;
    setPhoto("");
    if (!id) return;
    request<string>({ url: "/api/real-estate/project-images/" + id + "/reference" })
      .then((res) => {
        if (seq === requestNoRef.current) setPhoto(res);
      })
      .catch((e: any) => {
        if (seq === requestNoRef.current) setIssue(e?.message || "读取参考图失败");
      });
  }, [value?.assetId]);

  function choose() {
    Taro.chooseImage({
      count: 1,
      sizeType: ["original"],
      success: async (result) => {
        setBusy(true);
        setIssue("");
        try {
          const draft = await uploadFile<Sandtable>({
            url: "/api/real-estate/project-images",
            filePath: result.tempFilePaths[0],
            name: "file"
          });
          onChange(draft);
          setReferenceMode(!draft.nodes.length);
          setSelected("");
        } catch (e: any) {
          setIssue(e?.message || "图片上传失败");
        } finally {
          setBusy(false);
        }
      }
    });
  }

  function updateNodes(next: ModelNode[]) {
    if (value) onChange({ ...value, nodes: next });
  }

  function change(patch: Partial<ModelNode>) {
    if (!value) return;
    updateNodes(value.nodes.map((n) => (n.key === selected ? { ...n, ...patch } : n)));
  }

  function mark(event: any) {
    if (!value) return;
    Taro.createSelectorQuery()
      .select(".plan-reference")
      .boundingClientRect((rect: any) => {
        if (!rect || !rect.width) return;
        const point = event?.changedTouches?.[0] || event?.detail || event;
        const clientX = Number(point?.clientX ?? point?.x ?? 0);
        const clientY = Number(point?.clientY ?? point?.y ?? 0);
        const x = (clientX - rect.left) / rect.width;
        const z = (clientY - rect.top) / rect.height;
        if (!(x >= 0 && x <= 1 && z >= 0 && z <= 1)) return;
        const n = addModelNode(value.nodes, x, z);
        updateNodes([...value.nodes, n]);
        setSelected(n.key);
      })
      .exec();
  }

  return (
    <View className="model-editor">
      <Button className="model-editor-btn" loading={busy} disabled={busy} onClick={choose}>
        {value ? "更换楼盘参考图" : "上传图片创建三维沙盘"}
      </Button>
      {issue && <Text className="model-editor-err">{issue}</Text>}

      {value && (
        <>
          <Button size="mini" className="model-editor-btn" onClick={() => setReferenceMode(!referenceMode)}>
            {referenceMode ? "查看三维沙盘" : "对照原图、补标楼栋"}
          </Button>

          {referenceMode && photo ? (
            <View className="plan-reference" onClick={mark}>
              <Image src={photo} mode="widthFix" className="plan-reference-img" />
              {value.nodes.map((n) => (
                <Button
                  key={n.key}
                  className={`plan-dot${selected === n.key ? " selected" : ""}`}
                  style={{ left: `${n.x * 100}%`, top: `${n.z * 100}%` }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelected(n.key);
                  }}
                >
                  {n.buildingCode || "待核"}
                </Button>
              ))}
            </View>
          ) : !referenceMode ? (
            <ReMobileModel model={value} buildings={buildings} onSelect={setSelected} />
          ) : null}

          <Text className="model-editor-note">
            已标 {value.nodes.length} 处。照片中不可见的立面和未经测量的尺寸为示意。
          </Text>

          {current && (
            <>
              <View className="model-editor-row">
                <Text className="model-editor-label">楼栋编号</Text>
                <Input
                  className="model-editor-input"
                  value={current.buildingCode || ""}
                  onInput={(e) => change({ buildingCode: e.detail.value, verified: false })}
                />
              </View>
              {registeredFloors ? (
                <Text className="model-editor-note">地上 {registeredFloors} 层，随楼栋档案更新</Text>
              ) : (
                <View className="model-editor-row">
                  <Text className="model-editor-label">地上层数</Text>
                  <Input
                    className="model-editor-input"
                    type="number"
                    value={current.floors != null ? String(current.floors) : ""}
                    onInput={(e) =>
                      change({ floors: e.detail.value ? Number(e.detail.value) : undefined })
                    }
                  />
                </View>
              )}
              {GEOM_KEYS.map((key) => (
                <View key={key} className="model-editor-row">
                  <Text className="model-editor-label">{GEOM_LABELS[key]}</Text>
                  <Input
                    className="model-editor-input"
                    type="digit"
                    value={
                      key === "angle"
                        ? String(current[key])
                        : String(Number((100 * current[key]).toFixed(1)))
                    }
                    onBlur={(e) => {
                      const num = Number(e.detail.value);
                      if (Number.isFinite(num)) {
                        change({ [key]: num / (key === "angle" ? 1 : 100) });
                      }
                    }}
                  />
                </View>
              ))}
              <View className="model-editor-actions">
                <Button
                  size="mini"
                  className="model-editor-btn"
                  disabled={!current.buildingCode}
                  onClick={() => change({ verified: !current.verified })}
                >
                  {current.verified ? "已核对楼号和位置" : "确认楼号和位置"}
                </Button>
                <Button
                  size="mini"
                  className="model-editor-btn"
                  onClick={() => {
                    updateNodes(value.nodes.filter((n) => n.key !== selected));
                    setSelected("");
                  }}
                >
                  移除标记
                </Button>
              </View>
            </>
          )}
        </>
      )}
    </View>
  );
}
