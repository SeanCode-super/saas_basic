import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  Input,
  ModalDialog,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Switch,
  Textarea,
  WorkspaceDrawer,
  cn
} from "@saas-basics/ui";
import {
  getWorkphoneConfig,
  handoverWorkphoneDevice,
  importBatchWorkphoneWechat,
  listAdvisorWorkphoneStats,
  listCustomerAudioGroups,
  listReLeadDispatchTargets,
  listReOpportunities,
  listWorkphoneCallsPaged,
  listWorkphoneDevices,
  listWorkphoneWechatPaged,
  resolveWorkphoneAudioUrl,
  saveWorkphoneDevice,
  transcribeWorkphoneCall,
  triggerEcDualSync,
  updateWorkphoneConfig,
  uploadWechatScreenshot,
  uploadWorkphoneCallAudio,
  type AdvisorCommStatDto,
  type CallRecordDto,
  type CustomerAudioGroupSummaryItem,
  type WechatMessageDto,
  type WorkphoneConfigDto,
  type WorkphoneDeviceDto
} from "../../api";
import {
  copyTextWithToast,
  CustomerAdvisorToolkitDrawer,
  formatDurationZh,
  ReTablePager,
  useClientPagination,
  useCustomerAuth
} from "./_shared";
import { ReCallDeepAnalysisDrawer } from "./ReCallDeepAnalysisDrawer";
import { ReCustomerAudioHub } from "./ReCustomerAudioHub";
import { ReCustomerCommPanel } from "./ReCustomerCommPanel";
import { ReExternalChannelsPanel } from "./ReExternalChannelsPanel";

type WorkphoneTab = "customers" | "calls" | "wechat" | "stats" | "devices" | "channels" | "ec_config";

const SOURCE_LABELS: Record<string, string> = {
  EC_SYNC: "EC双推同步",
  WORKPHONE_WEBHOOK: "定制工作机",
  WECOM_ARCHIVE: "企微会话存档",
  APP_LOCAL_UPLOAD: "App录音直传",
  APP_IMPORT: "微信转发归档",
  APP_SCREENSHOT_OCR: "微信截图识图",
  WECHAT_SCREENSHOT_OCR: "微信截图识图",
  CLOUD_AXB: "隐私号外呼"
};

function formatTime(val?: string): string {
  if (!val) return "-";
  return String(val).replace("T", " ").slice(0, 19);
}

export function WorkphoneAndEcCenter() {
  const location = useLocation();
  const navigate = useNavigate();
  const { isCompanyAdmin, isTeamManager } = useCustomerAuth();

  const isSettingsRoute = location.pathname.includes("settings/integrations");
  const [activeTab, setActiveTab] = useState<WorkphoneTab>(
    isSettingsRoute && isCompanyAdmin ? "ec_config" : "customers"
  );

  useEffect(() => {
    if (isSettingsRoute && isCompanyAdmin) {
      setActiveTab("ec_config");
    } else if (!isCompanyAdmin && activeTab === "ec_config") {
      setActiveTab("customers");
    }
  }, [isSettingsRoute, isCompanyAdmin]);

  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Tab 0: 客户聚合录音
  const [customerAudioGroups, setCustomerAudioGroups] = useState<CustomerAudioGroupSummaryItem[]>([]);
  const [synthesisDrawerVisible, setSynthesisDrawerVisible] = useState(false);
  const [synthesisOppId, setSynthesisOppId] = useState(0);
  const [synthesisCustName, setSynthesisCustName] = useState("");

  // Tab 1: 通话录音真服务端分页
  const [callFilter, setCallFilter] = useState("ALL");
  const [callSceneFilter, setCallSceneFilter] = useState("ALL");
  const [callKeyword, setCallKeyword] = useState("");
  const [callPage, setCallPage] = useState(1);
  const [callSize, setCallSize] = useState(20);
  const [callTotal, setCallTotal] = useState(0);
  const [callKpis, setCallKpis] = useState({
    totalCalls: 0,
    connectedCalls: 0,
    validCalls: 0,
    totalDurationSec: 0,
    riskCallCount: 0,
    validCallMinSeconds: 30
  });
  const [callRows, setCallRows] = useState<CallRecordDto[]>([]);

  // Tab 2: 微信会话真服务端分页
  const [wxFilter, setWxFilter] = useState("ALL");
  const [wxKeyword, setWxKeyword] = useState("");
  const [wxPage, setWxPage] = useState(1);
  const [wxSize, setWxSize] = useState(20);
  const [wxTotal, setWxTotal] = useState(0);
  const [wxKpis, setWxKpis] = useState({
    totalMessages: 0,
    riskMessageCount: 0,
    recalledCount: 0
  });
  const [wxRows, setWxRows] = useState<WechatMessageDto[]>([]);

  // Tab 3 & 4: 团队通时排行 & 工作机台账
  const [advisorStats, setAdvisorStats] = useState<AdvisorCommStatDto[]>([]);
  const {
    page: statPage,
    setPage: setStatPage,
    size: statSize,
    setSize: setStatSize,
    total: statTotal,
    pagedRows: pagedStats
  } = useClientPagination(advisorStats, 20);

  const [deviceKeyword, setDeviceKeyword] = useState("");
  const [devices, setDevices] = useState<WorkphoneDeviceDto[]>([]);
  const {
    page: devPage,
    setPage: setDevPage,
    size: devSize,
    setSize: setDevSize,
    total: devTotal,
    pagedRows: pagedDevices
  } = useClientPagination(devices, 20);

  // Tab 5: EC & 工作机双推配置
  const [config, setConfig] = useState<WorkphoneConfigDto | null>(null);
  const [configSaving, setConfigSaving] = useState(false);
  const [showWebhookSecrets, setShowWebhookSecrets] = useState(false);
  const [configForm, setConfigForm] = useState({
    providerMode: "EC_DUAL_SYNC",
    ecEnabled: true,
    ecCorpId: "",
    ecAppId: "",
    ecAppSecret: "",
    ecApiBaseUrl: "https://open.workec.com",
    webhookSecret: "",
    dualForwardEnabled: true,
    dualForwardUrl: "",
    validCallMinSeconds: 30,
    autoWriteFollowup: true,
    riskKeywordsText: ""
  });

  // 工作机登记与离职交接
  const [teamUsers, setTeamUsers] = useState<Array<{ userId: number; userName: string; deptName?: string }>>([]);
  const [deviceModalVisible, setDeviceModalVisible] = useState(false);
  const [deviceSaving, setDeviceSaving] = useState(false);
  const [deviceForm, setDeviceForm] = useState({
    id: undefined as number | undefined,
    deviceCode: "",
    deviceModel: "Redmi Note 13 政企定制版 (EC工作机)",
    workPhone: "",
    wechatId: "",
    wechatNickname: "",
    ecUserId: "",
    boundUserId: undefined as number | undefined,
    deviceStatus: "ONLINE",
    remark: ""
  });

  const [handoverVisible, setHandoverVisible] = useState(false);
  const [handoverSaving, setHandoverSaving] = useState(false);
  const [handoverTargetDevice, setHandoverTargetDevice] = useState<WorkphoneDeviceDto | null>(null);
  const [handoverForm, setHandoverForm] = useState({
    targetUserId: undefined as number | undefined,
    transferOpportunities: true,
    remark: ""
  });

  // 抽屉状态
  const [commDrawerVisible, setCommDrawerVisible] = useState(false);
  const [commDrawerOppId, setCommDrawerOppId] = useState(0);
  const [commDrawerCustName, setCommDrawerCustName] = useState("");
  const [deepDrawerVisible, setDeepDrawerVisible] = useState(false);
  const [deepCallId, setDeepCallId] = useState<number | undefined>(undefined);
  const [copilotDrawerVisible, setCopilotDrawerVisible] = useState(false);
  const [transcribingCallId, setTranscribingCallId] = useState<number | null>(null);

  // 总页面直接上传录音 / 导入微信
  const [customerOptions, setCustomerOptions] = useState<Array<{ id: number; label: string; customerName: string }>>([]);
  const [uploadAudioVisible, setUploadAudioVisible] = useState(false);
  const [uploadAudioSaving, setUploadAudioSaving] = useState(false);
  const [pickedAudioFile, setPickedAudioFile] = useState<File | null>(null);
  const [uploadAudioForm, setUploadAudioForm] = useState({
    opportunityId: undefined as number | undefined,
    customerName: "",
    sceneType: "CALL",
    projectName: "",
    durationSec: 120,
    direction: "OUTBOUND",
    transcriptText: ""
  });

  const [importWxVisible, setImportWxVisible] = useState(false);
  const [importWxMode, setImportWxMode] = useState<"screenshot" | "text">("screenshot");
  const [importWxSaving, setImportWxSaving] = useState(false);
  const [importWxOppId, setImportWxOppId] = useState<number | undefined>(undefined);
  const [importWxCustomerName, setImportWxCustomerName] = useState("");
  const [importWxRawText, setImportWxRawText] = useState("");
  const [pickedWxImage, setPickedWxImage] = useState<File | null>(null);
  const [wxPreviewUrl, setWxPreviewUrl] = useState("");

  useEffect(() => {
    return () => {
      if (wxPreviewUrl) URL.revokeObjectURL(wxPreviewUrl);
    };
  }, [wxPreviewUrl]);

  const maskWebhookUrl = (url?: string | null): string => {
    if (!url) return "";
    if (showWebhookSecrets) return url;
    return url.replace(/([?&](?:secret|token|key)=)([^&]+)/gi, "$1••••••••");
  };

  const loadCalls = async (override?: { page?: number; size?: number; filterType?: string; sceneType?: string; keyword?: string }) => {
    const fType = override?.filterType ?? callFilter;
    const sType = override?.sceneType ?? callSceneFilter;
    const kw = override?.keyword ?? callKeyword;
    const p = override?.page ?? callPage;
    const sz = override?.size ?? callSize;
    const res = await listWorkphoneCallsPaged({
      filterType: fType,
      sceneType: sType === "ALL" ? undefined : sType,
      keyword: kw || undefined,
      page: p,
      size: sz
    });
    setCallRows(res.items || []);
    setCallTotal(res.total || 0);
    setCallKpis({
      totalCalls: res.totalCalls,
      connectedCalls: res.connectedCalls,
      validCalls: res.validCalls,
      totalDurationSec: res.totalDurationSec,
      riskCallCount: res.riskCallCount,
      validCallMinSeconds: res.validCallMinSeconds
    });
  };

  const loadWechat = async (override?: { page?: number; size?: number; filterType?: string; keyword?: string }) => {
    const fType = override?.filterType ?? wxFilter;
    const kw = override?.keyword ?? wxKeyword;
    const p = override?.page ?? wxPage;
    const sz = override?.size ?? wxSize;
    const res = await listWorkphoneWechatPaged({
      filterType: fType,
      keyword: kw || undefined,
      page: p,
      size: sz
    });
    setWxRows(res.items || []);
    setWxTotal(res.total || 0);
    setWxKpis({
      totalMessages: res.totalMessages,
      riskMessageCount: res.riskMessageCount,
      recalledCount: res.recalledCount
    });
  };

  const loadConfigAndDevices = async (kw = deviceKeyword) => {
    const [cfg, devList, stats] = await Promise.all([
      getWorkphoneConfig(),
      listWorkphoneDevices(kw || undefined),
      listAdvisorWorkphoneStats()
    ]);
    setConfig(cfg);
    setConfigForm({
      providerMode: cfg.providerMode,
      ecEnabled: cfg.ecEnabled,
      ecCorpId: cfg.ecCorpId,
      ecAppId: cfg.ecAppId,
      ecAppSecret: "",
      ecApiBaseUrl: cfg.ecApiBaseUrl,
      webhookSecret: cfg.webhookSecret,
      dualForwardEnabled: cfg.dualForwardEnabled,
      dualForwardUrl: cfg.dualForwardUrl,
      validCallMinSeconds: cfg.validCallMinSeconds,
      autoWriteFollowup: cfg.autoWriteFollowup,
      riskKeywordsText: (cfg.riskKeywords || []).join("，")
    });
    setDevices(devList);
    setAdvisorStats(stats);
  };

  const loadTeamCandidates = async () => {
    if (!isTeamManager) return;
    try {
      const list = await listReLeadDispatchTargets();
      setTeamUsers(
        (list || []).map((u) => ({
          userId: u.userId,
          userName: u.userName || `员工#${u.userId}`,
          deptName: u.deptName
        }))
      );
    } catch {
      setTeamUsers([]);
    }
  };

  const loadCustomerOptions = async () => {
    try {
      const list = await listReOpportunities();
      setCustomerOptions(
        (list || []).slice(0, 200).map((o) => {
          const name = o.primaryCustomerName || o.title || `客户#${o.id}`;
          return {
            id: Number(o.id),
            customerName: name,
            label: `${name}${o.primaryCustomerPhoneMasked ? ` (${o.primaryCustomerPhoneMasked})` : ""}`
          };
        })
      );
    } catch {
      setCustomerOptions([]);
    }
  };

  const reloadAll = async () => {
    setLoading(true);
    try {
      const [, , , groups] = await Promise.all([
        loadCalls(),
        loadWechat(),
        loadConfigAndDevices(),
        listCustomerAudioGroups()
      ]);
      setCustomerAudioGroups(groups || []);
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "加载工作机与EC数据失败"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reloadAll();
  }, []);

  useEffect(() => {
    if (isTeamManager) void loadTeamCandidates();
  }, [isTeamManager]);

  const handleTranscribeCall = async (callId: number) => {
    setTranscribingCallId(callId);
    try {
      await transcribeWorkphoneCall(callId);
      toast.success("百炼语音转写完成，已更新逐字稿与摘要");
      await loadCalls();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "语音转写失败"));
    } finally {
      setTranscribingCallId(null);
    }
  };

  const openCustomerComm = (oppId?: number, custName?: string) => {
    if (!oppId) {
      toast.info("该条记录尚未关联具体建档客户");
      return;
    }
    setCommDrawerOppId(oppId);
    setCommDrawerCustName(custName || `客户 #${oppId}`);
    setCommDrawerVisible(true);
  };

  const openCustomerAudioSynthesis = (row: CustomerAudioGroupSummaryItem) => {
    setSynthesisOppId(row.opportunityId);
    setSynthesisCustName(row.customerName);
    setSynthesisDrawerVisible(true);
  };

  const handleSimulatedSync = async (scenario: "STANDARD" | "RISK_DEMO") => {
    setSyncing(true);
    try {
      const res = await triggerEcDualSync({ scenario });
      toast.success(res.message);
      await reloadAll();
      if (scenario === "RISK_DEMO") {
        setWxFilter("RISK");
        setActiveTab("wechat");
        await loadWechat({ filterType: "RISK", page: 1 });
      }
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "同步测试执行失败"));
    } finally {
      setSyncing(false);
    }
  };

  const saveConfig = async () => {
    setConfigSaving(true);
    try {
      const keywords = configForm.riskKeywordsText
        .split(/[,，\n]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const saved = await updateWorkphoneConfig({
        providerMode: configForm.providerMode,
        ecEnabled: configForm.ecEnabled,
        ecCorpId: configForm.ecCorpId,
        ecAppId: configForm.ecAppId,
        ecAppSecret: configForm.ecAppSecret || undefined,
        ecApiBaseUrl: configForm.ecApiBaseUrl,
        webhookSecret: configForm.webhookSecret,
        dualForwardEnabled: configForm.dualForwardEnabled,
        dualForwardUrl: configForm.dualForwardUrl,
        validCallMinSeconds: configForm.validCallMinSeconds,
        autoWriteFollowup: configForm.autoWriteFollowup,
        riskKeywords: keywords
      });
      setConfig(saved);
      toast.success("EC 双推与工作机监管规则已保存生效");
      await reloadAll();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "保存配置失败"));
    } finally {
      setConfigSaving(false);
    }
  };

  const openDeviceModal = (row?: WorkphoneDeviceDto) => {
    if (row) {
      setDeviceForm({
        id: row.id,
        deviceCode: row.deviceCode,
        deviceModel: row.deviceModel,
        workPhone: row.workPhone,
        wechatId: row.wechatId,
        wechatNickname: row.wechatNickname,
        ecUserId: row.ecUserId,
        boundUserId: row.boundUserId,
        deviceStatus: row.deviceStatus,
        remark: row.remark
      });
    } else {
      setDeviceForm({
        id: undefined,
        deviceCode: "",
        deviceModel: "Redmi Note 13 政企定制版 (EC工作机)",
        workPhone: "",
        wechatId: "",
        wechatNickname: "",
        ecUserId: "",
        boundUserId: undefined,
        deviceStatus: "ONLINE",
        remark: ""
      });
    }
    setDeviceModalVisible(true);
  };

  const submitDevice = async () => {
    if (!deviceForm.deviceCode.trim()) {
      toast.warning("请填写工作手机设备号（IMEI/SN）");
      return;
    }
    setDeviceSaving(true);
    try {
      await saveWorkphoneDevice({ ...deviceForm });
      toast.success("工作手机绑定信息已保存");
      setDeviceModalVisible(false);
      await loadConfigAndDevices();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "保存工作机失败"));
    } finally {
      setDeviceSaving(false);
    }
  };

  const openHandover = (row: WorkphoneDeviceDto) => {
    setHandoverTargetDevice(row);
    setHandoverForm({ targetUserId: undefined, transferOpportunities: true, remark: "" });
    setHandoverVisible(true);
  };

  const submitHandover = async () => {
    if (!handoverTargetDevice || !handoverForm.targetUserId) {
      toast.warning("请选择接手该工作机的新销售顾问");
      return;
    }
    setHandoverSaving(true);
    try {
      const res = await handoverWorkphoneDevice(handoverTargetDevice.id, {
        targetUserId: handoverForm.targetUserId,
        transferOpportunities: handoverForm.transferOpportunities,
        remark: handoverForm.remark
      });
      toast.success(
        `交接完成：设备 ${res.deviceCode} 已由 ${res.previousUserName} 改绑至 ${res.newUserName}，同步移交私客 ${res.transferredOpportunityCount} 组`
      );
      setHandoverVisible(false);
      await loadConfigAndDevices();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "交接失败"));
    } finally {
      setHandoverSaving(false);
    }
  };

  const openHubUploadAudio = () => {
    if (!customerOptions.length) void loadCustomerOptions();
    setUploadAudioVisible(true);
  };

  const submitHubUploadAudio = async () => {
    if (!pickedAudioFile) {
      toast.warning("请先选择录音文件（支持 mp3 / wav / m4a / aac / amr）");
      return;
    }
    setUploadAudioSaving(true);
    try {
      const fd = new FormData();
      fd.append("file", pickedAudioFile);
      if (uploadAudioForm.opportunityId) {
        fd.append("opportunityId", String(uploadAudioForm.opportunityId));
        const found = customerOptions.find((c) => c.id === uploadAudioForm.opportunityId);
        if (found?.customerName) fd.append("customerName", found.customerName);
      } else if (uploadAudioForm.customerName.trim()) {
        fd.append("customerName", uploadAudioForm.customerName.trim());
      }
      fd.append("sceneType", uploadAudioForm.sceneType || "CALL");
      fd.append("durationSec", String(uploadAudioForm.durationSec || 60));
      fd.append("direction", uploadAudioForm.direction || "OUTBOUND");
      if (uploadAudioForm.projectName.trim()) fd.append("projectName", uploadAudioForm.projectName.trim());
      if (uploadAudioForm.transcriptText.trim()) fd.append("transcriptText", uploadAudioForm.transcriptText.trim());
      await uploadWorkphoneCallAudio(fd);
      toast.success("录音已上传归档，AI 正在自动转写并同步更新客户全渠道研判");
      setUploadAudioVisible(false);
      setPickedAudioFile(null);
      setUploadAudioForm((prev) => ({ ...prev, transcriptText: "" }));
      setActiveTab("calls");
      await reloadAll();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "上传录音失败"));
    } finally {
      setUploadAudioSaving(false);
    }
  };

  const openHubImportWechat = () => {
    if (!customerOptions.length) void loadCustomerOptions();
    setImportWxVisible(true);
  };

  const submitHubImportWechat = async () => {
    if (importWxMode === "screenshot") {
      if (!pickedWxImage) {
        toast.warning("请先选择微信聊天截图（支持 PNG / JPG / WebP）");
        return;
      }
      setImportWxSaving(true);
      try {
        const fd = new FormData();
        fd.append("file", pickedWxImage);
        if (importWxOppId) {
          fd.append("opportunityId", String(importWxOppId));
          const found = customerOptions.find((c) => c.id === importWxOppId);
          if (found?.customerName) fd.append("customerName", found.customerName);
        } else if (importWxCustomerName.trim()) {
          fd.append("customerName", importWxCustomerName.trim());
        }
        const rows = await uploadWechatScreenshot(fd);
        toast.success(`AI 视觉识图已解析归档 ${rows.length} 条微信记录并并入客户全渠道研判`);
        setPickedWxImage(null);
        if (wxPreviewUrl) {
          URL.revokeObjectURL(wxPreviewUrl);
          setWxPreviewUrl("");
        }
        setImportWxVisible(false);
        setActiveTab("wechat");
        await reloadAll();
      } catch (e) {
        toast.error(extractApiErrorMessage(e, "微信截图识图失败"));
      } finally {
        setImportWxSaving(false);
      }
      return;
    }

    if (!importWxRawText.trim()) {
      toast.warning("请粘贴微信聊天记录文本");
      return;
    }
    setImportWxSaving(true);
    try {
      const rows = await importBatchWorkphoneWechat({
        opportunityId: importWxOppId,
        rawChatText: importWxRawText,
        sourceChannel: "APP_IMPORT"
      });
      toast.success(`已归档 ${rows.length} 条微信聊天记录并完成防飞单扫描`);
      setImportWxRawText("");
      setImportWxVisible(false);
      setActiveTab("wechat");
      await reloadAll();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "归档微信记录失败"));
    } finally {
      setImportWxSaving(false);
    }
  };

  const tabOptions: Array<{ value: WorkphoneTab; label: string }> = [
    { value: "customers", label: "按客户合并剖析" },
    { value: "calls", label: "全触点录音与AI转写" },
    { value: "wechat", label: "微信聊天记录审计" },
    ...(isTeamManager
      ? [
          { value: "stats" as const, label: "顾问真实通时与互动统计" },
          { value: "devices" as const, label: "定制工作机与离职交接" },
          { value: "channels" as const, label: "线索接入与企微推送" }
        ]
      : []),
    ...(isCompanyAdmin ? [{ value: "ec_config" as const, label: "接入与回调配置" }] : [])
  ];

  const totalRiskCount = callKpis.riskCallCount + wxKpis.riskMessageCount;

  return (
    <section className="flex flex-col gap-3.5 pb-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="m-0 text-xl font-bold text-fg">
          {isSettingsRoute ? "EC 开放平台双推与定制工作机接入中心" : "工作机通话录音与微信留痕中心"}
        </h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="sm" onClick={openHubUploadAudio}>
            上传录音
          </Button>
          <Button variant="outline" size="sm" onClick={openHubImportWechat}>
            导入微信记录
          </Button>
          <Button variant="soft" size="sm" onClick={() => setCopilotDrawerVisible(true)}>
            话术助手
          </Button>
          {isTeamManager && (
            <Button
              variant="outline"
              size="sm"
              loading={syncing}
              onClick={() => void handleSimulatedSync("STANDARD")}
            >
              同步工作机
            </Button>
          )}
          <Button variant="outline" size="sm" loading={loading} onClick={() => void reloadAll()}>
            刷新
          </Button>
        </div>
      </div>

      {/* 核心汇总指标卡 */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SurfaceCard padding="md">
          <div className="text-xs text-fg-muted">通话录音总计 / 有效通次 (≥{callKpis.validCallMinSeconds}秒)</div>
          <div className="my-1.5 text-xl font-bold text-fg tabular-nums">
            {callKpis.totalCalls} 通 <span className="text-emerald-600">/ {callKpis.validCalls} 有效</span>
          </div>
          <div className="text-xs text-fg-muted">累计接通时长 {formatDurationZh(callKpis.totalDurationSec)}</div>
        </SurfaceCard>

        <SurfaceCard padding="md">
          <div className="text-xs text-fg-muted">微信 / 企微存档消息</div>
          <div className="my-1.5 text-xl font-bold text-fg tabular-nums">{wxKpis.totalMessages} 条</div>
          <div className="text-xs text-fg-muted">含员工撤回强制留底 {wxKpis.recalledCount} 条</div>
        </SurfaceCard>

        <SurfaceCard padding="md">
          <div className="text-xs text-fg-muted">防飞单 / 私返佣高危预警</div>
          <div className={cn("my-1.5 text-xl font-bold tabular-nums", totalRiskCount > 0 ? "text-red-600" : "text-fg")}>
            {totalRiskCount} 条
          </div>
          <div className="text-xs text-fg-muted">通话 {callKpis.riskCallCount} · 微信 {wxKpis.riskMessageCount}</div>
        </SurfaceCard>

        <SurfaceCard padding="md">
          <div className="text-xs text-fg-muted">在线工作机 / EC 双推状态</div>
          <div className="my-1.5 text-xl font-bold text-emerald-600 tabular-nums">{devices.length} 台设备绑定</div>
          <div className="text-xs text-fg-muted">
            {config?.dualForwardEnabled ? "双推已开启（EC 与天枢同步接收）" : "单向直收模式"}
          </div>
        </SurfaceCard>
      </div>

      <div>
        <SegmentedTabs value={activeTab} onChange={setActiveTab} options={tabOptions} />
      </div>

      {/* Tab 0: 按客户合并剖析 */}
      {activeTab === "customers" && (
        <SurfaceCard padding="md">
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-surface-subtle text-fg-muted">
                  <th className="min-w-[165px] px-3 py-2 font-medium">客户姓名 / 电话</th>
                  <th className="w-[235px] px-3 py-2 font-medium">留痕构成</th>
                  <th className="w-[140px] px-3 py-2 font-medium">录音 / 时长</th>
                  <th className="w-[110px] px-3 py-2 text-center font-medium">研判状态</th>
                  <th className="w-[145px] px-3 py-2 font-medium">最近时间</th>
                  <th className="w-[132px] px-3 py-2 text-center font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {customerAudioGroups.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-fg-muted">
                      暂无客户多阶段录音聚合记录
                    </td>
                  </tr>
                ) : (
                  customerAudioGroups.map((row) => (
                    <tr key={row.opportunityId} className="border-b border-line-subtle last:border-b-0 hover:bg-surface-hover/40">
                      <td className="px-3 py-2">
                        <Button size="xs" variant="link" onClick={() => openCustomerAudioSynthesis(row)}>
                          <strong>{row.customerName}</strong>
                        </Button>
                        <div className="text-[11.5px] text-fg-muted">
                          {row.phoneMasked || "-"} · {row.ownerUserName}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1">
                          <StatusBadge tone="primary">电话{row.callCount}</StatusBadge>
                          <StatusBadge tone="warning">带看{row.visitOnsiteCount}</StatusBadge>
                          <StatusBadge tone="danger">谈单{row.negotiationCount}</StatusBadge>
                          <StatusBadge tone="success">微信{row.wechatMsgCount || 0}</StatusBadge>
                        </div>
                      </td>
                      <td className="px-3 py-2 tabular-nums text-fg">
                        <strong>{row.totalAudios} 段</strong> · {formatDurationZh(row.totalDurationSec)}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <StatusBadge tone={row.hasSynthesis ? "success" : "neutral"}>
                          {row.hasSynthesis ? "已研判" : "待研判"}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-2 tabular-nums text-fg-secondary">{formatTime(row.latestStartedAt)}</td>
                      <td className="px-3 py-2 text-center">
                        <Button size="xs" variant="link" onClick={() => openCustomerAudioSynthesis(row)}>
                          查看与合并研判
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SurfaceCard>
      )}

      {/* Tab 1: 全触点录音与AI转写 */}
      {activeTab === "calls" && (
        <SurfaceCard padding="md">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <SegmentedTabs
                size="sm"
                value={callSceneFilter}
                onChange={(v) => {
                  setCallSceneFilter(v);
                  setCallPage(1);
                  void loadCalls({ sceneType: v, page: 1 });
                }}
                options={[
                  { value: "ALL", label: "全部场景" },
                  { value: "CALL", label: "电话外呼" },
                  { value: "VISIT_ONSITE", label: "现场带看" },
                  { value: "NEGOTIATION", label: "案场谈单" }
                ]}
              />
              <SegmentedTabs
                size="sm"
                value={callFilter}
                onChange={(v) => {
                  setCallFilter(v);
                  setCallPage(1);
                  void loadCalls({ filterType: v, page: 1 });
                }}
                options={[
                  { value: "ALL", label: "全部状态" },
                  { value: "VALID", label: `有效 (≥${callKpis.validCallMinSeconds}秒)` },
                  { value: "SHORT", label: `短呼 (<${callKpis.validCallMinSeconds}秒)` },
                  { value: "RISK", label: "飞单预警" }
                ]}
              />
            </div>
            <div className="flex items-center gap-2">
              <Input
                value={callKeyword}
                onChange={(e) => setCallKeyword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    setCallPage(1);
                    void loadCalls({ page: 1 });
                  }
                }}
                placeholder="搜客户/楼盘/顾问/设备/转写关键词"
                className="h-8 w-[240px] text-xs"
              />
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  setCallPage(1);
                  void loadCalls({ page: 1 });
                }}
              >
                查询
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-surface-subtle text-fg-muted">
                  <th className="w-[190px] px-3 py-2 font-medium">时间 / 场景与来源</th>
                  <th className="w-[165px] px-3 py-2 font-medium">顾问 / 工作机</th>
                  <th className="w-[165px] px-3 py-2 font-medium">通话客户</th>
                  <th className="w-[155px] px-3 py-2 font-medium">通时与有效性</th>
                  <th className="w-[270px] px-3 py-2 font-medium">在线听录音</th>
                  <th className="min-w-[240px] px-3 py-2 font-medium">AI 语音转写摘要 &amp; 风控扫描</th>
                  <th className="w-[215px] px-3 py-2 font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {callRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-fg-muted">
                      暂无符合条件的录音记录
                    </td>
                  </tr>
                ) : (
                  callRows.map((row) => (
                    <tr key={row.id} className="border-b border-line-subtle align-top last:border-b-0 hover:bg-surface-hover/40">
                      <td className="px-3 py-2">
                        <div className="tabular-nums text-fg">{formatTime(row.startedAt)}</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          <StatusBadge
                            tone={
                              row.sceneType === "NEGOTIATION"
                                ? "danger"
                                : row.sceneType === "VISIT_ONSITE"
                                  ? "warning"
                                  : "primary"
                            }
                          >
                            {row.sceneType === "NEGOTIATION"
                              ? "案场谈单"
                              : row.sceneType === "VISIT_ONSITE"
                                ? "现场带看"
                                : "电话外呼"}
                          </StatusBadge>
                          <StatusBadge tone="neutral">
                            {row.projectName || SOURCE_LABELS[row.sourceChannel] || row.sourceChannel}
                          </StatusBadge>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <strong className="text-fg">{row.advisorName}</strong>
                        <div className="text-[11.5px] text-fg-muted">{row.workPhone || row.deviceCode || "工作机在线"}</div>
                      </td>
                      <td className="px-3 py-2">
                        {row.opportunityId ? (
                          <Button size="xs" variant="link" onClick={() => openCustomerComm(row.opportunityId, row.customerName)}>
                            {row.customerName}
                          </Button>
                        ) : (
                          <span>{row.customerName}</span>
                        )}
                        <div className="text-[11.5px] tabular-nums text-fg-muted">{row.customerPhoneMasked}</div>
                      </td>
                      <td className="px-3 py-2">
                        <StatusBadge tone={row.validCall ? "success" : "neutral"}>
                          {row.validCall ? "有效跟进" : "未达标短呼"} · {formatDurationZh(row.durationSec)}
                        </StatusBadge>
                        {row.autoFollowupWritten && (
                          <div className="mt-1 text-[11.5px] text-emerald-600">✓ 已自动顺延保护期</div>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <audio
                          src={resolveWorkphoneAudioUrl(row.recordingUrl)}
                          controls
                          preload="none"
                          className="h-8 w-[248px]"
                        />
                      </td>
                      <td className="px-3 py-2">
                        {row.riskFlag && (
                          <div className="mb-1 text-xs font-semibold text-red-600">风险提示：{row.riskReason}</div>
                        )}
                        <div className="text-fg-secondary">{row.aiSummary || row.transcriptText || "-"}</div>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <Button
                            size="xs"
                            variant="link"
                            className="text-emerald-600"
                            onClick={() => {
                              setDeepCallId(row.id);
                              setDeepDrawerVisible(true);
                            }}
                          >
                            AI双向解剖
                          </Button>
                          <Button
                            size="xs"
                            variant="link"
                            className="text-amber-600"
                            loading={transcribingCallId === row.id}
                            onClick={() => void handleTranscribeCall(row.id)}
                          >
                            AI转写
                          </Button>
                          {row.opportunityId && (
                            <Button
                              size="xs"
                              variant="link"
                              onClick={() => openCustomerComm(row.opportunityId, row.customerName)}
                            >
                              对话窗
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <ReTablePager
            page={callPage}
            size={callSize}
            total={callTotal}
            onPageChange={setCallPage}
            onSizeChange={setCallSize}
            onChange={({ page: p, size: s }) => void loadCalls({ page: p, size: s })}
          />
        </SurfaceCard>
      )}

      {/* Tab 2: 微信聊天记录审计 */}
      {activeTab === "wechat" && (
        <SurfaceCard padding="md">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
            <SegmentedTabs
              size="sm"
              value={wxFilter}
              onChange={(v) => {
                setWxFilter(v);
                setWxPage(1);
                void loadWechat({ filterType: v, page: 1 });
              }}
              options={[
                { value: "ALL", label: "全部微信消息" },
                { value: "RISK", label: `防飞单敏感词命中 (${wxKpis.riskMessageCount})` },
                { value: "RECALLED", label: `撤回消息留底 (${wxKpis.recalledCount})` }
              ]}
            />
            <div className="flex items-center gap-2">
              <Input
                value={wxKeyword}
                onChange={(e) => setWxKeyword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    setWxPage(1);
                    void loadWechat({ page: 1 });
                  }
                }}
                placeholder="搜聊天内容/客户微信/顾问姓名"
                className="h-8 w-[250px] text-xs"
              />
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  setWxPage(1);
                  void loadWechat({ page: 1 });
                }}
              >
                查询
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-surface-subtle text-fg-muted">
                  <th className="w-[175px] px-3 py-2 font-medium">发送时间 / 通道</th>
                  <th className="w-[215px] px-3 py-2 font-medium">顾问 ↔ 客户微信</th>
                  <th className="min-w-[300px] px-3 py-2 font-medium">聊天原文（含语音转文字与撤回留底）</th>
                  <th className="w-[155px] px-3 py-2 font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {wxRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-fg-muted">
                      暂无符合条件的微信存档消息
                    </td>
                  </tr>
                ) : (
                  wxRows.map((row) => (
                    <tr key={row.id} className="border-b border-line-subtle align-top last:border-b-0 hover:bg-surface-hover/40">
                      <td className="px-3 py-2">
                        <div className="tabular-nums text-fg">{formatTime(row.sentAt)}</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          <StatusBadge tone="neutral">{SOURCE_LABELS[row.sourceChannel] || row.sourceChannel}</StatusBadge>
                          {row.recalled && <StatusBadge tone="warning">已撤回·留底</StatusBadge>}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div>
                          <strong className="text-fg">{row.advisorName}</strong>
                          <span className="text-fg-muted">
                            {row.senderRole === "ADVISOR" ? " 发出 " : " 收到 "}
                          </span>
                          {row.opportunityId ? (
                            <Button
                              size="xs"
                              variant="link"
                              onClick={() => openCustomerComm(row.opportunityId, row.customerName)}
                            >
                              {row.customerWechatNick || row.customerName}
                            </Button>
                          ) : (
                            <span>{row.customerWechatNick || row.customerName}</span>
                          )}
                        </div>
                        <div className="text-[11.5px] text-fg-muted">工作微信号：{row.workWechatId || "-"}</div>
                      </td>
                      <td className="px-3 py-2">
                        <div className={cn(row.recalled && "text-fg-muted line-through")}>{row.contentText}</div>
                        {row.riskFlag && (
                          <div className="mt-1 font-semibold text-red-600">合规预警：{row.riskReason}</div>
                        )}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {row.opportunityId && (
                          <div className="inline-flex items-center gap-2">
                            <Button
                              size="xs"
                              variant="link"
                              onClick={() => openCustomerComm(row.opportunityId, row.customerName)}
                            >
                              还原聊天窗口
                            </Button>
                            <Button
                              size="xs"
                              variant="link"
                              onClick={() => navigate(`/apps/real_estate/customers/opportunities/${row.opportunityId}`)}
                            >
                              客户档案
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <ReTablePager
            page={wxPage}
            size={wxSize}
            total={wxTotal}
            onPageChange={setWxPage}
            onSizeChange={setWxSize}
            onChange={({ page: p, size: s }) => void loadWechat({ page: p, size: s })}
          />
        </SurfaceCard>
      )}

      {/* Tab 3: 顾问真实通时与互动统计 */}
      {activeTab === "stats" && isTeamManager && (
        <SurfaceCard padding="md">
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-surface-subtle text-fg-muted">
                  <th className="w-[130px] px-3 py-2 font-medium">销售顾问</th>
                  <th className="w-[150px] px-3 py-2 font-medium">所属部门</th>
                  <th className="min-w-[210px] px-3 py-2 font-medium">绑定工作机 / 工作微信</th>
                  <th className="w-[100px] px-3 py-2 font-medium">总呼叫(通)</th>
                  <th className="w-[100px] px-3 py-2 font-medium">有效通次</th>
                  <th className="w-[130px] px-3 py-2 font-medium">累计真实通时</th>
                  <th className="w-[115px] px-3 py-2 font-medium">微信互动(条)</th>
                  <th className="w-[110px] px-3 py-2 font-medium">风控预警</th>
                </tr>
              </thead>
              <tbody>
                {pagedStats.map((row) => (
                  <tr key={row.advisorUserId} className="border-b border-line-subtle last:border-b-0">
                    <td className="px-3 py-2 font-medium text-fg">{row.advisorName}</td>
                    <td className="px-3 py-2 text-fg-secondary">{row.deptName}</td>
                    <td className="px-3 py-2">
                      <div>
                        {row.deviceCode || "未绑定制机"} {row.workPhone ? `(${row.workPhone})` : ""}
                      </div>
                      <div className="text-[11.5px] text-fg-muted">{row.wechatNickname || "-"}</div>
                    </td>
                    <td className="px-3 py-2 tabular-nums">{row.totalCalls}</td>
                    <td className="px-3 py-2 font-bold tabular-nums text-emerald-600">{row.validCalls}</td>
                    <td className="px-3 py-2 tabular-nums">{formatDurationZh(row.totalDurationSec)}</td>
                    <td className="px-3 py-2 tabular-nums">{row.wechatMsgCount}</td>
                    <td className="px-3 py-2">
                      <StatusBadge tone={row.riskCount > 0 ? "danger" : "success"}>
                        {row.riskCount > 0 ? `${row.riskCount} 次预警` : "合规正常"}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ReTablePager
            page={statPage}
            size={statSize}
            total={statTotal}
            onPageChange={setStatPage}
            onSizeChange={setStatSize}
          />
        </SurfaceCard>
      )}

      {/* Tab 4: 定制工作机与离职交接 */}
      {activeTab === "devices" && isTeamManager && (
        <SurfaceCard padding="md">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <Input
                value={deviceKeyword}
                onChange={(e) => setDeviceKeyword(e.target.value)}
                placeholder="搜IMEI/工作手机号/微信号/领用人"
                className="h-8 w-[260px] text-xs"
              />
              <Button size="xs" variant="outline" onClick={() => void loadConfigAndDevices()}>
                查询
              </Button>
            </div>
            {isCompanyAdmin && (
              <Button size="xs" variant="primary" onClick={() => openDeviceModal()}>
                + 登记新定制工作机
              </Button>
            )}
          </div>

          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-surface-subtle text-fg-muted">
                  <th className="w-[165px] px-3 py-2 font-medium">设备号 (IMEI/SN)</th>
                  <th className="min-w-[180px] px-3 py-2 font-medium">定制机型号</th>
                  <th className="w-[125px] px-3 py-2 font-medium">工作手机号</th>
                  <th className="min-w-[175px] px-3 py-2 font-medium">绑定工作微信</th>
                  <th className="w-[115px] px-3 py-2 font-medium">EC坐席ID</th>
                  <th className="w-[155px] px-3 py-2 font-medium">当前领用销售</th>
                  <th className="w-[145px] px-3 py-2 font-medium">累计留痕</th>
                  <th className="w-[160px] px-3 py-2 font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {pagedDevices.map((row) => (
                  <tr key={row.id} className="border-b border-line-subtle last:border-b-0">
                    <td className="px-3 py-2 font-mono text-fg">{row.deviceCode}</td>
                    <td className="px-3 py-2 text-fg-secondary">{row.deviceModel}</td>
                    <td className="px-3 py-2 tabular-nums">{row.workPhone}</td>
                    <td className="px-3 py-2">
                      <div>{row.wechatNickname || "-"}</div>
                      <div className="text-[11.5px] text-fg-muted">{row.wechatId || "-"}</div>
                    </td>
                    <td className="px-3 py-2 font-mono text-fg-secondary">{row.ecUserId || "-"}</td>
                    <td className="px-3 py-2">
                      <strong className="text-fg">{row.boundUserName || "待分配"}</strong>
                      <div className="text-[11.5px] text-fg-muted">{row.boundDeptName || ""}</div>
                    </td>
                    <td className="px-3 py-2 tabular-nums text-fg-secondary">
                      通话 {row.callCount} · 微信 {row.wechatCount}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {isCompanyAdmin && (
                          <Button size="xs" variant="link" onClick={() => openDeviceModal(row)}>
                            编辑
                          </Button>
                        )}
                        <Button
                          size="xs"
                          variant="link"
                          className="text-amber-600"
                          onClick={() => openHandover(row)}
                        >
                          离职一键交接
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ReTablePager
            page={devPage}
            size={devSize}
            total={devTotal}
            onPageChange={setDevPage}
            onSizeChange={setDevSize}
          />
        </SurfaceCard>
      )}

      {/* Tab 4.5: 外部线索与企微推送 */}
      {activeTab === "channels" && isTeamManager && <ReExternalChannelsPanel />}

      {/* Tab 5: EC 接入与回调配置 */}
      {activeTab === "ec_config" && isCompanyAdmin && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[13fr_11fr]">
          <SurfaceCard padding="md">
            <strong className="mb-3 block border-b border-line-subtle pb-2 text-sm text-fg">
              1. EC 开放平台双推同步与质检参数
            </strong>
            <div className="flex flex-col gap-3 text-xs">
              <div>
                <label className="mb-1.5 block font-medium text-fg-secondary">接入模式</label>
                <div className="flex flex-wrap gap-4">
                  {[
                    { value: "EC_DUAL_SYNC", label: "EC 开放平台 + 天枢双推并行（推荐）" },
                    { value: "CUSTOM_WORKPHONE", label: "纯定制机直推" },
                    { value: "WECOM_DIRECT", label: "企微会话存档直连" }
                  ].map((opt) => (
                    <label key={opt.value} className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="radio"
                        name="wp-provider-mode"
                        checked={configForm.providerMode === opt.value}
                        onChange={() => setConfigForm({ ...configForm, providerMode: opt.value })}
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-fg-secondary">EC 企业编号</label>
                  <Input
                    value={configForm.ecCorpId}
                    onChange={(e) => setConfigForm({ ...configForm, ecCorpId: e.target.value })}
                    placeholder="在 EC 管理后台的开放平台设置中获取企业编号"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-fg-secondary">EC 应用编号</label>
                  <Input
                    value={configForm.ecAppId}
                    onChange={(e) => setConfigForm({ ...configForm, ecAppId: e.target.value })}
                    placeholder="输入 EC 自建应用编号"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-fg-secondary">EC 应用密钥</label>
                <Input
                  type="password"
                  value={configForm.ecAppSecret}
                  onChange={(e) => setConfigForm({ ...configForm, ecAppSecret: e.target.value })}
                  placeholder={
                    config?.ecAppSecretMasked
                      ? `已配置 (${config.ecAppSecretMasked})，不修改请留空`
                      : "输入 EC 应用密钥"
                  }
                />
              </div>

              <div className="flex flex-col gap-2">
                <Switch
                  checked={configForm.dualForwardEnabled}
                  onCheckedChange={(v) => setConfigForm({ ...configForm, dualForwardEnabled: v })}
                  label="开启双系统并行推送（EC 原软件与天枢平台同步接收数据，互不抢占）"
                />
                {configForm.dualForwardEnabled && (
                  <Input
                    value={configForm.dualForwardUrl}
                    onChange={(e) => setConfigForm({ ...configForm, dualForwardUrl: e.target.value })}
                    placeholder="选填：若企微回调先指到本系统，填入 EC 回调 URL 实现毫秒级原样分流"
                  />
                )}
              </div>

              <div>
                <label className="mb-1 block font-medium text-fg-secondary">有效跟进通时门槛</label>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={5}
                    max={600}
                    step={5}
                    value={configForm.validCallMinSeconds}
                    onChange={(e) => setConfigForm({ ...configForm, validCallMinSeconds: Number(e.target.value) || 30 })}
                    className="w-24 tabular-nums"
                  />
                  <span className="text-fg-muted">秒（低于该秒数视为敷衍短呼，不顺延掉公海保护期）</span>
                </div>
              </div>

              <Switch
                checked={configForm.autoWriteFollowup}
                onCheckedChange={(v) => setConfigForm({ ...configForm, autoWriteFollowup: v })}
                label="有效通话自动生成客户跟进记录并顺延 7 天公海保护期"
              />

              <div>
                <label className="mb-1 block font-medium text-fg-secondary">防飞单敏感词库</label>
                <Textarea
                  rows={3}
                  value={configForm.riskKeywordsText}
                  onChange={(e) => setConfigForm({ ...configForm, riskKeywordsText: e.target.value })}
                  placeholder="用逗号分隔，如：加我私人微信，私下返佣，换个名字买"
                />
              </div>

              <div>
                <Button variant="primary" size="sm" loading={configSaving} onClick={() => void saveConfig()}>
                  保存接入与质检配置
                </Button>
              </div>
            </div>
          </SurfaceCard>

          <div className="flex flex-col gap-3">
            <SurfaceCard padding="md">
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-line-subtle pb-2">
                <strong className="text-sm text-fg">2. 天枢系统回调接收地址（填入 EC / 定制机后台）</strong>
                <Button size="xs" variant="link" onClick={() => setShowWebhookSecrets((v) => !v)}>
                  {showWebhookSecrets ? "隐藏密钥" : "显示完整密钥"}
                </Button>
              </div>
              <div className="flex flex-col gap-3">
                {[
                  {
                    label: "① EC 开放平台统一 Webhook 地址（自动识别通话与企微消息）",
                    url: config?.ecWebhookUrl || "",
                    copyLabel: "EC Webhook 地址"
                  },
                  {
                    label: "② 定制工作机「通话录音」专用回调地址",
                    url: config?.callWebhookUrl || "",
                    copyLabel: "通话录音回调地址"
                  },
                  {
                    label: "③ 定制工作机 / 企微「微信聊天记录」专用回调地址",
                    url: config?.wechatWebhookUrl || "",
                    copyLabel: "微信消息回调地址"
                  }
                ].map((wh) => (
                  <div key={wh.label} className="rounded-lg border border-line bg-surface-subtle px-3 py-2.5">
                    <div className="mb-1.5 text-xs font-semibold text-fg-secondary">{wh.label}</div>
                    <div className="flex items-center justify-between gap-2">
                      <code className="flex-1 break-all rounded-md bg-blue-50 px-2 py-1.5 text-xs text-blue-700">
                        {maskWebhookUrl(wh.url)}
                      </code>
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() =>
                          void copyTextWithToast(
                            wh.url,
                            `${wh.copyLabel}已复制到剪贴板，可直接粘贴到 EC / 定制机后台`
                          )
                        }
                      >
                        复制
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </SurfaceCard>

            <SurfaceCard padding="md">
              <strong className="mb-2.5 block border-b border-line-subtle pb-2 text-sm text-fg">
                3. 三步配通指南（不影响原 EC 正常使用）
              </strong>
              <ol className="m-0 list-decimal space-y-1.5 pl-4 text-[13px] leading-relaxed text-fg-secondary">
                <li>
                  <strong className="text-fg">复制上方地址</strong>
                  ：部署公网域名后，复制第①条地址填入 EC 管理后台「开发设置 / 回调推送」（通话记录与跟进事件）。
                </li>
                <li>
                  <strong className="text-fg">对齐员工工作机</strong>：在「定制工作机与离职交接」Tab 中把销售的{" "}
                  <code>EC坐席ID / 工作手机号 / 工作微信号</code> 与本系统账号绑定。
                </li>
                <li>
                  <strong className="text-fg">双边无损运行</strong>
                  ：销售继续正常使用手里的定制手机打电话、聊微信，EC 原软件照常留存，同时所有录音与聊天毫秒级抄送进天枢客户档案！
                </li>
              </ol>
            </SurfaceCard>
          </div>
        </div>
      )}

      {/* 弹窗 1：登记/编辑定制工作机 */}
      <ModalDialog
        open={deviceModalVisible}
        onOpenChange={setDeviceModalVisible}
        title={deviceForm.id ? "编辑定制工作手机" : "登记新定制工作手机"}
        maxWidth="520px"
        footer={
          <>
            <Button variant="outline" onClick={() => setDeviceModalVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={deviceSaving} onClick={() => void submitDevice()}>
              保存绑定
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-2.5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">设备号(IMEI) *</label>
            <Input
              value={deviceForm.deviceCode}
              onChange={(e) => setDeviceForm({ ...deviceForm, deviceCode: e.target.value })}
              placeholder="如 IMEI-863921058803"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">定制机型号</label>
            <Input
              value={deviceForm.deviceModel}
              onChange={(e) => setDeviceForm({ ...deviceForm, deviceModel: e.target.value })}
              placeholder="如 Redmi Note 13 政企定制版"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">本机工作手机号</label>
              <Input
                value={deviceForm.workPhone}
                onChange={(e) => setDeviceForm({ ...deviceForm, workPhone: e.target.value })}
                placeholder="如 13810086603"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">EC 坐席员工ID</label>
              <Input
                value={deviceForm.ecUserId}
                onChange={(e) => setDeviceForm({ ...deviceForm, ecUserId: e.target.value })}
                placeholder="选填，如 EC_UID_1003"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">绑定工作微信号</label>
              <Input
                value={deviceForm.wechatId}
                onChange={(e) => setDeviceForm({ ...deviceForm, wechatId: e.target.value })}
                placeholder="如 wxid_tianshu_bj03"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">工作微信昵称</label>
              <Input
                value={deviceForm.wechatNickname}
                onChange={(e) => setDeviceForm({ ...deviceForm, wechatNickname: e.target.value })}
                placeholder="如 天枢新房顾问-小陈"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">领用销售顾问</label>
            <Select
              value={deviceForm.boundUserId ? String(deviceForm.boundUserId) : "__NONE__"}
              onValueChange={(v) => setDeviceForm({ ...deviceForm, boundUserId: v === "__NONE__" ? undefined : Number(v) })}
              placeholder="选择领用该手机的员工"
              options={[
                { value: "__NONE__", label: "未分配" },
                ...teamUsers.map((u) => ({
                  value: String(u.userId),
                  label: `${u.userName}${u.deptName ? " · " + u.deptName : ""}`
                }))
              ]}
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">备注</label>
            <Input
              value={deviceForm.remark}
              onChange={(e) => setDeviceForm({ ...deviceForm, remark: e.target.value })}
            />
          </div>
        </div>
      </ModalDialog>

      {/* 弹窗 2：离职一键交接 */}
      <ModalDialog
        open={handoverVisible}
        onOpenChange={setHandoverVisible}
        title="工作手机收回与离职一键交接"
        maxWidth="480px"
        footer={
          <>
            <Button variant="outline" onClick={() => setHandoverVisible(false)}>
              取消
            </Button>
            <Button variant="danger" loading={handoverSaving} onClick={() => void submitHandover()}>
              确认一键交接
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <p className="m-0 text-[13px] leading-relaxed text-fg-secondary">
            当前设备 <strong>{handoverTargetDevice?.deviceCode}</strong>（工作微信：
            {handoverTargetDevice?.wechatNickname || "-"}）原领用人为{" "}
            <strong>{handoverTargetDevice?.boundUserName || "未分配"}</strong>
            。改绑后手机内全部微信好友与历史录音留痕完整保留在公司！
          </p>
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">接手新顾问 *</label>
            <Select
              value={handoverForm.targetUserId ? String(handoverForm.targetUserId) : "__NONE__"}
              onValueChange={(v) =>
                setHandoverForm({ ...handoverForm, targetUserId: v === "__NONE__" ? undefined : Number(v) })
              }
              placeholder="选择接手该工作机的销售顾问"
              options={[
                { value: "__NONE__", label: "请选择接手新顾问" },
                ...teamUsers.map((u) => ({
                  value: String(u.userId),
                  label: `${u.userName}${u.deptName ? " · " + u.deptName : ""}`
                }))
              ]}
            />
          </div>
          <Switch
            checked={handoverForm.transferOpportunities}
            onCheckedChange={(v) => setHandoverForm({ ...handoverForm, transferOpportunities: v })}
            label="将该员工名下在跟私客一并无缝移交给新顾问"
          />
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">交接备注</label>
            <Input
              value={handoverForm.remark}
              onChange={(e) => setHandoverForm({ ...handoverForm, remark: e.target.value })}
              placeholder="如：员工离职收回定制机转交新同事跟进"
            />
          </div>
        </div>
      </ModalDialog>

      {/* 弹窗 3：总页面上传全触点录音 */}
      <ModalDialog
        open={uploadAudioVisible}
        onOpenChange={setUploadAudioVisible}
        title="上传全触点录音（电话 / 现场带看 / 坐下谈单）"
        maxWidth="540px"
        footer={
          <>
            <Button variant="outline" onClick={() => setUploadAudioVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={uploadAudioSaving} onClick={() => void submitHubUploadAudio()}>
              上传并自动 AI 剖析
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">关联客户</label>
            <Select
              value={uploadAudioForm.opportunityId ? String(uploadAudioForm.opportunityId) : "__NONE__"}
              onValueChange={(v) =>
                setUploadAudioForm({ ...uploadAudioForm, opportunityId: v === "__NONE__" ? undefined : Number(v) })
              }
              placeholder="选择已有建档客户（强烈推荐）"
              options={[
                { value: "__NONE__", label: "不关联建档客户（手填称呼）" },
                ...customerOptions.map((c) => ({ value: String(c.id), label: c.label }))
              ]}
            />
          </div>

          {!uploadAudioForm.opportunityId && (
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">客户称呼</label>
              <Input
                value={uploadAudioForm.customerName}
                onChange={(e) => setUploadAudioForm({ ...uploadAudioForm, customerName: e.target.value })}
                placeholder="未建档客户可手填称呼，如：周先生"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">录音场景 *</label>
            <SegmentedTabs
              size="sm"
              value={uploadAudioForm.sceneType}
              onChange={(v) => setUploadAudioForm({ ...uploadAudioForm, sceneType: v })}
              options={[
                { value: "CALL", label: "电话沟通" },
                { value: "VISIT_ONSITE", label: "现场带看" },
                { value: "NEGOTIATION", label: "坐下谈单" }
              ]}
            />
          </div>

          {uploadAudioForm.sceneType !== "CALL" && (
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">涉及楼盘</label>
              <Input
                value={uploadAudioForm.projectName}
                onChange={(e) => setUploadAudioForm({ ...uploadAudioForm, projectName: e.target.value })}
                placeholder="如：中海·寰宇未来"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">录音文件 *</label>
            <div className="flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center rounded-lg border border-brand-border bg-brand-soft px-3 py-1.5 text-xs font-medium text-brand-text hover:bg-brand/15">
                选择录音文件
                <input
                  type="file"
                  accept=".mp3,.wav,.m4a,.aac,.amr,.ogg,.webm,audio/*"
                  className="hidden"
                  onChange={(e) => setPickedAudioFile(e.target.files?.[0] || null)}
                />
              </label>
              {pickedAudioFile && <span className="truncate text-fg-secondary">{pickedAudioFile.name}</span>}
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">录音秒数</label>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={1}
                max={7200}
                value={uploadAudioForm.durationSec}
                onChange={(e) => setUploadAudioForm({ ...uploadAudioForm, durationSec: Number(e.target.value) || 1 })}
                className="w-28 tabular-nums"
              />
              <span className="text-fg-muted">留空原文时将自动调用百炼语音大模型转写</span>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">对话原文(选填)</label>
            <Textarea
              rows={3}
              value={uploadAudioForm.transcriptText}
              onChange={(e) => setUploadAudioForm({ ...uploadAudioForm, transcriptText: e.target.value })}
              placeholder="留空自动语音识别转写；也可手动补充修正"
            />
          </div>
        </div>
      </ModalDialog>

      {/* 弹窗 4：总页面导入微信聊天记录 */}
      <ModalDialog
        open={importWxVisible}
        onOpenChange={setImportWxVisible}
        title="导入微信聊天记录（支持截图 AI 识图 / 粘贴文本）"
        maxWidth="560px"
        footer={
          <>
            <Button variant="outline" onClick={() => setImportWxVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={importWxSaving} onClick={() => void submitHubImportWechat()}>
              {importWxMode === "screenshot" ? "AI 识图解析并归档" : "立即解析并归档"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">关联客户</label>
            <Select
              value={importWxOppId ? String(importWxOppId) : "__NONE__"}
              onValueChange={(v) => setImportWxOppId(v === "__NONE__" ? undefined : Number(v))}
              placeholder="选择关联客户（导入后自动并入全渠道研判）"
              options={[
                { value: "__NONE__", label: "不关联建档客户（手填称呼）" },
                ...customerOptions.map((c) => ({ value: String(c.id), label: c.label }))
              ]}
            />
          </div>

          {!importWxOppId && (
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">客户称呼</label>
              <Input
                value={importWxCustomerName}
                onChange={(e) => setImportWxCustomerName(e.target.value)}
                placeholder="选填，如：周先生"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">导入方式</label>
            <SegmentedTabs
              size="sm"
              value={importWxMode}
              onChange={setImportWxMode}
              options={[
                { value: "screenshot", label: "上传微信截图（AI 自动识图）" },
                { value: "text", label: "粘贴合并转发文本" }
              ]}
            />
          </div>

          {importWxMode === "screenshot" ? (
            <div className="flex flex-col gap-2">
              <p className="m-0 text-fg-secondary">
                直接上传手机或电脑微信聊天截图（PNG / JPG / WebP），AI 视觉模型将自动按气泡左右位置区分
                <strong>客户（左白）</strong>与<strong>顾问（右绿）</strong>
                ，逐条归档并触发防飞单扫描、合并到客户全渠道研判。
              </p>
              <label className="inline-flex w-fit cursor-pointer items-center rounded-lg border border-brand-border bg-brand-soft px-3 py-1.5 text-xs font-medium text-brand-text hover:bg-brand/15">
                选择微信截图
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setPickedWxImage(f);
                    if (wxPreviewUrl) URL.revokeObjectURL(wxPreviewUrl);
                    setWxPreviewUrl(f ? URL.createObjectURL(f) : "");
                  }}
                />
              </label>
              {wxPreviewUrl && (
                <div className="max-h-[240px] overflow-auto rounded-lg border border-line bg-surface-subtle p-1.5">
                  <img src={wxPreviewUrl} alt="微信截图预览" className="block max-w-full rounded" />
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="m-0 text-fg-secondary">
                每行一条（如 <code>客户：周六有空看房</code> / <code>顾问：我帮您提前报备锁客</code>
                ），自动分角色还原气泡并防飞单扫描。
              </p>
              <Textarea
                rows={6}
                value={importWxRawText}
                onChange={(e) => setImportWxRawText(e.target.value)}
                placeholder={
                  "客户：5号楼11层758万含车位吗？\n顾问：周哥您好，758万是经理特批98折后的精装总价，车位可同步给您申请95折锁价！"
                }
              />
            </div>
          )}
        </div>
      </ModalDialog>

      {/* 抽屉 1：客户级完整微信气泡与录音 */}
      <WorkspaceDrawer
        open={commDrawerVisible}
        onOpenChange={setCommDrawerVisible}
        width="760px"
        title={`客户沟通全留痕 · ${commDrawerCustName}`}
      >
        {commDrawerVisible && commDrawerOppId > 0 && (
          <ReCustomerCommPanel
            opportunityId={commDrawerOppId}
            customerName={commDrawerCustName}
            onSynced={() => void reloadAll()}
          />
        )}
      </WorkspaceDrawer>

      {/* 抽屉 2：单通录音 AI 深度剖析 */}
      <ReCallDeepAnalysisDrawer
        open={deepDrawerVisible}
        onOpenChange={setDeepDrawerVisible}
        callId={deepCallId}
      />

      {/* 抽屉 3：话术助手 */}
      <CustomerAdvisorToolkitDrawer
        open={copilotDrawerVisible}
        onOpenChange={setCopilotDrawerVisible}
        initialTab="reply"
      />

      {/* 抽屉 4：客户全阶段录音合并研判 */}
      <WorkspaceDrawer
        open={synthesisDrawerVisible}
        onOpenChange={setSynthesisDrawerVisible}
        width="900px"
        title={`${synthesisCustName} · 全阶段录音分析与综合研判`}
      >
        {synthesisDrawerVisible && synthesisOppId > 0 && <ReCustomerAudioHub opportunityId={synthesisOppId} />}
      </WorkspaceDrawer>
    </section>
  );
}

export default WorkphoneAndEcCenter;
