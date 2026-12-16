<script setup lang="ts">
import { onMounted, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { listReProjects, addReFollowUp, listReOpportunities, type ReOpportunitySummary, type ReProjectRow } from "@/api/modules/real-estate";
import { runAdvisorReplyCopilot, type ReplyCopilotResponse } from "@/api/modules/real-estate-advisor-ai";
import { listProjectFloorPlans, listRecentVisitorRadar, type ProjectFloorPlanItem, type VisitorRadarItem } from "@/api/modules/real-estate-commercial";
import ReSalesPosterDialog, { type PosterPayload } from "./components/ReSalesPosterDialog.vue";
import { useAuthStore } from "@/stores/modules/auth";

const authStore = useAuthStore();

const router = useRouter();
const tab = ref<"reply" | "floorplans" | "radar" | "followup">("reply");

// 1. AI 秒回
const clientMsg = ref("");
const replyLoading = ref(false);
const replyData = ref<ReplyCopilotResponse | null>(null);
const selectedOppId = ref<number | undefined>(undefined);
const opportunities = ref<ReOpportunitySummary[]>([]);

// 2. 户型图速查
const projects = ref<ReProjectRow[]>([]);
const selectedProjectId = ref<number | undefined>(undefined);
const floorPlans = ref<ProjectFloorPlanItem[]>([]);
const fpLoading = ref(false);
const posterVisible = ref(false);
const posterPayload = ref<PosterPayload | null>(null);

// 3. 访客雷达
const radarList = ref<VisitorRadarItem[]>([]);

// 4. 快捷跟进
const fuForm = reactive({
  channel: "WECHAT",
  summary: "",
  nextAction: ""
});
const fuSaving = ref(false);

async function init() {
  try {
    const [opps, projs, radars] = await Promise.all([
      listReOpportunities({ page: 1, size: 30 }),
      listReProjects(),
      listRecentVisitorRadar(undefined, 10)
    ]);
    opportunities.value = opps || [];
    selectedOppId.value = opportunities.value[0]?.id;
    projects.value = projs || [];
    selectedProjectId.value = projects.value.find((p) => p.id === 2)?.id || projects.value[0]?.id;
    radarList.value = radars || [];
    if (selectedProjectId.value) {
      await loadFloorPlans();
    }
  } catch {
    // ignore
  }
}

async function loadFloorPlans() {
  if (!selectedProjectId.value) return;
  fpLoading.value = true;
  try {
    floorPlans.value = await listProjectFloorPlans(selectedProjectId.value);
  } finally {
    fpLoading.value = false;
  }
}

async function generateReply() {
  if (!clientMsg.value.trim()) {
    ElMessage.warning("请粘贴客户刚发的微信消息");
    return;
  }
  replyLoading.value = true;
  try {
    replyData.value = await runAdvisorReplyCopilot({
      opportunityId: selectedOppId.value,
      customerMessage: clientMsg.value.trim(),
      scene: "WECHAT"
    });
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "生成失败");
  } finally {
    replyLoading.value = false;
  }
}

async function copyScript(text: string, label = "话术") {
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success(`${label}已复制，直接粘贴发客户`);
  } catch {
    ElMessage.info(text);
  }
}

function openFpPoster(fp: ProjectFloorPlanItem) {
  posterPayload.value = {
    kind: "FLOOR_PLAN",
    projectName: fp.projectName,
    headline: `${fp.layoutCode} · ${fp.layoutName}`,
    imageUrl: fp.imageUrl,
    priceLabel: fp.priceMin ? `参考约 ${(fp.priceMin / 10000).toFixed(0)}万起` : "一房一价",
    metrics: [
      { label: "居室", value: fp.roomStructure },
      { label: "建面", value: fp.areaSqm ? `${fp.areaSqm}㎡` : "-" },
      { label: "朝向", value: (fp.orientation || "南北通透").split("·")[0] }
    ],
    highlights: fp.highlights || [],
    pitchSummary: fp.aiPitchScript,
    shareUrl: `${window.location.origin}/public/re-floor-plan/${fp.id}${authStore.currentUser?.userId ? `?advisor=${authStore.currentUser.userId}` : ""}`
  };
  posterVisible.value = true;
}

async function submitQuickFollowUp() {
  if (!selectedOppId.value || !fuForm.summary.trim()) {
    ElMessage.warning("请选择客户并填写沟通摘要");
    return;
  }
  fuSaving.value = true;
  try {
    await addReFollowUp({
      opportunityId: selectedOppId.value,
      channel: fuForm.channel,
      quoteOrSummary: fuForm.summary.trim(),
      nextAction: fuForm.nextAction.trim() || undefined
    });
    ElMessage.success("跟进已归档到 CRM");
    fuForm.summary = "";
    fuForm.nextAction = "";
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "保存失败");
  } finally {
    fuSaving.value = false;
  }
}

onMounted(init);
</script>

<template>
  <div class="sb-shell">
    <div class="sb-frame">
      <header class="sb-header">
        <div>
          <strong>天枢 · 企微聊天侧边栏</strong>
          <p>360px 窄屏随身外挂 · 边聊微信边逼单</p>
        </div>
        <el-button size="small" link type="primary" @click="router.push('/apps/real_estate/work/today')">
          返回工作台
        </el-button>
      </header>

      <div class="sb-customer-bar">
        <el-select v-model="selectedOppId" filterable size="small" placeholder="选择当前聊天客户" style="width: 100%">
          <el-option v-for="o in opportunities" :key="o.id" :value="o.id" :label="`${o.title} (${o.stage})`" />
        </el-select>
      </div>

      <nav class="sb-tabs">
        <button :class="{ active: tab === 'reply' }" @click="tab = 'reply'">AI 秒回</button>
        <button :class="{ active: tab === 'floorplans' }" @click="tab = 'floorplans'">发户型</button>
        <button :class="{ active: tab === 'radar' }" @click="tab = 'radar'">访客雷达</button>
        <button :class="{ active: tab === 'followup' }" @click="tab = 'followup'">记跟进</button>
      </nav>

      <div class="sb-body">
        <!-- Tab 1: AI 秒回 -->
        <div v-if="tab === 'reply'" class="sb-pane">
          <el-input
            v-model="clientMsg"
            type="textarea"
            :rows="3"
            placeholder="粘贴客户刚发来的微信话术，例如：你们单价还是有点贵，隔壁二手房才8万多..."
          />
          <el-button type="primary" size="small" style="width: 100%; margin-top: 8px" :loading="replyLoading" @click="generateReply">
            3 秒生成 3 版高情商回复
          </el-button>

          <div v-if="replyData" class="sb-replies">
            <div class="sb-subtext">潜台词：{{ replyData.customerSubtext }}</div>
            <div v-for="opt in replyData.replies" :key="opt.styleKey" class="sb-reply-card">
              <div class="sb-reply-head">
                <strong>{{ opt.styleLabel }}</strong>
                <el-button size="small" link type="primary" @click="copyScript(opt.script, opt.styleLabel)">一键复制</el-button>
              </div>
              <p>{{ opt.script }}</p>
            </div>
          </div>
        </div>

        <!-- Tab 2: 发户型图 -->
        <div v-else-if="tab === 'floorplans'" class="sb-pane" v-loading="fpLoading">
          <el-select v-model="selectedProjectId" size="small" style="width: 100%; margin-bottom: 10px" @change="loadFloorPlans">
            <el-option v-for="p in projects" :key="p.id" :value="p.id" :label="p.projectName" />
          </el-select>
          <div v-for="fp in floorPlans" :key="fp.id" class="sb-fp-card">
            <img :src="fp.imageUrl || '/floor-plans/layout-3r2h2b.svg'" :alt="fp.layoutName" class="sb-fp-img" />
            <div class="sb-fp-info">
              <strong>{{ fp.layoutCode }} · {{ fp.layoutName }}</strong>
              <span>{{ fp.roomStructure }} · {{ fp.areaSqm }}㎡ · 可售 {{ fp.availableUnitCount }} 套</span>
              <div class="sb-fp-btns">
                <el-button size="small" type="primary" plain @click="openFpPoster(fp)">生成海报发客户</el-button>
                <el-button size="small" link type="primary" @click="copyScript(fp.aiPitchScript || fp.layoutName, '户型讲盘话术')">复制话术</el-button>
              </div>
            </div>
          </div>
        </div>

        <!-- Tab 3: 访客雷达 -->
        <div v-else-if="tab === 'radar'" class="sb-pane">
          <div v-if="!radarList.length" class="sb-empty">暂无客户访客动态</div>
          <div v-for="r in radarList" :key="r.id" class="sb-radar-card">
            <div class="sb-radar-top">
              <strong>{{ r.opportunityTitle }}</strong>
              <span>{{ String(r.createdAt || "").replace("T", " ").slice(5, 16) }}</span>
            </div>
            <p>{{ r.detailText }}</p>
          </div>
        </div>

        <!-- Tab 4: 快捷记跟进 -->
        <div v-else class="sb-pane">
          <el-radio-group v-model="fuForm.channel" size="small" style="margin-bottom: 8px">
            <el-radio-button value="WECHAT">微信</el-radio-button>
            <el-radio-button value="PHONE">电话</el-radio-button>
            <el-radio-button value="ONSITE">面谈</el-radio-button>
          </el-radio-group>
          <el-input v-model="fuForm.summary" type="textarea" :rows="4" placeholder="记录本次微信核心沟通结论..." />
          <el-input v-model="fuForm.nextAction" size="small" placeholder="下一步待办（选填）" style="margin-top: 8px" />
          <el-button type="primary" size="small" style="width: 100%; margin-top: 10px" :loading="fuSaving" @click="submitQuickFollowUp">
            一键归档跟进
          </el-button>
        </div>
      </div>
    </div>
    <ReSalesPosterDialog v-model="posterVisible" :payload="posterPayload" />
  </div>
</template>

<style scoped>
.sb-shell {
  min-height: 100vh;
  background: #f1f5f9;
  display: flex;
  justify-content: center;
  padding: 16px;
}

.sb-frame {
  width: 100%;
  max-width: 380px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 14px;
  box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  max-height: calc(100vh - 32px);
}

.sb-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  background: #0f172a;
  color: #ffffff;
}

.sb-header strong {
  font-size: 14px;
}

.sb-header p {
  margin: 2px 0 0;
  font-size: 11px;
  color: #94a3b8;
}

.sb-customer-bar {
  padding: 10px 12px 6px;
  background: #f8fafc;
}

.sb-tabs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  border-bottom: 1px solid #e2e8f0;
  background: #f8fafc;
}

.sb-tabs button {
  border: 0;
  background: transparent;
  padding: 9px 4px;
  font-size: 12.5px;
  color: #64748b;
  cursor: pointer;
  border-bottom: 2px solid transparent;
}

.sb-tabs button.active {
  color: #2563eb;
  font-weight: 600;
  border-bottom-color: #2563eb;
  background: #ffffff;
}

.sb-body {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
}

.sb-replies {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sb-subtext {
  font-size: 12px;
  color: #1d4ed8;
  background: #eff6ff;
  padding: 7px 10px;
  border-radius: 6px;
}

.sb-reply-card {
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 8px 10px;
}

.sb-reply-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
  font-size: 12.5px;
}

.sb-reply-card p {
  margin: 0;
  font-size: 12.5px;
  color: #334155;
  line-height: 1.5;
}

.sb-fp-card {
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  overflow: hidden;
  margin-bottom: 10px;
}

.sb-fp-img {
  width: 100%;
  height: 150px;
  object-fit: contain;
  background: #f8fafc;
  border-bottom: 1px solid #f1f5f9;
}

.sb-fp-info {
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sb-fp-info strong {
  font-size: 13px;
  color: #0f172a;
}

.sb-fp-info span {
  font-size: 11.5px;
  color: #64748b;
}

.sb-fp-btns {
  display: flex;
  gap: 8px;
  margin-top: 4px;
}

.sb-radar-card {
  padding: 8px 10px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  margin-bottom: 8px;
}

.sb-radar-top {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  margin-bottom: 4px;
}

.sb-radar-top span {
  color: #94a3b8;
}

.sb-radar-card p {
  margin: 0;
  font-size: 12px;
  color: #475569;
}

.sb-empty {
  text-align: center;
  padding: 24px 0;
  font-size: 12.5px;
  color: #94a3b8;
}
</style>
