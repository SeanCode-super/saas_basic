/**
 * 全站通用展示格式化工具：
 * 1) 消除原始 ISO 时间戳（2026-12-16T14:19:48.772 -> 2026-12-16 14:19:48）
 * 2) 统一常见业务/系统英文枚举与布尔值中文翻译
 * 3) 对主机绝对路径脱敏展示（隐藏本机 /Users/... 前缀）
 */

export function formatDateTime(value?: string | number | Date | null, withSeconds = true): string {
  if (value === undefined || value === null || value === "") return "-";
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "-";
    const pad = (n: number) => String(n).padStart(2, "0");
    const base = `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} ${pad(value.getHours())}:${pad(value.getMinutes())}`;
    return withSeconds ? `${base}:${pad(value.getSeconds())}` : base;
  }
  const raw = String(value).trim();
  if (!raw) return "-";
  const normalized = raw.replace("T", " ").replace(/(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/, "");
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
  SUPREME: "旗舰版"
};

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
