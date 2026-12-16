<script setup lang="ts">
import type { IamLoginPolicyRow } from "@/api/modules/iam";
import BaseCard from "@/components/base/BaseCard.vue";
import BaseStatusTag from "@/components/base/BaseStatusTag.vue";
import ProTable from "@/components/pro/ProTable.vue";
import type { ProTableColumn } from "@/components/pro/ProTable.vue";

defineProps<{
  loginPolicyColumns: ProTableColumn[];
  loginPolicies: IamLoginPolicyRow[];
  loading: boolean;
  canWrite: boolean;
  summarizeLoginChannels: (row: IamLoginPolicyRow) => string;
  openLoginPolicyCreate: () => void;
  openLoginPolicyEdit: (row: IamLoginPolicyRow) => void;
  toggleLoginPolicy: (row: IamLoginPolicyRow) => void;
  batchEnableLoginPolicies: (rows: IamLoginPolicyRow[]) => void | Promise<void>;
  batchDisableLoginPolicies: (rows: IamLoginPolicyRow[]) => void | Promise<void>;
}>();

function asLoginPolicyRows(rows: object[]) {
  return rows as IamLoginPolicyRow[];
}
</script>

<template>
  <div class="iam-full-section">
    <ProTable
      :columns="loginPolicyColumns"
      :data="loginPolicies"
      :loading="loading"
      selectable
      title="登录策略"
    >
      <template #toolbar>
        <el-button
          v-if="canWrite"
          v-button-permission="{ code: 'iam_login_policy:create', fallback: 'iam:login-policy:write' }"
          type="primary"
          @click="openLoginPolicyCreate"
        >
          新增登录策略
        </el-button>
      </template>
      <template #bulkActions="{ rows }">
        <el-button
          v-if="canWrite"
          v-button-permission="{ code: 'iam_login_policy:toggle', fallback: 'iam:login-policy:write' }"
          type="primary"
          plain
          @click="batchEnableLoginPolicies(asLoginPolicyRows(rows))"
        >
          批量启用
        </el-button>
        <el-button
          v-if="canWrite"
          v-button-permission="{ code: 'iam_login_policy:toggle', fallback: 'iam:login-policy:write' }"
          plain
          @click="batchDisableLoginPolicies(asLoginPolicyRows(rows))"
        >
          批量停用
        </el-button>
      </template>
      <template #status="{ row }">
        <BaseStatusTag :status="String(row.status)" :type="row.status === 'ENABLED' ? 'success' : 'danger'" />
      </template>
      <template #actions="{ row }">
        <el-button
          v-if="canWrite"
          v-button-permission="{ code: 'iam_login_policy:edit', fallback: 'iam:login-policy:write' }"
          link
          type="primary"
          @click="openLoginPolicyEdit(row)"
        >
          编辑
        </el-button>
        <el-button
          v-if="canWrite"
          v-button-permission="{ code: 'iam_login_policy:toggle', fallback: 'iam:login-policy:write' }"
          link
          @click="toggleLoginPolicy(row)"
        >
          {{ row.status === "ENABLED" ? "停用" : "启用" }}
        </el-button>
      </template>
    </ProTable>
  </div>
</template>
