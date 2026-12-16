<script setup lang="ts">
import { onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { Bot, Copy, MessageSquareText, RefreshCw, Sparkles, Swords } from "@lucide/vue";
import {
  getAdvisorDailyActions,
  type DailyActionItem,
  type DailyActionQueueResponse
} from "@/api/modules/real-estate-advisor-ai";
import ReAdvisorAiToolkitDrawer, { type AdvisorAiTab } from "./ReAdvisorAiToolkitDrawer.vue";

const emit = defineEmits<{
  (e: "openCustomer", oppId: number): void;
}>();

const loading = ref(false);
const queue = ref<DailyActionQueueResponse | null>(null);

const drawerVisible = ref(false);
const drawerTab = ref<AdvisorAiTab>("battle");
const drawerOppId = ref<number | undefined>(undefined);
const drawerCustName = ref<string | undefined>(undefined);

function openToolkit(tab: AdvisorAiTab, item?: DailyActionItem) {
  drawerTab.value = tab;
  drawerOppId.value = item?.opportunityId;
  drawerCustName.value = item?.customerName;
  drawerVisible.value = true;
}

async function copyScript(txt: string, name: string) {
  try {
    await navigator.clipboard.writeText(txt);
    ElMessage.success(`已复制「${name}」专属微信话术`);
  } catch {
    ElMessage.info(txt);
  }
}

async function load() {
  loading.value = true;
  try {
    queue.value = await getAdvisorDailyActions();
  } catch {
    // 静默兜底避免干扰主日程
  } finally {
    loading.value = false;
  }
}

onMounted(() => void load());
</script>

<template>
  <section v-loading="loading" class="ai-daily-card">
    <div class="ad-head">
      <div>
        <div class="ad-title">
          <Sparkles :size="15" class="re-lucide-icon" style="color: #2563eb" />
          今日 AI 赚钱行动清单 · {{ queue?.dateLabel || "今日" }}
        </div>
        <div v-if="queue?.items?.length" class="ad-sub">{{ queue.headlineSummary }}</div>
        <div v-else class="ad-sub">名下暂无活跃跟进客户，可从公海认领、极速录客，或随时点击右侧使用秒回外挂与实战对练。</div>
      </div>
      <div class="ad-actions">
        <el-button size="small" type="primary" @click="openToolkit('agent')">
          <Bot :size="13" class="re-lucide-icon" style="margin-right: 4px" />
          一句话 AI 代办
        </el-button>
        <el-button size="small" type="primary" plain @click="openToolkit('reply')">
          <MessageSquareText :size="13" class="re-lucide-icon" style="margin-right: 4px" />
          微信/谈单秒回外挂
        </el-button>
        <el-button size="small" plain @click="openToolkit('roleplay')">
          <Swords :size="13" class="re-lucide-icon" style="margin-right: 4px" />
          真实客户实战对练
        </el-button>
        <el-button size="small" @click="load">
          <RefreshCw :size="13" class="re-lucide-icon" style="margin-right: 4px" />
          刷新
        </el-button>
      </div>
    </div>

    <div v-if="queue?.items?.length" class="ad-list">
      <div v-for="item in queue.items.slice(0, 5)" :key="item.opportunityId" class="ad-row re-craft-card">
        <div class="ad-rank re-tabular">{{ item.rank }}</div>
        <div class="ad-main">
          <div class="ad-top">
            <el-button link type="primary" style="padding: 0; font-size: 14px; font-weight: 600" @click="emit('openCustomer', item.opportunityId)">
              {{ item.customerName }}
            </el-button>
            <span class="ad-badge" :class="item.urgencyCode === 'HOT_CLOSE' ? 'ok' : item.urgencyCode === 'POOL_WARNING' ? 'bad' : 'warn'">
              {{ item.urgencyLabel }}
            </span>
            <span class="ad-win re-tabular">胜率 {{ item.winProbabilityPct }}%</span>
            <span class="ad-muted">{{ item.phoneMasked || "-" }} · 录音 {{ item.callCount }} · 微信 {{ item.wechatCount }}</span>
          </div>
          <div class="ad-why">{{ item.whyNow }}</div>
          <div class="ad-goal"><span class="k">今日动作</span>{{ item.actionGoal }}</div>
        </div>
        <div class="ad-ops">
          <el-button size="small" type="primary" plain @click="openToolkit('battle', item)">30秒战前卡</el-button>
          <el-button size="small" plain @click="openToolkit('reply', item)">秒回外挂</el-button>
          <el-button size="small" plain @click="openToolkit('crm', item)">回写CRM</el-button>
          <el-button size="small" plain @click="openToolkit('proposal', item)">算价方案卡</el-button>
          <el-button size="small" link type="primary" @click="copyScript(item.readyWechatScript, item.customerName)">
            <Copy :size="12" class="re-lucide-icon" style="margin-right: 3px" />
            复制微信
          </el-button>
        </div>
      </div>
    </div>

    <ReAdvisorAiToolkitDrawer
      v-model="drawerVisible"
      :initial-tab="drawerTab"
      :opportunity-id="drawerOppId"
      :customer-name="drawerCustName"
      @synced="load"
    />
  </section>
</template>

<style scoped>
.ai-daily-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 14px 16px;
  margin-bottom: 14px;
}
.ad-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.ad-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 15px;
  font-weight: 600;
  color: #0f172a;
}
.ad-sub {
  font-size: 12.5px;
  color: #64748b;
  margin-top: 2px;
}
.ad-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.ad-empty {
  padding: 14px 0;
  font-size: 13px;
  color: #64748b;
}
.ad-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ad-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  flex-wrap: wrap;
}
.ad-rank {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: #0f172a;
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.ad-main {
  flex: 1;
  min-width: 260px;
}
.ad-top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.ad-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 999px;
}
.ad-badge.ok { background: #dcfce7; color: #15803d; }
.ad-badge.warn { background: #fef3c7; color: #b45309; }
.ad-badge.bad { background: #fee2e2; color: #b91c1c; }
.ad-win {
  font-size: 12px;
  font-weight: 600;
  color: #16a34a;
}
.ad-muted {
  font-size: 12px;
  color: #94a3b8;
}
.ad-why {
  font-size: 12px;
  color: #475569;
  margin-top: 3px;
}
.ad-goal {
  font-size: 12.5px;
  color: #0f172a;
  margin-top: 3px;
}
.ad-goal .k {
  font-size: 11px;
  font-weight: 600;
  color: #475569;
  background: #e2e8f0;
  padding: 0 5px;
  border-radius: 4px;
  margin-right: 6px;
}
.ad-ops {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
</style>
