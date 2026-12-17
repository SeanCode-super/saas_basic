<script setup lang="ts">
import ReBuyerDocuments from "../ReBuyerDocuments.vue";
import { computed, onMounted, reactive, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  createReAfterSalesTicket,
  listReAfterSalesTickets,
  listReAlerts,
  listReOrders,
  reassignReDepartedTickets,
  updateReAfterSalesTicket,
  type ReAfterSalesTicketRow,
  type ReAlertItem,
  type ReOrderRow
} from "@/api/modules/real-estate";
import { useAuthStore } from "@/stores/modules/auth";
import ReBusinessQueue from "../ReBusinessQueue.vue";
import ReTablePager from "../components/ReTablePager.vue";
import { useClientPagination } from "../components/useTablePagination";
import { useReWorkPage } from "../useReWorkPage";
import { useRealEstateStore } from "@/stores/modules/real-estate";

const emit = defineEmits<{
  (e: "createReferral", salutation?: string, mobile?: string): void;
}>();

const authStore = useAuthStore();
const store = useRealEstateStore();

const {page,handle,pageLabel,recordId}=useReWorkPage();
const ticketKinds:Record<string,string>={handover:"CONTRACT_HANDOVER",mortgages:"DEED_TRANSFER",delivery:"HANDOVER",tickets:"COMPLAINT"};
const canManage = computed(() => authStore.hasPermission("biz_real_estate:team"));
const canTrade = computed(() => authStore.hasPermission("biz_real_estate:service"));

const loading = ref(false);
const tickets = ref<ReAfterSalesTicketRow[]>([]);
const alerts = ref<ReAlertItem[]>([]);
const orders = ref<ReOrderRow[]>([]);
const { page: ticketPage, size: ticketSize, total: ticketTotal, pagedRows: pagedTickets } = useClientPagination(tickets, 20);

const ticketDialogVisible = ref(false);
const ticketForm = reactive({
  orderId: undefined as number | undefined,
  ticketType: "DEED_TRANSFER",
  title: "",
  commitmentText: "",
  deedStage: "TAX_PAID"
});

const reassignForm = reactive({
  fromUserId: undefined as number | undefined,
  toUserId: undefined as number | undefined
});

function orderNoLabel(orderId?: number) {
  return orders.value.find((o) => o.id === orderId)?.orderNo || `#${orderId || "-"}`;
}

async function loadAfterSalesData() {
  loading.value = true;
  try {
    const [ticketRows, alertRows, orderRows] = await Promise.all([
      listReAfterSalesTickets(undefined,recordId.value,ticketKinds[page.value]),
      !handle.value && authStore.hasPermission("biz_real_estate:query") ? listReAlerts() : [],
      authStore.hasPermission("biz_real_estate:query") ? listReOrders() : []
    ]);
    tickets.value = ticketRows;
    alerts.value = alertRows;
    orders.value = orderRows;
  } catch (error:any) { ElMessage.error(error?.response?.data?.message || "未能读取工单"); } finally {
    loading.value = false;
  }
}

function openTicketModal(preOrderId?: number) {
  ticketForm.orderId = preOrderId;
  ticketForm.ticketType = ticketKinds[page.value] || "DEED_TRANSFER";
  ticketForm.title = preOrderId ? `${orderNoLabel(preOrderId)} 产证权证办理` : "";
  ticketForm.commitmentText = "";
  ticketDialogVisible.value = true;
}

async function submitTicket() {
  if (!ticketForm.orderId || !ticketForm.title.trim()) {
    ElMessage.warning("请选择成交单并填写售后工单标题");
    return;
  }
  await createReAfterSalesTicket({
    orderId: ticketForm.orderId,
    ticketType: ticketForm.ticketType,
    title: ticketForm.title.trim(),
    commitmentText: ticketForm.commitmentText.trim() || undefined,
    deedStage: ticketForm.deedStage
  });
  ElMessage.success("售后办证工单已创建");
  ticketDialogVisible.value = false;
  await loadAfterSalesData();
}

const advanceDialogVisible = ref(false);
const activeTicket = ref<ReAfterSalesTicketRow | null>(null);
const advanceForm = reactive({
  deedStage: "DEED_ISSUED",
  ticketStatus: "IN_PROGRESS",
  resolutionNote: "",
  referralSalutation: "",
  referralMobile: ""
});

function openAdvanceModal(ticket: ReAfterSalesTicketRow) {
  activeTicket.value = ticket;
  advanceForm.deedStage = ticket.deedStage === "TAX_PAID" ? "DEED_ISSUED" : "COMPLETED";
  advanceForm.ticketStatus = ticket.deedStage === "DEED_ISSUED" ? "CLOSED" : "IN_PROGRESS";
  advanceForm.resolutionNote = "";
  advanceForm.referralSalutation = "";
  advanceForm.referralMobile = "";
  advanceDialogVisible.value = true;
}

async function submitAdvanceTicket() {
  if (!activeTicket.value) return;
  await updateReAfterSalesTicket(activeTicket.value.id, {
    deedStage: advanceForm.deedStage,
    ticketStatus: advanceForm.ticketStatus,
    resolutionNote: advanceForm.resolutionNote.trim() || `节点推进：${advanceForm.deedStage}`
  });
  ElMessage.success("工单节点已更新");
  advanceDialogVisible.value = false;
  await loadAfterSalesData();
  if (advanceForm.referralSalutation.trim()) {
    await ElMessageBox.confirm(
      `工单已更新，是否立即为转介绍线索「${advanceForm.referralSalutation}」跳转客户建档？`,
      "老带新转介绍回流"
    );
    emit("createReferral", advanceForm.referralSalutation.trim(), advanceForm.referralMobile.trim() || undefined);
  }
}

async function handleReassignDeparted() {
  if (!reassignForm.fromUserId || !reassignForm.toUserId) {
    ElMessage.warning("请选择离职专员与接手专员");
    return;
  }
  const count = await reassignReDepartedTickets(reassignForm.fromUserId, reassignForm.toUserId);
  ElMessage.success(`已批量交接 ${count} 条未关闭售后工单`);
  await loadAfterSalesData();
}

onMounted(async () => {
  await Promise.all([canManage.value && (!handle.value || page.value==="handover") ? store.ensureTeamUsers() : undefined, loadAfterSalesData()]);
  const intent = store.consumeIntent("CREATE_TICKET");
  if (intent) {
    openTicketModal(intent.orderId);
  }
});
</script>

<template>
  <section class="re-after-sales-page" v-loading="loading">
    <div class="re-top-bar">
      <h2>{{pageLabel || "售后服务与风险预警"}}</h2>
      <div class="re-toolbar">
        <!-- 买受人授权材料已收敛至案场签约订单行内 -->
        <el-button v-if="canTrade" type="primary" @click="openTicketModal()">+ 新建售后/办证工单</el-button>
        <el-button @click="loadAfterSalesData">刷新</el-button>
      </div>
    </div>

    <el-card v-if="canManage && (!handle || page==='handover')" shadow="never" style="margin-bottom: 12px">
      <div class="re-toolbar" style="justify-content: space-between">
        <strong>离职专员售后工单批量交接</strong>
        <div class="re-toolbar">
          <el-select v-model="reassignForm.fromUserId" placeholder="离职专员" style="width: 150px">
            <el-option v-for="id in [...new Set(tickets.filter(t=>t.ticketStatus!=='CLOSED').map(t=>t.handlerUserId))]" :key="id" :value="id" :label="store.teamUsers.find(u=>u.id===id)?.nickname || '原经办人 #'+id"/>
          </el-select>
          <span>交接给</span>
          <el-select v-model="reassignForm.toUserId" placeholder="接手专员" style="width: 150px">
            <el-option v-for="u in store.teamUsers" :key="u.id" :label="u.nickname || u.username" :value="u.id" />
          </el-select>
          <el-button type="warning" plain @click="handleReassignDeparted">一键交接全部未闭环工单</el-button>
        </div>
      </div>
    </el-card>

    <ReBusinessQueue v-if="page==='mortgages'" source="aftersales/mortgages" embedded/>
    <el-row :gutter="14">
      <el-col :xs="24" :lg="handle ? 24 : 16">
        <el-card shadow="never">
          <template #header><strong>工单明细（{{ tickets.length }}）</strong></template>
          <el-table :data="pagedTickets" size="small" border>
            <el-table-column prop="id" label="工单编号" width="84" align="center" />
            <el-table-column label="关联成交单" width="128">
              <template #default="{ row }">{{ orderNoLabel(row.orderId) }}</template>
            </el-table-column>
            <el-table-column prop="ticketType" label="类型" width="108" />
            <el-table-column prop="title" label="工单标题" min-width="160" show-overflow-tooltip />
            <el-table-column prop="deedStage" label="当前节点" width="106" />
            <el-table-column prop="ticketStatus" label="状态" width="96" />
            <el-table-column label="操作" width="96" align="center">
              <template #default="{ row }">
                <el-button v-if="row.ticketStatus !== 'CLOSED'" size="small" link type="primary" @click="openAdvanceModal(row)">
                  办理
                </el-button><el-button v-else link type="primary" @click="openAdvanceModal(row);advanceForm.ticketStatus='REOPENED'">重开工单</el-button>
              </template>
            </el-table-column>
          </el-table>
          <ReTablePager v-model:page="ticketPage" v-model:size="ticketSize" :total="ticketTotal" />
        </el-card>
      </el-col>
      <el-col v-if="!handle" :xs="24" :lg="8">
        <el-card shadow="never">
          <template #header><strong>SLA 超时与全平台异常预警（{{ alerts.length }}）</strong></template>
          <el-empty v-if="!alerts.length" description="当前无异常预警" />
          <div v-for="(a, idx) in alerts" :key="idx" class="re-alert-item">
            <el-tag size="small" :type="a.severity === 'HIGH' ? 'danger' : 'warning'">{{ a.severity }}</el-tag>
            <span>{{ a.title }}</span>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-dialog v-model="ticketDialogVisible" title="新建售后与办证工单" width="480px" align-center>
      <el-form label-width="95px">
        <el-form-item label="关联成交单">
          <el-select v-model="ticketForm.orderId" filterable style="width: 100%">
            <el-option v-for="o in orders" :key="o.id" :label="o.orderNo" :value="o.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="工单类型">
          <el-select v-model="ticketForm.ticketType" style="width: 100%">
            <el-option label="权证与产证办理" value="DEED_TRANSFER" />
            <el-option label="投诉与维保处理" value="COMPLAINT" />
            <el-option label="签约交接" value="CONTRACT_HANDOVER"/>
            <el-option label="按揭跟进" value="MORTGAGE"/>
            <el-option label="交付验房" value="HANDOVER" />
          </el-select>
        </el-form-item>
        <el-form-item label="工单标题" required><el-input v-model="ticketForm.title" /></el-form-item>
        <el-form-item label="服务承诺"><el-input v-model="ticketForm.commitmentText" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="ticketDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitTicket">保存工单</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="advanceDialogVisible" title="推进售后进度与老带新回流" width="520px" align-center>
      <el-form label-width="105px" size="small">
        <el-form-item label="最新办证节点">
          <el-select v-model="advanceForm.deedStage" style="width: 100%">
            <el-option label="网签已备案" value="WEB_FILED"/><el-option label="按揭已放款" value="BANK_DISBURSED"/><el-option label="契税已缴" value="TAX_PAID" />
            <el-option label="网签备件已交" value="DOCS_SUBMITTED" />
            <el-option label="不动产权证已出" value="DEED_ISSUED" />
            <el-option label="完结归档" value="COMPLETED" />
          </el-select>
        </el-form-item>
        <el-form-item label="工单状态">
          <el-radio-group v-model="advanceForm.ticketStatus">
            <el-radio value="IN_PROGRESS">办理中</el-radio>
            <el-radio value="DEVELOPER_FOLLOWUP">转开发商处理</el-radio><el-radio value="REOPENED">回访后重开</el-radio><el-radio value="CLOSED">确认结案</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="办理回执说明"><el-input v-model="advanceForm.resolutionNote" type="textarea" :rows="2" /></el-form-item>
        <el-divider content-position="left">顺便记录转介绍新线索（可选）</el-divider>
        <el-form-item label="被介绍人称呼"><el-input v-model="advanceForm.referralSalutation" placeholder="如有老带新朋友，可直接填写" /></el-form-item>
        <el-form-item v-if="advanceForm.referralSalutation" label="联系电话"><el-input v-model="advanceForm.referralMobile" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="advanceDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitAdvanceTicket">保存进度</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.re-top-bar,
.re-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-top-bar {
  justify-content: space-between;
  margin-bottom: 14px;
}

.re-top-bar h2 {
  margin: 0;
}

.re-alert-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  border-bottom: 1px dashed #e2e8f0;
  font-size: 13px;
}
</style>
