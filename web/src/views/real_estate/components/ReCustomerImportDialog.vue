<script setup lang="ts">
import { computed, ref } from "vue";
import { ElMessage } from "element-plus";
import {
  batchImportOpportunities,
  type OpportunityBatchImportResponse,
  type OpportunityBatchImportRow
} from "@/api/modules/real-estate-commercial";

const props = defineProps<{
  modelValue: boolean;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", value: boolean): void;
  (e: "imported"): void;
}>();

const visible = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit("update:modelValue", v)
});

const rawText = ref("");
const skipDuplicate = ref(true);
const defaultToPool = ref(false);
const importing = ref(false);
const result = ref<OpportunityBatchImportResponse | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);

function parseNumberWanOrYuan(v?: string): number | undefined {
  if (!v) return undefined;
  const clean = v.trim();
  if (!clean) return undefined;
  const isWan = clean.includes("万");
  const num = Number(clean.replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(num) || num <= 0) return undefined;
  if (isWan || num < 10000) return Math.round(num * 10000);
  return Math.round(num);
}

const parsedRows = computed<OpportunityBatchImportRow[]>(() => {
  const lines = rawText.value
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const out: OpportunityBatchImportRow[] = [];
  for (let idx = 0; idx < lines.length; idx++) {
    const cols = lines[idx].includes("\t") ? lines[idx].split("\t") : lines[idx].split(",");
    const c = cols.map((s) => s.trim().replace(/^"|"$/g, ""));
    if (idx === 0 && (c[0]?.includes("称呼") || c[0]?.includes("姓名") || c[1]?.includes("手机"))) {
      continue;
    }
    if (!c[0]) continue;
    out.push({
      customerSalutation: c[0],
      mobile: c[1] || "",
      title: c[2] || `${c[0]}购房计划`,
      budgetMin: parseNumberWanOrYuan(c[3]),
      budgetMax: parseNumberWanOrYuan(c[4]),
      originChannel: c[5] || "自拓资源",
      purpose: c[6] || "自住改善",
      notes: c[7] || ""
    });
  }
  return out;
});

function downloadTemplate() {
  const csv = [
    "客户称呼,手机号,购房计划标题,预算下限(万),预算上限(万),来源渠道,购房用途,备注",
    "王先生,13811112201,海淀三居改善计划,950,1200,抖音线索,自住改善,关注学区与地铁",
    "赵女士,13922223302,朝阳四房置换计划,1200,1500,老带新转介,置换改善,需要先卖旧房"
  ].join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "房产老客户批量导入模板.csv";
  a.click();
  URL.revokeObjectURL(url);
}

function handleFileSelect(evt: Event) {
  const input = evt.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    rawText.value = String(reader.result || "");
    result.value = null;
  };
  reader.readAsText(file, "utf-8");
  input.value = "";
}

async function submitImport() {
  if (!parsedRows.value.length) {
    ElMessage.warning("请先上传 CSV 文件或粘贴 Excel 表格数据");
    return;
  }
  importing.value = true;
  try {
    result.value = await batchImportOpportunities({
      rows: parsedRows.value,
      skipDuplicate: skipDuplicate.value,
      defaultToPool: defaultToPool.value
    });
    ElMessage.success(
      `导入完成：成功 ${result.value.importedCount} 条，跳过撞单 ${result.value.skippedCount} 条，失败 ${result.value.failedCount} 条`
    );
    emit("imported");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "批量导入失败");
  } finally {
    importing.value = false;
  }
}
</script>

<template>
  <el-dialog v-model="visible" title="Excel / CSV 批量导入老客户" width="760px" align-center destroy-on-close>
    <div class="imp-toolbar">
      <div class="imp-left">
        <input ref="fileInputRef" type="file" accept=".csv,.txt" style="display: none" @change="handleFileSelect" />
        <el-button size="small" type="primary" plain @click="fileInputRef?.click()">选择 CSV 文件</el-button>
        <el-button size="small" @click="downloadTemplate">下载标准导入模板</el-button>
      </div>
      <div class="imp-opts">
        <el-checkbox v-model="skipDuplicate">撞单手机号自动跳过</el-checkbox>
        <el-checkbox v-model="defaultToPool">直接投入公海抢客池</el-checkbox>
      </div>
    </div>

    <el-input
      v-model="rawText"
      type="textarea"
      :rows="5"
      placeholder="可直接从 Excel 复制多行粘贴到这里，或点击上方上传 CSV。列顺序：客户称呼, 手机号, 标题, 预算下限(万), 预算上限(万), 来源渠道, 用途, 备注"
    />

    <div v-if="parsedRows.length" class="imp-preview">
      <div class="imp-preview-head">已解析 {{ parsedRows.length }} 条待导入客户（预览前 8 条）</div>
      <el-table :data="parsedRows.slice(0, 8)" size="small" border max-height="220">
        <el-table-column prop="customerSalutation" label="称呼" width="90" />
        <el-table-column prop="mobile" label="手机号" width="120" />
        <el-table-column prop="title" label="购房计划" min-width="150" />
        <el-table-column label="预算区间" width="130">
          <template #default="{ row }">
            {{ row.budgetMin ? `${(row.budgetMin / 10000).toFixed(0)}万` : "-" }} ~
            {{ row.budgetMax ? `${(row.budgetMax / 10000).toFixed(0)}万` : "-" }}
          </template>
        </el-table-column>
        <el-table-column prop="originChannel" label="来源" width="95" />
      </el-table>
    </div>

    <el-alert
      v-if="result"
      type="success"
      :closable="false"
      style="margin-top: 12px"
      :title="`导入结果：成功 ${result.importedCount} 条 / 跳过撞单 ${result.skippedCount} 条 / 失败 ${result.failedCount} 条`"
    />

    <template #footer>
      <el-button @click="visible = false">关闭</el-button>
      <el-button type="primary" :loading="importing" :disabled="!parsedRows.length" @click="submitImport">
        确认导入 {{ parsedRows.length ? `(${parsedRows.length} 条)` : "" }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.imp-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.imp-left,
.imp-opts {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.imp-preview {
  margin-top: 12px;
}

.imp-preview-head {
  font-size: 12.5px;
  font-weight: 600;
  color: #334155;
  margin-bottom: 6px;
}
</style>
