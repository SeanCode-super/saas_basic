<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { useAuthStore } from "@/stores/modules/auth";
import {
  aiParseFloorPlanImage,
  createProjectFloorPlan,
  deleteProjectFloorPlan,
  listProjectFloorPlans,
  updateProjectFloorPlan,
  uploadFloorPlanImage,
  type FloorPlanSavePayload,
  type ProjectFloorPlanItem
} from "@/api/modules/real-estate-commercial";
import ReSalesPosterDialog, { type PosterPayload } from "./ReSalesPosterDialog.vue";
import ReFloorPlanAnnotator from "./ReFloorPlanAnnotator.vue";
import { ExternalLink, Film, PenTool, Sparkles, ZoomIn } from "@lucide/vue";

const props = withDefaults(
  defineProps<{
    projectId: number;
    projectName?: string;
    canEdit?: boolean;
    compact?: boolean;
  }>(),
  {
    projectName: "",
    canEdit: false,
    compact: false
  }
);

const emit = defineEmits<{
  (e: "view-units", roomStructure: string, buildingCode?: string): void;
}>();

const authStore = useAuthStore();

const loading = ref(false);
const items = ref<ProjectFloorPlanItem[]>([]);
const activeFilter = ref<string>("ALL");

// Lightbox / interactive viewer state
const viewerVisible = ref(false);
const activePlan = ref<ProjectFloorPlanItem | null>(null);
const viewerMode = ref<"view" | "annotate">("view");
const zoomScale = ref(1);

// Poster dialog state
const posterVisible = ref(false);
const posterPayload = ref<PosterPayload | null>(null);

// Editor dialog state
const editorVisible = ref(false);
const editingId = ref<number | null>(null);
const saving = ref(false);
const aiParsing = ref(false);
const pendingFile = ref<File | null>(null);
const pendingPreviewUrl = ref("");
const fileInputRef = ref<HTMLInputElement | null>(null);

const form = reactive({
  layoutCode: "",
  layoutName: "",
  roomStructure: "3室2厅2卫",
  bedrooms: 3,
  areaSqm: 118,
  orientation: "南北通透",
  efficiencyRate: 82.5,
  balconyCount: 1,
  priceMinWan: 0,
  priceMaxWan: 0,
  highlightsText: "南向三面宽, 主卧独立套房, LDKB大方厅",
  imageUrl: "",
  aiPitchScript: "",
  isMainLayout: true,
  sortOrder: 20
});

const filterOptions = computed(() => {
  const counts = new Map<number, number>();
  let mainCount = 0;
  for (const fp of items.value) {
    counts.set(fp.bedrooms, (counts.get(fp.bedrooms) || 0) + 1);
    if (fp.isMainLayout) mainCount++;
  }
  const opts: Array<{ key: string; label: string }> = [
    { key: "ALL", label: `全部 (${items.value.length})` }
  ];
  if (mainCount > 0) {
    opts.push({ key: "MAIN", label: `主力户型 (${mainCount})` });
  }
  Array.from(counts.keys())
    .sort((a, b) => a - b)
    .forEach((b) => {
      opts.push({ key: `B_${b}`, label: `${b}居 (${counts.get(b)})` });
    });
  return opts;
});

const filteredItems = computed(() => {
  if (activeFilter.value === "ALL") return items.value;
  if (activeFilter.value === "MAIN") return items.value.filter((i) => i.isMainLayout);
  if (activeFilter.value.startsWith("B_")) {
    const num = Number(activeFilter.value.slice(2));
    return items.value.filter((i) => i.bedrooms === num);
  }
  return items.value;
});

const totalAvailableUnits = computed(() =>
  items.value.reduce((sum, item) => sum + (item.availableUnitCount || 0), 0)
);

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

async function loadPlans() {
  if (!props.projectId) return;
  loading.value = true;
  try {
    items.value = await listProjectFloorPlans(props.projectId);
    activeFilter.value = "ALL";
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "户型图加载失败");
  } finally {
    loading.value = false;
  }
}

watch(() => props.projectId, loadPlans, { immediate: true });

function openViewer(plan: ProjectFloorPlanItem, mode: "view" | "annotate" = "view") {
  activePlan.value = plan;
  viewerMode.value = mode;
  zoomScale.value = 1;
  viewerVisible.value = true;
}

function adjustZoom(delta: number) {
  zoomScale.value = Math.max(0.6, Math.min(2.4, Number((zoomScale.value + delta).toFixed(2))));
}

async function copyPitch(text?: string) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success("30秒讲盘话术已复制，可直接发给客户");
  } catch {
    ElMessage.info("请手动复制讲盘话术");
  }
}

function openPublicPage(plan: ProjectFloorPlanItem) {
  const qs = authStore.currentUser?.userId ? `?advisor=${authStore.currentUser.userId}` : "";
  window.open(`/public/re-floor-plan/${plan.id}${qs}`, "_blank", "noopener,noreferrer");
}

function openPoster(plan: ProjectFloorPlanItem) {
  posterPayload.value = {
    kind: "FLOOR_PLAN",
    projectName: props.projectName || plan.projectName || "精选在售楼盘",
    headline: `${plan.layoutCode} · ${plan.layoutName}`,
    imageUrl: plan.imageUrl,
    priceLabel: `参考总价 ${formatWanRange(plan.priceMin, plan.priceMax)}`,
    metrics: [
      { label: "标准居室", value: plan.roomStructure },
      { label: "参考建面", value: plan.areaSqm ? `${plan.areaSqm}㎡` : "待核实" },
      { label: "采光朝向", value: (plan.orientation || "南北通透").split("·")[0].trim() },
      { label: "得房率", value: plan.efficiencyRate ? `${plan.efficiencyRate}%` : "高得房" }
    ],
    highlights: plan.highlights || [],
    pitchSummary: plan.aiPitchScript || "户型方正通透，动静分离合理，采光与居住舒适度兼备。",
    shareUrl: `${window.location.origin}/public/re-floor-plan/${plan.id}${authStore.currentUser?.userId ? `?advisor=${authStore.currentUser.userId}` : ""}`
  };
  posterVisible.value = true;
}

function openCreateEditor() {
  editingId.value = null;
  pendingFile.value = null;
  pendingPreviewUrl.value = "";
  Object.assign(form, {
    layoutCode: "B2",
    layoutName: "",
    roomStructure: "3室2厅2卫",
    bedrooms: 3,
    areaSqm: 118,
    orientation: "南北通透",
    efficiencyRate: 82.5,
    balconyCount: 1,
    priceMinWan: 0,
    priceMaxWan: 0,
    highlightsText: "南向三面宽, 主卧独立套房, LDKB大方厅",
    imageUrl: "",
    aiPitchScript: "",
    isMainLayout: true,
    sortOrder: (items.value.length + 1) * 10
  });
  editorVisible.value = true;
}

function openEditEditor(plan: ProjectFloorPlanItem) {
  editingId.value = plan.id;
  pendingFile.value = null;
  pendingPreviewUrl.value = plan.imageUrl || "";
  Object.assign(form, {
    layoutCode: plan.layoutCode,
    layoutName: plan.layoutName,
    roomStructure: plan.roomStructure,
    bedrooms: plan.bedrooms,
    areaSqm: plan.areaSqm || 0,
    orientation: plan.orientation || "南北通透",
    efficiencyRate: plan.efficiencyRate || 82,
    balconyCount: plan.balconyCount || 1,
    priceMinWan: plan.priceMin ? Number((plan.priceMin / 10000).toFixed(2)) : 0,
    priceMaxWan: plan.priceMax ? Number((plan.priceMax / 10000).toFixed(2)) : 0,
    highlightsText: (plan.highlights || []).join(", "),
    imageUrl: plan.imageUrl || "",
    aiPitchScript: plan.aiPitchScript || "",
    isMainLayout: plan.isMainLayout,
    sortOrder: plan.sortOrder || 20
  });
  editorVisible.value = true;
}

function onFileChange(evt: Event) {
  const input = evt.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  pendingFile.value = file;
  pendingPreviewUrl.value = URL.createObjectURL(file);
}

async function runAiParse() {
  if (!pendingFile.value) {
    ElMessage.warning("请先选择一张户型图片，再点击 AI 识图提取");
    return;
  }
  aiParsing.value = true;
  try {
    const res = await aiParseFloorPlanImage(props.projectId, pendingFile.value);
    form.layoutCode = res.layoutCode || form.layoutCode;
    form.layoutName = res.layoutName || form.layoutName;
    form.roomStructure = res.roomStructure || form.roomStructure;
    form.bedrooms = res.bedrooms || form.bedrooms;
    if (res.areaSqm) form.areaSqm = Number(res.areaSqm);
    form.orientation = res.orientation || form.orientation;
    if (res.efficiencyRate) form.efficiencyRate = Number(res.efficiencyRate);
    form.balconyCount = res.balconyCount || 1;
    form.highlightsText = (res.highlights || []).join(", ");
    form.aiPitchScript = res.aiPitchScript || form.aiPitchScript;
    ElMessage.success(`AI 识图完成（${res.modelUsed}），已自动回填户型参数与30秒讲盘话术`);
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "AI 户型识图失败");
  } finally {
    aiParsing.value = false;
  }
}

async function saveFloorPlan() {
  if (!form.layoutCode.trim() || !form.layoutName.trim() || !form.roomStructure.trim()) {
    ElMessage.warning("请填写户型编号、营销名称与居室结构");
    return;
  }
  saving.value = true;
  try {
    const payload: FloorPlanSavePayload = {
      layoutCode: form.layoutCode.trim(),
      layoutName: form.layoutName.trim(),
      roomStructure: form.roomStructure.trim(),
      bedrooms: form.bedrooms,
      areaSqm: form.areaSqm || undefined,
      orientation: form.orientation.trim() || "南北通透",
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
    const saved = editingId.value
      ? await updateProjectFloorPlan(props.projectId, editingId.value, payload)
      : await createProjectFloorPlan(props.projectId, payload);

    if (pendingFile.value) {
      await uploadFloorPlanImage(props.projectId, saved.id, pendingFile.value);
    }
    ElMessage.success(editingId.value ? "户型图已更新" : "新户型已入库");
    editorVisible.value = false;
    await loadPlans();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "保存失败");
  } finally {
    saving.value = false;
  }
}

async function handleDelete(plan: ProjectFloorPlanItem) {
  try {
    await ElMessageBox.confirm(`确认删除户型「${plan.layoutCode} · ${plan.layoutName}」吗？`, "删除确认", {
      type: "warning"
    });
    await deleteProjectFloorPlan(props.projectId, plan.id);
    ElMessage.success("已删除户型");
    await loadPlans();
  } catch {
    // cancelled
  }
}
</script>

<template>
  <div class="fp-root" :class="{ 'is-compact': compact }" v-loading="loading">
    <!-- Studio Capability Header (non-compact full workspace) -->
    <div v-if="!compact && items.length" class="fp-studio-banner re-craft-enter">
      <div class="fp-studio-left">
        <span class="fp-studio-icon"><Sparkles :size="16" class="re-lucide-icon" /></span>
        <div>
          <div class="fp-studio-title">互动讲盘与微信转化工作室</div>
          <div class="fp-studio-sub">支持 Konva 手绘动线/圈重点/卖点贴纸导出高清讲盘图 · 1 秒合成 3 帧动态卖点 GIF 发微信</div>
        </div>
      </div>
      <div class="fp-studio-cta">
        <el-button size="small" type="primary" @click="openViewer(filteredItems[0] || items[0], 'annotate')">
          <PenTool :size="13" class="re-lucide-icon" style="margin-right: 4px" />
          立即画笔讲盘
        </el-button>
        <el-button size="small" type="success" plain @click="openPoster(filteredItems[0] || items[0])">
          <Film :size="13" class="re-lucide-icon" style="margin-right: 4px" />
          生成动态 GIF 卡
        </el-button>
        <el-button size="small" plain @click="openPublicPage(filteredItems[0] || items[0])">
          <ExternalLink :size="13" class="re-lucide-icon" style="margin-right: 4px" />
          C端品鉴页
        </el-button>
      </div>
    </div>

    <!-- Top Filter & Action Bar -->
    <div class="fp-toolbar">
      <div class="fp-pills">
        <button
          v-for="opt in filterOptions"
          :key="opt.key"
          type="button"
          class="fp-pill"
          :class="{ 'is-active': activeFilter === opt.key }"
          @click="activeFilter = opt.key"
        >
          {{ opt.label }}
        </button>
      </div>
      <div class="fp-toolbar-right">
        <span class="fp-stat">关联可售 {{ totalAvailableUnits }} 套</span>
        <el-button v-if="canEdit" type="primary" size="small" @click="openCreateEditor">
          + 新增户型 / AI 识图
        </el-button>
      </div>
    </div>

    <el-empty v-if="!loading && filteredItems.length === 0" description="该项目暂未录入户型图">
      <el-button v-if="canEdit" type="primary" size="small" @click="openCreateEditor">立即录入首个户型</el-button>
    </el-empty>

    <!-- Floor Plan Card Grid -->
    <div v-else class="fp-grid" :class="{ 'is-single-col': compact }">
      <article v-for="plan in filteredItems" :key="plan.id" class="fp-card re-craft-card">
        <div class="fp-thumb-box" @click="openViewer(plan)">
          <img
            :src="plan.imageUrl || '/floor-plans/layout-3r2h2b.svg'"
            :alt="plan.layoutName"
            class="fp-thumb-img"
            loading="lazy"
          />
          <div class="fp-badges-top">
            <span class="fp-code-tag">{{ plan.layoutCode }}</span>
            <span v-if="plan.isMainLayout" class="fp-main-tag">主力推荐</span>
          </div>
          <span class="fp-stock-pill" :class="{ 'is-zero': plan.availableUnitCount === 0 }">
            {{ plan.availableUnitCount > 0 ? `可售 ${plan.availableUnitCount} 套` : "待推/已售罄" }}
          </span>
          <span class="fp-zoom-hint">点击高清放大看图</span>
        </div>

        <div class="fp-card-body">
          <div class="fp-title-row">
            <h4 class="fp-name" @click="openViewer(plan)">{{ plan.layoutName }}</h4>
            <strong class="fp-price">{{ formatWanRange(plan.priceMin, plan.priceMax) }}</strong>
          </div>

          <div class="fp-spec-line">
            <span>{{ plan.roomStructure }}</span>
            <span v-if="plan.areaSqm">· 约 {{ plan.areaSqm }}㎡</span>
            <span v-if="plan.orientation">· {{ plan.orientation }}</span>
            <span v-if="plan.efficiencyRate">· 得房 {{ plan.efficiencyRate }}%</span>
          </div>

          <div v-if="plan.highlights?.length" class="fp-tags">
            <span v-for="tag in plan.highlights.slice(0, 4)" :key="tag" class="fp-tag">{{ tag }}</span>
          </div>

          <div class="fp-actions">
            <el-button size="small" type="primary" plain @click="openViewer(plan, 'view')">
              高清看图与讲盘
            </el-button>
            <el-button size="small" plain @click="openViewer(plan, 'annotate')">
              <PenTool :size="13" class="re-lucide-icon" style="margin-right: 4px" />画笔标注
            </el-button>
            <el-button
              size="small"
              :disabled="plan.totalUnitCount === 0"
              @click="emit('view-units', plan.roomStructure)"
            >
              看同户型房源 ({{ plan.availableUnitCount }})
            </el-button>
            <el-button size="small" link type="primary" @click="openPoster(plan)">
              <Film :size="13" class="re-lucide-icon" style="margin-right: 3px" />海报 / 动态GIF
            </el-button>
            <template v-if="canEdit">
              <el-button size="small" link @click="openEditEditor(plan)">编辑</el-button>
              <el-button size="small" link type="danger" @click="handleDelete(plan)">删除</el-button>
            </template>
          </div>
        </div>
      </article>
    </div>

    <!-- Interactive High-Res Floor Plan Lightbox & Pitch Studio -->
    <el-dialog
      v-model="viewerVisible"
      :title="activePlan ? `${projectName || activePlan.projectName} · ${activePlan.layoutCode} ${activePlan.layoutName}` : '户型图鉴赏'"
      width="980px"
      align-center
      destroy-on-close
    >
      <div v-if="activePlan" class="viewer-layout">
        <div class="viewer-stage-wrap">
          <div class="viewer-zoom-bar">
            <span>缩放 {{ Math.round(zoomScale * 100) }}%</span>
            <div class="viewer-zoom-btns">
              <el-radio-group v-model="viewerMode" size="small" style="margin-right: 8px">
                <el-radio-button value="view">
                  <ZoomIn :size="13" class="re-lucide-icon" style="margin-right: 3px" />高清看图
                </el-radio-button>
                <el-radio-button value="annotate">
                  <PenTool :size="13" class="re-lucide-icon" style="margin-right: 3px" />互动讲盘画笔
                </el-radio-button>
              </el-radio-group>
              <template v-if="viewerMode === 'view'">
                <el-button size="small" @click="adjustZoom(-0.2)">缩小</el-button>
                <el-button size="small" @click="zoomScale = 1">还原</el-button>
                <el-button size="small" @click="adjustZoom(0.2)">放大</el-button>
              </template>
            </div>
          </div>
          <div v-if="viewerMode === 'view'" class="viewer-canvas">
            <img
              :src="activePlan.imageUrl || '/floor-plans/layout-3r2h2b.svg'"
              :alt="activePlan.layoutName"
              class="viewer-img"
              :style="{ transform: `scale(${zoomScale})` }"
            />
          </div>
          <ReFloorPlanAnnotator
            v-else
            :image-url="activePlan.imageUrl || '/floor-plans/layout-3r2h2b.svg'"
            :title="`${projectName || '精选项目'}_${activePlan.layoutName}`"
            :highlights="activePlan.highlights"
          />
        </div>

        <div class="viewer-side">
          <div class="viewer-price-box">
            <span class="vp-label">参考总价区间</span>
            <strong class="vp-val">{{ formatWanRange(activePlan.priceMin, activePlan.priceMax) }}</strong>
          </div>

          <div class="viewer-specs-grid">
            <div><span>居室结构</span><b>{{ activePlan.roomStructure }}</b></div>
            <div><span>参考建面</span><b>{{ activePlan.areaSqm ? `${activePlan.areaSqm} ㎡` : "-" }}</b></div>
            <div><span>采光朝向</span><b>{{ activePlan.orientation || "南北通透" }}</b></div>
            <div><span>参考得房率</span><b>{{ activePlan.efficiencyRate ? `${activePlan.efficiencyRate}%` : "-" }}</b></div>
          </div>

          <div v-if="activePlan.highlights?.length" class="viewer-section">
            <h5>核心卖点标签</h5>
            <div class="fp-tags">
              <span v-for="t in activePlan.highlights" :key="t" class="fp-tag">{{ t }}</span>
            </div>
          </div>

          <div class="viewer-section">
            <div class="vs-head">
              <h5>当前同户型在售房号 ({{ activePlan.availableUnitCount }} 套)</h5>
              <el-button
                v-if="activePlan.totalUnitCount > 0"
                size="small"
                link
                type="primary"
                @click="viewerVisible = false; emit('view-units', activePlan.roomStructure)"
              >
                去销控表查看全部
              </el-button>
            </div>
            <div v-if="activePlan.availableUnits?.length" class="linked-units-list">
              <div
                v-for="u in activePlan.availableUnits.slice(0, 6)"
                :key="u.unitId"
                class="linked-unit-row"
                @click="viewerVisible = false; emit('view-units', activePlan.roomStructure, u.buildingCode)"
              >
                <div>
                  <strong>{{ u.unitLabel }}</strong>
                  <span class="lu-sub">{{ u.areaSqm }}㎡</span>
                </div>
                <span class="lu-price">{{ u.totalPrice ? `${(u.totalPrice / 10000).toFixed(1)}万` : "待报价" }}</span>
              </div>
            </div>
            <p v-else class="lu-empty">当前该户型暂无在售可售房源，可关注加推计划。</p>
          </div>

          <div v-if="activePlan.aiPitchScript" class="viewer-section pitch-box">
            <div class="vs-head">
              <h5>AI 30秒金牌讲盘话术</h5>
              <el-button size="small" link type="primary" @click="copyPitch(activePlan.aiPitchScript)">一键复制</el-button>
            </div>
            <p class="pitch-text">{{ activePlan.aiPitchScript }}</p>
          </div>

          <div class="viewer-footer-cta">
            <el-button type="primary" style="width: 100%" @click="openPoster(activePlan)">
              生成带顾问名片的微信户型海报
            </el-button>
          </div>
        </div>
      </div>
    </el-dialog>

    <!-- Create / Edit Floor Plan Modal with AI Vision Parse -->
    <el-dialog
      v-model="editorVisible"
      :title="editingId ? '编辑项目户型图' : '新增户型图（支持 AI 识图自动填表）'"
      width="680px"
      align-center
      destroy-on-close
    >
      <div class="upload-ai-strip">
        <div class="upload-left">
          <input ref="fileInputRef" type="file" accept="image/*" style="display: none" @change="onFileChange" />
          <el-button size="small" @click="fileInputRef?.click()">选择高清户型图 (JPG/PNG/SVG)</el-button>
          <el-button
            size="small"
            type="primary"
            plain
            :loading="aiParsing"
            :disabled="!pendingFile"
            @click="runAiParse"
          >
            AI 视觉识图自动提取参数与话术
          </el-button>
        </div>
        <img v-if="pendingPreviewUrl" :src="pendingPreviewUrl" alt="预览" class="upload-mini-preview" />
      </div>

      <el-form label-width="92px" size="small">
        <el-row :gutter="12">
          <el-col :span="10">
            <el-form-item label="户型编号" required>
              <el-input v-model="form.layoutCode" placeholder="如 B1 / C2" />
            </el-form-item>
          </el-col>
          <el-col :span="14">
            <el-form-item label="户型营销名" required>
              <el-input v-model="form.layoutName" placeholder="如 118㎡ 境悦三房两卫" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="居室结构" required>
              <el-input v-model="form.roomStructure" placeholder="与房源户型字段一致，如 3室2厅2卫" />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="卧室数">
              <el-input-number v-model="form.bedrooms" :min="1" :max="8" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="建面(㎡)">
              <el-input-number v-model="form.areaSqm" :min="20" :max="999" :precision="1" style="width: 100%" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="采光朝向">
              <el-input v-model="form.orientation" placeholder="如 南北通透 · 三面朝南" />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="得房率(%)">
              <el-input-number v-model="form.efficiencyRate" :min="50" :max="120" :precision="1" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="主力户型">
              <el-switch v-model="form.isMainLayout" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="参考低价(万)">
              <el-input-number v-model="form.priceMinWan" :min="0" :precision="1" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="参考高价(万)">
              <el-input-number v-model="form.priceMaxWan" :min="0" :precision="1" style="width: 100%" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="核心卖点">
          <el-input v-model="form.highlightsText" placeholder="多个卖点用逗号分隔，如 南向三面宽, 主卧套房, LDKB大方厅" />
        </el-form-item>
        <el-form-item label="30秒讲盘话术">
          <el-input v-model="form.aiPitchScript" type="textarea" :rows="3" placeholder="案场讲解亮点与常见客户抗性化解" />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="editorVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveFloorPlan">保存户型图</el-button>
      </template>
    </el-dialog>

    <!-- WeChat Poster Generator -->
    <ReSalesPosterDialog v-model="posterVisible" :payload="posterPayload" />
  </div>
</template>

<style scoped>
.fp-root {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.fp-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.fp-pills {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.fp-pill {
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 99px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.fp-pill:hover {
  border-color: #93c5fd;
  color: #1d4ed8;
}

.fp-pill.is-active {
  background: #2563eb;
  border-color: #2563eb;
  color: #ffffff;
  font-weight: 600;
}

.fp-toolbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.fp-stat {
  font-size: 12px;
  color: #64748b;
}

.fp-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
  gap: 14px;
}

.fp-grid.is-single-col {
  grid-template-columns: 1fr;
  gap: 12px;
}

.fp-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  overflow: hidden;
  transition: box-shadow 0.18s ease, border-color 0.18s ease;
}

.fp-studio-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 16px;
  margin-bottom: 12px;
  border-radius: 12px;
  border: 1px solid rgba(22, 119, 255, 0.22);
  background:
    radial-gradient(460px 140px at 96% 0%, rgba(22, 119, 255, 0.09), transparent 70%),
    linear-gradient(135deg, #f8fbff 0%, #ffffff 100%);
}

.fp-studio-left {
  display: flex;
  align-items: center;
  gap: 11px;
}

.fp-studio-icon {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: linear-gradient(135deg, #1677ff, #4f46e5);
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: 0 5px 12px -4px rgba(22, 119, 255, 0.45);
}

.fp-studio-title {
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
}

.fp-studio-sub {
  font-size: 12px;
  color: #64748b;
  margin-top: 2px;
}

.fp-studio-cta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.fp-card:hover {
  border-color: rgba(22, 119, 255, 0.35);
  box-shadow: 0 12px 26px -12px rgba(15, 23, 42, 0.16);
}

.fp-thumb-box {
  position: relative;
  background-color: #f8fafc;
  background-image: radial-gradient(rgba(148, 163, 184, 0.32) 1px, transparent 1px);
  background-size: 14px 14px;
  border-bottom: 1px solid #e2e8f0;
  height: 218px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 38px 14px 12px;
  cursor: zoom-in;
  overflow: hidden;
}

.is-compact .fp-thumb-box {
  height: 192px;
  padding: 36px 8px 8px;
}

.fp-thumb-img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  transition: transform 0.2s ease;
}

.fp-thumb-box:hover .fp-thumb-img {
  transform: scale(1.03);
}

.fp-badges-top {
  position: absolute;
  top: 10px;
  left: 10px;
  display: flex;
  gap: 6px;
}

.fp-code-tag {
  background: #0f172a;
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 5px;
}

.fp-main-tag {
  background: #eff6ff;
  color: #1d4ed8;
  border: 1px solid #bfdbfe;
  font-size: 11px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 5px;
}

.fp-stock-pill {
  position: absolute;
  top: 10px;
  right: 10px;
  background: #ecfdf5;
  color: #15803d;
  border: 1px solid #bbf7d0;
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 99px;
}

.fp-stock-pill.is-zero {
  background: #f1f5f9;
  color: #64748b;
  border-color: #e2e8f0;
}

.fp-zoom-hint {
  position: absolute;
  right: 10px;
  bottom: 8px;
  font-size: 11px;
  color: #475569;
  background: rgba(255, 255, 255, 0.88);
  padding: 2px 7px;
  border-radius: 4px;
  opacity: 0;
  transition: opacity 0.15s ease;
}

.fp-thumb-box:hover .fp-zoom-hint {
  opacity: 1;
}

.fp-card-body {
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.fp-title-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.fp-name {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: #0f172a;
  cursor: pointer;
}

.fp-name:hover {
  color: #2563eb;
}

.fp-price {
  font-size: 14px;
  font-weight: 700;
  color: #dc2626;
  white-space: nowrap;
}

.fp-spec-line {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  font-size: 12.5px;
  color: #64748b;
}

.fp-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.fp-tag {
  font-size: 11.5px;
  color: #334155;
  background: #f1f5f9;
  padding: 2px 8px;
  border-radius: 4px;
}

.fp-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding-top: 6px;
  border-top: 1px solid #f1f5f9;
}

.fp-actions .el-button {
  margin-left: 0;
}

/* Lightbox Viewer */
.viewer-layout {
  display: grid;
  grid-template-columns: 1.35fr 1fr;
  gap: 18px;
  align-items: start;
}

.viewer-stage-wrap {
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  overflow: hidden;
  background: #f8fafc;
}

.viewer-zoom-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  background: #ffffff;
  border-bottom: 1px solid #e2e8f0;
  font-size: 12px;
  color: #64748b;
}

.viewer-zoom-btns {
  display: flex;
  gap: 6px;
}

.viewer-canvas {
  height: 460px;
  overflow: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.viewer-img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  transition: transform 0.18s ease;
  transform-origin: center center;
}

.viewer-side {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.viewer-price-box {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 10px 14px;
  background: #fef2f2;
  border: 1px solid #fecaca;
  border-radius: 8px;
}

.vp-label {
  font-size: 12px;
  color: #991b1b;
}

.vp-val {
  font-size: 18px;
  font-weight: 700;
  color: #dc2626;
}

.viewer-specs-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.viewer-specs-grid > div {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.viewer-specs-grid span {
  font-size: 11.5px;
  color: #64748b;
}

.viewer-specs-grid b {
  font-size: 13.5px;
  color: #0f172a;
}

.viewer-section h5 {
  margin: 0 0 6px;
  font-size: 13px;
  font-weight: 600;
  color: #0f172a;
}

.vs-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}

.vs-head h5 {
  margin: 0;
}

.linked-units-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 140px;
  overflow-y: auto;
}

.linked-unit-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 10px;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  cursor: pointer;
  font-size: 12.5px;
  transition: background 0.15s;
}

.linked-unit-row:hover {
  background: #eff6ff;
  border-color: #93c5fd;
}

.lu-sub {
  margin-left: 8px;
  color: #64748b;
  font-size: 12px;
}

.lu-price {
  font-weight: 600;
  color: #dc2626;
}

.lu-empty {
  margin: 0;
  font-size: 12px;
  color: #94a3b8;
}

.pitch-box {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px 12px;
}

.pitch-text {
  margin: 0;
  font-size: 12.5px;
  color: #334155;
  line-height: 1.55;
}

.upload-ai-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  margin-bottom: 14px;
  background: #f8fafc;
  border: 1px dashed #cbd5e1;
  border-radius: 8px;
}

.upload-left {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.upload-mini-preview {
  width: 72px;
  height: 52px;
  object-fit: contain;
  border-radius: 4px;
  border: 1px solid #e2e8f0;
  background: #fff;
}
</style>
