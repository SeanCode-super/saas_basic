import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Code2, Database, Pencil, Play, Plus } from "lucide-react";
import {
  createIamDataPermissionRule,
  createIamDataScope,
  fetchIamDataPermissionRules,
  fetchIamDataScopes,
  fetchIamDepartments,
  fetchIamPositions,
  fetchIamRoles,
  fetchIamUsers,
  previewDataPermissionSql,
  updateIamDataPermissionRule,
  updateIamDataPermissionRuleStatus,
  updateIamDataScope,
  updateIamDataScopeStatus,
  type DataPermissionSqlPreviewResponse,
  type IamDataPermissionRuleRow,
  type IamDataScopeRow
} from "@saas-basics/core-sdk/api/iam";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  InlineAlert,
  Input,
  KpiStrip,
  ModalDialog,
  ProDataTable,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Switch,
  Textarea
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import { useTenantStore } from "@/stores/tenant";
import {
  CANONICAL_DATA_RESOURCES,
  SCOPE_TYPE_OPTIONS,
  SUBJECT_TYPE_OPTIONS,
  iamQueryKeys,
  localizeScopeType,
  localizeSubjectType,
  resolveSubjectDisplayName,
  scopeTypeTone,
  summarizeScopeConfig
} from "../iamMeta";

type SubView = "rules" | "templates" | "sql-preview";

export function IamDataScopeSection() {
  const qc = useQueryClient();
  const tenantId = useTenantStore((s) => s.currentTenant.id) || 1;
  const canWrite = useAuthStore((s) => s.hasPermission("iam:data-scope:write"));

  const [subView, setSubView] = useState<SubView>("rules");
  const [search, setSearch] = useState("");

  // Rule modal state
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<IamDataPermissionRuleRow | null>(null);
  const [ruleForm, setRuleForm] = useState({
    resourceCode: "*",
    resourceName: "全局业务域通配 (所有受控表)",
    subjectType: "ROLE",
    subjectValue: "",
    scopeType: "DEPT_AND_CHILDREN",
    configJson: "",
    status: "ENABLED",
    remark: ""
  });

  // Template modal state
  const [scopeModalOpen, setScopeModalOpen] = useState(false);
  const [editingScope, setEditingScope] = useState<IamDataScopeRow | null>(null);
  const [scopeForm, setScopeForm] = useState({
    scopeCode: "",
    scopeName: "",
    scopeType: "DEPT_AND_CHILDREN",
    scopeRuleJson: "",
    status: "ENABLED",
    remark: ""
  });

  // SQL AST Preview state
  const [sqlInput, setSqlInput] = useState(
    "SELECT id, customer_name, dept_id, owner_user_id FROM crm_customer WHERE deleted = 0 ORDER BY id DESC"
  );
  const [sqlResourceCode, setSqlResourceCode] = useState("crm:customer");
  const [sqlPreview, setSqlPreview] = useState<DataPermissionSqlPreviewResponse | null>(null);

  const rulesQuery = useQuery({
    queryKey: iamQueryKeys.dataPermissionRules(),
    queryFn: fetchIamDataPermissionRules
  });
  const scopesQuery = useQuery({
    queryKey: iamQueryKeys.dataScopes(),
    queryFn: fetchIamDataScopes
  });
  const rolesQuery = useQuery({ queryKey: iamQueryKeys.roles(), queryFn: fetchIamRoles });
  const deptsQuery = useQuery({ queryKey: iamQueryKeys.departments(), queryFn: fetchIamDepartments });
  const positionsQuery = useQuery({ queryKey: iamQueryKeys.positions(), queryFn: fetchIamPositions });
  const usersQuery = useQuery({ queryKey: iamQueryKeys.users(), queryFn: fetchIamUsers });

  const rules = useMemo(() => rulesQuery.data ?? [], [rulesQuery.data]);
  const scopes = useMemo(() => scopesQuery.data ?? [], [scopesQuery.data]);
  const roles = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const departments = useMemo(() => deptsQuery.data ?? [], [deptsQuery.data]);
  const positions = useMemo(() => positionsQuery.data ?? [], [positionsQuery.data]);
  const users = useMemo(() => usersQuery.data ?? [], [usersQuery.data]);

  const saveRuleMut = useMutation({
    mutationFn: () => {
      const payload = {
        tenantId,
        resourceCode: ruleForm.resourceCode.trim(),
        resourceName: ruleForm.resourceName.trim() || ruleForm.resourceCode.trim(),
        subjectType: ruleForm.subjectType,
        subjectValue: ruleForm.subjectType === "TENANT" ? String(tenantId) : ruleForm.subjectValue.trim(),
        scopeType: ruleForm.scopeType,
        configJson: ruleForm.configJson.trim() || undefined,
        status: ruleForm.status,
        remark: ruleForm.remark.trim() || undefined
      };
      return editingRule
        ? updateIamDataPermissionRule(editingRule.id, payload)
        : createIamDataPermissionRule(payload);
    },
    onSuccess: () => {
      toast.success(editingRule ? "数据权限规则已更新" : "数据权限规则已创建");
      setRuleModalOpen(false);
      void qc.invalidateQueries({ queryKey: iamQueryKeys.dataPermissionRules() });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存数据权限规则失败"))
  });

  const toggleRuleMut = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) =>
      updateIamDataPermissionRuleStatus(id, { status }),
    onSuccess: () => {
      toast.success("规则状态已切换");
      void qc.invalidateQueries({ queryKey: iamQueryKeys.dataPermissionRules() });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "切换状态失败"))
  });

  const saveScopeMut = useMutation({
    mutationFn: () => {
      const payload = {
        tenantId,
        scopeCode: scopeForm.scopeCode.trim(),
        scopeName: scopeForm.scopeName.trim(),
        scopeType: scopeForm.scopeType,
        scopeRuleJson: scopeForm.scopeRuleJson.trim() || undefined,
        status: scopeForm.status,
        remark: scopeForm.remark.trim() || undefined
      };
      return editingScope ? updateIamDataScope(editingScope.id, payload) : createIamDataScope(payload);
    },
    onSuccess: () => {
      toast.success(editingScope ? "数据范围模板已更新" : "数据范围模板已创建");
      setScopeModalOpen(false);
      void qc.invalidateQueries({ queryKey: iamQueryKeys.dataScopes() });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存数据范围模板失败"))
  });

  const toggleScopeMut = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) =>
      updateIamDataScopeStatus(id, { status }),
    onSuccess: () => {
      toast.success("模板状态已更新");
      void qc.invalidateQueries({ queryKey: iamQueryKeys.dataScopes() });
    }
  });

  const previewSqlMut = useMutation({
    mutationFn: () =>
      previewDataPermissionSql({
        sql: sqlInput.trim(),
        resourceCode: sqlResourceCode,
        tenantId
      }),
    onSuccess: (res) => {
      setSqlPreview(res);
      toast.success(`AST 改写完成（${res.elapsedMicros} μs）`);
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "SQL 改写预览失败"))
  });

  const filteredRules = useMemo(() => {
    const kw = search.trim().toLowerCase();
    if (!kw) return rules;
    return rules.filter(
      (r) =>
        r.resourceCode.toLowerCase().includes(kw) ||
        r.resourceName.toLowerCase().includes(kw) ||
        r.scopeType.toLowerCase().includes(kw) ||
        r.subjectValue.toLowerCase().includes(kw)
    );
  }, [rules, search]);

  const subjectValueOptions = useMemo(() => {
    switch (ruleForm.subjectType) {
      case "ROLE":
        return roles.map((r) => ({ value: String(r.id), label: `${r.roleName} (${r.roleCode})` }));
      case "DEPARTMENT":
      case "COMPANY":
        return departments.map((d) => ({ value: String(d.id), label: d.deptFullName || d.deptName }));
      case "POSITION":
        return positions.map((p) => ({ value: String(p.id), label: p.positionName }));
      case "USER":
        return users.map((u) => ({ value: String(u.id), label: `${u.nickname} (@${u.username})` }));
      default:
        return [];
    }
  }, [ruleForm.subjectType, roles, departments, positions, users]);

  const ruleCols: ColumnDef<IamDataPermissionRuleRow, unknown>[] = [
    {
      id: "resource",
      header: "受控业务资源",
      cell: ({ row }) => (
        <div className="min-w-0 max-w-[220px]">
          <div className="truncate font-medium text-fg">{row.original.resourceName}</div>
          <div className="truncate font-mono text-[11px] text-fg-muted">{row.original.resourceCode}</div>
        </div>
      )
    },
    {
      id: "subject",
      header: "授权主体",
      size: 180,
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <StatusBadge tone="neutral">{localizeSubjectType(row.original.subjectType)}</StatusBadge>
          <span className="truncate text-xs text-fg">
            {resolveSubjectDisplayName({
              subjectType: row.original.subjectType,
              subjectValue: row.original.subjectValue,
              roles,
              departments,
              positions,
              users
            })}
          </span>
        </div>
      )
    },
    {
      id: "scope",
      header: "行级边界策略",
      size: 140,
      cell: ({ row }) => (
        <StatusBadge tone={scopeTypeTone(row.original.scopeType)}>
          {localizeScopeType(row.original.scopeType)}
        </StatusBadge>
      )
    },
    {
      id: "summary",
      header: "生效边界说明",
      cell: ({ row }) => (
        <span className="line-clamp-1 text-xs text-fg-secondary">
          {summarizeScopeConfig({
            scopeType: row.original.scopeType,
            configJson: row.original.configJson,
            departments,
            users,
            positions
          })}
        </span>
      )
    },
    {
      id: "status",
      header: "状态",
      size: 82,
      meta: { align: "center" },
      cell: ({ row }) => (
        <Switch
          checked={row.original.status === "ENABLED"}
          disabled={!canWrite || toggleRuleMut.isPending}
          onCheckedChange={(checked) =>
            toggleRuleMut.mutate({ id: row.original.id, status: checked ? "ENABLED" : "DISABLED" })
          }
        />
      )
    },
    {
      id: "actions",
      header: "操作",
      size: 80,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              setEditingRule(row.original);
              setRuleForm({
                resourceCode: row.original.resourceCode,
                resourceName: row.original.resourceName,
                subjectType: row.original.subjectType,
                subjectValue: row.original.subjectValue,
                scopeType: row.original.scopeType,
                configJson: row.original.configJson || "",
                status: row.original.status,
                remark: row.original.remark || ""
              });
              setRuleModalOpen(true);
            }}
          >
            <Pencil className="h-3.5 w-3.5" />
            编辑
          </Button>
        ) : null
    }
  ];

  const scopeCols: ColumnDef<IamDataScopeRow, unknown>[] = [
    { accessorKey: "scopeName", header: "模板名称" },
    {
      accessorKey: "scopeCode",
      header: "模板编码",
      size: 160,
      cell: ({ row }) => <span className="font-mono text-xs text-fg-secondary">{row.original.scopeCode}</span>
    },
    {
      id: "scopeType",
      header: "边界类型",
      size: 140,
      cell: ({ row }) => (
        <StatusBadge tone={scopeTypeTone(row.original.scopeType)}>
          {localizeScopeType(row.original.scopeType)}
        </StatusBadge>
      )
    },
    {
      accessorKey: "remark",
      header: "说明",
      cell: ({ row }) => <span className="text-xs text-fg-muted">{row.original.remark || "-"}</span>
    },
    {
      id: "status",
      header: "状态",
      size: 82,
      meta: { align: "center" },
      cell: ({ row }) => (
        <Switch
          checked={row.original.status === "ENABLED"}
          disabled={!canWrite || toggleScopeMut.isPending}
          onCheckedChange={(checked) =>
            toggleScopeMut.mutate({ id: row.original.id, status: checked ? "ENABLED" : "DISABLED" })
          }
        />
      )
    },
    {
      id: "actions",
      header: "操作",
      size: 80,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              setEditingScope(row.original);
              setScopeForm({
                scopeCode: row.original.scopeCode,
                scopeName: row.original.scopeName,
                scopeType: row.original.scopeType,
                scopeRuleJson: row.original.scopeRuleJson || "",
                status: row.original.status,
                remark: row.original.remark || ""
              });
              setScopeModalOpen(true);
            }}
          >
            <Pencil className="h-3.5 w-3.5" />
            编辑
          </Button>
        ) : null
    }
  ];

  return (
    <div className="flex flex-col gap-4">
      <KpiStrip
        columns={4}
        items={[
          { label: "数据权限规则", value: rules.length, tone: "brand" },
          {
            label: "生效规则数",
            value: rules.filter((r) => r.status === "ENABLED").length,
            tone: "success"
          },
          { label: "标准范围模板", value: scopes.length },
          { label: "受控业务资源域", value: CANONICAL_DATA_RESOURCES.length }
        ]}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedTabs
          value={subView}
          onChange={setSubView}
          options={[
            { value: "rules", label: "行级授权规则", badge: rules.length },
            { value: "templates", label: "数据范围模板", badge: scopes.length },
            { value: "sql-preview", label: "AST SQL 改写预览" }
          ]}
        />
        {canWrite && subView === "rules" && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setEditingRule(null);
              setRuleForm({
                resourceCode: "*",
                resourceName: "全局业务域通配 (所有受控表)",
                subjectType: "ROLE",
                subjectValue: roles[0] ? String(roles[0].id) : "",
                scopeType: "DEPT_AND_CHILDREN",
                configJson: "",
                status: "ENABLED",
                remark: ""
              });
              setRuleModalOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            新建数据规则
          </Button>
        )}
        {canWrite && subView === "templates" && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setEditingScope(null);
              setScopeForm({
                scopeCode: "",
                scopeName: "",
                scopeType: "DEPT_AND_CHILDREN",
                scopeRuleJson: "",
                status: "ENABLED",
                remark: ""
              });
              setScopeModalOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            新建范围模板
          </Button>
        )}
      </div>

      {subView === "rules" && (
        <ProDataTable
          tableId="iam-data-permission-rules"
          data={filteredRules}
          columns={ruleCols}
          loading={rulesQuery.isLoading}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="搜索业务资源编码、名称或策略..."
          emptyText="暂无行级数据权限规则"
        />
      )}

      {subView === "templates" && (
        <ProDataTable
          tableId="iam-data-scope-templates"
          data={scopes}
          columns={scopeCols}
          loading={scopesQuery.isLoading}
          enableColumnToggle={false}
          emptyText="暂无数据范围模板"
        />
      )}

      {subView === "sql-preview" && (
        <SurfaceCard className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-fg">
              <Code2 className="h-4 w-4 text-brand" />
              MyBatis-Plus AST 行级 SQL 改写仿真器
            </div>
            <div className="flex items-center gap-2">
              <Select
                size="sm"
                value={sqlResourceCode}
                onValueChange={setSqlResourceCode}
                options={CANONICAL_DATA_RESOURCES.map((r) => ({ value: r.value, label: r.name }))}
                className="w-64"
              />
              <Button
                variant="primary"
                size="sm"
                loading={previewSqlMut.isPending}
                onClick={() => previewSqlMut.mutate()}
              >
                <Play className="h-3.5 w-3.5" />
                运行改写预览
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">原始业务查询 SQL</label>
            <Textarea
              rows={4}
              className="font-mono text-xs"
              value={sqlInput}
              onChange={(e) => setSqlInput(e.target.value)}
            />
          </div>

          {sqlPreview && (
            <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-surface-subtle p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Database className="h-3.5 w-3.5 text-brand" />
                <StatusBadge tone={scopeTypeTone(sqlPreview.scopeType)}>
                  生效边界：{localizeScopeType(sqlPreview.scopeType)}
                </StatusBadge>
                <StatusBadge tone="neutral">租户 #{sqlPreview.tenantId}</StatusBadge>
                <span className="text-fg-muted tabular-nums">AST 解析耗时 {sqlPreview.elapsedMicros} μs</span>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-line bg-surface p-3 font-mono text-xs leading-relaxed text-fg">
                {sqlPreview.rewrittenSql}
              </pre>
            </div>
          )}
        </SurfaceCard>
      )}

      {/* Rule Save Modal */}
      <ModalDialog
        open={ruleModalOpen}
        onOpenChange={setRuleModalOpen}
        title={editingRule ? "编辑行级数据权限规则" : "新建行级数据权限规则"}
        maxWidth="560px"
        footer={
          <>
            <Button variant="outline" onClick={() => setRuleModalOpen(false)}>取消</Button>
            <Button
              variant="primary"
              loading={saveRuleMut.isPending}
              onClick={() => {
                if (!ruleForm.resourceCode.trim()) {
                  toast.warning("请选择受控资源编码");
                  return;
                }
                if (ruleForm.subjectType !== "TENANT" && !ruleForm.subjectValue.trim()) {
                  toast.warning("请选择授权主体");
                  return;
                }
                saveRuleMut.mutate();
              }}
            >
              保存规则
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">受控业务资源</label>
            <Select
              value={ruleForm.resourceCode}
              onValueChange={(val) => {
                const matched = CANONICAL_DATA_RESOURCES.find((r) => r.value === val);
                setRuleForm({
                  ...ruleForm,
                  resourceCode: val,
                  resourceName: matched?.name || val
                });
              }}
              options={CANONICAL_DATA_RESOURCES.map((r) => ({ value: r.value, label: r.name }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">主体类型</label>
              <Select
                value={ruleForm.subjectType}
                onValueChange={(v) => setRuleForm({ ...ruleForm, subjectType: v, subjectValue: "" })}
                options={SUBJECT_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">授权对象</label>
              {ruleForm.subjectType === "TENANT" ? (
                <Input disabled value={`当前租户 #${tenantId}`} />
              ) : (
                <Select
                  value={ruleForm.subjectValue}
                  onValueChange={(v) => setRuleForm({ ...ruleForm, subjectValue: v })}
                  options={subjectValueOptions}
                  placeholder="选择目标对象"
                />
              )}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">数据访问范围</label>
            <Select
              value={ruleForm.scopeType}
              onValueChange={(v) => setRuleForm({ ...ruleForm, scopeType: v })}
              options={SCOPE_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            />
          </div>
          {ruleForm.scopeType === "CUSTOM" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">自定义 JSON 规则配置</label>
              <Textarea
                rows={3}
                className="font-mono text-xs"
                value={ruleForm.configJson}
                onChange={(e) => setRuleForm({ ...ruleForm, configJson: e.target.value })}
                placeholder='{"departmentIds": [1, 2], "conditions": []}'
              />
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">备注说明</label>
            <Input
              value={ruleForm.remark}
              onChange={(e) => setRuleForm({ ...ruleForm, remark: e.target.value })}
            />
          </div>
        </div>
      </ModalDialog>

      {/* Scope Template Modal */}
      <ModalDialog
        open={scopeModalOpen}
        onOpenChange={setScopeModalOpen}
        title={editingScope ? "编辑数据范围模板" : "新建数据范围模板"}
        maxWidth="500px"
        footer={
          <>
            <Button variant="outline" onClick={() => setScopeModalOpen(false)}>取消</Button>
            <Button
              variant="primary"
              loading={saveScopeMut.isPending}
              onClick={() => {
                if (!scopeForm.scopeCode.trim() || !scopeForm.scopeName.trim()) {
                  toast.warning("请填写模板编码与名称");
                  return;
                }
                saveScopeMut.mutate();
              }}
            >
              保存模板
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <InlineAlert tone="info" title="标准范围模板可供角色授权与新业务表快速引用" />
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">模板编码</label>
              <Input
                value={scopeForm.scopeCode}
                onChange={(e) => setScopeForm({ ...scopeForm, scopeCode: e.target.value })}
                placeholder="如：SCOPE_DEPT_TREE"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">模板名称</label>
              <Input
                value={scopeForm.scopeName}
                onChange={(e) => setScopeForm({ ...scopeForm, scopeName: e.target.value })}
                placeholder="如：本部门及下级"
              />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">边界类型</label>
            <Select
              value={scopeForm.scopeType}
              onValueChange={(v) => setScopeForm({ ...scopeForm, scopeType: v })}
              options={SCOPE_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">备注</label>
            <Input
              value={scopeForm.remark}
              onChange={(e) => setScopeForm({ ...scopeForm, remark: e.target.value })}
            />
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
