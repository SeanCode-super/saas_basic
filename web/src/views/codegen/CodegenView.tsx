import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Code2, Copy, Download, FolderGit2, Play, Plus } from "lucide-react";
import {
  createCodegenProject,
  downloadCodegenZip,
  fetchCodegenProjects,
  fetchDbTableColumns,
  fetchDbTables,
  previewCodegen,
  writeCodegenToDisk,
  type CodegenColumnModel,
  type CodegenPreviewFile,
  type CodegenProjectRow,
  type CodegenTableModel
} from "@saas-basics/core-sdk/api/codegen";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  ControlSurface,
  EmptyState,
  Input,
  KpiStrip,
  ModalDialog,
  ProDataTable,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  cn
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import { CodegenAiBuilderSection } from "./sections/CodegenAiBuilderSection";
import { ProjectWorkbenchSection } from "./sections/ProjectWorkbenchSection";

export type CodegenTabKey = "overview" | "metadata" | "template" | "artifact" | "gate" | "ai-builder" | "workbench";

function toPascalCase(str: string): string {
  return str
    .replace(/^[a-z]+_/, "")
    .split("_")
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase())
    .join("");
}

export function CodegenView({ initialTab = "overview" }: { initialTab?: CodegenTabKey }) {
  const qc = useQueryClient();
  const tenantId = useAuthStore((s) => s.currentUser?.tenantId ?? 1);
  const canWrite = useAuthStore((s) => s.hasPermission("codegen:project:write"));
  const [tab, setTab] = useState<CodegenTabKey>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const [selectedTable, setSelectedTable] = useState<string>("");
  const [tableSearch, setTableSearch] = useState("");
  const [templateType, setTemplateType] = useState<"SINGLE" | "MASTER_SLAVE" | "TREE" | "EXTENSION">("SINGLE");
  const [basePackage, setBasePackage] = useState("com.saas.basics");
  const [moduleName, setModuleName] = useState("biz");
  const [previewFiles, setPreviewFiles] = useState<CodegenPreviewFile[]>([]);
  const [activeFilePath, setActiveFilePath] = useState<string>("");

  const [projModalOpen, setProjModalOpen] = useState(false);
  const [projForm, setProjForm] = useState({
    code: "",
    name: "",
    basePackage: "com.saas.basics",
    modulePrefix: "biz",
    outputMode: "ZIP",
    status: "ENABLED",
    remark: ""
  });

  const projectsQ = useQuery({
    queryKey: ["codegen", "projects"],
    queryFn: async () => (await fetchCodegenProjects()).data ?? []
  });
  const tablesQ = useQuery({
    queryKey: ["codegen", "db-tables"],
    queryFn: async () => (await fetchDbTables()).data ?? []
  });
  const columnsQ = useQuery({
    queryKey: ["codegen", "db-columns", selectedTable],
    queryFn: async () => (await fetchDbTableColumns(selectedTable)).data ?? [],
    enabled: Boolean(selectedTable)
  });

  const tables = useMemo(() => tablesQ.data ?? [], [tablesQ.data]);
  useEffect(() => {
    if (!selectedTable && tables.length > 0) {
      setSelectedTable(tables[0].tableName);
    }
  }, [tables, selectedTable]);

  const filteredTables = useMemo(() => {
    const kw = tableSearch.trim().toLowerCase();
    if (!kw) return tables;
    return tables.filter(
      (t) => t.tableName.toLowerCase().includes(kw) || (t.tableComment || "").toLowerCase().includes(kw)
    );
  }, [tables, tableSearch]);

  const buildPayload = (): CodegenTableModel => {
    const tbl = tables.find((t) => t.tableName === selectedTable);
    const className = toPascalCase(selectedTable || "SampleEntity") || "SampleEntity";
    return {
      tableName: selectedTable,
      tableComment: tbl?.tableComment || selectedTable,
      className,
      businessName: className.charAt(0).toLowerCase() + className.slice(1),
      functionName: tbl?.tableComment || className,
      moduleName,
      basePackage,
      templateType,
      columns: columnsQ.data ?? []
    };
  };

  const previewMut = useMutation({
    mutationFn: async () => (await previewCodegen(buildPayload())).data ?? [],
    onSuccess: (files) => {
      setPreviewFiles(files);
      if (files.length > 0) setActiveFilePath(files[0].path);
      setTab("artifact");
      toast.success(`已实时生成 ${files.length} 个前后端标准代码产物`);
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "代码生成预览失败"))
  });

  const writeDiskMut = useMutation({
    mutationFn: async () => (await writeCodegenToDisk(buildPayload())).data,
    onSuccess: (res) => {
      toast.success(`已写入 ${res?.count ?? 0} 个文件至 ${res?.projectRoot ?? "工程目录"}`);
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "写入工程目录失败"))
  });

  const createProjMut = useMutation({
    mutationFn: () => createCodegenProject({ tenantId, ...projForm }),
    onSuccess: () => {
      toast.success("脚手架工程模板已创建");
      setProjModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["codegen", "projects"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "创建工程失败"))
  });

  const activeFile = useMemo(
    () => previewFiles.find((f) => f.path === activeFilePath) ?? previewFiles[0] ?? null,
    [previewFiles, activeFilePath]
  );

  const projCols: ColumnDef<CodegenProjectRow, unknown>[] = [
    {
      accessorKey: "name",
      header: "脚手架工程 / 编码",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.name}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.code}</div>
        </div>
      )
    },
    { accessorKey: "basePackage", header: "基础包名", cell: ({ row }) => <span className="font-mono text-xs">{row.original.basePackage}</span> },
    { accessorKey: "modulePrefix", header: "模块前缀", size: 110 },
    { accessorKey: "outputMode", header: "输出方式", size: 96, cell: ({ row }) => <StatusBadge tone="primary">{row.original.outputMode}</StatusBadge> }
  ];

  const colCols: ColumnDef<CodegenColumnModel, unknown>[] = [
    {
      accessorKey: "columnName",
      header: "数据库列 / 字段",
      cell: ({ row }) => (
        <div>
          <div className="font-mono text-xs font-medium text-fg">{row.original.columnName}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.fieldName}</div>
        </div>
      )
    },
    { accessorKey: "columnType", header: "SQL 类型", size: 130, cell: ({ row }) => <span className="font-mono text-xs">{row.original.columnType}</span> },
    { accessorKey: "javaType", header: "Java 类型", size: 110, cell: ({ row }) => <StatusBadge tone="neutral">{row.original.javaType}</StatusBadge> },
    { accessorKey: "comment", header: "注释" },
    { accessorKey: "componentType", header: "表单组件", size: 96, cell: ({ row }) => <StatusBadge tone="primary">{row.original.componentType}</StatusBadge> }
  ];

  return (
    <ControlSurface
      title="低代码与全栈代码生成引擎"
      actions={
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: "overview", label: "工程配置" },
            { value: "ai-builder", label: "AI 应用工坊" },
            { value: "workbench", label: "工程蓝图工坊" },
            { value: "metadata", label: "数据表建模", badge: tables.length },
            { value: "artifact", label: "代码预览与交付", badge: previewFiles.length }
          ]}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <KpiStrip
          columns={4}
          items={[
            { label: "脚手架工程", value: projectsQ.data?.length ?? 0, tone: "brand" },
            { label: "已发现物理表", value: tables.length },
            { label: "当前表字段数", value: columnsQ.data?.length ?? 0 },
            { label: "本次生成产物", value: previewFiles.length, tone: "success" }
          ]}
        />

        {tab === "ai-builder" && <CodegenAiBuilderSection />}

        {tab === "workbench" && <ProjectWorkbenchSection />}

        {tab === "overview" && (
          <SurfaceCard>
            <ProDataTable
              tableId="codegen-projects"
              data={projectsQ.data ?? []}
              columns={projCols}
              loading={projectsQ.isLoading}
              toolbarRight={
                canWrite ? (
                  <Button variant="primary" size="xs" onClick={() => setProjModalOpen(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    新建工程模板
                  </Button>
                ) : undefined
              }
            />
          </SurfaceCard>
        )}

        {(tab === "metadata" || tab === "template" || tab === "gate") && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[270px_minmax(0,1fr)] items-start">
            <SurfaceCard padding="sm" className="flex flex-col gap-2">
              <div className="text-xs font-semibold text-fg">数据库物理表 ({tables.length})</div>
              <Input value={tableSearch} onChange={(e) => setTableSearch(e.target.value)} placeholder="搜索表名或注释..." />
              <div className="flex max-h-[520px] flex-col gap-1 overflow-y-auto">
                {filteredTables.map((t) => (
                  <button
                    key={t.tableName}
                    type="button"
                    onClick={() => setSelectedTable(t.tableName)}
                    className={cn(
                      "flex flex-col rounded-lg border px-2.5 py-2 text-left cursor-pointer",
                      t.tableName === selectedTable
                        ? "border-brand-border bg-brand-soft"
                        : "border-transparent hover:bg-surface-subtle"
                    )}
                  >
                    <span className="truncate font-mono text-xs font-semibold text-fg">{t.tableName}</span>
                    <span className="truncate text-[11px] text-fg-muted">{t.tableComment || "-"}</span>
                  </button>
                ))}
              </div>
            </SurfaceCard>

            <div className="flex flex-col gap-3 min-w-0">
              <SurfaceCard padding="sm" className="flex flex-wrap items-center gap-2">
                <Input className="w-48 font-mono text-xs" value={basePackage} onChange={(e) => setBasePackage(e.target.value)} placeholder="基础包名" />
                <Input className="w-32" value={moduleName} onChange={(e) => setModuleName(e.target.value)} placeholder="模块名" />
                <Select
                  className="w-36"
                  value={templateType}
                  onValueChange={(v) => setTemplateType(v as "SINGLE" | "MASTER_SLAVE" | "TREE" | "EXTENSION")}
                  options={[
                    { value: "SINGLE", label: "单表 CRUD" },
                    { value: "TREE", label: "树形结构" },
                    { value: "MASTER_SLAVE", label: "主子表" },
                    { value: "EXTENSION", label: "插件扩展域" }
                  ]}
                />
                {canWrite && (
                  <div className="ml-auto flex gap-1.5">
                    <Button variant="primary" size="xs" disabled={!selectedTable} loading={previewMut.isPending} onClick={() => previewMut.mutate()}>
                      <Play className="h-3.5 w-3.5" />
                      预览生成代码
                    </Button>
                    <Button
                      variant="outline"
                      size="xs"
                      disabled={!selectedTable}
                      onClick={() => void downloadCodegenZip(buildPayload())}
                    >
                      <Download className="h-3.5 w-3.5" />
                      下载 ZIP
                    </Button>
                  </div>
                )}
              </SurfaceCard>
              <SurfaceCard>
                <ProDataTable
                  tableId="codegen-columns"
                  data={columnsQ.data ?? []}
                  columns={colCols}
                  loading={columnsQ.isLoading}
                  enableColumnToggle={false}
                />
              </SurfaceCard>
            </div>
          </div>
        )}

        {tab === "artifact" && (
          <SurfaceCard className="flex flex-col gap-3">
            {previewFiles.length > 0 ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {previewFiles.map((f) => (
                      <button
                        key={f.path}
                        type="button"
                        onClick={() => setActiveFilePath(f.path)}
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-xs cursor-pointer",
                          activeFile?.path === f.path
                            ? "border-brand-border bg-brand-soft font-semibold text-brand-text"
                            : "border-line bg-surface-subtle text-fg-secondary hover:bg-surface-hover"
                        )}
                      >
                        {f.name}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        if (activeFile) {
                          void navigator.clipboard?.writeText(activeFile.code);
                          toast.success(`已复制 ${activeFile.name}`);
                        }
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" />
                      复制代码
                    </Button>
                    {canWrite && (
                      <Button variant="soft" size="xs" loading={writeDiskMut.isPending} onClick={() => writeDiskMut.mutate()}>
                        <FolderGit2 className="h-3.5 w-3.5" />
                        一键写入工程
                      </Button>
                    )}
                  </div>
                </div>
                {activeFile && (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-2 font-mono text-[11px] text-fg-muted">
                      <Code2 className="h-3.5 w-3.5 text-brand" />
                      {activeFile.path}
                    </div>
                    <pre className="max-h-[520px] overflow-auto rounded-xl border border-line bg-surface-subtle p-4 font-mono text-xs text-fg">
                      {activeFile.code}
                    </pre>
                  </div>
                )}
              </>
            ) : (
              <EmptyState
                title="尚未生成代码产物"
                description="请先在「数据表建模」选择物理表并点击「预览生成代码」"
              />
            )}
          </SurfaceCard>
        )}
      </div>

      <ModalDialog
        open={projModalOpen}
        onOpenChange={setProjModalOpen}
        title="新建脚手架工程配置"
        footer={
          <>
            <Button variant="outline" onClick={() => setProjModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={createProjMut.isPending} onClick={() => createProjMut.mutate()}>保存</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Input value={projForm.code} onChange={(e) => setProjForm({ ...projForm, code: e.target.value })} placeholder="工程编码" />
            <Input value={projForm.name} onChange={(e) => setProjForm({ ...projForm, name: e.target.value })} placeholder="工程名称" />
          </div>
          <Input value={projForm.basePackage} onChange={(e) => setProjForm({ ...projForm, basePackage: e.target.value })} placeholder="基础包名" />
          <Input value={projForm.modulePrefix} onChange={(e) => setProjForm({ ...projForm, modulePrefix: e.target.value })} placeholder="模块前缀" />
        </div>
      </ModalDialog>
    </ControlSurface>
  );
}

export default CodegenView;
