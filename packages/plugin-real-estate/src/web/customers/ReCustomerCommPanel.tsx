import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  EmptyState,
  InlineAlert,
  Input,
  ModalDialog,
  SegmentedTabs,
  StatusBadge,
  SurfaceCard,
  Textarea,
  cn
} from "@saas-basics/ui";
import {
  getCustomerWorkphoneTimeline,
  importBatchWorkphoneWechat,
  resolveWorkphoneAudioUrl,
  triggerEcDualSync,
  uploadWechatScreenshot,
  uploadWorkphoneCallAudio,
  type CustomerCommTimelineResponse
} from "../../api";
import { formatDurationZh } from "./_shared";
import { ReCallDeepAnalysisDrawer } from "./ReCallDeepAnalysisDrawer";
import { ReCustomerAudioHub } from "./ReCustomerAudioHub";

export interface ReCustomerCommPanelProps {
  opportunityId: number;
  customerName?: string;
  onSynced?: () => void;
}

const SOURCE_LABELS: Record<string, string> = {
  EC_SYNC: "EC双推同步",
  WORKPHONE_WEBHOOK: "定制工作机直推",
  WECOM_ARCHIVE: "企微会话存档",
  APP_LOCAL_UPLOAD: "工作机App直传",
  APP_IMPORT: "微信转发归档",
  APP_SCREENSHOT_OCR: "微信截图识图",
  WECHAT_SCREENSHOT_OCR: "微信截图识图",
  CLOUD_AXB: "隐私号云外呼"
};

function sceneLabel(sceneType?: string): string {
  if (sceneType === "VISIT_ONSITE") return "现场带看录音";
  if (sceneType === "NEGOTIATION") return "案场谈单录音";
  return "电话外呼录音";
}

function sceneTone(sceneType?: string): "warning" | "danger" | "primary" {
  if (sceneType === "VISIT_ONSITE") return "warning";
  if (sceneType === "NEGOTIATION") return "danger";
  return "primary";
}

function formatTime(val?: string): string {
  if (!val) return "-";
  return String(val).replace("T", " ").slice(0, 19);
}

export function ReCustomerCommPanel({ opportunityId, customerName, onSynced }: ReCustomerCommPanelProps) {
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<"synthesis" | "wechat" | "calls">("synthesis");
  const [timeline, setTimeline] = useState<CustomerCommTimelineResponse | null>(null);

  const [deepVisible, setDeepVisible] = useState(false);
  const [deepCallId, setDeepCallId] = useState<number | undefined>(undefined);

  // 导入微信
  const [importVisible, setImportVisible] = useState(false);
  const [importMode, setImportMode] = useState<"screenshot" | "text">("screenshot");
  const [importSaving, setImportSaving] = useState(false);
  const [rawChatText, setRawChatText] = useState("");
  const [selectedScreenshot, setSelectedScreenshot] = useState<File | null>(null);
  const [screenshotPreviewUrl, setScreenshotPreviewUrl] = useState("");

  // 上传录音
  const [uploadVisible, setUploadVisible] = useState(false);
  const [uploadSaving, setUploadSaving] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadForm, setUploadForm] = useState({
    sceneType: "CALL",
    projectName: "",
    durationSec: 86,
    direction: "OUTBOUND",
    transcriptText: ""
  });

  const [sceneFilter, setSceneFilter] = useState<"ALL" | "CALL" | "VISIT_ONSITE" | "NEGOTIATION">("ALL");

  const filteredCalls = useMemo(() => {
    const list = timeline?.calls || [];
    if (sceneFilter === "ALL") return list;
    return list.filter((c) => (c.sceneType || "CALL") === sceneFilter);
  }, [timeline, sceneFilter]);

  const loadData = async () => {
    if (!opportunityId) return;
    setLoading(true);
    try {
      setTimeline(await getCustomerWorkphoneTimeline(opportunityId));
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "读取客户通话与微信记录失败"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [opportunityId]);

  useEffect(() => {
    return () => {
      if (screenshotPreviewUrl) URL.revokeObjectURL(screenshotPreviewUrl);
    };
  }, [screenshotPreviewUrl]);

  const handleEcSync = async () => {
    setSyncing(true);
    try {
      const res = await triggerEcDualSync({ opportunityId, scenario: "STANDARD" });
      toast.success(res.message);
      await loadData();
      onSynced?.();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "EC 同步触发失败"));
    } finally {
      setSyncing(false);
    }
  };

  const onPickScreenshot = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0] || null;
    setSelectedScreenshot(f);
    if (screenshotPreviewUrl) {
      URL.revokeObjectURL(screenshotPreviewUrl);
      setScreenshotPreviewUrl("");
    }
    if (f) {
      setScreenshotPreviewUrl(URL.createObjectURL(f));
    }
  };

  const submitBatchWechat = async () => {
    if (importMode === "screenshot") {
      if (!selectedScreenshot) {
        toast.warning("请先选择微信聊天截图（支持 PNG / JPG / WebP）");
        return;
      }
      setImportSaving(true);
      try {
        const fd = new FormData();
        fd.append("file", selectedScreenshot);
        fd.append("opportunityId", String(opportunityId));
        if (customerName) fd.append("customerName", customerName);
        const rows = await uploadWechatScreenshot(fd);
        toast.success(`AI 视觉识图已解析归档 ${rows.length} 条微信对话，并已并入客户全渠道研判`);
        setSelectedScreenshot(null);
        if (screenshotPreviewUrl) {
          URL.revokeObjectURL(screenshotPreviewUrl);
          setScreenshotPreviewUrl("");
        }
        setImportVisible(false);
        setActiveSubTab("wechat");
        await loadData();
        onSynced?.();
      } catch (e) {
        toast.error(extractApiErrorMessage(e, "微信截图识图失败"));
      } finally {
        setImportSaving(false);
      }
      return;
    }

    if (!rawChatText.trim()) {
      toast.warning("请粘贴微信聊天记录内容");
      return;
    }
    setImportSaving(true);
    try {
      const rows = await importBatchWorkphoneWechat({
        opportunityId,
        rawChatText,
        sourceChannel: "APP_IMPORT"
      });
      toast.success(`已归档 ${rows.length} 条微信对话并完成防飞单扫描`);
      setRawChatText("");
      setImportVisible(false);
      setActiveSubTab("wechat");
      await loadData();
      onSynced?.();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "归档微信记录失败"));
    } finally {
      setImportSaving(false);
    }
  };

  const submitAudioUpload = async () => {
    if (!selectedFile) {
      toast.warning("请先选择手机录音文件（支持 mp3/wav/m4a/amr）");
      return;
    }
    setUploadSaving(true);
    try {
      const fd = new FormData();
      fd.append("file", selectedFile);
      fd.append("opportunityId", String(opportunityId));
      if (customerName) fd.append("customerName", customerName);
      fd.append("durationSec", String(uploadForm.durationSec || 60));
      fd.append("direction", uploadForm.direction);
      fd.append("sceneType", uploadForm.sceneType || "CALL");
      if (uploadForm.projectName.trim()) fd.append("projectName", uploadForm.projectName.trim());
      if (uploadForm.transcriptText.trim()) fd.append("transcriptText", uploadForm.transcriptText.trim());
      await uploadWorkphoneCallAudio(fd);
      toast.success("全场景录音已上传归档，AI 已生成质检摘要");
      setUploadVisible(false);
      setSelectedFile(null);
      setUploadForm((prev) => ({ ...prev, transcriptText: "" }));
      setActiveSubTab("calls");
      await loadData();
      onSynced?.();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "上传录音失败"));
    } finally {
      setUploadSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* 顶部真实跟进指标与双推操作栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-line bg-surface-subtle px-3.5 py-3">
        <div className="flex flex-wrap gap-5">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-fg-muted">通话总计 / 有效通次</span>
            <strong className="text-[15px] text-fg tabular-nums">
              {timeline?.totalCalls ?? 0} 通 /{" "}
              <em className="not-italic text-emerald-600">{timeline?.validCalls ?? 0} 有效</em>
            </strong>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-fg-muted">累计真实通时</span>
            <strong className="text-[15px] text-fg tabular-nums">
              {formatDurationZh(timeline?.totalDurationSec || 0)}
            </strong>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-fg-muted">微信存档消息</span>
            <strong className="text-[15px] text-fg tabular-nums">{timeline?.totalWechatMsgs ?? 0} 条</strong>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-fg-muted">防飞单预警</span>
            <strong
              className={cn(
                "text-[15px] tabular-nums",
                (timeline?.riskCount || 0) > 0 ? "text-red-600" : "text-fg"
              )}
            >
              {timeline?.riskCount ?? 0} 条
            </strong>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="xs" variant="primary" loading={syncing} onClick={() => void handleEcSync()}>
            EC / 工作机立即同步
          </Button>
          <Button size="xs" variant="outline" onClick={() => setUploadVisible(true)}>
            上传电话/带看/谈单录音
          </Button>
          <Button size="xs" variant="outline" onClick={() => setImportVisible(true)}>
            导入微信（截图/文本）
          </Button>
        </div>
      </div>

      {(timeline?.riskCount || 0) > 0 && (
        <InlineAlert
          tone="danger"
          title="检测到该客户名下存在疑似私单 / 返佣违规或撤回敏感消息，系统已强制留底并推送店长审计！"
        />
      )}

      <div>
        <SegmentedTabs
          size="sm"
          value={activeSubTab}
          onChange={setActiveSubTab}
          options={[
            { value: "synthesis", label: `全阶段录音综合研判（${timeline?.calls?.length || 0}）` },
            { value: "wechat", label: `微信会话还原（${timeline?.wechatMessages?.length || 0}）` },
            { value: "calls", label: `原始录音列表（${timeline?.calls?.length || 0}）` }
          ]}
        />
      </div>

      {loading && !timeline && (
        <div className="sb-delayed-loading py-10 text-center text-xs text-fg-muted">正在加载客户通话与微信留痕…</div>
      )}

      {/* 视图 0：多阶段录音综合研判 */}
      {activeSubTab === "synthesis" && <ReCustomerAudioHub opportunityId={opportunityId} />}

      {/* 视图 A：仿真微信聊天气泡窗口 */}
      {activeSubTab === "wechat" && (
        <div className="max-h-[460px] overflow-y-auto rounded-xl border border-line bg-surface-subtle p-3.5">
          {!timeline?.wechatMessages?.length ? (
            <EmptyState title="暂无该客户的微信存档消息" description="定制机或EC产生聊天后将自动同步至此" />
          ) : (
            <div className="flex flex-col gap-3.5">
              {timeline.wechatMessages.map((msg) => {
                const isAdvisor = msg.senderRole === "ADVISOR";
                return (
                  <div
                    key={msg.id}
                    className={cn(
                      "flex max-w-[82%] flex-col",
                      isAdvisor ? "items-end self-end" : "self-start"
                    )}
                  >
                    <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
                      <span>
                        {isAdvisor
                          ? `顾问 · ${msg.advisorName}`
                          : `客户 · ${msg.customerWechatNick || msg.customerName}`}
                      </span>
                      <StatusBadge tone="neutral">{SOURCE_LABELS[msg.sourceChannel] || msg.sourceChannel}</StatusBadge>
                      {msg.dualForwarded && <StatusBadge tone="success">EC双推同步</StatusBadge>}
                      {msg.recalled && <StatusBadge tone="warning">已撤回·存档留底</StatusBadge>}
                      <span className="tabular-nums">{formatTime(msg.sentAt)}</span>
                    </div>
                    <div
                      className={cn(
                        "rounded-xl border px-3.5 py-2.5 text-[13.5px] leading-relaxed shadow-2xs",
                        msg.riskFlag
                          ? "border-red-300 bg-red-50 text-fg"
                          : isAdvisor
                            ? "border-emerald-200 bg-emerald-100 text-fg"
                            : "border-line bg-surface text-fg"
                      )}
                    >
                      <div className={cn(msg.recalled && "line-through opacity-85")}>{msg.contentText}</div>
                      {msg.riskFlag && (
                        <div className="mt-1.5 border-t border-dashed border-red-400 pt-1.5 text-xs font-semibold text-red-600">
                          合规提醒：{msg.riskReason}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 视图 B：历次全触点录音 */}
      {activeSubTab === "calls" && (
        <div className="flex flex-col gap-2.5">
          <div>
            <SegmentedTabs
              size="sm"
              value={sceneFilter}
              onChange={setSceneFilter}
              options={[
                { value: "ALL", label: `全部录音 (${timeline?.calls?.length || 0})` },
                { value: "CALL", label: "电话外呼" },
                { value: "VISIT_ONSITE", label: "现场带看" },
                { value: "NEGOTIATION", label: "案场谈单" }
              ]}
            />
          </div>

          {!filteredCalls.length ? (
            <EmptyState
              title="暂无该场景下的录音记录"
              description="支持点击上方按钮上传电话、带看或案场谈单录音"
            />
          ) : (
            filteredCalls.map((call) => (
              <SurfaceCard
                key={call.id}
                padding="md"
                className={cn(call.riskFlag && "border-red-300 bg-red-50/30")}
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <StatusBadge tone={sceneTone(call.sceneType)}>{sceneLabel(call.sceneType)}</StatusBadge>
                    {call.projectName && <StatusBadge tone="neutral">{call.projectName}</StatusBadge>}
                    {(call.sceneType || "CALL") === "CALL" && (
                      <StatusBadge tone={call.direction === "INBOUND" ? "success" : "primary"}>
                        {call.direction === "INBOUND" ? "客户呼入" : "顾问外呼"}
                      </StatusBadge>
                    )}
                    <strong className="text-fg">
                      {call.advisorName} ↔ {call.customerName} ({call.customerPhoneMasked})
                    </strong>
                    <StatusBadge tone={call.validCall ? "success" : "neutral"}>
                      {call.validCall
                        ? `有效跟进 · ${formatDurationZh(call.durationSec)}`
                        : `未达标短呼 · ${formatDurationZh(call.durationSec)} (<${timeline?.validCallMinSeconds || 30}秒)`}
                    </StatusBadge>
                    <StatusBadge tone="neutral">{SOURCE_LABELS[call.sourceChannel] || call.sourceChannel}</StatusBadge>
                    {call.autoFollowupWritten && <StatusBadge tone="success">已自动顺延保护期</StatusBadge>}
                  </div>
                  <span className="text-xs tabular-nums text-fg-muted">{formatTime(call.startedAt)}</span>
                </div>

                <div className="my-2 flex flex-wrap items-center gap-3">
                  <audio
                    src={resolveWorkphoneAudioUrl(call.recordingUrl)}
                    controls
                    preload="none"
                    className="h-9 w-[320px] max-w-full"
                  />
                  <Button
                    size="xs"
                    variant="soft"
                    onClick={() => {
                      setDeepCallId(call.id);
                      setDeepVisible(true);
                    }}
                  >
                    AI 录音分析
                  </Button>
                  {call.deviceCode && (
                    <span className="text-xs text-fg-muted">
                      采集设备：{call.deviceCode} {call.workPhone ? `(${call.workPhone})` : ""}
                    </span>
                  )}
                </div>

                {call.aiSummary && (
                  <div className="mt-1.5 rounded-md bg-blue-50 px-2.5 py-2 text-[13px] text-blue-800">
                    <strong>AI 录音质检摘要：</strong>
                    {call.aiSummary}
                  </div>
                )}
                {call.riskFlag && (
                  <div className="mt-1.5 rounded-md bg-red-100 px-2.5 py-1.5 text-xs font-semibold text-red-700">
                    合规预警：{call.riskReason}
                  </div>
                )}
                {call.transcriptText && (
                  <details className="mt-2 text-xs text-fg-secondary">
                    <summary className="cursor-pointer text-brand-text select-none">查看完整语音转写对话原文</summary>
                    <pre className="mt-1.5 whitespace-pre-wrap rounded-md bg-surface-subtle p-2.5 font-sans leading-relaxed">
                      {call.transcriptText}
                    </pre>
                  </details>
                )}
              </SurfaceCard>
            ))
          )}
        </div>
      )}

      {/* 弹窗 1：导入微信聊天记录 */}
      <ModalDialog
        open={importVisible}
        onOpenChange={setImportVisible}
        title="导入 / 归档微信聊天记录"
        maxWidth="560px"
        footer={
          <>
            <Button variant="outline" onClick={() => setImportVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={importSaving} onClick={() => void submitBatchWechat()}>
              {importMode === "screenshot" ? "AI 识图解析并归档" : "立即解析并归档"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <SegmentedTabs
            size="sm"
            value={importMode}
            onChange={setImportMode}
            options={[
              { value: "screenshot", label: "上传微信截图（AI 自动识图）" },
              { value: "text", label: "粘贴合并转发文本" }
            ]}
          />

          {importMode === "screenshot" ? (
            <div className="flex flex-col gap-2.5">
              <p className="m-0 text-[13px] text-fg-secondary">
                直接上传微信聊天截图（PNG / JPG / WebP），AI 视觉模型将自动按气泡左右位置区分
                <strong>客户（左侧白底）</strong>与<strong>顾问（右侧绿底）</strong>
                ，逐条归档并执行防飞单扫描、同步更新全渠道研判。
              </p>
              <label className="inline-flex w-fit cursor-pointer items-center rounded-lg border border-brand-border bg-brand-soft px-3 py-1.5 text-xs font-medium text-brand-text hover:bg-brand/15">
                选择微信聊天截图
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/*"
                  className="hidden"
                  onChange={onPickScreenshot}
                />
              </label>
              {screenshotPreviewUrl && (
                <div className="max-h-[260px] overflow-auto rounded-lg border border-line bg-surface-subtle p-1.5">
                  <img src={screenshotPreviewUrl} alt="微信截图预览" className="block max-w-full rounded" />
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="m-0 text-[13px] text-fg-secondary">
                支持个人微信多选「合并转发」文本粘贴，每行一条（如 <code>客户：周六有空看房</code> /{" "}
                <code>顾问：我帮您提前报备</code>），系统将自动还原气泡并执行防飞单质检。
              </p>
              <Textarea
                rows={6}
                value={rawChatText}
                onChange={(e) => setRawChatText(e.target.value)}
                placeholder={
                  "客户：中海寰宇未来125平还有中间楼层吗？\n顾问：目前8号楼11层和15层都在售，总价776万，周六带您实地看下采光？\n客户：可以，周六上午10点见。"
                }
              />
            </div>
          )}
        </div>
      </ModalDialog>

      {/* 弹窗 2：上传全场景录音 */}
      <ModalDialog
        open={uploadVisible}
        onOpenChange={setUploadVisible}
        title="上传全触点录音（电话 / 现场带看 / 案场谈单）"
        maxWidth="520px"
        footer={
          <>
            <Button variant="outline" onClick={() => setUploadVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={uploadSaving} onClick={() => void submitAudioUpload()}>
              上传并入档
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div>
            <label className="mb-1.5 block font-medium text-fg-secondary">录音场景 *</label>
            <SegmentedTabs
              size="sm"
              value={uploadForm.sceneType}
              onChange={(v) => setUploadForm({ ...uploadForm, sceneType: v })}
              options={[
                { value: "CALL", label: "电话外呼" },
                { value: "VISIT_ONSITE", label: "现场带看" },
                { value: "NEGOTIATION", label: "案场谈单" }
              ]}
            />
          </div>

          {uploadForm.sceneType !== "CALL" && (
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">涉及楼盘</label>
              <Input
                value={uploadForm.projectName}
                onChange={(e) => setUploadForm({ ...uploadForm, projectName: e.target.value })}
                placeholder="如：中海·寰宇未来"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">录音音频文件 *</label>
            <div className="flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center rounded-lg border border-brand-border bg-brand-soft px-3 py-1.5 text-xs font-medium text-brand-text hover:bg-brand/15">
                选择录音音频文件
                <input
                  type="file"
                  accept=".mp3,.wav,.m4a,.aac,.amr,.ogg,.webm,audio/*"
                  className="hidden"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                />
              </label>
              {selectedFile && <span className="truncate text-fg-secondary">{selectedFile.name}</span>}
            </div>
          </div>

          {uploadForm.sceneType === "CALL" && (
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">呼叫方向</label>
              <div className="flex gap-4">
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    name="comm-direction"
                    checked={uploadForm.direction === "OUTBOUND"}
                    onChange={() => setUploadForm({ ...uploadForm, direction: "OUTBOUND" })}
                  />
                  <span>顾问外呼</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    name="comm-direction"
                    checked={uploadForm.direction === "INBOUND"}
                    onChange={() => setUploadForm({ ...uploadForm, direction: "INBOUND" })}
                  />
                  <span>客户呼入</span>
                </label>
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">录音秒数</label>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={1}
                max={7200}
                value={uploadForm.durationSec}
                onChange={(e) => setUploadForm({ ...uploadForm, durationSec: Number(e.target.value) || 1 })}
                className="w-28 tabular-nums"
              />
              <span className="text-fg-muted">带看/谈单录音自动识别多决策人站队</span>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">对话原文(选填)</label>
            <Textarea
              rows={3}
              value={uploadForm.transcriptText}
              onChange={(e) => setUploadForm({ ...uploadForm, transcriptText: e.target.value })}
              placeholder="可粘贴【顾问】【太太】【先生】多角色转写文本，留空自动生成摘要"
            />
          </div>
        </div>
      </ModalDialog>

      <ReCallDeepAnalysisDrawer open={deepVisible} onOpenChange={setDeepVisible} callId={deepCallId} />
    </div>
  );
}

export default ReCustomerCommPanel;
