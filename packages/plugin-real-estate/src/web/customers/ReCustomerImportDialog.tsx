import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { Button, InlineAlert, ModalDialog, Textarea } from "@saas-basics/ui";
import {
  batchImportOpportunities,
  type OpportunityBatchImportResponse,
  type OpportunityBatchImportRow
} from "../../api";

export interface ReCustomerImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported?: () => void;
}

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

export function ReCustomerImportDialog({ open, onOpenChange, onImported }: ReCustomerImportDialogProps) {
  const [rawText, setRawText] = useState("");
  const [skipDuplicate, setSkipDuplicate] = useState(true);
  const [defaultToPool, setDefaultToPool] = useState(false);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<OpportunityBatchImportResponse | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setRawText("");
      setSkipDuplicate(true);
      setDefaultToPool(false);
      setResult(null);
    }
  }, [open]);

  const parsedRows = useMemo<OpportunityBatchImportRow[]>(() => {
    const lines = rawText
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
  }, [rawText]);

  const downloadTemplate = () => {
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
  };

  const handleFileSelect = (evt: React.ChangeEvent<HTMLInputElement>) => {
    const file = evt.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setRawText(String(reader.result || ""));
      setResult(null);
    };
    reader.readAsText(file, "utf-8");
    evt.target.value = "";
  };

  const submitImport = async () => {
    if (!parsedRows.length) {
      toast.warning("请先上传 CSV 文件或粘贴 Excel 表格数据");
      return;
    }
    setImporting(true);
    try {
      const res = await batchImportOpportunities({
        rows: parsedRows,
        skipDuplicate,
        defaultToPool
      });
      setResult(res);
      toast.success(
        `导入完成：成功 ${res.importedCount} 条，跳过撞单 ${res.skippedCount} 条，失败 ${res.failedCount} 条`
      );
      onImported?.();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "批量导入失败"));
    } finally {
      setImporting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Excel / CSV 批量导入老客户"
      maxWidth="760px"
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
          <Button variant="primary" loading={importing} disabled={!parsedRows.length} onClick={() => void submitImport()}>
            确认导入 {parsedRows.length ? `(${parsedRows.length} 条)` : ""}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt"
              className="hidden"
              onChange={handleFileSelect}
            />
            <Button size="xs" variant="soft" onClick={() => fileInputRef.current?.click()}>
              选择 CSV 文件
            </Button>
            <Button size="xs" variant="outline" onClick={downloadTemplate}>
              下载标准导入模板
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-fg-secondary">
            <label className="inline-flex cursor-pointer items-center gap-1.5 select-none">
              <input
                type="checkbox"
                checked={skipDuplicate}
                onChange={(e) => setSkipDuplicate(e.target.checked)}
              />
              <span>撞单手机号自动跳过</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 select-none">
              <input
                type="checkbox"
                checked={defaultToPool}
                onChange={(e) => setDefaultToPool(e.target.checked)}
              />
              <span>直接投入公海抢客池</span>
            </label>
          </div>
        </div>

        <Textarea
          rows={5}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="可直接从 Excel 复制多行粘贴到这里，或点击上方上传 CSV。列顺序：客户称呼, 手机号, 标题, 预算下限(万), 预算上限(万), 来源渠道, 用途, 备注"
        />

        {parsedRows.length > 0 && (
          <div>
            <div className="mb-1.5 text-xs font-semibold text-fg-secondary">
              已解析 {parsedRows.length} 条待导入客户（预览前 8 条）
            </div>
            <div className="max-h-[220px] overflow-auto rounded-lg border border-line">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-surface-subtle text-fg-muted">
                  <tr className="border-b border-line">
                    <th className="w-[90px] px-2.5 py-1.5 font-medium">称呼</th>
                    <th className="w-[120px] px-2.5 py-1.5 font-medium">手机号</th>
                    <th className="min-w-[150px] px-2.5 py-1.5 font-medium">购房计划</th>
                    <th className="w-[130px] px-2.5 py-1.5 font-medium">预算区间</th>
                    <th className="w-[95px] px-2.5 py-1.5 font-medium">来源</th>
                  </tr>
                </thead>
                <tbody>
                  {parsedRows.slice(0, 8).map((row, idx) => (
                    <tr key={idx} className="border-b border-line-subtle last:border-b-0">
                      <td className="px-2.5 py-1.5 text-fg">{row.customerSalutation}</td>
                      <td className="px-2.5 py-1.5 tabular-nums text-fg-secondary">{row.mobile || "-"}</td>
                      <td className="px-2.5 py-1.5 text-fg">{row.title}</td>
                      <td className="px-2.5 py-1.5 tabular-nums text-fg-secondary">
                        {row.budgetMin ? `${(row.budgetMin / 10000).toFixed(0)}万` : "-"} ~{" "}
                        {row.budgetMax ? `${(row.budgetMax / 10000).toFixed(0)}万` : "-"}
                      </td>
                      <td className="px-2.5 py-1.5 text-fg-secondary">{row.originChannel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {result && (
          <InlineAlert
            tone="success"
            title={`导入结果：成功 ${result.importedCount} 条 / 跳过撞单 ${result.skippedCount} 条 / 失败 ${result.failedCount} 条`}
          />
        )}
      </div>
    </ModalDialog>
  );
}

export default ReCustomerImportDialog;
