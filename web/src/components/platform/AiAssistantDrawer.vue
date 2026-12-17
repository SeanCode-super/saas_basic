<script setup lang="ts">
import { ref, reactive, nextTick, onMounted, computed } from "vue";
import { useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import {
  Close,
  Delete,
  DocumentCopy,
  Loading,
  Position,
  Cpu,
  Star,
  Setting
} from "@element-plus/icons-vue";
import { fetchPublicAiModels } from "@/api/modules/ai";
import { useAuthStore } from "@/stores/modules/auth";
import { renderSafeMarkdown } from "@/utils/safe-markdown";

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: string;
}

interface ModelOption {
  id: string;
  name: string;
  vendor: string;
  contextWindow?: string;
  status?: string;
  isDefault?: boolean;
  hasApiKey?: boolean;
}

const router = useRouter();
const authStore = useAuthStore();
const visible = ref(false);
const loading = ref(false);
const selectedModel = ref("deepseek-chat");
const inputPrompt = ref("");
const chatScrollRef = ref<HTMLElement | null>(null);
let streamAbortController: AbortController | null = null;

const models = ref<ModelOption[]>([
  { id: "deepseek-chat", name: "DeepSeek-V3 (通用旗舰)", vendor: "DeepSeek", hasApiKey: false },
  { id: "deepseek-reasoner", name: "DeepSeek-R1 (深度思考)", vendor: "DeepSeek", hasApiKey: false },
  { id: "gpt-4o-mini", name: "OpenAI GPT-4o Mini (极速)", vendor: "OpenAI", hasApiKey: false },
  { id: "qwen-max", name: "通义千问 Qwen-Max", vendor: "Alibaba", hasApiKey: false }
]);

const currentModelMeta = computed(() => {
  return models.value.find((m) => m.id === selectedModel.value) || models.value[0];
});

async function loadDynamicModels() {
  try {
    const list = await fetchPublicAiModels();
    if (list && list.length > 0) {
      models.value = list;
      if (!models.value.some((m) => m.id === selectedModel.value)) {
        const defaultOne = models.value.find((m) => m.isDefault);
        selectedModel.value = defaultOne ? defaultOne.id : models.value[0].id;
      }
    }
  } catch {
    // Keep fallback list
  }
}

function goToAiConfig() {
  visible.value = false;
  router.push("/system/ai-models");
}

function goToDataCopilot() {
  visible.value = false;
  router.push("/ai/data-copilot");
}

function goToDownloadCenter() {
  visible.value = false;
  router.push("/file/download-center");
}

onMounted(() => {
  loadDynamicModels();
});

const quickPrompts = [
  "汇总本月签约、回款与去化率关键指标",
  "排查逾期未跟进高意向客户并给出跟进建议",
  "整理当前待我审批的业务单据优先级",
  "对比各在售项目的带看转化与去化表现"
];

const messages = ref<ChatMessageItem[]>([
  {
    id: "welcome",
    role: "assistant",
    content: "您好，我是 **天枢 AI 经营助手**。\n\n我可以协助您快速检索经营指标、分析客户转化与项目去化、梳理审批待办，并基于企业知识库生成规范业务文案。请在下方直接提问或点选常用场景。",
    timestamp: new Date().toLocaleTimeString()
  }
]);

function openDrawer() {
  visible.value = true;
  loadDynamicModels();
  scrollToBottom();
}

function clearChat() {
  messages.value = [
    {
      id: "welcome",
      role: "assistant",
      content: "对话历史已清空。请随时提出新的技术或业务问题！",
      timestamp: new Date().toLocaleTimeString()
    }
  ];
}

function scrollToBottom() {
  nextTick(() => {
    if (chatScrollRef.value) {
      chatScrollRef.value.scrollTop = chatScrollRef.value.scrollHeight;
    }
  });
}

function usePrompt(p: string) {
  inputPrompt.value = p;
  handleSend();
}

function copyContent(text: string) {
  navigator.clipboard.writeText(text);
  ElMessage.success("已复制到剪贴板");
}

function stopGeneration() {
  if (streamAbortController) {
    streamAbortController.abort();
    streamAbortController = null;
  }
}

async function handleSend() {
  const content = inputPrompt.value.trim();
  if (!content || loading.value) return;

  const userMsgId = `user_${Date.now()}`;
  messages.value.push({
    id: userMsgId,
    role: "user",
    content,
    timestamp: new Date().toLocaleTimeString()
  });

  inputPrompt.value = "";
  loading.value = true;
  scrollToBottom();

  const assistantMsgId = `ai_${Date.now()}`;
  const assistantMsg = reactive<ChatMessageItem>({
    id: assistantMsgId,
    role: "assistant",
    content: "",
    timestamp: new Date().toLocaleTimeString()
  });
  messages.value.push(assistantMsg);

  streamAbortController = new AbortController();

  try {
    const token = authStore.token || localStorage.getItem("sb-access-token") || "";
    const headers: Record<string, string> = {
      "Content-Type": "application/json"
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const tenantCode = authStore.currentUser?.tenantCode;
    if (tenantCode) {
      headers["X-Tenant-Code"] = tenantCode;
    }

    const response = await fetch("/api/ai/chat/stream", {
      method: "POST",
      headers,
      signal: streamAbortController.signal,
      body: JSON.stringify({
        model: selectedModel.value,
        messages: messages.value.filter((m) => m.role !== "system").map((m) => ({ role: m.role, content: m.content })),
        stream: true
      })
    });

    if (!response.ok || !response.body) {
      // Fallback to non-streaming chat
      const fallbackRes = await fetch("/api/ai/chat", {
        method: "POST",
        headers,
        signal: streamAbortController.signal,
        body: JSON.stringify({
          model: selectedModel.value,
          messages: [{ role: "user", content }]
        })
      });
      const data = await fallbackRes.json();
      assistantMsg.content = data?.data?.reply || data?.message || "请求失败，请稍后重试。";
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let done = false;

    while (!done) {
      const { value, done: readerDone } = await reader.read();
      done = readerDone;
      if (value) {
        const text = decoder.decode(value, { stream: true });
        const lines = text.split("\n");
        for (const line of lines) {
          if (line.startsWith("data:")) {
            const rawData = line.substring(5).trim();
            if (!rawData) continue;
            try {
              const parsed = JSON.parse(rawData);
              if (parsed.content) {
                assistantMsg.content += parsed.content;
                scrollToBottom();
              }
            } catch {
              // ignore partial lines
            }
          }
        }
      }
    }
  } catch (err: any) {
    if (err?.name === "AbortError") {
      assistantMsg.content += assistantMsg.content ? "\n\n[已手动停止生成]" : "[已手动停止生成]";
    } else {
      assistantMsg.content += `\n\n[请求异常: ${err?.message || "网络中断"}]`;
    }
  } finally {
    streamAbortController = null;
    loading.value = false;
    scrollToBottom();
  }
}

defineExpose({
  openDrawer
});
</script>

<template>
  <el-drawer
    v-model="visible"
    title="天枢 AI 经营助手"
    direction="rtl"
    size="560px"
    class="ai-assistant-drawer"
    :with-header="false"
  >
    <div class="ai-container">
      <!-- Header -->
      <div class="ai-header">
        <div class="ai-title-wrap">
          <div class="ai-badge-icon">
            <el-icon><Cpu /></el-icon>
          </div>
          <div>
            <div class="ai-title">天枢 AI 经营助手</div>
          </div>
        </div>
        <div class="ai-header-actions">
          <el-select v-model="selectedModel" size="small" style="width: 240px">
            <el-option
              v-for="m in models"
              :key="m.id"
              :label="m.name"
              :value="m.id"
            />
          </el-select>
          <el-button link :icon="Setting" @click="goToAiConfig" title="前往模型与服务商配置网关" />
          <el-button link :icon="Delete" @click="clearChat" title="清空对话" />
        </div>
      </div>

      <!-- Model Status Strip -->
      <div class="model-status-strip">
        <div class="status-left">
          <span v-if="currentModelMeta?.hasApiKey" class="status-pill green">
            ● 已接入 {{ currentModelMeta.vendor }}
          </span>
          <span v-else class="status-pill warning" @click="goToAiConfig">
            ● 演示模式（点击配置模型）
          </span>
          <span v-if="currentModelMeta?.contextWindow" class="status-spec">
            {{ currentModelMeta.contextWindow }}
          </span>
        </div>
        <div class="status-right">
          <el-button link type="primary" size="small" @click="goToDataCopilot">
            AI 数据问答
          </el-button>
          <el-button link type="primary" size="small" @click="goToDownloadCenter">
            下载中心
          </el-button>
        </div>
      </div>

      <!-- Quick prompts -->
      <div class="quick-prompts-bar">
        <div class="prompt-hint"><el-icon><Star /></el-icon> 常用提问</div>
        <div class="prompt-chips">
          <button
            v-for="(p, idx) in quickPrompts"
            :key="idx"
            type="button"
            class="prompt-chip"
            @click="usePrompt(p)"
          >
            {{ p }}
          </button>
        </div>
      </div>

      <!-- Message History -->
      <div ref="chatScrollRef" class="ai-chat-body">
        <div
          v-for="msg in messages"
          :key="msg.id"
          class="chat-bubble-wrap sb-blur-reveal"
          :class="msg.role"
        >
          <div class="avatar-col">
            <div class="bubble-avatar" :class="msg.role">
              {{ msg.role === 'user' ? 'ME' : 'AI' }}
            </div>
          </div>
          <div class="content-col">
            <div class="bubble-info">
              <span class="sender-name">{{ msg.role === 'user' ? '当前管理员' : selectedModel }}</span>
              <span class="bubble-time">{{ msg.timestamp }}</span>
              <el-button
                v-if="msg.role === 'assistant'"
                link
                size="small"
                :icon="DocumentCopy"
                class="copy-btn"
                @click="copyContent(msg.content)"
              />
            </div>
            <div class="bubble-text markdown-render" v-html="renderSafeMarkdown(msg.content)" />
          </div>
        </div>

        <div v-if="loading" class="ai-typing-indicator">
          <el-icon class="is-loading"><Loading /></el-icon>
          <span class="sb-ai-shimmer">AI 正在推理并生成回复…</span>
        </div>
      </div>

      <!-- Input Footer -->
      <div class="ai-footer">
        <div class="input-wrap">
          <el-input
            v-model="inputPrompt"
            type="textarea"
            :rows="3"
            placeholder="请输入技术或业务咨询问题 (按 Enter 发送)..."
            resize="none"
            @keydown.enter.prevent="handleSend"
          />
          <div class="input-actions">
            <span class="token-tip">Shift+Enter 换行</span>
            <div class="input-btn-group">
              <el-button
                v-if="loading"
                type="danger"
                plain
                size="small"
                :icon="Close"
                @click="stopGeneration"
              >
                停止生成
              </el-button>
              <el-button
                type="primary"
                :icon="Position"
                :loading="loading"
                @click="handleSend"
              >
                发送提问
              </el-button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </el-drawer>
</template>

<style scoped>
.ai-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--el-bg-color-page, #f8fafc);
}

.ai-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  background: var(--el-bg-color, #fff);
  border-bottom: 1px solid var(--el-border-color-light, #e2e8f0);
}

.ai-title-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
}

.ai-badge-icon {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: linear-gradient(135deg, #4f46e5 0%, #06b6d4 100%);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
}

.ai-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--el-text-color-primary, #0f172a);
}

.ai-subtitle {
  font-size: 11px;
  color: var(--el-text-color-secondary, #64748b);
}

.ai-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.model-status-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 16px;
  background: var(--el-fill-color-extra-light, #f8fafc);
  border-bottom: 1px solid var(--el-border-color-extra-light, #f1f5f9);
  font-size: 11.5px;
}

.status-left,
.status-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: nowrap;
}

.status-pill {
  cursor: pointer;
  padding: 2px 8px;
  border-radius: 10px;
  font-weight: 500;
  transition: all 0.2s ease;
}

.status-pill.green {
  background: #ecfdf5;
  color: #059669;
}

.status-pill.warning {
  background: #fffbeb;
  color: #d97706;
}

.status-pill.warning:hover {
  background: #fef3c7;
  text-decoration: underline;
}

.status-spec {
  color: var(--el-text-color-secondary, #94a3b8);
  font-family: monospace;
}

.quick-prompts-bar {
  padding: 10px 16px;
  background: var(--sb-surface-soft, #f8fafc);
  display: flex;
  flex-direction: column;
  gap: 7px;
  border-bottom: 1px solid var(--el-border-color-lighter, #e2e8f0);
}

.prompt-hint {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--el-text-color-secondary, #64748b);
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.prompt-chips {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.prompt-chip {
  font-size: 11.5px;
  padding: 4px 10px;
  background: #ffffff;
  border: 1px solid var(--sb-border-color, #e2e8f0);
  border-radius: 8px;
  cursor: pointer;
  color: var(--sb-text-secondary, #334155);
  transition: border-color 140ms ease, color 140ms ease, background-color 140ms ease;
  text-align: left;
  line-height: 1.35;
}

.prompt-chip:hover {
  background: rgba(37, 99, 235, 0.06);
  color: var(--sb-primary-color, #2563eb);
  border-color: rgba(37, 99, 235, 0.35);
}

.ai-chat-body {
  flex: 1;
  padding: 16px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.chat-bubble-wrap {
  display: flex;
  gap: 10px;
}

.chat-bubble-wrap.user {
  flex-direction: row-reverse;
}

.bubble-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  color: #fff;
}

.bubble-avatar.assistant {
  background: linear-gradient(135deg, #4f46e5, #06b6d4);
}

.bubble-avatar.user {
  background: #3b82f6;
}

.content-col {
  max-width: 82%;
  display: flex;
  flex-direction: column;
}

.bubble-info {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
  font-size: 11px;
  color: var(--el-text-color-secondary, #94a3b8);
}

.chat-bubble-wrap.user .bubble-info {
  justify-content: flex-end;
}

.bubble-text {
  padding: 12px 14px;
  border-radius: 10px;
  font-size: 13px;
  line-height: 1.6;
  word-break: break-word;
}

.chat-bubble-wrap.assistant .bubble-text {
  background: var(--el-bg-color, #fff);
  border: 1px solid var(--el-border-color-light, #e2e8f0);
  color: var(--el-text-color-primary, #1e293b);
  box-shadow: 0 1px 3px rgb(0 0 0 / 0.04);
}

.chat-bubble-wrap.user .bubble-text {
  background: #4f46e5;
  color: #fff;
}

.ai-typing-indicator {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #6366f1;
  padding-left: 42px;
}

.ai-footer {
  padding: 14px 16px;
  background: var(--el-bg-color, #fff);
  border-top: 1px solid var(--el-border-color-light, #e2e8f0);
}

.input-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 8px;
}

.input-btn-group {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.markdown-render :deep(.md-heading) {
  margin: 6px 0 4px;
  font-size: 13.5px;
  font-weight: 700;
}

.markdown-render :deep(.md-paragraph) {
  margin: 2px 0;
}

.markdown-render :deep(.md-list) {
  margin: 4px 0;
  padding-left: 18px;
}

.markdown-render :deep(.md-spacer) {
  height: 6px;
}

.markdown-render :deep(.md-inline-code) {
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(15, 23, 42, 0.08);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
}

.markdown-render :deep(.md-code-block) {
  position: relative;
  margin: 6px 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: #0f172a;
  color: #e2e8f0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.5;
  overflow-x: auto;
}

.markdown-render :deep(.md-code-lang) {
  display: inline-block;
  margin-bottom: 4px;
  font-size: 10px;
  text-transform: uppercase;
  color: #38bdf8;
}

.token-tip {
  font-size: 11px;
  color: var(--el-text-color-secondary, #94a3b8);
}
</style>
