import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, CheckCircle2, Download, MapPin, Search } from "lucide-react";
import { toast } from "sonner";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { Button, EmptyState, InlineAlert, Input, ModalDialog, StatusBadge } from "@saas-basics/ui";
import {
  importRePublicCatalogProject,
  listRePublicCatalogProjects,
  type ReCatalogImportResult,
  type ReCatalogProjectItem
} from "../../api/real-estate-catalog";

export interface PublicCatalogImportDialogProps {
  open: boolean;
  onClose: () => void;
  onImported?: (result: ReCatalogImportResult) => void;
}

function formatWan(price?: number | null): string {
  if (price == null || price <= 0) return "待定";
  if (price >= 10000) {
    const wan = price / 10000;
    return `${Number.isInteger(wan) ? wan : wan.toFixed(0)}万`;
  }
  return `¥${price.toLocaleString("zh-CN")}`;
}

export function PublicCatalogImportDialog({
  open,
  onClose,
  onImported
}: PublicCatalogImportDialogProps) {
  const [keyword, setKeyword] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [importingId, setImportingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [items, setItems] = useState<ReCatalogProjectItem[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const list = await listRePublicCatalogProjects();
      setItems(list);
    } catch (err) {
      setError(extractApiErrorMessage(err, "加载平台公共标准楼盘库失败"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void load();
    }
  }, [open, load]);

  const cities = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.city) set.add(item.city);
    }
    return Array.from(set);
  }, [items]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return items.filter((item) => {
      if (cityFilter && item.city !== cityFilter) return false;
      if (!kw) return true;
      return [item.projectName, item.city, item.district, item.developerName, item.address]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(kw);
    });
  }, [items, keyword, cityFilter]);

  const handleImport = async (item: ReCatalogProjectItem) => {
    if (importingId !== null) return;
    setImportingId(item.sourceProjectId);
    try {
      const result = await importRePublicCatalogProject(item.sourceProjectId);
      setItems((prev) =>
        prev.map((row) =>
          row.sourceProjectId === item.sourceProjectId
            ? { ...row, imported: true, localProjectId: result.localProjectId }
            : row
        )
      );
      toast.success(
        result.alreadyImported
          ? `「${result.projectName}」已在您的楼盘库中`
          : `已引用「${result.projectName}」（含 ${result.importedUnits} 套可售房源、${result.importedPois} 条周边配套）`
      );
      onImported?.(result);
    } catch (err) {
      toast.error(extractApiErrorMessage(err, "引用公共楼盘失败"));
    } finally {
      setImportingId(null);
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && importingId === null) onClose();
      }}
      title={
        <span className="inline-flex items-center gap-2">
          <Building2 className="h-4 w-4 text-brand" />
          平台公共标准楼盘库 · 一键引用
        </span>
      }
      description="从平台共享标准盘池一键克隆在售楼盘、公开房源及周边配套到当前空间，无需从零手工录入。"
      maxWidth="720px"
      footer={
        <Button variant="primary" onClick={onClose} disabled={importingId !== null}>
          完成
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-fg-muted" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索楼盘名称、区域、开发商..."
              className="pl-8"
            />
          </div>
          {cities.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setCityFilter("")}
                className={
                  !cityFilter
                    ? "cursor-pointer rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand-text ring-1 ring-brand-border"
                    : "cursor-pointer rounded-full bg-surface-subtle px-2.5 py-1 text-xs text-fg-secondary hover:bg-surface-hover"
                }
              >
                全部城市
              </button>
              {cities.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCityFilter(c)}
                  className={
                    cityFilter === c
                      ? "cursor-pointer rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand-text ring-1 ring-brand-border"
                      : "cursor-pointer rounded-full bg-surface-subtle px-2.5 py-1 text-xs text-fg-secondary hover:bg-surface-hover"
                  }
                >
                  {c}
                </button>
              ))}
            </div>
          )}
        </div>

        {error && <InlineAlert tone="danger" title={error} />}

        <div className="max-h-[420px] overflow-y-auto pr-1 flex flex-col gap-2">
          {loading ? (
            <div className="py-10 text-center text-xs text-fg-muted">正在加载平台公共标准楼盘库...</div>
          ) : filtered.length === 0 ? (
            <EmptyState title="暂无匹配的公共楼盘" description="可尝试清空搜索条件，或使用「资料建盘」自行上传楼书创建。" />
          ) : (
            filtered.map((item) => {
              const priceText =
                item.minTotalPrice != null && item.maxTotalPrice != null
                  ? item.minTotalPrice === item.maxTotalPrice
                    ? formatWan(item.minTotalPrice)
                    : `${formatWan(item.minTotalPrice)} ~ ${formatWan(item.maxTotalPrice)}`
                  : "价格待更新";
              return (
                <div
                  key={item.sourceProjectId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3.5 py-3 transition-colors hover:border-brand-border"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-fg">{item.projectName}</span>
                      {item.city && (
                        <StatusBadge tone="neutral">
                          {item.city}
                          {item.district ? ` · ${item.district}` : ""}
                        </StatusBadge>
                      )}
                      <StatusBadge tone="primary">可售 {item.unitCount} 套</StatusBadge>
                      <span className="text-xs font-medium tabular-nums text-brand-text">{priceText}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-fg-muted">
                      {item.developerName && <span>开发商：{item.developerName}</span>}
                      {item.address && (
                        <span className="inline-flex items-center gap-1 truncate max-w-[360px]">
                          <MapPin className="h-3 w-3 shrink-0" />
                          {item.address}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0">
                    {item.imported ? (
                      <StatusBadge tone="success">
                        <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />
                        已引用
                      </StatusBadge>
                    ) : (
                      <Button
                        size="xs"
                        variant="primary"
                        loading={importingId === item.sourceProjectId}
                        disabled={importingId !== null}
                        onClick={() => void handleImport(item)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        一键引用
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
