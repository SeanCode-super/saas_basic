import { useEffect, useMemo, useRef, useState } from "react";
import { Button, ScrollView, Text, View } from "@tarojs/components";
import {
  dossierFloorCounts,
  modelWithDossierFloors,
  type BuildingProfile,
  type Sandtable
} from "../../../../shared/real-estate/project";
import { createSandtableViewer } from "../../../../shared/real-estate/sandtable-viewer";
import "./batch-b.scss";

export interface ReMobileModelProps {
  compact?: boolean;
  model: Sandtable;
  buildings?: BuildingProfile[];
  onBuilding?: (buildingCode: string) => void;
  onSelect?: (key: string) => void;
}

let nextViewerId = 0;

export default function ReMobileModel({
  compact,
  model,
  buildings = [],
  onBuilding,
  onSelect
}: ReMobileModelProps) {
  const hostIdRef = useRef(`estate-model-stage-${++nextViewerId}`);
  const viewerRef = useRef<ReturnType<typeof createSandtableViewer> | null>(null);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [weappScale, setWeappScale] = useState(1);

  const floorCounts = useMemo(() => dossierFloorCounts(buildings), [buildings]);
  const viewModel = useMemo(() => modelWithDossierFloors(model, floorCounts), [model, floorCounts]);
  const selectedNode = useMemo(() => model.nodes.find((n) => n.key === selected), [model.nodes, selected]);
  const registeredFloors = useMemo(() => {
    if (!selectedNode?.verified || !selectedNode.buildingCode) return undefined;
    return floorCounts.get(selectedNode.buildingCode.trim());
  }, [selectedNode, floorCounts]);

  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  function pick(key: string) {
    setSelected(key);
    onSelectRef.current?.(key);
  }

  // Mount WebGL/2D sandtable viewer on H5
  useEffect(() => {
    if (process.env.TARO_ENV === "weapp" || typeof document === "undefined") return;
    let rafId = 0;
    let attempts = 0;
    let canvas: HTMLCanvasElement | null = null;

    const mountViewer = () => {
      const host = document.getElementById(hostIdRef.current);
      if (!host) {
        if (attempts < 24) {
          attempts++;
          rafId = requestAnimationFrame(mountViewer);
        } else {
          setError("无法显示楼栋，请重新打开三维沙盘");
        }
        return;
      }
      canvas = document.createElement("canvas");
      canvas.style.cssText = "width:100%;height:100%;display:block;touch-action:none";
      canvas.setAttribute("aria-label", "可拖动和缩放的三维楼栋模型");
      host.appendChild(canvas);
      try {
        viewerRef.current = createSandtableViewer(canvas, (node) => pick(node.key));
        viewerRef.current.update(viewModel, selected);
        setError("");
      } catch (e: any) {
        canvas.remove();
        setError(e?.message || "此设备无法绘制三维沙盘");
      }
    };

    mountViewer();
    return () => {
      cancelAnimationFrame(rafId);
      viewerRef.current?.destroy();
      viewerRef.current = null;
      canvas?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (process.env.TARO_ENV === "weapp") return;
    viewerRef.current?.update(viewModel, selected);
  }, [viewModel, selected]);

  function command(label: string) {
    if (process.env.TARO_ENV === "weapp") {
      if (label === "放大") setWeappScale((s) => Math.min(1.8, Number((s * 1.15).toFixed(2))));
      else if (label === "缩小") setWeappScale((s) => Math.max(0.7, Number((s / 1.15).toFixed(2))));
      else if (label === "复位") setWeappScale(1);
      return;
    }
    viewerRef.current?.camera(label);
  }

  return (
    <View className={`mobile-model${compact ? " compact" : ""}`}>
      <View className="model-stage-wrap">
        <View id={hostIdRef.current} className="model-host">
          {process.env.TARO_ENV === "weapp" && (
            <View className="model-weapp-stage" style={{ transform: `scale(${weappScale})` }}>
              <View className="model-weapp-grid" />
              {viewModel.nodes.map((n, i) => (
                <View
                  key={n.key}
                  className={`model-weapp-node${n.verified ? " verified" : ""}${selected === n.key ? " active" : ""}`}
                  style={{ left: `${n.x * 100}%`, top: `${n.z * 100}%` }}
                  onClick={() => pick(n.key)}
                >
                  <Text>{n.buildingCode || `楼栋${i + 1}`}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
        <View className="model-tools">
          {["复位", "俯视", "左转", "右转", "放大", "缩小"].map((label) => (
            <Button key={label} className="mt-btn" onClick={() => command(label)}>
              {label}
            </Button>
          ))}
        </View>
      </View>

      {error && <Text className="model-err">{error}</Text>}

      {model.nodes.length > 0 && (
        <View className="model-bld-bar">
          <Text className="model-sec-label">选择楼栋定位（点击联动 3D 模型）</Text>
          <ScrollView scrollX className="model-chips-scroll" showScrollbar={false}>
            <View className="model-chips">
              {model.nodes.map((n, i) => (
                <Button
                  key={n.key}
                  className={`model-chip${selected === n.key ? " active" : ""}`}
                  onClick={() => pick(n.key)}
                >
                  {n.buildingCode || `楼栋 ${i + 1}`}
                </Button>
              ))}
            </View>
          </ScrollView>
        </View>
      )}

      {selectedNode && (
        <View className="model-info-card">
          <View className="model-info-top">
            <Text className="model-info-name">{selectedNode.buildingCode || "已选楼栋"}</Text>
            <Text className={`model-info-badge${selectedNode.verified ? " ok" : ""}`}>
              {selectedNode.verified ? "楼号已核对" : "楼号待核"}
            </Text>
          </View>
          <Text className="model-info-meta">
            {registeredFloors
              ? `地上 ${registeredFloors} 层（楼栋档案）`
              : selectedNode.floors
                ? `地上 ${selectedNode.floors} 层（沙盘标注）`
                : "楼高示意"}
          </Text>
          {selectedNode.verified && selectedNode.buildingCode && (
            <Button className="view-rooms" onClick={() => onBuilding?.(selectedNode.buildingCode!)}>
              查看 {selectedNode.buildingCode} 在售房号 →
            </Button>
          )}
        </View>
      )}
    </View>
  );
}
