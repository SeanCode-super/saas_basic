<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { fetchAssignmentOptions, selectAuthContext, type AssignmentChoice } from "@/api/modules/auth";
import { useAuthStore } from "@/stores/modules/auth";
import { useEstateJobStore } from "@/stores/modules/estate-job";
import { useMenuStore } from "@/stores/modules/menu";
import { useRealEstateStore } from "@/stores/modules/real-estate";

const auth = useAuthStore();
const jobs = useEstateJobStore();
const menu = useMenuStore();
const estate = useRealEstateStore();
const route = useRoute();
const router = useRouter();
const assignments = ref<AssignmentChoice[]>([]);
const changing = ref(false);
const assignmentId = computed(() => auth.currentUser?.organizationContext?.assignmentPublicId);
const assignment = computed(() => assignments.value.find(item => item.publicId === assignmentId.value));
const department = computed(() => assignment.value?.unitName || jobs.selected?.department || jobs.roles.find(role => role.department)?.department);
const roleName = computed(() => jobs.selected?.name || (jobs.roles.length === 1 ? jobs.roles[0].name : auth.isSuperAdmin ? "管理员" : "我的全部岗位"));

async function selectRole(id: number) {
  jobs.select(id);
  const leaves = menu.enabledMenus.filter(item => item.appCode === "real_estate" && item.menuType === "MENU" && item.routePath);
  const current = route.path;
  if (!leaves.some(item => item.routePath && (item.routePath === current || current.startsWith(item.routePath + "/")))) {
    const destination = leaves.find(item => item.menuCode === "re_work_today") || leaves[0];
    if (destination?.routePath) await router.replace(destination.routePath);
  }
}

async function selectAssignment(id: string) {
  changing.value = true;
  try {
    const user = await selectAuthContext(id);
    auth.updateUserSnapshot(user);
    // The organization is part of the authenticated session. Re-fetch open records under that assignment.
    window.location.reload();
  } catch (reason: unknown) {
    ElMessage.error(reason instanceof Error ? reason.message : "切换任职失败");
  } finally {
    changing.value = false;
  }
}

async function load() {
  const user = auth.currentUser;
  if (!user) return;
  await jobs.load(user);
  if (user.personPublicId && user.subjectBindingPublicId) {
    try { assignments.value = await fetchAssignmentOptions(); }
    catch { ElMessage.warning("任职信息未能加载，请刷新后重试"); }
  }
}
onMounted(load);
</script>
<template>
  <div class="estate-job-context" aria-label="当前房产工作范围">
    <span v-if="jobs.error">岗位信息加载失败 <button type="button" @click="load">重试</button></span>
    <label v-else-if="jobs.roles.length > 1">
      岗位视图
      <select :value="jobs.selectedId" @change="selectRole(Number(($event.target as HTMLSelectElement).value))">
        <option :value="0">我的全部岗位</option>
        <option v-for="job in jobs.roles" :key="job.id" :value="job.id">{{ job.name }}</option>
      </select>
    </label>
    <span v-else>岗位 <b>{{ roleName }}</b></span>
    <label v-if="assignments.length">
      任职
      <select :value="assignmentId || ''" :disabled="changing" @change="selectAssignment(($event.target as HTMLSelectElement).value)">
        <option value="" disabled>选择任职</option>
        <option v-for="item in assignments" :key="item.publicId" :value="item.publicId">{{ [item.organizationName,item.unitName,item.positionName].filter(Boolean).join(" / ") || "任职资料待完善" }}</option>
      </select>
    </label>
    <span>组织 <b>{{ department || assignment?.organizationName || auth.currentUser?.tenantName || auth.currentUser?.tenantCode }}</b></span>
    <span v-if="estate.selectedProject">项目 <b>{{ estate.selectedProject.projectName }}</b></span>
    <span v-if="estate.selectedProject?.receivingLegalEntity">收款法人 <b>{{ estate.selectedProject.receivingLegalEntity }}</b></span>
  </div>
</template>
<style scoped>
.estate-job-context {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 20px;
  margin-bottom: 12px;
  font-size: 14px;
  color: var(--el-text-color-regular);
}

.estate-job-context select {
  max-width: 100%;
  min-height: 32px;
  margin-left: 4px;
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
  background: var(--el-bg-color);
  color: var(--el-text-color-primary);
  font: inherit;
}

.estate-job-context b {
  color: var(--el-text-color-primary);
  font-weight: 500;
}
</style>
