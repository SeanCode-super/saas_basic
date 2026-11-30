<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { ElMessage } from "element-plus";
import { addReProjectBuilding, addReProjectRoom, type ReProjectRow, type ReUnitRow } from "@/api/modules/real-estate";
import type { OpeningRoom, ProjectDossier } from "../../../../shared/real-estate/project";
import ReProjectDossier from "./ReProjectDossier.vue";
import ReRoomFields from "./ReRoomFields.vue";

const props = defineProps<{ project: ReProjectRow; kind: "building" | "room"; building?: string; roomBuildings: string[] }>();
const emit = defineEmits<{
  close: [];
  buildingSaved: [project: ReProjectRow];
  roomSaved: [room: ReUnitRow];
}>();
const mode = ref(props.kind);
const registered = ref(props.project.dossier?.buildings.map(b => b.code) || []);
const choices = computed(() => [...new Set([...registered.value, ...props.roomBuildings])].filter(Boolean));
const buildingForm = ref<ProjectDossier>({facts: {}, buildings: [{code: ""}]});
const room = ref<OpeningRoom>({buildingCode: props.building || (choices.value.length === 1 ? choices.value[0] : ""), unitNo: "1", roomNo: ""});
const roomFields = ref<InstanceType<typeof ReRoomFields>>();
const saving = ref(false);
const error = ref("");

async function save(another = false) {
  if (saving.value) return;
  error.value = "";
  const code = (mode.value === "building" ? buildingForm.value.buildings[0].code : room.value.buildingCode).trim();
  if (!code) { error.value = "请填写楼栋编号。"; return; }
  if (mode.value === "room" && (!room.value.roomNo.trim() || !(Number(room.value.totalPrice) > 0))) {
    error.value = "请填写房号和大于零的总价。";
    return;
  }
  saving.value = true;
  try {
    if (mode.value === "building") {
      const updated = await addReProjectBuilding(props.project.id, {...buildingForm.value.buildings[0], code});
      registered.value = updated.dossier?.buildings.map(b => b.code) || [code];
      emit("buildingSaved", updated);
      ElMessage.success(`已在${props.project.projectName}添加${code}`);
      if (another) {
        room.value = {buildingCode: code, unitNo: "1", roomNo: ""};
        mode.value = "room";
      }
    } else {
      const item = await addReProjectRoom(props.project.id, {...room.value, buildingCode: code, unitNo: room.value.unitNo.trim() || "1", roomNo: room.value.roomNo.trim()});
      emit("roomSaved", item);
      ElMessage.success(`${code} ${item.roomNo || room.value.roomNo} 已录入`);
      if (another) room.value = {buildingCode: code, unitNo: item.unitNo || room.value.unitNo || "1", roomNo: ""};
    }
    if (another) { await nextTick(); roomFields.value?.focusRoom(); }
    else emit("close");
  } catch (cause: any) {
    error.value = cause?.response?.data?.message || cause?.message || "保存失败，请核对后重试。";
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <el-dialog :model-value="true" :title="mode==='building'?'新增楼栋':'录入房号'" width="min(660px, 96vw)"
    align-center :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving" @close="emit('close')">
    <p class="entry-project">所属项目 <strong>{{ project.projectName }}</strong></p>
    <form @submit.prevent="save()">
      <ReProjectDossier v-if="mode==='building'" v-model="buildingForm" mode="buildings" editable single-building />
      <ReRoomFields v-else ref="roomFields" v-model="room" :buildings="choices" />
      <p v-if="error" role="alert" class="entry-error">{{ error }}</p>
      <button type="submit" hidden />
    </form>
    <template #footer>
      <el-button :disabled="saving" @click="emit('close')">取消</el-button>
      <el-button :disabled="saving" @click="save(true)">{{ mode==='building'?'保存并录房号':'保存并继续录入' }}</el-button>
      <el-button type="primary" :loading="saving" @click="save()">{{ mode==='building'?'保存楼栋':'保存房号' }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.entry-project { margin: 0 0 18px; color: var(--sb-text-muted); }
.entry-project strong { margin-inline-start: 6px; color: var(--sb-text-primary); }
.entry-error { margin-block: 12px 0; color: var(--sb-danger-color); }
</style>
