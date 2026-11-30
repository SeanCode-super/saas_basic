<script setup lang="ts">
import { ref, watch } from "vue";
import { http } from "@/api/http";
import { voucherAmount } from "@/utils/re-vouchers";

type Id = string | number;
const props = defineProps<{batch: {id: Id, legalEntityName: string, batchNo: string}}>();
type SourceLine = { id: Id; kind: string; sourceId: Id; voucher?: string; amount: number | string; currency: string };
type SourcePage = {items: SourceLine[]; nextAfterId?: Id | null};
const names: Record<string,string> = { RECEIPT:"实收", REFUND:"退款", NONCASH:"非现金结算", COMMISSION:"佣金" };
const open = ref(false);
const loading = ref(false);
const failed = ref("");
const rows = ref<SourceLine[]>([]);
const cursor = ref<Id | null>(null);
let revision = 0;

async function loadSources(more = false) {
  const current = ++revision;
  const after = more ? cursor.value : null;
  if (!more) { rows.value = []; cursor.value = null; }
  failed.value = "";
  loading.value = true;
  try {
    const response = await http.get<{data:SourcePage}>(`/real-estate/accounting/batches/${props.batch.id}/sources`, {
      params: { legal: props.batch.legalEntityName, afterId: after ?? 0 }
    });
    if (current !== revision) return;
    rows.value = more ? [...rows.value, ...response.data.data.items] : response.data.data.items;
    cursor.value = response.data.data.nextAfterId ?? null;
  } catch (error) {
    if (current === revision) failed.value = error instanceof Error ? error.message : "来源单据未能加载";
  } finally {
    if (current === revision) loading.value = false;
  }
}

watch([open, () => props.batch.id, () => props.batch.legalEntityName], () => {
  if (open.value) void loadSources();
  else { revision++; rows.value = []; cursor.value = null; failed.value = ""; }
});
</script>

<template>
  <el-button link type="primary" @click="open = true">查看来源单据</el-button>
  <el-dialog v-model="open" title="对账来源单据" width="min(760px, 92vw)" append-to-body destroy-on-close>
    <p class="voucher-description">{{ batch.legalEntityName }} · {{ batch.batchNo }}</p>
    <el-table v-loading="loading" :data="rows" :empty-text="loading ? '正在读取来源单据' : failed ? '来源单据暂未显示' : '该批次没有来源单据'">
      <el-table-column label="来源" width="110"><template #default="{row}">{{names[row.kind] || row.kind}}</template></el-table-column>
      <el-table-column prop="sourceId" label="业务单号" min-width="110" />
      <el-table-column label="凭据或关联单号" min-width="145"><template #default="{row}">{{row.voucher || "未登记"}}</template></el-table-column>
      <el-table-column label="原币金额" min-width="130"><template #default="{row}">{{voucherAmount(row.amount,row.currency)}}</template></el-table-column>
    </el-table>
    <div v-if="failed" role="alert" class="voucher-retry">{{failed}} <el-button link type="primary" @click="loadSources(rows.length > 0)">重试</el-button></div>
    <template #footer>
      <el-button v-if="cursor && !failed" :loading="loading" @click="loadSources(true)">查看更多来源</el-button>
      <el-button @click="open = false">关闭</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.voucher-description { margin: 0 0 12px; }
.voucher-retry { margin-top: 10px; color: var(--el-color-danger); }
</style>
