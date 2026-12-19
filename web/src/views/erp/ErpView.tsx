import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Download, PackageCheck, Plus, Trash2 } from "lucide-react";
import {
  createErpOption,
  createErpPurchaseOrder,
  deleteErpProduct,
  fetchErpInventory,
  fetchErpInventoryRecords,
  fetchErpOptions,
  fetchErpProducts,
  fetchErpPurchaseOrders,
  saveErpProduct,
  stockInPurchaseOrder,
  type ErpInventoryRecordRow,
  type ErpInventoryRow,
  type ErpProductRow,
  type ErpPurchaseOrderRow
} from "@saas-basics/core-sdk/api/erp";
import { ExportDialog } from "@/components/platform/ExportDialog";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { formatDateTime } from "@saas-basics/shared-domain";
import {
  Button,
  ControlSurface,
  Input,
  KpiStrip,
  ModalDialog,
  ProDataTable,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";

type ErpTab = "inventory" | "products" | "purchase" | "records";

const ERP_CATEGORY_LABEL: Record<string, string> = {
  OFFICE: "办公用品",
  HARDWARE: "智能硬件",
  DEVICE: "硬件设备",
  ELECTRONICS: "电子设备",
  INDUSTRIAL: "工业控制",
  SENSOR: "传感设备",
  MATERIAL: "生产物料",
  RAW_MATERIAL: "原材料",
  CONSUMABLE: "耗材配件",
  SOFTWARE: "软件许可",
  OTHER: "其他品类"
};

const ERP_PO_STATUS_LABEL: Record<string, string> = {
  PENDING: "待入库",
  IN_STORAGE: "已入库",
  CANCELLED: "已取消"
};

const ERP_RECORD_TYPE_LABEL: Record<string, string> = {
  PURCHASE_IN: "采购入库",
  SALE_OUT: "销售出库",
  STOCK_IN: "其他入库",
  STOCK_OUT: "其他出库",
  MANUAL_IN: "手工入库",
  MANUAL_OUT: "手工出库",
  STOCK_CHECK: "盘点核对",
  RETURN_IN: "退货入库",
  ADJUST: "盘点调整"
};

function labelErpEnum(map: Record<string, string>, raw?: string | null): string {
  if (!raw) return "-";
  const key = raw.trim().toUpperCase();
  return map[key] || raw;
}

export default function ErpView() {
  const qc = useQueryClient();
  const canWrite = useAuthStore((s) => s.hasPermission("erp:purchase:confirm"));
  const canCreateSupplier = useAuthStore((s) => s.hasPermission("erp:supplier:create"));
  const canCreateWarehouse = useAuthStore((s) => s.hasPermission("erp:warehouse:create"));
  const [tab, setTab] = useState<ErpTab>("inventory");

  const [prodModal, setProdModal] = useState(false);
  const [prodForm, setProdForm] = useState({
    productCode: "",
    productName: "",
    category: "硬件设备",
    specification: "标准件",
    unit: "台",
    purchasePrice: 1000,
    salePrice: 1500,
    minStock: 10,
    status: "ENABLED"
  });

  const [poModal, setPoModal] = useState(false);
  const [poForm, setPoForm] = useState({ supplierId: 0, warehouseId: 0, productId: 0, quantity: 10, unitPrice: 1000, remark: "" });
  const [exportOpen, setExportOpen] = useState(false);
  const [optionModal, setOptionModal] = useState<"suppliers" | "warehouses" | null>(null);
  const [optionForm, setOptionForm] = useState({ code: "", name: "" });

  const createOptionMut = useMutation({
    mutationFn: () => {
      if (!optionModal) throw new Error("未选择基础档案类型");
      return createErpOption(optionModal, optionForm.code.trim(), optionForm.name.trim());
    },
    onSuccess: () => {
      toast.success(optionModal === "suppliers" ? "供应商档案已新增" : "仓库档案已新增");
      setOptionModal(null);
      setOptionForm({ code: "", name: "" });
      invalidateErp();
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "新增基础档案失败"))
  });

  const invQ = useQuery({ queryKey: ["erp", "inventory"], queryFn: fetchErpInventory });
  const productsQ = useQuery({ queryKey: ["erp", "products"], queryFn: fetchErpProducts });
  const poQ = useQuery({ queryKey: ["erp", "purchase-orders"], queryFn: fetchErpPurchaseOrders });
  const recordsQ = useQuery({ queryKey: ["erp", "records"], queryFn: fetchErpInventoryRecords, enabled: tab === "records" });
  const suppliersQ = useQuery({ queryKey: ["erp", "suppliers"], queryFn: () => fetchErpOptions("suppliers") });
  const warehousesQ = useQuery({ queryKey: ["erp", "warehouses"], queryFn: () => fetchErpOptions("warehouses") });

  const invalidateErp = () => void qc.invalidateQueries({ queryKey: ["erp"] });

  const saveProdMut = useMutation({
    mutationFn: () => saveErpProduct(prodForm),
    onSuccess: () => {
      toast.success("SKU 商品档案已保存");
      setProdModal(false);
      invalidateErp();
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存商品失败"))
  });

  const createPoMut = useMutation({
    mutationFn: () =>
      createErpPurchaseOrder({
        supplierId: poForm.supplierId || suppliersQ.data?.[0]?.id || 1,
        warehouseId: poForm.warehouseId || warehousesQ.data?.[0]?.id || 1,
        remark: poForm.remark,
        items: [
          {
            productId: poForm.productId || productsQ.data?.[0]?.id || 1,
            quantity: poForm.quantity,
            unitPrice: poForm.unitPrice
          }
        ]
      }),
    onSuccess: () => {
      toast.success("采购单已创建");
      setPoModal(false);
      invalidateErp();
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "创建采购单失败"))
  });

  const stockInMut = useMutation({
    mutationFn: (id: number) => stockInPurchaseOrder(id),
    onSuccess: () => {
      toast.success("采购单已完成入库并更新实时库存");
      invalidateErp();
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "入库失败"))
  });

  const inv = invQ.data ?? [];
  const lowStockCount = inv.filter((i) => i.isLowStock).length;
  const totalInvVal = inv.reduce((sum, i) => sum + Number(i.totalValue ?? 0), 0);

  const invCols: ColumnDef<ErpInventoryRow, unknown>[] = [
    {
      accessorKey: "productName",
      header: "商品名称 / SKU",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.productName}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.productCode} · {row.original.specification}</div>
        </div>
      )
    },
    { accessorKey: "warehouseName", header: "仓库", size: 120 },
    {
      accessorKey: "availableQuantity",
      header: "可用 / 在库",
      size: 120,
      meta: { align: "right" },
      cell: ({ row }) => (
        <span className="tabular-nums font-medium">
          {row.original.availableQuantity} / {row.original.stockQuantity} {row.original.unit}
        </span>
      )
    },
    {
      accessorKey: "isLowStock",
      header: "预警",
      size: 92,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.isLowStock ? "danger" : "success"} dot>
          {row.original.isLowStock ? "低库存" : "充足"}
        </StatusBadge>
      )
    },
    { accessorKey: "totalValue", header: "库存货值", size: 118, meta: { align: "right" }, cell: ({ row }) => <span className="tabular-nums">¥{Number(row.original.totalValue ?? 0).toLocaleString()}</span> }
  ];

  const prodCols: ColumnDef<ErpProductRow, unknown>[] = [
    {
      accessorKey: "productName",
      header: "商品名称 / 编码",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.productName}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.productCode}</div>
        </div>
      )
    },
    {
      accessorKey: "category",
      header: "分类",
      size: 108,
      cell: ({ row }) => (
        <StatusBadge tone="neutral">{labelErpEnum(ERP_CATEGORY_LABEL, row.original.category)}</StatusBadge>
      )
    },
    { accessorKey: "purchasePrice", header: "采购价", size: 100, meta: { align: "right" }, cell: ({ row }) => `¥${Number(row.original.purchasePrice ?? 0).toFixed(2)}` },
    { accessorKey: "salePrice", header: "销售价", size: 100, meta: { align: "right" }, cell: ({ row }) => `¥${Number(row.original.salePrice ?? 0).toFixed(2)}` },
    {
      id: "ops",
      header: "操作",
      size: 74,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <Button
            variant="ghost"
            size="iconSm"
            title="删除商品"
            aria-label="删除商品"
            onClick={() =>
              void deleteErpProduct(row.original.id).then(() => {
                toast.success("商品已删除");
                invalidateErp();
              })
            }
          >
            <Trash2 className="h-3.5 w-3.5 text-danger" />
          </Button>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const poCols: ColumnDef<ErpPurchaseOrderRow, unknown>[] = [
    { accessorKey: "orderNo", header: "采购单号", cell: ({ row }) => <span className="font-mono text-xs font-medium">{row.original.orderNo}</span> },
    { accessorKey: "supplierName", header: "供应商" },
    { accessorKey: "warehouseName", header: "目标仓库", size: 120 },
    { accessorKey: "totalAmount", header: "采购总额", size: 118, meta: { align: "right" }, cell: ({ row }) => <span className="tabular-nums font-medium">¥{Number(row.original.totalAmount ?? 0).toLocaleString()}</span> },
    {
      accessorKey: "status",
      header: "状态",
      size: 108,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.status === "IN_STORAGE" ? "success" : "warning"}>
          {labelErpEnum(ERP_PO_STATUS_LABEL, row.original.status)}
        </StatusBadge>
      )
    },
    {
      id: "ops",
      header: "入库",
      size: 108,
      meta: { align: "right" },
      cell: ({ row }) =>
        row.original.status === "PENDING" ? (
          canWrite ? (
            <Button variant="soft" size="xs" loading={stockInMut.isPending} onClick={() => stockInMut.mutate(row.original.id)}>
              <PackageCheck className="h-3.5 w-3.5" />
              确认入库
            </Button>
          ) : (
            <span className="text-xs text-fg-muted">待入库</span>
          )
        ) : (
          <span className="text-xs text-fg-muted">已入库</span>
        )
    }
  ];

  const recCols: ColumnDef<ErpInventoryRecordRow, unknown>[] = [
    { accessorKey: "recordNo", header: "流水号", cell: ({ row }) => <span className="font-mono text-xs">{row.original.recordNo}</span> },
    {
      accessorKey: "recordType",
      header: "类型",
      size: 112,
      cell: ({ row }) => (
        <StatusBadge tone="primary">{labelErpEnum(ERP_RECORD_TYPE_LABEL, row.original.recordType)}</StatusBadge>
      )
    },
    { accessorKey: "productName", header: "商品" },
    { accessorKey: "changeQuantity", header: "变动量", size: 92, meta: { align: "right" } },
    { accessorKey: "createdAt", header: "时间", size: 155, cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{formatDateTime(row.original.createdAt)}</span> }
  ];

  return (
    <ControlSurface
      title="进销存与供应链管理 (ERP)"
      actions={
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: "inventory", label: "实时库存台账" },
            { value: "products", label: "SKU 商品档案" },
            { value: "purchase", label: "采购入库单" },
            { value: "records", label: "出入库流水" }
          ]}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <KpiStrip
          columns={4}
          items={[
            { label: "SKU 商品总数", value: productsQ.data?.length ?? 0, tone: "brand" },
            { label: "库存总货值", value: `¥${totalInvVal.toLocaleString()}`, tone: "success" },
            { label: "低库存预警数", value: lowStockCount, tone: lowStockCount > 0 ? "danger" : "success" },
            { label: "采购单总数", value: poQ.data?.length ?? 0 }
          ]}
        />

        {tab === "inventory" && (
          <SurfaceCard>
            <ProDataTable
              tableId="erp-inventory"
              data={inv}
              columns={invCols}
              loading={invQ.isLoading}
              searchPlaceholder="搜索商品名称、编码或仓库..."
              toolbarRight={
                <>
                  {canCreateWarehouse && (
                    <Button variant="outline" size="xs" onClick={() => setOptionModal("warehouses")}>
                      <Plus className="h-3.5 w-3.5" />
                      新增仓库
                    </Button>
                  )}
                  {canCreateSupplier && (
                    <Button variant="outline" size="xs" onClick={() => setOptionModal("suppliers")}>
                      <Plus className="h-3.5 w-3.5" />
                      新增供应商
                    </Button>
                  )}
                  <Button variant="outline" size="xs" onClick={() => setExportOpen(true)}>
                    <Download className="h-3.5 w-3.5" />
                    安全导出
                  </Button>
                </>
              }
            />
          </SurfaceCard>
        )}

        {tab === "products" && (
          <SurfaceCard>
            <ProDataTable
              tableId="erp-products"
              data={productsQ.data ?? []}
              columns={prodCols}
              loading={productsQ.isLoading}
              toolbarRight={
                canWrite ? (
                  <Button variant="primary" size="xs" onClick={() => setProdModal(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    新增 SKU 商品
                  </Button>
                ) : undefined
              }
            />
          </SurfaceCard>
        )}

        {tab === "purchase" && (
          <SurfaceCard>
            <ProDataTable
              tableId="erp-purchase-orders"
              data={poQ.data ?? []}
              columns={poCols}
              loading={poQ.isLoading}
              toolbarRight={
                canWrite ? (
                  <Button variant="primary" size="xs" onClick={() => setPoModal(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    新建采购单
                  </Button>
                ) : undefined
              }
            />
          </SurfaceCard>
        )}

        {tab === "records" && (
          <SurfaceCard>
            <ProDataTable tableId="erp-records" data={recordsQ.data ?? []} columns={recCols} loading={recordsQ.isLoading} />
          </SurfaceCard>
        )}
      </div>

      <ModalDialog open={prodModal} onOpenChange={setProdModal} title="新增 SKU 商品" footer={<><Button variant="outline" onClick={() => setProdModal(false)}>取消</Button><Button variant="primary" loading={saveProdMut.isPending} onClick={() => saveProdMut.mutate()}>保存</Button></>}>
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Input value={prodForm.productCode} onChange={(e) => setProdForm({ ...prodForm, productCode: e.target.value })} placeholder="SKU 编码" />
            <Input value={prodForm.productName} onChange={(e) => setProdForm({ ...prodForm, productName: e.target.value })} placeholder="商品名称" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input type="number" value={prodForm.purchasePrice} onChange={(e) => setProdForm({ ...prodForm, purchasePrice: Number(e.target.value) || 0 })} placeholder="采购价" />
            <Input type="number" value={prodForm.salePrice} onChange={(e) => setProdForm({ ...prodForm, salePrice: Number(e.target.value) || 0 })} placeholder="销售价" />
          </div>
        </div>
      </ModalDialog>

      <ModalDialog open={poModal} onOpenChange={setPoModal} title="新建采购入库单" footer={<><Button variant="outline" onClick={() => setPoModal(false)}>取消</Button><Button variant="primary" loading={createPoMut.isPending} onClick={() => createPoMut.mutate()}>提交采购</Button></>}>
        <div className="flex flex-col gap-3">
          <Select value={String(poForm.supplierId || suppliersQ.data?.[0]?.id || "")} onValueChange={(v) => setPoForm({ ...poForm, supplierId: Number(v) })} options={(suppliersQ.data ?? []).map((x) => ({ value: String(x.id), label: x.name }))} placeholder="选择供应商" />
          <Select value={String(poForm.warehouseId || warehousesQ.data?.[0]?.id || "")} onValueChange={(v) => setPoForm({ ...poForm, warehouseId: Number(v) })} options={(warehousesQ.data ?? []).map((x) => ({ value: String(x.id), label: x.name }))} placeholder="入库仓库" />
          <Select value={String(poForm.productId || productsQ.data?.[0]?.id || "")} onValueChange={(v) => setPoForm({ ...poForm, productId: Number(v) })} options={(productsQ.data ?? []).map((p) => ({ value: String(p.id), label: p.productName }))} placeholder="采购商品" />
          <div className="grid grid-cols-2 gap-3">
            <Input type="number" value={poForm.quantity} onChange={(e) => setPoForm({ ...poForm, quantity: Number(e.target.value) || 1 })} placeholder="采购数量" />
            <Input type="number" value={poForm.unitPrice} onChange={(e) => setPoForm({ ...poForm, unitPrice: Number(e.target.value) || 0 })} placeholder="采购单价" />
          </div>
        </div>
      </ModalDialog>
      <ModalDialog
        open={Boolean(optionModal)}
        onOpenChange={(o) => !o && setOptionModal(null)}
        title={optionModal === "suppliers" ? "新增供应商基础档案" : "新增仓库基础档案"}
        footer={
          <>
            <Button variant="outline" onClick={() => setOptionModal(null)}>取消</Button>
            <Button variant="primary" loading={createOptionMut.isPending} onClick={() => createOptionMut.mutate()}>
              保存档案
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input value={optionForm.code} onChange={(e) => setOptionForm({ ...optionForm, code: e.target.value })} placeholder="编码（如 WH-SH / SUP-01）" />
          <Input value={optionForm.name} onChange={(e) => setOptionForm({ ...optionForm, name: e.target.value })} placeholder="名称（如 上海一号仓）" />
        </div>
      </ModalDialog>

      <ExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        sourceCode="erp_inventory"
        defaultTitle="ERP实时库存台账导出"
      />
    </ControlSurface>
  );
}
