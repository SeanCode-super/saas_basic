import type { IamLoginPolicyRow, IamPasswordPolicyRow } from "@/api/modules/iam";
import type { ProTableColumn } from "@/components/pro/ProTable.vue";
import {
  localizeDataScope,
  localizeDeptType,
  localizeMenuType,
  localizeRoleType,
  localizeScopeType,
  localizeSubjectType,
  localizeUserType,
  summarizeLoginChannels,
  summarizePasswordRules,
  summarizeScopeRule
} from "./iam-meta";

export const departmentColumns: ProTableColumn[] = [
  { prop: "deptCode", label: "部门编码", minWidth: 140 },
  {
    prop: "deptName",
    label: "组织名称",
    minWidth: 200,
    formatter: (row) => `${"— ".repeat(Math.max(Number(row.treeLevel ?? 1) - 1, 0))}${String(row.deptName ?? "")}`
  },
  {
    prop: "deptType",
    label: "类型",
    minWidth: 90,
    formatter: (row) => localizeDeptType(String(row.deptType ?? ""))
  },
  { prop: "deptFullName", label: "组织全称", minWidth: 200 },
  { prop: "leaderName", label: "负责人", minWidth: 140, formatter: (row) => String(row.leaderName ?? "-") },
  { prop: "childCount", label: "下级部门", minWidth: 100, formatter: (row) => String(Number(row.childCount ?? 0)) },
  { prop: "employeeCount", label: "在编人数", minWidth: 100, formatter: (row) => String(Number(row.employeeCount ?? 0)) },
  { prop: "sortNo", label: "排序", minWidth: 90 },
  { prop: "status", label: "状态", minWidth: 100, slot: "status" },
  { prop: "actions", label: "操作", minWidth: 240, slot: "actions" }
];

export const positionColumns: ProTableColumn[] = [
  { prop: "positionCode", label: "岗位编码", minWidth: 150 },
  { prop: "positionName", label: "岗位名称", minWidth: 180 },
  { prop: "positionLevel", label: "岗位等级", minWidth: 120 },
  { prop: "employeeCount", label: "在岗人数", minWidth: 100, formatter: (row) => String(Number(row.employeeCount ?? 0)) },
  { prop: "sortNo", label: "排序", minWidth: 90 },
  { prop: "status", label: "状态", minWidth: 100, slot: "status" },
  { prop: "actions", label: "操作", minWidth: 170, slot: "actions" }
];

export const employeeColumns: ProTableColumn[] = [
  { prop: "employeeNo", label: "员工编号", minWidth: 140 },
  { prop: "employeeName", label: "员工姓名", minWidth: 150 },
  { prop: "deptFullName", label: "所属部门", minWidth: 220, formatter: (row) => String(row.deptFullName ?? row.deptName ?? "-") },
  { prop: "positionName", label: "岗位", minWidth: 140 },
  { prop: "hireDate", label: "入职日期", minWidth: 120, formatter: (row) => String(row.hireDate ?? "-") },
  { prop: "boundUserCount", label: "账号绑定", minWidth: 100, formatter: (row) => (Number(row.boundUserCount ?? 0) > 0 ? "已绑定" : "未绑定") },
  { prop: "employeeStatus", label: "员工状态", minWidth: 110, slot: "employeeStatus" },
  { prop: "actions", label: "操作", minWidth: 250, slot: "actions" }
];

export const userColumns: ProTableColumn[] = [
  { prop: "username", label: "用户名", minWidth: 160 },
  { prop: "nickname", label: "显示名", minWidth: 150 },
  { prop: "userType", label: "账号类型", minWidth: 120, formatter: (row) => localizeUserType(String(row.userType ?? "")) },
  { prop: "employeeId", label: "员工绑定", minWidth: 120, formatter: (row) => (Number(row.employeeId ?? 0) > 0 ? "已绑定" : "未绑定") },
  { prop: "status", label: "状态", minWidth: 100, slot: "status" },
  { prop: "actions", label: "操作", minWidth: 190, slot: "actions" }
];

export const roleColumns: ProTableColumn[] = [
  { prop: "roleCode", label: "角色编码", minWidth: 150 },
  { prop: "roleName", label: "角色名称", minWidth: 145 },
  { prop: "roleType", label: "角色类型", minWidth: 110, formatter: (row) => localizeRoleType(String(row.roleType ?? "")) },
  {
    prop: "dataScopeType",
    label: "数据范围",
    minWidth: 110,
    formatter: (row) => localizeDataScope(String(row.dataScopeType ?? ""))
  },
  { prop: "status", label: "状态", minWidth: 85, slot: "status" },
  { prop: "actions", label: "操作", minWidth: 235, slot: "actions", fixed: "right" }
];

export const apiColumns: ProTableColumn[] = [
  { prop: "resourceCode", label: "权限编码", minWidth: 180 },
  { prop: "resourceName", label: "资源名称", minWidth: 180 },
  { prop: "httpMethod", label: "方法", minWidth: 90 },
  { prop: "urlPattern", label: "接口规则", minWidth: 220 },
  { prop: "status", label: "状态", minWidth: 100, slot: "status" },
  { prop: "actions", label: "操作", minWidth: 170, slot: "actions" }
];

export const menuColumns: ProTableColumn[] = [
  { prop: "menuName", label: "菜单名称", minWidth: 180 },
  { prop: "menuCode", label: "菜单编码", minWidth: 180 },
  { prop: "menuType", label: "类型", minWidth: 110, formatter: (row) => localizeMenuType(String(row.menuType ?? "")) },
  { prop: "routePath", label: "路由", minWidth: 180 },
  { prop: "permissionCode", label: "权限码", minWidth: 200 },
  { prop: "status", label: "状态", minWidth: 100, slot: "status" },
  { prop: "actions", label: "操作", minWidth: 170, slot: "actions" }
];

export const dataScopeColumns: ProTableColumn[] = [
  { prop: "scopeCode", label: "范围编码", minWidth: 120 },
  { prop: "scopeName", label: "范围名称", minWidth: 130 },
  { prop: "scopeType", label: "范围类型", minWidth: 112, formatter: (row) => localizeScopeType(String(row.scopeType ?? "")) },
  { prop: "scopeRuleJson", label: "适用数据边界", minWidth: 190, formatter: (row) => summarizeScopeRule(String(row.scopeType ?? ""), String(row.scopeRuleJson ?? "")) },
  { prop: "status", label: "状态", minWidth: 78, slot: "status" },
  { prop: "actions", label: "操作", minWidth: 116, slot: "actions" }
];

export const menuPermissionColumns: ProTableColumn[] = [
  { prop: "menuCode", label: "菜单编码", minWidth: 140 },
  { prop: "subjectType", label: "授权维度", minWidth: 96, formatter: (row) => localizeSubjectType(String(row.subjectType ?? "")) },
  { prop: "subjectLabel", label: "授权对象", minWidth: 140 },
  { prop: "buttonCodesSummary", label: "按钮权限", minWidth: 170 },
  { prop: "status", label: "状态", minWidth: 78, slot: "status" },
  { prop: "actions", label: "操作", minWidth: 116, slot: "actions" }
];

export const dataPermissionRuleColumns: ProTableColumn[] = [
  { prop: "resourceCode", label: "数据资源", minWidth: 140 },
  { prop: "subjectType", label: "维度", minWidth: 82, formatter: (row) => localizeSubjectType(String(row.subjectType ?? "")) },
  { prop: "subjectLabel", label: "授权对象", minWidth: 125 },
  { prop: "scopeType", label: "数据范围", minWidth: 118, slot: "scopeType" },
  { prop: "configSummary", label: "生效范围明细", minWidth: 175, slot: "configSummary" },
  { prop: "status", label: "状态", minWidth: 78, slot: "status" },
  { prop: "actions", label: "操作", minWidth: 112, slot: "actions" }
];

export const loginPolicyColumns: ProTableColumn[] = [
  { prop: "policyCode", label: "策略编码", minWidth: 120 },
  { prop: "policyName", label: "策略名称", minWidth: 130 },
  {
    prop: "channels",
    label: "登录方式",
    minWidth: 150,
    formatter: (row) => summarizeLoginChannels(row as unknown as IamLoginPolicyRow)
  },
  { prop: "sessionTimeoutMinutes", label: "超时(分)", minWidth: 86 },
  { prop: "maxFailedCount", label: "失败阈值", minWidth: 82 },
  { prop: "status", label: "状态", minWidth: 78, slot: "status" },
  { prop: "actions", label: "操作", minWidth: 116, slot: "actions" }
];

export const passwordPolicyColumns: ProTableColumn[] = [
  { prop: "policyCode", label: "策略编码", minWidth: 120 },
  { prop: "policyName", label: "策略名称", minWidth: 130 },
  {
    prop: "minLength",
    label: "口令规则",
    minWidth: 190,
    formatter: (row) => summarizePasswordRules(row as unknown as IamPasswordPolicyRow)
  },
  {
    prop: "passwordExpireDays",
    label: "口令有效期",
    minWidth: 96,
    formatter: (row) => (Number(row.passwordExpireDays ?? 0) <= 0 ? "永不过期" : `${row.passwordExpireDays} 天`)
  },
  { prop: "passwordHistoryLimit", label: "历史记忆", minWidth: 86 },
  { prop: "status", label: "状态", minWidth: 78, slot: "status" },
  { prop: "actions", label: "操作", minWidth: 116, slot: "actions" }
];
