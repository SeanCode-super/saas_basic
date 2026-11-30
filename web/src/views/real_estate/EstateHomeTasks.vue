<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { estateWorkspaceEnabled } from "@/api/modules/crm";
import { http } from "@/api/http";
import { useMenuStore } from "@/stores/modules/menu";
import { homeActions, visibleHomeTasks, type HomeTask } from "../../../../shared/real-estate/home-tasks";

const menus = useMenuStore();
const router = useRouter();
const paths = computed(
  () => new Set(menus.enabledMenus.filter((m) => m.visible && m.appCode === "real_estate").map((m) => m.routePath?.replace("/apps/real_estate/", "") || ""))
);
const rows = ref<HomeTask[]>([]);
const issue = ref("");
let sequence = 0;

async function load() {
  const ticket = ++sequence;
  rows.value = [];
  issue.value = "";
  if (!paths.value.size) return;
  try {
    const active = await estateWorkspaceEnabled();
    if (ticket !== sequence || !active) return;
    const { data } = await http.get("/real-estate/home/tasks");
    if (ticket === sequence) rows.value = visibleHomeTasks(data.data, paths.value);
  } catch (error: any) {
    if (ticket === sequence) issue.value = error?.message || "岗位事项读取失败";
  }
}

watch(paths, load, { immediate: true });

function open(row: HomeTask) {
  const [domain, page] = homeActions[row.kind];
  if (row.kind === "ASSIGN") {
    void router.push({ path: "/apps/real_estate/customers/pool", query: { assignmentId: row.recordId } });
  } else {
    void router.push(`/apps/real_estate/${domain}/${page}/${row.recordId}`);
  }
}
</script>

<template>
  <el-card v-if="paths.size && (rows.length || issue)" shadow="never" class="re-home-tasks-card">
    <template #header>
      <div class="re-home-tasks-head">
        <strong>待办房产业务（{{ rows.length }}）</strong>
        <el-button v-if="issue" size="small" link type="danger" @click="load">{{ issue }} · 重试</el-button>
      </div>
    </template>
    <div v-for="r in rows" :key="r.kind + r.recordId" class="re-home-task-row">
      <el-button link type="primary" @click="open(r)">{{ homeActions[r.kind][2] }} · {{ r.reference }}</el-button>
      <span class="re-home-task-due">{{ r.dueAt?.replace("T", " ").slice(5, 16) }}</span>
    </div>
  </el-card>
</template>

<style scoped>
.re-home-tasks-card {
  border-radius: 10px;
}

.re-home-tasks-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.re-home-task-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 0;
}

.re-home-task-due {
  font-size: 12px;
  color: #64748b;
}
</style>
