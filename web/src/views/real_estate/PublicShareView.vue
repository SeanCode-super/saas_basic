<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute } from "vue-router";
import { ElMessage } from "element-plus";
import {
  submitPublicReShareFeedback,
  viewPublicReShare,
  type RePublicShareGuestView
} from "@/api/modules/real-estate";
import { familyShareNotes } from "@/utils/re-share-feedback";
import { formatExactMoney } from "@/utils/re-money";

const route = useRoute();
const token = computed(() => String(route.params.token || ""));
const phoneLast4 = ref("");
const feedbackScope = ref("ADVISOR_ONLY");
const likedNotes = ref("");
const room = ref("");
const revisit = ref(false);
const notes = computed(() => familyShareNotes(shareData.value?.memberFeedbackJson));
const loading = ref(false);
const shareData = ref<RePublicShareGuestView | null>(null);
const errorMsg = ref("");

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
  } catch (err: any) {
    errorMsg.value = err?.response?.data?.message || err?.message || "链接已撤回或核验失败";
    shareData.value = null;
  } finally {
    loading.value = false;
  }
}

async function submitFeedback() {
  if (!shareData.value || !likedNotes.value.trim()) return;
  try {
    shareData.value = await submitPublicReShareFeedback(token.value, {
      phoneLast4: phoneLast4.value.trim(),
      feedbackScope: feedbackScope.value,
      memberFeedbackJson: JSON.stringify({ note: likedNotes.value.trim(), room: room.value, revisit: feedbackScope.value === "GROUP" && revisit.value, submittedAt: new Date().toISOString() })
    });
    ElMessage.success("您的选房意见已保存");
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
          <el-table-column prop="projectName" label="项目" min-width="140" />
          <el-table-column prop="unitLabel" label="房号" width="130" />
          <el-table-column prop="layoutText" label="户型" width="120" />
          <el-table-column prop="areaSqm" label="面积(㎡)" width="100" />
          <el-table-column label="有效优惠方案" min-width="180"><template #default="{ row }"><div v-for="label in row.approvedBenefits" :key="label">{{ label }}</div><span v-if="!row.approvedBenefits?.length">暂无</span></template></el-table-column>
          <el-table-column label="参考总价（元）" min-width="165">
            <template #default="{ row }">{{ formatExactMoney(row.totalPrice) }}</template>
          </el-table-column>
        </el-table>

        <div class="re-guest-mobile-cards" style="margin-bottom: 16px">
          <el-card v-for="row in shareData.units" :key="row.unitId" shadow="never" style="margin-bottom: 10px">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px">
              <strong>{{ row.projectName }} · {{ row.unitLabel }}</strong>
              <el-tag size="small" type="primary">{{ formatExactMoney(row.totalPrice) }}</el-tag>
            </div>
            <div style="color: #64748b; font-size: 13px">
              {{ row.layoutText || "-" }} · 面积 {{ row.areaSqm || "-" }} ㎡
            </div>
            <div v-for="label in row.approvedBenefits" :key="label">可选方案 · {{ label }}</div>
          </el-card>
        </div>

        <section v-if="notes.length" aria-label="已分享的意见">
          <p v-for="(entry,i) in notes" :key="i"><strong>{{ entry.mine ? "我的意见" : "家人意见" }}</strong> · {{ entry.room }} {{ entry.note }}</p>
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
            <el-button type="success" :disabled="!likedNotes.trim()" @click="submitFeedback">提交选房意见</el-button>
          </el-form-item>
        </el-form>
      </template>
    </el-card>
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
</style>
