<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { useRouter } from "vue-router";
import { fetchFileStorageStatus, type StorageAvailability } from "@/api/modules/file";
import {
  Collection,
  Delete,
  Lock,
  MagicStick,
  Plus,
  Refresh,
  RefreshRight,
  Search,
  Upload
} from "@element-plus/icons-vue";
import BaseCard from "@/components/base/BaseCard.vue";
import ControlSurface from "@/components/platform/ControlSurface.vue";
import WorkspacePanel from "@/components/platform/WorkspacePanel.vue";
import RagEvaluationTab from "./components/RagEvaluationTab.vue";
import RagEngineObservabilityTab from "./components/RagEngineObservabilityTab.vue";
import {
  askKnowledge,
  deleteKnowledgeDoc,
  fetchKnowledgeBases,
  fetchKnowledgeChunks,
  fetchKnowledgeDocs,
  ingestKnowledgeText,
  reviewDocumentCompliance,
  saveKnowledgeBase,
  submitRagTraceFeedback,
  syncRealEstateKnowledgeBase,
  updateKnowledgeDocAcl,
  uploadKnowledgeDoc,
  type DocumentReviewResponse,
  type KnowledgeAskResponse,
  type KnowledgeBaseRow,
  type KnowledgeChunkRow,
  type KnowledgeDocRow
} from "@/api/modules/ai";

const loading = ref(false);
const syncingRealEstate = ref(false);
const kbs = ref<KnowledgeBaseRow[]>([]);
const docs = ref<KnowledgeDocRow[]>([]);
const activeKbId = ref<number | undefined>(undefined);
const activeRightTab = ref<"docs" | "rag" | "review" | "eval" | "engine">("docs");

const CATEGORY_LABELS: Record<string, string> = {
  REAL_ESTATE: "房产业务",
  COMPLIANCE: "法务合规",
  OPERATIONS: "运营制度",
  ENGINEERING: "技术研发"
};

const VISIBILITY_LABELS: Record<string, string> = {
  ALL: "全员可见",
  DEPT: "指定部门",
  ROLE: "指定角色",
  MANAGEMENT_ONLY: "仅管理层"
};

const SECURITY_LABELS: Record<string, string> = {
  PUBLIC: "公开",
  INTERNAL: "内部",
  CONFIDENTIAL: "机密",
  RESTRICTED: "绝密"
};

const PARSE_MODE_LABELS: Record<string, string> = {
  TEXT: "文本",
  TABLE_MARKDOWN: "表格结构",
  LAYOUT_PPTX: "幻灯片",
  PDF_LAYOUT: "PDF 版式",
  OCR_LOCAL: "OCR 识别",
  HTML_CLEAN: "网页清洗",
  PDF_BASIC: "PDF 文本"
};

function categoryLabel(cat?: string) {
  if (!cat) return "通用";
  return CATEGORY_LABELS[cat.toUpperCase()] || cat;
}

function visibilityLabel(scope?: string) {
  if (!scope) return "全员可见";
  return VISIBILITY_LABELS[scope.toUpperCase()] || scope;
}

function securityLabel(level?: string) {
  if (!level) return "内部";
  return SECURITY_LABELS[level.toUpperCase()] || level;
}

function securityTagType(level?: string): "info" | "success" | "warning" | "danger" {
  const u = (level || "INTERNAL").toUpperCase();
  if (u === "RESTRICTED") return "danger";
  if (u === "CONFIDENTIAL") return "warning";
  if (u === "PUBLIC") return "success";
  return "info";
}

function parseModeLabel(mode?: string) {
  if (!mode) return "文本";
  return PARSE_MODE_LABELS[mode.toUpperCase()] || mode;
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

// Multi-turn Grounded RAG Ask
const askInput = ref("");
const asking = ref(false);
const askResult = ref<KnowledgeAskResponse | null>(null);
const conversationHistory = ref<string[]>([]);
const enableQueryRewrite = ref(true);
const enableRerank = ref(true);
const feedbackSubmitting = ref(false);
const feedbackGiven = ref<Record<number, number>>({});

const activeKb = computed(() => kbs.value.find((k) => k.id === activeKbId.value));
const isRealEstateKb = computed(() => {
  const cat = (activeKb.value?.category || "").toUpperCase();
  const code = (activeKb.value?.kbCode || "").toLowerCase();
  return cat === "REAL_ESTATE" || code.includes("re-sales");
});

const quickQuestions = computed(() => {
  const cat = (activeKb.value?.category || "").toUpperCase();
  const name = activeKb.value?.kbName || "";
  if (cat === "REAL_ESTATE" || name.includes("房产") || name.includes("楼盘")) {
    return [
      "首套与二套房首付比例和契税新政是多少？",
      "客户嫌总价高或对比周边竞品时怎么回击？",
      "当前在售楼盘和主力户型有哪些？",
      "项目分佣方案与底价特批红线是什么？"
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

// Dialogs & Drawers
const kbDialogVisible = ref(false);
const savingKb = ref(false);
const kbForm = reactive({
  kbName: "",
  category: "COMPLIANCE",
  chunkStrategy: "LAYOUT_AWARE",
  chunkSize: 480,
  chunkOverlap: 80,
  defaultSecurityLevel: "INTERNAL",
  remark: ""
});

const textDialogVisible = ref(false);
const savingText = ref(false);
const textForm = reactive({
  docName: "",
  fileType: "MD",
  visibilityScope: "ALL",
  securityLevel: "INTERNAL",
  allowedDeptIds: "",
  allowedRoleCodes: "",
  content: ""
});

const aclDialogVisible = ref(false);
const savingAcl = ref(false);
const aclEditingDoc = ref<KnowledgeDocRow | null>(null);
const aclForm = reactive({
  visibilityScope: "ALL",
  securityLevel: "INTERNAL",
  allowedDeptIds: "",
  allowedRoleCodes: ""
});

const chunkDrawerVisible = ref(false);
const chunkDocTitle = ref("");
const chunksLoading = ref(false);
const docChunks = ref<KnowledgeChunkRow[]>([]);
const router = useRouter();
const storageStatus = ref<StorageAvailability | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);
const uploading = ref(false);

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
  conversationHistory.value = [];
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
      chunkStrategy: kbForm.chunkStrategy,
      chunkSize: kbForm.chunkSize,
      chunkOverlap: kbForm.chunkOverlap,
      defaultSecurityLevel: kbForm.defaultSecurityLevel,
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
    ElMessage.warning(storageStatus.value.message || "当前未配置可用文件存储源，请先前往「文件中心 - 存储策略」配置");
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
    const doc = await uploadKnowledgeDoc(activeKbId.value, file, {
      visibilityScope: "ALL",
      securityLevel: activeKb.value?.defaultSecurityLevel || "INTERNAL"
    });
    ElMessage.success(
      `文档「${doc.docName}」已完成解析（${parseModeLabel(doc.parseMode)}），生成 ${doc.chunkCount} 个切片`
    );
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
      visibilityScope: textForm.visibilityScope,
      securityLevel: textForm.securityLevel,
      allowedDeptIds: textForm.allowedDeptIds.trim() || undefined,
      allowedRoleCodes: textForm.allowedRoleCodes.trim() || undefined,
      content: textForm.content.trim()
    });
    ElMessage.success(`文本已索引入库（${doc.chunkCount} 个语义切片）`);
    textDialogVisible.value = false;
    textForm.docName = "";
    textForm.content = "";
    textForm.visibilityScope = "ALL";
    textForm.securityLevel = "INTERNAL";
    textForm.allowedDeptIds = "";
    textForm.allowedRoleCodes = "";
    await loadKbsAndDocs();
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "文本入库失败");
  } finally {
    savingText.value = false;
  }
}

function openAclDialog(doc: KnowledgeDocRow) {
  aclEditingDoc.value = doc;
  aclForm.visibilityScope = doc.visibilityScope || "ALL";
  aclForm.securityLevel = doc.securityLevel || "INTERNAL";
  aclForm.allowedDeptIds = doc.allowedDeptIds || "";
  aclForm.allowedRoleCodes = doc.allowedRoleCodes || "";
  aclDialogVisible.value = true;
}

async function handleSaveDocAcl() {
  if (!aclEditingDoc.value) return;
  savingAcl.value = true;
  try {
    await updateKnowledgeDocAcl(aclEditingDoc.value.id, {
      visibilityScope: aclForm.visibilityScope,
      securityLevel: aclForm.securityLevel,
      allowedDeptIds: aclForm.allowedDeptIds.trim() || undefined,
      allowedRoleCodes: aclForm.allowedRoleCodes.trim() || undefined
    });
    ElMessage.success("文档访问权限与密级已更新，检索预过滤即时生效");
    aclDialogVisible.value = false;
    await loadKbsAndDocs();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || "更新文档权限失败");
  } finally {
    savingAcl.value = false;
  }
}

async function handleSyncRealEstateLive() {
  syncingRealEstate.value = true;
  try {
    const res = await syncRealEstateKnowledgeBase();
    ElMessage.success(res.message || "房产实时业务数据已同步");
    await loadKbsAndDocs();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || "同步房产业务数据失败");
  } finally {
    syncingRealEstate.value = false;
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
    const res = await askKnowledge({
      kbId: activeKbId.value,
      question: q,
      topK: 4,
      conversationHistory: conversationHistory.value.slice(-4),
      enableQueryRewrite: enableQueryRewrite.value,
      enableRerank: enableRerank.value
    });
    askResult.value = res;
    if (!res.injectionBlocked) {
      conversationHistory.value = [...conversationHistory.value.slice(-5), q];
    }
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "混合检索问答失败");
  } finally {
    asking.value = false;
  }
}

function clearConversation() {
  conversationHistory.value = [];
  askResult.value = null;
  askInput.value = "";
}

async function handleTraceFeedback(rating: 1 | -1) {
  const traceId = askResult.value?.traceId;
  if (!traceId) return;
  feedbackSubmitting.value = true;
  try {
    await submitRagTraceFeedback(traceId, rating);
    feedbackGiven.value = { ...feedbackGiven.value, [traceId]: rating };
    ElMessage.success(rating > 0 ? "已记录正向质量反馈" : "已记录改进反馈，将进入评测回归队列");
  } catch {
    ElMessage.error("提交反馈失败");
  } finally {
    feedbackSubmitting.value = false;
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
      accept=".pdf,.docx,.pptx,.xlsx,.xls,.txt,.md,.csv,.json,.html,.htm,.png,.jpg,.jpeg,.webp"
      style="display: none;"
      @change="handleFileChange"
    >

    <div class="kb-layout">
      <!-- Left: Compact KB List -->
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
              <span class="kb-count">{{ kb.docCount }} 篇 · {{ kb.chunkCount }} 块</span>
            </div>
          </div>
        </div>
      </BaseCard>

      <!-- Right: 5-Tab Enterprise RAG V2 Workspace -->
      <BaseCard class="rag-workspace">
        <div class="workspace-tabs">
          <div class="workspace-title">
            <strong v-if="activeKb">{{ activeKb.kbName }}</strong>
            <el-tag v-if="activeKb?.vectorStoreType" size="small" type="info" effect="plain">
              {{ activeKb.vectorStoreType === "QDRANT" ? "Qdrant 向量库" : activeKb.vectorStoreType === "PGVECTOR" ? "pgvector" : "混合索引" }}
            </el-tag>
          </div>
          <el-segmented
            v-model="activeRightTab"
            :options="[
              { label: `文档与权限 (${docs.length})`, value: 'docs' },
              { label: '混合问答', value: 'rag' },
              { label: '合同审查', value: 'review' },
              { label: '评测基准', value: 'eval' },
              { label: '引擎与追踪', value: 'engine' }
            ]"
          />
        </div>

        <!-- Tab 1: Documents, Multimodal Parse & ACL -->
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
              <el-button
                v-if="isRealEstateKb"
                :icon="Refresh"
                :loading="syncingRealEstate"
                @click="handleSyncRealEstateLive"
              >
                同步实时房产数据
              </el-button>
              <el-button :icon="Upload" :loading="uploading" @click="triggerFilePick">
                上传文件 (PDF/Office/图)
              </el-button>
              <el-button type="primary" plain :icon="Plus" @click="textDialogVisible = true">录入文本</el-button>
            </div>
          </div>

          <el-table v-loading="loading" :data="docs" stripe style="width: 100%">
            <el-table-column prop="docName" label="文档标题" min-width="230" show-overflow-tooltip>
              <template #default="{ row }">
                <div class="doc-name-cell">
                  <span class="doc-title-txt">{{ row.docName }}</span>
                  <span v-if="row.docVersion && row.docVersion > 1" class="doc-ver">v{{ row.docVersion }}</span>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="解析 / 格式" width="124" align="center">
              <template #default="{ row }">
                <el-tag size="small" type="info" effect="plain">
                  {{ row.fileType || "TXT" }} · {{ parseModeLabel(row.parseMode) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="可见范围 / 密级" width="152" align="center">
              <template #default="{ row }">
                <div class="acl-badges">
                  <el-tag
                    size="small"
                    :type="row.visibilityScope === 'MANAGEMENT_ONLY' ? 'warning' : 'info'"
                    effect="plain"
                  >
                    {{ visibilityLabel(row.visibilityScope) }}
                  </el-tag>
                  <el-tag size="small" :type="securityTagType(row.securityLevel)" effect="light">
                    {{ securityLabel(row.securityLevel) }}
                  </el-tag>
                </div>
              </template>
            </el-table-column>
            <el-table-column prop="chunkCount" label="切片" width="68" align="center" />
            <el-table-column label="操作" width="170" align="right">
              <template #default="{ row }">
                <el-button link type="primary" size="small" :icon="Lock" @click="openAclDialog(row)">权限</el-button>
                <el-button link type="primary" size="small" @click="openChunkInspector(row)">切片</el-button>
                <el-button link type="danger" size="small" :icon="Delete" @click="handleDeleteDoc(row)" />
              </template>
            </el-table-column>
          </el-table>
        </template>

        <!-- Tab 2: Multi-Turn Grounded Knowledge Q&A -->
        <template v-else-if="activeRightTab === 'rag'">
          <div class="rag-search-box">
            <el-input
              v-model="askInput"
              size="large"
              placeholder="输入业务、政策或制度问题，支持连续追问自动改写..."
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

            <div class="rag-options-row">
              <div class="rag-toggles">
                <el-checkbox v-model="enableQueryRewrite" size="small">多轮查询改写</el-checkbox>
                <el-checkbox v-model="enableRerank" size="small">重排精筛 (Rerank)</el-checkbox>
                <span v-if="conversationHistory.length" class="history-pill">
                  已记忆 {{ conversationHistory.length }} 轮上下文
                  <el-button link type="primary" size="small" @click="clearConversation">清空</el-button>
                </span>
              </div>
            </div>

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
              <!-- Pipeline Telemetry & Security Pill -->
              <div class="pipeline-meta-strip">
                <el-tag v-if="askResult.injectionBlocked" size="small" type="danger">防提示词注入已拦截</el-tag>
                <el-tag v-else-if="askResult.hallucinationFlagged" size="small" type="warning">低证据忠实度提示</el-tag>
                <el-tag v-else size="small" type="success" effect="plain">
                  忠实度 {{ ((askResult.faithfulnessScore ?? 1) * 100).toFixed(0) }}%
                </el-tag>
                <span v-if="askResult.aclFilterSummary" class="meta-chip">{{ askResult.aclFilterSummary }}</span>
                <span class="meta-chip">
                  改写 {{ askResult.rewriteMs ?? 0 }}ms · 检索 {{ askResult.retrieveMs ?? 0 }}ms · 重排 {{ askResult.rerankMs ?? 0 }}ms · 生成 {{ askResult.llmMs ?? 0 }}ms
                </span>
              </div>

              <div
                v-if="askResult.rewrittenQuestion && askResult.rewrittenQuestion !== askResult.question"
                class="rewrite-banner"
              >
                多轮查询改写：<strong>{{ askResult.rewrittenQuestion }}</strong>
              </div>

              <div class="answer-box" :class="{ 'is-blocked': askResult.injectionBlocked }">
                <div class="answer-meta">
                  <span class="latency-txt">
                    命中 {{ askResult.citations.length }} 条依据 · 总耗时 {{ askResult.latencyMs }} ms
                    · {{ askResult.vectorStoreType || "MYSQL_HYBRID" }} / {{ askResult.rerankEngine || "LOCAL" }}
                  </span>
                  <div v-if="askResult.traceId && !askResult.injectionBlocked" class="feedback-btns">
                    <el-button
                      size="small"
                      :type="feedbackGiven[askResult.traceId] === 1 ? 'success' : 'default'"
                      :plain="feedbackGiven[askResult.traceId] !== 1"
                      :loading="feedbackSubmitting"
                      @click="handleTraceFeedback(1)"
                    >
                      {{ feedbackGiven[askResult.traceId] === 1 ? "已标记准确" : "回答准确" }}
                    </el-button>
                    <el-button
                      size="small"
                      :type="feedbackGiven[askResult.traceId] === -1 ? 'warning' : 'default'"
                      :plain="feedbackGiven[askResult.traceId] !== -1"
                      :loading="feedbackSubmitting"
                      @click="handleTraceFeedback(-1)"
                    >
                      {{ feedbackGiven[askResult.traceId] === -1 ? "已标记需改进" : "需改进" }}
                    </el-button>
                  </div>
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
          <el-empty v-else :image-size="64" description="输入问题开始混合检索问答" />
        </template>

        <!-- Tab 3: Contract Compliance Review -->
        <template v-else-if="activeRightTab === 'review'">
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

        <!-- Tab 4: Golden Dataset RAG Evaluation Workbench -->
        <RagEvaluationTab v-else-if="activeRightTab === 'eval'" :kb-id="activeKbId" :kb-name="activeKb?.kbName" />

        <!-- Tab 5: Engine, Vector Store & Online Trace Waterfall -->
        <RagEngineObservabilityTab v-else :kb="activeKb" @updated="loadKbsAndDocs" />
      </BaseCard>
    </div>

    <!-- Create KB Workspace Panel -->
    <WorkspacePanel v-model="kbDialogVisible" title="新建企业知识库" width="540px" destroy-on-close>
      <el-form label-width="102px">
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
        <el-form-item label="分块策略">
          <el-select v-model="kbForm.chunkStrategy" style="width: 100%">
            <el-option label="感知布局分块（推荐，保留表格/标题）" value="LAYOUT_AWARE" />
            <el-option label="父子层级分块（高精度召回 + 完整上下文）" value="PARENT_CHILD" />
            <el-option label="语义主题分块（自动识别段落主题边界）" value="SEMANTIC" />
            <el-option label="固定窗口分块" value="FIXED" />
          </el-select>
        </el-form-item>
        <el-form-item label="默认文档密级">
          <el-select v-model="kbForm.defaultSecurityLevel" style="width: 100%">
            <el-option label="公开 (PUBLIC)" value="PUBLIC" />
            <el-option label="内部 (INTERNAL)" value="INTERNAL" />
            <el-option label="机密 (CONFIDENTIAL)" value="CONFIDENTIAL" />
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

    <!-- Text Ingest Workspace Panel (with ACL controls) -->
    <WorkspacePanel v-model="textDialogVisible" title="录入企业文档与权限设置" width="620px" destroy-on-close>
      <el-form label-width="92px">
        <el-form-item label="文档标题" required>
          <el-input v-model="textForm.docName" placeholder="如：2026渠道底价审批与佣金政策.md" />
        </el-form-item>
        <div class="acl-form-row">
          <el-form-item label="可见范围" style="flex: 1">
            <el-select v-model="textForm.visibilityScope" style="width: 100%">
              <el-option label="全员可见" value="ALL" />
              <el-option label="仅管理层可见" value="MANAGEMENT_ONLY" />
              <el-option label="指定部门可见" value="DEPT" />
              <el-option label="指定角色可见" value="ROLE" />
            </el-select>
          </el-form-item>
          <el-form-item label="安全密级" style="flex: 1">
            <el-select v-model="textForm.securityLevel" style="width: 100%">
              <el-option label="公开 (PUBLIC)" value="PUBLIC" />
              <el-option label="内部 (INTERNAL)" value="INTERNAL" />
              <el-option label="机密 (CONFIDENTIAL)" value="CONFIDENTIAL" />
              <el-option label="绝密 (RESTRICTED)" value="RESTRICTED" />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item v-if="textForm.visibilityScope === 'DEPT'" label="允许部门 ID">
          <el-input v-model="textForm.allowedDeptIds" placeholder="逗号分隔，例如 1,2" />
        </el-form-item>
        <el-form-item v-if="textForm.visibilityScope === 'ROLE'" label="允许角色编码">
          <el-input v-model="textForm.allowedRoleCodes" placeholder="逗号分隔，例如 sales_director,platform_super_admin" />
        </el-form-item>
        <el-form-item label="正文内容" required>
          <el-input
            v-model="textForm.content"
            type="textarea"
            :rows="7"
            placeholder="支持 # 标题分段与 Markdown 表格，系统将按所选分块策略切分并写入检索索引..."
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="textDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingText" @click="handleIngestText">切分并建索引</el-button>
      </template>
    </WorkspacePanel>

    <!-- Document ACL Editor Panel -->
    <WorkspacePanel v-model="aclDialogVisible" title="配置文档级 ACL 与密级" width="520px" destroy-on-close>
      <el-form label-width="96px">
        <el-form-item label="目标文档">
          <strong>{{ aclEditingDoc?.docName }}</strong>
        </el-form-item>
        <el-form-item label="可见范围">
          <el-select v-model="aclForm.visibilityScope" style="width: 100%">
            <el-option label="全员可见（租户内全部成员可检索）" value="ALL" />
            <el-option label="仅管理层可见（阻断普通顾问检索）" value="MANAGEMENT_ONLY" />
            <el-option label="指定部门可见" value="DEPT" />
            <el-option label="指定角色可见" value="ROLE" />
          </el-select>
        </el-form-item>
        <el-form-item label="安全密级">
          <el-select v-model="aclForm.securityLevel" style="width: 100%">
            <el-option label="公开 (PUBLIC)" value="PUBLIC" />
            <el-option label="内部 (INTERNAL · 顾问与员工可读)" value="INTERNAL" />
            <el-option label="机密 (CONFIDENTIAL · 仅管理层可读)" value="CONFIDENTIAL" />
            <el-option label="绝密 (RESTRICTED · 仅超管可读)" value="RESTRICTED" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="aclForm.visibilityScope === 'DEPT'" label="部门 ID 列表">
          <el-input v-model="aclForm.allowedDeptIds" placeholder="逗号分隔，例如 2,3" />
        </el-form-item>
        <el-form-item v-if="aclForm.visibilityScope === 'ROLE'" label="角色编码列表">
          <el-input v-model="aclForm.allowedRoleCodes" placeholder="逗号分隔，例如 sales_director,tenant_admin" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="aclDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingAcl" @click="handleSaveDocAcl">保存权限策略</el-button>
      </template>
    </WorkspacePanel>

    <!-- Chunk Inspector Drawer -->
    <el-drawer v-model="chunkDrawerVisible" :title="`语义切片透视 · ${chunkDocTitle}`" size="560px">
      <div v-loading="chunksLoading" class="chunk-drawer-list">
        <div v-for="ch in docChunks" :key="ch.id" class="chunk-item">
          <div class="chunk-meta">
            <el-tag size="small" type="info">#{{ ch.chunkIndex + 1 }} · 第 {{ ch.pageNo }} 页</el-tag>
            <el-tag v-if="ch.parentChunkIndex !== null && ch.parentChunkIndex !== undefined" size="small" type="success" effect="plain">
              父块 #{{ ch.parentChunkIndex + 1 }}
            </el-tag>
            <el-tag v-if="ch.embeddingDims" size="small" type="info" effect="plain">
              {{ ch.embeddingModel || "local" }} · {{ ch.embeddingDims }}d
            </el-tag>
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
  grid-template-columns: 244px minmax(0, 1fr);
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
  flex-wrap: wrap;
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
  align-items: center;
  gap: 8px;

  strong {
    font-size: 15px;
    font-weight: 700;
    color: var(--sb-text-primary, #0f172a);
  }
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

.doc-name-cell {
  display: flex;
  align-items: center;
  gap: 6px;
}

.doc-ver {
  font-size: 11px;
  color: #2563eb;
  background: #eff6ff;
  border-radius: 4px;
  padding: 0 5px;
}

.acl-badges {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.acl-form-row {
  display: flex;
  gap: 12px;
}

.rag-options-row {
  margin-top: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.rag-toggles {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.history-pill {
  font-size: 12px;
  color: #475569;
  display: inline-flex;
  align-items: center;
  gap: 4px;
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

.pipeline-meta-strip {
  margin-top: 14px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.meta-chip {
  font-size: 12px;
  color: #475569;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 2px 8px;
  font-variant-numeric: tabular-nums;
}

.rewrite-banner {
  margin-top: 10px;
  padding: 8px 12px;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  font-size: 12.5px;
  color: #334155;
}

.answer-box {
  margin-top: 12px;
  padding: 16px;
  border-radius: 12px;
  background: rgba(239, 246, 255, 0.94);
  border: 1px solid #bfdbfe;

  &.is-blocked {
    background: #fef2f2;
    border-color: #fecaca;
  }
}

.answer-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
  flex-wrap: wrap;
}

.feedback-btns {
  display: flex;
  gap: 6px;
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

.cit-page {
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
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 6px;
}

.chunk-content {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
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
