import { createRequestId } from "@saas-basics/core-sdk";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { KeyRound, Plus, RefreshCw, RotateCcw, Send, Trash2, Zap } from "lucide-react";
import {
  clearMessageLogs,
  createDatasource,
  createPayOrder,
  createWebhookSubscription,
  deleteOpenApp,
  deleteWebhookSubscription,
  fetchDatasources,
  fetchMessageChannels,
  fetchMessageLogs,
  fetchOpenApps,
  fetchPayOrders,
  fetchWebhookDeliveries,
  fetchWebhookSubscriptions,
  getPayOrderStatus,
  mockPaySuccess,
  probeAllDatasources,
  probeDatasource,
  refundPayOrder,
  regenerateOpenAppSecret,
  replayWebhookDelivery,
  saveOpenApp,
  sendTestMail,
  sendTestSms,
  sendTestWebhook,
  type DatasourceRow,
  type MessageLogItem,
  type OpenAppRow,
  type PayOrderRow,
  type WebhookDeliveryRow,
  type WebhookSubscriptionRow
} from "@saas-basics/core-sdk/api/integration";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { formatDateTime } from "@saas-basics/shared-domain";
import {
  Button,
  ControlSurface,
  Input,
  KpiStrip,
  ModalDialog,
  ProDataTable,
  SegmentedTabs,
  StatusBadge,
  SurfaceCard,
  Textarea
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";

export type IntegrationTabKey = "overview" | "connection" | "callback" | "message" | "pay" | "openapp";

export function IntegrationView({ initialTab = "overview" }: { initialTab?: IntegrationTabKey }) {
  const qc = useQueryClient();
  const tenantId = useAuthStore((s) => s.currentUser?.tenantId ?? 1);
  const canWrite = useAuthStore((s) => s.hasPermission("integration:datasource:write"));
  const [tab, setTab] = useState<IntegrationTabKey>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const [dsModalOpen, setDsModalOpen] = useState(false);
  const [dsForm, setDsForm] = useState({ code: "", name: "", type: "MYSQL", usageType: "ANALYTICS", host: "127.0.0.1", port: 3306, databaseName: "", username: "" });

  const [whModalOpen, setWhModalOpen] = useState(false);
  const [whForm, setWhForm] = useState({ subscriptionName: "", targetUrl: "https://httpbin.org/post", eventTypes: "iam.user.created,crm.deal.won", timeoutMs: 5000, maxRetries: 3 });

  const [appModalOpen, setAppModalOpen] = useState(false);
  const [appForm, setAppForm] = useState({ appName: "", rateLimit: 120, allowedPermissions: "read:all", remark: "" });

  const [smsPhone, setSmsPhone] = useState("13800138000");
  const [mailForm, setMailForm] = useState({ to: "ops@example.com", subject: "天枢平台消息通道连通性测试", content: "这是一条来自企业消息网关的测试邮件。" });
  const sandbox = import.meta.env.DEV && useAuthStore.getState().hasPermission("integration:pay:create");
  const [payForm, setPayForm] = useState({ amount: 99, subject: "预付余额充值测试" });
  const retryOrder = useRef<{ key: string; orderNo: string } | undefined>(undefined);

  const dsQ = useQuery({ queryKey: ["integration", "datasources"], queryFn: fetchDatasources });
  const whSubsQ = useQuery({ queryKey: ["integration", "wh-subs"], queryFn: fetchWebhookSubscriptions });
  const whDelivQ = useQuery({ queryKey: ["integration", "wh-deliv"], queryFn: fetchWebhookDeliveries, enabled: tab === "callback" || tab === "overview" });
  const msgChQ = useQuery({ queryKey: ["integration", "msg-ch"], queryFn: fetchMessageChannels, enabled: tab === "message" });
  const msgLogsQ = useQuery({ queryKey: ["integration", "msg-logs"], queryFn: fetchMessageLogs, enabled: tab === "message" });
  const payQ = useQuery({ queryKey: ["integration", "pay-orders"], queryFn: fetchPayOrders, enabled: tab === "pay" || tab === "overview" });
  const appsQ = useQuery({ queryKey: ["integration", "open-apps"], queryFn: fetchOpenApps, enabled: tab === "openapp" || tab === "overview" });

  const createDsMut = useMutation({
    mutationFn: () => createDatasource({ tenantId, ...dsForm, testStatus: "UNTESTED", status: "ENABLED" }),
    onSuccess: () => {
      toast.success("外部数据源已登记");
      setDsModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["integration", "datasources"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "创建数据源失败"))
  });

  const probeDsMut = useMutation({
    mutationFn: (id: number) => probeDatasource(id),
    onSuccess: (res) => {
      if (res.testStatus === "PASSED") toast.success(`${res.name} 探测通过 (${res.latencyMs}ms)`);
      else toast.error(`${res.name} 探测失败：${res.message}`);
      void qc.invalidateQueries({ queryKey: ["integration", "datasources"] });
    }
  });

  const probeAllMut = useMutation({
    mutationFn: probeAllDatasources,
    onSuccess: (list) => {
      toast.success(`批量健康检查完成：共 ${list.length} 个数据源`);
      void qc.invalidateQueries({ queryKey: ["integration", "datasources"] });
    }
  });

  const createWhMut = useMutation({
    mutationFn: () => createWebhookSubscription(whForm),
    onSuccess: () => {
      toast.success("CloudEvents Webhook 订阅已创建");
      setWhModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["integration", "wh-subs"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "创建 Webhook 失败"))
  });

  const testWhMut = useMutation({
    mutationFn: (id: number) => sendTestWebhook(id, "system.ping"),
    onSuccess: (d) => {
      toast.success(`测试事件已投递：HTTP ${d.httpStatus} (${d.durationMs}ms)`);
      void qc.invalidateQueries({ queryKey: ["integration", "wh-deliv"] });
    }
  });

  const replayWhMut = useMutation({
    mutationFn: (id: number) => replayWebhookDelivery(id),
    onSuccess: () => {
      toast.success("死信事件已重新投递");
      void qc.invalidateQueries({ queryKey: ["integration", "wh-deliv"] });
    }
  });

  const sendSmsMut = useMutation({
    mutationFn: () =>
      sendTestSms({
        phone: smsPhone,
        channelCode: msgChQ.data?.smsChannels?.[0]?.channelCode || "MOCK_SMS"
      }),
    onSuccess: (r) => {
      toast.success(r.message || "测试短信已发送");
      void qc.invalidateQueries({ queryKey: ["integration", "msg-logs"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "发送短信失败"))
  });

  const sendMailMut = useMutation({
    mutationFn: () => sendTestMail(mailForm),
    onSuccess: (r) => {
      toast.success(r.message || "测试邮件已发送");
      void qc.invalidateQueries({ queryKey: ["integration", "msg-logs"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "发送邮件失败"))
  });

  const createPayMut = useMutation({
    mutationFn: () => {
      const key = JSON.stringify([tenantId, payForm]);
      if (retryOrder.current?.key !== key) retryOrder.current = { key, orderNo: createRequestId() };
      return createPayOrder({ ...payForm, channel: "MOCK_SANDBOX", purpose: "TOP_UP",
        currency: "CNY", orderNo: retryOrder.current.orderNo });
    },
    onSuccess: (o) => {
      retryOrder.current = undefined;
      toast.success(`沙箱订单 ${o.orderNo} 已创建`);
      void qc.invalidateQueries({ queryKey: ["integration", "pay-orders"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "下单失败"))
  });

  const saveAppMut = useMutation({
    mutationFn: () => saveOpenApp({ ...appForm, status: "ENABLED" }),
    onSuccess: () => {
      toast.success("开放平台应用已签发 AppKey/Secret");
      setAppModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["integration", "open-apps"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "创建应用失败"))
  });

  const dsCols: ColumnDef<DatasourceRow, unknown>[] = [
    {
      accessorKey: "name",
      header: "数据源名称 / 编码",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.name}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.code}</div>
        </div>
      )
    },
    { accessorKey: "type", header: "引擎", size: 96, cell: ({ row }) => <StatusBadge tone="primary">{row.original.type}</StatusBadge> },
    { id: "endpoint", header: "连接地址", cell: ({ row }) => <span className="font-mono text-xs">{row.original.host || "-"}:{row.original.port ?? ""} / {row.original.databaseName || "-"}</span> },
    {
      accessorKey: "testStatus",
      header: "探活",
      size: 96,
      meta: { align: "center" },
      cell: ({ row }) => <StatusBadge tone={row.original.testStatus === "PASSED" ? "success" : "warning"}>{row.original.testStatus}</StatusBadge>
    },
    {
      id: "ops",
      header: "操作",
      size: 92,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <Button variant="outline" size="xs" onClick={() => probeDsMut.mutate(row.original.id)}>
            <Zap className="h-3 w-3" />
            探活
          </Button>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const whCols: ColumnDef<WebhookSubscriptionRow, unknown>[] = [
    {
      accessorKey: "subscriptionName",
      header: "订阅名称 / 目标 URL",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.subscriptionName}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.targetUrl}</div>
        </div>
      )
    },
    { accessorKey: "eventTypes", header: "事件类型", cell: ({ row }) => <span className="font-mono text-xs">{row.original.eventTypes}</span> },
    { accessorKey: "status", header: "状态", size: 84, meta: { align: "center" }, cell: ({ row }) => <StatusBadge tone="success">{row.original.status}</StatusBadge> },
    {
      id: "ops",
      header: "操作",
      size: 136,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <div className="inline-flex gap-1">
            <Button variant="soft" size="xs" onClick={() => testWhMut.mutate(row.original.id)}>
              <Send className="h-3 w-3" />
              测试
            </Button>
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() =>
                void deleteWebhookSubscription(row.original.id).then(() => {
                  toast.success("已删除订阅");
                  void qc.invalidateQueries({ queryKey: ["integration", "wh-subs"] });
                })
              }
            >
              <Trash2 className="h-3.5 w-3.5 text-danger" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const delivCols: ColumnDef<WebhookDeliveryRow, unknown>[] = [
    { accessorKey: "eventType", header: "事件类型", cell: ({ row }) => <span className="font-mono text-xs">{row.original.eventType}</span> },
    { accessorKey: "httpStatus", header: "HTTP", size: 78, meta: { align: "center" } },
    { accessorKey: "status", header: "状态", size: 108, meta: { align: "center" }, cell: ({ row }) => <StatusBadge tone={row.original.status === "SUCCESS" ? "success" : "danger"}>{row.original.status}</StatusBadge> },
    { accessorKey: "durationMs", header: "耗时(ms)", size: 92, meta: { align: "right" } },
    {
      id: "ops",
      header: "重试",
      size: 88,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <Button variant="outline" size="xs" onClick={() => replayWhMut.mutate(row.original.id)}>
            <RotateCcw className="h-3 w-3" />
            重放
          </Button>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const msgCols: ColumnDef<MessageLogItem, unknown>[] = [
    { accessorKey: "type", header: "通道", size: 84, cell: ({ row }) => <StatusBadge tone="primary">{row.original.type}</StatusBadge> },
    { accessorKey: "target", header: "接收方", size: 150 },
    { accessorKey: "title", header: "标题 / 摘要" },
    { accessorKey: "status", header: "状态", size: 88, meta: { align: "center" }, cell: ({ row }) => <StatusBadge tone={row.original.status === "SUCCESS" ? "success" : "danger"}>{row.original.status}</StatusBadge> },
    { accessorKey: "sentAt", header: "时间", size: 155, cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{formatDateTime(row.original.sentAt)}</span> }
  ];

  const payCols: ColumnDef<PayOrderRow, unknown>[] = [
    { accessorKey: "orderNo", header: "商户订单号", cell: ({ row }) => <span className="font-mono text-xs font-medium">{row.original.orderNo}</span> },
    { accessorKey: "channel", header: "支付通道", size: 118, cell: ({ row }) => <StatusBadge tone="primary">{row.original.channel}</StatusBadge> },
    { accessorKey: "amount", header: "金额 (¥)", size: 96, meta: { align: "right" }, cell: ({ row }) => <span className="tabular-nums font-medium">¥{Number(row.original.amount ?? 0).toFixed(2)}</span> },
    { accessorKey: "status", header: "状态", size: 96, meta: { align: "center" }, cell: ({ row }) => <StatusBadge tone={row.original.status === "SUCCESS" ? "success" : row.original.status === "REFUNDED" ? "warning" : "neutral"}>{row.original.status}</StatusBadge> },
    {
      id: "ops",
      header: "订单操作",
      size: 162,
      meta: { align: "right" },
      cell: ({ row }) => (
        <div className="inline-flex gap-1">
          <Button
            variant="ghost"
            size="xs"
            onClick={() =>
              void getPayOrderStatus(row.original.orderNo)
                .then((res) => {
                  toast.success(`系统订单状态：${res.status}（¥${Number(res.amount ?? 0).toFixed(2)}）`);
                  void qc.invalidateQueries({ queryKey: ["integration", "pay-orders"] });
                })
                .catch((e) => toast.error(extractApiErrorMessage(e, "查单失败")))
            }
          >
            查单
          </Button>
          {sandbox && row.original.channel === "MOCK_SANDBOX" && row.original.status === "PENDING" && (
            <Button
              variant="soft"
              size="xs"
              onClick={() =>
                void mockPaySuccess(row.original.orderNo).then(() => {
                  toast.success("已模拟支付回调成功");
                  void qc.invalidateQueries({ queryKey: ["integration", "pay-orders"] });
                }).catch(e => toast.error(extractApiErrorMessage(e, "模拟支付失败")))
              }
            >
              模拟付款
            </Button>
          )}
          {sandbox && row.original.channel === "MOCK_SANDBOX" && row.original.status === "SUCCESS" && (
            <Button
              variant="outline"
              size="xs"
              onClick={() =>
                void refundPayOrder(row.original.orderNo).then(() => {
                  toast.success("沙箱退款已记录");
                  void qc.invalidateQueries({ queryKey: ["integration", "pay-orders"] });
                }).catch(e => toast.error(extractApiErrorMessage(e, "沙箱退款失败")))
              }
            >
              沙箱退款
            </Button>
          )}
        </div>
      )
    }
  ];

  const appCols: ColumnDef<OpenAppRow, unknown>[] = [
    {
      accessorKey: "appName",
      header: "开放应用 / AppKey",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.appName}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.appKey}</div>
        </div>
      )
    },
    { accessorKey: "rateLimit", header: "QPS 限流", size: 96, meta: { align: "right" } },
    { accessorKey: "status", header: "状态", size: 88, meta: { align: "center" }, cell: ({ row }) => <StatusBadge tone="success">{row.original.status}</StatusBadge> },
    {
      id: "ops",
      header: "操作",
      size: 148,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <div className="inline-flex gap-1">
            <Button
              variant="outline"
              size="xs"
              onClick={() =>
                void regenerateOpenAppSecret(row.original.id).then(() => {
                  toast.success("AppSecret 已重新轮换");
                  void qc.invalidateQueries({ queryKey: ["integration", "open-apps"] });
                })
              }
            >
              <KeyRound className="h-3 w-3" />
              重置密钥
            </Button>
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() =>
                void deleteOpenApp(row.original.id).then(() => {
                  toast.success("应用已删除");
                  void qc.invalidateQueries({ queryKey: ["integration", "open-apps"] });
                })
              }
            >
              <Trash2 className="h-3.5 w-3.5 text-danger" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  return (
    <ControlSurface
      title="支付、消息与开放集成中心"
      actions={
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: "overview", label: "总览" },
            { value: "connection", label: "数据源连接" },
            { value: "callback", label: "Webhook 事件" },
            { value: "message", label: "多渠道消息" },
            { value: "pay", label: "统一支付" },
            { value: "openapp", label: "开放平台 App" }
          ]}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <KpiStrip
          columns={4}
          items={[
            { label: "托管外部数据源", value: dsQ.data?.length ?? 0, tone: "brand" },
            { label: "Webhook 订阅", value: whSubsQ.data?.length ?? 0 },
            { label: "统一支付流水", value: payQ.data?.length ?? 0, tone: "success" },
            { label: "开放平台应用", value: appsQ.data?.length ?? 0 }
          ]}
        />

        {(tab === "overview" || tab === "connection") && (
          <SurfaceCard>
            <ProDataTable
              tableId="integration-datasources"
              data={dsQ.data ?? []}
              columns={dsCols}
              loading={dsQ.isLoading}
              toolbarRight={
                canWrite ? (
                  <>
                    <Button variant="outline" size="xs" loading={probeAllMut.isPending} onClick={() => probeAllMut.mutate()}>
                      <RefreshCw className="h-3.5 w-3.5" />
                      全量探活
                    </Button>
                    <Button variant="primary" size="xs" onClick={() => setDsModalOpen(true)}>
                      <Plus className="h-3.5 w-3.5" />
                      新增数据源
                    </Button>
                  </>
                ) : undefined
              }
            />
          </SurfaceCard>
        )}

        {tab === "callback" && (
          <div className="flex flex-col gap-4">
            <SurfaceCard>
              <ProDataTable
                tableId="integration-wh-subs"
                data={whSubsQ.data ?? []}
                columns={whCols}
                loading={whSubsQ.isLoading}
                toolbarRight={
                  canWrite ? (
                    <Button variant="primary" size="xs" onClick={() => setWhModalOpen(true)}>
                      <Plus className="h-3.5 w-3.5" />
                      新增 Webhook 订阅
                    </Button>
                  ) : undefined
                }
              />
            </SurfaceCard>
            <SurfaceCard>
              <div className="mb-2 text-sm font-semibold text-fg">投递流水与死信队列重放</div>
              <ProDataTable tableId="integration-wh-deliv" data={whDelivQ.data ?? []} columns={delivCols} loading={whDelivQ.isLoading} enableColumnToggle={false} />
            </SurfaceCard>
          </div>
        )}

        {tab === "message" && (
          <div className="flex flex-col gap-4">
            {canWrite && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <SurfaceCard className="flex flex-col gap-2.5">
                  <div className="text-sm font-semibold text-fg">短信网关快速验证</div>
                  <div className="flex gap-2">
                    <Input value={smsPhone} onChange={(e) => setSmsPhone(e.target.value)} placeholder="测试手机号" />
                    <Button variant="primary" size="md" loading={sendSmsMut.isPending} onClick={() => sendSmsMut.mutate()}>
                      发送测试短信
                    </Button>
                  </div>
                </SurfaceCard>
                <SurfaceCard className="flex flex-col gap-2.5">
                  <div className="text-sm font-semibold text-fg">SMTP 邮件网关验证</div>
                  <div className="flex gap-2">
                    <Input value={mailForm.to} onChange={(e) => setMailForm({ ...mailForm, to: e.target.value })} placeholder="收件邮箱" />
                    <Button variant="primary" size="md" loading={sendMailMut.isPending} onClick={() => sendMailMut.mutate()}>
                      发送测试邮件
                    </Button>
                  </div>
                </SurfaceCard>
              </div>
            )}
            <SurfaceCard>
              <ProDataTable
                tableId="integration-msg-logs"
                data={msgLogsQ.data ?? []}
                columns={msgCols}
                loading={msgLogsQ.isLoading}
                toolbarRight={
                  canWrite ? (
                    <Button
                      variant="dangerOutline"
                      size="xs"
                      onClick={() =>
                        void clearMessageLogs().then(() => {
                          toast.success("消息日志已清空");
                          void qc.invalidateQueries({ queryKey: ["integration", "msg-logs"] });
                        })
                      }
                    >
                      清空日志
                    </Button>
                  ) : undefined
                }
              />
            </SurfaceCard>
          </div>
        )}

        {tab === "pay" && (
          <div className="flex flex-col gap-4">
            {sandbox && (
              <SurfaceCard className="flex flex-wrap items-center gap-2">
                <Input className="w-56" value={payForm.subject} onChange={(e) => setPayForm({ ...payForm, subject: e.target.value })} placeholder="订单商品标题" />
                <Input className="w-28" type="number" min="0.01" step="0.01" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })} placeholder="金额" />
                <span className="text-xs text-fg-muted">模拟充值 · 人民币 · 不发起真实支付</span>
                <Button variant="primary" size="md" loading={createPayMut.isPending} onClick={() => createPayMut.mutate()}>
                  <Plus className="h-3.5 w-3.5" />
                  创建测试订单
                </Button>
              </SurfaceCard>
            )}
            <SurfaceCard>
              <ProDataTable tableId="integration-pay-orders" data={payQ.data ?? []} columns={payCols} loading={payQ.isLoading} />
            </SurfaceCard>
          </div>
        )}

        {tab === "openapp" && (
          <SurfaceCard>
            <ProDataTable
              tableId="integration-open-apps"
              data={appsQ.data ?? []}
              columns={appCols}
              loading={appsQ.isLoading}
              toolbarRight={
                canWrite ? (
                  <Button variant="primary" size="xs" onClick={() => setAppModalOpen(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    签发 Open API 应用
                  </Button>
                ) : undefined
              }
            />
          </SurfaceCard>
        )}
      </div>

      <ModalDialog
        open={dsModalOpen}
        onOpenChange={setDsModalOpen}
        title="新增外部数据源"
        footer={
          <>
            <Button variant="outline" onClick={() => setDsModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={createDsMut.isPending} onClick={() => createDsMut.mutate()}>保存</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Input value={dsForm.code} onChange={(e) => setDsForm({ ...dsForm, code: e.target.value })} placeholder="编码" />
            <Input value={dsForm.name} onChange={(e) => setDsForm({ ...dsForm, name: e.target.value })} placeholder="名称" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input value={dsForm.host} onChange={(e) => setDsForm({ ...dsForm, host: e.target.value })} placeholder="Host" />
            <Input type="number" value={dsForm.port} onChange={(e) => setDsForm({ ...dsForm, port: Number(e.target.value) || 3306 })} placeholder="Port" />
          </div>
          <Input value={dsForm.databaseName} onChange={(e) => setDsForm({ ...dsForm, databaseName: e.target.value })} placeholder="数据库名" />
        </div>
      </ModalDialog>

      <ModalDialog
        open={whModalOpen}
        onOpenChange={setWhModalOpen}
        title="新建 CloudEvents 1.0 Webhook 订阅"
        footer={
          <>
            <Button variant="outline" onClick={() => setWhModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={createWhMut.isPending} onClick={() => createWhMut.mutate()}>创建订阅</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input value={whForm.subscriptionName} onChange={(e) => setWhForm({ ...whForm, subscriptionName: e.target.value })} placeholder="订阅名称" />
          <Input value={whForm.targetUrl} onChange={(e) => setWhForm({ ...whForm, targetUrl: e.target.value })} placeholder="目标回调 URL" />
          <Textarea rows={2} value={whForm.eventTypes} onChange={(e) => setWhForm({ ...whForm, eventTypes: e.target.value })} placeholder="事件类型（逗号分隔）" />
        </div>
      </ModalDialog>

      <ModalDialog
        open={appModalOpen}
        onOpenChange={setAppModalOpen}
        title="创建开放平台应用"
        footer={
          <>
            <Button variant="outline" onClick={() => setAppModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={saveAppMut.isPending} onClick={() => saveAppMut.mutate()}>签发凭证</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input value={appForm.appName} onChange={(e) => setAppForm({ ...appForm, appName: e.target.value })} placeholder="应用名称" />
          <Input type="number" value={appForm.rateLimit} onChange={(e) => setAppForm({ ...appForm, rateLimit: Number(e.target.value) || 120 })} placeholder="QPS 限流" />
          <Input value={appForm.allowedPermissions} onChange={(e) => setAppForm({ ...appForm, allowedPermissions: e.target.value })} placeholder="允许作用域" />
        </div>
      </ModalDialog>
    </ControlSurface>
  );
}

export default IntegrationView;
