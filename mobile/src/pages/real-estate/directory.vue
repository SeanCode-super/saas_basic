<script setup lang="ts">
import { estateReadState } from "../../utils/re-read-state";
import { cachedHomeDirectory } from "../../utils/re-home-data";
import { estateAccessDenied } from "../../utils/re-navigation";
import { useEstatePageAccess } from "../../utils/re-page-access";
import ReAccessNotice from "../../components/real-estate/ReAccessNotice.vue";
import ReBusinessDirectory from "../../components/real-estate/ReBusinessDirectory.vue";
import { ref } from "vue";
import ReMobileNav from "../../components/real-estate/ReMobileNav.vue";
import { request } from "../../utils/request";
import { canReadPlatformCustomers } from "../../utils/crm-navigation";
import { currentReUser, loadReDirectory, type reDomains } from "../../utils/re-navigation";

const groups = ref<typeof reDomains>(cachedHomeDirectory()?.groups ?? []);
const issue = ref("");
const busy = ref(false);
const integratedPool=ref(Boolean(cachedHomeDirectory()?.integrated && canReadPlatformCustomers(currentReUser())));
const directoryState=estateReadState(), ready=directoryState.ready;
ready.value=Boolean(cachedHomeDirectory());
async function load() {
  busy.value = true;
  issue.value = "";
  const view=directoryState.begin();
  if(view.changed){const saved=cachedHomeDirectory();groups.value=saved?.groups ?? [];ready.value=Boolean(saved);integratedPool.value=Boolean(saved?.integrated && canReadPlatformCustomers(currentReUser()));}
  try {
    const [directory,enabled]=await Promise.all([loadReDirectory(),request<boolean>({url:"/api/crm/estate-integration",silent:true})]);
    if(!view.current())return;
    view.confirm();groups.value=directory;
    integratedPool.value=enabled && canReadPlatformCustomers(currentReUser());
  } catch (error: any) {
    if(!view.current())return;
    if(estateAccessDenied(error)){groups.value=[];ready.value=false;}
    issue.value = error?.message || "菜单读取失败";
  } finally {
    if(view.current())busy.value = false;
  }
}
const {state: estateAccess, check: retryAccess} = useEstatePageAccess("directory", load);

</script>

<template>
  <ReAccessNotice v-if="estateAccess !== 'allowed'" :state="estateAccess" @retry="retryAccess"/>
  <view v-else class="estate-page mobile-directory">
    <ReMobileNav active="directory" title="房产业务"/>
    <view class="estate-panel">
      <text v-if="busy && !ready" role="status" class="estate-load-hint">正在读取岗位菜单…</text>
      <button v-else-if="issue" @click="load">{{ issue }} · 重新加载</button>
      <ReBusinessDirectory v-else :groups="groups" :integrated-pool="integratedPool"/>
    </view>
  </view>
</template>
