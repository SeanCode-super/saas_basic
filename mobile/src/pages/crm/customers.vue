<template>
  <view class="crm-customer-page">
    <!-- YouTube 同款 iOS 27 晶透标签横向胶囊栏 -->
    <scroll-view scroll-x :scroll-into-view="'crm-tab-'+activeTab" class="ios27-chip-scroll" :show-scrollbar="false" style="padding-left: 0; padding-right: 0; margin-bottom: 12px;">
      <view class="ios27-chip-group">
        <view
          id="crm-tab-all" class="ios27-chip"
          :class="{ 'is-active': activeTab === 'all' }"
          @click="switchTab('all')"
        >
          <text>全部客户</text>
        </view>
        <view
          id="crm-tab-mine" class="ios27-chip"
          :class="{ 'is-active': activeTab === 'mine' }"
          @click="switchTab('mine')"
        >
          <text>我的私海</text>
        </view>
        <view
          id="crm-tab-pool" class="ios27-chip"
          :class="{ 'is-active': activeTab === 'pool' }"
          @click="switchTab('pool')"
        >
          <text>待领客户{{ poolCount == null ? '' : ' · '+poolCount+' 人' }}</text>
        </view>
        <view v-if="estatePool" id="crm-tab-demands" class="ios27-chip" :class="{'is-active':activeTab==='demands'}" @click="switchTab('demands')"><text>待接购房需求{{ demandCount == null ? '' : ' · '+demandCount+' 条' }}</text></view>
      </view>
    </scroll-view>

    <!-- 搜索栏 -->
    <view v-if="activeTab!=='demands'" class="search-bar">
      <AppIcon name="search" :size="16" color="#94a3b8" />
      <input
        v-model="keyword"
        class="search-input"
        placeholder="搜索客户名称 / 负责人 / 电话..."
        @confirm="filterCustomers"
      />
      <button class="search-btn" @click="filterCustomers">搜索</button>
    </view>

    <!-- 骨架屏加载态 -->
    <view v-if="loading && !customersReady" class="state-box">
      <AppSkeleton type="list" :count="3" />
    </view>

    <!-- 优雅空状态 -->
    <view v-else-if="loadError" class="state-box"><AppEmpty :title="loadError" action-text="重新读取" @action="loadData()"/></view>
    <view v-else-if="activeTab==='demands'" class="customer-list">
      <AppEmpty v-if="!poolDemands.length" title="当前没有待接购房需求" description="门店有可认领的购房需求时，会出现在这里。"/>
      <view v-for="d in poolDemands" :key="d.opportunityId" class="customer-card">
        <text class="customer-name">{{ d.opportunityCode }}</text><text v-if="d.dropReason">{{ d.dropReason }}</text>
        <text v-if="d.nextAction">下一步 · {{ d.nextAction }}</text>
        <button class="action-btn is-claim" @click="claimDemand(d.opportunityId)">认领这条需求</button>
      </view>
    </view>
    <view v-else-if="filteredList.length === 0" class="state-box">
      <AppEmpty
        type="data"
        title="暂无符合条件的客户记录"
        desc="可以切换至【公海池】认领商机客户，或点击右下角快速录入"
        action-text="清空筛选"
        @action="resetFilter"
      />
    </view>

    <!-- 客户列表 -->
    <view v-else class="customer-list">
      <view
        v-for="item in filteredList"
        :key="item.id"
        class="customer-card"
        @click="openCustomerDetail(item)"
      >
        <view class="card-head">
          <view class="name-block">
            <text class="customer-name">{{ item.name }}</text>
          </view>
          <view class="head-tags">
            <text v-if="item.inPool" class="pool-tag">公海池</text>
            <text v-else class="mine-tag">在跟进</text>
            <text class="level-badge">{{ item.level || '重点商机客户' }}</text>
          </view>
        </view>

        <view class="card-meta">
          <view class="meta-row">
            <text class="meta-label">对接联系：</text>
            <text class="meta-value">{{ item.contactName || '经办人' }}</text>
          </view>
          <view class="meta-row" @click.stop="makeCall(item.phone, item.inPool)">
            <text class="meta-label">联系电话：</text>
            <view class="meta-phone-wrap">
              <AppIcon name="phone" :size="12" color="#0284c7" />
              <text class="meta-value phone-value">{{ formatPhoneDisplay(item.phone, item.inPool) }}</text>
            </view>
          </view>
          <view class="meta-row">
            <text class="meta-label">{{item.customerType==='PERSON'?'客户类型：':'所属行业：'}}</text>
            <text class="meta-value">{{item.customerType==='PERSON'?'个人':formatIndustry(item.industry)}}</text>
          </view>
          <view class="meta-row">
            <text class="meta-label">客户经理：</text>
            <text class="meta-value">{{ formatOwnerName(item.ownerName, item.inPool) }}</text>
          </view>
        </view>

        <!-- 移动端快捷操作条 -->
        <view class="card-actions" @click.stop>
          <template v-if="item.inPool">
            <button v-if="customerAction('claim')" class="action-btn is-claim" @click="handleClaim(item)">
              立即认领抢单
            </button>
            <button class="action-btn is-delete" @click="handleDelete(item)">
              删除
            </button>
          </template>
          <template v-else>
            <button class="action-btn is-follow" @click="goFollowUp(item)">
              写外勤拜访
            </button>
            <button v-if="customerAction('return')" class="action-btn is-return" @click="handleReturn(item)">
              将整位客户转入公海
            </button>
            <button class="action-btn is-delete" @click="handleDelete(item)">
              删除
            </button>
          </template>
        </view>
      </view>
    </view>

    <!-- 底部悬浮新建按钮 -->
    <button v-if="more" @click="loadData(false,true)">加载更多</button>
    <view v-if="activeTab!=='demands' && customerAction('create')" class="float-btn" @click="openCreateModal">
      <text class="float-icon">+</text>
      <text class="float-label">新建客户</text>
    </view>

    <!-- 1. 客户全景档案抽屉 -->
    <AppModal
      v-model:visible="detailModalVisible"
      title="客户档案"
      mode="sheet"
      :show-cancel="false"
      confirm-text="关闭返回"
      @confirm="detailModalVisible = false"
    >
      <view v-if="selectedCustomer" class="customer-sheet-content">
        <view class="sheet-top-card">
          <view class="sheet-title-row">
            <text class="sheet-cust-name">{{ selectedCustomer.name }}</text>
            <text class="sheet-badge" :class="[selectedCustomer.inPool ? 'is-pool' : 'is-mine']">
              {{ selectedCustomer.inPool ? '公海共享' : '专属私海' }}
            </text>
          </view>
          <text class="sheet-code">客户编码：{{ selectedCustomer.customerCode }}</text>
        </view>

        <view class="sheet-info-grid">
          <view class="info-cell">
            <text class="k">重要级别</text>
            <text class="v text-blue">{{ formatCustomerLevel(selectedCustomer.level) }}</text>
          </view>
          <view class="info-cell">
            <text class="k">所属行业</text>
            <text class="v">{{ formatIndustry(selectedCustomer.industry) }}</text>
          </view>
          <view class="info-cell">
            <text class="k">主要对接人</text>
            <text class="v">{{ selectedCustomer.contactName || '负责人' }}</text>
          </view>
          <view class="info-cell">
            <text class="k">归属责任人</text>
            <text class="v">{{ formatOwnerName(selectedCustomer.ownerName, selectedCustomer.inPool) }}</text>
          </view>
        </view>

        <view v-if="selectedCustomer.address" class="sheet-address-box">
          <text class="k">企业办公注册地址：</text>
          <text class="v">{{ selectedCustomer.address }}</text>
        </view>

        <view class="sheet-action-btns">
          <template v-if="estateQuery && !selectedCustomer.inPool">
            <text>购房需求</text>
            <text v-if="demandError">{{ demandError }}</text>
            <button v-for="d in demands" :key="d.id" class="sheet-btn btn-follow" @click="openDemand(d.id)">{{d.title}} · {{ d.ownerUserName }}</button>
            <button v-if="hasReAction('create')" class="sheet-btn btn-follow" @click="newDemand">新增购房需求</button>
          </template>
          <button
            class="sheet-btn btn-call"
            :disabled="selectedCustomer.inPool || !selectedCustomer.phone || selectedCustomer.phone.includes('*')"
            @click="makeCall(selectedCustomer.phone, selectedCustomer.inPool)"
          >
            <AppIcon name="phone" :size="16" color="#ffffff" />
            <text>
              {{ selectedCustomer.inPool ? '公海待认领（认领后查看号码）' : `直接呼叫 (${formatPhoneDisplay(selectedCustomer.phone, selectedCustomer.inPool)})` }}
            </text>
          </button>
          <button class="sheet-btn btn-follow" @click="goFollowUp(selectedCustomer)">
            <AppIcon name="edit" :size="16" color="#0284c7" />
            <text>录入外勤拜访记录</text>
          </button>
          <button class="sheet-btn btn-delete" @click="handleDelete(selectedCustomer)">
            <AppIcon name="trash" :size="16" color="#ef4444" />
            <text>移入回收站 (删除客户)</text>
          </button>
        </view>
      </view>
    </AppModal>

    <!-- 2. 新增客户弹窗 -->
    <AppModal
      v-model:visible="createModalVisible"
      title="录入新客户档案"
      confirm-text="立即保存"
      :loading="createSubmitting"
      @confirm="submitCreateCustomer"
    >
      <view class="create-form">
        <view class="form-row">
          <picker :range="['个人','企业']" @change="createForm.customerType=Number($event.detail.value)===1?'ENTERPRISE':'PERSON'"><view class="form-input">客户类型 · {{createForm.customerType==='PERSON'?'个人':'企业'}}</view></picker>
          <text class="form-label">{{createForm.customerType==='PERSON'?'客户称谓':'企业全称'}} *</text>
          <input v-model="createForm.name" class="form-input" :placeholder="createForm.customerType==='PERSON'?'如：张女士':'输入企业法定全称'" />
        </view>
        <view v-if="createForm.customerType==='ENTERPRISE'" class="form-row">
          <text class="form-label">所属行业</text>
          <input v-model="createForm.industry" class="form-input" placeholder="例如: 人工智能 / 高端制造" />
        </view>
        <view class="form-row">
          <text class="form-label">座机（选填）</text>
          <input v-model="createForm.telephone" class="form-input" placeholder="区号及号码" />
        </view>
        <view class="form-row">
          <text class="form-label">手机号（选填）</text>
          <input v-model="createForm.phone" class="form-input" placeholder="未留电话可直接保存" />
        </view>
      </view>
    </AppModal>
  </view>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { onPullDownRefresh, onShow } from "@dcloudio/uni-app";
import AppIcon from "../../components/ui/AppIcon.vue";
import AppSkeleton from "../../components/ui/AppSkeleton.vue";
import AppEmpty from "../../components/ui/AppEmpty.vue";
import AppModal from "../../components/ui/AppModal.vue";
import {
  apiGetCustomers,
  apiClaimCustomer,
  apiReturnCustomerToPool,
  apiCreateCustomer,
  apiDeleteCustomer
} from "../../api/crm";
import {
  formatIndustry,
  formatCustomerLevel,
  formatOwnerName
} from "../../utils/dict";
import { sessionGeneration } from "../../utils/warm-cache";
import { takeCrmDestination, rememberPoolTab, type CustomerTab } from "../../utils/crm-navigation";
import { estateReadState } from "../../utils/re-read-state";
import { currentReUser, estateViewScope, estateAccessDenied, hasReAction, mobileWorkUrl, workspaceNavigation } from "../../utils/re-navigation";
import { request } from "../../utils/request";
import { apiListRealEstateOpportunities, apiListRePoolOpportunities, apiClaimRePoolOpportunity, type MobileReOpportunitySummary } from "../../api/real-estate";

const activeTab = ref<CustomerTab>("all");
const estatePool = ref(false), estateQuery = ref(false), poolDemands = ref<any[]>([]), demands = ref<MobileReOpportunitySummary[]>([]);
const loadError = ref(""), demandError=ref(""), more=ref(false);
const poolCount=ref<number>(), demandCount=ref<number>();
let sequence=0, currentPage=1;
const keyword = ref("");
function customerAction(action:string) {
  const permissions:string[]=currentReUser()?.permissions || [];
  return permissions.some(p=>p==="*" || p==="*:*:*" || p==="crm:customer:"+action);
}
const loading = ref(true);
const customerState=estateReadState(), customersReady=customerState.ready;
let lastScope="", countSequence=0;
// 核心优化：温热缓存初始挂载，实现 0 毫秒首帧直出，绝不让用户看到骨架屏跳闪
const customers = ref<any[]>([]);

// 详情抽屉
const detailModalVisible = ref(false);
const selectedCustomer = ref<any>(null);

// 新建弹窗
const createModalVisible = ref(false);
const createSubmitting = ref(false);
const createForm = reactive({
  name: "",
  industry: "",
  customerType:"PERSON",
  telephone: "",
  phone: ""
});


const filteredList = computed(() => {
  return customers.value.filter((item) => {
    if (activeTab.value === "mine" && item.inPool) return false;
    if (activeTab.value === "pool" && !item.inPool) return false;
    if (keyword.value.trim()) {
      const q = keyword.value.trim().toLowerCase();
      const matchName = item.name?.toLowerCase().includes(q);
      const matchPhone = item.phone?.includes(q);
      const matchContact = item.contactName?.toLowerCase().includes(q);
      return matchName || matchPhone || matchContact;
    }
    return true;
  });
});

async function loadData(_refresh = false, append = false) {
  const version=++sequence, generation=sessionGeneration(), page=append?currentPage+1:1;
  const view=customerState.begin(activeTab.value,keyword.value.trim());
  const current=()=>sequence===version && sessionGeneration()===generation && view.current();
  loading.value=true; loadError.value="";
  if (view.changed) { customers.value=[]; poolDemands.value=[]; more.value=false; }
  try {
    if(activeTab.value==="demands") {
      const rows=await apiListRePoolOpportunities(page);
      if(current()){ view.confirm();poolDemands.value=append?[...poolDemands.value,...rows]:rows; more.value=rows.length===20; currentPage=page; }
      return;
    }
    const list = await apiGetCustomers({
      mine: activeTab.value==="mine", page,
      isPool: activeTab.value === "all" ? undefined : (activeTab.value === "pool" ? 1 : 0),
      keyword: keyword.value.trim() || undefined
    });
    const mapped = (Array.isArray(list) ? list : []).map((c: any) => ({
      ...c,
      inPool: c.inPool ?? (c.isPool === 1),
      phone: c.phone || c.mobile || c.telephone || "",
      contactName: c.contactName || c.contactUserName || "",
      ownerName: formatOwnerName(c.ownerName || c.ownerUserName, c.isPool === 1 || c.inPool),
      industry: formatIndustry(c.industry),
      level: formatCustomerLevel(c.level),
      customerCode: (c.customerCode || "").replace("CUST-", "KH-")
    }));
    if(current()){view.confirm();customers.value=append?[...customers.value,...mapped]:mapped;more.value=list.length===50;currentPage=page;}
  } catch (error:any) {
    if(current()){if(estateAccessDenied(error)){customers.value=[];poolDemands.value=[];customersReady.value=false;}loadError.value=error.message || "读取失败";}
  } finally {
    if(current()) loading.value = false;
    uni.stopPullDownRefresh();
  }
}

async function refreshCounts() {
  const generation=sessionGeneration(), scope=estateViewScope(), ticket=++countSequence;
  const [people,items]=await Promise.allSettled([
    request<number>({url:"/api/crm/customers/pool-count",silent:true}),
    estatePool.value?request<number>({url:"/api/real-estate/pools/opportunities/count",silent:true}):Promise.resolve(undefined)
  ]);
  if(generation!==sessionGeneration() || ticket!==countSequence || scope!==estateViewScope())return;
  if(people.status==="fulfilled")poolCount.value=people.value;
  else if(estateAccessDenied(people.reason))poolCount.value=undefined;
  if(items.status==="fulfilled")demandCount.value=items.value;
  else if(estateAccessDenied(items.reason))demandCount.value=undefined;
}
onShow(async () => {
  const target=takeCrmDestination(), generation=sessionGeneration();
  const scope=estateViewScope();
  if (scope!==lastScope || target && target.tab!==activeTab.value) {
    customersReady.value=false;loading.value=true;customers.value=[];poolDemands.value=[];more.value=false;
    detailModalVisible.value=false;selectedCustomer.value=null;
  }
  if(scope!==lastScope){lastScope=scope;poolCount.value=undefined;demandCount.value=undefined;estateQuery.value=false;estatePool.value=false;}
  if(target) {activeTab.value=target.tab;keyword.value="";}
  try {
    const [nav,integrated]=await Promise.all([workspaceNavigation(),request<boolean>({url:"/api/crm/estate-integration",silent:true})]);
    const paths=(integrated?nav.groups:[]).flatMap(g=>g.pages.map(p=>g.key+"/"+p.key));
    if(generation!==sessionGeneration())return;
    estatePool.value=paths.includes("customers/pool"); estateQuery.value=paths.includes("customers/opportunities");
  } catch {estatePool.value=false;estateQuery.value=false;}
  if(activeTab.value==="demands" && !estatePool.value)activeTab.value="pool";
  void refreshCounts();void loadData();
  if(target?.customerId) {
    const [row]=await apiGetCustomers({id:target.customerId});
    if(row)openCustomerDetail({...row,inPool:row.isPool===1,phone:row.mobile || row.telephone,ownerName:row.ownerUserName});
    else uni.showToast({title:"当前岗位无法查看该客户主档",icon:"none"});
  } else if(detailModalVisible.value && selectedCustomer.value) openCustomerDetail(selectedCustomer.value);
});

onPullDownRefresh(() => {
  loadData(true);
});

function switchTab(tab: CustomerTab) {
  activeTab.value = tab;
  rememberPoolTab(tab);
  loadData(true);
}

function filterCustomers() {
  loadData(true);
}

function resetFilter() {
  keyword.value = "";
  activeTab.value = "all";
  loadData(true);
}

function openCustomerDetail(cust: any) {
  selectedCustomer.value = cust;
  detailModalVisible.value = true;
  demandError.value="";demands.value=[];
  if(estateQuery.value && !cust.inPool) apiListRealEstateOpportunities({customerId:cust.id}).then(rows=>{
    if(selectedCustomer.value?.id===cust.id)demands.value=rows;
  }).catch(error=>{if(selectedCustomer.value?.id===cust.id)demandError.value=error.message || "需求读取失败";});
}
function openDemand(id:number){uni.navigateTo({url:mobileWorkUrl("customers","opportunities",id)});}
function newDemand(){
  const c=selectedCustomer.value;
  uni.navigateTo({url:mobileWorkUrl("customers","opportunities")+"&intent=create&customerId="+c.id+"&salutation="+encodeURIComponent(c.name)});
}
async function claimDemand(id:number) {
  try {await apiClaimRePoolOpportunity(id);openDemand(id);}
  finally {void loadData();void refreshCounts();}
}

function formatPhoneDisplay(phone?: string, inPool?: boolean) {
  if (inPool) {
    return phone && phone.includes("*") ? phone : "认领后可见";
  }
  return phone || "暂无号码";
}

function makeCall(phone: string, inPool = false) {
  if (inPool) {
    uni.showToast({ title: "公海客户请先认领后再联系", icon: "none" });
    return;
  }
  if (!phone || phone.includes("*")) {
    uni.showToast({ title: "当前暂无可拨打的完整号码", icon: "none" });
    return;
  }
  uni.makePhoneCall({
    phoneNumber: phone,
    fail: () => {
      uni.showToast({ title: "已复制联系号码", icon: "none" });
      uni.setClipboardData({ data: phone });
    }
  });
}

function goFollowUp(item: any) {
  detailModalVisible.value = false;
  uni.navigateTo({
    url: `/pages/crm/follow-up?customerId=${item.id}&customerName=${encodeURIComponent(item.name)}`
  });
}

function handleClaim(item: any) {
  uni.showModal({
    title: "认领确认",
    content: `确认将客户【${item.name}】认领为您的专属私海客户吗？`,
    success: async (res) => {
      if (res.confirm) {
        try {
          await apiClaimCustomer(item.id);
          uni.showToast({ title: "抢单认领成功！", icon: "success" });
          loadData(true);
        } catch {
          await loadData(); await refreshCounts();
        }
      }
    }
  });
}

function handleReturn(item: any) {
  uni.showModal({
    title: `将「${item.name}」整户转入公海`,
    editable:true, placeholderText:"请填写交接原因",
    success: async (res) => {
      if (res.confirm) {
        try {
          const reason=(res.content || "").trim();
          if(!reason || reason.length>256){uni.showToast({title:"请填写 1 至 256 字的原因",icon:"none"});return;}
          await apiReturnCustomerToPool(item.id,reason);
          uni.showToast({ title: "已退回公海", icon: "none" });
          loadData(true);
        } catch (error:any) {
          if(estateQuery.value && /购房|房产/.test(error.message)) openCustomerDetail(item);
        }
      }
    }
  });
}

function handleDelete(item: any) {
  if (!item?.id) return;
  uni.showModal({
    title: "删除确认",
    content: `确定要删除客户【${item.name}】吗？删除后将移入系统回收站，可由管理员统一恢复。`,
    confirmColor: "#ef4444",
    confirmText: "确认删除",
    success: async (res) => {
      if (res.confirm) {
        try {
          await apiDeleteCustomer(item.id);
          uni.showToast({ title: "已移入系统回收站", icon: "success" });
          if (detailModalVisible.value) {
            detailModalVisible.value = false;
          }
          loadData(true);
        } catch (err: any) {
          uni.showToast({ title: err?.message || "删除失败", icon: "none" });
        }
      }
    }
  });
}

function openCreateModal() {
  createForm.name = "";
  createForm.industry = "";
  createForm.customerType = "PERSON";
  createForm.telephone = "";
  createForm.phone = "";
  createModalVisible.value = true;
}

async function submitCreateCustomer() {
  if (!createForm.name.trim()) {
    uni.showToast({ title: "请填写客户名称", icon: "none" });
    return;
  }
  createSubmitting.value = true;
  try {
    await apiCreateCustomer({
      name: createForm.name.trim(),
      customerType:createForm.customerType,
      industry:createForm.customerType==="ENTERPRISE"?createForm.industry.trim():undefined,
      mobile:createForm.phone.trim() || undefined,
      telephone:createForm.telephone.trim() || undefined
    });
    uni.showToast({ title: "客户已录入私海", icon: "success" });
    createModalVisible.value = false;
    loadData(true);
  } catch (err: any) {
    uni.showToast({ title: err?.message || "录入失败", icon: "none" });
  } finally {
    createSubmitting.value = false;
  }
}

</script>

<style scoped>
/* =============================================================================
   iOS 27 Liquid Glass 客户外勤与公海规范
   ============================================================================= */

.crm-customer-page {
  min-height: 100vh;
  background-color: transparent;
  padding: calc(14px + env(safe-area-inset-top)) 14px calc(96px + env(safe-area-inset-bottom));
  box-sizing: border-box;
}

.tab-segment {
  display: flex;
  background: rgba(255, 255, 255, 0.85);
  backdrop-filter: blur(24px) saturate(190%);
  -webkit-backdrop-filter: blur(24px) saturate(190%);
  padding: 4px;
  border-radius: 9999px;
  border: 1px solid rgba(255, 255, 255, 0.95);
  box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.95), 0 4px 14px rgba(12, 34, 56, 0.03);
  margin-bottom: 12px;
}

.segment-item {
  flex: 1;
  text-align: center;
  padding: 8px 0;
  font-size: 12.5px;
  color: #64748b;
  font-weight: 550;
  border-radius: 9999px;
  transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

.segment-item.is-active {
  background: #ffffff;
  color: #2563eb;
  font-weight: 700;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
}

.search-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  background: rgba(255, 255, 255, 0.85);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid rgba(255, 255, 255, 0.95);
  border-radius: 14px;
  padding: 0 14px;
  height: 44px;
  margin-bottom: 14px;
  box-shadow: inset 0 1px 1.5px rgba(255, 255, 255, 0.95), 0 4px 14px rgba(15, 23, 42, 0.03);
}

.search-input {
  flex: 1;
  font-size: 13.5px;
  color: #0f172a;
}

.search-btn {
  background: rgba(37, 99, 235, 0.12);
  color: #2563eb;
  font-size: 12px;
  font-weight: 650;
  padding: 0 12px;
  height: 28px;
  line-height: 28px;
  border-radius: 8px;
  border: 1px solid rgba(37, 99, 235, 0.25);
}

.customer-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.customer-card {
  background: rgba(255, 255, 255, 0.88);
  backdrop-filter: blur(28px) saturate(200%);
  -webkit-backdrop-filter: blur(28px) saturate(200%);
  border: 1px solid rgba(255, 255, 255, 0.95);
  border-radius: 18px;
  padding: 16px;
  box-shadow: inset 0 1.5px 2px 0 rgba(255, 255, 255, 1), 0 8px 24px -4px rgba(12, 34, 56, 0.04);
  transition: transform 0.15s ease;
}

.customer-card:active {
  transform: scale(0.99);
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.name-block {
  flex: 1;
  min-width: 0;
}

.customer-name {
  font-size: 15px;
  font-weight: 750;
  color: #0f172a;
  letter-spacing: -0.2px;
  line-height: 1.45;
  word-break: break-all;
}

.head-tags {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  white-space: nowrap;
  padding-top: 2px;
}

.pool-tag,
.mine-tag,
.level-badge {
  white-space: nowrap !important;
  flex-shrink: 0 !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  line-height: 1 !important;
}

.pool-tag {
  font-size: 11px;
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.28);
  color: #d97706;
  padding: 3.5px 7px;
  border-radius: 6px;
  font-weight: 650;
}

.mine-tag {
  font-size: 11px;
  background: rgba(16, 185, 129, 0.12);
  border: 1px solid rgba(16, 185, 129, 0.28);
  color: #059669;
  padding: 3.5px 7px;
  border-radius: 6px;
  font-weight: 650;
}

.level-badge {
  font-size: 11px;
  font-weight: 650;
  color: #2563eb;
  background: rgba(37, 99, 235, 0.10);
  border: 1px solid rgba(37, 99, 235, 0.25);
  padding: 3.5px 8px;
  border-radius: 6px;
}

.card-meta {
  background: rgba(255, 255, 255, 0.55);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(255, 255, 255, 0.85);
  border-radius: 12px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
}

.meta-row {
  display: flex;
  font-size: 12px;
}

.meta-label {
  color: #64748b;
  width: 72px;
  font-weight: 500;
}

.meta-value {
  color: #1e293b;
  flex: 1;
  font-weight: 550;
}

.meta-phone-wrap {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.phone-value {
  color: #2563eb;
  font-weight: 600;
}

.card-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.action-btn {
  flex: 1;
  height: 38px;
  line-height: 38px;
  font-size: 13px;
  font-weight: 700;
  border-radius: 9999px;
  border: none;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  box-sizing: border-box;
  transition: all 0.2s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.action-btn:active {
  transform: scale(0.975);
}

.is-claim {
  background: linear-gradient(135deg, #f59e0b 0%, #ea580c 100%);
  color: #ffffff;
  border: 1px solid rgba(255, 255, 255, 0.40);
  box-shadow:
    inset 0 1.5px 2px 0 rgba(255, 255, 255, 0.55),
    inset 0 -1.5px 2px 0 rgba(0, 0, 0, 0.15),
    0 6px 18px -2px rgba(234, 88, 12, 0.35);
}

.is-follow {
  background: linear-gradient(135deg, #0284c7 0%, #2563eb 55%, #4f46e5 100%);
  color: #ffffff;
  border: 1px solid rgba(255, 255, 255, 0.40);
  box-shadow:
    inset 0 1.5px 2px 0 rgba(255, 255, 255, 0.60),
    inset 0 -1.5px 2px 0 rgba(15, 23, 42, 0.25),
    0 8px 20px -3px rgba(37, 99, 235, 0.38);
}

.is-return {
  background: linear-gradient(135deg, rgba(255, 255, 255, 0.95) 0%, rgba(241, 245, 249, 0.90) 100%);
  border: 1px solid rgba(203, 213, 225, 0.95);
  color: #475569;
  box-shadow:
    inset 0 1px 1px 0 #ffffff,
    0 4px 12px -2px rgba(15, 23, 42, 0.06);
}

.is-delete {
  flex: 0 0 58px;
  background: linear-gradient(135deg, rgba(255, 255, 255, 0.95) 0%, rgba(255, 241, 242, 0.88) 100%);
  border: 1px solid rgba(254, 205, 211, 0.90);
  color: #e11d48;
  font-size: 12px;
  box-shadow:
    inset 0 1px 1px 0 #ffffff,
    0 4px 12px -2px rgba(225, 29, 72, 0.08);
}

.is-delete:active {
  background: linear-gradient(135deg, rgba(254, 226, 226, 0.95) 0%, rgba(255, 241, 242, 0.90) 100%);
}

.float-btn {
  position: fixed;
  right: calc(50% - 200px);
  bottom: calc(88px + env(safe-area-inset-bottom));
  background: linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #0284c7 100%);
  color: #ffffff;
  border-radius: 9999px;
  padding: 10px 18px;
  display: flex;
  align-items: center;
  gap: 6px;
  border: 1px solid rgba(255, 255, 255, 0.4);
  box-shadow: inset 0 1px 1.5px rgba(255, 255, 255, 0.4), 0 8px 24px rgba(37, 99, 235, 0.35);
  z-index: 99;
  transition: transform 0.15s ease;
}

@media screen and (max-width: 440px) {
  .float-btn {
    right: 18px;
  }
}

.float-btn:active {
  transform: scale(0.95);
}

.float-icon {
  font-size: 18px;
  font-weight: 700;
  line-height: 1;
}

.float-label {
  font-size: 13px;
  font-weight: 650;
}

/* 抽屉样式 */
.customer-sheet-content {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.sheet-top-card {
  background: #f8fafc;
  padding: 14px;
  border-radius: 14px;
}

.sheet-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}

.sheet-cust-name {
  font-size: 17px;
  font-weight: 700;
  color: #0f172a;
}

.sheet-badge {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 6px;
  font-weight: 600;
}

.sheet-badge.is-mine {
  background: rgba(16, 185, 129, 0.1);
  color: #10b981;
}

.sheet-badge.is-pool {
  background: rgba(245, 158, 11, 0.1);
  color: #d97706;
}

.sheet-code {
  font-size: 12px;
  color: #64748b;
  font-family: monospace;
}

.sheet-info-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
  background: #f8fafc;
  padding: 14px;
  border-radius: 14px;
}

.info-cell {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.info-cell .k {
  font-size: 11px;
  color: #64748b;
}

.info-cell .v {
  font-size: 13px;
  font-weight: 600;
  color: #0f172a;
}

.text-blue {
  color: #0284c7 !important;
}

.sheet-address-box {
  background: #f8fafc;
  padding: 12px;
  border-radius: 12px;
  font-size: 12px;
}

.sheet-action-btns {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sheet-btn {
  height: 44px;
  line-height: 44px;
  border-radius: 12px;
  font-size: 13px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: none;
}

.btn-call {
  background: #0284c7;
  color: #ffffff;
  box-shadow: 0 4px 12px rgba(2, 132, 199, 0.25);
}

.btn-follow {
  background: #f1f5f9;
  color: #0284c7;
  border: 1px solid #e2e8f0;
}

.btn-delete {
  background: rgba(254, 242, 242, 0.88);
  color: #ef4444;
  border: 1px solid rgba(254, 202, 202, 0.95);
}

/* 表单样式 */
.create-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.form-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.form-label {
  font-size: 12px;
  font-weight: 500;
  color: #334155;
}

.form-input {
  height: 40px;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 0 12px;
  font-size: 13px;
  color: #0f172a;
}
</style>
