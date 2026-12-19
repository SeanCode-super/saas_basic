import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Code2, Download, Layers, Rocket, Sparkles } from "lucide-react";
import {
  analyzeProject,
  downloadProject,
  installProject,
  previewProject,
  type Blueprint,
  type ProjectPreview,
  type Sources
} from "@saas-basics/core-sdk/api/codegen";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { Button, StatusBadge, SurfaceCard, Textarea } from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";

export function ProjectWorkbenchSection() {
  const tenantId = useAuthStore((s) => s.currentUser?.tenantId ?? 1);
  const canWrite = useAuthStore((s) => s.hasPermission("codegen:project:write"));
  const canInstallTenant = useAuthStore(
    (s) => s.hasPermission("codegen:project:write") && s.hasPermission("tenant:write")
  );
  const [sourceSpec, setSourceSpec] = useState(
    "业务名称：智慧园区访客与车辆通行管理\n核心角色：安保值班员、园区管理员\n核心页面：访客预约登记、出入核验记录、黑名单车辆\n核心流程：预约提交 -> 审核放行 -> 核销离场"
  );
  const [design, setDesign] = useState<Blueprint | null>(null);
  const [preview, setPreview] = useState<ProjectPreview | null>(null);
  const [activeFile, setActiveFile] = useState(0);

  const buildSources = (): Sources => ({
    units: [
      {
        path: "requirements.md",
        facts: sourceSpec
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean),
        routes: []
      }
    ]
  });

  const analyzeMut = useMutation({
    mutationFn: () => analyzeProject(buildSources()),
    onSuccess: (res) => {
      setDesign(res.design);
      setPreview(null);
      toast.success(`工程蓝图「${res.design.name}」解析完成（${res.design.pages.length} 个页面）`);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "需求蓝图分析失败"))
  });

  const previewMut = useMutation({
    mutationFn: () => {
      if (!design) throw new Error("请先生成工程蓝图");
      return previewProject(buildSources(), design);
    },
    onSuccess: (res) => {
      setPreview(res);
      setActiveFile(0);
      toast.success(`已生成 ${res.files.length} 个源码文件预览`);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "源码预览失败"))
  });

  const downloadMut = useMutation({
    mutationFn: () => {
      if (!design) throw new Error("请先生成工程蓝图");
      return downloadProject(buildSources(), design);
    },
    onSuccess: () => toast.success("全栈工程压缩包已开始下载"),
    onError: (err) => toast.error(extractApiErrorMessage(err, "下载工程包失败"))
  });

  const installMut = useMutation({
    mutationFn: () => {
      if (!design) throw new Error("请先生成工程蓝图");
      return installProject(tenantId, buildSources(), design);
    },
    onSuccess: (res) => {
      toast.success(`行业应用「${res.name}」已安装到当前租户（${res.path}）`);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "安装到租户失败"))
  });

  return (
    <div className="space-y-4">
      <SurfaceCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-fg">
            <Layers className="h-4 w-4 text-brand" />
            多源全栈项目工程工坊（Project Workbench）
          </div>
          {canWrite && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="xs" loading={analyzeMut.isPending} onClick={() => analyzeMut.mutate()}>
                <Sparkles className="h-3.5 w-3.5" />
                分析需求生成蓝图
              </Button>
              {design && (
                <>
                  <Button variant="outline" size="xs" loading={previewMut.isPending} onClick={() => previewMut.mutate()}>
                    <Code2 className="h-3.5 w-3.5" />
                    预览代码
                  </Button>
                  <Button variant="outline" size="xs" loading={downloadMut.isPending} onClick={() => downloadMut.mutate()}>
                    <Download className="h-3.5 w-3.5" />
                    下载 ZIP
                  </Button>
                  {canInstallTenant && (
                    <Button variant="soft" size="xs" loading={installMut.isPending} onClick={() => installMut.mutate()}>
                      <Rocket className="h-3.5 w-3.5" />
                      热安装到当前租户
                    </Button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
        <Textarea
          rows={5}
          value={sourceSpec}
          onChange={(e) => setSourceSpec(e.target.value)}
          placeholder="粘贴需求规格说明、SQL DDL 或原型文档描述..."
        />
      </SurfaceCard>

      {design && (
        <SurfaceCard className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-fg">{design.name}</span>
              <StatusBadge tone="primary">{design.code}</StatusBadge>
              <StatusBadge tone="neutral">Rev.{design.revision}</StatusBadge>
            </div>
            <div className="flex flex-wrap gap-1">
              {design.roles.map((r) => (
                <StatusBadge key={r} tone="success">
                  {r}
                </StatusBadge>
              ))}
            </div>
          </div>
          <p className="text-fg-secondary">{design.description}</p>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            {design.pages.map((p) => (
              <div key={p.key} className="rounded-xl border border-line-subtle bg-surface-subtle/50 p-3 space-y-1">
                <div className="font-semibold text-fg">{p.label}</div>
                <div className="font-mono text-[11px] text-fg-muted">{p.path}</div>
                <div className="text-[11px] text-fg-secondary">
                  {p.columns.length} 列 · {p.actions.length} 操作
                </div>
              </div>
            ))}
          </div>
        </SurfaceCard>
      )}

      {preview && preview.files.length > 0 && (
        <SurfaceCard className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="lg:col-span-4 max-h-96 space-y-1 overflow-y-auto border-r border-line-subtle pr-2">
            {preview.files.map((f, idx) => (
              <button
                key={f.path}
                type="button"
                onClick={() => setActiveFile(idx)}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs cursor-pointer ${
                  idx === activeFile ? "bg-brand-soft text-brand-text font-medium" : "text-fg-secondary hover:bg-surface-hover"
                }`}
              >
                <span className="truncate font-mono">{f.path}</span>
                <StatusBadge tone="neutral">{f.layer}</StatusBadge>
              </button>
            ))}
          </div>
          <div className="lg:col-span-8">
            <pre className="max-h-96 overflow-auto rounded-xl bg-slate-950 p-3.5 font-mono text-[11.5px] leading-relaxed text-slate-100">
              <code>{preview.files[activeFile]?.code || ""}</code>
            </pre>
          </div>
        </SurfaceCard>
      )}
    </div>
  );
}
