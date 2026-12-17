<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { Delete, Plus, VideoPlay, View } from "@element-plus/icons-vue";
import WorkspacePanel from "@/components/platform/WorkspacePanel.vue";
import {
  deleteRagEvalCase,
  fetchRagEvalCases,
  fetchRagEvalRuns,
  runRagGoldenBenchmark,
  saveRagEvalCase,
  type RagEvalCaseRow,
  type RagEvalReport
} from "@/api/modules/ai";

const props = defineProps<{
  kbId?: number;
  kbName?: string;
}>();

const loading = ref(false);
const running = ref(false);
const cases = ref<RagEvalCaseRow[]>([]);
const runs = ref<RagEvalReport[]>([]);
const topK = ref(5);

const caseModalVisible = ref(false);
const savingCase = ref(false);
const caseForm = reactive({
  caseName: "",
  question: "",
  expectedKeywordsText: "",
  referenceAnswer: ""
});

const detailDrawerVisible = ref(false);
const selectedRun = ref<RagEvalReport | null>(null);

const latestRun = computed(() => runs.value[0] || null);

function pct(val?: number): string {
  if (val === undefined || val === null) return "-";
  return `${(val * 100).toFixed(1)}%`;
}

async function loadEvalData() {
  if (!props.kbId) {
    cases.value = [];
    runs.value = [];
    return;
  }
  loading.value = true;
  try {
    const [cList, rList] = await Promise.all([
      fetchRagEvalCases(props.kbId),
      fetchRagEvalRuns(props.kbId)
    ]);
    cases.value = cList;
    runs.value = rList;
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "加载评测数据失败");
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.kbId,
  () => {
    void loadEvalData();
  },
  { immediate: true }
);

async function handleRunBenchmark() {
  if (!props.kbId) return;
  if (cases.value.length === 0) {
    ElMessage.warning("请先添加至少 1 条黄金评测用例");
    return;
  }
  running.value = true;
  try {
    const report = await runRagGoldenBenchmark(
      props.kbId,
      `${props.kbName || "知识库"} 回归基准 (Top-${topK.value})`,
      topK.value
    );
    ElMessage.success(
      `回归评测完成：命中率 ${pct(report.hitRate)} · Recall@${report.topK} ${pct(report.recallAtK)} · MRR ${pct(report.mrr)}`
    );
    await loadEvalData();
    selectedRun.value = report;
    detailDrawerVisible.value = true;
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || (err instanceof Error ? err.message : "执行评测失败"));
  } finally {
    running.value = false;
  }
}

async function handleSaveCase() {
  if (!props.kbId || !caseForm.question.trim()) {
    ElMessage.warning("请填写评测问题");
    return;
  }
  savingCase.value = true;
  try {
    const keywords = caseForm.expectedKeywordsText
      .split(/[,，;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    await saveRagEvalCase({
      kbId: props.kbId,
      caseName: caseForm.caseName.trim() || caseForm.question.trim().slice(0, 24),
      question: caseForm.question.trim(),
      expectedKeywords: keywords,
      referenceAnswer: caseForm.referenceAnswer.trim() || undefined,
      enabled: true
    });
    ElMessage.success("黄金评测用例已保存");
    caseModalVisible.value = false;
    caseForm.caseName = "";
    caseForm.question = "";
    caseForm.expectedKeywordsText = "";
    caseForm.referenceAnswer = "";
    await loadEvalData();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || "保存评测用例失败");
  } finally {
    savingCase.value = false;
  }
}

async function handleDeleteCase(row: RagEvalCaseRow) {
  try {
    await ElMessageBox.confirm(`确认删除评测用例「${row.caseName}」吗？`, "删除确认", { type: "warning" });
    await deleteRagEvalCase(row.id);
    ElMessage.success("评测用例已删除");
    await loadEvalData();
  } catch {
    // cancelled
  }
}

function openRunDetail(run: RagEvalReport) {
  selectedRun.value = run;
  detailDrawerVisible.value = true;
}
</script>

<template>
  <div v-loading="loading" class="rag-eval-tab">
    <!-- Top Controls -->
    <div class="eval-toolbar">
      <div class="eval-toolbar-left">
        <span class="eval-label">Top-K 召回深度</span>
        <el-input-number v-model="topK" :min="1" :max="10" size="small" style="width: 100px" />
      </div>
      <div class="eval-toolbar-right">
        <el-button :icon="Plus" @click="caseModalVisible = true">新增评测题</el-button>
        <el-button type="primary" :icon="VideoPlay" :loading="running" @click="handleRunBenchmark">
          运行黄金集回归评测
        </el-button>
      </div>
    </div>

    <!-- Latest Benchmark KPI Strip -->
    <div v-if="latestRun" class="kpi-grid">
      <div class="kpi-tile">
        <span class="kpi-lbl">命中率 (Hit Rate)</span>
        <strong class="kpi-val is-primary">{{ pct(latestRun.hitRate) }}</strong>
      </div>
      <div class="kpi-tile">
        <span class="kpi-lbl">召回率 (Recall@{{ latestRun.topK }})</span>
        <strong class="kpi-val">{{ pct(latestRun.recallAtK) }}</strong>
      </div>
      <div class="kpi-tile">
        <span class="kpi-lbl">排序质量 (MRR)</span>
        <strong class="kpi-val">{{ pct(latestRun.mrr) }}</strong>
      </div>
      <div class="kpi-tile">
        <span class="kpi-lbl">NDCG@{{ latestRun.topK }}</span>
        <strong class="kpi-val">{{ pct(latestRun.ndcgAtK) }}</strong>
      </div>
      <div class="kpi-tile">
        <span class="kpi-lbl">上下文精准度</span>
        <strong class="kpi-val">{{ pct(latestRun.contextPrecision) }}</strong>
      </div>
      <div class="kpi-tile">
        <span class="kpi-lbl">忠实度 · 平均延迟</span>
        <strong class="kpi-val">{{ pct(latestRun.faithfulness) }} · {{ latestRun.avgLatencyMs }}ms</strong>
      </div>
    </div>

    <!-- Golden Cases -->
    <div class="section-block">
      <div class="section-title-row">
        <h4>黄金评测用例库 ({{ cases.length }})</h4>
      </div>
      <el-table :data="cases" stripe size="small" style="width: 100%" empty-text="当前知识库暂无黄金评测题，可点击右上角新增">
        <el-table-column prop="caseName" label="用例名称" width="136" show-overflow-tooltip />
        <el-table-column prop="question" label="标准测试问题" min-width="170" show-overflow-tooltip />
        <el-table-column label="期望命中关键词" min-width="150">
          <template #default="{ row }">
            <div class="kw-tags">
              <el-tag v-for="kw in row.expectedKeywords || []" :key="kw" size="small" type="info" effect="plain">
                {{ kw }}
              </el-tag>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="referenceAnswer" label="参考标准答案" min-width="140" show-overflow-tooltip />
        <el-table-column label="操作" width="60" align="right">
          <template #default="{ row }">
            <el-button link type="danger" size="small" :icon="Delete" @click="handleDeleteCase(row)" />
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- Historical Runs -->
    <div class="section-block">
      <div class="section-title-row">
        <h4>历史回归评测记录 ({{ runs.length }})</h4>
      </div>
      <el-table :data="runs" stripe size="small" style="width: 100%" empty-text="尚未运行回归评测">
        <el-table-column prop="evalName" label="评测批次" min-width="150" show-overflow-tooltip />
        <el-table-column prop="sampleCount" label="题数" width="54" align="center" />
        <el-table-column label="命中率" width="72" align="center">
          <template #default="{ row }">{{ pct(row.hitRate) }}</template>
        </el-table-column>
        <el-table-column label="Recall@K" width="80" align="center">
          <template #default="{ row }">{{ pct(row.recallAtK) }}</template>
        </el-table-column>
        <el-table-column label="MRR" width="70" align="center">
          <template #default="{ row }">{{ pct(row.mrr) }}</template>
        </el-table-column>
        <el-table-column label="忠实度" width="72" align="center">
          <template #default="{ row }">{{ pct(row.faithfulness) }}</template>
        </el-table-column>
        <el-table-column label="延迟" width="66" align="center">
          <template #default="{ row }">{{ row.avgLatencyMs }}ms</template>
        </el-table-column>
        <el-table-column label="操作" width="70" align="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" :icon="View" @click="openRunDetail(row)">明细</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- Add Eval Case Panel -->
    <WorkspacePanel v-model="caseModalVisible" title="新增黄金评测用例" width="540px" destroy-on-close>
      <el-form label-width="98px">
        <el-form-item label="用例名称">
          <el-input v-model="caseForm.caseName" placeholder="如：首套契税优惠核验" />
        </el-form-item>
        <el-form-item label="测试问题" required>
          <el-input v-model="caseForm.question" type="textarea" :rows="2" placeholder="输入业务真实高频提问..." />
        </el-form-item>
        <el-form-item label="期望关键词">
          <el-input v-model="caseForm.expectedKeywordsText" placeholder="逗号分隔，如：15%, 契税, 140" />
        </el-form-item>
        <el-form-item label="参考答案">
          <el-input v-model="caseForm.referenceAnswer" type="textarea" :rows="3" placeholder="用于评估回答相关性与忠实度的参考依据" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="caseModalVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingCase" @click="handleSaveCase">保存用例</el-button>
      </template>
    </WorkspacePanel>

    <!-- Run Case Detail Drawer -->
    <el-drawer v-model="detailDrawerVisible" :title="`评测明细 · ${selectedRun?.evalName || ''}`" size="640px">
      <el-table v-if="selectedRun" :data="selectedRun.caseResults || []" stripe size="small" style="width: 100%">
        <el-table-column prop="question" label="评测问题" min-width="220" show-overflow-tooltip />
        <el-table-column label="命中" width="72" align="center">
          <template #default="{ row }">
            <el-tag size="small" :type="row.hit ? 'success' : 'danger'">{{ row.hit ? "命中" : "未中" }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="Recall" width="78" align="center">
          <template #default="{ row }">{{ pct(row.recall) }}</template>
        </el-table-column>
        <el-table-column label="MRR" width="78" align="center">
          <template #default="{ row }">{{ pct(row.reciprocalRank) }}</template>
        </el-table-column>
        <el-table-column label="忠实度" width="80" align="center">
          <template #default="{ row }">{{ pct(row.faithfulness) }}</template>
        </el-table-column>
      </el-table>
    </el-drawer>
  </div>
</template>

<style scoped lang="scss">
.rag-eval-tab {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.eval-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.eval-toolbar-left,
.eval-toolbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.eval-label {
  font-size: 13px;
  color: #475569;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 10px;
}

.kpi-tile {
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.kpi-lbl {
  font-size: 12px;
  color: #64748b;
}

.kpi-val {
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
  font-variant-numeric: tabular-nums;

  &.is-primary {
    color: #2563eb;
  }
}

.section-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.section-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;

  h4 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
    color: #0f172a;
  }
}

.kw-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

@media (max-width: 1180px) {
  .kpi-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
</style>
