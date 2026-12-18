import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { listCrmContracts } from "@saas-basics/core-sdk/api/crm";
import { fetchErpPurchaseOrders } from "@saas-basics/core-sdk/api/erp";
import {
  Button,
  ControlSurface,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Switch
} from "@saas-basics/ui";

type PrintTpl = "PURCHASE_IN" | "CONTRACT" | "VAT_INVOICE" | "REIMBURSE";

export default function PrintCenterView() {
  const [tpl, setTpl] = useState<PrintTpl>("PURCHASE_IN");
  const [showWatermark, setShowWatermark] = useState(true);
  const [showStamp, setShowStamp] = useState(true);
  const [selectedPoId, setSelectedPoId] = useState<string>("");
  const [selectedContractId, setSelectedContractId] = useState<string>("");

  const poQ = useQuery({ queryKey: ["erp", "purchase-orders"], queryFn: fetchErpPurchaseOrders });
  const contractQ = useQuery({ queryKey: ["crm", "contracts"], queryFn: async () => (await listCrmContracts()).data ?? [] });

  const activePo =
    (poQ.data ?? []).find((p) => String(p.id) === selectedPoId) ?? poQ.data?.[0] ?? null;
  const activeContract =
    (contractQ.data ?? []).find((c) => String(c.id) === selectedContractId) ?? contractQ.data?.[0] ?? null;

  return (
    <ControlSurface
      title="单据打印与企业报表工坊"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1 text-xs">
            <span>防伪水印</span>
            <Switch checked={showWatermark} onCheckedChange={setShowWatermark} />
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1 text-xs">
            <span>电子签章</span>
            <Switch checked={showStamp} onCheckedChange={setShowStamp} />
          </div>
          <Button variant="primary" size="xs" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            立即打印 / 导出 PDF
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedTabs
            value={tpl}
            onChange={setTpl}
            options={[
              { value: "PURCHASE_IN", label: "ERP 采购入库单" },
              { value: "CONTRACT", label: "CRM 商务销售合同" },
              { value: "VAT_INVOICE", label: "增值税电子专票" },
              { value: "REIMBURSE", label: "费用报销审批单" }
            ]}
          />
          {tpl === "PURCHASE_IN" && (poQ.data ?? []).length > 0 && (
            <Select
              className="w-64"
              value={String(activePo?.id ?? "")}
              onValueChange={setSelectedPoId}
              options={(poQ.data ?? []).map((p) => ({ value: String(p.id), label: `${p.orderNo} · ${p.supplierName}` }))}
            />
          )}
          {tpl === "CONTRACT" && (contractQ.data ?? []).length > 0 && (
            <Select
              className="w-64"
              value={String(activeContract?.id ?? "")}
              onValueChange={setSelectedContractId}
              options={(contractQ.data ?? []).map((c) => ({ value: String(c.id), label: `${c.contractNo} · ${c.name}` }))}
            />
          )}
        </div>

        {/* Printable A4 Sheet Preview */}
        <SurfaceCard className="relative mx-auto w-full max-w-[820px] overflow-hidden p-8 print:border-0 print:shadow-none">
          {showWatermark && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.05] select-none">
              <span className="-rotate-25 text-5xl font-bold tracking-widest text-fg">
                天枢企业协同平台 · 内部机密
              </span>
            </div>
          )}

          {tpl === "PURCHASE_IN" && (
            <div className="relative flex flex-col gap-5">
              <div className="flex items-start justify-between border-b-2 border-fg pb-4">
                <div>
                  <h2 className="text-xl font-bold text-fg">企业供应链采购入库单</h2>
                  <p className="mt-1 font-mono text-xs text-fg-muted">
                    单据号：{activePo?.orderNo || "PO-2026-SAMPLE"} · 供应商：{activePo?.supplierName || "核心供应商"}
                  </p>
                </div>
                <StatusBadge tone="primary">{activePo?.status || "STANDARD A4"}</StatusBadge>
              </div>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-line bg-surface-subtle text-left">
                    <th className="p-2.5">商品名称</th>
                    <th className="p-2.5 text-right">数量</th>
                    <th className="p-2.5 text-right">单价</th>
                    <th className="p-2.5 text-right">小计</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-subtle">
                  {(activePo?.items ?? [{ productId: 1, productName: "标准企业服务器节点", quantity: 2, unitPrice: 18500, subtotal: 37000 }]).map((item, idx) => (
                    <tr key={idx}>
                      <td className="p-2.5 font-medium">{item.productName}</td>
                      <td className="p-2.5 text-right tabular-nums">{item.quantity}</td>
                      <td className="p-2.5 text-right tabular-nums">¥{Number(item.unitPrice ?? 0).toLocaleString()}</td>
                      <td className="p-2.5 text-right tabular-nums font-semibold">¥{Number(item.subtotal ?? 0).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex items-center justify-between border-t border-line pt-4 text-sm font-semibold">
                <span>入库仓库：{activePo?.warehouseName || "华东总仓"}</span>
                <span className="tabular-nums text-brand-text">合计金额：¥{Number(activePo?.totalAmount ?? 37000).toLocaleString()}</span>
              </div>
            </div>
          )}

          {tpl === "CONTRACT" && (
            <div className="relative flex flex-col gap-4 text-xs leading-relaxed text-fg-secondary">
              <div className="border-b-2 border-fg pb-3 text-center">
                <h2 className="text-xl font-bold text-fg">企业级数字化服务商务合同</h2>
                <div className="mt-1 font-mono text-fg-muted">合同编号：{activeContract?.contractNo || "CT-2026-001"}</div>
              </div>
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-surface-subtle p-4">
                <div><span className="text-fg-muted">甲方（采购方）：</span><strong className="text-fg">{activeContract?.customerName || "签约客户主体"}</strong></div>
                <div><span className="text-fg-muted">合同名称：</span><strong className="text-fg">{activeContract?.name || "SaaS 协同中台标准版授权"}</strong></div>
                <div><span className="text-fg-muted">合同总价：</span><strong className="tabular-nums text-brand-text">¥{Number(activeContract?.totalPrice ?? 180000).toLocaleString()}</strong></div>
                <div><span className="text-fg-muted">审批状态：</span><StatusBadge tone="success">{activeContract?.status || "APPROVED"}</StatusBadge></div>
              </div>
              <p>一、乙方按照企业级多租户隔离架构向甲方提供云端及私有化软件许可、部署实施与 7×24 小时 SLA 保障服务。</p>
              <p>二、本合同一式两份，经双方授权代表签章并加盖电子公章后即具同等法律效力。</p>
            </div>
          )}

          {tpl === "VAT_INVOICE" && (
            <div className="relative flex flex-col gap-4 text-xs">
              <div className="border-b-2 border-danger pb-3 text-center">
                <h2 className="text-lg font-bold tracking-wider text-danger">电子发票（增值税专用发票）</h2>
                <div className="mt-1 font-mono text-fg-muted">发票代码：031002300111 · 发票号码：98236109</div>
              </div>
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-line p-3">
                <div><div className="text-fg-muted">购买方名称</div><div className="font-semibold text-fg">阿里云计算有限公司</div></div>
                <div><div className="text-fg-muted">销售方名称</div><div className="font-semibold text-fg">天枢企业数字中台技术有限公司</div></div>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-surface-subtle p-3 font-semibold">
                <span>价税合计（大写）：贰拾伍万玖仟柒佰元整</span>
                <span className="tabular-nums text-danger">¥259,700.00</span>
              </div>
            </div>
          )}

          {tpl === "REIMBURSE" && (
            <div className="relative flex flex-col gap-4 text-xs">
              <div className="border-b-2 border-fg pb-3 text-center">
                <h2 className="text-lg font-bold text-fg">企业内部费用报销审批单</h2>
                <div className="mt-1 font-mono text-fg-muted">单号：EXP-20261019-3011 · 申请部门：数字研发部</div>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-surface-subtle p-3">
                <div>报销事由：华东大客户现场交付实施差旅</div>
                <div>报销金额：<strong className="tabular-nums text-brand-text">¥9,850.00</strong></div>
                <div>审批节点：<StatusBadge tone="success">财务复核通过</StatusBadge></div>
              </div>
            </div>
          )}

          {showStamp && (
            <div className="mt-8 flex justify-end">
              <div className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-dashed border-danger/70 text-center text-[11px] font-bold text-danger/80 -rotate-12">
                天枢协同平台<br />业务专用章
              </div>
            </div>
          )}
        </SurfaceCard>
      </div>
    </ControlSurface>
  );
}
