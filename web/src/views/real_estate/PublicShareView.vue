<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { useRoute } from "vue-router";
import { ElMessage } from "element-plus";
import {
  askPublicReAdvisor,
  submitPublicReShareFeedback,
  viewPublicReShare,
  type ReAiPublicAdvisorResult,
  type RePublicShareGuestView
} from "@/api/modules/real-estate";
import { pingPublicShareRadar } from "@/api/modules/real-estate-commercial";
import { familyShareNotes, summarizeShareReactions, type UnitReactionKind } from "@/utils/re-share-feedback";
import { formatExactMoney } from "@/utils/re-money";

const route = useRoute();
const token = computed(() => String(route.params.token || ""));
const phoneLast4 = ref("");
const feedbackScope = ref("ADVISOR_ONLY");
const likedNotes = ref("");
const room = ref("");
const revisit = ref(false);
const reactions = ref<Record<string, UnitReactionKind>>({});
const notes = computed(() => familyShareNotes(shareData.value?.memberFeedbackJson));
const reactionSummary = computed(() => summarizeShareReactions(shareData.value?.memberFeedbackJson));
const loading = ref(false);
const shareData = ref<RePublicShareGuestView | null>(null);
const errorMsg = ref("");
const aiQuestion = ref("");
const aiAsking = ref(false);
const aiAnswer = ref<ReAiPublicAdvisorResult | null>(null);
const fpPreviewVisible = ref(false);
const fpPreviewImage = ref("");
const fpPreviewTitle = ref("");
let stayTimer: ReturnType<typeof setInterval> | null = null;
let staySeconds = 0;

function sendRadar(eventType: string, extra?: { unitId?: number; unitLabel?: string; floorPlanName?: string; staySeconds?: number; detailText?: string }) {
  if (!token.value || !phoneLast4.value.trim()) return;
  void pingPublicShareRadar(token.value, {
    phoneLast4: phoneLast4.value.trim(),
    eventType,
    ...extra
  }).catch(() => {});
}

function openFloorPlanPreview(row: RePublicShareGuestView["units"][number]) {
  if (!row.floorPlanImageUrl) return;
  fpPreviewImage.value = row.floorPlanImageUrl;
  fpPreviewTitle.value = `${row.projectName} · ${row.unitLabel} · ${row.floorPlanName || row.layoutText || "户型图"}`;
  fpPreviewVisible.value = true;
  sendRadar("VIEW_FLOOR_PLAN", {
    unitId: row.unitId,
    unitLabel: row.unitLabel,
    floorPlanName: row.floorPlanName || row.layoutText
  });
}

onBeforeUnmount(() => {
  if (stayTimer) {
    clearInterval(stayTimer);
    stayTimer = null;
  }
});

async function askAdvisor(preset?: string) {
  const q = (preset || aiQuestion.value).trim();
  if (!q) return;
  aiQuestion.value = q;
  aiAsking.value = true;
  try {
    aiAnswer.value = await askPublicReAdvisor(token.value, phoneLast4.value.trim(), q);
    sendRadar("ASK_AI", { detailText: q.slice(0, 80) });
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "AI 置业顾问暂不可用");
  } finally {
    aiAsking.value = false;
  }
}

function toggleReaction(unitLabel: string, kind: UnitReactionKind, unitId?: number) {
  const next = { ...reactions.value };
  if (next[unitLabel] === kind) delete next[unitLabel];
  else {
    next[unitLabel] = kind;
    if (kind === "FAVORITE") {
      sendRadar("FAVORITE_UNIT", { unitId, unitLabel });
    }
  }
  reactions.value = next;
}

async function verifyAndLoad() {
  if (!phoneLast4.value.trim()) {
    ElMessage.warning("请输入受邀人手机尾号4位进行核验");
    return;
  }
  loading.value = true;
  errorMsg.value = "";
  try {
    shareData.value = await viewPublicReShare(token.value, phoneLast4.value.trim());
    feedbackScope.value = shareData.value.feedbackScope || "ADVISOR_ONLY";
    const previous = notes.value.find((entry) => entry.mine);
    likedNotes.value = previous?.note || "";
    room.value = previous?.room || "";
    revisit.value = previous?.revisit || false;
    reactions.value = previous?.reactions ? { ...previous.reactions } : {};
    const firstUnit = shareData.value.units?.[0];
    sendRadar("OPEN_SHARE", { unitId: firstUnit?.unitId, unitLabel: firstUnit?.unitLabel });
    if (stayTimer) clearInterval(stayTimer);
    staySeconds = 0;
    stayTimer = setInterval(() => {
      staySeconds += 25;
      sendRadar("DURATION_PING", {
        unitId: firstUnit?.unitId,
        unitLabel: firstUnit?.unitLabel,
        staySeconds
      });
    }, 25000);
  } catch (err: any) {
    errorMsg.value = err?.response?.data?.message || err?.message || "链接已撤回或核验失败";
    shareData.value = null;
  } finally {
    loading.value = false;
  }
}

async function submitFeedback() {
  if (!shareData.value) return;
  if (!likedNotes.value.trim() && Object.keys(reactions.value).length === 0) {
    ElMessage.warning("请至少收藏/排除一套房源或填写选房意见");
    return;
  }
  try {
    shareData.value = await submitPublicReShareFeedback(token.value, {
      phoneLast4: phoneLast4.value.trim(),
      feedbackScope: feedbackScope.value,
      memberFeedbackJson: JSON.stringify({
        note: likedNotes.value.trim(),
        room: room.value,
        revisit: feedbackScope.value === "GROUP" && revisit.value,
        reactions: reactions.value,
        submittedAt: new Date().toISOString()
      })
    });
    ElMessage.success("您的选房意见与偏好标记已保存");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "提交失败");
  }
}
</script>

<template>
  <main class="re-guest-shell" :data-watermark="shareData?.watermarkText || '天枢受邀家庭只读选房页'">
    <el-card class="re-guest-card">
      <template #header>
        <div class="re-guest-header">
          <h2>天枢受邀家庭选房单</h2>
          <el-tag type="info" size="small">免员工账号 · 尾号轻量核验 · 支持即时撤回</el-tag>
        </div>
      </template>

      <div v-if="!shareData" class="re-verify-box">
        <p class="re-verify-tip">请输入您预留手机号的最后 4 位数字，核验后查看受邀房源清单：</p>
        <div class="re-verify-row">
          <el-input v-model="phoneLast4" maxlength="4" placeholder="如：8888" style="width: 180px" />
          <el-button type="primary" :loading="loading" @click="verifyAndLoad">核验查看房源</el-button>
        </div>
        <el-alert v-if="errorMsg" :title="errorMsg" type="error" :closable="false" style="margin-top: 12px" />
      </div>

      <template v-else>
        <div class="re-watermark">{{ shareData.watermarkText }}</div>
        <el-alert :title="shareData.disclaimerText" type="warning" :closable="false" style="margin-bottom: 14px" />

        <el-table :data="shareData.units" size="small" border class="re-guest-desktop-table" style="margin-bottom: 16px">
          <el-table-column prop="projectName" label="项目" min-width="130" />
          <el-table-column prop="unitLabel" label="房号" width="120" />
          <el-table-column prop="layoutText" label="户型与户型图" width="160">
            <template #default="{ row }">
              <div style="display: flex; align-items: center; gap: 8px">
                <img
                  v-if="row.floorPlanImageUrl"
                  :src="row.floorPlanImageUrl"
                  alt="户型图"
                  style="width: 44px; height: 34px; object-fit: contain; border: 1px solid #e2e8f0; border-radius: 4px; background: #f8fafc; cursor: zoom-in"
                  @click="openFloorPlanPreview(row)"
                />
                <div>
                  <div>{{ row.layoutText || "-" }}</div>
                  <el-button
                    v-if="row.floorPlanImageUrl"
                    link
                    type="primary"
                    size="small"
                    style="padding: 0; height: auto"
                    @click="openFloorPlanPreview(row)"
                  >
                    看户型图
                  </el-button>
                </div>
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="areaSqm" label="面积(㎡)" width="90" />
          <el-table-column label="有效优惠方案" min-width="150"><template #default="{ row }"><div v-for="label in row.approvedBenefits" :key="label">{{ label }}</div><span v-if="!row.approvedBenefits?.length">暂无</span></template></el-table-column>
          <el-table-column label="参考总价（元）" min-width="140">
            <template #default="{ row }">{{ formatExactMoney(row.totalPrice) }}</template>
          </el-table-column>
          <el-table-column label="我的态度" width="165" fixed="right">
            <template #default="{ row }">
              <el-button size="small" :type="reactions[row.unitLabel] === 'FAVORITE' ? 'success' : 'default'" @click="toggleReaction(row.unitLabel, 'FAVORITE')">
                {{ reactions[row.unitLabel] === 'FAVORITE' ? '已收藏' : '收藏' }}
              </el-button>
              <el-button size="small" :type="reactions[row.unitLabel] === 'EXCLUDE' ? 'danger' : 'default'" @click="toggleReaction(row.unitLabel, 'EXCLUDE')">
                {{ reactions[row.unitLabel] === 'EXCLUDE' ? '已排除' : '排除' }}
              </el-button>
              <div v-if="reactionSummary[row.unitLabel]" style="font-size: 11px; color: #64748b; margin-top: 4px">
                收藏 {{ reactionSummary[row.unitLabel].favorites }} · 排除 {{ reactionSummary[row.unitLabel].excludes }}
              </div>
            </template>
          </el-table-column>
        </el-table>

        <div class="re-guest-mobile-cards" style="margin-bottom: 16px">
          <el-card v-for="row in shareData.units" :key="row.unitId" shadow="never" style="margin-bottom: 10px">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px">
              <strong>{{ row.projectName }} · {{ row.unitLabel }}</strong>
              <el-tag size="small" type="primary">{{ formatExactMoney(row.totalPrice) }}</el-tag>
            </div>
            <div style="color: #64748b; font-size: 13px; margin-bottom: 8px">
              {{ row.layoutText || "-" }} · 面积 {{ row.areaSqm || "-" }} ㎡
            </div>
            <div v-if="row.floorPlanImageUrl" style="margin-bottom: 8px; cursor: zoom-in" @click="openFloorPlanPreview(row)">
              <img :src="row.floorPlanImageUrl" alt="户型图" style="width: 100%; max-height: 180px; object-fit: contain; border-radius: 8px; border: 1px solid #e2e8f0; background: #f8fafc" />
            </div>
            <div v-for="label in row.approvedBenefits" :key="label">可选方案 · {{ label }}</div>
            <div style="display: flex; gap: 8px; margin-top: 8px; align-items: center">
              <el-button size="small" :type="reactions[row.unitLabel] === 'FAVORITE' ? 'success' : 'default'" @click="toggleReaction(row.unitLabel, 'FAVORITE')">
                {{ reactions[row.unitLabel] === 'FAVORITE' ? '已收藏' : '收藏这套' }}
              </el-button>
              <el-button size="small" :type="reactions[row.unitLabel] === 'EXCLUDE' ? 'danger' : 'default'" @click="toggleReaction(row.unitLabel, 'EXCLUDE')">
                {{ reactions[row.unitLabel] === 'EXCLUDE' ? '已排除' : '暂不考虑' }}
              </el-button>
            </div>
          </el-card>
        </div>

        <section v-if="notes.length" aria-label="已分享的意见">
          <p v-for="(entry,i) in notes" :key="i">
            <strong>{{ entry.mine ? "我的意见" : "家人意见" }}</strong>
            <span v-if="entry.room"> · {{ entry.room }}</span>
            <span v-if="entry.note"> {{ entry.note }}</span>
          </p>
        </section>
        <el-form label-width="110px">
          <el-form-item v-if="shareData.units.length" label="针对哪个房号">
            <el-select v-model="room" clearable placeholder="整份清单">
              <el-option v-for="unit in shareData.units" :key="unit.unitId" :label="unit.unitLabel" :value="unit.unitLabel" />
            </el-select>
          </el-form-item>
          <el-form-item label="反馈可见范围">
            <el-radio-group v-model="feedbackScope">
              <el-radio value="SELF_ONLY">仅自己可见（本浏览器）</el-radio>
              <el-radio value="ADVISOR_ONLY">仅对置业顾问可见</el-radio>
              <el-radio value="GROUP">对家庭组公开</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item v-if="feedbackScope === 'GROUP'">
            <el-checkbox v-model="revisit">请顾问在下次复看时确认这个问题</el-checkbox>
          </el-form-item>
          <el-form-item label="我的选房意见">
            <el-input v-model="likedNotes" type="textarea" :rows="2" maxlength="1200" placeholder="如：喜欢 1201 南北通透，想确认周末复看" />
          </el-form-item>
          <el-form-item>
            <el-button type="success" :disabled="!likedNotes.trim() && !Object.keys(reactions).length" @click="submitFeedback">提交收藏与选房意见</el-button>
          </el-form-item>
        </el-form>

        <!-- 7x24h AI 置业顾问（严控幻觉，仅基于授权分享房源回答） -->
        <section class="re-guest-ai">
          <h4>7×24h AI 置业顾问（严控幻觉 · 仅据实解答本方案房源）</h4>
          <div class="re-guest-ai__chips">
            <el-button
              v-for="q in (aiAnswer?.suggestedQuestions || ['这套房首付和月供大概多少？', '几套方案里哪套总价门槛最低？', '能帮我约一下周末带家人复看吗？'])"
              :key="q"
              size="small"
              plain
              @click="askAdvisor(q)"
            >
              {{ q }}
            </el-button>
          </div>
          <div class="re-guest-ai__row">
            <el-input v-model="aiQuestion" placeholder="输入您关心的问题（如：首付月供、总价最低哪套）" @keyup.enter="askAdvisor()" />
            <el-button type="primary" :loading="aiAsking" @click="askAdvisor()">咨询 AI 顾问</el-button>
          </div>
          <div v-if="aiAnswer" class="re-guest-ai__reply">
            <p>{{ aiAnswer.answer }}</p>
            <small v-if="aiAnswer.citedFacts?.length">核验依据：{{ aiAnswer.citedFacts.join(" | ") }}</small>
          </div>
        </section>
      </template>
    </el-card>
    <el-dialog v-model="fpPreviewVisible" :title="fpPreviewTitle" width="760px" align-center>
      <div style="text-align: center; background: #f8fafc; padding: 12px; border-radius: 10px">
        <img v-if="fpPreviewImage" :src="fpPreviewImage" alt="高清户型图" style="max-width: 100%; max-height: 68vh; object-fit: contain" />
      </div>
    </el-dialog>
  </main>
</template>

<style scoped>
.re-guest-shell {
  min-height: 100vh;
  background: #f1f5f9;
  padding: 24px;
  display: flex;
  justify-content: center;
}

.re-guest-mobile-cards {
  display: none;
}

@media (max-width: 768px) {
  .re-guest-shell {
    padding: 12px;
  }

  .re-guest-desktop-table {
    display: none;
  }

  .re-guest-mobile-cards {
    display: block;
  }
}

.re-guest-card {
  width: 100%;
  max-width: 760px;
}

.re-guest-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-verify-tip {
  color: #475569;
  margin-bottom: 10px;
}

.re-verify-row {
  display: flex;
  gap: 10px;
}

.re-watermark {
  font-size: 12px;
  color: #94a3b8;
  margin-bottom: 8px;
}

.re-guest-ai {
  margin-top: 18px;
  padding: 14px;
  border-radius: 12px;
  background: linear-gradient(135deg, #eff6ff 0%, #f8fafc 100%);
  border: 1px solid #bfdbfe;
}

.re-guest-ai h4 {
  margin: 0 0 10px;
  font-size: 14px;
  color: #1e3a8a;
}

.re-guest-ai__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 10px;
}

.re-guest-ai__row {
  display: flex;
  gap: 8px;
}

.re-guest-ai__reply {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #ffffff;
  border: 1px solid #dbeafe;
}

.re-guest-ai__reply p {
  margin: 0 0 6px;
  font-size: 13px;
  line-height: 1.6;
  color: #0f172a;
}

.re-guest-ai__reply small {
  font-size: 11px;
  color: #64748b;
}
</style>
