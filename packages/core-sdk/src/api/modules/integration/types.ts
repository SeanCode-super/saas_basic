export interface DatasourceRow {
  id: number;
  tenantId: number;
  code: string;
  name: string;
  type: string;
  usageType: string;
  host?: string;
  port?: number | null;
  databaseName?: string;
  username?: string;
  testStatus: string;
  status: string;
  lastTestedAt?: string;
  remark?: string;
}

export interface DatasourceProbeResult {
  id: number;
  code: string;
  name: string;
  testStatus: "PASSED" | "FAILED" | string;
  latencyMs: number;
  message: string;
  testedAt: string;
}

export interface DatasourceSavePayload {
  tenantId: number;
  code: string;
  name: string;
  type: string;
  usageType: string;
  host?: string;
  port?: number | null;
  databaseName?: string;
  username?: string;
  testStatus: string;
  status: string;
  remark?: string;
}

export interface MessageChannelItem {
  channelCode: string;
  channelName: string;
  status: string;
}

export interface MessageChannelsData {
  smsChannels: MessageChannelItem[];
  mailChannels: MessageChannelItem[];
  botChannels?: MessageChannelItem[];
}

export interface BotSendPayload {
  botType: "WECHAT_WORK" | "DINGTALK" | "FEISHU";
  webhookUrl: string;
  secret?: string;
  title: string;
  content: string;
  msgType?: string;
}

export interface BotSendResult {
  success: boolean;
  botType: string;
  messageId: string;
  message: string;
  durationMs: number;
  sendTime: string;
}

export interface SmsSendPayload {
  phone: string;
  channelCode: string;
  signName?: string;
  templateCode?: string;
  templateParams?: Record<string, any>;
}

export interface SmsSendResult {
  success: boolean;
  messageId: string;
  channelCode: string;
  phone: string;
  code: string;
  message: string;
  sentAt: string;
}

export interface MailSendPayload {
  to: string;
  subject: string;
  content: string;
  isHtml?: boolean;
  cc?: string;
}

export interface MailSendResult {
  success: boolean;
  messageId: string;
  to: string;
  subject: string;
  message: string;
  sentAt: string;
}

export interface MessageLogItem {
  id: string;
  type: "SMS" | "MAIL" | "BOT";
  target: string;
  channel: string;
  title: string;
  content: string;
  status: "SUCCESS" | "FAILED";
  messageId: string;
  responseMsg: string;
  costMillis: number;
  sentAt: string;
}

export interface PayOrderCreatePayload {
  orderNo: string;
  purpose: "SUBSCRIPTION" | "TOP_UP" | "PROPERTY_PAYMENT";
  currency: "CNY";
  amount: number;
  channel: "WECHAT" | "ALIPAY" | "MOCK_SANDBOX";
  subject?: string;
  description?: string;
}

export interface PayOrderRow {
  payTradeNo: string;
  orderNo: string;
  amount: number;
  channel: string;
  status: "PENDING" | "SUCCESS" | "REFUNDED" | "FAILED" | "EXPIRED" | "NOT_FOUND";
  purpose: PayOrderCreatePayload["purpose"];
  currency: string;
  durationDays?: number;
  payUrl?: string | null;
  qrCodeUrl?: string | null;
  expireAt: string;
  successAt?: string;
}

export interface OpenAppRow {
  id: number;
  tenantId: number;
  appKey: string;
  appSecret: string;
  appName: string;
  status: string;
  rateLimit: number;
  allowedPermissions?: string;
  remark?: string;
  createdAt: string;
}

export interface OpenAppSavePayload {
  id?: number;
  appName: string;
  status?: string;
  rateLimit?: number;
  allowedPermissions?: string;
  remark?: string;
}

export interface WebhookSubscriptionRow {
  id: number;
  publicId: string;
  subscriptionName: string;
  targetUrl: string;
  eventTypes: string;
  maskedSecret: string;
  rawSecretOnce?: string | null;
  status: string;
  timeoutMs: number;
  maxRetries: number;
  createdAt: string;
}

export interface WebhookSubscriptionSavePayload {
  subscriptionName: string;
  targetUrl: string;
  eventTypes?: string;
  secret?: string;
  timeoutMs?: number;
  maxRetries?: number;
}

export interface WebhookDeliveryRow {
  id: number;
  eventId: string;
  subscriptionId: number;
  eventType: string;
  targetUrl: string;
  httpStatus: number;
  responseExcerpt?: string;
  status: "SUCCESS" | "FAILED" | "DEAD_LETTER";
  retryCount: number;
  durationMs: number;
  deliveredAt: string;
  createdAt: string;
}
