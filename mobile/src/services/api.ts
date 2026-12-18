import { request } from "./request";

export interface MobileUser {
  id: number;
  userId?: number;
  tenantId: number;
  tenantCode: string;
  tenantName?: string;
  username: string;
  nickname: string;
  mobile?: string;
  email?: string;
  avatarUrl?: string;
  userType?: string;
  roleIds?: number[];
  roles?: string[];
  permissions?: string[];
  featureFlags?: string[];
}

export interface MobileWorkflowTask {
  id: number;
  taskId?: number;
  instanceId?: number;
  instanceNo?: string;
  instanceTitle?: string;
  title?: string;
  processTitle?: string;
  nodeName?: string;
  applicantName?: string;
  initiatorName?: string;
  status?: string;
  createdAt?: string;
}

export interface MobileWorkflowDefinition {
  id: number;
  name: string;
  code?: string;
  category?: string;
}

export interface MobileCustomer {
  id: number;
  customerCode?: string;
  name: string;
  industry?: string;
  level?: string;
  mobile?: string;
  ownerUserName?: string;
  isPool?: number;
}

export interface MobileFollowUp {
  id: number;
  followType: string;
  content: string;
  contactUserName?: string;
  createdAt?: string;
}

export interface MobileContactUser {
  id: number;
  username: string;
  nickname: string;
  mobile?: string;
  phone?: string;
  email?: string;
  deptName?: string;
  positionName?: string;
}

export interface MobileNotification {
  id: number;
  title: string;
  content?: string;
  category?: string;
  isRead?: boolean;
  read?: boolean;
  createdAt?: string;
}

export interface MobileInventory {
  id: number;
  productCode?: string;
  productName: string;
  warehouseName?: string;
  stockQuantity: number;
  availableQuantity: number;
  unit?: string;
  isLowStock?: boolean;
}

export interface MobileSession {
  sessionNo: string;
  loginIp?: string;
  userAgent?: string;
  loginTime?: string;
  isCurrent?: boolean;
}

export interface MobileRagAnswer {
  question: string;
  answer: string;
  engine?: string;
  latencyMs?: number;
  citations?: Array<{ citationNo: number; docName: string; excerpt: string }>;
}

export interface MobileIndustryEntry {
  code: string;
  name: string;
  kind: string;
  columns?: Array<{ key: string; label: string }>;
}

export interface MobilePortalEntry {
  tenantCode: string;
  clientId: string;
  clientName?: string;
  portalTitle?: string;
  welcomeTitle?: string;
  logoUrl?: string;
}

export const mobileApi = {
  portalEntry: (params: { tenantCode?: string; terminalCode?: string }) =>
    request<MobilePortalEntry>({
      url: "/api/portal/entry",
      method: "GET",
      params,
      silent: true
    }),
  login: (payload: {
    tenantCode?: string;
    clientId?: string;
    terminalCode?: string;
    totpCode?: string;
    username: string;
    password: string;
  }) =>
    request<{ accessToken: string; refreshToken?: string; currentUser?: MobileUser }>({
      url: "/api/auth/login",
      method: "POST",
      data: payload
    }),
  me: () => request<MobileUser>({ url: "/api/auth/me", method: "GET", silent: true }),
  logout: () => request<void>({ url: "/api/auth/logout", method: "POST", silent: true }),

  // Workflow
  pendingTasks: () => request<MobileWorkflowTask[]>({ url: "/api/workflow/tasks/pending", silent: true }),
  completedTasks: () => request<MobileWorkflowTask[]>({ url: "/api/workflow/tasks/completed", silent: true }),
  myInstances: () => request<MobileWorkflowTask[]>({ url: "/api/workflow/instances", params: { onlyMine: true }, silent: true }),
  definitions: () => request<MobileWorkflowDefinition[]>({ url: "/api/workflow/definitions", silent: true }),
  handleTask: (taskId: number, action: "AGREE" | "REJECT", comment: string) =>
    request<void>({ url: `/api/workflow/tasks/${taskId}/handle`, method: "POST", data: { action, comment } }),
  startWorkflow: (definitionId: number, title: string, formDataJson: string) =>
    request<unknown>({ url: "/api/workflow/instances/start", method: "POST", data: { definitionId, title, formDataJson } }),

  // CRM
  crmStats: () => request<Record<string, number>>({ url: "/api/crm/statistics", silent: true }),
  customers: (isPool: number, keyword?: string) =>
    request<MobileCustomer[]>({ url: "/api/crm/customers", params: { isPool, keyword }, silent: true }),
  claimCustomer: (id: number) => request<void>({ url: `/api/crm/customers/${id}/claim`, method: "POST" }),
  followUps: (customerId: number) =>
    request<MobileFollowUp[]>({ url: "/api/crm/follow-up-records", params: { bizType: "CUSTOMER", bizId: customerId }, silent: true }),
  addFollowUp: (bizId: number, followType: string, content: string) =>
    request<unknown>({ url: "/api/crm/follow-up-records", method: "POST", data: { bizType: "CUSTOMER", bizId, followType, content } }),

  // Contacts
  contacts: () => request<MobileContactUser[]>({ url: "/api/system/users", silent: true }),

  // Notify
  notifications: () => request<MobileNotification[]>({ url: "/api/system/notify/my-messages", silent: true }),
  unreadCount: () => request<{ count?: number; unreadCount?: number }>({ url: "/api/system/notify/unread-count", silent: true }),
  markRead: (id: number) => request<void>({ url: `/api/system/notify/read/${id}`, method: "PUT" }),
  markAllRead: () => request<void>({ url: "/api/system/notify/read-all", method: "PUT" }),

  // ERP
  inventory: () => request<MobileInventory[]>({ url: "/api/erp/inventory", silent: true }),

  // AI
  askKnowledge: (question: string) =>
    request<MobileRagAnswer>({ url: "/api/ai/knowledge/ask", method: "POST", data: { question, topK: 3 } }),

  // Profile
  profile: () => request<MobileUser>({ url: "/api/iam/profile", silent: true }),
  updateProfile: (payload: { nickname: string; mobile?: string; email?: string }) =>
    request<MobileUser>({ url: "/api/iam/profile", method: "PUT", data: payload }),
  updatePassword: (oldPassword: string, newPassword: string) =>
    request<void>({ url: "/api/iam/profile/password", method: "PUT", data: { oldPassword, newPassword } }),
  mySessions: () => request<MobileSession[]>({ url: "/api/iam/profile/sessions", silent: true }),
  revokeSession: (sessionNo: string) =>
    request<void>({ url: `/api/iam/profile/sessions/${encodeURIComponent(sessionNo)}`, method: "DELETE" }),

  // Dynamic & Industry
  dynamicMeta: (modelCode: string) =>
    request<{ modelName: string; fields?: Array<{ fieldCode: string; fieldName: string }> }>({
      url: `/api/dynamic/${modelCode}/meta`,
      silent: true
    }),
  dynamicPage: (modelCode: string) =>
    request<{ records: Array<Record<string, unknown>> }>({
      url: `/api/dynamic/${modelCode}/page`,
      method: "POST",
      data: { page: 1, size: 30 },
      silent: true
    }),
  industryEntries: () =>
    request<MobileIndustryEntry[]>({ url: "/api/industry/workspace", params: { terminal: "mobile" }, silent: true })
};
