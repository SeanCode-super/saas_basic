export interface IamOverview {
  modelLayers: string[];
  capabilities: string[];
  counters: Record<string, number>;
}

export interface IamMenuRow {
  id: number;
  tenantId: number;
  parentId: number;
  appCode?: string;
  menuType: string;
  menuCode: string;
  menuName: string;
  routePath?: string;
  activeMenu?: string;
  redirect?: string;
  componentPath?: string;
  componentName?: string;
  permissionCode?: string;
  icon?: string;
  visible: boolean;
  keepAlive: boolean;
  isFrame?: boolean;
  frameSrc?: string;
  isAffix?: boolean;
  sortNo: number;
  status: string;
  metaJson?: string;
  remark?: string;
}

export interface IamMenuSavePayload {
  tenantId: number;
  parentId?: number;
  appCode?: string;
  menuType: string;
  menuCode: string;
  menuName: string;
  routePath?: string;
  activeMenu?: string;
  redirect?: string;
  componentPath?: string;
  componentName?: string;
  permissionCode?: string;
  icon?: string;
  visible: boolean;
  keepAlive: boolean;
  isFrame?: boolean;
  frameSrc?: string;
  isAffix?: boolean;
  sortNo?: number;
  status: string;
  metaJson?: string;
  remark?: string;
}

export type IamDepartmentType = "GROUP" | "COMPANY" | "REGION" | "DEPARTMENT" | "STORE" | "TEAM";

export interface IamDepartmentRow {
  id: number;
  tenantId: number;
  parentId: number;
  deptCode: string;
  deptName: string;
  deptFullName: string;
  deptType?: IamDepartmentType | string;
  legalEntityCode?: string;
  treePath?: string;
  treeLevel?: number;
  leaderUserId: number;
  leaderName?: string;
  childCount?: number;
  employeeCount?: number;
  status: string;
  sortNo: number;
  remark?: string;
}

export interface IamDepartmentSavePayload {
  tenantId: number;
  parentId: number;
  deptCode: string;
  deptName: string;
  deptFullName: string;
  deptType?: IamDepartmentType | string;
  legalEntityCode?: string;
  leaderUserId: number;
  status: string;
  sortNo: number;
  remark?: string;
}

export interface IamPositionRow {
  id: number;
  tenantId: number;
  positionCode: string;
  positionName: string;
  positionLevel: string;
  employeeCount?: number;
  status: string;
  sortNo: number;
  remark?: string;
}

export interface IamPositionSavePayload {
  tenantId: number;
  positionCode: string;
  positionName: string;
  positionLevel?: string;
  status: string;
  sortNo: number;
  remark?: string;
}

export interface IamEmployeeRow {
  id: number;
  tenantId: number;
  employeeNo: string;
  employeeName: string;
  deptId: number;
  deptName: string;
  deptFullName?: string;
  positionId: number;
  positionName: string;
  mobile?: string;
  email?: string;
  gender?: string;
  hireDate?: string;
  boundUserCount?: number;
  employeeStatus: string;
  remark?: string;
}

export interface IamEmployeeSavePayload {
  tenantId: number;
  employeeNo: string;
  employeeName: string;
  deptId: number;
  positionId: number;
  mobile?: string;
  email?: string;
  gender?: string;
  hireDate?: string;
  employeeStatus: string;
  remark?: string;
}

export interface IamEmployeeTransferPayload {
  deptId: number;
  positionId: number;
  remark?: string;
}

export interface IamUserRow {
  id: number;
  publicId: string;
  tenantId: number;
  userCode: string;
  username: string;
  nickname: string;
  employeeId: number;
  userType: string;
  status: string;
  mobile?: string;
  email?: string;
  remark?: string;
}

export interface IamUserSavePayload {
  tenantId: number;
  userCode: string;
  username: string;
  nickname: string;
  employeeId?: number;
  userType: string;
  status: string;
  mobile?: string;
  email?: string;
  password?: string;
  needResetPassword?: boolean;
  remark?: string;
}

export interface IamRoleRow {
  id: number;
  tenantId: number;
  roleGroupId: number;
  roleCode: string;
  roleName: string;
  roleType: string;
  dataScopeType: string;
  status: string;
  system: boolean;
  sortNo: number;
  remark?: string;
}

export interface IamRoleSavePayload {
  tenantId: number;
  roleGroupId?: number;
  roleCode: string;
  roleName: string;
  roleType: string;
  dataScopeType: string;
  status: string;
  system?: boolean;
  sortNo?: number;
  remark?: string;
}

export interface IamApiResourceRow {
  id: number;
  tenantId: number;
  resourceCode: string;
  resourceName: string;
  httpMethod: string;
  urlPattern: string;
  authRequired: boolean;
  status: string;
  remark?: string;
}

export interface IamApiResourceSavePayload {
  tenantId: number;
  resourceCode: string;
  resourceName: string;
  httpMethod: string;
  urlPattern: string;
  authRequired: boolean;
  status: string;
  remark?: string;
}

export interface IamDataScopeRow {
  id: number;
  tenantId: number;
  scopeCode: string;
  scopeName: string;
  scopeType: string;
  scopeRuleJson?: string;
  status: string;
  remark?: string;
}

export interface IamMenuPermissionRow {
  id: number;
  tenantId: number;
  menuId: number;
  menuCode: string;
  subjectType: string;
  subjectValue: string;
  buttonCodesJson?: string;
  status: string;
  remark?: string;
}

export interface IamMenuPermissionSavePayload {
  tenantId: number;
  menuId: number;
  menuCode?: string;
  subjectType: string;
  subjectValue: string;
  buttonCodesJson?: string;
  status: string;
  remark?: string;
}

export interface IamMenuGrantItemPayload {
  menuId: number;
  actionCodes: string[];
}

export interface IamMenuSubjectGrantSavePayload {
  subjectType: string;
  subjectValue: string;
  grants: IamMenuGrantItemPayload[];
}

export interface IamDataPermissionRuleRow {
  id: number;
  tenantId: number;
  resourceCode: string;
  resourceName: string;
  subjectType: string;
  subjectValue: string;
  scopeType: string;
  configJson?: string;
  status: string;
  remark?: string;
}

export interface IamDataPermissionRuleSavePayload {
  tenantId: number;
  resourceCode: string;
  resourceName: string;
  subjectType: string;
  subjectValue: string;
  scopeType: string;
  configJson?: string;
  status: string;
  remark?: string;
}

export interface IamDataScopeSavePayload {
  tenantId: number;
  scopeCode: string;
  scopeName: string;
  scopeType: string;
  scopeRuleJson?: string;
  status: string;
  remark?: string;
}

export interface IamLoginPolicyRow {
  id: number;
  tenantId: number;
  policyCode: string;
  policyName: string;
  allowPasswordLogin: boolean;
  allowSmsLogin: boolean;
  allowEmailLogin: boolean;
  allowSocialLogin: boolean;
  forceMfa: boolean;
  sessionTimeoutMinutes: number;
  maxFailedCount: number;
  lockMinutes: number;
  ipAllowlistJson?: string;
  deviceTrustDays: number;
  status: string;
  remark?: string;
}

export interface IamLoginPolicySavePayload {
  tenantId: number;
  policyCode: string;
  policyName: string;
  allowPasswordLogin: boolean;
  allowSmsLogin: boolean;
  allowEmailLogin: boolean;
  allowSocialLogin: boolean;
  forceMfa: boolean;
  sessionTimeoutMinutes: number;
  maxFailedCount: number;
  lockMinutes: number;
  ipAllowlistJson?: string;
  deviceTrustDays: number;
  status: string;
  remark?: string;
}

export interface IamPasswordPolicyRow {
  id: number;
  tenantId: number;
  policyCode: string;
  policyName: string;
  minLength: number;
  maxLength: number;
  requireUppercase: boolean;
  requireLowercase: boolean;
  requireNumber: boolean;
  requireSpecial: boolean;
  passwordHistoryLimit: number;
  passwordExpireDays: number;
  tempPasswordExpireHours: number;
  status: string;
  remark?: string;
}

export interface IamPasswordPolicySavePayload {
  tenantId: number;
  policyCode: string;
  policyName: string;
  minLength: number;
  maxLength: number;
  requireUppercase: boolean;
  requireLowercase: boolean;
  requireNumber: boolean;
  requireSpecial: boolean;
  passwordHistoryLimit: number;
  passwordExpireDays: number;
  tempPasswordExpireHours: number;
  status: string;
  remark?: string;
}

export interface StatusPayload {
  status: string;
}

export interface UserRoleAssignment {
  userId: number;
  tenantId: number;
  roleIds: number[];
}

export interface RoleApiAssignment {
  roleId: number;
  tenantId: number;
  apiResourceIds: number[];
}

export interface RoleUserAssignment {
  roleId: number;
  tenantId: number;
  userIds: number[];
}

export interface UserPermissionInspection {
  userId: number;
  username: string;
  nickname: string;
  employeeId?: number;
  employeeName?: string;
  departmentId?: number;
  departmentName?: string;
  positionId?: number;
  positionName?: string;
  companyDepartmentId?: number;
  companyDepartmentName?: string;
  roles: Array<{
    id: number;
    roleCode: string;
    roleName: string;
    roleType: string;
    status: string;
  }>;
  menus: Array<{
    id: number;
    parentId: number;
    menuCode: string;
    menuName: string;
    menuType: string;
    path: string;
    icon?: string;
  }>;
  buttonPermissions: string[];
  dataScopeRules: Array<{
    id: number;
    resourceCode: string;
    resourceName: string;
    scopeType: string;
    subjectType: string;
    subjectValue: string;
    resolvedDepartmentIds: number[];
    configSummary: string;
  }>;
}

export interface PermissionSimulationRequest {
  userId: number;
  actionCode?: string;
  menuCode?: string;
  targetDepartmentId?: number;
}

export interface PermissionSimulationResponse {
  overallGranted: boolean;
  actionGranted: boolean;
  dataScopeGranted: boolean;
  scopeType: string;
  allowedDepartmentIds: number[];
  matchedRoles: string[];
  decisionTrace: string[];
  simulatedSqlCondition: string;
}

export interface SecurityBaselineData {
  minLength: number;
  maxLength: number;
  requireUppercase: boolean;
  requireLowercase: boolean;
  requireNumber: boolean;
  requireSpecial: boolean;
  passwordHistory: number;
  sessionTimeoutMinutes: number;
  forceMfa: boolean;
  maxFailedCount: number;
  lockMinutes: number;
}

export interface SecurityBaselineSavePayload {
  minLength: number;
  maxLength?: number;
  requireUppercase?: boolean;
  requireLowercase?: boolean;
  requireNumber?: boolean;
  requireSpecial: boolean;
  passwordHistory: number;
  sessionTimeoutMinutes: number;
  forceMfa: boolean;
  maxFailedCount?: number;
  lockMinutes?: number;
}

export interface DataPermissionSqlPreviewRequest {
  sql: string;
  resourceCode?: string;
  tenantId?: number;
}

export interface DataPermissionSqlPreviewResponse {
  originalSql: string;
  rewrittenSql: string;
  scopeType: string;
  tenantId: number;
  elapsedMicros: number;
}

