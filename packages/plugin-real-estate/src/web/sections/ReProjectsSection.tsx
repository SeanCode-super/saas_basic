import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, ImagePlus, Layers, Plus, Sparkles, Trash2 } from "lucide-react";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  EmptyState,
  Input,
  ModalDialog,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Textarea,
  cn
} from "@saas-basics/ui";
import {
  aiParseFloorPlanImage,
  createProjectFloorPlan,
  deleteProjectFloorPlan,
  listProjectFloorPlans,
  listReOpportunities,
  listReProjects,
  listReProjectUnits,
  matchReAiUnits,
  uploadFloorPlanImage,
  type ProjectFloorPlanItem
} from "../../api";

const UNIT_STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  AVAILABLE: { label: "在售", cls: "border-emerald-300 bg-emerald-50 text-emerald-700" },
  HELD: { label: "已锁房", cls: "border-amber-300 bg-amber-50 text-amber-700" },
  SUBSCRIBED: { label: "已认购", cls: "border-sky-300 bg-sky-50 text-sky-700" },
  SIGNED: { label: "已签约", cls: "border-rose-300 bg-rose-50 text-rose-700" }
};

export function ReProjectsSection({ initialSubTab = "floorplans" }: { initialSubTab?: "floorplans" | "units" | "match" }) {
  const qc = useQueryClient();
  const [subTab, setSubTab] = useState<"floorplans" | "units" | "match">(initialSubTab);
  const [selectedProjectId, setSelectedProjectId] = useState<number>(0);
  const [selectedOppId, setSelectedOppId] = useState<number>(0);
  const [matchRows, setMatchRows] = useState<Array<{ unitId?: number; projectName?: string; unitLabel?: string; score?: number; reason?: string; totalPrice?: number }>>([]);

  const [fpModalOpen, setFpModalOpen] = useState(false);
  const [fpForm, setFpForm] = useState({
    layoutCode: "",
    layoutName: "",
    roomStructure: "3室2厅2卫",
    bedrooms: 3,
    areaSqm: 118,
    orientation: "南北通透",
    aiPitchScript: ""
  });

  const projectsQ = useQuery({ queryKey: ["re", "projects"], queryFn: () => listReProjects(true) });
  const projects = useMemo(() => projectsQ.data ?? [], [projectsQ.data]);

  useEffect(() => {
    if (!selectedProjectId && projects.length > 0) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId]
  );

  const unitsQ = useQuery({
    queryKey: ["re", "project-units", selectedProjectId],
    queryFn: () => listReProjectUnits(selectedProjectId),
    enabled: Boolean(selectedProjectId)
  });

  const floorPlansQ = useQuery({
    queryKey: ["re", "floor-plans", selectedProjectId],
    queryFn: () => listProjectFloorPlans(selectedProjectId),
    enabled: Boolean(selectedProjectId)
  });

  const oppsQ = useQuery({
    queryKey: ["re", "opportunities"],
    queryFn: () => listReOpportunities(),
    enabled: subTab === "match"
  });

  const createFpMut = useMutation({
    mutationFn: () => createProjectFloorPlan(selectedProjectId, fpForm),
    onSuccess: () => {
      toast.success("户型图档案已保存");
      setFpModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["re", "floor-plans", selectedProjectId] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存户型失败"))
  });

  const deleteFpMut = useMutation({
    mutationFn: (id: number) => deleteProjectFloorPlan(selectedProjectId, id),
    onSuccess: () => {
      toast.success("户型图已删除");
      void qc.invalidateQueries({ queryKey: ["re", "floor-plans", selectedProjectId] });
    }
  });

  const uploadFpImgMut = useMutation({
    mutationFn: ({ id, file }: { id: number; file: File }) => uploadFloorPlanImage(selectedProjectId, id, file),
    onSuccess: () => {
      toast.success("户型高清图已上传更新");
      void qc.invalidateQueries({ queryKey: ["re", "floor-plans", selectedProjectId] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "上传户型图失败"))
  });

  const aiParseFpMut = useMutation({
    mutationFn: (file: File) => aiParseFloorPlanImage(selectedProjectId, file),
    onSuccess: (parsed) => {
      setFpForm({
        layoutCode: parsed.layoutCode || "A1",
        layoutName: parsed.layoutName || "AI 识别主力户型",
        roomStructure: parsed.roomStructure || "3室2厅2卫",
        bedrooms: parsed.bedrooms || 3,
        areaSqm: parsed.areaSqm || 115,
        orientation: parsed.orientation || "南北通透",
        aiPitchScript: parsed.aiPitchScript || ""
      });
      setFpModalOpen(true);
      toast.success(`AI 视觉已自动解析户型参数 (${parsed.modelUsed})`);
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "AI 识别户型失败"))
  });

  const matchMut = useMutation({
    mutationFn: () =>
      matchReAiUnits({
        opportunityId: selectedOppId || oppsQ.data?.[0]?.id || 1
      }),
    onSuccess: (res: unknown) => {
      const arr = Array.isArray(res) ? res : [];
      setMatchRows(arr as typeof matchRows);
      toast.success(`AI 智能选房完成：命中 ${arr.length} 套高契合度房源`);
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "AI 选房匹配失败"))
  });

  const fallbackSvg = (fp: ProjectFloorPlanItem) => {
    if (fp.imageUrl) return fp.imageUrl;
    if (fp.bedrooms >= 5) return "/floor-plans/layout-5r2h4b.svg";
    if (fp.bedrooms === 4) return "/floor-plans/layout-4r2h2b.svg";
    if (fp.bedrooms === 2) return "/floor-plans/layout-2r2h1b.svg";
    return "/floor-plans/layout-3r2h2b.svg";
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)] items-start">
      {/* Left On-Sale Projects Selector */}
      <SurfaceCard padding="sm" className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5 px-1 text-[13px] font-semibold text-fg">
          <Building2 className="h-4 w-4 text-brand" />
          在售项目楼盘 ({projects.length})
        </div>
        <div className="flex max-h-[580px] flex-col gap-1.5 overflow-y-auto">
          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedProjectId(p.id)}
              className={cn(
                "flex flex-col gap-0.5 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer",
                p.id === selectedProjectId
                  ? "border-brand-border bg-brand-soft"
                  : "border-transparent hover:bg-surface-subtle"
              )}
            >
              <span className="truncate text-xs font-semibold text-fg">{p.projectName}</span>
              <span className="truncate text-[11px] text-fg-muted">
                {p.city} {p.district || ""} · {p.projectCode}
              </span>
            </button>
          ))}
        </div>
      </SurfaceCard>

      {/* Right Project Stage */}
      <div className="flex flex-col gap-4 min-w-0">
        <SurfaceCard padding="sm" className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold text-fg">{activeProject?.projectName || "请选择在售项目"}</div>
            <div className="text-xs text-fg-muted">
              {activeProject?.address || activeProject?.salesOfficeAddress || "实时销控与户型档案中心"}
            </div>
          </div>
          <SegmentedTabs
            value={subTab}
            onChange={setSubTab}
            options={[
              { value: "floorplans", label: "户型图库与维护", badge: floorPlansQ.data?.length ?? 0 },
              { value: "units", label: "楼栋销控矩阵", badge: unitsQ.data?.length ?? 0 },
              { value: "match", label: "AI 好房匹配" }
            ]}
          />
        </SurfaceCard>

        {subTab === "floorplans" && (
          <SurfaceCard className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-fg">
                <Layers className="h-4 w-4 text-brand" />
                项目标准户型画廊（支持图档上传与 AI 识图建档）
              </div>
              <div className="flex items-center gap-1.5">
                <label className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-brand-border bg-brand-soft px-2.5 text-xs font-medium text-brand-text hover:bg-brand/15">
                  <Sparkles className="h-3.5 w-3.5" />
                  {aiParseFpMut.isPending ? "AI 识图中..." : "AI 识图建户型"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) aiParseFpMut.mutate(f);
                      e.target.value = "";
                    }}
                  />
                </label>
                <Button variant="primary" size="xs" onClick={() => setFpModalOpen(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  新增户型
                </Button>
              </div>
            </div>

            {(floorPlansQ.data ?? []).length === 0 ? (
              <EmptyState title="当前楼盘暂无户型图" description="可点击右上角「新增户型」或「AI 识图建户型」一键维护" />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {(floorPlansQ.data ?? []).map((fp) => (
                  <div key={fp.id} className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface-subtle">
                    <div className="relative flex h-44 items-center justify-center bg-white p-3">
                      <img
                        src={fallbackSvg(fp)}
                        alt={fp.layoutName}
                        className="max-h-full max-w-full object-contain"
                      />
                      {fp.isMainLayout && (
                        <span className="absolute left-2.5 top-2.5">
                          <StatusBadge tone="primary">主力户型</StatusBadge>
                        </span>
                      )}
                    </div>
                    <div className="flex flex-col gap-2 p-3.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-fg">{fp.layoutName} ({fp.layoutCode})</span>
                        <StatusBadge tone="success">可售 {fp.availableUnitCount}/{fp.totalUnitCount} 套</StatusBadge>
                      </div>
                      <div className="text-fg-secondary">
                        {fp.roomStructure} · 建面 {fp.areaSqm ?? "-"}㎡ · {fp.orientation || "南北通透"}
                      </div>
                      {fp.aiPitchScript && (
                        <div className="line-clamp-2 rounded-lg bg-surface p-2 text-[11px] text-fg-muted">
                          话术：{fp.aiPitchScript}
                        </div>
                      )}
                      <div className="flex items-center justify-between pt-1">
                        <label className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] font-medium text-brand-text hover:underline">
                          <ImagePlus className="h-3.5 w-3.5" />
                          更换实拍/户型图
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) uploadFpImgMut.mutate({ id: fp.id, file: f });
                              e.target.value = "";
                            }}
                          />
                        </label>
                        <Button variant="ghost" size="iconSm" onClick={() => deleteFpMut.mutate(fp.id)} title="删除户型">
                          <Trash2 className="h-3.5 w-3.5 text-danger" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>
        )}

        {subTab === "units" && (
          <SurfaceCard className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {Object.entries(UNIT_STATUS_STYLE).map(([k, v]) => (
                <span key={k} className={`rounded-md border px-2 py-0.5 font-medium ${v.cls}`}>
                  {v.label}
                </span>
              ))}
            </div>
            {(unitsQ.data ?? []).length === 0 ? (
              <EmptyState title="当前楼盘暂无房源销控明细" />
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                {(unitsQ.data ?? []).slice(0, 60).map((u) => {
                  const st = UNIT_STATUS_STYLE[u.unitStatus] ?? UNIT_STATUS_STYLE.AVAILABLE;
                  return (
                    <div key={u.id} className={`flex flex-col gap-1 rounded-xl border p-2.5 text-xs ${st.cls}`}>
                      <div className="flex items-center justify-between font-semibold">
                        <span>{u.buildingCode}-{u.unitLabel}</span>
                        <span>{st.label}</span>
                      </div>
                      <div className="text-[11px] opacity-85">
                        {u.layoutText || u.productType} · {u.areaSqm ?? "-"}㎡
                      </div>
                      <div className="tabular-nums font-bold">
                        ¥{(Number(u.totalPrice ?? 0) / 10000).toFixed(1)} 万
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SurfaceCard>
        )}

        {subTab === "match" && (
          <SurfaceCard className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Select
                className="w-72"
                value={String(selectedOppId || oppsQ.data?.[0]?.id || "")}
                onValueChange={(v) => setSelectedOppId(Number(v))}
                options={(oppsQ.data ?? []).map((o) => ({
                  value: String(o.id),
                  label: `${o.primaryCustomerName || o.title} (${o.opportunityCode})`
                }))}
                placeholder="选择目标购房客户"
              />
              <Button variant="primary" size="md" loading={matchMut.isPending} onClick={() => matchMut.mutate()}>
                <Sparkles className="h-3.5 w-3.5" />
                运行 AI 智能选房匹配
              </Button>
            </div>
            {matchRows.length > 0 ? (
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {matchRows.map((m, idx) => (
                  <div key={idx} className="rounded-xl border border-line bg-surface-subtle p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-fg">{m.projectName || activeProject?.projectName} · {m.unitLabel || `#${m.unitId}`}</span>
                      {m.score != null && <StatusBadge tone="success">契合 {m.score} 分</StatusBadge>}
                    </div>
                    <div className="mt-1 text-fg-secondary">{m.reason || "符合家庭预算、户型与区位偏好"}</div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="选择客户并运行 AI 好房匹配" description="自动比对预算区间、卧室需求与在售实时库存" />
            )}
          </SurfaceCard>
        )}
      </div>

      <ModalDialog
        open={fpModalOpen}
        onOpenChange={setFpModalOpen}
        title="新增标准户型档案"
        footer={
          <>
            <Button variant="outline" onClick={() => setFpModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={createFpMut.isPending} onClick={() => createFpMut.mutate()}>保存户型</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Input value={fpForm.layoutCode} onChange={(e) => setFpForm({ ...fpForm, layoutCode: e.target.value })} placeholder="户型编码如 A1" />
            <Input value={fpForm.layoutName} onChange={(e) => setFpForm({ ...fpForm, layoutName: e.target.value })} placeholder="户型名称如 雅居三房" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Input value={fpForm.roomStructure} onChange={(e) => setFpForm({ ...fpForm, roomStructure: e.target.value })} placeholder="3室2厅2卫" />
            <Input type="number" value={fpForm.areaSqm} onChange={(e) => setFpForm({ ...fpForm, areaSqm: Number(e.target.value) || 100 })} placeholder="建面㎡" />
            <Input value={fpForm.orientation} onChange={(e) => setFpForm({ ...fpForm, orientation: e.target.value })} placeholder="朝向" />
          </div>
          <Textarea rows={3} value={fpForm.aiPitchScript} onChange={(e) => setFpForm({ ...fpForm, aiPitchScript: e.target.value })} placeholder="推荐销售讲盘话术（可选）" />
        </div>
      </ModalDialog>
    </div>
  );
}
