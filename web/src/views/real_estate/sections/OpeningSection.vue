<script setup lang="ts">
import { computed, onBeforeUnmount,onMounted, reactive, ref, watch } from "vue";
import { ElMessage,ElMessageBox } from "element-plus";
import {
  approveReOrphanDeal,
  claimReOrphanDeal,
  importReOrphanDeal,
  listReLotteryChips,
  listReOrphanDeals,
  publishReLotteryBatch,
  registerReLotteryChip,
  selectReLotteryUnit
} from "@/api/modules/real-estate";
import { useAuthStore } from "@/stores/modules/auth";
import { useReWorkPage } from "../useReWorkPage";
import { useRealEstateStore } from "@/stores/modules/real-estate";
import { formatExactMoney } from "@/utils/re-money";
import {tradeId,useReTradeNavigation} from "../useReTradeNavigation";
import ReTradeSourceSelect from "../ReTradeSourceSelect.vue";
import ReTradeRoomSelect from "../ReTradeRoomSelect.vue";
import ReMoneyInput from "../ReMoneyInput.vue";
import ReTablePager from "../components/ReTablePager.vue";
import { useClientPagination } from "../components/useTablePagination";

const emit = defineEmits<{
  (e: "goTrade"): void;
  (e: "openCustomer", oppId: number): void;
}>();

const authStore = useAuthStore();
const store = useRealEstateStore();

const canLottery = computed(() => authStore.hasPermission("biz_real_estate:lottery"));
const canTrade = computed(() => authStore.hasPermission("biz_real_estate:trade"));
const canEditUnit = computed(() => authStore.hasPermission("biz_real_estate:unit"));
const canManage = computed(() => authStore.hasPermission("biz_real_estate:team"));

const {route,page,handle,pageLabel,recordId}=useReWorkPage();
const showLottery = !handle.value || page.value!=="claims";
const showClaims = !handle.value || page.value==="claims";
const activeTab = ref(showLottery?"lottery":"orphan");
const batchFilter=ref(typeof route?.query?.batch==="string"?route.query.batch:"");
const availableBatches=computed(()=>[...new Set(chips.value.map(c=>String(c.batchCode)))]);

const {go,allowed,origin,back}=useReTradeNavigation();
const published=computed(()=>!!batchFilter.value && chips.value.some(c=>c.batchCode===batchFilter.value && c.lotteryRank!=null));
const selectedProjectId=ref(tradeId(route?.query?.projectId));
const issue=ref("");let generation=0;
onBeforeUnmount(()=>{generation++;});
function source(target:string,id?:number,pid=selectedProjectId.value,opp?:number,unitId?:number){
  go(target,id,{projectId:pid,opportunityId:opp,unitId,newQuote:unitId?"1":undefined});
}
const loading = ref(false);

const chips = ref<any[]>([]);
const orphanDeals = ref<any[]>([]);
const filteredChips = computed(() => chips.value.filter((r) => !batchFilter.value || r.batchCode === batchFilter.value));
const { page: chipPage, size: chipSize, total: chipTotal, pagedRows: pagedChips } = useClientPagination(filteredChips, 20);
const { page: orphanPage, size: orphanSize, total: orphanTotal, pagedRows: pagedOrphanDeals } = useClientPagination(orphanDeals, 20);


function oppLabel(oppId?: number) {
  const o = store.opportunities.find((item) => item.id === oppId);
  return o ? `${o.title} (${o.opportunityCode})` : `#${oppId || "-"}`;
}

async function initData() {
  await Promise.all([store.ensureProjects(), store.ensureOpportunities()]);
  if (!recordId.value && !selectedProjectId.value && store.selectedProjectId) {
    selectedProjectId.value = store.selectedProjectId;
  }
  await loadOpeningData();
}

async function loadOpeningData() {
  const ticket=++generation;issue.value="";loading.value=true;
  try {
    const pid = selectedProjectId.value;
    const [chipRows, orphanRows] = await Promise.all([
      showLottery ? listReLotteryChips(pid,undefined,recordId.value) : [],
      showClaims ? listReOrphanDeals(pid,recordId.value) : []
    ]);
    if(ticket!==generation)return;
    chips.value = chipRows;
    orphanDeals.value = orphanRows;
  } catch(error:any) {if(ticket===generation){issue.value=error?.response?.data?.message || error?.message || "未能读取台账";chips.value=[];orphanDeals.value=[];}} finally {
    if(ticket===generation)loading.value = false;
  }
}

watch(selectedProjectId,()=>{batchFilter.value="";void loadOpeningData();});

// --- 开盘认筹与摇号选房 ---
const chipDialogVisible = ref(false);
const chipForm = reactive({
  projectId: undefined as number | undefined,
  batchCode: "",
  opportunityId: undefined as number | undefined,
  chipNo: `CH-${Date.now().toString().slice(-4)}`,
  intentLayout: "",
  earnestAmount: 0
});
const selectUnitDialogVisible = ref(false);
const selectedChip = ref<any | null>(null);
const chipSelectedUnitId = ref<number | undefined>(undefined);

function openChipModal() {
  chipForm.projectId = selectedProjectId.value;
  chipForm.opportunityId=tradeId(route?.query?.opportunityId) || store.selectedOpportunityId;
  chipForm.chipNo="";chipForm.batchCode="";chipForm.intentLayout="";chipForm.earnestAmount=0;
  chipDialogVisible.value = true;
}

async function submitLotteryChip() {
  if (!chipForm.projectId || !chipForm.opportunityId || !chipForm.batchCode.trim() || !chipForm.chipNo.trim()) {
    ElMessage.warning("请填写完整认筹信息");
    return;
  }
  await registerReLotteryChip({
    projectId: chipForm.projectId,
    batchCode: chipForm.batchCode.trim(),
    opportunityId: chipForm.opportunityId,
    chipNo: chipForm.chipNo.trim(),
    intentLayout: chipForm.intentLayout,
    earnestAmount: chipForm.earnestAmount
  });
  ElMessage.success("认筹号已登记");
  chipDialogVisible.value = false;
  await loadOpeningData();
}

async function handlePublishLottery() {
  const pid = selectedProjectId.value;
  const batchCode = batchFilter.value;
  if (!pid || !batchCode) {
    ElMessage.warning("请选择项目与需要发布的开盘批次");
    return;
  }
  await ElMessageBox.confirm(`发布批次 ${batchCode} 的摇号顺位后，系统将依次叫号。`,"发布摇号顺位",{confirmButtonText:"确认发布",cancelButtonText:"取消"});
  await publishReLotteryBatch(pid, batchCode);
  ElMessage.success(`批次 ${batchCode} 的摇号顺位已发布`);
  await loadOpeningData();
}

function openSelectChipUnitModal(chip: any) {
  selectedChip.value = chip;
  chipSelectedUnitId.value = undefined;
  selectUnitDialogVisible.value = true;
}

async function confirmSelectChipUnit() {
  if (!selectedChip.value || !chipSelectedUnitId.value) return;
  await selectReLotteryUnit(selectedChip.value.id, chipSelectedUnitId.value);
  ElMessage.success("摇号限时选房锁定成功，可前往交易进度发起认购");
  selectUnitDialogVisible.value = false;
  await loadOpeningData();
}

// --- 无主成交导入与认领 ---
const orphanDialogVisible = ref(false);
const orphanForm = reactive({
  projectId: undefined as number | undefined,
  externalDealRef: "",
  buyerMaskedName: "",
  unitLabel: "",
  dealAmount: undefined as number|undefined
});

function openOrphanModal() {
  orphanForm.projectId = selectedProjectId.value;
  orphanForm.externalDealRef="";orphanForm.unitLabel="";orphanForm.buyerMaskedName="";orphanForm.dealAmount=undefined;
  orphanDialogVisible.value = true;
}

async function submitOrphanDeal() {
  if (!orphanForm.projectId || !orphanForm.externalDealRef.trim() || !orphanForm.unitLabel.trim() || !(orphanForm.dealAmount && orphanForm.dealAmount>0)) {
    ElMessage.warning("请填入原始成交编号、楼盘、房号和实际成交金额");
    return;
  }
  await importReOrphanDeal({
    projectId: orphanForm.projectId,
    externalDealRef: orphanForm.externalDealRef.trim(),
    buyerMaskedName: orphanForm.buyerMaskedName.trim() || undefined,
    unitLabel: orphanForm.unitLabel.trim(),
    dealAmount: orphanForm.dealAmount
  });
  ElMessage.success("无主成交已导入待认领队列");
  orphanDialogVisible.value = false;
  await loadOpeningData();
}

const claimDialogVisible = ref(false);
const activeOrphanDeal = ref<any | null>(null);
const claimForm = reactive({
  opportunityId: undefined as number | undefined,
  claimEvidence: ""
});

function openClaimModal(deal: any) {
  activeOrphanDeal.value = deal;
  claimForm.opportunityId=tradeId(route?.query?.opportunityId) || store.selectedOpportunityId;
  claimForm.claimEvidence="";
  claimDialogVisible.value = true;
}

async function submitClaimOrphan() {
  if (!activeOrphanDeal.value || !claimForm.opportunityId || !claimForm.claimEvidence.trim()) {
    ElMessage.warning("请选择归属客户并填写带看佐证");
    return;
  }
  await claimReOrphanDeal(activeOrphanDeal.value.id, claimForm.opportunityId, claimForm.claimEvidence.trim());
  ElMessage.success("认领申请已提交主管核准");
  claimDialogVisible.value = false;
  await loadOpeningData();
}

async function handleApproveOrphan(deal: any, approved: boolean) {
  await ElMessageBox.confirm(`${deal.externalDealRef} · ${deal.unitLabel}，${approved?"核准":"退回"}这次成交认领？`,"复核成交归属",{confirmButtonText:approved?"确认核准":"确认退回",cancelButtonText:"取消"});
  await approveReOrphanDeal(deal.id, approved);
  ElMessage.success(approved ? "外部成交归属已核准" : "已驳回该认领申请");
  await loadOpeningData();
}

onMounted(initData);
</script>

<template>
  <section class="re-opening-page">
    <div class="re-top-bar">
      <h2>{{pageLabel || "开盘认筹与认领"}}</h2>
      <div class="re-toolbar">
        <ReTradeSourceSelect kind="project" v-model="selectedProjectId" clearable placeholder="全部在售项目" style="width: 210px"/>
        <el-button v-if="!handle" @click="emit('goTrade')">返回交易进度 →</el-button>
        <el-button @click="loadOpeningData">刷新</el-button>
      </div>
    </div>

    <el-button v-if="origin" link type="primary" @click="back">返回来源台账</el-button>
    <el-alert v-if="issue" type="error" :closable="false"><span role="alert">{{issue}}</span> <el-button link @click="loadOpeningData">重新读取</el-button></el-alert>
    <el-tabs v-else :class="{'re-single-tab':handle}" v-model="activeTab" v-loading="loading">
      <el-tab-pane v-if="showLottery" :label="`开盘认筹与摇号排位 (${chips.length})`" name="lottery">
        <div class="re-toolbar" style="margin-bottom: 10px">
          <el-button v-if="page==='opening' && allowed('onsite/registrations')" @click="source('onsite/registrations')">认筹登记台账</el-button>
          <el-button v-if="canLottery && page!=='opening'" type="primary" @click="openChipModal">登记认筹筹号</el-button>
          <el-select v-if="page!=='registrations'" v-model="batchFilter" clearable placeholder="选择开盘批次" style="width:180px"><el-option v-for="batch in availableBatches" :key="batch" :label="batch" :value="batch"/></el-select>
          <span v-if="published && page!=='registrations'">本批次顺位已发布</span>
          <el-button v-else-if="canLottery && page!=='registrations' && !recordId" :disabled="!batchFilter || !selectedProjectId" type="primary" @click="handlePublishLottery">发布摇号顺位</el-button>
        </div>
        <el-table :data="pagedChips" size="small" border>
          <template #empty><span>当前范围没有认筹记录。</span><el-button v-if="page==='opening' && allowed('onsite/registrations')" link type="primary" @click="source('onsite/registrations')">去登记认筹</el-button></template>
          <el-table-column prop="chipNo" label="筹号" width="110" />
          <el-table-column prop="batchCode" label="开盘批次" width="130" />
          <el-table-column label="客户" min-width="180">
            <template #default="{ row }">
              <el-button size="small" link type="primary" @click="emit('openCustomer', row.opportunityId)">
                {{ oppLabel(row.opportunityId) }}
              </el-button>
            </template>
          </el-table-column>
          <el-table-column label="诚意金" width="130">
            <template #default="{ row }">{{ formatExactMoney(row.earnestAmount) }}</template>
          </el-table-column>
          <el-table-column prop="lotteryRank" label="摇号序号" width="95" />
          <el-table-column label="选房状态" width="120"><template #default="{row}">{{({REGISTERED:"排队中",CALLED:"轮到选房",SELECTED:"已选房",SKIPPED:"已过号"} as Record<string,string>)[row.selectionStatus] || row.selectionStatus}}</template></el-table-column>
          <el-table-column label="操作" width="180" fixed="right">
            <template #default="{ row }">
              <el-button
                v-if="page!=='registrations' && canLottery && row.selectionStatus==='CALLED' && !row.selectedUnitId"
                size="small"
                link
                type="primary"
                @click="openSelectChipUnitModal(row)"
              >
                限时选房
              </el-button>
              <el-button v-if="page==='registrations' && allowed('onsite/opening')" size="small" link @click="go('onsite/opening',undefined,{projectId:row.projectId,opportunityId:row.opportunityId,batch:row.batchCode})">查看开盘顺位</el-button>
              <el-button v-if="row.selectedUnitId && allowed('contracts/quotes')" size="small" link type="primary" @click="source('contracts/quotes',undefined,row.projectId,row.opportunityId,row.selectedUnitId)">
                为已选房号报价
              </el-button>
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="chipPage" v-model:size="chipSize" :total="chipTotal" />
      </el-tab-pane>

      <el-tab-pane v-if="showClaims" :label="`外部无主成交认领台 (${orphanDeals.length})`" name="orphan">
        <div class="re-toolbar" style="margin-bottom: 10px">
          <el-button v-if="canEditUnit" type="primary" @click="openOrphanModal">导入无主外部成交</el-button>
        </div>
        <el-table :data="pagedOrphanDeals" size="small" border>
          <template #empty><span>当前没有外部成交记录。案场可按外部台账的原始成交编号登记。</span><el-button v-if="allowed('contracts/orders')" link type="primary" @click="source('contracts/orders')">查看平台成交单</el-button></template>
          <el-table-column prop="externalDealRef" label="外部成交编号" min-width="135" />
          <el-table-column prop="unitLabel" label="房号" width="110" />
          <el-table-column prop="buyerMaskedName" label="买方" width="100" />
          <el-table-column label="成交金额" width="140">
            <template #default="{ row }">{{ formatExactMoney(row.dealAmount) }}</template>
          </el-table-column>
          <el-table-column label="认领状态" width="120"><template #default="{row}">{{({UNCLAIMED:'待认领',CLAIM_PENDING:'待核准',APPROVED:'已核准',REJECTED:'已退回，可重新认领'} as Record<string,string>)[row.claimStatus] || row.claimStatus}}</template></el-table-column>
          <el-table-column label="归属机会" min-width="150"><template #default="{row}">{{row.claimOpportunityId?oppLabel(row.claimOpportunityId):row.claimStatus==='UNCLAIMED'?'待认领':'资料受限'}}</template></el-table-column>
          <el-table-column prop="claimEvidence" label="认领说明" min-width="180" />
          <el-table-column label="操作" width="190" fixed="right">
            <template #default="{ row }">
              <el-button v-if="canTrade && ['UNCLAIMED','REJECTED'].includes(row.claimStatus)" size="small" link type="primary" @click="openClaimModal(row)">
                认领归属
              </el-button>
              <template v-if="canManage && row.canReview && row.claimStatus === 'CLAIM_PENDING'">
                <el-button size="small" link type="success" @click="handleApproveOrphan(row, true)">核准归属</el-button>
                <el-button size="small" link type="danger" @click="handleApproveOrphan(row, false)">驳回</el-button>
              </template>
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="orphanPage" v-model:size="orphanSize" :total="orphanTotal" />
      </el-tab-pane>
    </el-tabs>

    <el-dialog v-model="chipDialogVisible" title="登记开盘认筹号" width="480px" align-center>
      <el-form label-width="95px">
        <el-form-item label="项目">
          <ReTradeSourceSelect kind="project" v-model="chipForm.projectId" style="width: 100%"/>
        </el-form-item>
        <el-form-item label="客户">
          <ReTradeSourceSelect kind="opportunity" v-model="chipForm.opportunityId" style="width: 100%"/>
        </el-form-item>
        <el-form-item label="批次与筹号">
          <div class="re-toolbar">
            <el-input v-model="chipForm.batchCode" style="width: 150px" />
            <el-input v-model="chipForm.chipNo" style="width: 150px" />
          </div>
        </el-form-item>
        <el-form-item label="诚意金(元)"><ReMoneyInput v-model="chipForm.earnestAmount" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="chipDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitLotteryChip">保存筹号</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="selectUnitDialogVisible" title="摇号排位限时选房" width="440px" align-center>
      <ReTradeRoomSelect v-model="chipSelectedUnitId" :project-id="selectedChip?.projectId"/>
      <template #footer>
        <el-button @click="selectUnitDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="confirmSelectChipUnit">确认锁定选房</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="orphanDialogVisible" title="导入无主外部成交" width="480px" align-center>
      <el-form label-width="95px">
        <el-form-item label="项目">
          <ReTradeSourceSelect kind="project" v-model="orphanForm.projectId" style="width: 100%"/>
        </el-form-item>
        <el-form-item label="外部编号"><el-input v-model="orphanForm.externalDealRef" /></el-form-item>
        <el-form-item label="成交房号"><el-input v-model="orphanForm.unitLabel" /></el-form-item>
        <el-form-item label="买方称谓"><el-input v-model="orphanForm.buyerMaskedName" placeholder="选填，如陈女士" /></el-form-item>
        <el-form-item label="成交金额(元)"><ReMoneyInput v-model="orphanForm.dealAmount" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="orphanDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitOrphanDeal">导入无主台账</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="claimDialogVisible" title="认领外部无主成交归属" width="480px" align-center>
      <el-form label-width="95px">
        <el-form-item label="外部成交">{{ activeOrphanDeal?.externalDealRef }} · {{ activeOrphanDeal?.unitLabel }}</el-form-item>
        <el-form-item label="归属客户" required>
          <ReTradeSourceSelect kind="opportunity" v-model="claimForm.opportunityId" style="width: 100%"/>
        </el-form-item>
        <el-form-item label="认领佐证" required>
          <el-input v-model="claimForm.claimEvidence" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="claimDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitClaimOrphan">确认提交认领</el-button>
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
</style>
