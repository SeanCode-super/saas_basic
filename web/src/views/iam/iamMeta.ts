import type {
  IamDepartmentRow,
  IamLoginPolicyRow,
  IamPasswordPolicyRow,
  IamPositionRow,
  IamRoleRow,
  IamUserRow
} from "@saas-basics/core-sdk/api/iam";
import { queryKeys } from "@saas-basics/core-sdk";

export type IamTabKey =
  | "users"
  | "roles"
  | "menus"
  | "permissions"
  | "data-scope"
  | "matrix"
  | "inspector"
  | "security";

export type SecuritySubTab = "baseline" | "login" | "password";

export interface IamTabMeta {
  key: IamTabKey;
  label: string;
  description: string;
  canonicalPath: string;
  permission?: string;
}

export const IAM_TABS: IamTabMeta[] = [
  {
    key: "users",
    label: "用户管理",
    description: "管理登录账号、状态启停、密码重置及角色分配",
    canonicalPath: "/iam/user",
    permission: "iam:user:query"
  },
  {
    key: "roles",
    label: "角色与授权",
    description: "管理角色定义、菜单权限树、接口权限及数据范围授权",
    canonicalPath: "/iam/role",
    permission: "iam:role:query"
  },
  {
    key: "menus",
    label: "菜单中心",
    description: "治理目录、页面与操作按钮树结构、路由组件及缓存重载",
    canonicalPath: "/iam/menu",
    permission: "iam:menu:query"
  },
  {
    key: "permissions",
    label: "权限资源",
    description: "维护后端接口级权限点编码、HTTP 方法与路径匹配规则",
    canonicalPath: "/iam/api-resource",
    permission: "iam:api-resource:query"
  },
  {
    key: "data-scope",
    label: "数据权限",
    description: "配置行级数据访问边界规则、标准模板与 AST SQL 改写预览",
    canonicalPath: "/iam/data-scope",
    permission: "iam:data-scope:query"
  },
  {
    key: "matrix",
    label: "权限矩阵",
    description: "角色 × 功能域全景交叉授权视图与数据范围总览",
    canonicalPath: "/iam?tab=matrix",
    permission: "iam:role:query"
  },
  {
    key: "inspector",
    label: "权限诊断",
    description: "账号有效权限透视仪与 RBAC + 数据权限 SQL 仿真器",
    canonicalPath: "/iam?tab=inspector",
    permission: "iam:user:query"
  },
  {
    key: "security",
    label: "安全策略",
    description: "统一治理租户安全基线、登录认证风控策略与密码生命周期策略",
    canonicalPath: "/iam/login-policy",
    permission: "iam:login-policy:query"
  }
];

export const iamQueryKeys = {
  all: queryKeys.iam.all,
  overview: () => ["iam", "overview"] as const,
  users: () => queryKeys.iam.users(),
  roles: () => queryKeys.iam.roles(),
  menus: () => ["iam", "menus"] as const,
  apiResources: () => queryKeys.iam.permissions(),
  dataPermissionRules: () => queryKeys.iam.dataScopes({ kind: "rules" }),
  dataScopes: () => queryKeys.iam.dataScopes({ kind: "templates" }),
  securityBaseline: () => queryKeys.iam.security(),
  loginPolicies: () => ["iam", "login-policies"] as const,
  passwordPolicies: () => ["iam", "password-policies"] as const,
  departments: () => ["iam", "departments"] as const,
  positions: () => ["iam", "positions"] as const,
  employees: () => ["iam", "employees"] as const,
  userRoles: (userId: number, tenantId: number) => ["iam", "user-roles", userId, tenantId] as const,
  roleMenuIds: (roleId: number) => ["iam", "role-menu-ids", roleId] as const,
  roleApis: (roleId: number, tenantId: number) => ["iam", "role-apis", roleId, tenantId] as const
} as const;

const TAB_ALIAS_MAP: Record<string, { tab: IamTabKey; securitySubTab?: SecuritySubTab }> = {
  user: { tab: "users" },
  users: { tab: "users" },
  "user-role": { tab: "users" },
  userrole: { tab: "users" },
  foundation: { tab: "users" },
  accounts: { tab: "users" },
  role: { tab: "roles" },
  roles: { tab: "roles" },
  "role-api": { tab: "roles" },
  roleapi: { tab: "roles" },
  menu: { tab: "menus" },
  menus: { tab: "menus" },
  permission: { tab: "permissions" },
  permissions: { tab: "permissions" },
  "api-resource": { tab: "permissions" },
  "api-resources": { tab: "permissions" },
  "data-scope": { tab: "data-scope" },
  "data-scopes": { tab: "data-scope" },
  datascopes: { tab: "data-scope" },
  matrix: { tab: "matrix" },
  inspector: { tab: "inspector" },
  security: { tab: "security", securitySubTab: "baseline" },
  "login-policy": { tab: "security", securitySubTab: "login" },
  loginpolicies: { tab: "security", securitySubTab: "login" },
  "password-policy": { tab: "security", securitySubTab: "password" },
  passwordpolicies: { tab: "security", securitySubTab: "password" }
};

export function resolveIamRouteState(params: {
  pathname: string;
  searchParams: URLSearchParams;
  defaultTab?: IamTabKey;
  defaultSecuritySubTab?: SecuritySubTab;
}): { tab: IamTabKey; securitySubTab: SecuritySubTab } {
  const queryTab = (params.searchParams.get("tab") || params.searchParams.get("section") || "")
    .trim()
    .toLowerCase();
  if (queryTab && TAB_ALIAS_MAP[queryTab]) {
    const matched = TAB_ALIAS_MAP[queryTab];
    return {
      tab: matched.tab,
      securitySubTab: matched.securitySubTab ?? params.defaultSecuritySubTab ?? "baseline"
    };
  }

  const normalizedPath = params.pathname.replace(/\/+$/, "").toLowerCase();
  if (normalizedPath.startsWith("/iam/")) {
    const segment = normalizedPath.slice("/iam/".length).split("/")[0] || "";
    if (segment && TAB_ALIAS_MAP[segment]) {
      const matched = TAB_ALIAS_MAP[segment];
      return {
        tab: matched.tab,
        securitySubTab: matched.securitySubTab ?? params.defaultSecuritySubTab ?? "baseline"
      };
    }
  }

  return {
    tab: params.defaultTab ?? "users",
    securitySubTab: params.defaultSecuritySubTab ?? "baseline"
  };
}

export const USER_TYPE_OPTIONS = [
  { label: "企业成员", value: "TENANT_USER" },
  { label: "员工账号", value: "EMPLOYEE" },
  { label: "企业管理员", value: "TENANT_ADMIN" },
  { label: "租户账号", value: "TENANT" },
  { label: "平台账号", value: "PLATFORM" },
  { label: "系统管理", value: "SYSTEM" },
  { label: "超级管理员", value: "SUPER_ADMIN" },
  { label: "外部账号", value: "EXTERNAL" }
] as const;

export const ROLE_TYPE_OPTIONS = [
  { label: "租户角色", value: "TENANT" },
  { label: "平台角色", value: "PLATFORM" },
  { label: "业务角色", value: "BUSINESS" },
  { label: "租户自定义角色", value: "TENANT_CUSTOM" },
  { label: "系统角色", value: "SYSTEM" },
  { label: "自定义角色", value: "CUSTOM" }
] as const;

export const HTTP_METHOD_OPTIONS = [
  { label: "GET", value: "GET" },
  { label: "POST", value: "POST" },
  { label: "PUT", value: "PUT" },
  { label: "PATCH", value: "PATCH" },
  { label: "DELETE", value: "DELETE" }
] as const;

export const MENU_TYPE_LABELS: Record<string, string> = {
  DIRECTORY: "目录",
  MENU: "页面",
  BUTTON: "按钮",
  LINK: "外链"
};

export const SCOPE_TYPE_OPTIONS = [
  {
    value: "ALL",
    label: "全企业全部数据 (ALL)",
    shortLabel: "全部数据",
    desc: "无部门边界限制，可查阅企业内全部业务数据"
  },
  {
    value: "DEPT_AND_CHILDREN",
    label: "本部门及子部门 (DEPT_AND_CHILDREN)",
    shortLabel: "本部门及下级",
    desc: "动态穿透所属部门及全部递归下级子部门数据"
  },
  {
    value: "DEPT_ONLY",
    label: "仅限本部门 (DEPT_ONLY)",
    shortLabel: "仅本部门",
    desc: "仅能查阅本人直接归属部门数据，不含下级子部门"
  },
  {
    value: "SELF_AND_SUBORDINATES",
    label: "本人及直属下级 (SELF_AND_SUBORDINATES)",
    shortLabel: "本人及下级",
    desc: "查阅本人经办及组织汇报线直属下属数据"
  },
  {
    value: "SELF",
    label: "仅限本人经办 (SELF)",
    shortLabel: "仅本人",
    desc: "最严格行级隔离，仅查看本人创建或经办的数据"
  },
  {
    value: "ORG_AND_CHILDREN",
    label: "本公司及分支 (ORG_AND_CHILDREN)",
    shortLabel: "本公司及分支",
    desc: "查阅所属法人公司主体及全部下属分支机构数据"
  },
  {
    value: "CUSTOM",
    label: "自定义勾选范围 (CUSTOM)",
    shortLabel: "自定义范围",
    desc: "可视化指定部门、岗位、成员及 ABAC 业务属性条件"
  }
] as const;

export const SUBJECT_TYPE_OPTIONS = [
  { value: "ROLE", label: "角色" },
  { value: "DEPARTMENT", label: "部门" },
  { value: "POSITION", label: "岗位" },
  { value: "USER", label: "个人" },
  { value: "COMPANY", label: "公司" },
  { value: "TENANT", label: "全企业" }
] as const;

export const CANONICAL_DATA_RESOURCES = [
  { value: "*", name: "全局业务域通配 (所有受控表)" },
  { value: "iam:user:list", name: "IAM 用户档案台账 (iam_user)" },
  { value: "iam:department:list", name: "组织部门架构数据 (iam_department)" },
  { value: "iam:employee:list", name: "员工花名册档案 (iam_employee)" },
  { value: "iam:position:list", name: "岗位职务体系数据 (iam_position)" },
  { value: "crm:customer", name: "CRM 客户档案主数据 (crm_customer)" },
  { value: "crm:*", name: "CRM 线索/商机/合同/跟进域 (crm:*)" },
  { value: "erp:order", name: "ERP 采购履约订单 (erp_order)" },
  { value: "erp:*", name: "ERP 商品与库存流水域 (erp:*)" },
  { value: "workflow:instance", name: "工作流审批实例 (workflow_instance)" },
  { value: "file:object", name: "文件中心与导出对象 (file_object)" }
] as const;

export function localizeUserType(value?: string): string {
  switch ((value || "").trim().toUpperCase()) {
    case "SUPER_ADMIN":
      return "超级管理员";
    case "SYSTEM":
      return "系统管理";
    case "PLATFORM":
      return "平台账号";
    case "TENANT_ADMIN":
      return "企业管理员";
    case "TENANT_USER":
      return "企业成员";
    case "TENANT":
      return "租户账号";
    case "EMPLOYEE":
    case "STAFF":
      return "员工账号";
    case "EXTERNAL":
      return "外部账号";
    case "NORMAL":
      return "业务用户";
    default:
      return value || "普通账号";
  }
}

export function userTypeTone(value?: string): "danger" | "primary" | "success" | "warning" | "neutral" {
  switch ((value || "").trim().toUpperCase()) {
    case "SUPER_ADMIN":
      return "danger";
    case "PLATFORM":
    case "SYSTEM":
    case "TENANT_ADMIN":
      return "primary";
    case "TENANT_USER":
    case "EMPLOYEE":
    case "STAFF":
      return "success";
    case "EXTERNAL":
      return "warning";
    default:
      return "neutral";
  }
}

export function localizeRoleType(value?: string): string {
  switch ((value || "").trim().toUpperCase()) {
    case "PLATFORM":
      return "平台角色";
    case "TENANT":
      return "租户角色";
    case "BUSINESS":
      return "业务角色";
    case "TENANT_CUSTOM":
      return "租户自定义角色";
    case "SYSTEM":
      return "系统角色";
    case "CUSTOM":
      return "自定义角色";
    default:
      return value || "-";
  }
}

export function localizeScopeType(value?: string): string {
  switch (value) {
    case "ALL":
    case "ALL_ACCESS":
    case "TENANT":
      return "全部数据";
    case "DEPT_AND_CHILDREN":
    case "DEPARTMENT_AND_CHILDREN":
    case "ORG_TREE":
      return "本部门及下级";
    case "DEPT_ONLY":
    case "DEPARTMENT":
      return "仅本部门";
    case "ORG_AND_CHILDREN":
    case "ORG_ONLY":
    case "COMPANY":
      return "本公司及分支";
    case "SELF_AND_SUBORDINATES":
      return "本人及下级";
    case "SELF":
    case "SELF_ONLY":
    case "PERSONAL":
      return "仅本人";
    case "POSITION":
      return "所属岗位";
    case "ROLE":
      return "所属角色";
    case "CUSTOM":
      return "自定义范围";
    default:
      return value || "-";
  }
}

export function scopeTypeTone(value?: string): "danger" | "primary" | "success" | "warning" | "neutral" {
  switch (value) {
    case "ALL":
    case "ALL_ACCESS":
    case "TENANT":
      return "danger";
    case "DEPT_AND_CHILDREN":
    case "DEPARTMENT_AND_CHILDREN":
    case "ORG_TREE":
    case "ORG_AND_CHILDREN":
      return "primary";
    case "SELF":
    case "SELF_ONLY":
    case "PERSONAL":
    case "SELF_AND_SUBORDINATES":
      return "success";
    case "CUSTOM":
      return "warning";
    default:
      return "neutral";
  }
}

export function localizeSubjectType(value?: string): string {
  const matched = SUBJECT_TYPE_OPTIONS.find((item) => item.value === value);
  return matched ? matched.label : value || "-";
}

export function httpMethodTone(method?: string): "primary" | "success" | "warning" | "danger" | "neutral" {
  switch ((method || "").toUpperCase()) {
    case "GET":
      return "primary";
    case "POST":
      return "success";
    case "PUT":
    case "PATCH":
      return "warning";
    case "DELETE":
      return "danger";
    default:
      return "neutral";
  }
}

export function menuTypeTone(menuType?: string): "primary" | "success" | "warning" | "neutral" {
  switch (menuType) {
    case "DIRECTORY":
      return "primary";
    case "MENU":
      return "success";
    case "BUTTON":
      return "warning";
    default:
      return "neutral";
  }
}

export function summarizeLoginChannels(row: IamLoginPolicyRow): string {
  const channels: string[] = [];
  if (row.allowPasswordLogin) channels.push("密码");
  if (row.allowSmsLogin) channels.push("短信");
  if (row.allowEmailLogin) channels.push("邮箱");
  if (row.allowSocialLogin) channels.push("社交");
  return channels.length > 0 ? channels.join(" / ") : "未开放";
}

export function summarizePasswordRules(row: IamPasswordPolicyRow): string {
  const rules: string[] = [];
  if (row.requireUppercase) rules.push("大写");
  if (row.requireLowercase) rules.push("小写");
  if (row.requireNumber) rules.push("数字");
  if (row.requireSpecial) rules.push("特殊字符");
  return `${row.minLength}-${row.maxLength} 位 · ${rules.length > 0 ? rules.join("+") : "无字符要求"}`;
}

export function resolveSubjectDisplayName(params: {
  subjectType: string;
  subjectValue: string;
  roles: IamRoleRow[];
  departments: IamDepartmentRow[];
  positions: IamPositionRow[];
  users: IamUserRow[];
}): string {
  const { subjectType, subjectValue, roles, departments, positions, users } = params;
  if (!subjectValue) return "-";
  switch (subjectType) {
    case "ROLE":
      return roles.find((r) => String(r.id) === subjectValue)?.roleName ?? `角色 #${subjectValue}`;
    case "DEPARTMENT":
    case "COMPANY":
      return departments.find((d) => String(d.id) === subjectValue)?.deptFullName
        ?? departments.find((d) => String(d.id) === subjectValue)?.deptName
        ?? `部门 #${subjectValue}`;
    case "POSITION":
      return positions.find((p) => String(p.id) === subjectValue)?.positionName ?? `岗位 #${subjectValue}`;
    case "USER": {
      const u = users.find((item) => String(item.id) === subjectValue);
      return u ? `${u.nickname} (@${u.username})` : `用户 #${subjectValue}`;
    }
    case "TENANT":
      return "当前企业全空间";
    default:
      return subjectValue;
  }
}

export interface CustomScopeConfig {
  organizationIds?: number[];
  departmentIds?: number[];
  orgUnitIds?: number[];
  userIds?: number[];
  employeeIds?: number[];
  positionIds?: number[];
  conditions?: Array<{
    field: string;
    operator: string;
    value: unknown;
  }>;
}

export function summarizeScopeConfig(params: {
  scopeType: string;
  configJson?: string;
  departments: IamDepartmentRow[];
  users: IamUserRow[];
  positions: IamPositionRow[];
}): string {
  const { scopeType, configJson, departments, users, positions } = params;
  if (scopeType !== "CUSTOM") {
    const matched = SCOPE_TYPE_OPTIONS.find((item) => item.value === scopeType);
    return matched?.desc ?? localizeScopeType(scopeType);
  }
  if (!configJson) return "未配置自定义过滤边界";
  try {
    const parsed = JSON.parse(configJson) as CustomScopeConfig;
    const parts: string[] = [];
    const deptIds = parsed.departmentIds ?? parsed.orgUnitIds ?? [];
    if (deptIds.length > 0) {
      const names = deptIds
        .slice(0, 2)
        .map((id) => departments.find((d) => d.id === id)?.deptName ?? `部门#${id}`);
      parts.push(`部门: ${names.join("、")}${deptIds.length > 2 ? ` 等${deptIds.length}个` : ""}`);
    }
    const userIds = parsed.userIds ?? parsed.employeeIds ?? [];
    if (userIds.length > 0) {
      const names = userIds
        .slice(0, 2)
        .map((id) => users.find((u) => u.id === id)?.nickname ?? `成员#${id}`);
      parts.push(`人员: ${names.join("、")}${userIds.length > 2 ? ` 等${userIds.length}人` : ""}`);
    }
    const posIds = parsed.positionIds ?? [];
    if (posIds.length > 0) {
      const names = posIds
        .slice(0, 2)
        .map((id) => positions.find((p) => p.id === id)?.positionName ?? `岗位#${id}`);
      parts.push(`岗位: ${names.join("、")}${posIds.length > 2 ? ` 等${posIds.length}个` : ""}`);
    }
    const conds = Array.isArray(parsed.conditions) ? parsed.conditions : [];
    if (conds.length > 0) {
      parts.push(`ABAC属性(${conds.length}条)`);
    }
    return parts.length > 0 ? parts.join(" · ") : "自定义范围规则";
  } catch {
    return "自定义规则配置";
  }
}

export function generateStrongPassword(length = 12): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghjkmnpqrstuvwxyz";
  const digits = "23456789";
  const special = "!@#$%^&*";
  const all = upper + lower + digits + special;
  const pick = (pool: string) => pool[Math.floor(Math.random() * pool.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(special)];
  while (chars.length < length) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
