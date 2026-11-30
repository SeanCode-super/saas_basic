<script setup lang="ts">
import { computed, ref } from "vue";
import { estateAccessMessages, localEstatePreview, type EstateAccessIssue } from "../../../../shared/real-estate/workspace-access";
import { estateLoginUrl, estatePageUrl, estateReturnPath } from "../../utils/re-page-link";
const props = defineProps<{ state: "checking" | EstateAccessIssue }>();
defineEmits<{ (e:"retry"): void }>();
const message = computed(() => props.state === "checking" ? null : estateAccessMessages[props.state]);
const changingSpace = ref(false);
const company = ref("");
const companyError = ref("");
function switchCompany() {
  const code = company.value.trim();
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(code) || code === uni.getStorageSync("sb_tenant_code")) {
    companyError.value = "请填写另一个企业的编号。";
    return;
  }
  const pages = getCurrentPages();
  const current = pages[pages.length - 1] as {route?:string; options?:Record<string,string>; $page?:{fullPath?:string}} | undefined;
  const target = estateReturnPath(current?.$page?.fullPath) || estatePageUrl(current?.route?.split("/").pop() || "",current?.options);
  uni.reLaunch({url:estateLoginUrl(target,code)});
}
const preview = computed(() => {
  // #ifdef H5
  return props.state === "version" && localEstatePreview(import.meta.env.VITE_ESTATE_PREVIEW_URL,
    window.location.origin, window.location.hash.slice(1), true);
  // #endif
  // #ifndef H5
  return "";
  // #endif
});
// #ifdef H5
function openPreview() { if (preview.value) window.location.assign(preview.value); }
// #endif
function home() { uni.reLaunch({ url:"/pages/index/index" }); }
</script>
<template>
  <view class="estate-page access-notice" aria-live="polite">
    <template v-if="message">
      <text class="heading">{{ message.title }}</text>
      <text>{{ preview ? '这台电脑已备好新版。登录后会回到刚才的页面，新增或修改的资料保存在本机副本中。' : message.detail }}</text>
      <!-- #ifdef H5 -->
      <button v-if="preview" type="primary" @click="openPreview">打开本机新版</button>
      <!-- #endif -->
      <button :type="preview ? 'default' : 'primary'" @click="$emit('retry')">{{ preview ? '重试原入口' : '重新打开' }}</button>
      <button v-if="state === 'subscription' || state === 'permission'" @click="changingSpace = !changingSpace">使用其他企业账号</button>
      <template v-if="changingSpace">
        <text>企业编号</text>
        <input v-model="company" class="company-code" aria-label="企业编号" placeholder="企业管理员提供的编号" @input="companyError = ''" @confirm="switchCompany"/>
        <text v-if="companyError" role="alert">{{companyError}}</text>
        <button @click="switchCompany">前往企业登录</button>
      </template>
      <button @click="home">返回首页</button>
    </template>
    <view v-else class="access-pending" role="status" aria-label="正在打开房产业务">
      <view/><view/><view/>
    </view>
  </view>
</template>
<style scoped>
.access-notice { display: flex; flex-direction: column; gap: 14px; padding: 28px 20px; color: #293b4a; line-height: 1.6; }
.access-pending{visibility:hidden;animation:re-show-pending 0s 180ms forwards}
.access-pending view{height:16px;width:68%;margin:10px 0;background:var(--ios-glass-border-subtle,#e6ebf3);border-radius:4px}
.access-pending view:first-child{height:28px;width:40%}
@keyframes re-show-pending{to{visibility:visible}}
.heading { font-size: 21px; font-weight: 650; }
.access-notice button { margin: 0; min-height: 44px; font-size: 16px; }
.company-code { padding: 0 12px; min-height: 44px; background: #fff; border: 1px solid #9aa8b2; border-radius: 6px; }
</style>
