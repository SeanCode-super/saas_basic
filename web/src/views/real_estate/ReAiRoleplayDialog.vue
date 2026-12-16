<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { MagicStick, Promotion, Trophy } from "@element-plus/icons-vue";
import { runReSalesRoleplay, type ReAiRoleplayResult } from "@/api/modules/real-estate";

const props = defineProps<{ modelValue: boolean; projectId?: number }>();
const emit = defineEmits<{ (e: "update:modelValue", v: boolean): void }>();

const visible = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit("update:modelValue", v)
});

const persona = ref("PRICE_SENSITIVE");
const personas = [
  { value: "PRICE_SENSITIVE", label: "总价砍价敏感型" },
  { value: "SCHOOL_ANXIOUS", label: "学区纠结型家长" },
  { value: "FAMILY_HESITANT", label: "家人观望型客户" },
  { value: "COMPETITOR_COMPARER", label: "竞品深度比价型" }
];

const history = ref<Array<{ role: "buyer" | "advisor"; content: string }>>([]);
const userReply = ref("");
const latestCoach = ref<ReAiRoleplayResult | null>(null);
const busy = ref(false);

async function startSession() {
  history.value = [];
  latestCoach.value = null;
  userReply.value = "";
  busy.value = true;
  try {
    const res = await runReSalesRoleplay({ persona: persona.value, projectId: props.projectId });
    latestCoach.value = res;
    history.value.push({ role: "buyer", content: res.buyerReply });
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "启动陪练失败");
  } finally {
    busy.value = false;
  }
}

async function sendReply() {
  const text = userReply.value.trim();
  if (!text) return;
  history.value.push({ role: "advisor", content: text });
  userReply.value = "";
  busy.value = true;
  try {
    const res = await runReSalesRoleplay({
      persona: persona.value,
      projectId: props.projectId,
      history: history.value.map((h) => ({ role: h.role, content: h.content })),
      userReply: text
    });
    latestCoach.value = res;
    history.value.push({ role: "buyer", content: res.buyerReply });
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "陪练回复失败");
  } finally {
    busy.value = false;
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (open && !history.value.length) {
      void startSession();
    }
  }
);
</script>

<template>
  <el-dialog v-model="visible" width="920px" top="5vh" destroy-on-close>
    <template #header>
      <div class="rp-head">
        <el-icon style="color: #6366f1"><Trophy /></el-icon>
        <span>AI 销冠新人实战陪练场</span>
      </div>
    </template>

    <div class="rp-top-bar">
      <el-radio-group v-model="persona" size="small" @change="startSession">
        <el-radio-button v-for="p in personas" :key="p.value" :value="p.value">{{ p.label }}</el-radio-button>
      </el-radio-group>
      <el-button size="small" @click="startSession">重新开局</el-button>
    </div>

    <div class="rp-grid">
      <!-- 左侧：实战对话 -->
      <section class="rp-chat">
        <div class="rp-messages">
          <div v-for="(m, i) in history" :key="i" class="rp-msg" :class="`is-${m.role}`">
            <span class="rp-msg__who">{{ m.role === "buyer" ? latestCoach?.personaLabel || "模拟客户" : "我（置业顾问）" }}</span>
            <p class="rp-msg__bubble">{{ m.content }}</p>
          </div>
        </div>
        <div class="rp-input-row">
          <el-input
            v-model="userReply"
            type="textarea"
            :rows="3"
            placeholder="输入你的现场回应话术（例如：先共情认同客户顾虑 + 给出月供/得房率对比 + 约周末复看）"
            @keydown.ctrl.enter="sendReply"
          />
          <el-button type="primary" :loading="busy" :icon="Promotion" @click="sendReply">发送回应并评分</el-button>
        </div>
      </section>

      <!-- 右侧：销冠教练实时评分与示范 -->
      <section class="rp-coach">
        <div class="rp-coach__head">
          <el-icon style="color: #2563eb"><MagicStick /></el-icon>
          <strong>AI 销冠教练实时点评</strong>
          <el-tag v-if="latestCoach && latestCoach.coachScore > 0" :type="latestCoach.coachScore >= 80 ? 'success' : latestCoach.coachScore >= 60 ? 'warning' : 'danger'" effect="dark">
            {{ latestCoach.coachScore }} 分
          </el-tag>
        </div>
        <template v-if="latestCoach">
          <div class="rp-coach-card">
            <h5>本轮话术诊断</h5>
            <p>{{ latestCoach.coachFeedback }}</p>
          </div>
          <div class="rp-coach-card is-gold">
            <h5>销冠满分示范话术</h5>
            <p>{{ latestCoach.goldScript }}</p>
          </div>
          <div v-if="latestCoach.nextHints?.length" class="rp-coach-card">
            <h5>下一步实战要点</h5>
            <ul>
              <li v-for="h in latestCoach.nextHints" :key="h">{{ h }}</li>
            </ul>
          </div>
        </template>
      </section>
    </div>
  </el-dialog>
</template>

<style scoped>
.rp-head {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 700;
}

.rp-top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 14px;
}

.rp-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  gap: 14px;
}

.rp-chat {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.rp-messages {
  height: 330px;
  overflow-y: auto;
  padding: 12px;
  border-radius: 12px;
  background: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color-lighter);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.rp-msg {
  display: flex;
  flex-direction: column;
  max-width: 88%;
}

.rp-msg.is-advisor {
  align-self: flex-end;
  align-items: flex-end;
}

.rp-msg__who {
  font-size: 11px;
  color: var(--el-text-color-secondary);
  margin-bottom: 3px;
}

.rp-msg__bubble {
  margin: 0;
  padding: 9px 12px;
  border-radius: 10px;
  font-size: 13px;
  line-height: 1.55;
  background: #ffffff;
  border: 1px solid var(--el-border-color-lighter);
}

.rp-msg.is-advisor .rp-msg__bubble {
  background: #2563eb;
  color: #ffffff;
  border-color: #2563eb;
}

.rp-input-row {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

.rp-coach {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border-radius: 12px;
  background: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color-lighter);
}

.rp-coach__head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}

.rp-coach-card {
  padding: 10px 12px;
  border-radius: 10px;
  background: #ffffff;
  border: 1px solid var(--el-border-color-lighter);
}

.rp-coach-card.is-gold {
  background: linear-gradient(180deg, #fffbeb 0%, #ffffff 100%);
  border-color: #fde68a;
}

.rp-coach-card h5 {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 700;
}

.rp-coach-card p,
.rp-coach-card ul {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
}

.rp-coach-card ul {
  padding-left: 18px;
}

@media (max-width: 820px) {
  .rp-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
