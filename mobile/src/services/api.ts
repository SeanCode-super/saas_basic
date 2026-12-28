import { request } from "./request";

export interface MobileUser {
  id: number;
  userId?: number;
  userPublicId?: string;
  sessionPublicId?: string;
  expireAt?: string;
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
  needResetPassword?: boolean;
}

export interface MobileWorkflowTask {
  id: number;
  taskId?: number;
  instanceId?: number;
  instanceNo?: string;
  instanceTitle?: string;
  title?: string;
  processName?: string;
  processTitle?: string;
  category?: string;
  nodeName?: string;
  nodeType?: string;
  assigneeName?: string;
  applicantName?: string;
  initiatorName?: string;
  status?: string;
  action?: string;
  comment?: string;
  finishTime?: string;
  createdAt?: string;
}

export interface MobileWorkflowTaskLog {
  id: number;
  instanceId?: number;
  taskId?: number;
  nodeName?: string;
  operatorId?: number;
  operatorName?: string;
  action?: string;
  actionLabel?: string;
  comment?: string;
  createdAt?: string;
}

export interface MobileWorkflowInstanceDetail {
  instance?: {
    id: number;
    instanceNo?: string;
    processCode?: string;
    processName?: string;
    title?: string;
    category?: string;
    initiatorId?: number;
    initiatorName?: string;
    status?: string;
    currentNodeName?: string;
    finishTime?: string;
    createdAt?: string;
  };
  formDataJson?: string;
  tasks?: MobileWorkflowTask[];
  logs?: MobileWorkflowTaskLog[];
}

export interface MobileWorkflowDefinition {
  id: number;
  name?: string;
  processName?: string;
  code?: string;
  processCode?: string;
  category?: string;
}

export interface MobileCustomer {
  id: number;
  customerCode?: string;
  name: string;
  industry?: string;
  level?: string;
  source?: string;
  mobile?: string;
  telephone?: string;
  email?: string;
  address?: string;
  dealStatus?: number;
  lockStatus?: number;
  ownerUserName?: string;
  isPool?: number;
  lastContactTime?: string;
  nextContactTime?: string;
  remark?: string;
  createdAt?: string;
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
  readStatus?: number;
  isRead?: boolean;
  read?: boolean;
  createdAt?: string;
}

export interface MobileNotificationPage {
  records: MobileNotification[];
  total: number;
  page: number;
  size: number;
  hasMore: boolean;
  unreadCount: number;
}

export interface MobileInventory {
  id: number;
  productId?: number;
  productCode?: string;
  productName: string;
  specification?: string;
  warehouseId?: number;
  warehouseName?: string;
  stockQuantity: number;
  lockedQuantity?: number;
  availableQuantity: number;
  minStock?: number;
  unit?: string;
  isLowStock?: boolean;
  totalValue?: number;
  updatedAt?: string;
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

export interface MobileAiEngineStatus {
  hasLiveModel: boolean;
  engineMode: string;
  activeModelId: string;
  activeModelName: string;
  activeVendor: string;
  registeredToolsCount: number;
  knowledgeBaseCount: number;
}

export interface MobileCopilotToolTrace {
  toolCode: string;
  toolName: string;
  success: boolean;
  summary: string;
  latencyMs?: number;
}

export interface MobileCopilotAction {
  label: string;
  type: string;
  routePath?: string;
  mobileRoutePath?: string;
  payload?: Record<string, any>;
}

export interface MobileCopilotChart {
  chartTitle?: string;
  rowCount?: number;
  chartXAxis?: string;
  chartSeriesField?: string;
  columnLabels?: Record<string, string>;
  rows?: Array<Record<string, any>>;
}

export interface MobileCopilotAskResponse {
  answer: string;
  engineMode: string;
  modelId: string;
  toolTraces: MobileCopilotToolTrace[];
  citations: Array<{ citationNo: number; docName: string; excerpt: string }>;
  chart?: MobileCopilotChart;
  actions: MobileCopilotAction[];
}

export interface MobileAiBriefing {
  greeting: string;
  roleLabel: string;
  generatedAt: string;
  engineMode: string;
  executiveSummary: string;
  metrics: Array<{ key: string; label: string; value: string; subText?: string; tone?: string }>;
  actionCards: Array<{
    id: string;
    priority: string;
    category: string;
    title: string;
    reason: string;
    primaryActionLabel: string;
    routePath?: string;
    mobileRoutePath?: string;
    aiPrompt?: string;
  }>;
}

export interface MobileWorkflowAiReview {
  instanceId: number;
  riskLevel: string;
  recommendation: string;
  confidenceScore: number;
  summary: string;
  checkItems: Array<{ code: string; title: string; status: string; detail: string }>;
  suggestedComment: string;
  citations?: Array<{ citationNo: number; docName: string; excerpt: string }>;
  engineMode?: string;
}

export interface MobileVisionExtractResponse {
  success: boolean;
  engineMode: string;
  modelId: string;
  preset: string;
  summary: string;
  extractedFields: Record<string, any>;
  rawText: string;
  guidance: string;
}

export interface MobileAudioTranscribeResponse {
  success: boolean;
  modelId: string;
  transcript: string;
  message: string;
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
  deployment?: {
    mode: string;
    airGapped: boolean;
    selfServiceActivationEnabled: boolean;
    multiWorkspaceSwitchEnabled: boolean;
    licenseStatus: string;
    licenseValid: boolean;
    licenseEdition?: string;
    licenseCustomerName?: string;
    licenseExpiresAt?: string | null;
    licenseDaysRemaining?: number | null;
  };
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
  workflowInstanceDetail: (id: number) =>
    request<MobileWorkflowInstanceDetail>({ url: `/api/workflow/instances/${id}`, silent: true }),
  cancelWorkflowInstance: (id: number, reason?: string) =>
    request<void>({ url: `/api/workflow/instances/${id}/cancel`, method: "POST", data: { reason: reason || "移动端申请人撤销" } }),
  urgeWorkflowInstance: (id: number) =>
    request<void>({ url: `/api/workflow/instances/${id}/urge`, method: "POST" }),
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
  returnCustomerToPool: (id: number, reason?: string) =>
    request<void>({
      url: `/api/crm/customers/${id}/return-to-pool`,
      method: "POST",
      data: reason ? { reason } : {}
    }),
  followUps: (customerId: number) =>
    request<MobileFollowUp[]>({ url: "/api/crm/follow-up-records", params: { bizType: "CUSTOMER", bizId: customerId }, silent: true }),
  addFollowUp: (bizId: number, followType: string, content: string) =>
    request<unknown>({ url: "/api/crm/follow-up-records", method: "POST", data: { bizType: "CUSTOMER", bizId, followType, content } }),
  crmQuickPhrases: () => request<string[]>({ url: "/api/crm/quick-phrases", silent: true }),

  // Contacts
  contacts: () => request<MobileContactUser[]>({ url: "/api/system/users", silent: true }),

  // Notify
  notifications: (params?: { category?: string; unreadOnly?: boolean; limit?: number }) =>
    request<MobileNotification[]>({ url: "/api/system/notify/my-messages", params, silent: true }),
  notificationsPage: (params?: { category?: string; unreadOnly?: boolean; page?: number; size?: number }) =>
    request<MobileNotificationPage>({ url: "/api/system/notify/my-messages/page", params, silent: true }),
  unreadCount: () => request<{ count?: number; unreadCount?: number }>({ url: "/api/system/notify/unread-count", silent: true }),
  markRead: (id: number) => request<void>({ url: `/api/system/notify/read/${id}`, method: "PUT" }),
  markAllRead: () => request<void>({ url: "/api/system/notify/read-all", method: "PUT" }),

  // ERP
  inventory: () => request<MobileInventory[]>({ url: "/api/erp/inventory", silent: true }),
  inventoryRecords: () =>
    request<
      Array<{
        id: number;
        productName?: string;
        warehouseName?: string;
        recordType?: string;
        changeQuantity?: number;
        quantity?: number;
        remark?: string;
        createdAt?: string;
      }>
    >({
      url: "/api/erp/inventory/records",
      silent: true
    }),
  adjustInventory: (payload: { productId: number; warehouseId: number; quantity: number; recordType: "IN" | "OUT"; remark?: string }) =>
    request<unknown>({ url: "/api/erp/inventory/adjust", method: "POST", data: payload }),

  // AI
  askKnowledge: (question: string) =>
    request<MobileRagAnswer>({ url: "/api/ai/knowledge/ask", method: "POST", data: { question, topK: 3 }, timeout: 30000 }),
  aiEngineStatus: () =>
    request<MobileAiEngineStatus>({ url: "/api/ai/engine/status", method: "GET", silent: true }),
  aiSuggestedPrompts: () =>
    request<string[]>({ url: "/api/ai/nl2sql/prompts", method: "GET", silent: true }),
  todayAiBriefing: () =>
    request<MobileAiBriefing>({ url: "/api/ai/briefing/today", method: "GET", silent: true }),
  copilotAsk: (payload: {
    messages: Array<{ role: string; content: string }>;
    enableTools?: boolean;
    enableRag?: boolean;
    pageRoute?: string;
    pageTitle?: string;
    attachmentImageBase64?: string;
    attachmentMimeType?: string;
  }) =>
    request<MobileCopilotAskResponse>({
      url: "/api/ai/copilot/ask",
      method: "POST",
      data: payload,
      timeout: 45000
    }),
  reviewWorkflowAi: (instanceId: number) =>
    request<MobileWorkflowAiReview>({
      url: `/api/ai/workflow-review/${instanceId}`,
      method: "POST",
      timeout: 30000,
      silent: true
    }),
  extractVisionAi: (payload: {
    imageBase64: string;
    mimeType?: string;
    preset?: string;
    customPrompt?: string;
  }) =>
    request<MobileVisionExtractResponse>({
      url: "/api/ai/multimodal/vision-extract",
      method: "POST",
      data: payload,
      timeout: 60000
    }),
  transcribeAudioAi: (payload: { audioBase64: string; format?: string; sceneHint?: string }) =>
    request<MobileAudioTranscribeResponse>({
      url: "/api/ai/multimodal/transcribe",
      method: "POST",
      data: payload,
      timeout: 45000
    }),
  exportTasks: () =>
    request<Array<{ id: number; taskName: string; exportFormat: string; status: string; traceCode?: string; createdAt?: string }>>({
      url: "/api/exports/tasks",
      silent: true
    }),
  submitExportTask: (payload: { taskName: string; sourceType: string; sourceCode: string; exportFormat: string; async?: boolean }) =>
    request<{ traceCode?: string }>({ url: "/api/exports/async", method: "POST", data: payload }),

  // Profile
  profile: () => request<MobileUser>({ url: "/api/iam/profile", silent: true }),
  updateProfile: (payload: { nickname: string; mobile?: string; email?: string }) =>
    request<MobileUser>({ url: "/api/iam/profile", method: "PUT", data: payload }),
  updatePassword: (oldPassword: string, newPassword: string) =>
    request<void>({ url: "/api/iam/profile/password", method: "PUT", data: { oldPassword, newPassword } }),
  mySessions: () => request<MobileSession[]>({ url: "/api/iam/profile/sessions", silent: true }),
  revokeSession: (sessionNo: string) =>
    request<void>({ url: `/api/iam/profile/sessions/${encodeURIComponent(sessionNo)}`, method: "DELETE" }),
  revokeOtherSessions: () =>
    request<void>({ url: "/api/iam/profile/sessions/others", method: "DELETE" }),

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
  dynamicCreate: (modelCode: string, data: Record<string, string>) =>
    request<unknown>({ url: `/api/dynamic/${modelCode}`, method: "POST", data }),
  dynamicDelete: (modelCode: string, id: number) =>
    request<void>({ url: `/api/dynamic/${modelCode}/${id}`, method: "DELETE" }),
  industryEntries: () =>
    request<MobileIndustryEntry[]>({ url: "/api/industry/workspace", params: { terminal: "mobile" }, silent: true })
};
