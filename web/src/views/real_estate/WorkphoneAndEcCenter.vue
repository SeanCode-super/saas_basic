<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { useAuthStore } from "@/stores/modules/auth";
import { listReLeadDispatchTargets, listReOpportunities } from "@/api/modules/real-estate";
import {
  getWorkphoneConfig,
  handoverWorkphoneDevice,
  importBatchWorkphoneWechat,
  listAdvisorWorkphoneStats,
  listWorkphoneCallsPaged,
  listWorkphoneDevices,
  listWorkphoneWechatPaged,
  resolveWorkphoneAudioUrl,
  saveWorkphoneDevice,
  transcribeWorkphoneCall,
  triggerEcDualSync,
  updateWorkphoneConfig,
  uploadWechatScreenshot,
  uploadWorkphoneCallAudio,
  type AdvisorCommStatDto,
  type CallRecordDto,
  type WechatMessageDto,
  type WorkphoneConfigDto,
  type WorkphoneDeviceDto
} from "@/api/modules/real-estate-workphone";
import ReTablePager from "./components/ReTablePager.vue";
import { useClientPagination } from "./components/useTablePagination";
import ReCustomerCommPanel from "./components/ReCustomerCommPanel.vue";
import ReCallDeepAnalysisDrawer from "./components/ReCallDeepAnalysisDrawer.vue";
import ReCustomerAudioHub from "./components/ReCustomerAudioHub.vue";
import ReAdvisorAiToolkitDrawer from "./components/ReAdvisorAiToolkitDrawer.vue";
import ReExternalChannelsPanel from "./components/ReExternalChannelsPanel.vue";
import { listCustomerAudioGroups, type CustomerAudioGroupSummaryItem } from "@/api/modules/real-estate-feed-ai";

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();

// 4层角色前端收口：总管理侧/平台超管拥有全局 EC 配置、设备建档与全公司视野（governance）；店长拥有本门店团队管理与离职交接（manage/assign/lead_dispatch）；销售顾问仅看本人名下记录
const isCompanyAdmin = computed(() =>
  authStore.hasPermission("biz_real_estate:governance") ||
  authStore.currentUser?.username === "admin"
);
const isTeamManager = computed(() =>
  isCompanyAdmin.value ||
  authStore.hasPermission("biz_real_estate:manage") ||
  authStore.hasPermission("biz_real_estate:assign") ||
  authStore.hasPermission("biz_real_estate:lead_dispatch")
);

const isSettingsRoute = computed(() => route.path.includes("settings/integrations"));
const activeTab = ref<"customers" | "calls" | "wechat" | "stats" | "devices" | "channels" | "ec_config">(
  isSettingsRoute.value && isCompanyAdmin.value ? "ec_config" : "customers"
);

watch([isSettingsRoute, isCompanyAdmin], ([settingsVal, adminVal]) => {
  if (settingsVal && adminVal) {
    activeTab.value = "ec_config";
  } else if (!adminVal && activeTab.value === "ec_config") {
    activeTab.value = "customers";
  }
});

const customerAudioGroups = ref<CustomerAudioGroupSummaryItem[]>([]);
const synthesisDrawerVisible = ref(false);
const synthesisOppId = ref(0);
const synthesisCustName = ref("");
function openCustomerAudioSynthesis(row: CustomerAudioGroupSummaryItem) {
  synthesisOppId.value = row.opportunityId;
  synthesisCustName.value = row.customerName;
  synthesisDrawerVisible.value = true;
}

const loading = ref(false);
const syncing = ref(false);

// --- 1. 通话/带看/谈单录音真服务端分页 ---
const callFilter = ref("ALL");
const callSceneFilter = ref("ALL");
const callKeyword = ref("");
const callPage = ref(1);
const callSize = ref(20);
const callTotal = ref(0);
const callKpis = reactive({
  totalCalls: 0,
  connectedCalls: 0,
  validCalls: 0,
  totalDurationSec: 0,
  riskCallCount: 0,
  validCallMinSeconds: 30
});
const callRows = ref<CallRecordDto[]>([]);

// --- 2. 微信会话真服务端分页 ---
const wxFilter = ref("ALL");
const wxKeyword = ref("");
const wxPage = ref(1);
const wxSize = ref(20);
const wxTotal = ref(0);
const wxKpis = reactive({
  totalMessages: 0,
  riskMessageCount: 0,
  recalledCount: 0
});
const wxRows = ref<WechatMessageDto[]>([]);

// --- 3. 团队真实通时排行 & 工作机绑定台账（带标准分页） ---
const advisorStats = ref<AdvisorCommStatDto[]>([]);
const { page: statPage, size: statSize, total: statTotal, pagedRows: pagedStats } = useClientPagination(advisorStats, 20);

const deviceKeyword = ref("");
const devices = ref<WorkphoneDeviceDto[]>([]);
const { page: devPage, size: devSize, total: devTotal, pagedRows: pagedDevices } = useClientPagination(devices, 20);

// --- 4. EC & 工作机双推配置 ---
const config = ref<WorkphoneConfigDto | null>(null);
const configSaving = ref(false);
const showWebhookSecrets = ref(false);
function maskWebhookUrl(url?: string | null): string {
  if (!url) return "";
  if (showWebhookSecrets.value) return url;
  return url.replace(/([?&](?:secret|token|key)=)([^&]+)/gi, "$1••••••••");
}

const configForm = reactive({
  providerMode: "EC_DUAL_SYNC",
  ecEnabled: true,
  ecCorpId: "",
  ecAppId: "",
  ecAppSecret: "",
  ecApiBaseUrl: "https://open.workec.com",
  webhookSecret: "",
  dualForwardEnabled: true,
  dualForwardUrl: "",
  validCallMinSeconds: 30,
  autoWriteFollowup: true,
  riskKeywordsText: ""
});

// --- 5. 工作机登记与离职一键交接 ---
const teamUsers = ref<Array<{ userId: number; userName: string; deptName?: string }>>([]);
const deviceModalVisible = ref(false);
const deviceSaving = ref(false);
const deviceForm = reactive({
  id: undefined as number | undefined,
  deviceCode: "",
  deviceModel: "Redmi Note 13 政企定制版 (EC工作机)",
  workPhone: "",
  wechatId: "",
  wechatNickname: "",
  ecUserId: "",
  boundUserId: undefined as number | undefined,
  deviceStatus: "ONLINE",
  remark: ""
});

const handoverVisible = ref(false);
const handoverSaving = ref(false);
const handoverTargetDevice = ref<WorkphoneDeviceDto | null>(null);
const handoverForm = reactive({
  targetUserId: undefined as number | undefined,
  transferOpportunities: true,
  remark: ""
});

// --- 6. 客户沟通留痕抽屉 & 单通录音 AI 双向深度解剖抽屉 ---
const commDrawerVisible = ref(false);
const commDrawerOppId = ref(0);
const commDrawerCustName = ref("");
const deepDrawerVisible = ref(false);
const deepCallId = ref<number | undefined>(undefined);
const copilotDrawerVisible = ref(false);

function openCallDeepAnalysis(callId: number) {
  deepCallId.value = callId;
  deepDrawerVisible.value = true;
}

const transcribingCallId = ref<number | null>(null);
async function handleTranscribeCall(callId: number) {
  transcribingCallId.value = callId;
  try {
    await transcribeWorkphoneCall(callId);
    ElMessage.success("百炼语音转写完成，已更新逐字稿与摘要");
    await loadCalls();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "语音转写失败");
  } finally {
    transcribingCallId.value = null;
  }
}

function openCustomerComm(oppId?: number, custName?: string) {
  if (!oppId) {
    ElMessage.info("该条记录尚未关联具体建档客户");
    return;
  }
  commDrawerOppId.value = oppId;
  commDrawerCustName.value = custName || `客户 #${oppId}`;
  commDrawerVisible.value = true;
}

function formatDuration(sec: number): string {
  if (!sec || sec <= 0) return "0秒";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

function formatTime(val?: string): string {
  if (!val) return "-";
  return String(val).replace("T", " ").slice(0, 19);
}

// --- 7. 总页面直接上传全场景录音 & 微信截图 AI 识图/文本导入 ---
const customerOptions = ref<Array<{ id: number; label: string; customerName: string }>>([]);
async function loadCustomerOptions() {
  try {
    const list = await listReOpportunities();
    customerOptions.value = (list || []).slice(0, 200).map((o: any) => {
      const name = o.primaryCustomerName || o.title || `客户#${o.id}`;
      return {
        id: Number(o.id),
        customerName: name,
        label: `${name}${o.primaryCustomerPhoneMasked ? " (" + o.primaryCustomerPhoneMasked + ")" : ""}`
      };
    });
  } catch {
    customerOptions.value = [];
  }
}

const uploadAudioVisible = ref(false);
const uploadAudioSaving = ref(false);
const pickedAudioFile = ref<File | null>(null);
const uploadAudioForm = reactive({
  opportunityId: undefined as number | undefined,
  customerName: "",
  sceneType: "CALL",
  projectName: "",
  durationSec: 120,
  direction: "OUTBOUND",
  transcriptText: ""
});
function onPickHubAudio(ev: Event) {
  const input = ev.target as HTMLInputElement;
  pickedAudioFile.value = input.files?.[0] || null;
}
function openHubUploadAudio() {
  if (!customerOptions.value.length) void loadCustomerOptions();
  uploadAudioVisible.value = true;
}
async function submitHubUploadAudio() {
  if (!pickedAudioFile.value) {
    ElMessage.warning("请先选择录音文件（支持 mp3 / wav / m4a / aac / amr）");
    return;
  }
  uploadAudioSaving.value = true;
  try {
    const fd = new FormData();
    fd.append("file", pickedAudioFile.value);
    if (uploadAudioForm.opportunityId) {
      fd.append("opportunityId", String(uploadAudioForm.opportunityId));
      const found = customerOptions.value.find((c) => c.id === uploadAudioForm.opportunityId);
      if (found?.customerName) fd.append("customerName", found.customerName);
    } else if (uploadAudioForm.customerName.trim()) {
      fd.append("customerName", uploadAudioForm.customerName.trim());
    }
    fd.append("sceneType", uploadAudioForm.sceneType || "CALL");
    fd.append("durationSec", String(uploadAudioForm.durationSec || 60));
    fd.append("direction", uploadAudioForm.direction || "OUTBOUND");
    if (uploadAudioForm.projectName.trim()) fd.append("projectName", uploadAudioForm.projectName.trim());
    if (uploadAudioForm.transcriptText.trim()) fd.append("transcriptText", uploadAudioForm.transcriptText.trim());
    await uploadWorkphoneCallAudio(fd);
    ElMessage.success("录音已上传归档，AI 正在自动转写并同步更新客户全渠道研判");
    uploadAudioVisible.value = false;
    pickedAudioFile.value = null;
    uploadAudioForm.transcriptText = "";
    activeTab.value = "calls";
    await reloadAll();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "上传录音失败");
  } finally {
    uploadAudioSaving.value = false;
  }
}

const importWxVisible = ref(false);
const importWxMode = ref<"screenshot" | "text">("screenshot");
const importWxSaving = ref(false);
const importWxOppId = ref<number | undefined>(undefined);
const importWxCustomerName = ref("");
const importWxRawText = ref("");
const pickedWxImage = ref<File | null>(null);
const wxPreviewUrl = ref("");

function openHubImportWechat() {
  if (!customerOptions.value.length) void loadCustomerOptions();
  importWxVisible.value = true;
}
function onPickHubWxImage(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const f = input.files?.[0] || null;
  pickedWxImage.value = f;
  if (wxPreviewUrl.value) {
    URL.revokeObjectURL(wxPreviewUrl.value);
    wxPreviewUrl.value = "";
  }
  if (f) wxPreviewUrl.value = URL.createObjectURL(f);
}
async function submitHubImportWechat() {
  if (importWxMode.value === "screenshot") {
    if (!pickedWxImage.value) {
      ElMessage.warning("请先选择微信聊天截图（支持 PNG / JPG / WebP）");
      return;
    }
    importWxSaving.value = true;
    try {
      const fd = new FormData();
      fd.append("file", pickedWxImage.value);
      if (importWxOppId.value) {
        fd.append("opportunityId", String(importWxOppId.value));
        const found = customerOptions.value.find((c) => c.id === importWxOppId.value);
        if (found?.customerName) fd.append("customerName", found.customerName);
      } else if (importWxCustomerName.value.trim()) {
        fd.append("customerName", importWxCustomerName.value.trim());
      }
      const rows = await uploadWechatScreenshot(fd);
      ElMessage.success(`AI 视觉识图已解析归档 ${rows.length} 条微信记录并并入客户全渠道研判`);
      pickedWxImage.value = null;
      if (wxPreviewUrl.value) {
        URL.revokeObjectURL(wxPreviewUrl.value);
        wxPreviewUrl.value = "";
      }
      importWxVisible.value = false;
      activeTab.value = "wechat";
      await reloadAll();
    } catch (e: any) {
      ElMessage.error(e?.response?.data?.message || e?.message || "微信截图识图失败");
    } finally {
      importWxSaving.value = false;
    }
    return;
  }

  if (!importWxRawText.value.trim()) {
    ElMessage.warning("请粘贴微信聊天记录文本");
    return;
  }
  importWxSaving.value = true;
  try {
    const rows = await importBatchWorkphoneWechat({
      opportunityId: importWxOppId.value,
      rawChatText: importWxRawText.value,
      sourceChannel: "APP_IMPORT"
    });
    ElMessage.success(`已归档 ${rows.length} 条微信聊天记录并完成防飞单扫描`);
    importWxRawText.value = "";
    importWxVisible.value = false;
    activeTab.value = "wechat";
    await reloadAll();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "归档微信记录失败");
  } finally {
    importWxSaving.value = false;
  }
}

const sourceLabels: Record<string, string> = {
  EC_SYNC: "EC双推同步",
  WORKPHONE_WEBHOOK: "定制工作机",
  WECOM_ARCHIVE: "企微会话存档",
  APP_LOCAL_UPLOAD: "App录音直传",
  APP_IMPORT: "微信转发归档",
  APP_SCREENSHOT_OCR: "微信截图识图",
  WECHAT_SCREENSHOT_OCR: "微信截图识图",
  CLOUD_AXB: "隐私号外呼"
};

async function loadCalls() {
  const res = await listWorkphoneCallsPaged({
    filterType: callFilter.value,
    sceneType: callSceneFilter.value === "ALL" ? undefined : callSceneFilter.value,
    keyword: callKeyword.value || undefined,
    page: callPage.value,
    size: callSize.value
  });
  callRows.value = res.items || [];
  callTotal.value = res.total || 0;
  Object.assign(callKpis, {
    totalCalls: res.totalCalls,
    connectedCalls: res.connectedCalls,
    validCalls: res.validCalls,
    totalDurationSec: res.totalDurationSec,
    riskCallCount: res.riskCallCount,
    validCallMinSeconds: res.validCallMinSeconds
  });
}

async function loadWechat() {
  const res = await listWorkphoneWechatPaged({
    filterType: wxFilter.value,
    keyword: wxKeyword.value || undefined,
    page: wxPage.value,
    size: wxSize.value
  });
  wxRows.value = res.items || [];
  wxTotal.value = res.total || 0;
  Object.assign(wxKpis, {
    totalMessages: res.totalMessages,
    riskMessageCount: res.riskMessageCount,
    recalledCount: res.recalledCount
  });
}

async function loadConfigAndDevices() {
  const [cfg, devList, stats] = await Promise.all([
    getWorkphoneConfig(),
    listWorkphoneDevices(deviceKeyword.value || undefined),
    listAdvisorWorkphoneStats()
  ]);
  config.value = cfg;
  configForm.providerMode = cfg.providerMode;
  configForm.ecEnabled = cfg.ecEnabled;
  configForm.ecCorpId = cfg.ecCorpId;
  configForm.ecAppId = cfg.ecAppId;
  configForm.ecAppSecret = "";
  configForm.ecApiBaseUrl = cfg.ecApiBaseUrl;
  configForm.webhookSecret = cfg.webhookSecret;
  configForm.dualForwardEnabled = cfg.dualForwardEnabled;
  configForm.dualForwardUrl = cfg.dualForwardUrl;
  configForm.validCallMinSeconds = cfg.validCallMinSeconds;
  configForm.autoWriteFollowup = cfg.autoWriteFollowup;
  configForm.riskKeywordsText = (cfg.riskKeywords || []).join("，");
  devices.value = devList;
  advisorStats.value = stats;
}

async function loadTeamCandidates() {
  if (!isTeamManager.value) return;
  try {
    const list = await listReLeadDispatchTargets();
    teamUsers.value = (list || []).map((u: any) => ({
      userId: u.userId,
      userName: u.nickname || u.username || `员工#${u.userId}`,
      deptName: u.deptName
    }));
  } catch {
    teamUsers.value = [];
  }
}

async function reloadAll() {
  loading.value = true;
  try {
    const [, , , groups] = await Promise.all([
      loadCalls(),
      loadWechat(),
      loadConfigAndDevices(),
      listCustomerAudioGroups()
    ]);
    customerAudioGroups.value = groups || [];
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "加载工作机与EC数据失败");
  } finally {
    loading.value = false;
  }
}

async function saveConfig() {
  configSaving.value = true;
  try {
    const keywords = configForm.riskKeywordsText
      .split(/[,，\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const saved = await updateWorkphoneConfig({
      providerMode: configForm.providerMode,
      ecEnabled: configForm.ecEnabled,
      ecCorpId: configForm.ecCorpId,
      ecAppId: configForm.ecAppId,
      ecAppSecret: configForm.ecAppSecret || undefined,
      ecApiBaseUrl: configForm.ecApiBaseUrl,
      webhookSecret: configForm.webhookSecret,
      dualForwardEnabled: configForm.dualForwardEnabled,
      dualForwardUrl: configForm.dualForwardUrl,
      validCallMinSeconds: configForm.validCallMinSeconds,
      autoWriteFollowup: configForm.autoWriteFollowup,
      riskKeywords: keywords
    });
    config.value = saved;
    ElMessage.success("EC 双推与工作机监管规则已保存生效");
    await reloadAll();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "保存配置失败");
  } finally {
    configSaving.value = false;
  }
}

async function handleSimulatedSync(scenario: "STANDARD" | "RISK_DEMO") {
  syncing.value = true;
  try {
    const res = await triggerEcDualSync({ scenario });
    ElMessage.success(res.message);
    await reloadAll();
    if (scenario === "RISK_DEMO") {
      wxFilter.value = "RISK";
      activeTab.value = "wechat";
      await loadWechat();
    }
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "同步测试执行失败");
  } finally {
    syncing.value = false;
  }
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success(`${label}已复制到剪贴板，可直接粘贴到 EC / 定制机后台`);
  } catch {
    ElMessage.info(`请手动复制：${text}`);
  }
}

function openDeviceModal(row?: WorkphoneDeviceDto) {
  if (row) {
    Object.assign(deviceForm, {
      id: row.id,
      deviceCode: row.deviceCode,
      deviceModel: row.deviceModel,
      workPhone: row.workPhone,
      wechatId: row.wechatId,
      wechatNickname: row.wechatNickname,
      ecUserId: row.ecUserId,
      boundUserId: row.boundUserId,
      deviceStatus: row.deviceStatus,
      remark: row.remark
    });
  } else {
    Object.assign(deviceForm, {
      id: undefined,
      deviceCode: "",
      deviceModel: "Redmi Note 13 政企定制版 (EC工作机)",
      workPhone: "",
      wechatId: "",
      wechatNickname: "",
      ecUserId: "",
      boundUserId: undefined,
      deviceStatus: "ONLINE",
      remark: ""
    });
  }
  deviceModalVisible.value = true;
}

async function submitDevice() {
  if (!deviceForm.deviceCode.trim()) {
    ElMessage.warning("请填写工作手机设备号（IMEI/SN）");
    return;
  }
  deviceSaving.value = true;
  try {
    await saveWorkphoneDevice({ ...deviceForm });
    ElMessage.success("工作手机绑定信息已保存");
    deviceModalVisible.value = false;
    await loadConfigAndDevices();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "保存工作机失败");
  } finally {
    deviceSaving.value = false;
  }
}

function openHandover(row: WorkphoneDeviceDto) {
  handoverTargetDevice.value = row;
  handoverForm.targetUserId = undefined;
  handoverForm.transferOpportunities = true;
  handoverForm.remark = "";
  handoverVisible.value = true;
}

async function submitHandover() {
  if (!handoverTargetDevice.value || !handoverForm.targetUserId) {
    ElMessage.warning("请选择接手该工作机的新销售顾问");
    return;
  }
  handoverSaving.value = true;
  try {
    const res = await handoverWorkphoneDevice(handoverTargetDevice.value.id, {
      targetUserId: handoverForm.targetUserId,
      transferOpportunities: handoverForm.transferOpportunities,
      remark: handoverForm.remark
    });
    ElMessage.success(
      `交接完成：设备 ${res.deviceCode} 已由 ${res.previousUserName} 改绑至 ${res.newUserName}，同步移交私客 ${res.transferredOpportunityCount} 组`
    );
    handoverVisible.value = false;
    await loadConfigAndDevices();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "交接失败");
  } finally {
    handoverSaving.value = false;
  }
}

onMounted(() => {
  void reloadAll();
  void loadTeamCandidates();
});
</script>

<template>
  <section v-loading="loading" class="re-workphone-page">
    <div class="re-wp-header">
      <div>
        <h2>{{ isSettingsRoute ? "EC 开放平台双推与定制工作机接入中心" : "工作机通话录音与微信留痕中心" }}</h2>
      </div>
      <div class="re-wp-head-actions">
        <el-button type="primary" @click="openHubUploadAudio">上传录音</el-button>
        <el-button type="success" plain @click="openHubImportWechat">导入微信记录</el-button>
        <el-button type="primary" plain @click="copilotDrawerVisible = true">话术助手</el-button>
        <el-button v-if="isTeamManager" plain :loading="syncing" @click="handleSimulatedSync('STANDARD')">
          同步工作机
        </el-button>
        <el-button @click="reloadAll">刷新</el-button>
      </div>
    </div>

    <!-- 核心汇总指标卡 -->
    <el-row :gutter="12" style="margin-bottom: 14px">
      <el-col :xs="12" :md="6">
        <el-card shadow="never" class="re-wp-kpi-card">
          <div class="kpi-label">通话录音总计 / 有效通次 (≥{{ callKpis.validCallMinSeconds }}秒)</div>
          <div class="kpi-val">{{ callKpis.totalCalls }} 通 <span class="ok">/ {{ callKpis.validCalls }} 有效</span></div>
          <div class="kpi-sub">累计接通时长 {{ formatDuration(callKpis.totalDurationSec) }}</div>
        </el-card>
      </el-col>
      <el-col :xs="12" :md="6">
        <el-card shadow="never" class="re-wp-kpi-card">
          <div class="kpi-label">微信 / 企微存档消息</div>
          <div class="kpi-val">{{ wxKpis.totalMessages }} 条</div>
          <div class="kpi-sub">含员工撤回强制留底 {{ wxKpis.recalledCount }} 条</div>
        </el-card>
      </el-col>
      <el-col :xs="12" :md="6">
        <el-card shadow="never" class="re-wp-kpi-card">
          <div class="kpi-label">防飞单 / 私返佣高危预警</div>
          <div class="kpi-val" :class="{ danger: callKpis.riskCallCount + wxKpis.riskMessageCount > 0 }">
            {{ callKpis.riskCallCount + wxKpis.riskMessageCount }} 条
          </div>
        </el-card>
      </el-col>
      <el-col :xs="12" :md="6">
        <el-card shadow="never" class="re-wp-kpi-card">
          <div class="kpi-label">在线工作机 / EC 双推状态</div>
          <div class="kpi-val ok">{{ devices.length }} 台设备绑定</div>
          <div class="kpi-sub">
            {{ config?.dualForwardEnabled ? "双推已开启（EC 与天枢同步接收）" : "单向直收模式" }}
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-tabs v-model="activeTab" class="re-wp-tabs">
      <!-- Tab 0: 按客户维度聚合 -->
      <el-tab-pane label="按客户合并剖析" name="customers">
        <el-table :data="customerAudioGroups" size="small" border>
          <el-table-column label="客户姓名 / 电话" min-width="155" show-overflow-tooltip>
            <template #default="{ row }">
              <el-button link type="primary" @click="openCustomerAudioSynthesis(row)">
                <strong>{{ row.customerName }}</strong>
              </el-button>
              <div class="muted">{{ row.phoneMasked || "-" }} · {{ row.ownerUserName }}</div>
            </template>
          </el-table-column>
          <el-table-column label="留痕构成" width="215">
            <template #default="{ row }">
              <div style="display: flex; gap: 4px; flex-wrap: wrap">
                <el-tag size="small" type="primary" effect="plain">电话{{ row.callCount }}</el-tag>
                <el-tag size="small" type="warning" effect="plain">带看{{ row.visitOnsiteCount }}</el-tag>
                <el-tag size="small" type="danger" effect="plain">谈单{{ row.negotiationCount }}</el-tag>
                <el-tag size="small" type="success" effect="plain">微信{{ row.wechatMsgCount || 0 }}</el-tag>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="录音 / 时长" width="124">
            <template #default="{ row }">
              <strong>{{ row.totalAudios }} 段</strong> · {{ formatDuration(row.totalDurationSec) }}
            </template>
          </el-table-column>
          <el-table-column label="研判状态" width="110" align="center">
            <template #default="{ row }">
              <el-tag v-if="row.hasSynthesis" size="small" type="success" effect="light">已研判</el-tag>
              <el-tag v-else size="small" type="info" effect="plain">待研判</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="最近时间" width="132">
            <template #default="{ row }">{{ formatTime(row.latestStartedAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="128" align="center">
            <template #default="{ row }">
              <el-button size="small" type="primary" link @click="openCustomerAudioSynthesis(row)">
                查看与合并研判
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- Tab 1: 全触点录音质检台账（电话外呼 + 现场带看 + 案场谈单） -->
      <el-tab-pane label="全触点录音与AI转写" name="calls">
        <div class="re-wp-filter-bar">
          <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
            <el-radio-group v-model="callSceneFilter" size="small" @change="callPage = 1; loadCalls()">
              <el-radio-button value="ALL">全部场景</el-radio-button>
              <el-radio-button value="CALL">电话外呼</el-radio-button>
              <el-radio-button value="VISIT_ONSITE">现场带看</el-radio-button>
              <el-radio-button value="NEGOTIATION">案场谈单</el-radio-button>
            </el-radio-group>
            <el-radio-group v-model="callFilter" size="small" @change="callPage = 1; loadCalls()">
              <el-radio-button value="ALL">全部状态</el-radio-button>
              <el-radio-button value="VALID">有效 (≥{{ callKpis.validCallMinSeconds }}秒)</el-radio-button>
              <el-radio-button value="SHORT">短呼 (&lt;{{ callKpis.validCallMinSeconds }}秒)</el-radio-button>
              <el-radio-button value="RISK">飞单预警</el-radio-button>
            </el-radio-group>
          </div>
          <div class="re-wp-search">
            <el-input
              v-model="callKeyword"
              placeholder="搜客户/楼盘/顾问/设备/转写关键词"
              clearable
              style="width: 240px"
              @keyup.enter="callPage = 1; loadCalls()"
            />
            <el-button @click="callPage = 1; loadCalls()">查询</el-button>
          </div>
        </div>

        <el-table :data="callRows" size="small" border>
          <el-table-column label="时间 / 场景与来源" width="185">
            <template #default="{ row }">
              <div>{{ formatTime(row.startedAt) }}</div>
              <div style="display: flex; gap: 4px; margin-top: 3px; flex-wrap: wrap">
                <el-tag
                  :type="row.sceneType === 'NEGOTIATION' ? 'danger' : row.sceneType === 'VISIT_ONSITE' ? 'warning' : 'primary'"
                  size="small"
                  effect="dark"
                >
                  {{ row.sceneType === "NEGOTIATION" ? "案场谈单" : row.sceneType === "VISIT_ONSITE" ? "现场带看" : "电话外呼" }}
                </el-tag>
                <el-tag v-if="row.projectName" size="small" type="info" effect="plain">{{ row.projectName }}</el-tag>
                <el-tag v-else size="small" effect="plain">{{ sourceLabels[row.sourceChannel] || row.sourceChannel }}</el-tag>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="顾问 / 工作机" width="165">
            <template #default="{ row }">
              <strong>{{ row.advisorName }}</strong>
              <div class="muted">{{ row.workPhone || row.deviceCode || "工作机在线" }}</div>
            </template>
          </el-table-column>
          <el-table-column label="通话客户" width="165">
            <template #default="{ row }">
              <el-button v-if="row.opportunityId" link type="primary" @click="openCustomerComm(row.opportunityId, row.customerName)">
                {{ row.customerName }}
              </el-button>
              <span v-else>{{ row.customerName }}</span>
              <div class="muted">{{ row.customerPhoneMasked }}</div>
            </template>
          </el-table-column>
          <el-table-column label="通时与有效性" width="145">
            <template #default="{ row }">
              <el-tag :type="row.validCall ? 'success' : 'info'" size="small" effect="dark">
                {{ row.validCall ? "有效跟进" : "未达标短呼" }} · {{ formatDuration(row.durationSec) }}
              </el-tag>
              <div v-if="row.autoFollowupWritten" class="muted" style="color: #16a34a; margin-top: 2px">✓ 已自动顺延保护期</div>
            </template>
          </el-table-column>
          <el-table-column label="在线听录音" width="275">
            <template #default="{ row }">
              <audio :src="resolveWorkphoneAudioUrl(row.recordingUrl)" controls preload="none" style="height: 32px; width: 250px" />
            </template>
          </el-table-column>
          <el-table-column label="AI 语音转写摘要 & 风控扫描" min-width="250">
            <template #default="{ row }">
              <div v-if="row.riskFlag" class="risk-inline">风险提示：{{ row.riskReason }}</div>
              <div>{{ row.aiSummary || row.transcriptText || "-" }}</div>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="225" fixed="right">
            <template #default="{ row }">
              <el-button size="small" link type="success" @click="openCallDeepAnalysis(row.id)">
                AI双向解剖
              </el-button>
              <el-button
                size="small"
                link
                type="warning"
                :loading="transcribingCallId === row.id"
                @click="handleTranscribeCall(row.id)"
              >
                AI转写
              </el-button>
              <el-button v-if="row.opportunityId" size="small" link type="primary" @click="openCustomerComm(row.opportunityId, row.customerName)">
                对话窗
              </el-button>
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="callPage" v-model:size="callSize" :total="callTotal" @change="loadCalls" />
      </el-tab-pane>

      <!-- Tab 2: 微信会话存档与防飞单审计 -->
      <el-tab-pane label="微信聊天记录审计" name="wechat">
        <div class="re-wp-filter-bar">
          <el-radio-group v-model="wxFilter" size="small" @change="wxPage = 1; loadWechat()">
            <el-radio-button value="ALL">全部微信消息</el-radio-button>
            <el-radio-button value="RISK">防飞单敏感词命中 ({{ wxKpis.riskMessageCount }})</el-radio-button>
            <el-radio-button value="RECALLED">撤回消息留底 ({{ wxKpis.recalledCount }})</el-radio-button>
          </el-radio-group>
          <div class="re-wp-search">
            <el-input
              v-model="wxKeyword"
              placeholder="搜聊天内容/客户微信/顾问姓名"
              clearable
              style="width: 250px"
              @keyup.enter="wxPage = 1; loadWechat()"
            />
            <el-button @click="wxPage = 1; loadWechat()">查询</el-button>
          </div>
        </div>

        <el-table :data="wxRows" size="small" border>
          <el-table-column label="发送时间 / 通道" width="168">
            <template #default="{ row }">
              <div>{{ formatTime(row.sentAt) }}</div>
              <div style="display: flex; gap: 4px; margin-top: 3px; flex-wrap: wrap">
                <el-tag size="small" effect="plain">{{ sourceLabels[row.sourceChannel] || row.sourceChannel }}</el-tag>
                <el-tag v-if="row.recalled" size="small" type="warning" effect="dark">已撤回·留底</el-tag>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="顾问 ↔ 客户微信" width="210">
            <template #default="{ row }">
              <div>
                <strong>{{ row.advisorName }}</strong>
                <span class="muted">{{ row.senderRole === "ADVISOR" ? " 发出 " : " 收到 " }}</span>
                <el-button v-if="row.opportunityId" link type="primary" @click="openCustomerComm(row.opportunityId, row.customerName)">
                  {{ row.customerWechatNick || row.customerName }}
                </el-button>
                <span v-else>{{ row.customerWechatNick || row.customerName }}</span>
              </div>
              <div class="muted">工作微信号：{{ row.workWechatId || "-" }}</div>
            </template>
          </el-table-column>
          <el-table-column label="聊天原文（含语音转文字与撤回留底）" min-width="320">
            <template #default="{ row }">
              <div :style="row.recalled ? 'text-decoration: line-through; color: #64748b' : ''">
                {{ row.contentText }}
              </div>
              <div v-if="row.riskFlag" class="risk-inline" style="margin-top: 4px">
                合规预警：{{ row.riskReason }}
              </div>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="125" fixed="right">
            <template #default="{ row }">
              <el-button v-if="row.opportunityId" size="small" link type="primary" @click="openCustomerComm(row.opportunityId, row.customerName)">
                还原聊天窗口
              </el-button>
              <el-button
                v-if="row.opportunityId"
                size="small"
                link
                @click="router.push('/apps/real_estate/customers/opportunities/' + row.opportunityId)"
              >
                客户档案
              </el-button>
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="wxPage" v-model:size="wxSize" :total="wxTotal" @change="loadWechat" />
      </el-tab-pane>

      <!-- Tab 3: 团队真实外呼与微信互动龙虎榜（仅店长及以上可见） -->
      <el-tab-pane v-if="isTeamManager" label="顾问真实通时与互动统计" name="stats">
        <el-table :data="pagedStats" size="small" border>
          <el-table-column prop="advisorName" label="销售顾问" width="130" />
          <el-table-column prop="deptName" label="所属部门" width="150" />
          <el-table-column label="绑定工作机 / 工作微信" min-width="210">
            <template #default="{ row }">
              <div>{{ row.deviceCode || "未绑定制机" }} {{ row.workPhone ? `(${row.workPhone})` : "" }}</div>
              <div class="muted">{{ row.wechatNickname || "-" }}</div>
            </template>
          </el-table-column>
          <el-table-column prop="totalCalls" label="总呼叫(通)" width="105" />
          <el-table-column prop="validCalls" label="有效通次" width="105">
            <template #default="{ row }">
              <strong style="color: #16a34a">{{ row.validCalls }}</strong>
            </template>
          </el-table-column>
          <el-table-column label="累计真实通时" width="135">
            <template #default="{ row }">{{ formatDuration(row.totalDurationSec) }}</template>
          </el-table-column>
          <el-table-column prop="wechatMsgCount" label="微信互动(条)" width="115" />
          <el-table-column label="风控预警" width="105">
            <template #default="{ row }">
              <el-tag :type="row.riskCount > 0 ? 'danger' : 'success'" size="small">
                {{ row.riskCount > 0 ? `${row.riskCount} 次预警` : "合规正常" }}
              </el-tag>
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="statPage" v-model:size="statSize" :total="statTotal" />
      </el-tab-pane>

      <!-- Tab 4: 定制工作手机绑定与离职一键交接（仅店长及以上可见） -->
      <el-tab-pane v-if="isTeamManager" label="定制工作机与离职交接" name="devices">
        <div class="re-wp-filter-bar">
          <div class="re-wp-search">
            <el-input v-model="deviceKeyword" placeholder="搜IMEI/工作手机号/微信号/领用人" clearable style="width: 260px" />
            <el-button @click="loadConfigAndDevices">查询</el-button>
          </div>
          <el-button v-if="isCompanyAdmin" type="primary" size="small" @click="openDeviceModal()">+ 登记新定制工作机</el-button>
        </div>

        <el-table :data="pagedDevices" size="small" border>
          <el-table-column prop="deviceCode" label="设备号 (IMEI/SN)" width="165" />
          <el-table-column prop="deviceModel" label="定制机型号" min-width="190" />
          <el-table-column prop="workPhone" label="工作手机号" width="125" />
          <el-table-column label="绑定工作微信" min-width="180">
            <template #default="{ row }">
              <div>{{ row.wechatNickname || "-" }}</div>
              <div class="muted">{{ row.wechatId || "-" }}</div>
            </template>
          </el-table-column>
          <el-table-column prop="ecUserId" label="EC坐席ID" width="115" />
          <el-table-column label="当前领用销售" width="155">
            <template #default="{ row }">
              <strong>{{ row.boundUserName || "待分配" }}</strong>
              <div class="muted">{{ row.boundDeptName || "" }}</div>
            </template>
          </el-table-column>
          <el-table-column label="累计留痕" width="145">
            <template #default="{ row }">
              通话 {{ row.callCount }} · 微信 {{ row.wechatCount }}
            </template>
          </el-table-column>
          <el-table-column v-if="isTeamManager" label="操作" width="165" fixed="right">
            <template #default="{ row }">
              <el-button v-if="isCompanyAdmin" size="small" link type="primary" @click="openDeviceModal(row)">编辑</el-button>
              <el-button size="small" link type="warning" @click="openHandover(row)">离职一键交接</el-button>
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="devPage" v-model:size="devSize" :total="devTotal" />
      </el-tab-pane>

      <!-- Tab 4.5: 外部线索自动入公海 + 企微/钉钉机器人推送 + 企微聊天侧边栏 -->
      <el-tab-pane v-if="isTeamManager" label="线索接入与企微推送" name="channels">
        <ReExternalChannelsPanel />
      </el-tab-pane>

      <!-- Tab 5: EC 开放平台接入与质检配置（仅总管理侧/平台超管可见） -->
      <el-tab-pane v-if="isCompanyAdmin" label="接入与回调配置" name="ec_config">
        <el-row :gutter="16">
          <el-col :xs="24" :lg="13">
            <el-card shadow="never">
              <template #header>
                <strong>1. EC 开放平台双推同步与质检参数</strong>
              </template>
              <el-form label-width="136px" size="default" :disabled="!isCompanyAdmin">
                <el-form-item label="接入模式">
                  <el-radio-group v-model="configForm.providerMode">
                    <el-radio value="EC_DUAL_SYNC">EC 开放平台 + 天枢双推并行（推荐）</el-radio>
                    <el-radio value="CUSTOM_WORKPHONE">纯定制机直推</el-radio>
                    <el-radio value="WECOM_DIRECT">企微会话存档直连</el-radio>
                  </el-radio-group>
                </el-form-item>
                <el-form-item label="EC 企业编号">
                  <el-input v-model="configForm.ecCorpId" placeholder="在 EC 管理后台的开放平台设置中获取企业编号" />
                </el-form-item>
                <el-form-item label="EC 应用编号">
                  <el-input v-model="configForm.ecAppId" placeholder="输入 EC 自建应用编号" />
                </el-form-item>
                <el-form-item label="EC 应用密钥">
                  <el-input
                    v-model="configForm.ecAppSecret"
                    type="password"
                    show-password
                    :placeholder="config?.ecAppSecretMasked ? `已配置 (${config.ecAppSecretMasked})，不修改请留空` : '输入 EC 应用密钥'"
                  />
                </el-form-item>
                <el-form-item label="双系统并行转发">
                  <div style="width: 100%">
                    <el-switch
                      v-model="configForm.dualForwardEnabled"
                      active-text="开启双系统并行推送（EC 原软件与天枢平台同步接收数据，互不抢占）"
                    />
                    <el-input
                      v-if="configForm.dualForwardEnabled"
                      v-model="configForm.dualForwardUrl"
                      style="margin-top: 6px"
                      placeholder="选填：若企微回调先指到本系统，填入 EC 回调 URL 实现毫秒级原样分流"
                    />
                  </div>
                </el-form-item>
                <el-form-item label="有效跟进通时门槛">
                  <el-input-number v-model="configForm.validCallMinSeconds" :min="5" :max="600" :step="5" />
                  <span style="margin-left: 8px; font-size: 12px; color: #64748b">秒（低于该秒数视为敷衍短呼，不顺延掉公海保护期）</span>
                </el-form-item>
                <el-form-item label="达标自动写跟进">
                  <el-switch
                    v-model="configForm.autoWriteFollowup"
                    active-text="有效通话自动生成客户跟进记录并顺延 7 天公海保护期"
                  />
                </el-form-item>
                <el-form-item label="防飞单敏感词库">
                  <el-input
                    v-model="configForm.riskKeywordsText"
                    type="textarea"
                    :rows="3"
                    placeholder="用逗号分隔，如：加我私人微信，私下返佣，换个名字买"
                  />
                </el-form-item>
                <el-form-item v-if="isCompanyAdmin">
                  <el-button type="primary" :loading="configSaving" @click="saveConfig">保存接入与质检配置</el-button>
                </el-form-item>
              </el-form>
            </el-card>
          </el-col>

          <el-col :xs="24" :lg="11">
            <el-card shadow="never" style="margin-bottom: 12px">
              <template #header>
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px">
                  <strong>2. 天枢系统回调接收地址（填入 EC / 定制机后台）</strong>
                  <el-button size="small" link type="primary" @click="showWebhookSecrets = !showWebhookSecrets">
                    {{ showWebhookSecrets ? "隐藏密钥" : "显示完整密钥" }}
                  </el-button>
                </div>
              </template>
              <div class="webhook-box">
                <div class="wh-item">
                  <div class="wh-label">① EC 开放平台统一 Webhook 地址（自动识别通话与企微消息）</div>
                  <div class="wh-url-row">
                    <code>{{ maskWebhookUrl(config?.ecWebhookUrl) }}</code>
                    <el-button size="small" type="primary" plain @click="copyText(config?.ecWebhookUrl || '', 'EC Webhook 地址')">复制</el-button>
                  </div>
                </div>
                <div class="wh-item">
                  <div class="wh-label">② 定制工作机「通话录音」专用回调地址</div>
                  <div class="wh-url-row">
                    <code>{{ maskWebhookUrl(config?.callWebhookUrl) }}</code>
                    <el-button size="small" plain @click="copyText(config?.callWebhookUrl || '', '通话录音回调地址')">复制</el-button>
                  </div>
                </div>
                <div class="wh-item">
                  <div class="wh-label">③ 定制工作机 / 企微「微信聊天记录」专用回调地址</div>
                  <div class="wh-url-row">
                    <code>{{ maskWebhookUrl(config?.wechatWebhookUrl) }}</code>
                    <el-button size="small" plain @click="copyText(config?.wechatWebhookUrl || '', '微信消息回调地址')">复制</el-button>
                  </div>
                </div>
              </div>
            </el-card>

            <el-card shadow="never">
              <template #header>
                <strong>3. 三步配通指南（不影响原 EC 正常使用）</strong>
              </template>
              <ol class="guide-steps">
                <li><strong>复制上方地址</strong>：部署公网域名后，复制第①条地址填入 EC 管理后台「开发设置 / 回调推送」（通话记录与跟进事件）。</li>
                <li><strong>对齐员工工作机</strong>：在「定制工作机与离职交接」Tab 中把销售的 <code>EC坐席ID / 工作手机号 / 工作微信号</code> 与本系统账号绑定。</li>
                <li><strong>双边无损运行</strong>：销售继续正常使用手里的定制手机打电话、聊微信，EC 原软件照常留存，同时所有录音与聊天毫秒级抄送进天枢客户档案！</li>
              </ol>
            </el-card>
          </el-col>
        </el-row>
      </el-tab-pane>
    </el-tabs>

    <!-- 登记/编辑定制工作机弹窗 -->
    <el-dialog v-model="deviceModalVisible" :title="deviceForm.id ? '编辑定制工作手机' : '登记新定制工作手机'" width="520px">
      <el-form label-width="115px" size="small">
        <el-form-item label="设备号(IMEI)" required>
          <el-input v-model="deviceForm.deviceCode" placeholder="如 IMEI-863921058803" />
        </el-form-item>
        <el-form-item label="定制机型号">
          <el-input v-model="deviceForm.deviceModel" placeholder="如 Redmi Note 13 政企定制版" />
        </el-form-item>
        <el-form-item label="本机工作手机号">
          <el-input v-model="deviceForm.workPhone" placeholder="如 13810086603" />
        </el-form-item>
        <el-form-item label="绑定工作微信号">
          <el-input v-model="deviceForm.wechatId" placeholder="如 wxid_tianshu_bj03" />
        </el-form-item>
        <el-form-item label="工作微信昵称">
          <el-input v-model="deviceForm.wechatNickname" placeholder="如 天枢新房顾问-小陈" />
        </el-form-item>
        <el-form-item label="EC 坐席员工ID">
          <el-input v-model="deviceForm.ecUserId" placeholder="选填，如 EC_UID_1003" />
        </el-form-item>
        <el-form-item label="领用销售顾问">
          <el-select v-model="deviceForm.boundUserId" clearable filterable placeholder="选择领用该手机的员工" style="width: 100%">
            <el-option v-for="u in teamUsers" :key="u.userId" :label="`${u.userName}${u.deptName ? ' · ' + u.deptName : ''}`" :value="u.userId" />
          </el-select>
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="deviceForm.remark" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="deviceModalVisible = false">取消</el-button>
        <el-button type="primary" :loading="deviceSaving" @click="submitDevice">保存绑定</el-button>
      </template>
    </el-dialog>

    <!-- 离职一键交接弹窗 -->
    <el-dialog v-model="handoverVisible" title="工作手机收回与离职一键交接" width="480px">
      <p style="margin: 0 0 12px; font-size: 13px; color: #475569">
        当前设备 <strong>{{ handoverTargetDevice?.deviceCode }}</strong>（工作微信：{{ handoverTargetDevice?.wechatNickname || "-" }}）原领用人为
        <strong>{{ handoverTargetDevice?.boundUserName || "未分配" }}</strong>。改绑后手机内全部微信好友与历史录音留痕完整保留在公司！
      </p>
      <el-form label-width="110px" size="small">
        <el-form-item label="接手新顾问" required>
          <el-select v-model="handoverForm.targetUserId" filterable placeholder="选择接手该工作机的销售顾问" style="width: 100%">
            <el-option v-for="u in teamUsers" :key="u.userId" :label="`${u.userName}${u.deptName ? ' · ' + u.deptName : ''}`" :value="u.userId" />
          </el-select>
        </el-form-item>
        <el-form-item label="同步移交私客">
          <el-switch v-model="handoverForm.transferOpportunities" active-text="将该员工名下在跟私客一并无缝移交给新顾问" />
        </el-form-item>
        <el-form-item label="交接备注">
          <el-input v-model="handoverForm.remark" placeholder="如：员工离职收回定制机转交新同事跟进" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="handoverVisible = false">取消</el-button>
        <el-button type="warning" :loading="handoverSaving" @click="submitHandover">确认一键交接</el-button>
      </template>
    </el-dialog>

    <!-- 总页面上传全触点录音弹窗 -->
    <el-dialog v-model="uploadAudioVisible" title="上传全触点录音（电话 / 现场带看 / 坐下谈单）" width="540px">
      <el-form label-width="96px" size="small">
        <el-form-item label="关联客户">
          <el-select v-model="uploadAudioForm.opportunityId" clearable filterable placeholder="选择已有建档客户（强烈推荐）" style="width: 100%">
            <el-option v-for="c in customerOptions" :key="c.id" :label="c.label" :value="c.id" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="!uploadAudioForm.opportunityId" label="客户称呼">
          <el-input v-model="uploadAudioForm.customerName" placeholder="未建档客户可手填称呼，如：周先生" />
        </el-form-item>
        <el-form-item label="录音场景" required>
          <el-radio-group v-model="uploadAudioForm.sceneType">
            <el-radio-button value="CALL">电话沟通</el-radio-button>
            <el-radio-button value="VISIT_ONSITE">现场带看</el-radio-button>
            <el-radio-button value="NEGOTIATION">坐下谈单</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="uploadAudioForm.sceneType !== 'CALL'" label="涉及楼盘">
          <el-input v-model="uploadAudioForm.projectName" placeholder="如：中海·寰宇未来" />
        </el-form-item>
        <el-form-item label="录音文件" required>
          <label class="el-button el-button--primary el-button--small is-plain" style="cursor: pointer">
            选择录音文件
            <input type="file" accept=".mp3,.wav,.m4a,.aac,.amr,.ogg,.webm,audio/*" style="display: none" @change="onPickHubAudio" />
          </label>
        </el-form-item>
        <el-form-item label="录音秒数">
          <el-input-number v-model="uploadAudioForm.durationSec" :min="1" :max="7200" />
          <span style="margin-left: 8px; color: #64748b; font-size: 12px">留空原文时将自动调用百炼语音大模型转写</span>
        </el-form-item>
        <el-form-item label="对话原文(选填)">
          <el-input v-model="uploadAudioForm.transcriptText" type="textarea" :rows="3" placeholder="留空自动语音识别转写；也可手动补充修正" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="uploadAudioVisible = false">取消</el-button>
        <el-button type="primary" :loading="uploadAudioSaving" @click="submitHubUploadAudio">上传并自动 AI 剖析</el-button>
      </template>
    </el-dialog>

    <!-- 总页面导入微信聊天记录弹窗（截图视觉识图 + 粘贴文本） -->
    <el-dialog v-model="importWxVisible" title="导入微信聊天记录（支持截图 AI 识图 / 粘贴文本）" width="560px">
      <el-form label-width="84px" size="small">
        <el-form-item label="关联客户">
          <el-select v-model="importWxOppId" clearable filterable placeholder="选择关联客户（导入后自动并入全渠道研判）" style="width: 100%">
            <el-option v-for="c in customerOptions" :key="c.id" :label="c.label" :value="c.id" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="!importWxOppId" label="客户称呼">
          <el-input v-model="importWxCustomerName" placeholder="选填，如：周先生" />
        </el-form-item>
        <el-form-item label="导入方式">
          <el-radio-group v-model="importWxMode">
            <el-radio-button value="screenshot">上传微信截图（AI 自动识图）</el-radio-button>
            <el-radio-button value="text">粘贴合并转发文本</el-radio-button>
          </el-radio-group>
        </el-form-item>
      </el-form>

      <template v-if="importWxMode === 'screenshot'">
        <p style="margin: 0 0 10px; font-size: 12.5px; color: #64748b">
          直接上传手机或电脑微信聊天截图（PNG / JPG / WebP），AI 视觉模型将自动按气泡左右位置区分<strong>客户（左白）</strong>与<strong>顾问（右绿）</strong>，逐条归档并触发防飞单扫描、合并到客户全渠道研判。
        </p>
        <label class="el-button el-button--primary el-button--small is-plain" style="cursor: pointer">
          选择微信截图
          <input type="file" accept="image/png,image/jpeg,image/webp,image/*" style="display: none" @change="onPickHubWxImage" />
        </label>
        <div v-if="wxPreviewUrl" style="margin-top: 10px; max-height: 240px; overflow: auto; border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px; background: #f8fafc">
          <img :src="wxPreviewUrl" alt="微信截图预览" style="max-width: 100%; display: block; border-radius: 4px" />
        </div>
      </template>
      <template v-else>
        <p style="margin: 0 0 8px; font-size: 12.5px; color: #64748b">
          每行一条（如 <code>客户：周六有空看房</code> / <code>顾问：我帮您提前报备锁客</code>），自动分角色还原气泡并防飞单扫描。
        </p>
        <el-input
          v-model="importWxRawText"
          type="textarea"
          :rows="6"
          placeholder="客户：5号楼11层758万含车位吗？&#10;顾问：周哥您好，758万是经理特批98折后的精装总价，车位可同步给您申请95折锁价！"
        />
      </template>

      <template #footer>
        <el-button @click="importWxVisible = false">取消</el-button>
        <el-button type="primary" :loading="importWxSaving" @click="submitHubImportWechat">
          {{ importWxMode === "screenshot" ? "AI 识图解析并归档" : "立即解析并归档" }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 客户级完整微信气泡与录音抽屉 -->
    <el-drawer v-model="commDrawerVisible" :title="`客户沟通全留痕 · ${commDrawerCustName}`" size="760px">
      <ReCustomerCommPanel
        v-if="commDrawerVisible && commDrawerOppId > 0"
        :opportunity-id="commDrawerOppId"
        :customer-name="commDrawerCustName"
        @synced="reloadAll"
      />
    </el-drawer>
    <ReCallDeepAnalysisDrawer v-model="deepDrawerVisible" :call-id="deepCallId" />
    <ReAdvisorAiToolkitDrawer v-model="copilotDrawerVisible" initial-tab="reply" />
    <el-drawer
      v-model="synthesisDrawerVisible"
      :title="`${synthesisCustName} · 全阶段录音分析与综合研判`"
      size="900px"
      append-to-body
    >
      <ReCustomerAudioHub v-if="synthesisDrawerVisible && synthesisOppId" :opportunity-id="synthesisOppId" />
    </el-drawer>
  </section>
</template>

<style scoped>
.re-workphone-page {
  padding: 4px 2px 18px;
}
.re-wp-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 14px;
}
.re-wp-header h2 {
  margin: 0 0 4px;
  font-size: 20px;
  color: #0f172a;
}
.re-wp-sub {
  margin: 0;
  font-size: 13px;
  color: #64748b;
}
.re-wp-head-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.re-wp-kpi-card {
  border-radius: 10px;
}
.kpi-label {
  font-size: 12px;
  color: #64748b;
}
.kpi-val {
  font-size: 20px;
  font-weight: 700;
  color: #0f172a;
  margin: 6px 0 4px;
}
.kpi-val .ok,
.kpi-val.ok {
  color: #16a34a;
}
.kpi-val.danger {
  color: #dc2626;
}
.kpi-sub {
  font-size: 12px;
  color: #64748b;
}
.re-wp-filter-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 12px;
}
.re-wp-search {
  display: flex;
  gap: 8px;
  align-items: center;
}
.muted {
  font-size: 12px;
  color: #64748b;
}
.risk-inline {
  color: #dc2626;
  font-weight: 600;
  font-size: 12.5px;
}
.webhook-box {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.wh-item {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  padding: 10px 12px;
  border-radius: 8px;
}
.wh-label {
  font-size: 12.5px;
  font-weight: 600;
  color: #334155;
  margin-bottom: 6px;
}
.wh-url-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.wh-url-row code {
  font-size: 12px;
  color: #1d4ed8;
  word-break: break-all;
  background: #eff6ff;
  padding: 5px 8px;
  border-radius: 6px;
  flex: 1;
}
.guide-steps {
  margin: 0;
  padding-left: 18px;
  color: #334155;
  font-size: 13px;
  line-height: 1.75;
}
</style>
