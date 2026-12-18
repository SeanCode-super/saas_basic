import { useCallback, useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type MouseEvent } from "react";
import { toast } from "sonner";
import { Button, SegmentedTabs, Select } from "@saas-basics/ui";
import { prepareProjectImage, projectReferenceImage } from "../../api/real-estate";
import {
  addModelNode,
  dossierFloorCounts,
  modelWithDossierFloors,
  type BuildingProfile,
  type ModelNode,
  type Sandtable
} from "../../../../../shared/real-estate/project";
import { createSandtableViewer } from "../../../../../shared/real-estate/sandtable-viewer";
import "./real-estate-map.css";

export interface ReSandtableProps {
  value?: Sandtable | null;
  editable?: boolean;
  buildings?: BuildingProfile[];
  onChange?: (value: Sandtable) => void;
  onBuilding?: (code: string) => void;
}

const CAMERA_ACTIONS = ["复位", "俯视", "左转", "右转", "放大", "缩小"] as const;
const AXIS_LABELS: Record<"x" | "z" | "width" | "depth", string> = {
  x: "水平位置",
  z: "纵向位置",
  width: "楼宽",
  depth: "进深"
};
const AXES = ["x", "z", "width", "depth"] as const;

export function ReSandtable({ value, editable, buildings, onChange, onBuilding }: ReSandtableProps) {
  const stageRef = useRef<HTMLCanvasElement>(null);
  const chooserRef = useRef<HTMLInputElement>(null);
  const viewerRef = useRef<ReturnType<typeof createSandtableViewer> | undefined>(undefined);
  const readVersionRef = useRef(0);

  const [photo, setPhoto] = useState("");
  const [tab, setTab] = useState<"model" | "reference">("model");
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");

  const buildingListId = useId();

  const selectedNode = useMemo(() => value?.nodes.find((n) => n.key === selected), [value, selected]);
  const floorCounts = useMemo(() => dossierFloorCounts(buildings), [buildings]);
  const selectedDossierFloors = useMemo(
    () =>
      selectedNode?.verified && selectedNode.buildingCode
        ? floorCounts.get(selectedNode.buildingCode.trim())
        : undefined,
    [selectedNode, floorCounts]
  );
  const viewModel = useMemo(() => (value ? modelWithDossierFloors(value, floorCounts) : null), [value, floorCounts]);

  const viewModelRef = useRef(viewModel);
  viewModelRef.current = viewModel;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  const pick = useCallback((node: ModelNode) => {
    setSelected(node.key);
  }, []);

  // Initialize / destroy 3D WebGL/Canvas viewer when canvas/tab/assetId changes
  useEffect(() => {
    viewerRef.current?.destroy();
    viewerRef.current = undefined;
    if (!stageRef.current || !viewModelRef.current || tab !== "model") return;
    try {
      const v = createSandtableViewer(stageRef.current, pick);
      viewerRef.current = v;
      v.update(viewModelRef.current, selectedRef.current);
    } catch (e) {
      setIssue((e as Error).message);
    }
    return () => {
      viewerRef.current?.destroy();
      viewerRef.current = undefined;
    };
  }, [tab, value?.assetId, pick]);

  // Update viewer whenever viewModel or selected node changes
  useEffect(() => {
    if (viewModel && viewerRef.current) {
      viewerRef.current.update(viewModel, selected);
    }
  }, [viewModel, selected]);

  // Load reference photo when assetId changes
  useEffect(() => {
    const generation = ++readVersionRef.current;
    setPhoto("");
    setSelected("");
    setIssue("");
    const id = value?.assetId;
    if (!id) return;
    void (async () => {
      try {
        const res = await projectReferenceImage(id);
        if (generation === readVersionRef.current) setPhoto(res);
      } catch (e) {
        if (generation === readVersionRef.current) setIssue((e as Error).message || "原图读取失败");
      }
    })();
    return () => {
      readVersionRef.current++;
    };
  }, [value?.assetId]);

  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      toast.warning("图片最大 12 MB");
      return;
    }
    setBusy(true);
    setIssue("");
    try {
      const next = await prepareProjectImage(file);
      onChange?.(next);
      setTab(next.nodes.length ? "model" : "reference");
      toast.success(
        next.nodes.length ? "已生成沙盘草稿，请对照原图核对楼栋" : "图片已保存，请在参考图上点选楼栋位置"
      );
    } catch (err) {
      setIssue((err as Error).message || "图片上传失败");
    } finally {
      setBusy(false);
    }
  };

  const updateNodes = (nodes: ModelNode[]) => {
    if (value) onChange?.({ ...value, nodes });
  };

  const change = (field: keyof ModelNode, val: unknown) => {
    if (!editable || !selectedNode || !value) return;
    updateNodes(
      value.nodes.map((n) =>
        n.key === selected ? { ...n, [field]: val, ...(field === "buildingCode" ? { verified: false } : {}) } : n
      )
    );
  };

  const addAt = (e: MouseEvent<HTMLDivElement>) => {
    if (!editable || !value) return;
    const box = e.currentTarget.getBoundingClientRect();
    const node = addModelNode(value.nodes, (e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
    updateNodes([...value.nodes, node]);
    setSelected(node.key);
  };

  const removeNode = () => {
    if (!value) return;
    updateNodes(value.nodes.filter((n) => n.key !== selected));
    setSelected("");
  };

  return (
    <section
      className="re-sandtable re-map-theme grid gap-3"
      aria-label="项目三维沙盘"
      style={
        {
          "--estate-model-label-border": "var(--sb-border-strong)",
          "--estate-model-label-text": "var(--sb-text-primary)",
          "--estate-model-label-bg": "var(--sb-stage-bg)",
          "--estate-model-label-active": "var(--sb-primary-color)",
          "--estate-model-label-on-active": "var(--sb-on-primary)"
        } as React.CSSProperties
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        {value && (
          <SegmentedTabs
            size="sm"
            value={tab}
            onChange={setTab}
            options={[
              { value: "model", label: "三维沙盘" },
              { value: "reference", label: "参考图" }
            ]}
          />
        )}
        {editable && (
          <>
            <input ref={chooserRef} type="file" accept="image/jpeg,image/png" hidden onChange={upload} />
            <Button variant="outline" size="sm" loading={busy} onClick={() => chooserRef.current?.click()}>
              {value ? "更换参考图" : "上传楼盘图片"}
            </Button>
          </>
        )}
      </div>

      {issue && (
        <p role="alert" className="m-0 text-xs text-danger">
          {issue}
        </p>
      )}

      {!value ? (
        <p className="m-0 text-xs text-fg-muted">
          {editable
            ? "上传总平面图或有楼栋标记的鸟瞰图，可生成可旋转的楼栋草模。支持 JPG、PNG。"
            : "本项目尚未上传沙盘，可从楼栋销控表查看在售房号。"}
        </p>
      ) : (
        <>
          {editable && (
            <p className="m-0 text-xs text-fg-muted">
              先核对楼栋位置、楼号和层数。照片中不可见的立面与未经测量的尺寸按示意展示。
            </p>
          )}

          {tab === "model" ? (
            <div>
              <div className="relative">
                <canvas
                  ref={stageRef}
                  className="sand-canvas block w-full mb-2.5 rounded-md bg-surface-subtle touch-none cursor-grab"
                  style={{ height: "clamp(270px, 42vh, 520px)" }}
                  aria-label="可拖动旋转、双指缩放的三维楼栋模型"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {CAMERA_ACTIONS.map((action) => (
                  <Button
                    key={action}
                    variant="outline"
                    size="xs"
                    onClick={() => viewerRef.current?.camera(action)}
                  >
                    {action}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            <div>
              {editable && (
                <p className="mb-2 text-xs text-fg-muted">点击已有标记可修改楼栋，点击图片空白处可添加楼栋。</p>
              )}
              {photo && (
                <div className="relative max-w-[960px] leading-none" onClick={addAt}>
                  <img src={photo} alt="此项目上传的楼盘参考图" className="w-full rounded-md" />
                  {value.nodes.map((node) => {
                    const isPressed = selected === node.key;
                    return (
                      <button
                        key={node.key}
                        type="button"
                        aria-pressed={isPressed}
                        onClick={(e) => {
                          e.stopPropagation();
                          pick(node);
                        }}
                        style={{ left: `${node.x * 100}%`, top: `${node.z * 100}%` }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 rounded border px-1.5 py-0.5 text-xs font-medium cursor-pointer transition-colors ${
                          isPressed
                            ? "border-brand bg-brand text-brand-fg"
                            : "border-line-strong bg-surface text-fg hover:border-brand"
                        }`}
                      >
                        {node.buildingCode || "待核"}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {!value.nodes.length ? (
            <p className="m-0 text-xs text-fg-muted">尚无楼栋标注。</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-[170px]">
                <Select
                  size="sm"
                  value={selected || "__NONE__"}
                  onValueChange={(v) => setSelected(v === "__NONE__" ? "" : v)}
                  placeholder="选择楼栋"
                  options={[
                    { value: "__NONE__", label: "选择楼栋" },
                    ...value.nodes.map((n, i) => ({
                      value: n.key,
                      label: n.buildingCode || `待核位置 ${i + 1}`
                    }))
                  ]}
                />
              </div>
              {selectedNode?.verified && !editable && selectedNode.buildingCode && (
                <Button variant="outline" size="sm" onClick={() => onBuilding?.(selectedNode.buildingCode!)}>
                  查看该栋在售房号
                </Button>
              )}
              {selectedNode && !editable && (
                <span className="text-xs text-fg-secondary">
                  {selectedNode.verified ? "楼栋已核对" : "楼号待核"} ·{" "}
                  {selectedDossierFloors
                    ? `地上 ${selectedDossierFloors} 层（楼栋档案）`
                    : selectedNode.floors
                      ? `地上 ${selectedNode.floors} 层（沙盘标注）`
                      : "楼高示意"}
                </span>
              )}
            </div>
          )}

          {editable && selectedNode && (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(155px,1fr))] gap-3 text-xs">
              <label className="grid gap-1.5">
                <span className="text-fg-secondary">楼栋编号</span>
                <input
                  list={buildingListId}
                  value={selectedNode.buildingCode || ""}
                  placeholder="填写或选择楼号，如 17栋"
                  maxLength={64}
                  onChange={(e) => change("buildingCode", e.target.value)}
                  className="h-8 rounded-md border border-line bg-surface px-2.5 text-xs text-fg focus:border-brand focus:outline-none"
                />
                <datalist id={buildingListId}>
                  {Array.from(floorCounts.keys()).map((code) => (
                    <option key={code} value={code} />
                  ))}
                </datalist>
              </label>

              {selectedDossierFloors ? (
                <label className="grid gap-1.5">
                  <span className="text-fg-secondary">地上层数</span>
                  <span className="text-fg-muted">{selectedDossierFloors} 层，随楼栋档案更新</span>
                </label>
              ) : (
                <label className="grid gap-1.5">
                  <span className="text-fg-secondary">地上层数</span>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={selectedNode.floors ?? ""}
                    onChange={(e) => change("floors", e.target.value === "" ? undefined : Number(e.target.value))}
                    className="h-8 rounded-md border border-line bg-surface px-2.5 text-xs text-fg focus:border-brand focus:outline-none"
                  />
                </label>
              )}

              <label className="grid gap-1.5">
                <span className="text-fg-secondary">方向（度）</span>
                <input
                  type="number"
                  min={-180}
                  max={180}
                  step={5}
                  value={selectedNode.angle ?? 0}
                  onChange={(e) => change("angle", Number(e.target.value) || 0)}
                  className="h-8 rounded-md border border-line bg-surface px-2.5 text-xs text-fg focus:border-brand focus:outline-none"
                />
              </label>

              {AXES.map((axis) => (
                <label key={axis} className="grid gap-1.5">
                  <span className="text-fg-secondary">{AXIS_LABELS[axis]}（图幅百分比）</span>
                  <input
                    type="number"
                    min={axis === "x" || axis === "z" ? 0 : 0.2}
                    max={100}
                    step={0.5}
                    value={Math.round(selectedNode[axis] * 1000) / 10}
                    onChange={(e) => change(axis, Number(e.target.value) / 100)}
                    className="h-8 rounded-md border border-line bg-surface px-2.5 text-xs text-fg focus:border-brand focus:outline-none"
                  />
                </label>
              ))}

              <label className="flex items-center gap-2 self-end pb-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={Boolean(selectedNode.verified)}
                  disabled={!selectedNode.buildingCode}
                  onChange={(e) => change("verified", e.target.checked)}
                  className="h-4 w-4 accent-brand"
                />
                <span className="text-fg">楼号和位置已核对</span>
              </label>

              <div className="flex items-end">
                <Button variant="dangerOutline" size="xs" onClick={removeNode}>
                  移除此标记
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default ReSandtable;
