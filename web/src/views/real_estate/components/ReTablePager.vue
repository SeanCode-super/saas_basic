<script setup lang="ts">
withDefaults(
  defineProps<{
    total: number;
    page: number;
    size: number;
    pageSizes?: number[];
    hideWhenEmpty?: boolean;
  }>(),
  {
    pageSizes: () => [10, 20, 50, 100],
    hideWhenEmpty: false
  }
);

const emit = defineEmits<{
  (e: "update:page", val: number): void;
  (e: "update:size", val: number): void;
  (e: "change", payload: { page: number; size: number }): void;
}>();

function onPageChange(p: number, currentSize: number) {
  emit("update:page", p);
  emit("change", { page: p, size: currentSize });
}

function onSizeChange(s: number) {
  emit("update:size", s);
  emit("update:page", 1);
  emit("change", { page: 1, size: s });
}
</script>

<template>
  <div v-if="!hideWhenEmpty || total > 0" class="re-table-pager">
    <el-pagination
      background
      size="small"
      :current-page="page"
      :page-size="size"
      :page-sizes="pageSizes"
      :total="total"
      layout="total, sizes, prev, pager, next, jumper"
      @current-change="onPageChange($event, size)"
      @size-change="onSizeChange"
    />
  </div>
</template>

<style scoped>
.re-table-pager {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  padding: 12px 4px 2px;
  margin-top: 8px;
  border-top: 1px solid var(--el-border-color-lighter, #f1f5f9);
}
</style>
