<script setup lang="ts">
import type { TenantRow } from "@/api/modules/tenant";
import { formatEnumLabel } from "@/utils/display-format";

defineProps<{ rows: TenantRow[] }>();
</script>

<template>
  <el-card shadow="never">
    <template #header>租户隔离策略</template>
    <el-table :data="rows" stripe>
      <el-table-column prop="tenantName" label="租户名称" min-width="180" />
      <el-table-column prop="tenantCode" label="租户编码" width="150" />
      <el-table-column label="数据隔离模式" min-width="160">
        <template #default="{ row }">
          <el-tag size="small" effect="plain">{{ formatEnumLabel(row.isolationMode) }}</el-tag>
        </template>
      </el-table-column>
    </el-table>
  </el-card>
</template>
