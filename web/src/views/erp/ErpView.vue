<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "@/stores/modules/auth";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  CircleCheck,
  DocumentAdd,
  Download,
  Plus,
  RefreshRight,
  Search,
  WarningFilled
} from "@element-plus/icons-vue";
import ControlSurface from "@/components/platform/ControlSurface.vue";
import ErpPurchaseEditor from "./ErpPurchaseEditor.vue";
import ExportDialog from "@/components/platform/ExportDialog.vue";
import ModuleWorkbench from "@/components/platform/ModuleWorkbench.vue";
import WorkspacePanel from "@/components/platform/WorkspacePanel.vue";
import ProTable, { type ProTableColumn } from "@/components/pro/ProTable.vue";
import type { DimensionAxisConfig } from "@/utils/dimension-slice";
import { formatDateTime, formatEnumLabel } from "@/utils/display-format";
import {
  deleteErpProduct,
  fetchErpInventory,
  fetchErpInventoryRecords,
  fetchErpProducts,
  fetchErpPurchaseOrders,
  saveErpProduct,
  stockInPurchaseOrder
} from "@/api/modules/erp";
import type {
  ErpInventoryRecordRow,
  ErpInventoryRow,
  ErpProductRow,
  ErpPurchaseOrderRow
} from "@/api/modules/erp";

type ErpSectionKey = "inventory" | "products" | "purchase" | "records";

const erpSectionItems: Array<{ key: ErpSectionKey; label: string; description: string }> = [
  { key: "inventory", label: "实时库存台账", description: "多仓实时可用库存、安全预警线与资产估值监控。" },
  { key: "products", label: "物料商品档案", description: "统一维护商品物料编码、分类规格与采销指导价。" },
  { key: "purchase", label: "采购订单履约", description: "采购订单下单、在途履约与一键入库核销台账。" },
  { key: "records", label: "出入库流水台账", description: "采购入库、销售出库及调拨操作全链路审计流水。" }
];

const route = useRoute();
const router = useRouter();

function parseErpTabToken(raw: unknown): ErpSectionKey | null {
  const value = String(raw || "").trim().toLowerCase();
  if (value === "product" || value === "products") return "products";
  if (value === "purchase" || value === "purchases") return "purchase";
  if (value === "record" || value === "records") return "records";
  if (value === "inventory") return "inventory";
  return null;
}

function resolveCurrentErpTab(): ErpSectionKey {
  const paramTab = Array.isArray(route.params.tab) ? route.params.tab[0] : route.params.tab;
  const fromParam = parseErpTabToken(paramTab);
  if (fromParam) return fromParam;

  const sectionParam = Array.isArray(route.params.section) ? route.params.section[0] : route.params.section;
  const fromSection = parseErpTabToken(sectionParam);
  if (fromSection) return fromSection;

  const pathSeg = route.path.replace(/^\/erp\/?/, "").split("/")[0];
  const fromPath = parseErpTabToken(pathSeg);
  if (fromPath) return fromPath;

  const fromQuery = parseErpTabToken(route.query.tab);
  if (fromQuery) return fromQuery;

  return "inventory";
}

const activeTab = ref<ErpSectionKey>(resolveCurrentErpTab());
const loading = ref(false);
const erpExportVisible = ref(false);

watch(
  () => route.fullPath,
  () => {
    const resolved = resolveCurrentErpTab();
    if (resolved !== activeTab.value) {
      activeTab.value = resolved;
    }
  },
  { immediate: true }
);

const activeSectionMeta = computed(
  () => erpSectionItems.find((item) => item.key === activeTab.value) ?? erpSectionItems[0]
);

const erpExportSource = computed(() => {
  if (activeTab.value === "products") return "erp_product";
  if (activeTab.value === "purchase") return "erp_purchase_order";
  return "erp_inventory";
});

const erpExportTitle = computed(() => {
  if (activeTab.value === "products") return "ERP 商品物料档案导出";
  if (activeTab.value === "purchase") return "ERP 采购订单履约台账导出";
  if (activeTab.value === "records") return "ERP 出入库台账流水导出";
  return "ERP 实时仓库库存明细导出";
});

// 1. Products
const products = ref<ErpProductRow[]>([]);
const productSearch = ref("");
const productDialogVisible = ref(false);
const productForm = reactive({
  id: undefined as number | undefined,
  productCode: "",
  productName: "",
  category: "IT设施",
  specification: "",
  unit: "台",
  purchasePrice: 0,
  salePrice: 0,
  minStock: 10,
  status: "ENABLED",
  remark: ""
});

// 2. Inventory
const inventory = ref<ErpInventoryRow[]>([]);
const inventorySearch = ref("");

// 3. Purchase Orders
const purchaseOrders = ref<ErpPurchaseOrderRow[]>([]);
const purchaseDialogVisible = ref(false);
const authStore = useAuthStore();
const editingOrder = ref<ErpPurchaseOrderRow>();
const receivingId = ref<number>();

// 4. Inventory Records
const records = ref<ErpInventoryRecordRow[]>([]);

const erpRecordAdHocRows = computed(() =>
  activeTab.value === "records" ? (records.value as unknown as Array<Record<string, unknown>>) : []
);

const filteredProducts = computed(() => {
  if (!productSearch.value.trim()) return products.value;
  const kw = productSearch.value.toLowerCase();
  return products.value.filter(
    (p) =>
      p.productCode.toLowerCase().includes(kw) ||
      p.productName.toLowerCase().includes(kw) ||
      p.category.toLowerCase().includes(kw)
  );
});

const filteredInventory = computed(() => {
  if (!inventorySearch.value.trim()) return inventory.value;
  const kw = inventorySearch.value.toLowerCase();
  return inventory.value.filter(
    (i) =>
      i.productCode.toLowerCase().includes(kw) ||
      i.productName.toLowerCase().includes(kw) ||
      (i.warehouseName ?? "").toLowerCase().includes(kw)
  );
});

const lowStockCount = computed(
  () => inventory.value.filter((item) => item.isLowStock).length
);

const pendingPurchaseCount = computed(
  () => purchaseOrders.value.filter((item) => item.status === "PENDING").length
);

const inventoryTotalValue = computed(() =>
  inventory.value.reduce((acc, item) => acc + Number(item.totalValue || 0), 0)
);

const erpSummary = computed(() => [
  { label: "实时在库物料", value: inventory.value.length },
  { label: "低库存预警项", value: lowStockCount.value },
  { label: "待入库采购单", value: pendingPurchaseCount.value },
  { label: "实时库存总估值", value: `¥ ${inventoryTotalValue.value.toLocaleString()}` }
]);

// Columns & Slice Dimensions
const inventoryColumns: ProTableColumn[] = [
  { prop: "productCode", label: "编码", width: 100 },
  { prop: "productName", label: "物料名称", minWidth: 136, slot: "productName" },
  { prop: "warehouseName", label: "仓库", width: 110 },
  { prop: "stockQuantity", label: "总在库", width: 84, align: "center", numeric: true, slot: "stockQuantity" },
  { prop: "lockedQuantity", label: "锁定", width: 68, align: "center", numeric: true },
  { prop: "availableQuantity", label: "可用", width: 72, align: "center", numeric: true, slot: "availableQuantity" },
  { prop: "health", label: "健康度", width: 96, align: "center", slot: "health" },
  { prop: "totalValue", label: "库存估值", width: 102, numeric: true, slot: "totalValue" }
];

const inventoryDimensions: DimensionAxisConfig[] = [
  { key: "warehouseName", label: "所属仓库" },
  {
    key: "healthStatus",
    label: "库存健康度",
    accessor: (row) => (row.isLowStock ? "LOW" : "OK"),
    options: [
      { label: "低于预警线", value: "LOW" },
      { label: "库存充足", value: "OK" }
    ]
  }
];

const productColumns: ProTableColumn[] = [
  { prop: "productCode", label: "编码", width: 102 },
  { prop: "productName", label: "物料名称", minWidth: 126 },
  { prop: "category", label: "分类", width: 88, slot: "category" },
  { prop: "specification", label: "规格型号", minWidth: 108 },
  { prop: "unit", label: "单位", width: 56, align: "center" },
  { prop: "purchasePrice", label: "采购价", width: 112, numeric: true, slot: "purchasePrice" },
  { prop: "salePrice", label: "指导价", width: 112, numeric: true, slot: "salePrice" },
  { prop: "minStock", label: "预警值", width: 70, align: "center", numeric: true },
  { prop: "actions", label: "操作", width: 108, align: "center", slot: "actions" }
];

const productDimensions: DimensionAxisConfig[] = [
  {
    key: "category",
    label: "物料分类",
    accessor: (row) => formatEnumLabel(row.category)
  },
  { key: "unit", label: "计量单位" }
];

const purchaseColumns: ProTableColumn[] = [
  { prop: "orderNo", label: "采购单号", width: 118 },
  { prop: "supplierName", label: "供货单位", minWidth: 116 },
  { prop: "warehouseName", label: "收货仓库", width: 96, slot: "warehouseName" },
  { prop: "totalAmount", label: "订单金额", width: 100, numeric: true, slot: "totalAmount" },
  { prop: "status", label: "状态", width: 82, align: "center", slot: "status" },
  { prop: "remark", label: "说明", minWidth: 96 },
  { prop: "createdAt", label: "制单时间", width: 116, slot: "createdAt" },
  { prop: "actions", label: "操作", width: 122, align: "center", slot: "actions" }
];

const purchaseDimensions: DimensionAxisConfig[] = [
  {
    key: "status",
    label: "履约状态",
    options: [
      { label: "待入库验收", value: "PENDING" },
      { label: "已入库完成", value: "IN_STORAGE" }
    ]
  },
  { key: "supplierName", label: "供货单位" }
];

const recordColumns: ProTableColumn[] = [
  { prop: "recordNo", label: "流水单号", width: 110 },
  { prop: "recordType", label: "业务类型", width: 84, align: "center", slot: "recordType" },
  { prop: "productName", label: "物料名称", minWidth: 108 },
  { prop: "warehouseName", label: "仓库", width: 94 },
  { prop: "beforeQuantity", label: "变动前", width: 64, align: "center", numeric: true },
  { prop: "changeQuantity", label: "变动量", width: 68, align: "center", numeric: true, slot: "changeQuantity" },
  { prop: "afterQuantity", label: "变动后", width: 64, align: "center", numeric: true },
  { prop: "operatorName", label: "操作人", width: 76 },
  { prop: "remark", label: "备注", minWidth: 92 },
  { prop: "createdAt", label: "记录时间", width: 116, slot: "createdAt" }
];

const movementLabels: Record<string, string> = {
  PURCHASE_IN: "采购入库", SALE_OUT: "销售出库", MANUAL_IN: "手工入库", MANUAL_OUT: "手工出库",
  STOCK_CHECK: "库存盘点", TRANSFER: "库存调拨", ADJUST: "库存调整"
};

const recordDimensions: DimensionAxisConfig[] = [
  {
    key: "recordType",
    label: "业务类型",
    options: Object.entries(movementLabels).map(([value, label]) => ({ label, value }))
  },
  { key: "warehouseName", label: "执行仓库" }
];

function getErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === "object" && "message" in err && typeof (err as { message?: unknown }).message === "string") {
    return (err as { message: string }).message || fallback;
  }
  return fallback;
}

async function loadAll() {
  loading.value = true;
  try {
    const [prods, invs, pos, recs] = await Promise.all([
      fetchErpProducts(),
      fetchErpInventory(),
      fetchErpPurchaseOrders(),
      fetchErpInventoryRecords()
    ]);
    products.value = prods;
    inventory.value = invs;
    purchaseOrders.value = pos;
    records.value = recs;
  } catch (err: unknown) {
    ElMessage.error(getErrorMessage(err, "加载 ERP 数据失败"));
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void loadAll();
});

function formatErpMoney(val?: number | null): string {
  return `¥ ${Number(val ?? 0).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function openAddProductDialog() {
  productForm.id = undefined;
  productForm.productCode = `PRD-${Date.now().toString(36).toUpperCase()}`;
  productForm.productName = "";
  productForm.category = "IT设施";
  productForm.specification = "标准工业级规格";
  productForm.unit = "台";
  productForm.purchasePrice = 1200;
  productForm.salePrice = 1800;
  productForm.minStock = 10;
  productForm.status = "ENABLED";
  productForm.remark = "新增供应链物料";
  productDialogVisible.value = true;
}

function openEditProductDialog(row: ErpProductRow) {
  productForm.id = row.id;
  productForm.productCode = row.productCode;
  productForm.productName = row.productName;
  productForm.category = row.category || "IT设施";
  productForm.specification = row.specification || "";
  productForm.unit = row.unit || "台";
  productForm.purchasePrice = Number(row.purchasePrice ?? 0);
  productForm.salePrice = Number(row.salePrice ?? 0);
  productForm.minStock = Number(row.minStock ?? 10);
  productForm.status = row.status || "ENABLED";
  productForm.remark = row.remark || "";
  productDialogVisible.value = true;
}

async function handleSaveProduct() {
  if (!productForm.productCode || !productForm.productName) {
    ElMessage.warning("请填写物料编码与名称");
    return;
  }
  try {
    await saveErpProduct(productForm);
    ElMessage.success(productForm.id ? "物料商品档案已更新" : "物料商品已成功录入，并完成库存初始化！");
    productDialogVisible.value = false;
    await loadAll();
  } catch (err: unknown) {
    ElMessage.error(getErrorMessage(err, "保存物料失败"));
  }
}

async function handleDeleteProduct(id: number) {
  try {
    await ElMessageBox.confirm("确定删除该物料档案吗？", "删除确认", { type: "warning" });
    await deleteErpProduct(id);
    ElMessage.success("物料已安全删除");
    await loadAll();
  } catch (err: unknown) {
    if (err !== "cancel" && err !== "close") {
      ElMessage.error(getErrorMessage(err, "删除物料失败"));
    }
  }
}

function openPurchaseEditor(order?: ErpPurchaseOrderRow) {
  editingOrder.value = order;
  purchaseDialogVisible.value = true;
}

async function handleStockIn(order: ErpPurchaseOrderRow) {
  if (receivingId.value != null) return;
  receivingId.value = order.id;
  try {
    await ElMessageBox.confirm(
      `将采购单 ${order.orderNo} 的 ${order.items.length} 行物料计入「${order.warehouseName}」？`,
      "入库核销确认",
      { type: "info" }
    );
    await stockInPurchaseOrder(order.id);
    ElMessage.success("采购订单入库成功！已自动更新库存并生成台账流水。");
    await loadAll();
  } catch (err: unknown) {
    if (err !== "cancel" && err !== "close") {
      ElMessage.error(getErrorMessage(err, "入库核销失败"));
    }
  } finally {
    receivingId.value = undefined;
  }
}
</script>

<template>
  <div class="erp-container">
    <ModuleWorkbench
      eyebrow="ERP"
      :title="activeSectionMeta.label"
      :description="activeSectionMeta.description"
      :summary="erpSummary"
    >
      <template #actions>
        <el-button v-if="activeTab !== 'records'" @click="router.push('/erp/records')">出入库流水</el-button>
        <el-button v-else @click="router.push('/erp/inventory')">返回实时库存</el-button>
        <el-button :icon="Download" @click="erpExportVisible = true">安全导出</el-button>
        <el-button :icon="RefreshRight" :loading="loading" @click="loadAll">刷新</el-button>
        <el-button
          v-if="activeTab === 'products'"
          type="primary"
          :icon="Plus"
          @click="openAddProductDialog"
        >
          新增物料
        </el-button>
        <el-button
          v-else-if="activeTab === 'purchase'"
          type="primary"
          :icon="DocumentAdd"
          @click="openPurchaseEditor()"
        >
          新建采购单
        </el-button>
      </template>

      <!-- 1. 实时多仓库存看板 -->
      <ProTable
        v-if="activeTab === 'inventory'"
        title="多仓实时库存明细"
        row-key="id"
        :columns="inventoryColumns"
        :data="filteredInventory"
        :loading="loading"
        :exportable="false"
        :dimensions="inventoryDimensions"
        dimension-storage-key="erp-inventory"
        empty-title="暂无库存记录"
        empty-description="请调整筛选条件或关键词。"
      >
        <template #search>
          <el-input
            v-model="inventorySearch"
            placeholder="搜索物料编码、名称、仓库..."
            :prefix-icon="Search"
            clearable
            style="width: 280px;"
          />
        </template>
        <template #productName="{ row }">
          <strong>{{ row.productName }}</strong>
          <div class="text-muted">{{ row.specification }}</div>
        </template>
        <template #stockQuantity="{ row }">
          <span class="stock-badge">{{ row.stockQuantity }} {{ row.unit }}</span>
        </template>
        <template #availableQuantity="{ row }">
          <strong class="text-success">{{ row.availableQuantity }}</strong>
        </template>
        <template #health="{ row }">
          <el-tag v-if="row.isLowStock" type="danger" size="small" :icon="WarningFilled">
            低于预警 ({{ row.minStock }})
          </el-tag>
          <el-tag v-else type="success" size="small" :icon="CircleCheck">充足</el-tag>
        </template>
        <template #totalValue="{ row }">
          <span class="money-nowrap">{{ formatErpMoney(row.totalValue) }}</span>
        </template>
      </ProTable>

      <!-- 2. 商品物料档案 -->
      <ProTable
        v-else-if="activeTab === 'products'"
        title="物料商品主档案"
        row-key="id"
        :columns="productColumns"
        :data="filteredProducts"
        :loading="loading"
        :exportable="false"
        :dimensions="productDimensions"
        dimension-storage-key="erp-products"
      >
        <template #search>
          <el-input
            v-model="productSearch"
            placeholder="搜索物料编码、名称、分类..."
            :prefix-icon="Search"
            clearable
            style="width: 280px;"
          />
        </template>
        <template #category="{ row }">
          <span>{{ formatEnumLabel(row.category) }}</span>
        </template>
        <template #purchasePrice="{ row }"><span class="money-nowrap">{{ formatErpMoney(row.purchasePrice) }}</span></template>
        <template #salePrice="{ row }"><span class="money-nowrap">{{ formatErpMoney(row.salePrice) }}</span></template>
        <template #actions="{ row }">
          <el-button link type="primary" size="small" @click="openEditProductDialog(row)">编辑</el-button>
          <el-button link type="danger" size="small" @click="handleDeleteProduct(row.id)">删除</el-button>
        </template>
      </ProTable>

      <!-- 3. 采购履约管理 -->
      <ProTable
        v-else-if="activeTab === 'purchase'"
        title="采购订单履约台账"
        row-key="id"
        :columns="purchaseColumns"
        :data="purchaseOrders"
        :loading="loading"
        :exportable="false"
        :dimensions="purchaseDimensions"
        dimension-storage-key="erp-purchase"
      >
        <template #warehouseName="{ row }">{{ row.warehouseName || "-" }}</template>
        <template #totalAmount="{ row }"><span class="money-nowrap">{{ formatErpMoney(row.totalAmount) }}</span></template>
        <template #status="{ row }">
          <el-tag v-if="row.status === 'IN_STORAGE'" size="small" type="success">已入库</el-tag>
          <el-tag v-else-if="row.status === 'PENDING' && (!row.warehouseId || !row.items.length)" size="small" type="warning">待核对</el-tag>
          <el-tag v-else-if="row.status === 'PENDING'" size="small" type="info">待入库</el-tag>
          <el-tag v-else size="small" type="info">{{ formatEnumLabel(row.status) }}</el-tag>
        </template>
        <template #createdAt="{ row }">{{ formatDateTime(row.createdAt, false) }}</template>
        <template #actions="{ row }">
          <el-button link type="primary" size="small" @click="openPurchaseEditor(row)">
            {{ row.status === 'PENDING' && (!row.warehouseId || !row.items.length) && authStore.hasPermission('erp:purchase:confirm') ? '核对' : '明细' }}
          </el-button>
          <el-button v-if="row.status === 'PENDING' && row.warehouseId && row.items.length" link type="success" size="small"
            :loading="receivingId === row.id" @click="handleStockIn(row)">入库</el-button>
        </template>
      </ProTable>

      <!-- 4. 出入库台账审计 -->
      <ProTable
        v-else
        title="出入库流水审计台账"
        row-key="id"
        :columns="recordColumns"
        :data="records"
        :loading="loading"
        :exportable="false"
        :dimensions="recordDimensions"
        dimension-storage-key="erp-records"
      >
        <template #recordType="{ row }">
          <el-tag size="small">{{ movementLabels[row.recordType] ?? row.recordType }}</el-tag>
        </template>
        <template #changeQuantity="{ row }">
          <strong :class="row.changeQuantity > 0 ? 'text-success' : 'text-danger'">
            {{ row.changeQuantity > 0 ? `+${row.changeQuantity}` : row.changeQuantity }}
          </strong>
        </template>
        <template #createdAt="{ row }">{{ formatDateTime(row.createdAt, false) }}</template>
      </ProTable>
    </ModuleWorkbench>

    <!-- 新建/编辑物料 WorkspacePanel -->
    <WorkspacePanel v-model="productDialogVisible" :title="productForm.id ? '编辑物料商品档案' : '录入物料商品档案'" width="600px">
      <el-form label-position="top">
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="物料编码" required>
              <el-input v-model="productForm.productCode" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="物料名称" required>
              <el-input v-model="productForm.productName" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="物料分类">
              <el-input v-model="productForm.category" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="计量单位">
              <el-input v-model="productForm.unit" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="规格型号说明">
          <el-input v-model="productForm.specification" />
        </el-form-item>
        <el-row :gutter="12">
          <el-col :span="8">
            <el-form-item label="采购指导价">
              <el-input-number v-model="productForm.purchasePrice" :min="0" :precision="2" style="width: 100%;" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="销售指导价">
              <el-input-number v-model="productForm.salePrice" :min="0" :precision="2" style="width: 100%;" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="安全预警值">
              <el-input-number v-model="productForm.minStock" :min="1" style="width: 100%;" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="备注说明">
          <el-input v-model="productForm.remark" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="productDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSaveProduct">确认录入</el-button>
      </template>
    </WorkspacePanel>

    <ErpPurchaseEditor v-if="purchaseDialogVisible" v-model="purchaseDialogVisible"
      :order="editingOrder" :products="products" @saved="loadAll" />

    <ExportDialog
      v-model:visible="erpExportVisible"
      :source-code="activeTab === 'records' ? '' : erpExportSource"
      :default-title="erpExportTitle"
      :ad-hoc-rows="erpRecordAdHocRows"
    />
  </div>
</template>

<style scoped>
.erp-container {
  padding: 0 0 28px;
  background: transparent;
  box-sizing: border-box;
}

.money-nowrap {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.stock-badge {
  font-family: var(--sb-font-mono);
  font-variant-numeric: tabular-nums;
  font-weight: 700;
}

.text-muted {
  font-size: 12px;
  color: var(--sb-text-muted);
}

.text-success {
  color: var(--sb-success-color);
}

.text-danger {
  color: var(--sb-danger-color);
}
</style>
