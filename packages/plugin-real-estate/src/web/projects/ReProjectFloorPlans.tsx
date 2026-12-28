import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { ExternalLink, Film, PenTool, Sparkles, ZoomIn } from "lucide-react";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  ModalDialog,
  SegmentedTabs,
  Switch,
  Textarea
} from "@saas-basics/ui";
import {
  aiParseFloorPlanImage,
  createProjectFloorPlan,
  deleteProjectFloorPlan,
  issueFloorPlanPoster,
  listProjectFloorPlans,
  updateProjectFloorPlan,
  uploadFloorPlanImage,
  type FloorPlanSavePayload,
  type ProjectFloorPlanItem
} from "../../api/real-estate-commercial";
import { extractErrorMessage, useProjectsAuth } from "./_projectsHelpers";
import { ReSalesPosterDialog, type PosterPayload } from "./ReSalesPosterDialog";
import { ReFloorPlanAnnotator } from "./ReFloorPlanAnnotator";

export interface ReProjectFloorPlansProps {
  projectId: number;
  projectName?: string;
  canEdit?: boolean;
  compact?: boolean;
  onViewUnits?: (roomStructure: string, buildingCode?: string) => void;
}

const DEFAULT_FORM = {
  layoutCode: "",
  layoutName: "",
  roomStructure: "",
  bedrooms: undefined as number | undefined,
  areaSqm: 0,
  orientation: "",
  efficiencyRate: 0,
  balconyCount: undefined as number | undefined,
  priceMinWan: 0,
  priceMaxWan: 0,
  highlightsText: "",
  imageUrl: "",
  aiPitchScript: "",
  isMainLayout: true,
  sortOrder: 20
};

function formatWanRange(min?: number, max?: number) {
  if (!min && !max) return "一房一价";
  const f = (v: number) => {
    if (v >= 10000) {
      const w = v / 10000;
      return `${Number.isInteger(w) ? w : w.toFixed(1)}万`;
    }
    return `${v.toLocaleString("zh-CN")}元`;
  };
  if (min && max && Math.abs(min - max) > 1000) {
    return `约 ${f(min)} - ${f(max)}`;
  }
  return `约 ${f(min || max || 0)}`;
}

export function ReProjectFloorPlans(props: ReProjectFloorPlansProps) {
  return <FloorPlanWorkspace key={props.projectId} {...props} />;
}

function FloorPlanWorkspace({
  projectId,
  projectName = "",
  canEdit = false,
  compact = false,
  onViewUnits
}: ReProjectFloorPlansProps) {
  const { hasPermission } = useProjectsAuth();
  const canShare = ["query", "create", "followup"].every((action) => hasPermission(`biz_real_estate:${action}`));
  const canParse = hasPermission("biz_real_estate:unit") && hasPermission("biz_real_estate:ai");

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<ProjectFloorPlanItem[]>([]);
  const [activeFilter, setActiveFilter] = useState<string>("ALL");

  // Lightbox / interactive viewer state
  const [viewerVisible, setViewerVisible] = useState(false);
  const [activePlan, setActivePlan] = useState<ProjectFloorPlanItem | null>(null);
  const [viewerMode, setViewerMode] = useState<"view" | "annotate">("view");
  const [zoomScale, setZoomScale] = useState(1);

  // Poster dialog state
  const [posterVisible, setPosterVisible] = useState(false);
  const [posterPayload, setPosterPayload] = useState<PosterPayload | null>(null);

  // Editor dialog state
  const [editorVisible, setEditorVisible] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [aiParsing, setAiParsing] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState("");
  const pendingBlobUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({ ...DEFAULT_FORM });
  const parseVersion = useRef(0);

  const invalidateParse = useCallback(() => {
    parseVersion.current += 1;
    setAiParsing(false);
  }, []);

  const revokePendingBlobUrl = useCallback(() => {
    if (pendingBlobUrlRef.current) {
      URL.revokeObjectURL(pendingBlobUrlRef.current);
      pendingBlobUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      parseVersion.current += 1;
      revokePendingBlobUrl();
    };
  }, [revokePendingBlobUrl]);

  useEffect(() => {
    if (!editorVisible || !canParse) invalidateParse();
    if (!editorVisible) revokePendingBlobUrl();
  }, [editorVisible, canParse, invalidateParse, revokePendingBlobUrl]);

  // Delete confirm state
  const [deletingPlan, setDeletingPlan] = useState<ProjectFloorPlanItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadPlans = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const list = await listProjectFloorPlans(projectId);
      setItems(list);
      setActiveFilter("ALL");
    } catch (e) {
      toast.error(extractErrorMessage(e, "户型图加载失败"));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const filterOptions = useMemo(() => {
    const counts = new Map<number, number>();
    let mainCount = 0;
    for (const fp of items) {
      counts.set(fp.bedrooms, (counts.get(fp.bedrooms) || 0) + 1);
      if (fp.isMainLayout) mainCount++;
    }
    const opts: Array<{ key: string; label: string }> = [{ key: "ALL", label: `全部 (${items.length})` }];
    if (mainCount > 0) opts.push({ key: "MAIN", label: `主力户型 (${mainCount})` });
    Array.from(counts.keys())
      .sort((a, b) => a - b)
      .forEach((b) => opts.push({ key: `B_${b}`, label: `${b}居 (${counts.get(b)})` }));
    return opts;
  }, [items]);

  const filteredItems = useMemo(() => {
    if (activeFilter === "ALL") return items;
    if (activeFilter === "MAIN") return items.filter((i) => i.isMainLayout);
    if (activeFilter.startsWith("B_")) {
      const num = Number(activeFilter.slice(2));
      return items.filter((i) => i.bedrooms === num);
    }
    return items;
  }, [items, activeFilter]);

  const totalAvailableUnits = useMemo(
    () => items.reduce((sum, item) => sum + (item.availableUnitCount || 0), 0),
    [items]
  );

  const openViewer = (plan: ProjectFloorPlanItem, mode: "view" | "annotate" = "view") => {
    setActivePlan(plan);
    setViewerMode(mode);
    setZoomScale(1);
    setViewerVisible(true);
  };

  const adjustZoom = (delta: number) => {
    setZoomScale((prev) => Math.max(0.6, Math.min(2.4, Number((prev + delta).toFixed(2)))));
  };

  const copyPitch = async (text?: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.success("30秒讲盘话术已复制，可直接发给客户");
    } catch {
      toast.info("请手动复制讲盘话术");
    }
  };

  const posterUrl = async (plan: ProjectFloorPlanItem) => {
    const { posterToken } = await issueFloorPlanPoster(projectId, plan.id);
    return `${window.location.origin}/public/re-floor-plan/${plan.id}?posterToken=${encodeURIComponent(posterToken)}`;
  };

  const openPublicPage = async (plan: ProjectFloorPlanItem) => {
    const page = window.open("about:blank", "_blank");
    if (!page) {
      toast.error("浏览器已拦截新窗口，请允许打开品鉴页");
      return;
    }
    page.opener = null;
    try {
      page.location.replace(canShare ? await posterUrl(plan) : `/public/re-floor-plan/${plan.id}`);
    } catch (error) {
      page.close();
      toast.error(extractErrorMessage(error, "生成预约链接失败，请重试"));
    }
  };

  const openPoster = async (plan: ProjectFloorPlanItem) => {
    let shareUrl: string;
    try {
      shareUrl = await posterUrl(plan);
    } catch (error) {
      toast.error(extractErrorMessage(error, "生成预约链接失败，请重试"));
      return;
    }
    setPosterPayload({
      kind: "FLOOR_PLAN",
      projectName: projectName || plan.projectName || "精选在售楼盘",
      headline: `${plan.layoutCode} · ${plan.layoutName}`,
      imageUrl: plan.imageUrl,
      priceLabel: `参考总价 ${formatWanRange(plan.priceMin, plan.priceMax)}`,
      metrics: [
        { label: "标准居室", value: plan.roomStructure },
        { label: "参考建面", value: plan.areaSqm ? `${plan.areaSqm}㎡` : "待核实" },
        { label: "采光朝向", value: (plan.orientation || "待核实").split("·")[0].trim() },
        { label: "得房率", value: plan.efficiencyRate ? `${plan.efficiencyRate}%` : "待核实" }
      ],
      highlights: plan.highlights || [],
      pitchSummary: plan.aiPitchScript || "",
      shareUrl
    });
    setPosterVisible(true);
  };

  const openCreateEditor = () => {
    invalidateParse();
    revokePendingBlobUrl();
    setEditingId(null);
    setPendingFile(null);
    setPendingPreviewUrl("");
    setForm({
      ...DEFAULT_FORM,
      sortOrder: (items.length + 1) * 10
    });
    setEditorVisible(true);
  };

  const openEditEditor = (plan: ProjectFloorPlanItem) => {
    invalidateParse();
    revokePendingBlobUrl();
    setEditingId(plan.id);
    setPendingFile(null);
    setPendingPreviewUrl(plan.imageUrl || "");
    setForm({
      layoutCode: plan.layoutCode,
      layoutName: plan.layoutName,
      roomStructure: plan.roomStructure,
      bedrooms: plan.bedrooms,
      areaSqm: plan.areaSqm || 0,
      orientation: plan.orientation || "",
      efficiencyRate: plan.efficiencyRate || 0,
      balconyCount: plan.balconyCount,
      priceMinWan: plan.priceMin ? Number((plan.priceMin / 10000).toFixed(2)) : 0,
      priceMaxWan: plan.priceMax ? Number((plan.priceMax / 10000).toFixed(2)) : 0,
      highlightsText: (plan.highlights || []).join(", "),
      imageUrl: plan.imageUrl || "",
      aiPitchScript: plan.aiPitchScript || "",
      isMainLayout: plan.isMainLayout,
      sortOrder: plan.sortOrder || 20
    });
    setEditorVisible(true);
  };

  const onFileChange = (evt: ChangeEvent<HTMLInputElement>) => {
    const file = evt.target.files?.[0];
    if (!file) return;
    invalidateParse();
    revokePendingBlobUrl();
    const blobUrl = URL.createObjectURL(file);
    pendingBlobUrlRef.current = blobUrl;
    setPendingFile(file);
    setPendingPreviewUrl(blobUrl);
  };

  const runAiParse = async () => {
    if (!pendingFile) {
      toast.warning("请先选择一张户型图片，再点击 AI 识图提取");
      return;
    }
    if (!canParse || aiParsing || saving) return;
    const version = ++parseVersion.current;
    setAiParsing(true);
    try {
      const res = await aiParseFloorPlanImage(projectId, pendingFile);
      if (parseVersion.current !== version) return;
      setForm((prev) => {
        const draft = {
          layoutCode: res.layoutCode || prev.layoutCode,
          layoutName: res.layoutName || prev.layoutName,
          roomStructure: res.roomStructure || prev.roomStructure,
          bedrooms: res.bedrooms ?? prev.bedrooms,
          areaSqm: res.areaSqm ? Number(res.areaSqm) : prev.areaSqm,
          orientation: res.orientation || prev.orientation,
          efficiencyRate: res.efficiencyRate ? Number(res.efficiencyRate) : prev.efficiencyRate,
          balconyCount: res.balconyCount ?? prev.balconyCount,
          highlightsText: res.highlights?.length ? res.highlights.join(", ") : prev.highlightsText,
          aiPitchScript: res.aiPitchScript || prev.aiPitchScript
        };
        const updates = Object.entries(draft).filter(([key]) => {
          const field = key as keyof typeof draft;
          return prev[field] === form[field];
        });
        return { ...prev, ...Object.fromEntries(updates) };
      });
      toast.info("已保留手动修改的内容，请对照原图核实识别结果后再保存。");
    } catch (e) {
      if (parseVersion.current === version) toast.error(extractErrorMessage(e, "AI 户型识图失败"));
    } finally {
      if (parseVersion.current === version) setAiParsing(false);
    }
  };

  const saveFloorPlan = async () => {
    if (!form.layoutCode.trim() || !form.layoutName.trim() || !form.roomStructure.trim()) {
      toast.warning("请填写户型编号、营销名称与居室结构");
      return;
    }
    if (form.bedrooms == null || form.balconyCount == null ||
        ![form.bedrooms, form.balconyCount].every((n) => Number.isInteger(n) && n >= 0)) {
      toast.warning("请核对原图并填写卧室数和阳台数，无阳台请填写 0");
      return;
    }
    setSaving(true);
    try {
      const payload: FloorPlanSavePayload = {
        layoutCode: form.layoutCode.trim(),
        layoutName: form.layoutName.trim(),
        roomStructure: form.roomStructure.trim(),
        bedrooms: form.bedrooms,
        areaSqm: form.areaSqm || undefined,
        orientation: form.orientation.trim(),
        efficiencyRate: form.efficiencyRate || undefined,
        balconyCount: form.balconyCount,
        priceMin: form.priceMinWan > 0 ? Math.round(form.priceMinWan * 10000) : undefined,
        priceMax: form.priceMaxWan > 0 ? Math.round(form.priceMaxWan * 10000) : undefined,
        highlights: form.highlightsText
          .split(/[,，、\n]/)
          .map((s) => s.trim())
          .filter(Boolean),
        imageUrl: form.imageUrl.trim() || undefined,
        aiPitchScript: form.aiPitchScript.trim() || undefined,
        isMainLayout: form.isMainLayout,
        sortOrder: form.sortOrder
      };
      const saved = editingId
        ? await updateProjectFloorPlan(projectId, editingId, payload)
        : await createProjectFloorPlan(projectId, payload);

      if (pendingFile) {
        await uploadFloorPlanImage(projectId, saved.id, pendingFile);
      }
      toast.success(editingId ? "户型图已更新" : "新户型已入库");
      setEditorVisible(false);
      await loadPlans();
    } catch (e) {
      toast.error(extractErrorMessage(e, "保存失败"));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deletingPlan) return;
    setDeleting(true);
    try {
      await deleteProjectFloorPlan(projectId, deletingPlan.id);
      toast.success("已删除户型");
      setDeletingPlan(null);
      await loadPlans();
    } catch (e) {
      toast.error(extractErrorMessage(e, "删除户型失败"));
    } finally {
      setDeleting(false);
    }
  };

  const primaryItem = filteredItems[0] || items[0];

  return (
    <div className="flex flex-col gap-3">
      {/* Studio Capability Header (non-compact full workspace) */}
      {!compact && items.length > 0 && primaryItem && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-border bg-brand-soft/60 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-brand-fg">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <div className="text-[13px] font-semibold text-fg">互动讲盘与动态 GIF</div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="primary" size="xs" onClick={() => openViewer(primaryItem, "annotate")}>
              <PenTool className="h-3.5 w-3.5" />
              立即画笔讲盘
            </Button>
            {canShare && <Button variant="soft" size="xs" onClick={() => void openPoster(primaryItem)}>
              <Film className="h-3.5 w-3.5" />
              生成动态 GIF 卡
            </Button>}
            <Button variant="outline" size="xs" onClick={() => void openPublicPage(primaryItem)}>
              <ExternalLink className="h-3.5 w-3.5" />
              C端品鉴页
            </Button>
          </div>
        </div>
      )}

      {/* Top Filter & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {filterOptions.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setActiveFilter(opt.key)}
              className={`rounded-full border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                activeFilter === opt.key
                  ? "border-brand bg-brand text-brand-fg font-semibold"
                  : "border-line bg-surface text-fg-secondary hover:border-brand-border hover:text-brand-text"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-xs text-fg-muted">关联可售 {totalAvailableUnits} 套</span>
          {canEdit && (
            <Button variant="primary" size="xs" onClick={openCreateEditor}>
              + 新增户型 / AI 识图
            </Button>
          )}
        </div>
      </div>

      {loading && filteredItems.length === 0 ? (
        <div className="sb-delayed-loading py-10 text-center text-xs text-fg-muted">正在加载户型图库…</div>
      ) : filteredItems.length === 0 ? (
        <EmptyState
          title="该项目暂未录入户型图"
          action={
            canEdit ? (
              <Button variant="primary" size="sm" onClick={openCreateEditor}>
                立即录入首个户型
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div
          className={`grid gap-3.5 ${
            compact ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
          }`}
        >
          {filteredItems.map((plan) => (
            <article
              key={plan.id}
              className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface transition-shadow hover:shadow-md"
            >
              <div
                className="group relative flex h-[196px] cursor-pointer items-center justify-center bg-surface-subtle p-3"
                onClick={() => openViewer(plan)}
              >
                {plan.imageUrl ? <img
                  src={plan.imageUrl}
                  alt={plan.layoutName}
                  className="max-h-full max-w-full object-contain"
                  loading="lazy"
                /> : <span className="text-xs text-fg-muted">户型图待补录</span>}
                <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
                  <span className="rounded bg-slate-900/80 px-2 py-0.5 text-[11px] font-bold text-white">
                    {plan.layoutCode}
                  </span>
                  {plan.isMainLayout && (
                    <span className="rounded bg-brand px-2 py-0.5 text-[11px] font-semibold text-brand-fg">
                      主力推荐
                    </span>
                  )}
                </div>
                <span
                  className={`absolute right-2.5 top-2.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                    plan.availableUnitCount > 0
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-line bg-surface-subtle text-fg-muted"
                  }`}
                >
                  {plan.availableUnitCount > 0 ? `可售 ${plan.availableUnitCount} 套` : "待推/已售罄"}
                </span>
                <span className="absolute bottom-2 right-2.5 rounded bg-white/90 px-2 py-0.5 text-[11px] text-slate-600 opacity-0 transition-opacity group-hover:opacity-100">
                  点击高清放大看图
                </span>
              </div>

              <div className="flex flex-1 flex-col gap-2 p-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h4
                    className="m-0 cursor-pointer text-[15px] font-semibold text-fg hover:text-brand"
                    onClick={() => openViewer(plan)}
                  >
                    {plan.layoutName}
                  </h4>
                  <strong className="whitespace-nowrap text-sm font-bold text-danger">
                    {formatWanRange(plan.priceMin, plan.priceMax)}
                  </strong>
                </div>

                <div className="flex flex-wrap gap-1 text-xs text-fg-muted">
                  <span>{plan.roomStructure}</span>
                  {plan.areaSqm ? <span>· 约 {plan.areaSqm}㎡</span> : null}
                  {plan.orientation ? <span>· {plan.orientation}</span> : null}
                  {plan.efficiencyRate ? <span>· 得房 {plan.efficiencyRate}%</span> : null}
                </div>

                {Boolean(plan.highlights?.length) && (
                  <div className="flex flex-wrap gap-1.5">
                    {plan.highlights!.slice(0, 4).map((tag) => (
                      <span
                        key={tag}
                        className="rounded bg-surface-subtle px-2 py-0.5 text-[11.5px] text-fg-secondary"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-line-subtle pt-2">
                  <Button variant="soft" size="xs" onClick={() => openViewer(plan, "view")}>
                    高清看图与讲盘
                  </Button>
                  <Button variant="outline" size="xs" onClick={() => openViewer(plan, "annotate")}>
                    <PenTool className="h-3 w-3" />
                    画笔标注
                  </Button>
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={plan.totalUnitCount === 0}
                    onClick={() => onViewUnits?.(plan.roomStructure)}
                  >
                    看同户型房源 ({plan.availableUnitCount})
                  </Button>
                  {canShare && <Button variant="link" size="xs" onClick={() => void openPoster(plan)}>
                    <Film className="h-3 w-3" />
                    海报 / 动态GIF
                  </Button>}
                  {canEdit && (
                    <>
                      <Button variant="link" size="xs" onClick={() => openEditEditor(plan)}>
                        编辑
                      </Button>
                      <Button
                        variant="link"
                        size="xs"
                        className="text-danger"
                        onClick={() => setDeletingPlan(plan)}
                      >
                        删除
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Interactive High-Res Floor Plan Lightbox & Pitch Studio */}
      <ModalDialog
        open={viewerVisible}
        onOpenChange={setViewerVisible}
        maxWidth="980px"
        title={
          activePlan
            ? `${projectName || activePlan.projectName || ""} · ${activePlan.layoutCode} ${activePlan.layoutName}`
            : "户型图鉴赏"
        }
      >
        {activePlan && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.35fr_1fr] items-start">
            <div className="overflow-hidden rounded-xl border border-line bg-surface-subtle">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2 text-xs text-fg-muted">
                <span>缩放 {Math.round(zoomScale * 100)}%</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <SegmentedTabs
                    size="sm"
                    value={viewerMode}
                    onChange={setViewerMode}
                    options={[
                      {
                        value: "view",
                        label: (
                          <span className="inline-flex items-center gap-1">
                            <ZoomIn className="h-3.5 w-3.5" />
                            高清看图
                          </span>
                        )
                      },
                      {
                        value: "annotate",
                        label: (
                          <span className="inline-flex items-center gap-1">
                            <PenTool className="h-3.5 w-3.5" />
                            互动讲盘画笔
                          </span>
                        )
                      }
                    ]}
                  />
                  {viewerMode === "view" && (
                    <>
                      <Button variant="outline" size="xs" onClick={() => adjustZoom(-0.2)}>
                        缩小
                      </Button>
                      <Button variant="outline" size="xs" onClick={() => setZoomScale(1)}>
                        还原
                      </Button>
                      <Button variant="outline" size="xs" onClick={() => adjustZoom(0.2)}>
                        放大
                      </Button>
                    </>
                  )}
                </div>
              </div>

              {!activePlan.imageUrl ? (
                <div className="flex h-[460px] items-center justify-center text-sm text-fg-muted">户型图待补录</div>
              ) : viewerMode === "view" ? (
                <div className="flex h-[460px] items-center justify-center overflow-auto p-4">
                  <img
                    src={activePlan.imageUrl}
                    alt={activePlan.layoutName}
                    className="max-h-full max-w-full object-contain transition-transform duration-150"
                    style={{ transform: `scale(${zoomScale})` }}
                  />
                </div>
              ) : (
                <div className="p-2">
                  <ReFloorPlanAnnotator
                    imageUrl={activePlan.imageUrl}
                    title={`${projectName || "精选项目"}_${activePlan.layoutName}`}
                    highlights={activePlan.highlights}
                  />
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex items-baseline justify-between rounded-lg border border-danger-border bg-danger-soft px-3.5 py-2.5">
                <span className="text-xs text-danger">参考总价区间</span>
                <strong className="text-lg font-bold text-danger">
                  {formatWanRange(activePlan.priceMin, activePlan.priceMax)}
                </strong>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-line bg-surface-subtle px-2.5 py-2">
                  <div className="text-[11.5px] text-fg-muted">居室结构</div>
                  <b className="text-[13.5px] text-fg">{activePlan.roomStructure}</b>
                </div>
                <div className="rounded-lg border border-line bg-surface-subtle px-2.5 py-2">
                  <div className="text-[11.5px] text-fg-muted">参考建面</div>
                  <b className="text-[13.5px] text-fg">
                    {activePlan.areaSqm ? `${activePlan.areaSqm} ㎡` : "-"}
                  </b>
                </div>
                <div className="rounded-lg border border-line bg-surface-subtle px-2.5 py-2">
                  <div className="text-[11.5px] text-fg-muted">采光朝向</div>
                  <b className="text-[13.5px] text-fg">{activePlan.orientation || "待核实"}</b>
                </div>
                <div className="rounded-lg border border-line bg-surface-subtle px-2.5 py-2">
                  <div className="text-[11.5px] text-fg-muted">参考得房率</div>
                  <b className="text-[13.5px] text-fg">
                    {activePlan.efficiencyRate ? `${activePlan.efficiencyRate}%` : "-"}
                  </b>
                </div>
              </div>

              {Boolean(activePlan.highlights?.length) && (
                <div>
                  <h5 className="mb-1.5 text-[13px] font-semibold text-fg">核心卖点标签</h5>
                  <div className="flex flex-wrap gap-1.5">
                    {activePlan.highlights!.map((t) => (
                      <span key={t} className="rounded bg-surface-subtle px-2 py-0.5 text-xs text-fg-secondary">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <h5 className="m-0 text-[13px] font-semibold text-fg">
                    当前同户型在售房号 ({activePlan.availableUnitCount} 套)
                  </h5>
                  {activePlan.totalUnitCount > 0 && (
                    <Button
                      variant="link"
                      size="xs"
                      onClick={() => {
                        setViewerVisible(false);
                        onViewUnits?.(activePlan.roomStructure);
                      }}
                    >
                      去销控表查看全部
                    </Button>
                  )}
                </div>
                {activePlan.availableUnits?.length ? (
                  <div className="flex max-h-[140px] flex-col gap-1.5 overflow-y-auto">
                    {activePlan.availableUnits.slice(0, 6).map((u) => (
                      <div
                        key={u.unitId}
                        onClick={() => {
                          setViewerVisible(false);
                          onViewUnits?.(activePlan.roomStructure, u.buildingCode);
                        }}
                        className="flex cursor-pointer items-center justify-between rounded-md border border-line px-2.5 py-1.5 text-xs transition-colors hover:border-brand-border hover:bg-brand-soft"
                      >
                        <div>
                          <strong className="text-fg">{u.unitLabel}</strong>
                          <span className="ml-2 text-fg-muted">{u.areaSqm}㎡</span>
                        </div>
                        <span className="font-semibold text-danger">
                          {u.totalPrice ? `${(u.totalPrice / 10000).toFixed(1)}万` : "待报价"}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="m-0 text-xs text-fg-muted">当前该户型暂无在售可售房源，可关注加推计划。</p>
                )}
              </div>

              {activePlan.aiPitchScript && (
                <div className="rounded-lg border border-line bg-surface-subtle p-2.5">
                  <div className="mb-1 flex items-center justify-between">
                    <h5 className="m-0 text-[13px] font-semibold text-fg">AI 30秒金牌讲盘话术</h5>
                    <Button variant="link" size="xs" onClick={() => void copyPitch(activePlan.aiPitchScript)}>
                      一键复制
                    </Button>
                  </div>
                  <p className="m-0 text-xs leading-relaxed text-fg-secondary">{activePlan.aiPitchScript}</p>
                </div>
              )}

              {canShare && <Button variant="primary" className="w-full" onClick={() => void openPoster(activePlan)}>
                生成带顾问名片的微信户型海报
              </Button>}
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Create / Edit Floor Plan Modal with AI Vision Parse */}
      <ModalDialog
        open={editorVisible}
        onOpenChange={setEditorVisible}
        maxWidth="680px"
        title={editingId ? "编辑项目户型图" : "新增户型图（支持 AI 识图自动填表）"}
        footer={
          <>
            <Button variant="outline" onClick={() => setEditorVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={saving} disabled={aiParsing} onClick={() => void saveFloorPlan()}>
              保存户型图
            </Button>
          </>
        }
      >
        <div className="mb-3.5 flex items-center justify-between gap-3 rounded-lg border border-dashed border-line-strong bg-surface-subtle px-3 py-2.5">
          <div className="flex flex-wrap gap-2">
            <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={onFileChange} />
            <Button variant="outline" size="xs" onClick={() => fileInputRef.current?.click()}>
              选择高清户型图 (JPG/PNG/SVG)
            </Button>
            {canParse && <Button
              variant="soft"
              size="xs"
              loading={aiParsing}
              disabled={!pendingFile}
              onClick={() => void runAiParse()}
            >
              AI 视觉识图自动提取参数与话术
            </Button>}
          </div>
          {pendingPreviewUrl && (
            <img
              src={pendingPreviewUrl}
              alt="预览"
              className="h-[52px] w-[72px] rounded border border-line bg-white object-contain"
            />
          )}
        </div>

        <div className="grid gap-3 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <label className="flex flex-col gap-1 sm:col-span-5 text-fg-secondary">
              <span>
                户型编号 <span className="text-danger">*</span>
              </span>
              <Input
                className="h-8 text-xs"
                value={form.layoutCode}
                placeholder="如 B1 / C2"
                onChange={(e) => setForm({ ...form, layoutCode: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-7 text-fg-secondary">
              <span>
                户型营销名 <span className="text-danger">*</span>
              </span>
              <Input
                className="h-8 text-xs"
                value={form.layoutName}
                placeholder="如 118㎡ 境悦三房两卫"
                onChange={(e) => setForm({ ...form, layoutName: e.target.value })}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <label className="flex flex-col gap-1 sm:col-span-6 text-fg-secondary">
              <span>
                居室结构 <span className="text-danger">*</span>
              </span>
              <Input
                className="h-8 text-xs"
                value={form.roomStructure}
                placeholder="与房源户型字段一致，如 3室2厅2卫"
                onChange={(e) => setForm({ ...form, roomStructure: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-3 text-fg-secondary">
              <span>卧室数</span>
              <Input
                type="number"
                min={0}
                max={8}
                className="h-8 text-xs"
                value={form.bedrooms ?? ""}
                onChange={(e) => setForm({ ...form, bedrooms: e.target.value === "" ? undefined : Number(e.target.value) })}
              />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-3 text-fg-secondary">
              <span>建面(㎡)</span>
              <Input
                type="number"
                min={20}
                max={999}
                step="0.1"
                className="h-8 text-xs"
                value={form.areaSqm || ""}
                onChange={(e) => setForm({ ...form, areaSqm: Number(e.target.value) || 0 })}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <label className="flex flex-col gap-1 sm:col-span-3 text-fg-secondary">
              <span>采光朝向</span>
              <Input
                className="h-8 text-xs"
                value={form.orientation}
                placeholder="如 南北通透 · 三面朝南"
                onChange={(e) => setForm({ ...form, orientation: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-3 text-fg-secondary">
              <span>阳台数</span>
              <Input
                type="number"
                min={0}
                className="h-8 text-xs"
                value={form.balconyCount ?? ""}
                onChange={(e) => setForm({ ...form, balconyCount: e.target.value === "" ? undefined : Number(e.target.value) })}
              />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-3 text-fg-secondary">
              <span>得房率(%)</span>
              <Input
                type="number"
                min={50}
                max={120}
                step="0.1"
                className="h-8 text-xs"
                value={form.efficiencyRate || ""}
                onChange={(e) => setForm({ ...form, efficiencyRate: Number(e.target.value) || 0 })}
              />
            </label>
            <div className="flex flex-col gap-1 sm:col-span-3 text-fg-secondary">
              <span>主力户型</span>
              <div className="flex h-8 items-center">
                <Switch
                  checked={form.isMainLayout}
                  onCheckedChange={(checked) => setForm({ ...form, isMainLayout: checked })}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-fg-secondary">
              <span>参考低价(万)</span>
              <Input
                type="number"
                min={0}
                step="0.1"
                className="h-8 text-xs"
                value={form.priceMinWan}
                onChange={(e) => setForm({ ...form, priceMinWan: Number(e.target.value) || 0 })}
              />
            </label>
            <label className="flex flex-col gap-1 text-fg-secondary">
              <span>参考高价(万)</span>
              <Input
                type="number"
                min={0}
                step="0.1"
                className="h-8 text-xs"
                value={form.priceMaxWan}
                onChange={(e) => setForm({ ...form, priceMaxWan: Number(e.target.value) || 0 })}
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-fg-secondary">
            <span>核心卖点</span>
            <Input
              className="h-8 text-xs"
              value={form.highlightsText}
              placeholder="多个卖点用逗号分隔，如 南向三面宽, 主卧套房, LDKB大方厅"
              onChange={(e) => setForm({ ...form, highlightsText: e.target.value })}
            />
          </label>

          <label className="flex flex-col gap-1 text-fg-secondary">
            <span>30秒讲盘话术</span>
            <Textarea
              rows={3}
              value={form.aiPitchScript}
              placeholder="案场讲解亮点与常见客户抗性化解"
              onChange={(e) => setForm({ ...form, aiPitchScript: e.target.value })}
            />
          </label>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deletingPlan)}
        onOpenChange={(v) => {
          if (!v) setDeletingPlan(null);
        }}
        title="删除确认"
        description={
          deletingPlan ? `确认删除户型「${deletingPlan.layoutCode} · ${deletingPlan.layoutName}」吗？` : ""
        }
        danger
        loading={deleting}
        confirmLabel="确认删除"
        onConfirm={confirmDelete}
      />

      <ReSalesPosterDialog open={posterVisible} onOpenChange={setPosterVisible} payload={posterPayload} />
    </div>
  );
}

export default ReProjectFloorPlans;
