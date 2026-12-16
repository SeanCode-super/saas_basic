<script setup lang="ts">
import { computed } from "vue";
import type { DatasourceRow } from "@/api/modules/integration";
import BaseStatusTag from "@/components/base/BaseStatusTag.vue";
import ProTable, { type ProTableColumn } from "@/components/pro/ProTable.vue";
import SchemaForm, { type SchemaField } from "@/components/pro/SchemaForm.vue";
import { formatEnumLabel } from "@/utils/display-format";

const props = defineProps<{
  query: Record<string, string>;
  schema: SchemaField[];
  columns: ProTableColumn[];
  rows: DatasourceRow[];
  loading: boolean;
  resetQuery: () => void;
  loadData: () => Promise<void> | void;
  openCreateDialog: () => void;
  openImportDialog: () => void;
  handleProbeRow?: (row: DatasourceRow) => Promise<void> | void;
  handleProbeAll?: () => Promise<void> | void;
}>();

const queryModel = computed({
  get: () => props.query,
  set: (value) => Object.assign(props.query, value)
});
</script>

<template>
  <section class="module-registry-shell">
    <SchemaForm v-model="queryModel" :schema="schema">
      <template #actions>
        <el-button @click="resetQuery">重置</el-button>
        <el-button type="primary" @click="loadData">查询</el-button>
      </template>
    </SchemaForm>

    <ProTable
      title="接入台账"
      :loading="loading"
      :columns="columns"
      :data="rows"
      empty-title="当前没有接入对象"
      empty-description="可新增数据源或批量导入建立台账"
    >
      <template #toolbar>
        <el-button @click="handleProbeAll?.()">全量探测</el-button>
        <el-button @click="openImportDialog">批量导入</el-button>
        <el-button type="primary" @click="openCreateDialog">新增数据源</el-button>
      </template>
      <template #type="{ row }">
        <span>{{ formatEnumLabel(row.type) }}</span>
      </template>
      <template #usageType="{ row }">
        <span>{{ formatEnumLabel(row.usageType) }}</span>
      </template>
      <template #testStatus="{ row }">
        <BaseStatusTag :status="row.testStatus" />
      </template>
      <template #status="{ row }">
        <BaseStatusTag :status="row.status" />
      </template>
      <template #actions="{ row }">
        <el-button link type="primary" size="small" @click="handleProbeRow?.(row)">探测</el-button>
      </template>
    </ProTable>
  </section>
</template>
