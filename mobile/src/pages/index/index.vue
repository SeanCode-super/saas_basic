<template>
  <view class="mobile-workbench">
    <!-- 顶部品牌与租户问候栏 -->
    <view class="workbench-header">
      <view class="header-left">
        <view class="tenant-pill" @click="navTo('/pages/profile/profile')">
          <text class="tenant-dot" />
          <text class="tenant-name">{{ currentTenantName }}</text>
          <text v-if="currentTenantCode" class="tenant-code-badge">#{{ currentTenantCode }}</text>
        </view>
        <text class="greeting-text">{{ greetingPrefix }}，{{ userName }}</text>
        <text class="greeting-sub">{{ currentDateStr }}</text>
      </view>
      <view class="header-right" role="button" :aria-label="'消息通知，未读 '+unreadCount+' 条'" @click="navTo('/pages/notify/index')">
        <view class="bell-btn">
          <AppIcon name="bell" :size="18" color="#38bdf8" />
          <text v-if="unreadCount > 0" class="bell-badge">{{ unreadCount > 99 ? "99+" : unreadCount }}</text>
        </view>
      </view>
    </view>

    <ReHomeMetrics v-if="groups.length" :key="selectedRole" :paths="estatePaths" :revision="homeRevision" :crm="hasFeature('crm') && canReadCustomers" :integrated="integrated"/>

    <view v-else-if="!directoryReady && !directoryError && hasReAction('query')" class="metric-reserve" role="status" aria-label="正在读取房产指标"><view v-for="n in 4" :key="n"/></view>

    <view class="app-hub-section">
      <view class="section-title-row"><text class="section-title">企业移动应用中心</text>
        <picker v-if="roles.length" :range="roleOptions" range-key="name" :value="roleIndex" @change="chooseRole">
          <view class="hub-role">{{roleOptions[roleIndex].name}} <AppIcon name="chevron-right" :size="12"/></view>
        </picker>
      </view>
      <view class="hub-tabs">
        <button v-for="tab in hubTabs" :key="tab.key" :aria-pressed="activeCategory===tab.key" :class="{selected:activeCategory===tab.key}" @click="activeCategory=tab.key">{{tab.label}}</button>
      </view>
      <button v-if="directoryError" class="directory-retry" @click="refreshDirectory">{{ directoryError }} · 重试</button>
      <ReBusinessDirectory v-if="activeCategory==='estate'" :groups="groups" :integrated-pool="integrated && canReadCustomers"/>
      <view v-else class="grid-box">
        <button v-for="app in visibleApps" :key="app.id" class="grid-item" @click="openHubApp(app)">
          <view class="icon-circle" :class="app.tone"><AppIcon :name="app.icon" :size="21"/></view>
          <text class="grid-label">{{ app.label }}</text>
        </button>
      </view>
    </view>

    <EstateHomeTasks v-if="integrated && groups.length" :key="selectedRole" :revision="homeRevision" :paths="estatePaths"/>

    <!-- 最新待办速览卡片 -->
    <view v-if="workflow.tasks" class="recent-tasks-section">
      <view class="section-title-row">
        <text class="section-title">待处理审批任务</text>
        <text class="more-link" @click="navTo('/pages/workflow/list')">查看全部 &gt;</text>
      </view>

      <view v-if="loading">
        <AppSkeleton type="list" :count="2" />
      </view>

      <view v-else-if="taskIssue" class="empty-box"><text>{{taskIssue}}</text><button @click="loadData(true)">重新读取</button></view>
      <view v-else-if="tasks.length === 0" class="empty-box">
        <AppIcon name="workflow" :size="32" color="#64748b" />
        <text class="empty-text">当前暂无积压待办事项</text>
      </view>

      <view v-else class="task-list">
        <view v-for="t in tasks.slice(0, 3)" :key="t.id" class="task-item" @click="navTo('/pages/workflow/list')">
          <view class="task-top">
            <text class="task-no">{{ t.instanceNo }}</text>
            <text class="task-node">{{ t.nodeName }}</text>
          </view>
          <text class="task-title">{{ t.instanceTitle }}</text>
          <view class="task-foot">
            <text class="task-initiator">发起人：{{ t.initiatorName }}</text>
            <view v-if="workflow.handle" class="task-inline-btns">
              <button class="inline-btn is-agree" @click.stop="openWorkbenchAgreeModal(t)">快速审批</button>
            </view>
          </view>
        </view>
      </view>
    </view>

    <!-- 首页快速审批确认弹窗 -->
    <AppModal
      v-model:visible="quickModalVisible"
      title="工作台快捷审批"
      confirm-text="确认同意"
      confirm-type="success"
      :loading="quickSubmitting"
      @confirm="submitQuickAgree"
    >
      <view v-if="selectedTask" class="quick-modal-body">
        <text class="quick-hint">正在核准单据：<text class="text-bold">{{ selectedTask.instanceNo }}</text></text>
        <text class="quick-title">{{ selectedTask.instanceTitle }}</text>
        <textarea
          v-model="quickComment"
          class="quick-textarea"
          placeholder="请输入审批同意意见批注 (如: 情况属实，同意办理)..."
        />
      </view>
    </AppModal>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { request } from "../../utils/request";
import { apiGetUserInfo } from "../../api/auth";
import { estateAccessDenied, estateViewScope, hasReAction, setReRoleId, mobileWorkUrl, type reDomains, type WorkspaceRole } from "../../utils/re-navigation";
import { onPullDownRefresh, onShow } from "@dcloudio/uni-app";
import AppIcon from "../../components/ui/AppIcon.vue";
import AppSkeleton from "../../components/ui/AppSkeleton.vue";
import AppModal from "../../components/ui/AppModal.vue";
import { apiGetPendingTasks, apiHandleTask } from "../../api/workflow";
import { cachedHomeDirectory, loadHomeDirectory } from "../../utils/re-home-data";
import ReHomeMetrics from "../../components/real-estate/ReHomeMetrics.vue";
import { canReadPlatformCustomers, openCrm } from "../../utils/crm-navigation";
import ReBusinessDirectory from "../../components/real-estate/ReBusinessDirectory.vue";
import EstateHomeTasks from "../../components/real-estate/EstateHomeTasks.vue";
import { apiGetUnreadNotificationCount } from "../../api/notify";
import { getCachedData, sessionGeneration, setCachedData } from "../../utils/warm-cache";
import { formatUserDisplayName } from "../../utils/dict";

import { workflowAccess } from "../../utils/workflow-access";
const workflow = ref(workflowAccess());

const currentTenantName = ref("");
const currentTenantCode = ref("");
const userName = ref("");
const loading = ref(getCachedData<unknown[] | null>("INDEX_TASKS", null) === null);
const taskIssue=ref(""),homeRevision=ref(0);
let dataSequence=0;

const unreadCount = ref(0);
const tasks = ref<any[]>(getCachedData("INDEX_TASKS", []));

// 快捷审批弹窗
const quickModalVisible = ref(false);
const quickSubmitting = ref(false);
const selectedTask = ref<any>(null);
const quickComment = ref("情况属实，同意办理");

const greetingPrefix = computed(() => {
  const h = new Date().getHours();
  if (h < 6) return "夜深了";
  if (h < 9) return "早上好";
  if (h < 12) return "上午好";
  if (h < 14) return "中午好";
  if (h < 18) return "下午好";
  return "晚上好";
});

const currentDateStr = computed(() => {
  const d = new Date();
  const weeks = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  return `${d.getMonth() + 1}月${d.getDate()}日 ${weeks[d.getDay()]}`;
});

const enabledFeatures = ref<string[]>();
const canReadCustomers = ref(false);
function hasFeature(feature: string) {
  const flags = enabledFeatures.value;
  return Boolean(flags?.some(flag => flag === "*" || flag === feature || flag === "saas." + feature || flag.startsWith("saas." + feature + ".")));
}

function syncUserProfile() {
  const rawUser = uni.getStorageSync("sb_current_user");
  if (rawUser) {
    try {
      const u = typeof rawUser === "string" ? JSON.parse(rawUser) : rawUser;
      workflow.value = workflowAccess(u);
      canReadCustomers.value = canReadPlatformCustomers(u);
      enabledFeatures.value = Number(u.tenantId) === 1 ? ["*"] : u.featureFlags;
      userName.value = u.nickname || u.username || "用户";
      if (u.tenantCode) {
        currentTenantCode.value = u.tenantCode;
        if (u.tenantCode === "platform") {
          currentTenantName.value = "平台管理中心";
        } else {
          currentTenantName.value = u.tenantName || `${u.tenantCode.toUpperCase()} 企业空间`;
        }
      }
    } catch {}
  }
}

async function loadData(_isRefresh = false) {
  if (!uni.getStorageSync("sb_access_token")) {
    uni.stopPullDownRefresh();
    return;
  }
  loading.value = workflow.value.tasks && getCachedData<unknown[] | null>("INDEX_TASKS", null) === null;
  syncUserProfile();
  try {
    const generation = sessionGeneration();
    const ticket=++dataSequence;
    let issue="";
    const [taskList, unread] = await Promise.all([
      workflow.value.tasks ? apiGetPendingTasks().catch(error=>{
        issue=error?.statusCode===403?"当前岗位没有审批待办权限":"审批待办读取失败";return null;
      }) : Promise.resolve(null),
      apiGetUnreadNotificationCount().catch(()=>null)
    ]);
    if (generation !== sessionGeneration() || ticket!==dataSequence) return;
    taskIssue.value=issue || (!hasFeature("workflow")?"当前企业未开通审批":"");
    if(taskIssue.value) { tasks.value=[];setCachedData("INDEX_TASKS",null); }
    if (Array.isArray(taskList)) {
      const formatted = taskList.map((t: any) => ({
        ...t,
        initiatorName: formatUserDisplayName(t.initiatorName, "平台管理员")
      }));
      tasks.value = formatted;
      setCachedData("INDEX_TASKS", formatted);
    }

    if (unread) {
      let estateUnread=0;
      if(integrated.value)try{estateUnread=await request<number>({url:"/api/real-estate/notifications/unread-count",silent:true});}catch{ /* The inbox can be retried separately. */ }
      if(generation!==sessionGeneration() || ticket!==dataSequence)return;
      unreadCount.value = Number((unread as any)?.unreadCount ?? (unread as any)?.count ?? 0)+estateUnread;
    }

  } finally {
    loading.value = false;
    uni.stopPullDownRefresh();
  }
}

const groups=ref<typeof reDomains>([]), roles=ref<WorkspaceRole[]>([]), selectedRole=ref(0);
const integrated=ref(false), directoryError=ref(""), directoryReady=ref(false);
const estatePaths=computed(()=>groups.value.flatMap(g=>g.pages.map(p=>g.key+"/"+p.key)));
const roleOptions=computed(()=>[{id:0,name:"全部岗位"},...roles.value]);
const roleIndex=computed(()=>Math.max(0,roleOptions.value.findIndex(r=>r.id===selectedRole.value)));
const activeCategory=ref("common");
const hubTabs=computed(()=>[
  {key:"common",label:"常用应用"},
  ...(groups.value.length?[{key:"estate",label:"房产业务"}]:[]),
  {key:"platform",label:"平台服务"}
]);
type HubApp={id:string;label:string;icon:string;tone:string;url:string};
const shortcuts=[
  ["work/today","今日工作","clock","icon-blue"],
  ["customers/opportunities","我的客户","users","icon-emerald"],
  ["customers/dispatch","客资管理","users","icon-blue"],
  ["projects/list","在售项目","building","icon-amber"],
  ["visits/followups","跟进记录","chat","icon-indigo"],
  ["visits/schedule","带看排班","visit","icon-cyan"],
  ["contracts/orders","认购与签约","clipboard","icon-purple"],
  ["commissions/mine","我的佣金","wallet","icon-emerald"]
];
const platformApps=computed<HubApp[]>(()=>[
  ...(hasFeature("crm") && canReadCustomers.value?[{id:"crm-pool",label:"客户公海",icon:"users",tone:"icon-blue",url:"/pages/crm/customers"}]:[]),
  ...(workflow.value.mine || workflow.value.apply ?[{id:"workflow",label:"待办审批",icon:"workflow",tone:"icon-indigo",url:"/pages/workflow/list"}]:[]),
  {id:"notify",label:"消息公告",icon:"bell",tone:"icon-amber",url:"/pages/notify/index"}
]);
const visibleApps=computed<HubApp[]>(()=>{
  if(activeCategory.value==="platform")return platformApps.value;
  const estate=shortcuts.filter(([path])=>estatePaths.value.includes(path)).map(([id,label,icon,tone])=>{
    const [domain,leaf]=id.split("/");
    return {id,label,icon,tone,url:mobileWorkUrl(domain,leaf)};
  });
  return [...estate,...platformApps.value];
});
function openHubApp(app:HubApp) {
  if(app.id==="crm-pool")openCrm();
  else navTo(app.url);
}
let directoryScope = "", directoryRequest = 0;
function displayDirectory(nav?: Awaited<ReturnType<typeof loadHomeDirectory>>) {
  directoryReady.value = Boolean(nav);
  groups.value = nav?.groups ?? [];
  roles.value = nav?.roles ?? [];
  selectedRole.value = nav?.active?.id ?? 0;
  integrated.value = nav?.integrated ?? false;
}
function syncDirectoryScope() {
  const scope = estateViewScope();
  if (scope === directoryScope) return;
  directoryScope = scope;
  displayDirectory(cachedHomeDirectory());
  activeCategory.value = "common";
  unreadCount.value = 0;
  const recentTasks = workflow.value.tasks ? getCachedData<any[] | null>("INDEX_TASKS", null) : null;
  tasks.value = recentTasks ?? [];
  loading.value = workflow.value.tasks && recentTasks === null;
  directoryError.value = "";
}
syncUserProfile();
syncDirectoryScope();
async function refreshDirectory() {
  const session = sessionGeneration(), current = ++directoryRequest;
  if (!uni.getStorageSync("sb_access_token")) return;
  const valid = () => current === directoryRequest && session === sessionGeneration();
  try {
    syncDirectoryScope();
    const user = await apiGetUserInfo();
    if (!valid()) return;
    uni.setStorageSync("sb_current_user", JSON.stringify(user));
    syncUserProfile();
    syncDirectoryScope();
    const nav = await loadHomeDirectory();
    if (!valid()) return;
    directoryScope = estateViewScope();
    displayDirectory(nav);
    if (!groups.value.length && activeCategory.value==="estate") activeCategory.value="common";
    directoryError.value="";
    homeRevision.value++;
  } catch(error) {
    if (!valid()) return;
    if (estateAccessDenied(error)) {
      setCachedData("ESTATE_DIRECTORY", null);
      setCachedData("ESTATE_METRICS", null);
      displayDirectory();
      activeCategory.value="common";
    }
    directoryError.value="应用目录读取失败";
  }
}
function chooseRole(event:{detail:{value:string|number}}) {
  const role=roleOptions.value[Number(event.detail.value)];
  if(role){setReRoleId(role.id);void refreshDirectory();}
}
async function refreshHome(){syncUserProfile();await refreshDirectory();await loadData(true);}
onPullDownRefresh(refreshHome);
onShow(()=>{
  if(uni.getStorageSync("sb_access_token")){void refreshHome();return;}
  const code=String(uni.getStorageSync("sb_tenant_code") || "").trim();
  uni.reLaunch({url:"/pages/login/login"+(code?"?tenantCode="+encodeURIComponent(code):"")});
});
function navTo(url:string) {
  if(["/pages/index/index","/pages/workflow/list","/pages/crm/customers","/pages/profile/profile"].includes(url))uni.switchTab({url});
  else uni.navigateTo({url});
}

function openWorkbenchAgreeModal(t: any) {
  selectedTask.value = t;
  quickComment.value = "情况属实，同意办理";
  quickModalVisible.value = true;
}

async function submitQuickAgree() {
  if (!selectedTask.value) return;
  quickSubmitting.value = true;
  try {
    await apiHandleTask(selectedTask.value.id, {
      action: "AGREE",
      comment: quickComment.value.trim() || "移动工作台一键同意"
    });
    uni.showToast({ title: "已审批核准通过", icon: "success" });
    quickModalVisible.value = false;
    loadData(true);
  } catch (err: any) {
    uni.showToast({ title: err?.message || "审批失败", icon: "none" });
  } finally {
    quickSubmitting.value = false;
  }
}

</script>

<style scoped>
/* =============================================================================
   iOS 27 Liquid Glass 移动工作台规范
   ============================================================================= */

.mobile-workbench {
  min-height: 100vh;
  background-color: transparent;
  padding: calc(14px + env(safe-area-inset-top)) 14px calc(144px + env(safe-area-inset-bottom));
  box-sizing: border-box;
}

/* 顶部品牌与租户问候栏 */
.workbench-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 14px;
  background: rgba(255, 255, 255, 0.86);
  backdrop-filter: blur(28px) saturate(200%);
  -webkit-backdrop-filter: blur(28px) saturate(200%);
  border: 1px solid rgba(255, 255, 255, 0.95);
  border-radius: 18px;
  padding: 14px 16px;
  box-shadow: inset 0 1.5px 2px 0 rgba(255, 255, 255, 1), 0 6px 20px -4px rgba(12, 34, 56, 0.04);
}

.tenant-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: rgba(255, 255, 255, 0.80);
  padding: 4px 10px;
  border-radius: 9999px;
  border: 1px solid rgba(226, 232, 240, 0.85);
  margin-bottom: 5px;
  box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.9);
}

.tenant-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #10b981;
  box-shadow: 0 0 6px rgba(16, 185, 129, 0.6);
}

.tenant-name {
  font-size: 11.5px;
  color: #334155;
  font-weight: 600;
}

.tenant-code-badge {
  font-size: 10.5px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  color: #2563eb;
  background: rgba(37, 99, 235, 0.08);
  border: 1px solid rgba(37, 99, 235, 0.18);
  padding: 1px 6px;
  border-radius: 9999px;
  font-weight: 600;
}

.greeting-text {
  font-size: 19px;
  font-weight: 750;
  color: #0f172a;
  letter-spacing: -0.4px;
  display: block;
}

.greeting-sub {
  font-size: 11.5px;
  color: #64748b;
  margin-top: 2px;
  display: block;
  font-weight: 500;
}

.bell-btn {
  width: 40px;
  height: 40px;
  border-radius: 13px;
  background: rgba(255, 255, 255, 0.70);
  border: 1px solid rgba(255, 255, 255, 0.90);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.95), 0 4px 12px rgba(15, 23, 42, 0.04);
  transition: transform 0.16s ease;
}

.bell-btn:active {
  transform: scale(0.95);
}

.bell-badge {
  position: absolute;
  top: -3px;
  right: -3px;
  background: linear-gradient(135deg, #ef4444, #dc2626);
  color: #ffffff;
  font-size: 10px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 999px;
  line-height: 1.2;
  box-shadow: 0 2px 6px rgba(239, 68, 68, 0.35);
}

.metric-reserve{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-bottom:16px}.metric-reserve view{min-height:87px;border-radius:var(--ios-radius-md);background:var(--ios-glass-bg)}
.app-hub-section {
  background: rgba(255, 255, 255, 0.88);
  backdrop-filter: blur(28px) saturate(200%);
  -webkit-backdrop-filter: blur(28px) saturate(200%);
  border-radius: 20px;
  padding: 18px 16px;
  border: 1px solid rgba(255, 255, 255, 0.95);
  box-shadow: inset 0 1.5px 2px 0 rgba(255, 255, 255, 1), 0 8px 24px -4px rgba(12, 34, 56, 0.04);
  margin-bottom: 16px;
}

.section-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}

.section-title {
  font-size: 15.5px;
  font-weight: 750;
  color: #0f172a;
  letter-spacing: -0.2px;
}

.section-sub {
  font-size: 11.5px;
  color: #64748b;
  font-weight: 500;
}

.grid-box {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px 8px;
}

.grid-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
}

.grid-item:active {
  transform: scale(0.95);
}

.icon-circle {
  width: 48px;
  height: 48px;
  border-radius: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.75);
  border: 1px solid rgba(255, 255, 255, 0.95);
  box-shadow: inset 0 1px 1.5px rgba(255, 255, 255, 0.95), 0 4px 12px rgba(15, 23, 42, 0.04);
  transition: transform 0.16s ease;
}

.icon-blue { background: rgba(224, 242, 254, 0.75); border-color: rgba(186, 230, 253, 0.9); }
.icon-amber { background: rgba(254, 243, 199, 0.75); border-color: rgba(253, 230, 138, 0.9); }
.icon-purple { background: rgba(237, 233, 254, 0.75); border-color: rgba(221, 214, 254, 0.9); }
.icon-emerald { background: rgba(209, 250, 229, 0.75); border-color: rgba(167, 243, 208, 0.9); }
.icon-cyan { background: rgba(207, 250, 254, 0.75); border-color: rgba(165, 243, 252, 0.9); }
.icon-rose { background: rgba(255, 228, 230, 0.75); border-color: rgba(254, 205, 211, 0.9); }
.icon-indigo { background: rgba(224, 231, 255, 0.75); border-color: rgba(199, 210, 254, 0.9); }
.icon-slate { background: rgba(241, 245, 249, 0.75); border-color: rgba(226, 232, 240, 0.9); }

.grid-label {
  font-size: 11.5px;
  color: #334155;
  font-weight: 550;
}

/* 近期审批待办专区 */
.recent-tasks-section {
  background: rgba(255, 255, 255, 0.88);
  backdrop-filter: blur(28px) saturate(200%);
  -webkit-backdrop-filter: blur(28px) saturate(200%);
  border-radius: 20px;
  padding: 18px 16px;
  border: 1px solid rgba(255, 255, 255, 0.95);
  box-shadow: inset 0 1.5px 2px 0 rgba(255, 255, 255, 1), 0 8px 24px -4px rgba(12, 34, 56, 0.04);
}

.more-link {
  font-size: 12px;
  color: #2563eb;
  font-weight: 600;
}

.empty-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px 0;
  gap: 8px;
}

.empty-text {
  font-size: 12px;
  color: #94a3b8;
}

.task-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.task-item {
  background: rgba(248, 250, 252, 0.85);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border-radius: 14px;
  padding: 14px;
  border: 1px solid rgba(226, 232, 240, 0.90);
  box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.95), 0 2px 6px rgba(12, 34, 56, 0.02);
  transition: all 0.16s ease;
}

.task-item:active {
  background: rgba(255, 255, 255, 0.80);
}

.task-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 5px;
}

.task-no {
  font-size: 11px;
  color: #64748b;
  font-family: monospace;
  font-weight: 550;
}

.task-node {
  font-size: 10.5px;
  color: #0284c7;
  background: rgba(2, 132, 199, 0.10);
  border: 1px solid rgba(2, 132, 199, 0.20);
  padding: 1px 7px;
  border-radius: 6px;
  font-weight: 650;
}

.task-title {
  font-size: 13.5px;
  font-weight: 650;
  color: #0f172a;
  display: block;
  margin-bottom: 10px;
  line-height: 1.4;
}

.task-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.task-initiator {
  font-size: 11.5px;
  color: #64748b;
  font-weight: 500;
}

.inline-btn {
  height: 30px;
  line-height: 30px;
  padding: 0 14px;
  font-size: 11.5px;
  font-weight: 700;
  border-radius: 9999px;
  border: 1px solid rgba(255, 255, 255, 0.40);
  transition: transform 0.15s ease;
}

.inline-btn:active {
  transform: scale(0.96);
}

.is-agree {
  background: linear-gradient(135deg, #0284c7 0%, #2563eb 55%, #4f46e5 100%);
  color: #ffffff;
  border: 1px solid rgba(255, 255, 255, 0.45);
  box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.5), 0 4px 14px rgba(37, 99, 235, 0.32);
}

/* 快捷审批弹窗 */
.quick-modal-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.quick-hint {
  font-size: 12px;
  color: #64748b;
}

.text-bold {
  font-weight: 650;
  color: #0f172a;
}

.quick-title {
  font-size: 14.5px;
  font-weight: 700;
  color: #0f172a;
}

.quick-textarea {
  width: 100%;
  height: 80px;
  background: rgba(255, 255, 255, 0.70);
  border: 1px solid rgba(203, 213, 225, 0.85);
  border-radius: 12px;
  padding: 10px 12px;
  font-size: 13px;
  color: #0f172a;
  box-sizing: border-box;
}

.hub-tabs{display:flex;gap:5px;background:#eff3f8;border-radius:12px;padding:4px;margin:0 0 17px}
.hub-tabs button{flex:1;min-width:0;margin:0;padding:7px 3px;min-height:36px;background:transparent;color:var(--ios-text-secondary);border-radius:9px;font-size:13px;line-height:1.45;font-weight:550}
.hub-tabs button.selected{background:var(--ios-glass-bg-elevated);box-shadow:0 1px 4px #1428441c;color:var(--ios-primary-dark)}
.hub-role{display:flex;align-items:center;gap:3px;min-height:36px;max-width:140px;font-size:12px;color:var(--ios-text-secondary)}
.app-hub-section .section-title-row{margin-bottom:10px}.grid-box .grid-item{width:100%;min-width:0;margin:0;padding:3px 0;background:transparent;line-height:1.4;border-radius:10px}
.grid-box .grid-label{white-space:normal;line-height:1.4;font-size:12px;overflow-wrap:anywhere}.icon-blue{color:#2563eb}.icon-indigo,.icon-purple{color:#5753aa}.icon-emerald{color:#21755e}.icon-amber{color:#966915}.icon-cyan{color:#147686}
.directory-retry,.empty-box button{font-size:14px;line-height:1.4;min-height:40px;color:var(--ios-primary);background:transparent}
</style>
