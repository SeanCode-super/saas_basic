<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "@/stores/modules/auth";
import { useMenuStore } from "@/stores/modules/menu";

const route = useRoute();
const router = useRouter();
const menus = useMenuStore();
const auth = useAuthStore();
const error = ref("");
const retrying = ref(false);
let active = false;

async function retry() {
  if (!active || retrying.value) return;
  retrying.value = true;
  try {
    error.value = "";
    await auth.bootstrap();
    if (auth.isAuthenticated) {
      await menus.refresh();
      if (menus.lastError) return;
    }
    if (!active || route.name !== "navigation-unavailable") return;
    const target = String(route.query.redirect ?? "/");
    const destination = target.startsWith("/") && !target.startsWith("//") ? target : "/";
    await router.replace(router.resolve(destination).name === "navigation-unavailable" ? "/" : destination);
  } catch {
    error.value = "未能连接工作空间，请检查网络后重试。";
  } finally {
    retrying.value = false;
  }
}

function retryWhenVisible() {
  if (document.visibilityState === "visible" && navigator.onLine) void retry();
}

onMounted(() => {
  active = true;
  if (route.query.empty !== "1") retryWhenVisible();
  window.addEventListener("online", retryWhenVisible);
  document.addEventListener("visibilitychange", retryWhenVisible);
});

onBeforeUnmount(() => {
  active = false;
  window.removeEventListener("online", retryWhenVisible);
  document.removeEventListener("visibilitychange", retryWhenVisible);
});
</script>

<template>
  <el-result :title="route.query.empty === '1' ? '当前账号尚无业务菜单' : '工作菜单未能加载'"
             :sub-title="error || menus.lastError || (route.query.empty === '1' ? '获得岗位授权后，可在这里重新加载。' : '请重新加载当前岗位的菜单。')">
    <template #extra><el-button type="primary" :loading="retrying" @click="retry">重新加载</el-button></template>
  </el-result>
</template>
