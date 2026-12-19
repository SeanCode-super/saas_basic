/**
 * 通用移动端格式化与枚举本地化工具（纯平台层，无行业特定逻辑）
 */

export function safeDecodeURIComponent(value?: string | null, fallback = ""): string {
  if (typeof value !== "string" || value.length === 0) return fallback;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * 格式化 ISO 时间字符串（如 2026-12-19T08:30:45.123Z -> 2026-12-19 08:30）
 */
export function formatMobileTime(value?: string | null, withSeconds = false): string {
  if (!value) return "-";
  const cleaned = value
    .trim()
    .replace("T", " ")
    .replace(/\.\d+(?:Z|[+-]\d{2}:\d{2})?$/i, "")
    .replace(/(?:Z|[+-]\d{2}:\d{2})$/i, "");
  const len = withSeconds ? 19 : 16;
  return cleaned.length > len ? cleaned.slice(0, len) : cleaned;
}

/**
 * 将冗长 User-Agent 摘要化为可读的终端描述（如 iPhone · Safari）
 */
export function humanizeUserAgent(ua?: string | null): string {
  if (!ua || !ua.trim()) return "未知终端";
  const raw = ua.trim();
  const lower = raw.toLowerCase();

  let os = "";
  if (lower.includes("iphone")) os = "iPhone";
  else if (lower.includes("ipad")) os = "iPad";
  else if (lower.includes("android")) os = "Android";
  else if (lower.includes("harmonyos") || lower.includes("openharmony")) os = "HarmonyOS";
  else if (lower.includes("mac os x") || lower.includes("macintosh")) os = "macOS";
  else if (lower.includes("windows")) os = "Windows";
  else if (lower.includes("linux")) os = "Linux";

  let browser = "";
  if (lower.includes("micromessenger")) browser = "微信";
  else if (lower.includes("edg/") || lower.includes("edgios") || lower.includes("edga")) browser = "Edge";
  else if (lower.includes("opr/") || lower.includes("opera")) browser = "Opera";
  else if (lower.includes("firefox") || lower.includes("fxios")) browser = "Firefox";
  else if (lower.includes("chrome") || lower.includes("crios")) browser = "Chrome";
  else if (lower.includes("safari")) browser = "Safari";
  else if (lower.includes("python-urllib") || lower.includes("python-requests") || lower.includes("python")) {
    browser = "接口脚本客户端";
  } else if (lower.includes("curl")) browser = "curl";
  else if (lower.includes("postman")) browser = "Postman";
  else if (lower.includes("headless")) browser = "Headless";

  if (os && browser) return `${os} · ${browser}`;
  if (os) return os;
  if (browser) return browser;
  return raw.length > 32 ? `${raw.slice(0, 32)}…` : raw;
}

export const WORKFLOW_STATUS_LABELS: Record<string, string> = {
  PENDING: "待审批",
  RUNNING: "审批中",
  PROCESSING: "处理中",
  IN_PROGRESS: "审批中",
  COMPLETED: "已办结",
  APPROVED: "已通过",
  AGREED: "已同意",
  REJECTED: "已驳回",
  CANCELLED: "已撤回",
  CANCELED: "已撤回",
  WITHDRAWN: "已撤回",
  TERMINATED: "已终止",
  DELEGATED: "已委派",
  TRANSFERRED: "已转办",
  DRAFT: "草稿",
  RETURNED: "已退回",
  CC: "已抄送"
};

export function localizeWorkflowStatus(status?: string | null, fallback = "处理中"): string {
  if (!status || !status.trim()) return fallback;
  const key = status.trim().toUpperCase();
  return WORKFLOW_STATUS_LABELS[key] || status;
}

export function workflowStatusTagClass(status?: string | null, isPendingTab = false): string {
  const key = (status || "").trim().toUpperCase();
  if (key === "APPROVED" || key === "AGREED" || key === "COMPLETED") return "m-tag-success";
  if (key === "REJECTED" || key === "TERMINATED" || key === "RETURNED") return "m-tag-danger";
  if (key === "CANCELLED" || key === "CANCELED" || key === "WITHDRAWN" || key === "DRAFT") return "m-tag-neutral";
  if (key === "PENDING" || key === "RUNNING" || key === "PROCESSING" || key === "IN_PROGRESS" || isPendingTab) {
    return "m-tag-warn";
  }
  return "m-tag-brand";
}

export const INVENTORY_RECORD_TYPE_LABELS: Record<string, string> = {
  PURCHASE_IN: "采购入库",
  MANUAL_IN: "手动入库",
  RETURN_IN: "退货入库",
  TRANSFER_IN: "调拨入库",
  PRODUCTION_IN: "生产入库",
  IN: "入库",
  MANUAL_OUT: "手动出库",
  SALE_OUT: "销售出库",
  RETURN_OUT: "退货出库",
  TRANSFER_OUT: "调拨出库",
  LOSS_OUT: "报损出库",
  OUT: "出库",
  STOCK_CHECK: "库存盘点",
  AUDIT: "库存盘点",
  ADJUST: "库存调整"
};

export function localizeInventoryRecordType(recordType?: string | null): string {
  if (!recordType || !recordType.trim()) return "库存变动";
  const key = recordType.trim().toUpperCase();
  return INVENTORY_RECORD_TYPE_LABELS[key] || recordType;
}

export function isInboundInventoryType(recordType?: string | null): boolean {
  const key = (recordType || "").trim().toUpperCase();
  return key === "IN" || key.endsWith("_IN");
}

export function isOutboundInventoryType(recordType?: string | null): boolean {
  const key = (recordType || "").trim().toUpperCase();
  return key === "OUT" || key.endsWith("_OUT");
}

export function inventoryRecordTagClass(recordType?: string | null): string {
  if (isInboundInventoryType(recordType)) return "m-tag-success";
  if (isOutboundInventoryType(recordType)) return "m-tag-brand";
  return "m-tag-warn";
}

export const EXPORT_STATUS_LABELS: Record<string, string> = {
  PENDING: "排队中",
  PENDING_APPROVAL: "待审批",
  RUNNING: "生成中",
  PROCESSING: "生成中",
  SUCCESS: "已完成",
  COMPLETED: "已完成",
  FAILED: "已失败",
  REJECTED: "已驳回",
  CANCELLED: "已取消",
  EXPIRED: "已过期"
};

export function localizeExportStatus(status?: string | null): string {
  const key = (status || "").trim().toUpperCase();
  return EXPORT_STATUS_LABELS[key] || status || "处理中";
}

export function exportStatusTagClass(status?: string | null): string {
  const key = (status || "").trim().toUpperCase();
  if (key === "SUCCESS" || key === "COMPLETED") return "m-tag-success";
  if (key === "FAILED" || key === "REJECTED" || key === "EXPIRED") return "m-tag-danger";
  if (key === "PENDING" || key === "PENDING_APPROVAL") return "m-tag-warn";
  if (key === "CANCELLED") return "m-tag-neutral";
  return "m-tag-brand";
}

export const FOLLOW_TYPE_LABELS: Record<string, string> = {
  CALL: "电话沟通",
  PHONE: "电话沟通",
  WECHAT: "微信跟进",
  VISIT: "上门拜访",
  EMAIL: "邮件联系",
  MEETING: "会议面谈",
  SMS: "短信跟进",
  HANDOVER: "交接转派",
  APPOINTMENT: "预约带看",
  INVITATION: "邀约到访",
  FOLLOW_UP: "日常跟进",
  NOTE: "跟进备忘",
  OTHER: "其他跟进"
};

export function localizeFollowType(followType?: string | null): string {
  const key = (followType || "").trim().toUpperCase();
  return FOLLOW_TYPE_LABELS[key] || followType || "跟进记录";
}

export function localizeFollowContent(content?: string | null): string {
  if (!content) return "";
  return content
    .replace(/\bCANCELLED\b/g, "已取消")
    .replace(/\bCOMPLETED\b/g, "已完成")
    .replace(/\bCONFIRMED\b/g, "已确认")
    .replace(/\bSCHEDULED\b/g, "已预约")
    .replace(/\bPENDING\b/g, "待处理");
}
