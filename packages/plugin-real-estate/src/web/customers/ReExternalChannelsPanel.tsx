import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { Button, Input, StatusBadge, SurfaceCard, Switch } from "@saas-basics/ui";
import {
  listIntegrationChannels,
  testIntegrationChannel,
  updateIntegrationChannel,
  type IntegrationChannelItem
} from "../../api";
import { copyTextWithToast } from "./_shared";

interface ChannelDraft {
  webhookUrl: string;
  webhookSecret: string;
  enabled: boolean;
  autoAssignMode: string;
  notifyEvents: string[];
}

const NOTIFY_EVENT_OPTIONS = [
  { value: "POOL_LEAD", label: "公海新热客" },
  { value: "VISITOR_RADAR", label: "客户访客雷达" },
  { value: "APPROVAL_PENDING", label: "待办审批提醒" }
];

export function ReExternalChannelsPanel() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [savingType, setSavingType] = useState("");
  const [testingType, setTestingType] = useState("");
  const [channels, setChannels] = useState<IntegrationChannelItem[]>([]);
  const [drafts, setDrafts] = useState<Record<string, ChannelDraft>>({});

  const originBase = useMemo(
    () => (typeof window !== "undefined" ? window.location.origin : "http://127.0.0.1:9528"),
    []
  );
  const sidebarUrl = `${originBase}/wecom-sidebar`;

  const load = async () => {
    setLoading(true);
    try {
      const list = await listIntegrationChannels();
      setChannels(list);
      const next: Record<string, ChannelDraft> = {};
      for (const c of list) {
        next[c.channelType] = {
          webhookUrl: c.webhookUrl || "",
          webhookSecret: c.webhookSecret || "",
          enabled: c.enabled,
          autoAssignMode: c.autoAssignMode || "POOL",
          notifyEvents: [...(c.notifyEvents || [])]
        };
      }
      setDrafts(next);
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "读取外部渠道配置失败"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const updateDraft = (type: string, patch: Partial<ChannelDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [type]: { ...prev[type], ...patch }
    }));
  };

  const toggleNotifyEvent = (type: string, eventCode: string) => {
    const cur = drafts[type]?.notifyEvents || [];
    const next = cur.includes(eventCode) ? cur.filter((x) => x !== eventCode) : [...cur, eventCode];
    updateDraft(type, { notifyEvents: next });
  };

  const saveChannel = async (type: string) => {
    const d = drafts[type];
    if (!d) return;
    setSavingType(type);
    try {
      await updateIntegrationChannel(type, {
        webhookUrl: d.webhookUrl,
        webhookSecret: d.webhookSecret,
        enabled: d.enabled,
        autoAssignMode: d.autoAssignMode,
        notifyEvents: d.notifyEvents
      });
      toast.success("渠道配置已保存");
      await load();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "保存失败"));
    } finally {
      setSavingType("");
    }
  };

  const runTest = async (type: string) => {
    setTestingType(type);
    try {
      const res = await testIntegrationChannel(type);
      if (res.success) {
        toast.success(res.message);
        window.dispatchEvent(new CustomEvent("re-refresh-reminders"));
      } else {
        toast.warning(res.message);
      }
      await load();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "测试触发失败"));
    } finally {
      setTestingType("");
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {loading && channels.length === 0 && (
        <div className="sb-delayed-loading py-8 text-center text-xs text-fg-muted">正在读取外部线索与企微推送配置…</div>
      )}

      {/* 1. 外部线索 Webhook 自动入公海 */}
      {drafts.LEAD_WEBHOOK && (
        <SurfaceCard padding="md">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 border-b border-line-subtle pb-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-sm text-fg">抖音 / 小红书 / 官网落地页线索自动入公海网关</strong>
              <StatusBadge tone="success">免登录 Webhook 实时入库</StatusBadge>
            </div>
            <Button
              size="xs"
              variant="primary"
              loading={savingType === "LEAD_WEBHOOK"}
              onClick={() => void saveChannel("LEAD_WEBHOOK")}
            >
              保存配置
            </Button>
          </div>

          <div className="mb-2.5 grid grid-cols-1 gap-3 md:grid-cols-[1.5fr_1fr]">
            <div>
              <label className="mb-1 block text-xs font-semibold text-fg-secondary">公开接收地址 (POST)</label>
              <div className="flex gap-2">
                <Input readOnly value={`${originBase}/api/public/real-estate/leads/webhook/douyin`} className="h-8 text-xs" />
                <Button
                  size="xs"
                  variant="outline"
                  className="shrink-0"
                  onClick={() =>
                    void copyTextWithToast(
                      `${originBase}/api/public/real-estate/leads/webhook/douyin?secret=${drafts.LEAD_WEBHOOK.webhookSecret}`,
                      "线索 Webhook 完整地址已复制"
                    )
                  }
                >
                  复制完整地址
                </Button>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-fg-secondary">鉴权密钥 (X-Webhook-Secret)</label>
              <Input
                value={drafts.LEAD_WEBHOOK.webhookSecret}
                onChange={(e) => updateDraft("LEAD_WEBHOOK", { webhookSecret: e.target.value })}
                className="h-8 text-xs"
              />
            </div>
          </div>

          <p className="mb-2 text-xs leading-relaxed text-fg-muted">
            支持抖音巨量引擎、小红书聚光、安居客或自建落地页直接推送 JSON（含 <code>name</code>、<code>mobile</code>、
            <code>projectName</code>、<code>budgetMin</code>、<code>budgetMax</code>、<code>notes</code>
            ），系统自动入公海池并触发顶部铃铛与企微群播报。
          </p>

          {channels
            .filter((x) => x.channelType === "LEAD_WEBHOOK")
            .map((c) => (
              <div key={c.id} className="rounded-md border border-line bg-surface-subtle px-2.5 py-1.5 text-xs text-fg-secondary">
                最近状态：<strong className="text-fg">{c.lastStatus || "READY"}</strong> · {c.lastMessage}
              </div>
            ))}

          <details className="mt-2.5 text-xs text-fg-muted">
            <summary className="cursor-pointer font-medium text-fg-secondary select-none">接入联调与连通性验收</summary>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2.5 rounded-md bg-surface-subtle px-2.5 py-2">
              <span>在正式对接投放平台前，可发送一条测试线索验证 Webhook 鉴权、公海入池与消息通知全链路是否通畅：</span>
              <Button
                size="xs"
                variant="outline"
                loading={testingType === "LEAD_WEBHOOK"}
                onClick={() => void runTest("LEAD_WEBHOOK")}
              >
                验证线索网关连通性
              </Button>
            </div>
          </details>
        </SurfaceCard>
      )}

      {/* 2. 企微 / 钉钉群机器人实时推送 */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {(["WECOM_BOT", "DINGTALK_BOT"] as const).map((type) => {
          const d = drafts[type];
          if (!d) return null;
          return (
            <SurfaceCard key={type} padding="md">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-2.5">
                <strong className="text-sm text-fg">
                  {type === "WECOM_BOT" ? "企业微信案场实时播报机器人" : "钉钉销售战报与预警机器人"}
                </strong>
                <Switch
                  checked={d.enabled}
                  onCheckedChange={(v) => updateDraft(type, { enabled: v })}
                  label="启用"
                />
              </div>

              <div className="flex flex-col gap-3 text-xs">
                <div>
                  <label className="mb-1 block font-medium text-fg-secondary">群机器人 Webhook URL</label>
                  <Input
                    value={d.webhookUrl}
                    onChange={(e) => updateDraft(type, { webhookUrl: e.target.value })}
                    placeholder={
                      type === "WECOM_BOT"
                        ? "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=..."
                        : "https://oapi.dingtalk.com/robot/send?access_token=..."
                    }
                    className="h-8 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block font-medium text-fg-secondary">自动推送事件</label>
                  <div className="flex flex-wrap gap-3">
                    {NOTIFY_EVENT_OPTIONS.map((opt) => (
                      <label key={opt.value} className="inline-flex cursor-pointer items-center gap-1.5 select-none">
                        <input
                          type="checkbox"
                          checked={d.notifyEvents.includes(opt.value)}
                          onChange={() => toggleNotifyEvent(type, opt.value)}
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="xs"
                    variant="primary"
                    loading={savingType === type}
                    onClick={() => void saveChannel(type)}
                  >
                    保存机器人配置
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    loading={testingType === type}
                    onClick={() => void runTest(type)}
                  >
                    发送测试推送
                  </Button>
                </div>

                {channels
                  .filter((x) => x.channelType === type)
                  .map((c) => (
                    <div
                      key={c.id}
                      className="rounded-md border border-line bg-surface-subtle px-2.5 py-1.5 text-xs text-fg-secondary"
                    >
                      状态：{c.lastStatus || "未配置"} · {c.lastMessage}
                    </div>
                  ))}
              </div>
            </SurfaceCard>
          );
        })}
      </div>

      {/* 3. 企微聊天侧边栏模式 */}
      <SurfaceCard padding="md">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2.5 border-b border-line-subtle pb-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-sm text-fg">企业微信聊天侧边栏（360px 窄屏随身实战工具箱）</strong>
            <StatusBadge tone="primary">边聊微信边出 AI 秒回/户型海报</StatusBadge>
          </div>
          <div className="flex items-center gap-2">
            <Button size="xs" variant="soft" onClick={() => navigate("/wecom-sidebar")}>
              打开侧边栏预览
            </Button>
            <Button
              size="xs"
              variant="outline"
              onClick={() => void copyTextWithToast(sidebarUrl, "企微侧边栏配置链接已复制")}
            >
              复制企微配置地址
            </Button>
          </div>
        </div>
        <p className="m-0 text-xs leading-relaxed text-fg-muted">
          在企业微信管理后台「客户联系 - 配置 - 聊天工具栏管理」填入页面地址 <code>{sidebarUrl}</code>
          ，销售顾问在企微聊天窗口右侧即可直接调用 AI 话术助手、查看客户访客雷达、调取在售项目户型图与生成微信海报、一键记跟进。
        </p>
      </SurfaceCard>
    </div>
  );
}

export default ReExternalChannelsPanel;
