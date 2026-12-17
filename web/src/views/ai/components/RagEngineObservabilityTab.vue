<script setup lang="ts">
import { reactive, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { Connection, RefreshRight } from "@element-plus/icons-vue";
import {
  fetchRagQueryTraces,
  reindexKnowledgeBase,
  saveKnowledgeBase,
  testRagVectorStore,
  type KnowledgeBaseRow,
  type RagQueryTraceRow,
  type VectorStoreHealthResult
} from "@/api/modules/ai";
import { formatDateTime } from "@/utils/display-format";

const props = defineProps<{
  kb?: KnowledgeBaseRow;
}>();

const emit = defineEmits<{
  (e: "updated"): void;
}>();

const saving = ref(false);
const testing = ref(false);
const reindexing = ref(false);
const tracesLoading = ref(false);
const traces = ref<RagQueryTraceRow[]>([]);
const probeResult = ref<VectorStoreHealthResult | null>(null);

const cfg = reactive({
  chunkStrategy: "LAYOUT_AWARE",
  chunkSize: 480,
  chunkOverlap: 80,
  embeddingModel: "hybrid-bm25-bge",
  rerankModel: "local-cross-rerank",
  vectorStoreType: "MYSQL_HYBRID",
  vectorEndpoint: "",
  vectorCollection: "",
  vectorApiKey: "",
  defaultSecurityLevel: "INTERNAL",
  enableOcr: true,
  enableQueryRewrite: true,
  enableHallucinationGuard: true
});

function syncFromKb(kb?: KnowledgeBaseRow) {
  if (!kb) return;
  cfg.chunkStrategy = kb.chunkStrategy || "LAYOUT_AWARE";
  cfg.chunkSize = kb.chunkSize || 480;
  cfg.chunkOverlap = kb.chunkOverlap ?? 80;
  cfg.embeddingModel = kb.embeddingModel || "hybrid-bm25-bge";
  cfg.rerankModel = kb.rerankModel || "local-cross-rerank";
  cfg.vectorStoreType = kb.vectorStoreType || "MYSQL_HYBRID";
  cfg.vectorEndpoint = kb.vectorEndpoint || "";
  cfg.vectorCollection = kb.vectorCollection || "";
  cfg.vectorApiKey = "";
  cfg.defaultSecurityLevel = kb.defaultSecurityLevel || "INTERNAL";
  cfg.enableOcr = kb.enableOcr !== false;
  cfg.enableQueryRewrite = kb.enableQueryRewrite !== false;
  cfg.enableHallucinationGuard = kb.enableHallucinationGuard !== false;
  probeResult.value = null;
}

async function loadTraces() {
  if (!props.kb?.id) {
    traces.value = [];
    return;
  }
  tracesLoading.value = true;
  try {
    traces.value = await fetchRagQueryTraces(props.kb.id, 30);
  } catch {
    traces.value = [];
  } finally {
    tracesLoading.value = false;
  }
}

watch(
  () => props.kb,
  (val) => {
    syncFromKb(val);
    void loadTraces();
  },
  { immediate: true }
);

async function handleSaveConfig() {
  if (!props.kb?.id) return;
  saving.value = true;
  try {
    await saveKnowledgeBase({
      id: props.kb.id,
      kbName: props.kb.kbName,
      category: props.kb.category,
      remark: props.kb.remark,
      chunkStrategy: cfg.chunkStrategy,
      chunkSize: cfg.chunkSize,
      chunkOverlap: cfg.chunkOverlap,
      embeddingModel: cfg.embeddingModel.trim() || "hybrid-bm25-bge",
      rerankModel: cfg.rerankModel.trim() || "local-cross-rerank",
      vectorStoreType: cfg.vectorStoreType,
      vectorEndpoint: cfg.vectorEndpoint.trim(),
      vectorCollection: cfg.vectorCollection.trim(),
      ...(cfg.vectorApiKey.trim() ? { vectorApiKey: cfg.vectorApiKey.trim() } : {}),
      defaultSecurityLevel: cfg.defaultSecurityLevel,
      enableOcr: cfg.enableOcr,
      enableQueryRewrite: cfg.enableQueryRewrite,
      enableHallucinationGuard: cfg.enableHallucinationGuard
    });
    ElMessage.success("RAG 引擎与向量库配置已保存");
    cfg.vectorApiKey = "";
    emit("updated");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || "保存配置失败");
  } finally {
    saving.value = false;
  }
}

async function handleTestVectorStore() {
  testing.value = true;
  try {
    probeResult.value = await testRagVectorStore({
      vectorStoreType: cfg.vectorStoreType,
      vectorEndpoint: cfg.vectorEndpoint.trim() || undefined,
      vectorCollection: cfg.vectorCollection.trim() || undefined,
      vectorApiKey: cfg.vectorApiKey.trim() || undefined
    });
    if (probeResult.value.reachable) {
      ElMessage.success(probeResult.value.message);
    } else {
      ElMessage.warning(probeResult.value.message);
    }
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || "连通性测试失败");
  } finally {
    testing.value = false;
  }
}

async function handleReindex() {
  if (!props.kb?.id) return;
  reindexing.value = true;
  try {
    const res = await reindexKnowledgeBase(props.kb.id);
    ElMessage.success(
      `索引重建完成：${res.reindexedDocs} 份文档 / ${res.reindexedChunks} 个切片（${res.embeddingEngine} · ${res.durationMs}ms）`
    );
    emit("updated");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || "重建索引失败");
  } finally {
    reindexing.value = false;
  }
}

function stageWidth(part: number, total: number): string {
  const safeTotal = Math.max(1, total);
  return `${Math.max(4, Math.min(100, Math.round((part / safeTotal) * 100)))}%`;
}

function feedbackText(rating: number): string {
  if (rating > 0) return "有用";
  if (rating < 0) return "需改进";
  return "-";
}
</script>

<template>
  <div class="rag-engine-tab">
    <!-- Engine & Vector Store Config -->
    <div class="config-card">
      <div class="card-head">
        <h4>检索、分块与可插拔向量库配置</h4>
        <div class="head-actions">
          <el-button :icon="Connection" :loading="testing" @click="handleTestVectorStore">连通性检测</el-button>
          <el-button :icon="RefreshRight" :loading="reindexing" @click="handleReindex">全量重建索引</el-button>
          <el-button type="primary" :loading="saving" @click="handleSaveConfig">保存配置</el-button>
        </div>
      </div>

      <el-alert
        v-if="probeResult"
        :type="probeResult.reachable ? 'success' : 'warning'"
        :closable="true"
        show-icon
        style="margin-bottom: 12px"
      >
        <template #title>
          {{ probeResult.driverType }} · {{ probeResult.latencyMs }}ms · {{ probeResult.message }}
        </template>
      </el-alert>

      <el-form label-position="top" size="default" class="engine-form">
        <div class="form-grid">
          <el-form-item label="分块策略">
            <el-select v-model="cfg.chunkStrategy" style="width: 100%">
              <el-option label="感知布局分块（保留表格/标题/代码块）" value="LAYOUT_AWARE" />
              <el-option label="父子层级分块（子块召回 + 父块上下文）" value="PARENT_CHILD" />
              <el-option label="语义主题分块（句子相似度边界）" value="SEMANTIC" />
              <el-option label="固定窗口分块（滑动重叠）" value="FIXED" />
            </el-select>
          </el-form-item>

          <el-form-item label="默认文档密级">
            <el-select v-model="cfg.defaultSecurityLevel" style="width: 100%">
              <el-option label="公开（PUBLIC）" value="PUBLIC" />
              <el-option label="内部（INTERNAL）" value="INTERNAL" />
              <el-option label="机密（CONFIDENTIAL）" value="CONFIDENTIAL" />
              <el-option label="绝密（RESTRICTED）" value="RESTRICTED" />
            </el-select>
          </el-form-item>

          <el-form-item label="切片长度 / 重叠字符">
            <div class="inline-pair">
              <el-input-number
                v-model="cfg.chunkSize"
                :min="150"
                :max="2000"
                :step="60"
                controls-position="right"
                class="pair-input"
              />
              <span class="pair-sep">/</span>
              <el-input-number
                v-model="cfg.chunkOverlap"
                :min="0"
                :max="400"
                :step="20"
                controls-position="right"
                class="pair-input"
              />
            </div>
          </el-form-item>

          <el-form-item label="向量存储驱动">
            <el-select v-model="cfg.vectorStoreType" style="width: 100%">
              <el-option label="MySQL 内置混合索引（零依赖默认）" value="MYSQL_HYBRID" />
              <el-option label="Qdrant 独立向量数据库（REST HNSW）" value="QDRANT" />
              <el-option label="PostgreSQL pgvector 扩展" value="PGVECTOR" />
            </el-select>
          </el-form-item>

          <el-form-item label="Embedding 向量模型">
            <el-select v-model="cfg.embeddingModel" filterable allow-create default-first-option style="width: 100%">
              <el-option label="自动 / 本地混合向量 (hybrid-bm25-bge)" value="hybrid-bm25-bge" />
              <el-option label="通义千问 text-embedding-v3 (1024d)" value="text-embedding-v3" />
              <el-option label="OpenAI text-embedding-3-small (1536d)" value="text-embedding-3-small" />
              <el-option label="Ollama 本地 bge-m3 (1024d)" value="bge-m3" />
            </el-select>
          </el-form-item>

          <el-form-item label="Rerank 重排模型">
            <el-select v-model="cfg.rerankModel" filterable allow-create default-first-option style="width: 100%">
              <el-option label="内置交叉词项重排 (local-cross-rerank)" value="local-cross-rerank" />
              <el-option label="通义千问 gte-rerank" value="gte-rerank" />
              <el-option label="BGE-Reranker-v2-M3 (私有/vLLM)" value="BAAI/bge-reranker-v2-m3" />
            </el-select>
          </el-form-item>

          <template v-if="cfg.vectorStoreType !== 'MYSQL_HYBRID'">
            <el-form-item label="向量服务地址">
              <el-input
                v-model="cfg.vectorEndpoint"
                :placeholder="cfg.vectorStoreType === 'QDRANT' ? 'http://127.0.0.1:6333' : 'postgresql://127.0.0.1:5432/rag_db'"
              />
            </el-form-item>
            <el-form-item label="集合 / 表名称">
              <el-input v-model="cfg.vectorCollection" placeholder="留空自动按租户+知识库创建" />
            </el-form-item>
            <el-form-item label="访问密钥 (Vault)">
              <el-input
                v-model="cfg.vectorApiKey"
                type="password"
                show-password
                :placeholder="kb?.hasVectorApiKey ? '已加密存储（留空保持不变）' : '可选，写入时自动 KMS 加密'"
              />
            </el-form-item>
          </template>
        </div>

        <div class="switch-row">
          <div class="switch-item">
            <el-switch v-model="cfg.enableOcr" />
            <span>扫描 PDF / 图片自动 OCR 识别</span>
          </div>
          <div class="switch-item">
            <el-switch v-model="cfg.enableQueryRewrite" />
            <span>多轮对话自动查询改写</span>
          </div>
          <div class="switch-item">
            <el-switch v-model="cfg.enableHallucinationGuard" />
            <span>防提示词注入 + 引用忠实度核验</span>
          </div>
        </div>
      </el-form>
    </div>

    <!-- Online Query Trace Waterfall -->
    <div class="trace-card">
      <div class="card-head">
        <h4>在线检索链路追踪与阶段耗时瀑布 ({{ traces.length }})</h4>
        <el-button size="small" :icon="RefreshRight" :loading="tracesLoading" @click="loadTraces">刷新日志</el-button>
      </div>

      <el-table v-loading="tracesLoading" :data="traces" stripe size="small" style="width: 100%" empty-text="在「混合问答」发起提问后将在此记录全链路耗时与质量指标">
        <el-table-column label="时间" width="118">
          <template #default="{ row }">{{ formatDateTime(row.createdAt, false) }}</template>
        </el-table-column>
        <el-table-column label="用户提问 / 改写" min-width="140" show-overflow-tooltip>
          <template #default="{ row }">
            <div class="q-main">{{ row.rawQuestion }}</div>
            <div v-if="row.rewrittenQuestion && row.rewrittenQuestion !== row.rawQuestion" class="q-rewrite">
              改写：{{ row.rewrittenQuestion }}
            </div>
          </template>
        </el-table-column>
        <el-table-column label="阶段耗时瀑布" width="156">
          <template #default="{ row }">
            <div class="waterfall-wrap">
              <div class="waterfall-bar">
                <span class="seg seg-rw" :style="{ width: stageWidth(row.rewriteMs, row.totalMs) }" :title="`改写 ${row.rewriteMs}ms`" />
                <span class="seg seg-ret" :style="{ width: stageWidth(row.retrieveMs, row.totalMs) }" :title="`检索 ${row.retrieveMs}ms`" />
                <span class="seg seg-rr" :style="{ width: stageWidth(row.rerankMs, row.totalMs) }" :title="`重排 ${row.rerankMs}ms`" />
                <span class="seg seg-llm" :style="{ width: stageWidth(row.llmMs, row.totalMs) }" :title="`生成 ${row.llmMs}ms`" />
              </div>
              <span class="waterfall-txt">{{ row.totalMs }}ms ({{ row.retrieveMs }}/{{ row.rerankMs }}/{{ row.llmMs }})</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="命中 / 忠实度" width="98" align="center">
          <template #default="{ row }">
            <el-tag v-if="row.injectionBlocked" size="small" type="danger">已拦截注入</el-tag>
            <span v-else>{{ row.hitCount }} 条 · {{ (row.faithfulnessScore * 100).toFixed(0) }}%</span>
          </template>
        </el-table-column>
        <el-table-column label="反馈" width="66" align="center">
          <template #default="{ row }">
            <el-tag
              v-if="row.feedbackRating !== 0"
              size="small"
              :type="row.feedbackRating > 0 ? 'success' : 'warning'"
              effect="plain"
            >
              {{ feedbackText(row.feedbackRating) }}
            </el-tag>
            <span v-else class="muted">-</span>
          </template>
        </el-table-column>
      </el-table>
    </div>
  </div>
</template>

<style scoped lang="scss">
.rag-engine-tab {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.config-card,
.trace-card {
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 16px;
  background: #ffffff;
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
  flex-wrap: wrap;

  h4 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
    color: #0f172a;
  }
}

.head-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px 20px;

  :deep(.el-form-item) {
    margin-bottom: 14px;
  }

  :deep(.el-form-item__label) {
    font-size: 12px;
    font-weight: 500;
    color: #475569;
    line-height: 20px;
    padding-bottom: 4px;
    white-space: nowrap;
  }
}

.inline-pair {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.pair-input {
  flex: 1;
  min-width: 0;
}

.pair-sep {
  color: #94a3b8;
  flex-shrink: 0;
}

.switch-row {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  padding-top: 8px;
  border-top: 1px solid #f1f5f9;
}

.switch-item {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: #334155;
}

.q-main {
  font-size: 12px;
  color: #0f172a;
  font-weight: 500;
}

.q-rewrite {
  font-size: 11px;
  color: #2563eb;
}

.waterfall-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.waterfall-bar {
  display: flex;
  height: 7px;
  border-radius: 4px;
  overflow: hidden;
  background: #f1f5f9;
  gap: 1px;
}

.seg {
  height: 100%;
  display: block;
}
.seg-rw { background: #94a3b8; }
.seg-ret { background: #2563eb; }
.seg-rr { background: #0ea5e9; }
.seg-llm { background: #10b981; }

.waterfall-txt {
  font-size: 11px;
  color: #64748b;
  font-variant-numeric: tabular-nums;
}

.muted {
  color: #94a3b8;
}

@media (max-width: 1024px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
