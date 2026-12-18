/**
 * Centralized hierarchical TanStack Query key factory across all enterprise SaaS domains.
 * Enforces deterministic cache invalidation and eliminates cross-view stale state.
 */
export const queryKeys = {
  auth: {
    all: ["auth"] as const,
    currentUser: () => ["auth", "current-user"] as const,
    sessions: () => ["auth", "sessions"] as const
  },
  menus: {
    all: ["menus"] as const,
    current: () => ["menus", "current"] as const,
    tree: (params?: Record<string, unknown>) => ["menus", "tree", params ?? {}] as const
  },
  tenants: {
    all: ["tenants"] as const,
    list: (params?: Record<string, unknown>) => ["tenants", "list", params ?? {}] as const,
    detail: (id: number | string) => ["tenants", "detail", id] as const,
    packages: () => ["tenants", "packages"] as const,
    extensions: (tenantId?: number) => ["tenants", "extensions", tenantId ?? 0] as const
  },
  organization: {
    all: ["organization"] as const,
    tree: (params?: Record<string, unknown>) => ["organization", "tree", params ?? {}] as const,
    entities: (params?: Record<string, unknown>) => ["organization", "entities", params ?? {}] as const,
    employees: (params?: Record<string, unknown>) => ["organization", "employees", params ?? {}] as const,
    positions: (orgId?: number) => ["organization", "positions", orgId ?? 0] as const
  },
  iam: {
    all: ["iam"] as const,
    users: (params?: Record<string, unknown>) => ["iam", "users", params ?? {}] as const,
    roles: (params?: Record<string, unknown>) => ["iam", "roles", params ?? {}] as const,
    permissions: (params?: Record<string, unknown>) => ["iam", "permissions", params ?? {}] as const,
    dataScopes: (params?: Record<string, unknown>) => ["iam", "data-scopes", params ?? {}] as const,
    security: () => ["iam", "security"] as const
  },
  workflow: {
    all: ["workflow"] as const,
    definitions: (params?: Record<string, unknown>) => ["workflow", "definitions", params ?? {}] as const,
    instances: (params?: Record<string, unknown>) => ["workflow", "instances", params ?? {}] as const,
    tasks: (params?: Record<string, unknown>) => ["workflow", "tasks", params ?? {}] as const
  },
  ai: {
    all: ["ai"] as const,
    models: () => ["ai", "models"] as const,
    presets: () => ["ai", "presets"] as const,
    agents: () => ["ai", "agents"] as const,
    knowledgeBases: () => ["ai", "knowledge", "bases"] as const,
    knowledgeDocs: (kbId?: number) => ["ai", "knowledge", "docs", kbId ?? 0] as const,
    knowledgeChunks: (docId?: number) => ["ai", "knowledge", "chunks", docId ?? 0] as const,
    ragTraces: (kbId?: number) => ["ai", "knowledge", "traces", kbId ?? 0] as const,
    ragEvalCases: (kbId?: number) => ["ai", "knowledge", "eval-cases", kbId ?? 0] as const,
    ragEvalRuns: (kbId?: number) => ["ai", "knowledge", "eval-runs", kbId ?? 0] as const,
    finetuneJobs: () => ["ai", "finetune", "jobs"] as const
  },
  system: {
    all: ["system"] as const,
    configs: (params?: Record<string, unknown>) => ["system", "configs", params ?? {}] as const,
    dicts: (params?: Record<string, unknown>) => ["system", "dicts", params ?? {}] as const,
    notices: (params?: Record<string, unknown>) => ["system", "notices", params ?? {}] as const,
    transportPolicy: () => ["system", "transport-policy"] as const
  },
  file: {
    all: ["file"] as const,
    storageStatus: () => ["file", "storage-status"] as const,
    storages: () => ["file", "storages"] as const,
    records: (params?: Record<string, unknown>) => ["file", "records", params ?? {}] as const
  },
  audit: {
    all: ["audit"] as const,
    logs: (params?: Record<string, unknown>) => ["audit", "logs", params ?? {}] as const,
    catalog: () => ["audit", "catalog"] as const
  },
  scheduler: {
    all: ["scheduler"] as const,
    jobs: (params?: Record<string, unknown>) => ["scheduler", "jobs", params ?? {}] as const,
    logs: (params?: Record<string, unknown>) => ["scheduler", "logs", params ?? {}] as const
  },
  integration: {
    all: ["integration"] as const,
    webhooks: (params?: Record<string, unknown>) => ["integration", "webhooks", params ?? {}] as const,
    deliveries: (params?: Record<string, unknown>) => ["integration", "deliveries", params ?? {}] as const,
    connectors: () => ["integration", "connectors"] as const
  },
  codegen: {
    all: ["codegen"] as const,
    tables: (params?: Record<string, unknown>) => ["codegen", "tables", params ?? {}] as const,
    projects: () => ["codegen", "projects"] as const
  },
  notify: {
    all: ["notify"] as const,
    inbox: (params?: Record<string, unknown>) => ["notify", "inbox", params ?? {}] as const,
    unreadCount: () => ["notify", "unread-count"] as const
  },
  monitor: {
    all: ["monitor"] as const,
    server: () => ["monitor", "server"] as const,
    apiStats: () => ["monitor", "api-stats"] as const,
    alerts: () => ["monitor", "alerts"] as const
  },
  crm: {
    all: ["crm"] as const,
    customers: (params?: Record<string, unknown>) => ["crm", "customers", params ?? {}] as const,
    leads: (params?: Record<string, unknown>) => ["crm", "leads", params ?? {}] as const,
    opportunities: (params?: Record<string, unknown>) => ["crm", "opportunities", params ?? {}] as const
  },
  erp: {
    all: ["erp"] as const,
    inventory: (params?: Record<string, unknown>) => ["erp", "inventory", params ?? {}] as const,
    orders: (params?: Record<string, unknown>) => ["erp", "orders", params ?? {}] as const
  },
  dashboard: {
    all: ["dashboard"] as const,
    summary: () => ["dashboard", "summary"] as const
  }
} as const;
