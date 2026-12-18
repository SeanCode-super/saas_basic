import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { Copy, Sparkles, Upload } from "lucide-react";
import { Button, ModalDialog, StatusBadge, Textarea } from "@saas-basics/ui";
import { parseReProjectMaterials, type ReAiProjectMaterialResult } from "../../api/real-estate";
import { projectFieldGroups } from "../../../../../shared/real-estate/project";
import { extractErrorMessage } from "./_projectsHelpers";
import { ReSandtable } from "./ReSandtable";

export interface ReAiProjectMaterialDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId?: number | null;
  projectName?: string;
  onApplied?: (result: ReAiProjectMaterialResult) => void;
}

export function ReAiProjectMaterialDialog({
  open,
  onOpenChange,
  projectId,
  projectName,
  onApplied
}: ReAiProjectMaterialDialogProps) {
  const [rawText, setRawText] = useState("");
  const [planFile, setPlanFile] = useState<File | null>(null);
  const [planPreviewUrl, setPlanPreviewUrl] = useState("");
  const [autoApply, setAutoApply] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReAiProjectMaterialResult | null>(null);
  const fileInputElRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef("");

  const fieldLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of projectFieldGroups) {
      for (const f of g.fields) {
        map.set(f.key, f.unit ? `${f.label}（${f.unit}）` : f.label);
      }
    }
    return map;
  }, []);

  useEffect(() => {
    if (open) {
      setRawText("");
      setPlanFile(null);
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = "";
      }
      setPlanPreviewUrl("");
      setAutoApply(true);
      setResult(null);
    }
  }, [open, projectId]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  const onPickImage = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 12 * 1024 * 1024) {
      toast.warning("平面图/鸟瞰图请控制在 12 MB 以内");
      return;
    }
    setPlanFile(f);
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    const url = URL.createObjectURL(f);
    previewUrlRef.current = url;
    setPlanPreviewUrl(url);
  };

  const clearImage = () => {
    setPlanFile(null);
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = "";
    }
    setPlanPreviewUrl("");
  };

  const runParse = async () => {
    if (!rawText.trim() && !planFile) {
      toast.warning("请先粘贴项目资料文本，或上传一张总平面图/鸟瞰图");
      return;
    }
    setBusy(true);
    try {
      const res = await parseReProjectMaterials({
        projectId: projectId ?? undefined,
        rawText: rawText.trim() || undefined,
        planImage: planFile,
        autoApplyToProject: Boolean(projectId && autoApply)
      });
      setResult(res);
      if (res.appliedToProject) {
        toast.success("已完成 AI 整理、3D 沙盘生成并同步写入项目档案");
        onApplied?.(res);
      } else {
        toast.success("AI 项目资料整理与解析完成");
      }
    } catch (e) {
      toast.error(extractErrorMessage(e, "AI 解析项目资料失败"));
    } finally {
      setBusy(false);
    }
  };

  const copySummary = async () => {
    if (!result?.recordSummary) return;
    try {
      await navigator.clipboard.writeText(result.recordSummary);
      toast.success("已复制平台标准化建档记录");
    } catch {
      toast.warning("请手动选中复制");
    }
  };

  const applyNow = () => {
    if (!result) return;
    onApplied?.(result);
    onOpenChange(false);
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      maxWidth="1060px"
      title={
        <span className="inline-flex flex-wrap items-center gap-2 text-[15px] font-bold">
          <Sparkles className="h-4 w-4 text-brand" />
          <span>AI 项目资料整理 · 关键信息提取 &amp; 图片一键生成 3D 沙盘</span>
          {projectName && <StatusBadge tone="primary">{projectName}</StatusBadge>}
        </span>
      }
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
          {result && !result.appliedToProject && (
            <Button variant="primary" onClick={applyNow}>
              回填提取结果与 3D 沙盘到编辑表单
            </Button>
          )}
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        {/* 左侧：资料输入区 */}
        <section className="flex flex-col">
          <h4 className="mb-2 text-[13px] font-bold text-fg">
            1. 粘贴项目资料文本（楼书 / 微信群文案 / 参数表）
          </h4>
          <Textarea
            rows={8}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={
              "例如：\n天枢云境项目占地约 5.6 万㎡，总建筑面积 14.2 万㎡，容积率 2.2，绿化率 38%，住宅物业费 3.2 元/㎡·月，市政直供民水民电，双气入户集中供暖。\n主推 1栋 18层 2梯4户在售、2栋 26层 2梯2户在售、3栋 11层洋房待售。紧邻地铁3号线与实验小学，准现房带装修交付……"
            }
          />

          <h4 className="mt-3.5 mb-2 text-[13px] font-bold text-fg">
            2. 上传总平面图 / 鸟瞰图（自动识别楼栋生成 3D 沙盘）
          </h4>
          <div className="rounded-xl border border-dashed border-line-strong bg-surface-subtle p-3">
            <input ref={fileInputElRef} type="file" accept="image/jpeg,image/png" hidden onChange={onPickImage} />
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => fileInputElRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" />
                {planFile ? "更换楼盘总平图" : "选择总平面图 / 鸟瞰图 (JPG/PNG)"}
              </Button>
              {planFile && (
                <Button variant="ghost" size="xs" className="text-danger" onClick={clearImage}>
                  移除图片
                </Button>
              )}
            </div>
            {planPreviewUrl && (
              <div className="mt-2.5 flex flex-col gap-1">
                <img
                  src={planPreviewUrl}
                  alt="上传的楼盘参考图"
                  className="max-h-[180px] w-full rounded-lg bg-white object-contain"
                />
                <small className="text-xs text-fg-muted">{planFile?.name}</small>
              </div>
            )}
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5">
            {projectId ? (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-fg-secondary select-none">
                <input
                  type="checkbox"
                  checked={autoApply}
                  onChange={(e) => setAutoApply(e.target.checked)}
                  className="h-4 w-4 accent-brand"
                />
                <span>解析后直接合并写入当前项目档案与 3D 沙盘</span>
              </label>
            ) : (
              <span />
            )}
            <Button variant="primary" size="sm" loading={busy} onClick={() => void runParse()}>
              <Sparkles className="h-3.5 w-3.5" />
              AI 一键整理并生成 3D 沙盘
            </Button>
          </div>
        </section>

        {/* 右侧：AI 整理结果与 3D 沙盘预览 */}
        <section className="max-h-[70vh] overflow-y-auto rounded-xl border border-line-subtle bg-surface-subtle p-3.5">
          {!result ? (
            <div className="flex h-full flex-col items-start justify-center gap-2 p-5 text-[13px] text-fg-muted">
              <Sparkles className="h-8 w-8 text-fg-muted" />
              <p className="m-0">粘贴楼盘文案或上传总平面图后点击「AI 一键整理」，系统将自动：</p>
              <ul className="m-0 list-disc pl-5 leading-7">
                <li>提炼 1 分钟项目核心介绍、核心卖点标签与核验风险提醒；</li>
                <li>自动映射为平台标准项目档案字段（物业费/容积率/绿地率/水电燃气/楼栋梯户层数）；</li>
                <li>自动将平面图解析为可旋转 3D 楼栋沙盘，并将提取的楼号与层数对齐到 3D 模型节点；</li>
                <li>生成标准化平台建档记录，一键落库归档。</li>
              </ul>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone="success">
                  {result.aiSource === "LLM" ? `大模型提炼 · ${result.modelId}` : "智能规则解析引擎"}
                </StatusBadge>
                {result.appliedToProject && <StatusBadge tone="primary">已自动同步至项目档案</StatusBadge>}
              </div>

              <div className="rounded-xl border border-line-subtle bg-surface p-3">
                <h5 className="mb-2 text-[13px] font-bold text-fg">项目核心摘要</h5>
                <p className="mb-2 text-[13px] leading-relaxed text-fg-secondary">{result.projectSummary}</p>
                <div className="flex flex-wrap gap-1.5">
                  {(result.highlights || []).map((h) => (
                    <StatusBadge key={h} tone="neutral">
                      {h}
                    </StatusBadge>
                  ))}
                </div>
              </div>

              {Object.keys(result.extractedFacts || {}).length > 0 && (
                <div className="rounded-xl border border-line-subtle bg-surface p-3">
                  <h5 className="mb-2 text-[13px] font-bold text-fg">
                    已提取标准化项目参数（{Object.keys(result.extractedFacts).length} 项）
                  </h5>
                  <div className="grid grid-cols-2 gap-2">
                    {Object.entries(result.extractedFacts).map(([key, val]) => (
                      <div key={key} className="flex flex-col rounded-md bg-surface-subtle px-2 py-1.5 text-xs">
                        <span className="text-[11px] text-fg-muted">{fieldLabelMap.get(key) || key}</span>
                        <strong className="text-fg">{String(val)}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {Boolean(result.extractedBuildings?.length) && (
                <div className="rounded-xl border border-line-subtle bg-surface p-3">
                  <h5 className="mb-2 text-[13px] font-bold text-fg">
                    已识别楼栋规格（{result.extractedBuildings!.length} 栋）
                  </h5>
                  <div className="overflow-x-auto rounded-lg border border-line">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-line bg-surface-subtle text-left text-fg-secondary">
                          <th className="px-2 py-1.5 font-medium">楼号</th>
                          <th className="px-2 py-1.5 font-medium">业态</th>
                          <th className="px-2 py-1.5 font-medium">层数</th>
                          <th className="px-2 py-1.5 font-medium">梯户比</th>
                          <th className="px-2 py-1.5 font-medium">状态</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.extractedBuildings!.map((b, idx) => (
                          <tr key={idx} className="border-t border-line-subtle">
                            <td className="px-2 py-1.5 font-medium">{b.code}</td>
                            <td className="px-2 py-1.5">{b.useType || "-"}</td>
                            <td className="px-2 py-1.5">{b.floors ?? "-"}</td>
                            <td className="px-2 py-1.5">
                              {b.elevators && b.homesPerFloor ? `${b.elevators}梯${b.homesPerFloor}户` : "-"}
                            </td>
                            <td className="px-2 py-1.5">{b.status || "-"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {result.sandtable && (
                <div className="rounded-xl border border-line-subtle bg-surface p-3">
                  <h5 className="mb-2 text-[13px] font-bold text-fg">
                    AI 生成的可交互 3D 沙盘（已自动对齐楼号与层数）
                  </h5>
                  <ReSandtable value={result.sandtable} buildings={result.extractedBuildings} />
                </div>
              )}

              <div className="rounded-xl border border-line-subtle bg-surface p-3">
                <div className="mb-1.5 flex items-center justify-between">
                  <h5 className="m-0 text-[13px] font-bold text-fg">平台标准化建档记录</h5>
                  <Button variant="link" size="xs" onClick={() => void copySummary()}>
                    <Copy className="h-3.5 w-3.5" />
                    复制记录
                  </Button>
                </div>
                <pre className="m-0 whitespace-pre-wrap font-sans text-xs leading-relaxed text-fg-secondary">
                  {result.recordSummary}
                </pre>
              </div>

              {Boolean(result.riskNotes?.length) && (
                <div className="rounded-xl border border-line-subtle bg-surface p-3">
                  <h5 className="mb-1.5 text-[13px] font-bold text-fg">合规与核验提醒</h5>
                  <ul className="m-0 list-disc pl-4 text-xs leading-relaxed text-warning">
                    {result.riskNotes!.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </ModalDialog>
  );
}

export default ReAiProjectMaterialDialog;
