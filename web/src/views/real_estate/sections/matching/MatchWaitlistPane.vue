<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  closeReHomePlan,
  createReHomePlan,
  listReHomePlans,
  listReProjectUnits,
  listReReplacementHolds,
  requestReUnitHold,
  type ReHomePlanRow,
  type ReUnitRow
} from "@/api/modules/real-estate";
import { useRealEstateStore } from "@/stores/modules/real-estate";

const props = defineProps<{
  opportunityId?: number;
}>();

const emit = defineEmits<{
  (e: "goQuote", oppId?: number, projectId?: number, unitId?: number): void;
  (e: "scheduleVisit", oppId: number, projectCode?: string, unitLabel?: string): void;
  (e: "openCustomer", oppId: number): void;
}>();

const store = useRealEstateStore();
const activeTab = ref<"REPLACEMENT" | "WAITLIST">("REPLACEMENT");
const loading = ref(false);
const rows = ref<ReHomePlanRow[]>([]);
const dialogVisible = ref(false);
const saving = ref(false);
const holds = ref<Array<{ id: number; label: string; deadline: string }>>([]);
const projectUnits = ref<ReUnitRow[]>([]);

const form = reactive({
  opportunityId: undefined as number | undefined,
  kind: "REPLACEMENT" as "REPLACEMENT" | "WAITLIST",
  title: "",
  dueDate: "",
  fundsDateCertainty: "ESTIMATED" as "CONFIRMED" | "ESTIMATED" | "UNKNOWN",
  oldHomeFundsDate: "",
  holdRequestId: undefined as number | undefined,
  timelineEvidence: "",
  targetProjectId: undefined as number | undefined,
  targetUnitId: undefined as number | undefined,
  targetUnitLabel: ""
});

const replacementRows = computed(() => rows.value.filter((r) => r.kind === "REPLACEMENT"));
const waitlistRows = computed(() => rows.value.filter((r) => r.kind === "WAITLIST"));

const CERTAINTY_LABELS: Record<string, { text: string; type: "success" | "warning" | "info" }> = {
  CONFIRMED: { text: "合同确定", type: "success" },
  ESTIMATED: { text: "客户预计", type: "warning" },
  UNKNOWN: { text: "暂未确定", type: "info" }
};

async function loadPlans() {
  loading.value = true;
  try {
    await Promise.all([store.ensureOpportunities(), store.ensureProjects()]);
    rows.value = await listReHomePlans(1, 100);
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "读取候补与置换计划失败");
  } finally {
    loading.value = false;
  }
}

async function openCreate(kind: "REPLACEMENT" | "WAITLIST") {
  form.kind = kind;
  form.opportunityId = props.opportunityId || store.selectedOpportunityId;
  form.title = "";
  form.dueDate = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);
  form.fundsDateCertainty = "ESTIMATED";
  form.oldHomeFundsDate = "";
  form.holdRequestId = undefined;
  form.timelineEvidence = "";
  form.targetProjectId = undefined;
  form.targetUnitId = undefined;
  form.targetUnitLabel = "";
  dialogVisible.value = true;
  if (form.opportunityId) {
    holds.value = await listReReplacementHolds(form.opportunityId).catch(() => []);
  }
}

watch(
  () => form.opportunityId,
  async (oppId) => {
    if (dialogVisible.value && oppId && form.kind === "REPLACEMENT") {
      holds.value = await listReReplacementHolds(oppId).catch(() => []);
    }
  }
);

watch(
  () => form.targetProjectId,
  async (pid) => {
    form.targetUnitId = undefined;
    if (pid) {
      projectUnits.value = await listReProjectUnits(pid).catch(() => []);
    } else {
      projectUnits.value = [];
    }
  }
);

async function submitPlan() {
  if (!form.opportunityId || !form.title.trim() || !form.dueDate) {
    ElMessage.warning("请选择客户、填写计划名称和目标节点日期");
    return;
  }
  if (form.kind === "REPLACEMENT" && form.fundsDateCertainty !== "UNKNOWN" && (!form.oldHomeFundsDate || !form.timelineEvidence.trim())) {
    ElMessage.warning("置换计划需填写旧房款到账日期及核对依据（若未定请选「暂未确定」）");
    return;
  }
  saving.value = true;
  try {
    const unit = projectUnits.value.find((u) => u.id === form.targetUnitId);
    await createReHomePlan({
      opportunityId: form.opportunityId,
      kind: form.kind,
      title: form.title.trim(),
      dueDate: form.dueDate,
      fundsDateCertainty: form.fundsDateCertainty,
      oldHomeFundsDate: form.kind === "REPLACEMENT" && form.fundsDateCertainty !== "UNKNOWN" ? form.oldHomeFundsDate : undefined,
      holdRequestId: form.holdRequestId,
      timelineEvidence: form.timelineEvidence.trim() || undefined,
      targetProjectId: form.targetProjectId,
      targetUnitId: form.targetUnitId,
      targetUnitLabel: unit?.unitLabel || form.targetUnitLabel.trim() || undefined
    });
    ElMessage.success(form.kind === "REPLACEMENT" ? "置换资金倒排已登记" : "候补登记已提交（不占销控库存）");
    dialogVisible.value = false;
    await loadPlans();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "登记失败");
  } finally {
    saving.value = false;
  }
}

async function handleClose(row: ReHomePlanRow, result: "COMPLETED" | "WITHDRAWN") {
  const { value } = await ElMessageBox.prompt(
    result === "COMPLETED" ? "请填写完成结果说明" : "请填写撤回原因",
    result === "COMPLETED" ? "标记计划已完成" : "撤回该计划",
    { inputValidator: (v) => Boolean(v && v.trim()) || "请填写说明" }
  );
  await closeReHomePlan(row.id, result, value.trim());
  ElMessage.success(result === "COMPLETED" ? "计划已完成" : "计划已撤回");
  await loadPlans();
}

async function handleQuickLock(row: ReHomePlanRow) {
  if (!row.targetUnitId) return;
  await requestReUnitHold({ unitId: row.targetUnitId, opportunityId: row.opportunityId });
  ElMessage.success(`已为 ${row.targetUnitLabel || `房源 #${row.targetUnitId}`} 发起锁房申请`);
  await loadPlans();
}

onMounted(loadPlans);
</script>

<template>
  <div v-loading="loading" class="re-waitlist-page">
    <el-alert
      type="info"
      :closable="false"
      title="规则说明：置换倒排用于监控旧房款到账与新房锁房/签约的时间差；候补登记按顺序排队提醒，绝不占用真实销控库存。"
      style="margin-bottom: 12px"
    />

    <el-tabs v-model="activeTab">
      <!-- Tab 1: 置换资金倒排时间表 -->
      <el-tab-pane :label="`置换资金倒排 (${replacementRows.length})`" name="REPLACEMENT">
        <div class="re-toolbar" style="margin-bottom: 10px">
          <el-button type="primary" @click="openCreate('REPLACEMENT')">登记置换资金倒排</el-button>
          <el-button @click="loadPlans">刷新</el-button>
        </div>

        <el-table :data="replacementRows" size="small" border>
          <el-table-column label="客户" min-width="150">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="emit('openCustomer', row.opportunityId)">{{ row.opportunity }}</el-button>
            </template>
          </el-table-column>
          <el-table-column prop="title" label="置换事项" min-width="160" />
          <el-table-column label="旧房款到账日 / 确定度" min-width="180">
            <template #default="{ row }">
              <span>{{ row.fundsDate || "日期未知" }}</span>
              <el-tag
                size="small"
                :type="CERTAINTY_LABELS[row.certainty || 'ESTIMATED']?.type || 'info'"
                style="margin-left: 6px"
              >
                {{ CERTAINTY_LABELS[row.certainty || "ESTIMATED"]?.text || "客户预计" }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="锁房到期 / 节点" width="120">
            <template #default="{ row }">{{ row.deadline || row.due || "-" }}</template>
          </el-table-column>
          <el-table-column label="资金时间差预警" width="145">
            <template #default="{ row }">
              <el-tag v-if="row.gapDays != null && row.gapDays > 0" type="danger" size="small">
                缺口 {{ row.gapDays }} 天（需处置）
              </el-tag>
              <el-tag v-else-if="row.gapDays != null" type="success" size="small">
                宽裕 {{ Math.abs(row.gapDays) }} 天
              </el-tag>
              <el-tag v-else type="info" size="small">待核定日期</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="evidence" label="核对依据" min-width="160" show-overflow-tooltip />
          <el-table-column label="状态与处置" width="230" fixed="right">
            <template #default="{ row }">
              <template v-if="row.status === 'OPEN'">
                <el-button link type="warning" size="small" @click="emit('scheduleVisit', row.opportunityId)">改约/沟通</el-button>
                <el-button link type="primary" size="small" @click="handleClose(row, 'COMPLETED')">已完成</el-button>
                <el-button link size="small" @click="handleClose(row, 'WITHDRAWN')">撤回</el-button>
              </template>
              <el-tag v-else size="small" type="info">{{ row.status === "COMPLETED" ? "已完成" : "已撤回" }}</el-tag>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- Tab 2: 房源候补池 -->
      <el-tab-pane :label="`房源候补池（不占库存）(${waitlistRows.length})`" name="WAITLIST">
        <div class="re-toolbar" style="margin-bottom: 10px">
          <el-button type="primary" @click="openCreate('WAITLIST')">登记房源候补</el-button>
          <el-button @click="loadPlans">刷新房态</el-button>
        </div>

        <el-table :data="waitlistRows" size="small" border>
          <el-table-column label="客户" min-width="150">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="emit('openCustomer', row.opportunityId)">{{ row.opportunity }}</el-button>
            </template>
          </el-table-column>
          <el-table-column prop="title" label="候补诉求 / 备选说明" min-width="180" />
          <el-table-column label="目标房源与实时状态" min-width="185">
            <template #default="{ row }">
              <span>{{ row.targetUnitLabel || "按意向条件候补" }}</span>
              <el-tag v-if="row.targetUnitStatus === 'FOR_SALE'" type="success" size="small" style="margin-left: 6px">
                已释出可售
              </el-tag>
              <el-tag v-else-if="row.targetUnitStatus" type="info" size="small" style="margin-left: 6px">
                {{ row.targetUnitStatus }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="due" label="跟进截止日" width="115" />
          <el-table-column label="操作" width="250" fixed="right">
            <template #default="{ row }">
              <template v-if="row.status === 'OPEN'">
                <el-button
                  v-if="row.targetUnitId && row.targetUnitStatus === 'FOR_SALE'"
                  link
                  type="success"
                  size="small"
                  @click="handleQuickLock(row)"
                >
                  一键转锁房
                </el-button>
                <el-button
                  v-if="row.targetUnitId && row.targetProjectId"
                  link
                  type="warning"
                  size="small"
                  @click="emit('goQuote', row.opportunityId, row.targetProjectId, row.targetUnitId)"
                >
                  去报价
                </el-button>
                <el-button link type="primary" size="small" @click="handleClose(row, 'COMPLETED')">已完成</el-button>
                <el-button link size="small" @click="handleClose(row, 'WITHDRAWN')">撤回</el-button>
              </template>
              <el-tag v-else size="small" type="info">{{ row.status === "COMPLETED" ? "已完成" : "已撤回" }}</el-tag>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>

    <!-- 新建候补 / 置换弹窗 -->
    <el-dialog v-model="dialogVisible" :title="form.kind === 'REPLACEMENT' ? '登记置换资金倒排' : '登记房源候补（不占库存）'" width="540px">
      <el-form label-position="top" size="small">
        <el-form-item label="选择客户" required>
          <el-select v-model="form.opportunityId" filterable style="width: 100%">
            <el-option v-for="o in store.opportunities" :key="o.id" :label="`${o.title} (${o.opportunityCode})`" :value="o.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="计划名称" required>
          <el-input v-model="form.title" :placeholder="form.kind === 'REPLACEMENT' ? '如：卖旧买新资金衔接' : '如：候补17栋三房释出'" />
        </el-form-item>
        <el-form-item label="跟进 / 目标签约节点" required>
          <el-date-picker v-model="form.dueDate" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>

        <template v-if="form.kind === 'REPLACEMENT'">
          <el-form-item label="旧房款到账日期确定度">
            <el-radio-group v-model="form.fundsDateCertainty">
              <el-radio-button value="CONFIRMED">合同确定</el-radio-button>
              <el-radio-button value="ESTIMATED">客户预计</el-radio-button>
              <el-radio-button value="UNKNOWN">暂未确定</el-radio-button>
            </el-radio-group>
          </el-form-item>
          <el-form-item v-if="form.fundsDateCertainty !== 'UNKNOWN'" label="旧房款到账日" required>
            <el-date-picker v-model="form.oldHomeFundsDate" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
          </el-form-item>
          <el-form-item label="关联已生效锁房（用于计算时间差）">
            <el-select v-model="form.holdRequestId" clearable placeholder="可选：选择当前有效锁房" style="width: 100%">
              <el-option v-for="h in holds" :key="h.id" :label="`${h.label}（到期 ${h.deadline}）`" :value="h.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="到账依据 / 风险说明" :required="form.fundsDateCertainty !== 'UNKNOWN'">
            <el-input v-model="form.timelineEvidence" type="textarea" :rows="2" placeholder="如：二手房买方银行批贷函预计18日放款" />
          </el-form-item>
        </template>

        <template v-else>
          <el-row :gutter="10">
            <el-col :span="12">
              <el-form-item label="候补楼盘（可选）">
                <el-select v-model="form.targetProjectId" clearable filterable style="width: 100%">
                  <el-option v-for="p in store.projects" :key="p.id" :label="p.projectName" :value="p.id" />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="候补具体房号（可选）">
                <el-select v-model="form.targetUnitId" clearable filterable style="width: 100%">
                  <el-option v-for="u in projectUnits" :key="u.id" :label="`${u.unitLabel} (${u.unitStatus})`" :value="u.id" />
                </el-select>
              </el-form-item>
            </el-col>
          </el-row>
        </template>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitPlan">确认登记</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.re-toolbar {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
</style>
