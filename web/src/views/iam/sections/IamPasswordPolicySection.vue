<script setup lang="ts">
import type { IamPasswordPolicyRow } from "@/api/modules/iam";
import BaseCard from "@/components/base/BaseCard.vue";
import BaseStatusTag from "@/components/base/BaseStatusTag.vue";
import ProTable from "@/components/pro/ProTable.vue";
import type { ProTableColumn } from "@/components/pro/ProTable.vue";

defineProps<{
  passwordPolicyColumns: ProTableColumn[];
  passwordPolicies: IamPasswordPolicyRow[];
  loading: boolean;
  canWrite: boolean;
  summarizePasswordRules: (row: IamPasswordPolicyRow) => string;
  openPasswordPolicyCreate: () => void;
  openPasswordPolicyEdit: (row: IamPasswordPolicyRow) => void;
  togglePasswordPolicy: (row: IamPasswordPolicyRow) => void;
  batchEnablePasswordPolicies: (rows: IamPasswordPolicyRow[]) => void | Promise<void>;
  batchDisablePasswordPolicies: (rows: IamPasswordPolicyRow[]) => void | Promise<void>;
}>();

function asPasswordPolicyRows(rows: object[]) {
  return rows as IamPasswordPolicyRow[];
}
</script>

<template>
  <div class="iam-full-section">
    <ProTable
      :columns="passwordPolicyColumns"
      :data="passwordPolicies"
      :loading="loading"
      selectable
      title="密码策略"
    >
      <template #toolbar>
        <el-button
          v-if="canWrite"
          v-button-permission="{ code: 'iam_password_policy:create', fallback: 'iam:password-policy:write' }"
          type="primary"
          @click="openPasswordPolicyCreate"
        >
          新增密码策略
        </el-button>
      </template>
      <template #bulkActions="{ rows }">
        <el-button
          v-if="canWrite"
          v-button-permission="{ code: 'iam_password_policy:toggle', fallback: 'iam:password-policy:write' }"
          type="primary"
          plain
          @click="batchEnablePasswordPolicies(asPasswordPolicyRows(rows))"
        >
          批量启用
        </el-button>
        <el-button
          v-if="canWrite"
          v-button-permission="{ code: 'iam_password_policy:toggle', fallback: 'iam:password-policy:write' }"
          plain
          @click="batchDisablePasswordPolicies(asPasswordPolicyRows(rows))"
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
          v-button-permission="{ code: 'iam_password_policy:edit', fallback: 'iam:password-policy:write' }"
          link
          type="primary"
          @click="openPasswordPolicyEdit(row)"
        >
          编辑
        </el-button>
        <el-button
          v-if="canWrite"
          v-button-permission="{ code: 'iam_password_policy:toggle', fallback: 'iam:password-policy:write' }"
          link
          @click="togglePasswordPolicy(row)"
        >
          {{ row.status === "ENABLED" ? "停用" : "启用" }}
        </el-button>
      </template>
    </ProTable>
  </div>
</template>
