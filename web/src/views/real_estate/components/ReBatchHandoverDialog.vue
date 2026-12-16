<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  batchHandoverOpportunities,
  listHandoverLogs,
  type HandoverLogItem
} from "@/api/modules/real-estate-commercial";

const props = defineProps<{
  modelValue: boolean;
  teamUsers: Array<{ id: number; username?: string; nickname?: string }>;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", value: boolean): void;
  (e: "done"): void;
}>();

const visible = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit("update:modelValue", v)
});

const saving = ref(false);
const loadingLogs = ref(false);
const logs = ref<HandoverLogItem[]>([]);

const form = reactive({
  fromUserId: undefined as number | undefined,
  toUserId: undefined as number | undefined,
  reason: "顾问离职/调岗，在途客户资产全量交接"
});

async function loadLogs() {
  loadingLogs.value = true;
  try {
    logs.value = await listHandoverLogs();
  } catch {
    logs.value = [];
  } finally {
    loadingLogs.value = false;
  }
}

watch(visible, (open) => {
  if (open) void loadLogs();
});

async function submitHandover() {
  if (!form.fromUserId || !form.toUserId) {
    ElMessage.warning("请选择转出顾问和接手顾问");
    return;
  }
  if (form.fromUserId === form.toUserId) {
    ElMessage.warning("转出顾问与接手顾问不能为同一人");
    return;
  }
  if (!form.reason.trim()) {
    ElMessage.warning("请填写交接原因（写入审计台账）");
    return;
  }
  try {
    await ElMessageBox.confirm(
      "确认将该顾问名下全部在途客户、待办跟进计划及未完成预约带看一键交接给目标顾问吗？此操作将写入防飞单审计日志。",
      "确认一键交接",
      { type: "warning" }
    );
  } catch {
    return;
  }
  saving.value = true;
  try {
    const res = await batchHandoverOpportunities({
      fromUserId: form.fromUserId,
      toUserId: form.toUserId,
      reason: form.reason.trim()
    });
    ElMessage.success(
      `交接完成：已移交客户 ${res.opportunityCount} 位、待办计划 ${res.planCount} 条、预约带看 ${res.visitCount} 场`
    );
    await loadLogs();
    emit("done");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "交接失败");
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <el-dialog v-model="visible" title="防飞单 · 离职/调岗一键客户资产交接" width="720px" align-center destroy-on-close>
    <el-alert
      type="info"
      :closable="false"
      style="margin-bottom: 14px"
      title="一键将离职或调岗顾问名下所有在途客户、未完成待办计划与已预约带看无缝移交接手人，并保留完整审计追踪记录。"
    />

    <el-form label-width="96px" size="small">
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="转出顾问" required>
            <el-select v-model="form.fromUserId" filterable placeholder="选择转出人" style="width: 100%">
              <el-option
                v-for="u in teamUsers"
                :key="u.id"
                :value="u.id"
                :label="`${u.nickname || u.username} (#${u.id})`"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="接手顾问" required>
            <el-select v-model="form.toUserId" filterable placeholder="选择接手人" style="width: 100%">
              <el-option
                v-for="u in teamUsers"
                :key="u.id"
                :value="u.id"
                :label="`${u.nickname || u.username} (#${u.id})`"
              />
            </el-select>
          </el-form-item>
        </el-col>
      </el-row>
      <el-form-item label="交接说明" required>
        <el-input v-model="form.reason" placeholder="填写离职/调岗原因，写入审计日志" />
      </el-form-item>
      <el-form-item>
        <el-button type="primary" :loading="saving" @click="submitHandover">立即执行一键全量交接</el-button>
      </el-form-item>
    </el-form>

    <div class="ho-logs">
      <h4>历史交接审计台账</h4>
      <el-table v-loading="loadingLogs" :data="logs" size="small" border max-height="220">
        <el-table-column label="时间" width="145">
          <template #default="{ row }">{{ String(row.createdAt || "").replace("T", " ").slice(0, 16) }}</template>
        </el-table-column>
        <el-table-column label="转出人" prop="fromUserName" width="95" />
        <el-table-column label="接手人" prop="toUserName" width="95" />
        <el-table-column label="移交资产" width="150">
          <template #default="{ row }">
            客户 {{ row.opportunityCount }} · 计划 {{ row.planCount }} · 带看 {{ row.visitCount }}
          </template>
        </el-table-column>
        <el-table-column label="交接原因" prop="reason" min-width="150" show-overflow-tooltip />
      </el-table>
    </div>
  </el-dialog>
</template>

<style scoped>
.ho-logs {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid #e2e8f0;
}

.ho-logs h4 {
  margin: 0 0 8px;
  font-size: 13.5px;
  color: #0f172a;
}
</style>
