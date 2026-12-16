<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import {
  listIntegrationChannels,
  testIntegrationChannel,
  updateIntegrationChannel,
  type IntegrationChannelItem
} from "@/api/modules/real-estate-commercial";

const router = useRouter();
const loading = ref(false);
const savingType = ref("");
const testingType = ref("");
const channels = ref<IntegrationChannelItem[]>([]);

const drafts = reactive<
  Record<
    string,
    {
      webhookUrl: string;
      webhookSecret: string;
      enabled: boolean;
      autoAssignMode: string;
      notifyEvents: string[];
    }
  >
>({});

const originBase = computed(() => (typeof window !== "undefined" ? window.location.origin : "http://127.0.0.1:9528"));
const sidebarUrl = computed(() => `${originBase.value}/wecom-sidebar`);

async function load() {
  loading.value = true;
  try {
    channels.value = await listIntegrationChannels();
    for (const c of channels.value) {
      drafts[c.channelType] = {
        webhookUrl: c.webhookUrl || "",
        webhookSecret: c.webhookSecret || "",
        enabled: c.enabled,
        autoAssignMode: c.autoAssignMode || "POOL",
        notifyEvents: [...(c.notifyEvents || [])]
      };
    }
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "读取外部渠道配置失败");
  } finally {
    loading.value = false;
  }
}

async function saveChannel(type: string) {
  const d = drafts[type];
  if (!d) return;
  savingType.value = type;
  try {
    await updateIntegrationChannel(type, {
      webhookUrl: d.webhookUrl,
      webhookSecret: d.webhookSecret,
      enabled: d.enabled,
      autoAssignMode: d.autoAssignMode,
      notifyEvents: d.notifyEvents
    });
    ElMessage.success("渠道配置已保存");
    await load();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "保存失败");
  } finally {
    savingType.value = "";
  }
}

async function runTest(type: string) {
  testingType.value = type;
  try {
    const res = await testIntegrationChannel(type);
    if (res.success) {
      ElMessage.success(res.message);
      window.dispatchEvent(new CustomEvent("re-refresh-reminders"));
    } else {
      ElMessage.warning(res.message);
    }
    await load();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "测试触发失败");
  } finally {
    testingType.value = "";
  }
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success(`${label}已复制`);
  } catch {
    ElMessage.info(text);
  }
}

function openSidebarPreview() {
  void router.push("/wecom-sidebar");
}

onMounted(load);
</script>

<template>
  <div class="ext-root" v-loading="loading">
    <!-- 1. 外部线索 Webhook 自动入公海 -->
    <el-card shadow="never" class="ext-card" v-if="drafts.LEAD_WEBHOOK">
      <template #header>
        <div class="ext-head">
          <div>
            <strong>抖音 / 小红书 / 官网落地页线索自动入公海网关</strong>
            <el-tag size="small" type="success" style="margin-left: 8px">免登录 Webhook 实时入库</el-tag>
          </div>
          <div class="ext-actions">
            <el-button size="small" type="primary" :loading="savingType === 'LEAD_WEBHOOK'" @click="saveChannel('LEAD_WEBHOOK')">
              保存配置
            </el-button>
          </div>
        </div>
      </template>

      <div class="ext-grid">
        <div class="ext-field">
          <label>公开接收地址 (POST)</label>
          <div class="copy-row">
            <el-input :model-value="`${originBase}/api/public/real-estate/leads/webhook/douyin`" readonly size="small" />
            <el-button
              size="small"
              @click="copyText(`${originBase}/api/public/real-estate/leads/webhook/douyin?secret=${drafts.LEAD_WEBHOOK.webhookSecret}`, '线索 Webhook 完整地址')"
            >
              复制完整地址
            </el-button>
          </div>
        </div>
        <div class="ext-field">
          <label>鉴权密钥 (X-Webhook-Secret)</label>
          <el-input v-model="drafts.LEAD_WEBHOOK.webhookSecret" size="small" />
        </div>
      </div>

      <p class="ext-hint">
        支持抖音巨量引擎、小红书聚光、安居客或自建落地页直接推送 JSON（含 <code>name</code>、<code>mobile</code>、<code>projectName</code>、<code>budgetMin</code>、<code>budgetMax</code>、<code>notes</code>），系统自动入公海池并触发顶部铃铛与企微群播报。
      </p>
      <div v-for="c in channels.filter((x) => x.channelType === 'LEAD_WEBHOOK')" :key="c.id" class="ext-status">
        最近状态：<strong>{{ c.lastStatus || "READY" }}</strong> · {{ c.lastMessage }}
      </div>
      <details class="ext-diag-box">
        <summary>接入联调与连通性验收</summary>
        <div class="ext-diag-body">
          <span>在正式对接投放平台前，可发送一条测试线索验证 Webhook 鉴权、公海入池与消息通知全链路是否通畅：</span>
          <el-button size="small" plain :loading="testingType === 'LEAD_WEBHOOK'" @click="runTest('LEAD_WEBHOOK')">
            验证线索网关连通性
          </el-button>
        </div>
      </details>
    </el-card>

    <!-- 2. 企微 / 钉钉群机器人实时推送 -->
    <el-row :gutter="12">
      <el-col
        v-for="type in ['WECOM_BOT', 'DINGTALK_BOT']"
        :key="type"
        :xs="24"
        :lg="12"
      >
        <el-card shadow="never" class="ext-card" v-if="drafts[type]">
          <template #header>
            <div class="ext-head">
              <strong>{{ type === "WECOM_BOT" ? "企业微信案场实时播报机器人" : "钉钉销售战报与预警机器人" }}</strong>
              <el-switch v-model="drafts[type].enabled" active-text="启用" />
            </div>
          </template>

          <el-form label-position="top" size="small">
            <el-form-item label="群机器人 Webhook URL">
              <el-input
                v-model="drafts[type].webhookUrl"
                :placeholder="type === 'WECOM_BOT' ? 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...' : 'https://oapi.dingtalk.com/robot/send?access_token=...'"
              />
            </el-form-item>
            <el-form-item label="自动推送事件">
              <el-checkbox-group v-model="drafts[type].notifyEvents">
                <el-checkbox value="POOL_LEAD">公海新热客</el-checkbox>
                <el-checkbox value="VISITOR_RADAR">客户访客雷达</el-checkbox>
                <el-checkbox value="APPROVAL_PENDING">待办审批提醒</el-checkbox>
              </el-checkbox-group>
            </el-form-item>
            <div class="ext-actions">
              <el-button size="small" type="primary" :loading="savingType === type" @click="saveChannel(type)">
                保存机器人配置
              </el-button>
              <el-button size="small" :loading="testingType === type" @click="runTest(type)">
                发送测试推送
              </el-button>
            </div>
          </el-form>
          <div v-for="c in channels.filter((x) => x.channelType === type)" :key="c.id" class="ext-status" style="margin-top: 8px">
            状态：{{ c.lastStatus || "未配置" }} · {{ c.lastMessage }}
          </div>
        </el-card>
      </el-col>
    </el-row>

    <!-- 3. 企微聊天侧边栏模式 -->
    <el-card shadow="never" class="ext-card">
      <template #header>
        <div class="ext-head">
          <div>
            <strong>企业微信聊天侧边栏（360px 窄屏随身实战工具箱）</strong>
            <el-tag size="small" type="primary" style="margin-left: 8px">边聊微信边出 AI 秒回/户型海报</el-tag>
          </div>
          <div class="ext-actions">
            <el-button size="small" type="primary" plain @click="openSidebarPreview">打开侧边栏预览</el-button>
            <el-button size="small" @click="copyText(sidebarUrl, '企微侧边栏配置链接')">复制企微配置地址</el-button>
          </div>
        </div>
      </template>
      <p class="ext-hint" style="margin: 0">
        在企业微信管理后台「客户联系 - 配置 - 聊天工具栏管理」填入页面地址 <code>{{ sidebarUrl }}</code>，销售顾问在企微聊天窗口右侧即可直接调用 AI 话术助手、查看客户访客雷达、调取在售项目户型图与生成微信海报、一键记跟进。
      </p>
    </el-card>
  </div>
</template>

<style scoped>
.ext-root {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.ext-card {
  margin-bottom: 0;
}

.ext-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.ext-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ext-grid {
  display: grid;
  grid-template-columns: 1.5fr 1fr;
  gap: 12px;
  margin-bottom: 10px;
}

.ext-field label {
  display: block;
  font-size: 12px;
  font-weight: 600;
  color: #475569;
  margin-bottom: 4px;
}

.copy-row {
  display: flex;
  gap: 8px;
}

.ext-hint {
  font-size: 12.5px;
  color: #64748b;
  line-height: 1.55;
  margin: 4px 0 8px;
}

.ext-status {
  font-size: 12px;
  color: #475569;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 6px 10px;
}

.ext-diag-box {
  margin-top: 10px;
  font-size: 12px;
  color: #64748b;
}

.ext-diag-box summary {
  cursor: pointer;
  color: #475569;
  font-weight: 500;
}

.ext-diag-body {
  margin-top: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 8px 10px;
  background: #f8fafc;
  border-radius: 6px;
}
</style>
