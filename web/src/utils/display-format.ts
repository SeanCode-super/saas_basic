/**
 * 全站通用展示格式化工具：
 * 1) 消除原始 ISO 时间戳（2026-12-16T14:19:48.772 -> 2026-12-16 14:19:48）
 * 2) 统一常见业务/系统英文枚举与布尔值中文翻译
 * 3) 对主机绝对路径脱敏展示（隐藏本机 /Users/... 前缀）
 */

export function formatDateTime(value?: string | number | Date | null, withSeconds = true): string {
  if (value === undefined || value === null || value === "") return "-";
  const formatLocalDate = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, "0");
    const base = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    return withSeconds ? `${base}:${pad(d.getSeconds())}` : base;
  };
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "-" : formatLocalDate(value);
  }
  const raw = String(value).trim();
  if (!raw) return "-";
  // 若带显式时区后缀（如 Z 或 +00:00 / +08:00），按浏览器本地时区转换，避免 8 小时 UTC 偏移
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      return formatLocalDate(parsed);
    }
  }
  const normalized = raw.replace("T", " ").replace(/\.\d+$/, "");
  return withSeconds ? normalized.slice(0, 19) : normalized.slice(0, 16);
}

export function formatDateShort(value?: string | number | Date | null): string {
  const full = formatDateTime(value, false);
  return full === "-" ? "-" : full.slice(0, 10);
}

const COMMON_ENUM_LABELS: Record<string, string> = {
  // 通用状态
  ENABLED: "已启用",
  DISABLED: "已停用",
  ACTIVE: "正常",
  INACTIVE: "已停用",
  RUNNING: "运行中",
  STOPPED: "已停止",
  STARTING: "启动中",
  STOPPING: "停止中",
  COMPLETED: "已完成",
  SUCCESS: "成功",
  SUCCEEDED: "成功",
  FAILED: "失败",
  ERROR: "异常",
  PENDING: "待处理",
  PROCESSING: "处理中",
  QUEUED: "排队中",
  CANCELLED: "已取消",
  CANCELED: "已取消",
  APPROVED: "已通过",
  REJECTED: "已驳回",
  APPROVING: "审批中",
  DRAFT: "草稿",
  PUBLISHED: "已发布",
  ONLINE: "在线",
  OFFLINE: "离线",
  PASSED: "已通过",
  UNTESTED: "未测试",
  HEALTHY: "正常",
  UP: "正常",
  UNVERIFIED: "待检测",
  EXPIRED: "已过期",

  // 布尔值
  true: "是",
  false: "否",

  // 获客渠道 / 来源
  REFERRAL: "转介绍",
  ONLINE_AD: "线上推广",
  WALK_IN: "自然到访",
  EXHIBITION: "展会活动",
  PHONE: "电话咨询",
  COLD_CALL: "电话拓展",
  CALL: "电话",
  VISIT: "上门拜访",
  EMAIL: "邮件",
  INVITATION: "邀约",
  APPOINTMENT: "带看",
  HANDOVER: "交接",
  BANK_TRANSFER: "对公转账",
  WECHAT: "微信支付",
  ALIPAY: "支付宝",
  MOCK_SANDBOX: "沙箱测试",
  MOCK: "模拟通道",
  ALIYUN: "阿里云",
  TENCENT: "腾讯云",
  WECHAT_WORK: "企业微信",
  DINGTALK: "钉钉",
  FEISHU: "飞书",
  CHANNEL: "渠道报备",
  SELF_DEV: "顾问自拓",
  POOL: "公海认领",

  // 行业 / 分类
  REAL_ESTATE: "房地产",
  INTERNET: "互联网",
  MANUFACTURING: "制造业",
  FINANCE: "金融财务",
  OFFICE: "办公协同",
  COLLABORATION: "团队协同",
  MATERIAL: "生产物料",
  DEVICE: "智能设备",
  HR: "人事行政",
  IT: "信息技术",
  GENERAL: "通用",
  COMMON: "通用",
  BUSINESS: "业务库",
  REPORTING: "报表库",
  INTEGRATION: "集成中转",
  PLATFORM: "平台级",
  TENANT: "租户级",
  IAM: "账号权限",
  CRM: "客户管理",
  ERP: "进销存",
  FILE: "文件中心",
  SYSTEM: "系统设置",
  SCHEDULER: "任务调度",
  WORKFLOW: "审批流程",
  AUDIT: "安全审计",

  // 隔离 / 周期 / 协议 / 存储 / 审计
  SHARED_SCHEMA: "共享库隔离",
  SEPARATE_SCHEMA: "独立库隔离",
  DEDICATED_DB: "独享实例隔离",
  DAILY: "按日重置",
  MONTHLY: "按月重置",
  YEARLY: "按年重置",
  NEVER: "不重置",
  DIRECT_SERVER: "服务端直传",
  PRESIGNED_URL: "预签名直传",
  REPORT_EXPORT: "报表导出",
  UPLOAD: "文件上传",
  DOWNLOAD: "文件下载",
  DELETE: "删除",
  STRING: "文本",
  NUMBER: "数值",
  BOOLEAN: "开关",
  JSON: "结构化配置",
  IMAGE: "图片",
  BROWSER: "网页端",
  MOBILE: "移动端",
  MINIAPP: "小程序",
  MYSQL: "MySQL",
  POSTGRESQL: "PostgreSQL",
  ORACLE: "Oracle",
  HOST_PROCESS: "宿主机进程",
  DOCKER: "容器实例",
  JAVA: "Java 任务",
  HTTP: "HTTP 回调",
  SHELL: "脚本任务",
  WEBHOOK: "回调通知",
  ROUND_ROBIN: "轮询分发",
  FIRST: "首节点优先",
  FAILOVER: "故障转移",
  FIRE_NOW: "立即补偿执行",
  DO_NOTHING: "忽略本次",

  // 审批 / 审计类型
  LEAVE_REQUEST: "请假申请",
  EXPENSE_REIMBURSE: "费用报销",
  GENERAL_APPROVAL: "通用审批",
  DATA_PERMISSION_APPLY: "数据权限申请",
  LIFECYCLE: "生命周期",
  NL2SQL_EXECUTE: "智能取数查询",
  QUERY_DATA: "数据查询",
  HIGH: "高风险",
  CRITICAL: "严重风险",
  MEDIUM: "中风险",
  LOW: "低风险",
  LOCK_ACCOUNT: "锁定账号",
  REQUIRE_APPROVAL: "触发审批",
  REVOKE_SESSION: "强制下线",
  TRIGGER_MFA: "二次验证",
  PASSWORD: "账号密码",
  SMS: "短信验证",
  SSO: "单点登录",
  SYSTEM_DEVOPS: "运维中心",
  CREATE: "新增",
  UPDATE: "更新",
  ASSIGN: "分配",
  REPLACE: "替换配置",
  UPGRADE_APP: "升级应用",
  TOGGLE_APP_AUTHORIZATION: "调整应用授权",
  SUBSCRIBE_APP: "开通应用",
  BOOTSTRAP: "初始化",
  UNBLOCK: "解除封禁",
  BLOCK: "封禁拦截",
  DOWNLOAD_EXPORT: "下载导出",
  EXPORT_DATA: "导出数据",
  START: "启动",
  STATUS: "状态变更",
  AUTH: "身份认证",

  // 房产政策与微调
  FILING_PROTECTION_DAYS: "报备保护期",
  VISIT_PROTECT_DAYS: "带看保护期",
  POOL_RECLAIM_DAYS: "公海回收周期",
  ALPACA: "标准指令格式",
  SHAREGPT: "多轮对话格式",
  RAG_QA: "知识库问答",
  NL2SQL: "智能取数",
  SFT_CHAT: "指令对话",
  NL2SQL_HISTORY: "历史取数样本",
  LORA: "LoRA 微调",
  VERIFIED: "已核验",
  MANUAL: "人工标注",
  BASIC: "基础版",
  STANDARD: "标准版",
  PROFESSIONAL: "专业版",
  ENTERPRISE: "企业版",
  SUPREME: "旗舰版",

  // 扩展枚举（工作流 / 审计 / 权限 / 文件 / 房产 / AI）
  LEAVE: "请假申请",
  EXPENSE: "费用报销",
  URGENT: "紧急",
  NORMAL: "普通",
  MODIFIED: "已变更",
  ADDED: "已新增",
  REMOVED: "已移除",
  USER_AVATAR: "用户头像",
  EXPORT: "数据导出",
  DYNAMIC: "动态业务",
  ORGANIZATION: "组织与成员",
  ALL: "全部数据",
  SELF: "仅本人数据",
  DEPT: "本部门数据",
  DEPT_AND_SUB: "本部门及下级",
  CUSTOM: "自定义部门",
  PLATFORM_ADMIN: "平台管理员",
  OPENAI_COMPATIBLE: "OpenAI 兼容接口",
  RAG_RULE_ANALYTICS: "知识库规则诊断",
  RULE_BRUTE_FORCE: "暴力破解防护",
  RULE_EXPORT_BURST: "高频敏感导出预警",
  RULE_PRIV_ESCALATION: "越权提权检测",
  RULE_GEO_ANOMALY: "异地异常登录检测",
  AI_DEAL_COPILOT: "AI 谈单分析",
  UPDATE_OPPORTUNITY: "更新客户商机",
  OPPORTUNITY_DROP_TO_POOL: "商机退回公海",
  LEAD_DISPATCH: "客资线索分配",
  UNIT_CREATE: "录入房源",
  PROJECT_UPSERT: "维护项目资料",
  RE_OPPORTUNITY: "客户商机",
  RE_UNIT: "在售房源",
  RE_PROJECT: "在售项目",
  STARTEVENT: "流程起点",
  USERTASK: "人工审批节点",
  SEQUENCEFLOW: "流转连线",
  ENDEVENT: "流程结束",
  EXCLUSIVEGATEWAY: "条件分支网关"
};

const ENTITY_TABLE_LABELS: Record<string, string> = {
  iam_role: "角色档案",
  iam_user: "用户账号",
  iam_department: "组织部门",
  iam_employee: "员工档案",
  iam_position: "岗位体系",
  iam_menu: "菜单资源",
  iam_role_api: "角色接口权限",
  wf_process_instance: "审批单据",
  wf_process_definition: "审批流程模版",
  sys_dict_type: "数据字典",
  sys_config: "系统参数",
  biz_re_work_plan: "工作计划",
  biz_re_opportunity: "购房商机",
  biz_re_project: "在售项目",
  biz_re_unit: "房源销控",
  plat_tenant: "企业租户",
  plat_tenant_app: "应用订阅",
  nl2sql_query: "智能取数查询",
  organizationentity: "组织架构",
  role_user: "成员角色分配",
  re_opportunity: "购房商机",
  re_unit: "在售房源",
  re_project: "在售项目"
};

export function maskPhone(value?: string | null): string {
  if (!value) return "-";
  const raw = String(value).trim();
  if (!raw) return "-";
  return raw.replace(/\b(1[3-9]\d)\d{4}(\d{4})\b/g, "$1****$2");
}

export function formatUserDisplay(value?: string | null): string {
  if (!value) return "-";
  const raw = String(value).trim().replace(/^@/, "");
  const lower = raw.toLowerCase();
  if (lower === "admin") return "系统管理员";
  if (lower === "scheduler") return "定时任务引擎";
  if (lower === "lead_gateway") return "线索接入网关";
  if (lower === "system") return "平台系统";
  return raw;
}

export function formatEntityTableName(value?: string | null): string {
  if (!value) return "-";
  const raw = String(value).trim();
  if (!raw) return "-";
  const lower = raw.toLowerCase();
  if (ENTITY_TABLE_LABELS[lower]) return ENTITY_TABLE_LABELS[lower];
  // 处理 "OrganizationEntity: 01a27ea0-..." 或 "role_user: 22" 形式
  const match = raw.match(/^([A-Za-z0-9_]+)\s*[:#]\s*(.+)$/);
  if (match) {
    const prefix = ENTITY_TABLE_LABELS[match[1].toLowerCase()] || formatEnumLabel(match[1]);
    const idPart = match[2].length > 12 ? `${match[2].slice(0, 8)}…` : match[2];
    return `${prefix} #${idPart}`;
  }
  return formatEnumLabel(raw);
}

export function formatEnumLabel(value?: unknown, customMap?: Record<string, string>): string {
  if (value === undefined || value === null || value === "") return "-";
  const raw = String(value).trim();
  if (!raw) return "-";
  if (customMap && customMap[raw] !== undefined) return customMap[raw];
  if (COMMON_ENUM_LABELS[raw] !== undefined) return COMMON_ENUM_LABELS[raw];
  const upper = raw.toUpperCase();
  if (customMap && customMap[upper] !== undefined) return customMap[upper];
  if (COMMON_ENUM_LABELS[upper] !== undefined) return COMMON_ENUM_LABELS[upper];
  return raw;
}

export function maskHostPath(value?: string | null): string {
  if (!value) return "-";
  const trimmed = String(value).trim();
  if (!trimmed) return "-";
  return trimmed
    .replace(/\/Users\/[^/\s]+\/ideaProject\/saas_basics\/?/gi, "./")
    .replace(/\/Users\/[^/\s]+\//gi, "~/")
    .replace(/\/home\/[^/\s]+\//gi, "~/")
    .replace(/[A-Za-z]:\\Users\\[^\\\s]+\\/gi, "~\\")
    .replace(/^\.\/$/, ".");
}
