<script setup lang="ts">
import { computed, ref } from "vue";
import { ElMessage } from "element-plus";
import { CopyDocument, MagicStick, Upload } from "@element-plus/icons-vue";
import { parseReProjectMaterials, type ReAiProjectMaterialResult } from "@/api/modules/real-estate";
import ReSandtable from "./ReSandtable.vue";
import { projectFieldGroups } from "../../../../shared/real-estate/project";

const props = defineProps<{
  modelValue: boolean;
  projectId?: number | null;
  projectName?: string;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", v: boolean): void;
  (e: "applied", result: ReAiProjectMaterialResult): void;
}>();

const visible = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit("update:modelValue", v)
});

const rawText = ref("");
const planFile = ref<File | null>(null);
const planPreviewUrl = ref("");
const autoApply = ref(true);
const busy = ref(false);
const result = ref<ReAiProjectMaterialResult | null>(null);
const fileInputEl = ref<HTMLInputElement | null>(null);

const fieldLabelMap = computed(() => {
  const map = new Map<string, string>();
  for (const g of projectFieldGroups) {
    for (const f of g.fields) {
      map.set(f.key, f.unit ? `${f.label}（${f.unit}）` : f.label);
    }
  }
  return map;
});

function onPickImage(e: Event) {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  input.value = "";
  if (!f) return;
  if (f.size > 12 * 1024 * 1024) {
    ElMessage.warning("平面图/鸟瞰图请控制在 12 MB 以内");
    return;
  }
  planFile.value = f;
  if (planPreviewUrl.value) URL.revokeObjectURL(planPreviewUrl.value);
  planPreviewUrl.value = URL.createObjectURL(f);
}

function clearImage() {
  planFile.value = null;
  if (planPreviewUrl.value) {
    URL.revokeObjectURL(planPreviewUrl.value);
    planPreviewUrl.value = "";
  }
}

async function runParse() {
  if (!rawText.value.trim() && !planFile.value) {
    ElMessage.warning("请先粘贴项目资料文本，或上传一张总平面图/鸟瞰图");
    return;
  }
  busy.value = true;
  try {
    const res = await parseReProjectMaterials({
      projectId: props.projectId ?? undefined,
      rawText: rawText.value.trim() || undefined,
      planImage: planFile.value,
      autoApplyToProject: Boolean(props.projectId && autoApply.value)
    });
    result.value = res;
    if (res.appliedToProject) {
      ElMessage.success("已完成 AI 整理、3D 沙盘生成并同步写入项目档案");
      emit("applied", res);
    } else {
      ElMessage.success("AI 项目资料整理与解析完成");
    }
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "AI 解析项目资料失败");
  } finally {
    busy.value = false;
  }
}

async function copySummary() {
  if (!result.value?.recordSummary) return;
  try {
    await navigator.clipboard.writeText(result.value.recordSummary);
    ElMessage.success("已复制平台标准化建档记录");
  } catch {
    ElMessage.warning("请手动选中复制");
  }
}

function applyNow() {
  if (!result.value) return;
  emit("applied", result.value);
  visible.value = false;
}
</script>

<template>
  <el-dialog v-model="visible" width="1060px" top="5vh" destroy-on-close>
    <template #header>
      <div class="mat-head">
        <el-icon style="color: #2563eb"><MagicStick /></el-icon>
        <span>AI 项目资料整理 · 关键信息提取 &amp; 图片一键生成 3D 沙盘</span>
        <el-tag v-if="projectName" size="small" type="primary" effect="plain">{{ projectName }}</el-tag>
      </div>
    </template>

    <div class="mat-layout">
      <!-- 左侧：资料输入区 -->
      <section class="mat-pane">
        <h4 class="mat-pane__title">1. 粘贴项目资料文本（楼书 / 微信群文案 / 参数表）</h4>
        <el-input
          v-model="rawText"
          type="textarea"
          :rows="8"
          placeholder="例如：
天枢云境项目占地约 5.6 万㎡，总建筑面积 14.2 万㎡，容积率 2.2，绿化率 38%，住宅物业费 3.2 元/㎡·月，市政直供民水民电，双气入户集中供暖。
主推 1栋 18层 2梯4户在售、2栋 26层 2梯2户在售、3栋 11层洋房待售。紧邻地铁3号线与实验小学，准现房带装修交付……"
        />

        <h4 class="mat-pane__title" style="margin-top: 14px">2. 上传总平面图 / 鸟瞰图（自动识别楼栋生成 3D 沙盘）</h4>
        <div class="mat-upload-box">
          <input ref="fileInputEl" type="file" accept="image/jpeg,image/png" hidden @change="onPickImage" />
          <div class="mat-upload-actions">
            <el-button :icon="Upload" @click="fileInputEl?.click()">
              {{ planFile ? "更换楼盘总平图" : "选择总平面图 / 鸟瞰图 (JPG/PNG)" }}
            </el-button>
            <el-button v-if="planFile" text type="danger" @click="clearImage">移除图片</el-button>
          </div>
          <div v-if="planPreviewUrl" class="mat-img-preview">
            <img :src="planPreviewUrl" alt="上传的楼盘参考图" />
            <small>{{ planFile?.name }}</small>
          </div>
        </div>

        <div class="mat-submit-row">
          <el-checkbox v-if="projectId" v-model="autoApply">解析后直接合并写入当前项目档案与 3D 沙盘</el-checkbox>
          <el-button type="primary" :loading="busy" :icon="MagicStick" @click="runParse">
            AI 一键整理并生成 3D 沙盘
          </el-button>
        </div>
      </section>

      <!-- 右侧：AI 整理结果与 3D 沙盘预览 -->
      <section class="mat-pane mat-pane--result">
        <div v-if="!result" class="mat-placeholder">
          <el-icon :size="32" style="color: #94a3b8"><MagicStick /></el-icon>
          <p>粘贴楼盘文案或上传总平面图后点击「AI 一键整理」，系统将自动：</p>
          <ul>
            <li>提炼 1 分钟项目核心介绍、核心卖点标签与核验风险提醒；</li>
            <li>自动映射为平台标准项目档案字段（物业费/容积率/绿地率/水电燃气/楼栋梯户层数）；</li>
            <li>自动将平面图解析为可旋转 3D 楼栋沙盘，并将提取的楼号与层数对齐到 3D 模型节点；</li>
            <li>生成标准化平台建档记录，一键落库归档。</li>
          </ul>
        </div>

        <div v-else class="mat-result-body">
          <div class="mat-result-meta">
            <el-tag size="small" type="success" effect="dark">
              {{ result.aiSource === "LLM" ? `大模型提炼 · ${result.modelId}` : "智能规则解析引擎" }}
            </el-tag>
            <el-tag v-if="result.appliedToProject" size="small" type="primary">已自动同步至项目档案</el-tag>
          </div>

          <div class="mat-block">
            <h5>项目核心摘要</h5>
            <p class="mat-summary">{{ result.projectSummary }}</p>
            <div class="mat-tags">
              <el-tag v-for="h in result.highlights" :key="h" size="small" effect="plain">{{ h }}</el-tag>
            </div>
          </div>

          <div v-if="Object.keys(result.extractedFacts || {}).length" class="mat-block">
            <h5>已提取标准化项目参数（{{ Object.keys(result.extractedFacts).length }} 项）</h5>
            <div class="mat-facts-grid">
              <div v-for="(val, key) in result.extractedFacts" :key="key" class="mat-fact-item">
                <span>{{ fieldLabelMap.get(String(key)) || key }}</span>
                <strong>{{ val }}</strong>
              </div>
            </div>
          </div>

          <div v-if="result.extractedBuildings?.length" class="mat-block">
            <h5>已识别楼栋规格（{{ result.extractedBuildings.length }} 栋）</h5>
            <el-table :data="result.extractedBuildings" size="small" border>
              <el-table-column prop="code" label="楼号" width="80" />
              <el-table-column prop="useType" label="业态" width="75" />
              <el-table-column prop="floors" label="层数" width="65" />
              <el-table-column label="梯户比" width="90">
                <template #default="{ row }">
                  {{ row.elevators && row.homesPerFloor ? `${row.elevators}梯${row.homesPerFloor}户` : "-" }}
                </template>
              </el-table-column>
              <el-table-column prop="status" label="状态" width="70" />
            </el-table>
          </div>

          <div v-if="result.sandtable" class="mat-block">
            <h5>AI 生成的可交互 3D 沙盘（已自动对齐楼号与层数）</h5>
            <ReSandtable :model-value="result.sandtable" :buildings="result.extractedBuildings" />
          </div>

          <div class="mat-block">
            <div class="mat-block__head">
              <h5>平台标准化建档记录</h5>
              <el-button link type="primary" size="small" :icon="CopyDocument" @click="copySummary">复制记录</el-button>
            </div>
            <pre class="mat-record-pre">{{ result.recordSummary }}</pre>
          </div>

          <div v-if="result.riskNotes?.length" class="mat-block">
            <h5>合规与核验提醒</h5>
            <ul class="mat-risk-list">
              <li v-for="r in result.riskNotes" :key="r">{{ r }}</li>
            </ul>
          </div>
        </div>
      </section>
    </div>

    <template #footer>
      <el-button @click="visible = false">关闭</el-button>
      <el-button v-if="result && !result.appliedToProject" type="primary" @click="applyNow">
        回填提取结果与 3D 沙盘到编辑表单
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.mat-head {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 700;
}

.mat-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
  gap: 16px;
}

.mat-pane {
  display: flex;
  flex-direction: column;
}

.mat-pane--result {
  max-height: 70vh;
  overflow-y: auto;
  padding: 14px;
  border-radius: 12px;
  background: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color-lighter);
}

.mat-pane__title {
  margin: 0 0 8px;
  font-size: 13px;
  font-weight: 700;
}

.mat-upload-box {
  padding: 12px;
  border-radius: 10px;
  border: 1px dashed var(--el-border-color);
  background: var(--el-fill-color-lighter);
}

.mat-upload-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.mat-img-preview {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.mat-img-preview img {
  width: 100%;
  max-height: 180px;
  object-fit: contain;
  border-radius: 8px;
  background: #ffffff;
}

.mat-submit-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 14px;
}

.mat-placeholder {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 8px;
  height: 100%;
  padding: 20px;
  color: var(--el-text-color-secondary);
  font-size: 13px;
}

.mat-placeholder ul {
  margin: 0;
  padding-left: 18px;
  line-height: 1.8;
}

.mat-result-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.mat-result-meta {
  display: flex;
  align-items: center;
  gap: 8px;
}

.mat-block {
  padding: 12px;
  border-radius: 10px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
}

.mat-block__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.mat-block h5 {
  margin: 0 0 8px;
  font-size: 13px;
  font-weight: 700;
}

.mat-summary {
  margin: 0 0 8px;
  font-size: 13px;
  line-height: 1.6;
}

.mat-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mat-facts-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.mat-fact-item {
  display: flex;
  flex-direction: column;
  padding: 6px 8px;
  border-radius: 6px;
  background: var(--el-fill-color-light);
  font-size: 12px;
}

.mat-fact-item span {
  color: var(--el-text-color-secondary);
  font-size: 11px;
}

.mat-record-pre {
  margin: 0;
  white-space: pre-wrap;
  font-family: inherit;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-regular);
}

.mat-risk-list {
  margin: 0;
  padding-left: 18px;
  font-size: 12px;
  color: #b45309;
  line-height: 1.6;
}

@media (max-width: 900px) {
  .mat-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
