<script setup lang="ts">
import { computed } from "vue";
import { formatEnumLabel } from "@/utils/display-format";

const props = defineProps<{
  status: string;
  type?: "success" | "warning" | "danger" | "info";
}>();

const statusLabelMap: Record<string, string> = {
  ENABLED: "启用",
  DISABLED: "停用",
  FROZEN: "冻结",
  TRIAL: "试用",
  LOCKED: "锁定",
  ACTIVE: "生效",
  INACTIVE: "未生效",
  PASSED: "连通正常",
  UNTESTED: "未检测",
  FAILED: "检测失败"
};

const displayStatus = computed(() => statusLabelMap[props.status] ?? formatEnumLabel(props.status));

const resolvedType = computed<"success" | "warning" | "danger" | "info">(() => {
  if (props.type) return props.type;
  const code = (props.status || "").toUpperCase();
  if (["ENABLED", "ACTIVE", "PASSED", "SUCCESS", "SUCCEEDED", "COMPLETED", "APPROVED", "ONLINE", "HEALTHY", "UP"].includes(code)) {
    return "success";
  }
  if (["FAILED", "ERROR", "REJECTED", "LOCKED", "FROZEN"].includes(code)) {
    return "danger";
  }
  if (["PENDING", "TRIAL", "UNTESTED", "PROCESSING", "RUNNING", "APPROVING", "QUEUED"].includes(code)) {
    return "warning";
  }
  return "info";
});
</script>

<template>
  <el-tag effect="light" :type="resolvedType">
    {{ displayStatus }}
  </el-tag>
</template>
