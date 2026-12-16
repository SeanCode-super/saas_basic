<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { useRouter } from "vue-router";
import { fetchFileStorageStatus, type StorageAvailability } from "@/api/modules/file";
import {
  Collection,
  Delete,
  MagicStick,
  Plus,
  RefreshRight,
  Search,
  Upload
} from "@element-plus/icons-vue";
import BaseCard from "@/components/base/BaseCard.vue";
import ControlSurface from "@/components/platform/ControlSurface.vue";
import WorkspacePanel from "@/components/platform/WorkspacePanel.vue";
import {
  askKnowledge,
  deleteKnowledgeDoc,
  fetchKnowledgeBases,
  fetchKnowledgeChunks,
  fetchKnowledgeDocs,
  ingestKnowledgeText,
  reviewDocumentCompliance,
  saveKnowledgeBase,
  uploadKnowledgeDoc,
  type DocumentReviewResponse,
  type KnowledgeAskResponse,
  type KnowledgeBaseRow,
  type KnowledgeChunkRow,
  type KnowledgeDocRow
} from "@/api/modules/ai";

const loading = ref(false);
const kbs = ref<KnowledgeBaseRow[]>([]);
const docs = ref<KnowledgeDocRow[]>([]);
const activeKbId = ref<number | undefined>(undefined);
const activeRightTab = ref<"docs" | "rag" | "review">("docs");

const CATEGORY_LABELS: Record<string, string> = {
  REAL_ESTATE: "房产业务",
  COMPLIANCE: "法务合规",
  OPERATIONS: "运营制度",
  ENGINEERING: "技术研发"
};

function categoryLabel(cat?: string) {
  if (!cat) return "通用";
  return CATEGORY_LABELS[cat.toUpperCase()] || cat;
}

function riskLevelLabel(level?: string) {
  if (level === "HIGH") return "高风险";
  if (level === "MEDIUM") return "中风险";
  return "低风险";
}

function renderSafeAnswerHtml(raw?: string) {
  const escaped = (raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
  return escaped
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

// RAG Ask
const askInput = ref("");
const asking = ref(false);
const askResult = ref<KnowledgeAskResponse | null>(null);
const quickQuestions = computed(() => {
  const cat = (activeKb.value?.category || "").toUpperCase();
  const name = activeKb.value?.kbName || "";
  if (cat === "REAL_ESTATE" || name.includes("房产") || name.includes("楼盘")) {
    return [
      "首套与二套房首付比例和契税新政是多少？",
      "客户嫌总价高或对比周边竞品时怎么回击？",
      "案场报备保护期与防飞单红线有哪些？"
    ];
  }
  if (cat === "OPERATIONS") {
    return [
      "多租户导出什么情况下会触发审批或脱敏？",
      "项目上线交付与数据隔离规范有哪些？"
    ];
  }
  return [
    "商务合同首付款比例与尾款账期红线是多少？",
    "违约赔偿责任上限如何约定？"
  ];
});

// Document Compliance Review
const reviewTitle = ref("某云计算项目补充合作协议（待审版）");
const reviewText = ref(
  "第一条 付款方式：本合同总金额人民币 800,000 元，签署后首付款 10%（即 80,000 元），其余 90% 尾款在项目验收完成 90 天后分期支付。\n"
  + "第二条 违约责任：如乙方交付延期或出现系统故障，乙方须承担甲方全部间接损失及无限连带赔偿责任。\n"
  + "第三条 知识产权：本协议签署之日起，乙方交付的全部源码及通用组件知识产权永久无条件全部归甲方所有。"
);
const reviewing = ref(false);
const reviewResult = ref<DocumentReviewResponse | null>(null);

// Dialogs
const kbDialogVisible = ref(false);
const savingKb = ref(false);
const kbForm = reactive({
  kbName: "",
  category: "COMPLIANCE",
  chunkSize: 480,
  chunkOverlap: 80,
  remark: ""
});

const textDialogVisible = ref(false);
const savingText = ref(false);
const textForm = reactive({
  docName: "",
  fileType: "MD",
  content: ""
});

const chunkDrawerVisible = ref(false);
const chunkDocTitle = ref("");
const chunksLoading = ref(false);
const docChunks = ref<KnowledgeChunkRow[]>([]);
const router = useRouter();
const storageStatus = ref<StorageAvailability | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);
const uploading = ref(false);

const activeKb = computed(() => kbs.value.find((k) => k.id === activeKbId.value));

async function loadKbsAndDocs() {
  loading.value = true;
  try {
    kbs.value = await fetchKnowledgeBases();
    if (!activeKbId.value && kbs.value.length > 0) {
      const preferred =
        kbs.value.find((k) => k.category === "REAL_ESTATE" && (k.docCount || 0) > 0) ||
        kbs.value.find((k) => (k.docCount || 0) > 0) ||
        kbs.value[0];
      activeKbId.value = preferred.id;
    }
    docs.value = await fetchKnowledgeDocs(activeKbId.value);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "加载知识库失败");
  } finally {
    loading.value = false;
  }
}

async function selectKb(id: number) {
  if (activeKbId.value === id) return;
  activeKbId.value = id;
  askResult.value = null;
  askInput.value = "";
  docs.value = await fetchKnowledgeDocs(id);
}

async function handleCreateKb() {
  if (!kbForm.kbName.trim()) {
    ElMessage.warning("请输入知识库名称");
    return;
  }
  savingKb.value = true;
  try {
    const created = await saveKnowledgeBase({
      kbName: kbForm.kbName.trim(),
      category: kbForm.category,
      chunkSize: kbForm.chunkSize,
      chunkOverlap: kbForm.chunkOverlap,
      remark: kbForm.remark
    });
    ElMessage.success(`知识库「${created.kbName}」已创建`);
    kbDialogVisible.value = false;
    kbForm.kbName = "";
    kbForm.remark = "";
    activeKbId.value = created.id;
    await loadKbsAndDocs();
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "创建知识库失败");
  } finally {
    savingKb.value = false;
  }
}

function triggerFilePick() {
  if (storageStatus.value && !storageStatus.value.configured) {
    ElMessage.warning(storageStatus.value.message || "当前未配置可用文件存储源，请先前往「文件中心 -> 存储策略」配置");
    return;
  }
  if (!activeKbId.value) {
    ElMessage.warning("请先在左侧选择目标知识库");
    return;
  }
  fileInputRef.value?.click();
}

async function handleFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || !activeKbId.value) return;
  uploading.value = true;
  try {
    const doc = await uploadKnowledgeDoc(activeKbId.value, file);
    ElMessage.success(`文档「${doc.docName}」已完成解析并切分 ${doc.chunkCount} 个语义块`);
    await loadKbsAndDocs();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || (err instanceof Error ? err.message : "上传解析文档失败"));
  } finally {
    uploading.value = false;
    input.value = "";
  }
}

async function handleIngestText() {
  if (!activeKbId.value || !textForm.docName.trim() || !textForm.content.trim()) {
    ElMessage.warning("请填写文档标题和正文内容");
    return;
  }
  savingText.value = true;
  try {
    const doc = await ingestKnowledgeText({
      kbId: activeKbId.value,
      docName: textForm.docName.trim(),
      fileType: textForm.fileType,
      content: textForm.content.trim()
    });
    ElMessage.success(`文本已索引入库（${doc.chunkCount} 个语义切片）`);
    textDialogVisible.value = false;
    textForm.docName = "";
    textForm.content = "";
    await loadKbsAndDocs();
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "文本入库失败");
  } finally {
    savingText.value = false;
  }
}

async function openChunkInspector(doc: KnowledgeDocRow) {
  chunkDocTitle.value = doc.docName;
  chunkDrawerVisible.value = true;
  chunksLoading.value = true;
  try {
    docChunks.value = await fetchKnowledgeChunks(doc.id);
  } catch {
    docChunks.value = [];
  } finally {
    chunksLoading.value = false;
  }
}

async function handleDeleteDoc(doc: KnowledgeDocRow) {
  try {
    await ElMessageBox.confirm(`确认删除文档「${doc.docName}」及其向量索引切片吗？`, "删除确认", { type: "warning" });
    await deleteKnowledgeDoc(doc.id);
    ElMessage.success("文档及索引已清理");
    await loadKbsAndDocs();
  } catch {
    // cancelled
  }
}

async function handleAsk(custom?: string) {
  const q = (custom ?? askInput.value).trim();
  if (!q) {
    ElMessage.warning("请输入您想检索的制度或业务问题");
    return;
  }
  askInput.value = q;
  asking.value = true;
  try {
    askResult.value = await askKnowledge({
      kbId: activeKbId.value,
      question: q,
      topK: 4
    });
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "混合检索问答失败");
  } finally {
    asking.value = false;
  }
}

async function handleReviewDocument() {
  if (!reviewText.value.trim()) {
    ElMessage.warning("请粘贴待审查的合同或标书条款内容");
    return;
  }
  reviewing.value = true;
  try {
    reviewResult.value = await reviewDocumentCompliance({
      kbId: activeKbId.value,
      documentTitle: reviewTitle.value.trim() || "待审协议",
      documentText: reviewText.value.trim()
    });
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "合同合审失败");
  } finally {
    reviewing.value = false;
  }
}

onMounted(() => {
  void loadKbsAndDocs();
  void fetchFileStorageStatus("AI_KNOWLEDGE")
    .then((res) => {
      storageStatus.value = res;
    })
    .catch(() => {
      storageStatus.value = null;
    });
});
</script>

<template>
  <ControlSurface title="企业知识库">
    <template #actions>
      <el-button :icon="RefreshRight" :loading="loading" @click="loadKbsAndDocs">刷新</el-button>
      <el-button type="primary" :icon="Plus" @click="kbDialogVisible = true">新建知识库</el-button>
    </template>

    <input
      ref="fileInputRef"
      type="file"
      accept=".txt,.md,.csv,.json,.html,.docx,.xlsx"
      style="display: none;"
      @change="handleFileChange"
    >

    <div class="kb-layout">
      <!-- Left: Compact KB List Only -->
      <BaseCard class="kb-sidebar-card">
        <div class="panel-head">
          <h3>知识库 ({{ kbs.length }})</h3>
        </div>
        <div class="kb-list">
          <div
            v-for="kb in kbs"
            :key="kb.id"
            class="kb-card"
            :class="{ 'is-active': kb.id === activeKbId }"
            :title="kb.remark || kb.kbName"
            @click="selectKb(kb.id)"
          >
            <div class="kb-card-top">
              <el-icon class="kb-icon"><Collection /></el-icon>
              <strong class="kb-name">{{ kb.kbName }}</strong>
            </div>
            <div class="kb-card-meta">
              <span class="kb-cat">{{ categoryLabel(kb.category) }}</span>
              <span class="kb-count">{{ kb.docCount }} 篇</span>
            </div>
          </div>
        </div>
      </BaseCard>

      <!-- Right: Unified Main Workspace (Documents | Q&A | Contract Review) -->
      <BaseCard class="rag-workspace">
        <div class="workspace-tabs">
          <div class="workspace-title">
            <strong v-if="activeKb">{{ activeKb.kbName }}</strong>
            <span v-if="activeKb" class="workspace-count">{{ docs.length }} 篇文档</span>
          </div>
          <el-segmented
            v-model="activeRightTab"
            :options="[
              { label: `文档管理 (${docs.length})`, value: 'docs' },
              { label: '知识问答', value: 'rag' },
              { label: '合同审查', value: 'review' }
            ]"
          />
        </div>

        <!-- Tab 1: Full-width Document Management -->
        <template v-if="activeRightTab === 'docs'">
          <div class="docs-toolbar">
            <div class="docs-toolbar-left">
              <el-alert
                v-if="storageStatus && !storageStatus.configured"
                type="warning"
                :closable="false"
                show-icon
              >
                <template #title>
                  <span>未配置可用存储源，文件无法归档保存</span>
                  <el-button link type="primary" size="small" style="margin-left: 8px" @click="router.push('/file/storage')">
                    前往配置
                  </el-button>
                </template>
              </el-alert>
            </div>
            <div class="head-btns">
              <el-button :icon="Upload" :loading="uploading" @click="triggerFilePick">上传文件</el-button>
              <el-button type="primary" plain :icon="Plus" @click="textDialogVisible = true">录入文本</el-button>
            </div>
          </div>

          <el-table v-loading="loading" :data="docs" stripe style="width: 100%">
            <el-table-column prop="docName" label="文档标题" min-width="260" show-overflow-tooltip />
            <el-table-column prop="fileType" label="格式" width="90" align="center">
              <template #default="{ row }">
                <el-tag size="small" type="info" effect="plain">{{ row.fileType || "TXT" }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="chunkCount" label="切片数" width="90" align="center" />
            <el-table-column label="操作" width="130" align="right">
              <template #default="{ row }">
                <el-button link type="primary" size="small" @click="openChunkInspector(row)">查看切片</el-button>
                <el-button link type="danger" size="small" :icon="Delete" @click="handleDeleteDoc(row)" />
              </template>
            </el-table-column>
          </el-table>
        </template>

        <!-- Tab 2: Clean Knowledge Q&A -->
        <template v-else-if="activeRightTab === 'rag'">
          <div class="rag-search-box">
            <el-input
              v-model="askInput"
              size="large"
              placeholder="输入业务、政策或制度问题，按回车检索回答..."
              clearable
              @keyup.enter="handleAsk()"
            >
              <template #prefix>
                <el-icon><Search /></el-icon>
              </template>
              <template #append>
                <el-button type="primary" :loading="asking" @click="handleAsk()">检索回答</el-button>
              </template>
            </el-input>

            <div v-if="!askResult" class="quick-prompts">
              <button
                v-for="q in quickQuestions"
                :key="q"
                type="button"
                class="q-chip"
                @click="handleAsk(q)"
              >
                {{ q }}
              </button>
            </div>
          </div>

          <div v-if="asking || askResult" v-loading="asking" class="rag-answer-area">
            <template v-if="askResult">
              <div class="answer-box">
                <div class="answer-meta">
                  <span class="latency-txt">命中 {{ askResult.citations.length }} 条依据 · 耗时 {{ askResult.latencyMs }} ms</span>
                </div>
                <div class="answer-body" v-html="renderSafeAnswerHtml(askResult.answer)" />
              </div>

              <div v-if="askResult.citations.length" class="citations-grid">
                <div v-for="cit in askResult.citations" :key="cit.chunkId" class="citation-card">
                  <div class="cit-header">
                    <el-tag size="small" type="primary" effect="dark">[{{ cit.citationNo }}]</el-tag>
                    <strong class="cit-doc">《{{ cit.docName }}》</strong>
                    <span class="cit-page">P{{ cit.pageNo }} · {{ cit.sectionTitle || "正文" }}</span>
                  </div>
                  <p class="cit-excerpt">{{ cit.excerpt }}</p>
                </div>
              </div>
            </template>
          </div>
          <el-empty v-else :image-size="64" description="输入问题开始检索" />
        </template>

        <!-- Tab 3: Contract Compliance Review -->
        <template v-else>
          <div class="review-form">
            <div class="review-row">
              <el-input v-model="reviewTitle" placeholder="待审查合同或标书标题" style="max-width: 440px" />
              <el-button type="primary" :icon="MagicStick" :loading="reviewing" @click="handleReviewDocument">
                开始审查
              </el-button>
            </div>
            <el-input
              v-model="reviewText"
              type="textarea"
              :rows="5"
              placeholder="粘贴合同付款、违约赔偿或知识产权条款..."
            />
          </div>

          <div v-if="reviewResult" v-loading="reviewing" class="review-output">
            <div class="review-score-bar">
              <div class="score-badge" :class="reviewResult.highRiskCount > 0 ? 'is-danger' : 'is-safe'">
                <span class="score-num">{{ reviewResult.complianceScore }}</span>
                <span class="score-lbl">合规分</span>
              </div>
              <div class="score-summary">
                <div class="risk-counters">
                  <el-tag type="danger" size="small">高风险 {{ reviewResult.highRiskCount }} 项</el-tag>
                  <el-tag type="warning" size="small">中风险 {{ reviewResult.mediumRiskCount }} 项</el-tag>
                </div>
                <p>{{ reviewResult.summary }}</p>
              </div>
            </div>

            <div class="risk-list">
              <div v-for="(item, idx) in reviewResult.risks" :key="idx" class="risk-card">
                <div class="risk-card-head">
                  <el-tag
                    size="small"
                    :type="item.riskLevel === 'HIGH' ? 'danger' : item.riskLevel === 'MEDIUM' ? 'warning' : 'success'"
                  >
                    {{ riskLevelLabel(item.riskLevel) }} · {{ item.category }}
                  </el-tag>
                  <span class="policy-ref">依据：{{ item.policyCitation }}</span>
                </div>
                <div class="risk-excerpt">原文：{{ item.clauseExcerpt }}</div>
                <div class="risk-issue">风险：{{ item.issueSummary }}</div>
                <div class="risk-fix">建议：{{ item.suggestedRevision }}</div>
              </div>
            </div>
          </div>
        </template>
      </BaseCard>
    </div>

    <!-- Create KB Workspace Panel -->
    <WorkspacePanel v-model="kbDialogVisible" title="新建企业知识库" width="520px" destroy-on-close>
      <el-form label-width="96px">
        <el-form-item label="知识库名称" required>
          <el-input v-model="kbForm.kbName" placeholder="如：研发交付与安全标准库" />
        </el-form-item>
        <el-form-item label="领域分类">
          <el-select v-model="kbForm.category" style="width: 100%">
            <el-option label="房产业务与话术" value="REAL_ESTATE" />
            <el-option label="法务与风控合规" value="COMPLIANCE" />
            <el-option label="产品与运营 SOP" value="OPERATIONS" />
            <el-option label="技术架构与研发规范" value="ENGINEERING" />
          </el-select>
        </el-form-item>
        <el-form-item label="切片长度">
          <el-input-number v-model="kbForm.chunkSize" :min="150" :max="1200" :step="60" />
        </el-form-item>
        <el-form-item label="说明备注">
          <el-input v-model="kbForm.remark" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="kbDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingKb" @click="handleCreateKb">创建知识库</el-button>
      </template>
    </WorkspacePanel>

    <!-- Text Ingest Workspace Panel -->
    <WorkspacePanel v-model="textDialogVisible" title="直接录入企业制度文本" width="600px" destroy-on-close>
      <el-form label-width="88px">
        <el-form-item label="文档标题" required>
          <el-input v-model="textForm.docName" placeholder="如：售后 SLA 响应与赔付规范.md" />
        </el-form-item>
        <el-form-item label="正文内容" required>
          <el-input
            v-model="textForm.content"
            type="textarea"
            :rows="7"
            placeholder="支持 # 标题分段，系统将按段落与滑窗自动切分并生成混合检索向量..."
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="textDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingText" @click="handleIngestText">切分并建索引</el-button>
      </template>
    </WorkspacePanel>

    <!-- Chunk Inspector Drawer -->
    <el-drawer v-model="chunkDrawerVisible" :title="`语义切片透视 · ${chunkDocTitle}`" size="520px">
      <div v-loading="chunksLoading" class="chunk-drawer-list">
        <div v-for="ch in docChunks" :key="ch.id" class="chunk-item">
          <div class="chunk-meta">
            <el-tag size="small" type="info">#{{ ch.chunkIndex + 1 }} · 第 {{ ch.pageNo }} 页</el-tag>
            <strong>{{ ch.sectionTitle || "正文段落" }}</strong>
          </div>
          <p class="chunk-content">{{ ch.content }}</p>
          <div v-if="ch.keywords" class="chunk-kws">关键词：{{ ch.keywords }}</div>
        </div>
      </div>
    </el-drawer>
  </ControlSurface>
</template>

<style scoped lang="scss">
.kb-layout {
  display: grid;
  grid-template-columns: 272px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

.kb-sidebar-card {
  position: sticky;
  top: 12px;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;

  h3 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
    color: var(--sb-text-primary, #0f172a);
  }
}

.head-btns {
  display: flex;
  gap: 8px;
}

.kb-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.kb-card {
  padding: 10px 12px;
  border-radius: 10px;
  background: transparent;
  border: 1px solid transparent;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease;

  &:hover {
    background: var(--sb-hover-bg, #f8fafc);
    border-color: var(--sb-border-color, #e2e8f0);
  }

  &.is-active {
    border-color: rgba(37, 99, 235, 0.28);
    background: rgba(37, 99, 235, 0.06);
  }
}

.kb-card-top {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 4px;
  color: var(--sb-text-primary, #0f172a);
}

.kb-icon {
  color: var(--sb-primary-color, #2563eb);
  flex-shrink: 0;
}

.kb-name {
  font-size: 13.5px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kb-card-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--sb-text-tertiary, #64748b);
  padding-left: 21px;
}

.kb-count {
  font-variant-numeric: tabular-nums;
}

.workspace-tabs {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--sb-border-color, #e2e8f0);
  flex-wrap: wrap;
  gap: 10px;
}

.workspace-title {
  display: flex;
  align-items: baseline;
  gap: 8px;

  strong {
    font-size: 15px;
    font-weight: 700;
    color: var(--sb-text-primary, #0f172a);
  }
}

.workspace-count {
  font-size: 12px;
  color: var(--sb-text-tertiary, #64748b);
}

.docs-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}

.docs-toolbar-left {
  flex: 1;
  min-width: 0;
}

.quick-prompts {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.q-chip {
  appearance: none;
  border: 1px solid var(--sb-border-color, #e2e8f0);
  background: var(--sb-hover-bg, #f8fafc);
  color: var(--sb-text-secondary, #334155);
  border-radius: 999px;
  padding: 5px 12px;
  font-size: 12.5px;
  cursor: pointer;
  transition: all 0.16s ease;

  &:hover {
    border-color: rgba(37, 99, 235, 0.35);
    color: var(--sb-primary-color, #2563eb);
    background: rgba(37, 99, 235, 0.06);
  }
}

.answer-box {
  margin-top: 16px;
  padding: 16px;
  border-radius: 12px;
  background: rgba(239, 246, 255, 0.94);
  border: 1px solid #bfdbfe;
}

.answer-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.latency-txt {
  font-size: 12px;
  color: #475569;
}

.answer-body {
  font-size: 14px;
  line-height: 1.7;
  white-space: pre-wrap;
  color: #0f172a;
}

.citations-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 14px;
}

.citation-card {
  padding: 12px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
}

.cit-header {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 6px;
  font-size: 12px;
  color: #0f172a;
}

.cit-page,
.cit-score {
  color: #475569;
}

.cit-excerpt {
  margin: 0;
  font-size: 12px;
  color: #334155;
  line-height: 1.5;
}

.review-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.review-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.review-output {
  margin-top: 16px;
}

.review-score-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  margin-bottom: 12px;
}

.score-badge {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 68px;
  height: 68px;
  border-radius: 12px;
  color: #fff;
  flex-shrink: 0;

  &.is-danger {
    background: linear-gradient(135deg, #dc2626, #ef4444);
  }

  &.is-safe {
    background: linear-gradient(135deg, #059669, #10b981);
  }
}

.score-num {
  font-size: 22px;
  font-weight: 700;
}

.score-lbl {
  font-size: 11px;
}

.score-summary p {
  margin: 6px 0 0;
  font-size: 13px;
  color: #334155;
}

.risk-counters {
  display: flex;
  gap: 8px;
}

.risk-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.risk-card {
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid rgba(148 163 184 / 0.25);
  background: #fff;
}

.risk-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}

.policy-ref {
  font-size: 12px;
  color: #475569;
}

.risk-excerpt,
.risk-issue,
.risk-fix {
  font-size: 12px;
  line-height: 1.55;
  margin-top: 4px;
  color: #334155;
}

.risk-fix {
  color: #0f766e;
  font-weight: 500;
}

.chunk-drawer-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.chunk-item {
  padding: 12px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
}

.chunk-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.chunk-content {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
}

.chunk-kws {
  margin-top: 6px;
  font-size: 11px;
  color: #475569;
}

@media (max-width: 1100px) {
  .kb-layout,
  .citations-grid {
    grid-template-columns: 1fr;
  }
}
</style>
