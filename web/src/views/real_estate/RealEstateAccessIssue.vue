<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { estateAccessMessages, localEstatePreview, type EstateAccessIssue } from "../../../../shared/real-estate/workspace-access";
import { useAuthStore } from "@/stores/modules/auth";
import { useTenantStore } from "@/stores/modules/tenant";

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const tenants = useTenantStore();
const changingSpace = ref(false);
const company = ref("");
const companyError = ref("");
const issue = computed(() => {
  const code = String(route.query.reason || "");
  return Object.prototype.hasOwnProperty.call(estateAccessMessages, code) ? code as EstateAccessIssue : "service";
});
const text = computed(() => estateAccessMessages[issue.value]);
const canManage = computed(() => auth.currentUser?.tenantCode === "platform" && auth.hasPermission("tenant:write"));
const preview = computed(() => issue.value === "version" && localEstatePreview(import.meta.env.VITE_ESTATE_PREVIEW_URL,
  window.location.origin, String(route.query.returnTo || "")));
const retrying = ref(false);
function switchCompany() {
  const code = company.value.trim();
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(code) || code === auth.currentUser?.tenantCode) {
    companyError.value = "请填写另一个企业的编号。";
    return;
  }
  tenants.switchTenant(code, String(route.query.returnTo || "/apps/real_estate/projects"));
}
async function retry() {
  if (retrying.value) return;
  const target = String(route.query.returnTo || "");
  retrying.value = true;
  try {
    await router.replace(/^\/apps\/real_estate(?:\/|$)/.test(target) ? target : "/apps/real_estate/projects");
  } finally { retrying.value = false; }
}
</script>
<template>
  <section class="estate-access-message" aria-live="polite">
    <h1>{{ text.title }}</h1>
    <p>{{ auth.currentUser?.tenantName || auth.currentUser?.tenantCode }} · {{ preview ? '这台电脑已备好新版。登录后会回到刚才的页面，新增或修改的资料保存在本机副本中。' : text.detail }}</p>
    <div>
      <el-button v-if="preview" tag="a" :href="preview" type="primary">打开本机新版</el-button>
      <el-button :type="preview ? 'default' : 'primary'" :loading="retrying" @click="retry">{{ preview ? '重试原入口' : '重新打开' }}</el-button>
      <el-button v-if="canManage && issue === 'subscription'" @click="router.push({path:'/tenant/apps',query:{tenantId:auth.currentUser?.tenantId}})">查看应用授权</el-button>
      <el-button v-if="issue === 'subscription' || issue === 'permission'" @click="changingSpace = !changingSpace">使用其他企业账号</el-button>
      <el-button @click="router.push('/')">返回首页</el-button>
    </div>
    <form v-if="changingSpace" class="change-company" @submit.prevent="switchCompany">
      <label for="estate-company">企业编号</label>
      <el-input id="estate-company" v-model="company" placeholder="企业管理员提供的编号" @input="companyError = ''"/>
      <el-button native-type="submit">前往企业登录</el-button>
      <span v-if="companyError" role="alert">{{companyError}}</span>
    </form>
  </section>
</template>
<style scoped>
.estate-access-message { max-width: 680px; margin: 36px auto; padding: 24px; }
.estate-access-message h1 { margin: 0 0 12px; font-size: 24px; }
.estate-access-message p { margin-bottom: 22px; line-height: 1.7; color: var(--el-text-color-regular); }
.change-company { display: flex; align-items: center; gap: 10px; margin-top: 16px; flex-wrap: wrap; }
.change-company .el-input { width: 210px; }
</style>
