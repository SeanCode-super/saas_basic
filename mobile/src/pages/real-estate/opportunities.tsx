import { ReMobileAdvisorAiModal } from "@/components/real-estate/ReMobileAdvisorAiModal";
import SalesBriefCard from "@/components/real-estate/SalesBriefCard";
import { suggestedCall } from "@/utils/re-follow-up";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Taro, { useLoad } from "@tarojs/taro";
import { Button, Input, Label, Picker, Switch, Text, Textarea, View } from "@tarojs/components";
import { AppIcon } from "@/components/AppIcon";
import { MobileFormGroup, MobileFormRow } from "@/components/ui/MobileFormGroup";
import { MobileSheet } from "@/components/ui/MobileSheet";
import ReAccessNotice from "@/components/real-estate/ReAccessNotice";
import ReMobileCustomerCommPanel from "@/components/real-estate/ReMobileCustomerCommPanel";
import ReMobileFilingSheet from "@/components/real-estate/ReMobileFilingSheet";
import ReMobileFollowUpHistory from "@/components/real-estate/ReMobileFollowUpHistory";
import ReMobileFullJourneyAiCard from "@/components/real-estate/ReMobileFullJourneyAiCard";
import ReMobileNav from "@/components/real-estate/ReMobileNav";
import ReStaffPicker from "@/components/real-estate/ReStaffPicker";
import {
  apiAddReFamilyMember,
  apiAddRePreference,
  apiCreateRealEstateOpportunity,
  apiCreateReFollowUp,
  apiDropReOpportunityToPool,
  apiExtractReLeadFromChat,
  apiGenerateReDealCopilot,
  apiGetRealEstateOpportunityDetail,
  apiGetReOpportunityTimeline,
  apiListDemandPools,
  apiListRealEstateOpportunities,
  apiListReProjects,
  apiListReRecommendations,
  apiListReTeamUsers,
  apiRevealReMemberPhone,
  apiUpdateRealEstateOpportunity,
  apiUpdateRealEstateVisibility,
  type MobileReOpportunitySummary,
  type ReMobileTimelineEvent
} from "@/services/real-estate";
import { openCrm } from "@/utils/crm-navigation";
import { formatUserDisplayName } from "@/utils/dict";
import { estateAccessDenied, hasReAction, mobileWorkUrl } from "@/utils/re-navigation";
import { useEstatePageAccess } from "@/utils/re-page-access";
import { useEstateReadState } from "@/utils/re-read-state";
import { demandHandover, type PoolChoice } from "../../../../shared/real-estate/crm";
import { opportunityStageLabel } from "../../../../shared/real-estate/follow-up-history";
import {
  entrySubmissionKey,
  originChannels,
  originLabel,
  type CandidateProject
} from "../../../../shared/real-estate/opportunity-entry";
import "./opportunities.scss";

const PRODUCT_TYPES = ["不限", "住宅", "公寓", "商铺", "别墅", "写字楼", "车位", "储藏室"];

const SOURCE_LABEL_MAP: Record<string, string> = {
  ONLINE_AD: "线上广告",
  ONLINE: "线上渠道",
  MARKETING_LEAD: "营销线索",
  REFERRAL: "客户转介绍",
  EXHIBITION: "展会活动",
  WALK_IN: "自然到访",
  PHONE: "电话咨询",
  WECHAT: "微信获客",
  CHANNEL: "渠道合作",
  SELF_DEVELOPED: "顾问自拓",
  COMPANY_ASSIGNED: "公司资源",
  POOL_CLAIMED: "公海抢入",
  COLLEAGUE_TRANSFER: "同事转交",
  UNKNOWN: "来源待确认",
  OTHER: "其他渠道"
};

function localizeSource(value?: string) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const upper = raw.toUpperCase();
  return SOURCE_LABEL_MAP[upper] || originLabel(raw) || raw;
}

function localizeTimelineSummary(text?: string) {
  if (!text) return "";
  let result = text;
  for (const [code, label] of Object.entries(SOURCE_LABEL_MAP)) {
    result = result.replace(new RegExp(`\\b${code}\\b`, "gi"), label);
  }
  result = result.replace(
    /(当前负责|原负责人|操作人|顾问)[：:]\s*([a-zA-Z0-9_.-]+)/g,
    (_m, prefix, uname) => `${prefix}：${formatUserDisplayName(uname, uname)}`
  );
  return result;
}

function fmtBudget(min?: number, max?: number) {
  const toWan = (v?: number) => {
    if (!v) return "0";
    const w = v >= 10000 ? v / 10000 : v;
    return Number(w.toFixed(2)).toString();
  };
  const minStr = toWan(min);
  const maxStr = max ? toWan(max) : "";
  if (min && max && minStr === maxStr) return `${minStr}万`;
  if (!min && max) return `${maxStr}万`;
  return `${minStr}-${maxStr || "不限"}万`;
}

function isCompanyLead(item: MobileReOpportunitySummary) {
  const ch = (item.originChannel || "").toUpperCase();
  const st = (item.sourceType || "").toUpperCase();
  const orig = item.originalSource || "";
  if (ch) return ch.startsWith("COMPANY");
  return (
    st === "COMPANY_ASSIGNED" ||
    st.startsWith("COMPANY") ||
    st === "MARKETING_LEAD" ||
    orig.includes("公司") ||
    orig.includes("派单")
  );
}

function readInitialParams(): Record<string, string | undefined> {
  try {
    return (Taro.getCurrentInstance()?.router?.params || {}) as Record<string, string | undefined>;
  } catch {
    return {};
  }
}

export default function RealEstateOpportunitiesPage() {
  const initP = useMemo(() => readInitialParams(), []);
  const initLinked = Number(initP?.recordId);
  const initCustomerId = Number(initP?.customerId);

  const [linkedRecord, setLinkedRecord] = useState<number | undefined>(
    Number.isSafeInteger(initLinked) && initLinked > 0 ? initLinked : undefined
  );
  const [crmCustomer, setCrmCustomer] = useState<number | undefined>(
    initCustomerId > 0 ? initCustomerId : undefined
  );
  const [detailIssue, setDetailIssue] = useState("");

  const [keyword, setKeyword] = useState("");
  const [list, setList] = useState<MobileReOpportunitySummary[]>([]);
  const [sourceFilter, setSourceFilter] = useState<"ALL" | "COMPANY" | "SELF">("ALL");
  const [detailTab, setDetailTab] = useState<"deal" | "profile" | "workphone" | "timeline" | "followup">("profile");
  const [timelineEvents, setTimelineEvents] = useState<ReMobileTimelineEvent[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(false);

  const [showCreate, setShowCreate] = useState(initP?.intent === "create" && hasReAction("create"));
  const [showCreateMore, setShowCreateMore] = useState(false);
  const [quickNote, setQuickNote] = useState("");
  const [manualDate, setManualDate] = useState<string>();
  const [manualTime, setManualTime] = useState<string>();
  const [nextStep, setNextStep] = useState<string>();
  const suggested = useMemo(() => suggestedCall(quickNote), [quickNote]);
  const dueDate = manualDate ?? suggested.date ?? "";
  const dueTime = manualTime ?? suggested.time ?? "";
  const clearFollowUp = () => {
    setQuickNote("");
    setManualDate(undefined);
    setManualTime(undefined);
    setNextStep(undefined);
  };
  const [quickNoteBusy, setQuickNoteBusy] = useState(false);
  const [followUpRefreshKey, setFollowUpRefreshKey] = useState(0);
  const [pricingId, setPricingId] = useState<number>();
  const [aiModalVisible, setAiModalVisible] = useState(false);
  const [aiModalTitle, setAiModalTitle] = useState("AI 签单副驾驶");
  const [aiModalContent, setAiModalContent] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [filingSheetVisible, setFilingSheetVisible] = useState(false);

  const [familyChoice, setFamilyChoice] = useState<number | undefined>(undefined);
  const [projectKeyword, setProjectKeyword] = useState("");
  const [projectChoices, setProjectChoices] = useState<CandidateProject[]>([]);
  const [chosenProjects, setChosenProjects] = useState<CandidateProject[]>([]);
  const [projectMessage, setProjectMessage] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<any>(null);
  const [latestMatch, setLatestMatch] = useState<any>(undefined);
  const [matchIssue, setMatchIssue] = useState("");
  const [revealedPhones, setRevealedPhones] = useState<Record<number, string>>({});
  const [editOppTitle, setEditOppTitle] = useState("");
  const [editOppNextAction, setEditOppNextAction] = useState("");
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberMobile, setNewMemberMobile] = useState("");
  const [memberConsent, setMemberConsent] = useState(false);
  const [newPrefContent, setNewPrefContent] = useState("");

  const [dropVisible, setDropVisible] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [poolChoices, setPoolChoices] = useState<PoolChoice[]>([]);
  const [poolIndex, setPoolIndex] = useState(-1);
  const [dropReason, setDropReason] = useState("");
  const [dropNotes, setDropNotes] = useState("");
  const [delegateId, setDelegateId] = useState("");
  const [dropError, setDropError] = useState("");
  const [teamChoices, setTeamChoices] = useState<{ id: number; label: string }[]>([]);

  const [form, setForm] = useState({
    bedrooms: "",
    product: "",
    minArea: "",
    maxArea: "",
    budget: "",
    customerSalutation: initCustomerId > 0 ? String(initP?.salutation || "") : "",
    customerMobile: "",
    contactConsent: false,
    title: "",
    extraMembers: [{ salutation: "", preference: "" }],
    sourceType: "UNKNOWN",
    originalSource: "",
    summaryOnly: false
  });

  const [aiChatRaw, setAiChatRaw] = useState("");
  const [aiExtracting, setAiExtracting] = useState(false);
  const [aiIcebreaker, setAiIcebreaker] = useState("");
  const [showAiPaste, setShowAiPaste] = useState(false);

  const [listBusy, setListBusy] = useState(false);
  const [listIssue, setListIssue] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [listPage, setListPage] = useState(0);

  const demandState = useEstateReadState();
  const detailState = useEstateReadState();
  const linkedRecordRef = useRef(linkedRecord);
  const crmCustomerRef = useRef(crmCustomer);
  const keywordRef = useRef(keyword);
  const listPageRef = useRef(listPage);
  const listRequestRef = useRef(0);
  const attemptedPageRef = useRef(1);
  const listKeywordRef = useRef("");
  const detailRequestRef = useRef(0);
  const searchNumberRef = useRef(0);
  const nextEntryKeyRef = useRef(entrySubmissionKey());
  const selectedDetailRef = useRef(selectedDetail);

  linkedRecordRef.current = linkedRecord;
  crmCustomerRef.current = crmCustomer;
  keywordRef.current = keyword;
  listPageRef.current = listPage;
  selectedDetailRef.current = selectedDetail;

  const companyCount = useMemo(() => list.filter(isCompanyLead).length, [list]);
  const selfCount = useMemo(() => list.filter((x) => !isCompanyLead(x)).length, [list]);
  const filteredList = useMemo(() => {
    if (sourceFilter === "COMPANY") return list.filter(isCompanyLead);
    if (sourceFilter === "SELF") return list.filter((x) => !isCompanyLead(x));
    return list;
  }, [list, sourceFilter]);

  const familyOptions = useMemo(
    () =>
      Array.from(
        new Map(
          list.filter((row) => row.familyId).map((row) => [row.familyId, { id: row.familyId, label: `${row.title} · 家庭 ${row.familyId}` }])
        ).values()
      ),
    [list]
  );

  const go = (url: string) => void Taro.redirectTo({ url });
  const openQuote = (id: number) =>
    void Taro.navigateTo({ url: mobileWorkUrl("contracts", "quotes") + "&intent=quote&opportunityId=" + id });
  const openDemand = (id: number) =>
    void Taro.navigateTo({ url: mobileWorkUrl("customers", "opportunities", id) });

  const loadTimeline = useCallback(async (opportunityId: number) => {
    setTimelineLoading(true);
    try {
      const rows = await apiGetReOpportunityTimeline(opportunityId);
      setTimelineEvents(Array.isArray(rows) ? rows : []);
    } catch {
      setTimelineEvents([]);
    } finally {
      setTimelineLoading(false);
    }
  }, []);

  const findProjects = useCallback(async (kw?: string) => {
    const n = ++searchNumberRef.current;
    try {
      const data = await apiListReProjects({ keyword: (kw ?? projectKeyword).trim(), size: 50 });
      if (n === searchNumberRef.current) {
        setProjectChoices(data || []);
        setProjectMessage((data || []).length ? "" : "没有找到该楼盘");
      }
    } catch {
      if (n === searchNumberRef.current) {
        setProjectChoices([]);
        setProjectMessage("暂时无法读取楼盘，可稍后补录");
      }
    }
  }, [projectKeyword]);

  useEffect(() => {
    if (showCreate) void findProjects("");
  }, [showCreate, findProjects]);

  const readPage = useCallback(
    async (page: number) => {
      if (linkedRecordRef.current) return;
      const current = ++listRequestRef.current;
      attemptedPageRef.current = page;
      setListBusy(true);
      setListIssue("");
      if (page === 1) listKeywordRef.current = keywordRef.current.trim();
      const view = demandState.begin(crmCustomerRef.current, listKeywordRef.current);
      if (view.changed) {
        setList([]);
        setHasMore(false);
        setListPage(0);
      }
      try {
        const rows = await apiListRealEstateOpportunities({
          customerId: crmCustomerRef.current,
          keyword: listKeywordRef.current || undefined,
          page
        });
        if (current !== listRequestRef.current || !view.current()) return;
        view.confirm();
        const safeRows = rows || [];
        setList((prev) =>
          page === 1 ? safeRows : [...prev, ...safeRows.filter((row) => !prev.some((existing) => existing.id === row.id))]
        );
        setHasMore(safeRows.length === 50);
        setListPage(page);
      } catch (error: any) {
        if (current === listRequestRef.current && view.current()) {
          if (estateAccessDenied(error)) {
            setList([]);
            demandState.setReady(false);
          }
          setListIssue(error?.message || "购房机会读取失败");
        }
      } finally {
        if (current === listRequestRef.current) setListBusy(false);
      }
    },
    [demandState]
  );

  const loadList = useCallback(() => readPage(1), [readPage]);

  const openDetail = useCallback(
    async (id: number) => {
      const current = ++detailRequestRef.current;
      setDetailIssue("");
      const view = detailState.begin(id);
      if (view.changed || selectedDetailRef.current?.id !== id) {
        setSelectedDetail(null);
        setDetailTab(hasReAction("query") ? "deal" : "profile");
        clearFollowUp();
        setRevealedPhones({});
      }
      try {
        if (view.changed) setLatestMatch(undefined);
        setMatchIssue("");
        const detail = await apiGetRealEstateOpportunityDetail(id);
        if (current !== detailRequestRef.current || !view.current()) return;
        if (detail.summaryRestricted) {
          setLatestMatch(undefined);
          setRevealedPhones({});
        }
        setSelectedDetail(detail);
        setEditOppTitle(detail.title || "");
        setEditOppNextAction(detail.nextAction || "");
        if (!detail.summaryRestricted) {
          void loadTimeline(id);
          try {
            const [match] = await apiListReRecommendations(id);
            if (current === detailRequestRef.current) setLatestMatch(match);
          } catch {
            if (current === detailRequestRef.current) setMatchIssue("房源推荐读取失败");
          }
        }
      } catch (err: any) {
        if (current === detailRequestRef.current && view.current()) {
          if (estateAccessDenied(err)) {
            setSelectedDetail(null);
            setLatestMatch(undefined);
            setRevealedPhones({});
          }
          const msg = err?.message || "当前账号无法读取该客户档案";
          setDetailIssue(msg);
          void Taro.showToast({ title: msg, icon: "none" });
        }
      }
    },
    [detailState, loadTimeline]
  );

  useLoad((params) => {
    const id = Number(params?.recordId);
    if (Number.isSafeInteger(id) && id > 0) {
      linkedRecordRef.current = id;
      setLinkedRecord(id);
    }
    if (Number(params?.customerId) > 0) {
      const cid = Number(params?.customerId);
      crmCustomerRef.current = cid;
      setCrmCustomer(cid);
      setForm((f) => ({ ...f, customerSalutation: String(params?.salutation || "") }));
    }
    if (params?.intent === "create" && hasReAction("create")) setShowCreate(true);
  });

  const { state: estateAccess, check: retryAccess } = useEstatePageAccess("opportunities", (firstOpen) => {
    if (linkedRecordRef.current) void openDetail(linkedRecordRef.current);
    else if (firstOpen || listPageRef.current <= 1) void loadList();
  });

  const submitQuickFollowUp = async () => {
    if (!selectedDetail || !quickNote.trim()) {
      void Taro.showToast({ title: "请输入一句跟进内容", icon: "none" });
      return;
    }
    const raw = quickNote.trim();
    const channel = /微信|发了|语音/.test(raw)
      ? "WECHAT"
      : /案场|到访|面谈|现场|看房/.test(raw)
        ? "IN_PERSON"
        : "PHONE";
    const effectiveComm = !/未接|挂断|关机|空号|拒接/.test(raw);
    const nextAction = nextStep?.trim() || "";
    const nextDueAt = dueDate + "T" + dueTime + ":00";
    if (!nextAction || !dueDate || !dueTime || !(Date.parse(nextDueAt) > Date.now())) {
      void Taro.showToast({ title: !nextAction ? "请填写下一步安排" : "请选择未来的回访日期和时间", icon: "none" });
      return;
    }
    if (quickNoteBusy) return;
    setQuickNoteBusy(true);
    try {
      await apiCreateReFollowUp({
        opportunityId: selectedDetail.id,
        channel,
        effectiveComm,
        quoteOrSummary: raw,
        nextAction,
        nextDueAt
      });
      if (selectedDetailRef.current?.id !== selectedDetail.id) return;
      clearFollowUp();
      void openDetail(selectedDetail.id);
      setFollowUpRefreshKey((k) => k + 1);
      void Taro.showToast({ title: "已安排 " + dueDate.slice(5) + " " + dueTime + " 回访", icon: "none" });
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "保存跟进失败", icon: "none" });
    } finally {
      setQuickNoteBusy(false);
    }
  };

  const runAiCopilot = async (oppId: number) => {
    setAiModalTitle("AI 签单副驾驶");
    setAiModalContent("");
    setAiModalVisible(true);
    setAiLoading(true);
    try {
      const res = await apiGenerateReDealCopilot(oppId);
      const lines = [
        `【成交胜率】${res?.winProbability ?? 0}% ｜ 温度：${res?.temperature || "-"}`,
        res?.diagnosis ? `\n【核心诊断】\n${res.diagnosis}` : "",
        Array.isArray(res?.nextActions) && res.nextActions.length
          ? `\n【下一步建议】\n- ${res.nextActions.join("\n- ")}`
          : "",
        res?.wechatScript ? `\n【可直接发送微信话术】\n${res.wechatScript}` : ""
      ];
      setAiModalContent(lines.filter(Boolean).join("\n"));
    } catch (err: any) {
      setAiModalContent(err?.message || "AI 诊断暂不可用");
    } finally {
      setAiLoading(false);
    }
  };

  const copyAiText = () => {
    if (!aiModalContent) return;
    void Taro.setClipboardData({
      data: aiModalContent,
      success: () => void Taro.showToast({ title: "已复制到剪贴板", icon: "success" })
    });
  };

  const runMobileAiExtract = async (rawOverride?: string) => {
    const text = (rawOverride ?? aiChatRaw).trim();
    if (!text) {
      void Taro.showToast({ title: "请先粘贴聊天内容", icon: "none" });
      return;
    }
    setAiExtracting(true);
    try {
      const ext = await apiExtractReLeadFromChat(text);
      setForm((prev) => ({
        ...prev,
        customerSalutation: ext.customerSalutation || prev.customerSalutation,
        customerMobile: ext.customerMobile || prev.customerMobile,
        title: ext.suggestedTitle || prev.title,
        sourceType: "SELF_DEVELOPED",
        originalSource: ext.originalSource || "微信私域自拓",
        budget: ext.budgetMax ? String(ext.budgetMax) : prev.budget,
        bedrooms: ext.bedrooms || prev.bedrooms,
        minArea: ext.minArea ? String(ext.minArea) : prev.minArea,
        maxArea: ext.maxArea ? String(ext.maxArea) : prev.maxArea,
        contactConsent: ext.customerMobile ? true : prev.contactConsent,
        extraMembers: ext.familyMembers?.length
          ? ext.familyMembers.map((m: any) => ({ salutation: m.salutation, preference: m.preference }))
          : prev.extraMembers
      }));
      if (ext.matchedProjects?.length) {
        setChosenProjects(
          ext.matchedProjects.map((p: any) => ({
            id: p.projectId,
            projectCode: p.projectCode,
            projectName: p.projectName
          }))
        );
      }
      setAiIcebreaker(ext.icebreakerScript || "");
      setShowCreateMore(true);
      void Taro.showToast({ title: "AI 已自动回填全部字段", icon: "success" });
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "AI 解析失败", icon: "none" });
    } finally {
      setAiExtracting(false);
    }
  };

  const fillSampleAndExtract = () => {
    const sample =
      "微信客户陈总 13810286688，预算1100-1300万想看海淀四居（145平左右），母亲同住看重采光和安静，周六上午约看寰宇未来。";
    setAiChatRaw(sample);
    void runMobileAiExtract(sample);
  };

  const copyIcebreaker = () => {
    if (!aiIcebreaker) return;
    void Taro.setClipboardData({
      data: aiIcebreaker,
      success: () => void Taro.showToast({ title: "AI破冰话术已复制", icon: "success" })
    });
  };

  const pickProject = (e: any) => {
    const p = projectChoices[Number(e?.detail?.value)];
    if (p && !chosenProjects.some((x) => x.projectCode === p.projectCode)) {
      setChosenProjects((prev) => [...prev, p]);
    }
  };

  const submitEditOpportunity = async () => {
    if (!selectedDetail || !editOppTitle.trim()) return;
    const current = detailRequestRef.current;
    const updated = await apiUpdateRealEstateOpportunity(selectedDetail.id, {
      title: editOppTitle.trim(),
      nextAction: editOppNextAction.trim() || undefined,
      expectedVersion: selectedDetail.version
    });
    if (current !== detailRequestRef.current) return;
    setSelectedDetail(updated);
    void Taro.showToast({ title: "需求已保存", icon: "success" });
    await loadList();
  };

  const revealPhone = async (memberId: number) => {
    try {
      const mobile = (await apiRevealReMemberPhone(memberId)).mobile || "";
      setRevealedPhones((prev) => ({ ...prev, [memberId]: mobile }));
    } catch (error: any) {
      if (!String(error?.message).includes("身份验证器核验")) return;
      const input = (await Taro.showModal({
        title: "核验本次查号",
        editable: true,
        placeholderText: "身份验证器的六位动态码"
      } as Taro.showModal.Option & { editable?: boolean; placeholderText?: string })) as {
        confirm?: boolean;
        content?: string;
      };
      if (input.confirm && /^\d{6}$/.test(input.content || "")) {
        const mobile = (await apiRevealReMemberPhone(memberId, input.content)).mobile || "";
        setRevealedPhones((prev) => ({ ...prev, [memberId]: mobile }));
      }
    }
  };

  const submitAddMember = async () => {
    if (!selectedDetail || !newMemberName.trim()) return;
    const current = detailRequestRef.current;
    const updated = await apiAddReFamilyMember(selectedDetail.id, {
      salutation: newMemberName.trim(),
      mobile: newMemberMobile.trim() || undefined,
      contactConsentMethod: memberConsent ? "ORAL_CONFIRMED" : undefined
    });
    if (current !== detailRequestRef.current) return;
    setSelectedDetail(updated);
    setNewMemberName("");
    setNewMemberMobile("");
    setMemberConsent(false);
    void Taro.showToast({ title: "成员已添加", icon: "success" });
  };

  const submitAddPreference = async () => {
    if (!selectedDetail || !newPrefContent.trim()) return;
    const current = detailRequestRef.current;
    const updated = await apiAddRePreference(selectedDetail.id, {
      category: "CUSTOM",
      requirementLevel: "PREFERRED",
      content: newPrefContent.trim(),
      isJointRequirement: true
    });
    if (current !== detailRequestRef.current) return;
    setSelectedDetail(updated);
    setNewPrefContent("");
    void Taro.showToast({ title: "家庭诉求已记录", icon: "success" });
  };

  const openDrop = async () => {
    setDropReason("");
    setDropNotes("");
    setDelegateId("");
    setDropError("");
    setPoolChoices([]);
    setPoolIndex(-1);
    setDropVisible(true);
    setTeamChoices([]);
    void apiListReTeamUsers()
      .then((rows) => setTeamChoices(rows || []))
      .catch(() => undefined);
    try {
      const pools = await apiListDemandPools();
      setPoolChoices(pools || []);
      if ((pools || []).length >= 1) setPoolIndex(0);
      if (!(pools || []).length) setDropError("当前岗位没有可投送的公海，请联系门店管理员");
    } catch (error: any) {
      setDropError(error?.message || "无法读取目标公海");
    }
  };

  const dropToPool = async () => {
    if (!selectedDetail || dropping) return;
    const current = detailRequestRef.current;
    setDropping(true);
    try {
      await apiDropReOpportunityToPool(
        selectedDetail.id,
        demandHandover(
          poolChoices[poolIndex]?.id,
          dropReason,
          dropNotes,
          delegateId ? Number(delegateId) : undefined
        )
      );
      setDropVisible(false);
    } catch (error: any) {
      setDropError(error?.message || "交接失败");
      return;
    } finally {
      setDropping(false);
    }
    if (current !== detailRequestRef.current) return;
    detailRequestRef.current++;
    setSelectedDetail(null);
    if (linkedRecord) go(mobileWorkUrl("customers", "opportunities"));
    else await loadList();
    void Taro.showToast({ title: "已退回公海", icon: "success" });
  };

  const togglePrivacy = async () => {
    if (!selectedDetail) return;
    const current = detailRequestRef.current;
    const nextScope = selectedDetail.visibilityScope === "SUMMARY_ONLY" ? "PUBLIC" : "SUMMARY_ONLY";
    try {
      const updated = await apiUpdateRealEstateVisibility(selectedDetail.id, nextScope, selectedDetail.version);
      if (current !== detailRequestRef.current) return;
      setSelectedDetail(updated);
      await loadList();
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "切换失败", icon: "none" });
    }
  };

  const submitCreate = async () => {
    if (!form.customerSalutation.trim()) {
      void Taro.showToast({ title: "请填写客户称呼", icon: "none" });
      return;
    }
    setSubmitting(true);
    try {
      const members: any[] = [
        {
          salutation: form.customerSalutation.trim(),
          mobile: form.customerMobile.trim() || undefined,
          isPrimaryContact: true,
          contactConsentMethod: form.contactConsent ? "ORAL_CONFIRMED" : undefined
        }
      ];
      const preferences: any[] = Object.entries({
        BEDROOMS: form.bedrooms,
        PRODUCT_TYPE: form.product === "不限" ? "" : form.product,
        AREA_MIN: form.minArea,
        AREA_MAX: form.maxArea
      })
        .filter(([, v]) => String(v).trim())
        .map(([category, value]) => ({
          category,
          content: String(value).trim(),
          sourceKind: "CONFIRMED",
          requirementLevel: "REQUIRED",
          proposerLabel: "家庭",
          confirmedJoint: true,
          isJointRequirement: true
        }));
      for (const m of form.extraMembers) {
        if (!m.salutation.trim()) continue;
        const memberIdx = members.length;
        members.push({ salutation: m.salutation.trim(), isPrimaryContact: false });
        if (m.preference.trim()) {
          preferences.push({
            proposerMemberIndex: memberIdx,
            proposerLabel: m.salutation.trim(),
            category: "CUSTOM",
            requirementLevel: "PREFERRED",
            content: m.preference.trim()
          });
        }
      }
      const payload = {
        existingCustomerId: crmCustomer,
        existingFamilyId:
          crmCustomer && familyChoice != null ? familyOptions[familyChoice]?.id : undefined,
        sourceType: form.sourceType,
        originalSource: form.originalSource.trim() || undefined,
        customerSalutation: form.customerSalutation.trim(),
        customerMobile: form.customerMobile.trim() || undefined,
        title: form.title.trim() || form.customerSalutation.trim() + "购房计划",
        budgetMax: form.budget ? Number(form.budget) : undefined,
        visibilityScope: form.summaryOnly ? "SUMMARY_ONLY" : "PUBLIC",
        familyMembers: members,
        candidateProjects: chosenProjects.map(({ projectCode, projectName }) => ({ projectCode, projectName })),
        preferences
      };
      const created = await apiCreateRealEstateOpportunity(payload, nextEntryKeyRef.current(payload));
      nextEntryKeyRef.current = entrySubmissionKey();
      setChosenProjects([]);
      setProjectKeyword("");
      setShowCreate(false);
      setForm({
        customerSalutation: "",
        customerMobile: "",
        contactConsent: false,
        title: "",
        budget: "",
        bedrooms: "",
        product: "",
        minArea: "",
        maxArea: "",
        sourceType: "UNKNOWN",
        originalSource: "",
        extraMembers: [{ salutation: "", preference: "" }],
        summaryOnly: false
      });
      if (crmCustomer) {
        if (Taro.getCurrentPages().length > 1) void Taro.navigateBack();
        else openCrm({ tab: "all", customerId: crmCustomer });
        return;
      }
      await loadList();
      openDemand(created.id);
      void Taro.showToast({ title: "建档成功", icon: "success" });
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "提交失败", icon: "none" });
    } finally {
      setSubmitting(false);
    }
  };

  if (estateAccess !== "allowed") {
    return <ReAccessNotice state={estateAccess} onRetry={() => void retryAccess()} />;
  }

  return (
    <View className="estate-page re-mobile-page re-opps-page">
      <ReMobileNav active="opportunities" title="客户与购房需求" />

      <View className="re-mobile-header">
        <Text className="re-mobile-subcount">
          {linkedRecord ? "客户详情档案" : `共 ${filteredList.length} 位客户`}
        </Text>
        <View className="re-header-actions">
          {!linkedRecord && hasReAction("lead_dispatch") && (
            <Button className="ds-link-btn" onClick={() => go(mobileWorkUrl("customers", "dispatch"))}>
              客资派单
            </Button>
          )}
          {linkedRecord ? (
            <Button className="ds-soft-pill" onClick={() => go(mobileWorkUrl("customers", "opportunities"))}>
              客户列表
            </Button>
          ) : hasReAction("create") ? (
            <Button className="re-add-btn" onClick={() => setShowCreate(true)}>
              + 新建客户
            </Button>
          ) : null}
        </View>
      </View>

      {!linkedRecord && (
        <>
          <View className="re-search-shell">
            <AppIcon name="search" size={16} color="#94a3b8" />
            <Input
              value={keyword}
              className="re-search-bare"
              placeholder="搜索客户姓名、需求或手机号"
              onInput={(e) => setKeyword(e.detail.value)}
              onConfirm={() => void loadList()}
            />
            {keyword ? (
              <Button className="ds-link-btn" onClick={() => void loadList()}>
                搜索
              </Button>
            ) : null}
          </View>

          <View className="ds-underline-tabs">
            <Button
              className={`ds-underline-tab ${sourceFilter === "ALL" ? "is-active" : ""}`}
              onClick={() => setSourceFilter("ALL")}
            >
              全部 ({list.length})
            </Button>
            <Button
              className={`ds-underline-tab ${sourceFilter === "COMPANY" ? "is-active" : ""}`}
              onClick={() => setSourceFilter("COMPANY")}
            >
              公司资源 ({companyCount})
            </Button>
            <Button
              className={`ds-underline-tab ${sourceFilter === "SELF" ? "is-active" : ""}`}
              onClick={() => setSourceFilter("SELF")}
            >
              自拓资源 ({selfCount})
            </Button>
          </View>

          <MobileSheet
            visible={showCreate}
            title="新建客户"
            onClose={() => setShowCreate(false)}
            footer={
              <Button
                className="ds-btn-primary-block"
                disabled={submitting ? true : undefined}
                onClick={() => void submitCreate()}
              >
                {submitting ? "保存中…" : "保存客户档案"}
              </Button>
            }
          >
            <View className="ds-ai-strip" onClick={() => setShowAiPaste((v) => !v)}>
              <View className="ds-ai-strip-left">
                <View className="ds-ai-strip-icon">
                  <AppIcon name="sparkles" size={15} color="#2563eb" />
                </View>
                <View style={{ minWidth: 0 }}>
                  <Text className="ds-ai-strip-title">智能识别聊天内容</Text>
                  <Text className="ds-ai-strip-sub">粘贴微信或语音文字，自动提取客户信息</Text>
                </View>
              </View>
              <Text className="ds-form-arrow">{showAiPaste ? "▴" : "›"}</Text>
            </View>

            {showAiPaste && (
              <View className="ds-ai-drawer">
                <View className="ds-section-head" style={{ marginBottom: "8px" }}>
                  <Text style={{ fontSize: "13px", fontWeight: 600, color: "#334155" }}>粘贴聊天记录</Text>
                  <Button className="ds-link-btn" onClick={fillSampleAndExtract}>
                    填入示例
                  </Button>
                </View>
                <Textarea
                  value={aiChatRaw}
                  className="ds-ai-textarea"
                  placeholder="例如：张总 13810286688 预算1200万看海淀四居，母亲同住周六看房…"
                  onInput={(e) => setAiChatRaw(e.detail.value)}
                />
                <View style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "8px" }}>
                  {aiIcebreaker && (
                    <Button className="ds-ghost-pill" onClick={copyIcebreaker}>
                      复制破冰话术
                    </Button>
                  )}
                  <Button
                    className="ds-soft-pill"
                    disabled={aiExtracting ? true : undefined}
                    onClick={() => void runMobileAiExtract()}
                  >
                    {aiExtracting ? "识别中…" : "提取并回填"}
                  </Button>
                </View>
              </View>
            )}

            {crmCustomer && familyOptions.length > 1 && (
              <MobileFormGroup title="关联家庭">
                <MobileFormRow label="已有家庭">
                  <Picker
                    mode="selector"
                    range={familyOptions}
                    rangeKey="label"
                    value={Math.max(0, familyChoice ?? 0)}
                    onChange={(e) => setFamilyChoice(Number(e.detail.value))}
                  >
                    <View className="ds-form-control">
                      <Text className={familyChoice == null ? "ds-form-picker-val ds-form-picker-placeholder" : "ds-form-picker-val"}>
                        {familyChoice == null ? "请选择" : familyOptions[familyChoice]?.label}
                      </Text>
                      <Text className="ds-form-arrow">›</Text>
                    </View>
                  </Picker>
                </MobileFormRow>
              </MobileFormGroup>
            )}

            <MobileFormGroup title="基本信息" hint="核心 4 项即可，其余可后补">
              <MobileFormRow label="客户称呼" required>
                <Input
                  value={form.customerSalutation}
                  className="ds-form-input"
                  placeholder="如陈女士"
                  onInput={(e) => setForm((f) => ({ ...f, customerSalutation: e.detail.value }))}
                />
              </MobileFormRow>
              <MobileFormRow label="联系电话">
                <Input
                  value={form.customerMobile}
                  className="ds-form-input"
                  placeholder="选填，自动加密查重"
                  onInput={(e) => setForm((f) => ({ ...f, customerMobile: e.detail.value }))}
                />
              </MobileFormRow>
              <MobileFormRow label="获客渠道">
                <Picker
                  mode="selector"
                  range={[...originChannels]}
                  rangeKey="label"
                  value={Math.max(0, originChannels.findIndex((c) => c.value === form.sourceType))}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, sourceType: originChannels[Number(e.detail.value)].value }))
                  }
                >
                  <View className="ds-form-control">
                    <Text className="ds-form-picker-val">{originLabel(form.sourceType)}</Text>
                    <Text className="ds-form-arrow">›</Text>
                  </View>
                </Picker>
              </MobileFormRow>
              <MobileFormRow label="预算上限">
                <Input
                  value={form.budget}
                  className="ds-form-input"
                  type="digit"
                  placeholder="选填，如 1200000"
                  onInput={(e) => setForm((f) => ({ ...f, budget: e.detail.value }))}
                />
                <Text className="ds-form-unit">元</Text>
              </MobileFormRow>
            </MobileFormGroup>

            <MobileFormGroup>
              <MobileFormRow label="客户口头同意联系与选房">
                <Switch
                  color="#34c759"
                  checked={form.contactConsent}
                  onChange={(e) => setForm((f) => ({ ...f, contactConsent: Boolean(e.detail.value) }))}
                />
              </MobileFormRow>
            </MobileFormGroup>

            <View style={{ display: "flex", justifyContent: "center", margin: "4px 0 12px" }}>
              <Button className="ds-link-btn" style={{ color: "#475569" }} onClick={() => setShowCreateMore((v) => !v)}>
                {showCreateMore ? "收起更多选填项 ▴" : "补充购房意向、家庭成员与意向楼盘 ▾"}
              </Button>
            </View>

            {showCreateMore && (
              <>
                <MobileFormGroup title="购房意向">
                  <MobileFormRow label="来源说明">
                    <Input
                      value={form.originalSource}
                      className="ds-form-input"
                      placeholder="选填"
                      onInput={(e) => setForm((f) => ({ ...f, originalSource: e.detail.value }))}
                    />
                  </MobileFormRow>
                  <MobileFormRow label="购房计划">
                    <Input
                      value={form.title}
                      className="ds-form-input"
                      placeholder="如城南三房改善"
                      onInput={(e) => setForm((f) => ({ ...f, title: e.detail.value }))}
                    />
                  </MobileFormRow>
                  <MobileFormRow label="户型要求">
                    <Input
                      value={form.bedrooms}
                      className="ds-form-input"
                      placeholder="如三室"
                      onInput={(e) => setForm((f) => ({ ...f, bedrooms: e.detail.value }))}
                    />
                  </MobileFormRow>
                  <MobileFormRow label="产品类型">
                    <Picker
                      mode="selector"
                      range={PRODUCT_TYPES}
                      value={Math.max(0, PRODUCT_TYPES.indexOf(form.product || "不限"))}
                      onChange={(e) => setForm((f) => ({ ...f, product: PRODUCT_TYPES[Number(e.detail.value)] }))}
                    >
                      <View className="ds-form-control">
                        <Text className="ds-form-picker-val">{form.product || "不限"}</Text>
                        <Text className="ds-form-arrow">›</Text>
                      </View>
                    </Picker>
                  </MobileFormRow>
                  <MobileFormRow label="最小面积">
                    <Input
                      value={form.minArea}
                      className="ds-form-input"
                      type="digit"
                      placeholder="不限"
                      onInput={(e) => setForm((f) => ({ ...f, minArea: e.detail.value }))}
                    />
                    <Text className="ds-form-unit">㎡</Text>
                  </MobileFormRow>
                  <MobileFormRow label="最大面积">
                    <Input
                      value={form.maxArea}
                      className="ds-form-input"
                      type="digit"
                      placeholder="不限"
                      onInput={(e) => setForm((f) => ({ ...f, maxArea: e.detail.value }))}
                    />
                    <Text className="ds-form-unit">㎡</Text>
                  </MobileFormRow>
                </MobileFormGroup>

                <MobileFormGroup title="同住成员">
                  {form.extraMembers.map((m, idx) => (
                    <View key={idx}>
                      <MobileFormRow label={`成员 ${idx + 1} 称谓`}>
                        <Input
                          value={m.salutation}
                          className="ds-form-input"
                          placeholder="无须电话，如母亲"
                          onInput={(e) =>
                            setForm((f) => ({
                              ...f,
                              extraMembers: f.extraMembers.map((x, i) =>
                                i === idx ? { ...x, salutation: e.detail.value } : x
                              )
                            }))
                          }
                        />
                      </MobileFormRow>
                      <MobileFormRow label="关注偏好">
                        <Input
                          value={m.preference}
                          className="ds-form-input"
                          placeholder="如电梯直达车库"
                          onInput={(e) =>
                            setForm((f) => ({
                              ...f,
                              extraMembers: f.extraMembers.map((x, i) =>
                                i === idx ? { ...x, preference: e.detail.value } : x
                              )
                            }))
                          }
                        />
                      </MobileFormRow>
                    </View>
                  ))}
                  <View style={{ padding: "8px 16px" }}>
                    <Button
                      className="ds-link-btn"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          extraMembers: [...f.extraMembers, { salutation: "", preference: "" }]
                        }))
                      }
                    >
                      + 添加同住成员
                    </Button>
                  </View>
                </MobileFormGroup>

                <MobileFormGroup title="意向楼盘与可见性">
                  <MobileFormRow label="搜索楼盘">
                    <Input
                      value={projectKeyword}
                      className="ds-form-input"
                      placeholder="输入案名或编码"
                      onInput={(e) => setProjectKeyword(e.detail.value)}
                      onConfirm={() => void findProjects()}
                    />
                    <Button className="ds-link-btn" onClick={() => void findProjects()}>
                      查找
                    </Button>
                  </MobileFormRow>
                  {projectChoices.length > 0 && (
                    <MobileFormRow label="选择楼盘">
                      <Picker mode="selector" range={projectChoices} rangeKey="projectName" value={0} onChange={pickProject}>
                        <View className="ds-form-control">
                          <Text className="ds-form-picker-val ds-form-picker-placeholder">添加意向楼盘</Text>
                          <Text className="ds-form-arrow">›</Text>
                        </View>
                      </Picker>
                    </MobileFormRow>
                  )}
                  {(projectMessage || chosenProjects.length > 0) && (
                    <View style={{ padding: "8px 16px", display: "flex", flexWrap: "wrap", gap: "6px" }}>
                      {projectMessage ? <Text style={{ fontSize: "12px", color: "#94a3b8" }}>{projectMessage}</Text> : null}
                      {chosenProjects.map((p) => (
                        <Button
                          key={p.projectCode}
                          className="ds-soft-pill"
                          onClick={() => setChosenProjects((prev) => prev.filter((v) => v.projectCode !== p.projectCode))}
                        >
                          {p.projectName} ×
                        </Button>
                      ))}
                    </View>
                  )}
                  <MobileFormRow label="向经理仅共享摘要">
                    <Switch
                      color="#34c759"
                      checked={form.summaryOnly}
                      onChange={(e) => setForm((f) => ({ ...f, summaryOnly: Boolean(e.detail.value) }))}
                    />
                  </MobileFormRow>
                </MobileFormGroup>
              </>
            )}
          </MobileSheet>

          {listBusy && !demandState.ready ? (
            <View className="estate-load-hint re-empty">正在读取购房机会…</View>
          ) : listIssue ? (
            <View className="re-empty">
              <Text>{listIssue}</Text>
              <Button size="mini" onClick={() => void readPage(attemptedPageRef.current)}>
                重新读取
              </Button>
            </View>
          ) : demandState.ready && !filteredList.length && !showCreate ? (
            <View className="re-empty">
              <Text>{keyword.trim() || sourceFilter !== "ALL" ? "当前筛选条件下暂无客户" : "暂无客户档案"}</Text>
            </View>
          ) : null}

          {filteredList.map((item, idx) => {
            const budgetLabel = item.budgetMin || item.budgetMax ? fmtBudget(item.budgetMin, item.budgetMax) : "";
            return (
              <View key={`opp-${item.id ?? idx}-${idx}`} className="re-card demand-list-item" onClick={() => openDemand(item.id)}>
                <View className="re-card-top">
                  <View className="re-cust-head">
                    <View className={`re-cust-avatar av-${idx % 4}`}>
                      {(item.primaryCustomerName || item.title || "客").slice(0, 1)}
                    </View>
                    <View className="re-cust-id">
                      <View className="re-cust-name-row">
                        <Text className="re-card-title">{item.primaryCustomerName || item.title}</Text>
                        <Text className="re-badge is-stage">{opportunityStageLabel(item.stage)}</Text>
                      </View>
                      <Text className="re-cust-phone">{item.primaryCustomerPhoneMasked || "未留手机号"}</Text>
                    </View>
                  </View>
                  <View className="re-cust-right">
                    {budgetLabel ? <Text className="re-budget-hero">{budgetLabel}</Text> : null}
                    <Text className={`re-badge ${isCompanyLead(item) ? "is-company" : "is-self"}`}>
                      {String(item.sourceType || "").toUpperCase() === "POOL_CLAIMED"
                        ? "公海抢入"
                        : String(item.sourceType || "").toUpperCase() === "COLLEAGUE_TRANSFER"
                          ? "同事转交"
                          : isCompanyLead(item)
                            ? "公司资源"
                            : "自拓资源"}
                    </Text>
                  </View>
                </View>
                <Text className="re-meta re-plan-line">{item.title}</Text>
                <View className="re-meta-foot">
                  <Text className="re-meta-owner">顾问 · {formatUserDisplayName(item.ownerUserName, "未分配")}</Text>
                </View>
                {item.nextAction ? (
                  <View className="re-next-line">
                    <View className="re-next-dot" />
                    <Text className="re-next-text">{item.nextAction}</Text>
                  </View>
                ) : null}
              </View>
            );
          })}

          {hasMore && !listIssue && (
            <Button
              className="more-demands"
              disabled={listBusy ? true : undefined}
              onClick={() => void readPage(listPage + 1)}
            >
              {listBusy ? "正在读取…" : "加载更多购房机会"}
            </Button>
          )}
        </>
      )}

      {linkedRecord && !selectedDetail && (
        <View className="re-empty">
          <Text>{detailIssue || "正在读取客户档案…"}</Text>
          {detailIssue && (
            <Button size="mini" onClick={() => void openDetail(linkedRecord)}>
              重新读取
            </Button>
          )}
        </View>
      )}

      {selectedDetail && (
        <View className="re-detail-card">
          <View className="re-detail-head">
            <Text className="re-detail-title">{selectedDetail.title}</Text>
            <Text className="re-badge is-stage">{opportunityStageLabel(selectedDetail.stage)}</Text>
          </View>
          <Text className="re-meta">
            家庭成员：
            {selectedDetail.summaryRestricted
              ? "已按仅摘要裁剪"
              : (selectedDetail.familyMembers || []).map((m: any) => m.salutation).join("、")}
          </Text>

          {!selectedDetail.summaryRestricted && (
            <View className="re-detail-tabs">
              {hasReAction("query") && <Button className={`re-dtab ${detailTab === "deal" ? "active" : ""}`}
                onClick={() => setDetailTab("deal")}>成交作战</Button>}
              <Button
                className={`re-dtab ${detailTab === "profile" ? "active" : ""}`}
                onClick={() => setDetailTab("profile")}
              >
                档案与需求
              </Button>
              <Button
                className={`re-dtab ${detailTab === "workphone" ? "active" : ""}`}
                onClick={() => setDetailTab("workphone")}
              >
                微信与录音
              </Button>
              <Button
                className={`re-dtab ${detailTab === "timeline" ? "active" : ""}`}
                onClick={() => setDetailTab("timeline")}
              >
                全流程({timelineEvents.length})
              </Button>
              <Button
                className={`re-dtab ${detailTab === "followup" ? "active" : ""}`}
                onClick={() => setDetailTab("followup")}
              >
                跟进复盘
              </Button>
            </View>
          )}

          {!selectedDetail.summaryRestricted && detailTab === "workphone" && (
            <View className="re-detail-block">
              <ReMobileCustomerCommPanel
                key={selectedDetail.id}
                opportunityId={selectedDetail.id}
                customerName={selectedDetail.familyMembers?.[0]?.salutation || selectedDetail.title}
                defaultProjectName={
                  selectedDetail.projectName ||
                  projectChoices.find((p) => p.projectName && selectedDetail.title?.includes(p.projectName))?.projectName ||
                  ""
                }
                onSynced={() => void loadTimeline(selectedDetail.id)}
              />
            </View>
          )}

          {!selectedDetail.summaryRestricted && detailTab === "timeline" && (
            <View className="re-timeline-box">
              <ReMobileFullJourneyAiCard key={selectedDetail.id} opportunityId={selectedDetail.id} />
              {timelineLoading ? (
                <View className="re-empty">正在加载全流程链路…</View>
              ) : !timelineEvents.length ? (
                <View className="re-empty">暂无流程节点记录</View>
              ) : (
                <View className="re-tl-list">
                  {timelineEvents.map((ev, idx) => (
                    <View key={ev.eventId || ev.id || `tl-${idx}`} className="re-tl-item">
                      <View className={`re-tl-dot dot-${ev.badgeType || "primary"}`} />
                      <View className="re-tl-body">
                        <View className="re-tl-top">
                          <Text className="re-tl-title">{ev.title}</Text>
                          <Text className={`re-tl-tag tag-${ev.badgeType || "primary"}`}>{ev.statusLabel}</Text>
                        </View>
                        {ev.summary ? (
                          <Text className="re-tl-summary">{localizeTimelineSummary(ev.summary)}</Text>
                        ) : null}
                        <Text className="re-tl-foot">
                          {formatUserDisplayName(ev.operatorName, "系统")} · {ev.occurredAt || "-"}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {!selectedDetail.summaryRestricted && detailTab === "followup" && (
            <View className="re-detail-block">
              {hasReAction("followup") && (
                <View className="re-quick-fu-card">
                  <Text className="re-quick-fu-title">记录这次沟通</Text>
                  <Input
                    value={quickNote}
                    className="re-input"
                    placeholder="如：刚微信聊完，约周六复看"
                    maxlength={500}
                    onInput={(e) => setQuickNote(e.detail.value)}
                  />
                  <Text className="re-quick-fu-title">下一步和回访时间</Text>
                  <View className="re-follow-choices">
                    {["确认看房时间", "发送报价与月供", "约客户复看", "电话回访"].map((action) => (
                      <Button key={action} size="mini" onClick={() => setNextStep(action)}>{action}</Button>
                    ))}
                  </View>
                  <Input value={nextStep || ""} className="re-input" placeholder="选择上方安排或自己填写"
                    onInput={(e) => setNextStep(e.detail.value)} />
                  <View className="re-follow-when">
                    <Picker mode="date" value={dueDate} onChange={(e) => setManualDate(String(e.detail.value))}>
                      <View>{dueDate || "选择日期"}</View>
                    </Picker>
                    <Picker mode="time" value={dueTime} onChange={(e) => setManualTime(String(e.detail.value))}>
                      <View>{dueTime || "选择时间"}</View>
                    </Picker>
                  </View>
                  <Button
                    className="re-submit-btn"
                    disabled={quickNoteBusy ? true : undefined}
                    onClick={() => void submitQuickFollowUp()}
                  >
                    {quickNoteBusy ? "正在保存…" : "确认时间并保存跟进"}
                  </Button>
                </View>
              )}
              <ReMobileFollowUpHistory
                key={`${selectedDetail.id}-${followUpRefreshKey}`}
                opportunityId={selectedDetail.id}
              />
            </View>
          )}

          {!selectedDetail.summaryRestricted && detailTab === "deal" && hasReAction("query") && (
            <View className="re-detail-block">
                <SalesBriefCard key={selectedDetail.id + "-" + selectedDetail.version} id={selectedDetail.id}
                  profile={selectedDetail} onSaved={() => {
                    setFollowUpRefreshKey(k => k+1);
                    void openDetail(selectedDetail.id);
                    void Taro.showToast({title:"跟进和勾选项已保存",icon:"success"});
                  }}
                  onAction={(action, view) => {
                    const id = selectedDetail.id;
                    if (action === "TRADE") openQuote(id);
                    if (action === "VISIT") void Taro.navigateTo({ url: mobileWorkUrl("visits", "schedule") + "&intent=visit&opportunityId=" + id });
                    if (action === "MATCH") void Taro.navigateTo({ url: mobileWorkUrl("matching", "recommendations") + "&opportunityId=" + id });
                    if (action === "FOLLOW") {
                      setNextStep((text) => text ?? view.nextAction);
                      if (view.nextDueAt && manualDate == null && manualTime == null) {
                        setManualDate(view.nextDueAt.slice(0, 10));
                        setManualTime(view.nextDueAt.slice(11));
                      }
                      setDetailTab("followup");
                    }
                  }} />
            </View>
          )}

          {!selectedDetail.summaryRestricted && detailTab === "profile" && (
            <View className="re-detail-block">
              {matchIssue && (
                <View className="re-meta">
                  <Text>{matchIssue}</Text>
                  <Button size="mini" onClick={() => void openDetail(selectedDetail.id)}>
                    重新读取房源推荐
                  </Button>
                </View>
              )}
              {latestMatch && (
                <View className="re-member-form">
                  <Text className="re-card-title">符合家庭需求的房源</Text>
                  {latestMatch.status !== "ACTIVE" ? (
                    <Text className="re-meta">{latestMatch.invalidReason || "房态或需求已更新"}</Text>
                  ) : (
                    <>
                      {(latestMatch.topRecommendations || []).map((m: any, idx: number) => (
                        <Text key={`rec-${m.unit?.id ?? idx}-${idx}`} className="re-meta">
                          {m.projectName} · {m.unit.unitLabel} · {m.unit.totalPrice} 元
                        </Text>
                      ))}
                      {!(latestMatch.topRecommendations || []).length && (
                        <Text className="re-meta">目前没有符合条件的房源。</Text>
                      )}
                    </>
                  )}
                  {(latestMatch.followUpQuestions || []).map((q: string, idx: number) => (
                    <Text key={`q-${idx}`} className="re-meta">
                      {q}
                    </Text>
                  ))}
                </View>
              )}
              {(selectedDetail.familyMembers || []).map((m: any, idx: number) => (
                <View key={`member-${m.id ?? idx}-${idx}`} className="re-member-row">
                  <Text className="re-meta">
                    {m.salutation} · {revealedPhones[m.id] || m.mobileMasked || "未留电话"}
                  </Text>
                  {m.hasMobile && !revealedPhones[m.id] && (
                    <Button className="re-mini-btn" onClick={() => void revealPhone(m.id)}>
                      查看明文
                    </Button>
                  )}
                </View>
              ))}
              <View className="re-inline-card">
                <Text className="re-inline-card-title">编辑购房计划</Text>
                <Input
                  value={editOppTitle}
                  className="re-input"
                  placeholder="修改购房计划标题"
                  onInput={(e) => setEditOppTitle(e.detail.value)}
                />
                <Input
                  value={editOppNextAction}
                  className="re-input"
                  placeholder="下一步跟进计划"
                  onInput={(e) => setEditOppNextAction(e.detail.value)}
                />
                <Button className="re-toggle-btn" onClick={() => void submitEditOpportunity()}>
                  保存需求修改
                </Button>
              </View>
              <View className="re-inline-card">
                <Text className="re-inline-card-title">补充同住成员</Text>
                <Input
                  value={newMemberName}
                  className="re-input"
                  placeholder="补充成员称谓（如：女儿）"
                  onInput={(e) => setNewMemberName(e.detail.value)}
                />
                <Input
                  value={newMemberMobile}
                  className="re-input"
                  placeholder="成员手机号（可选）"
                  onInput={(e) => setNewMemberMobile(e.detail.value)}
                />
                {newMemberMobile.trim() && (
                  <Label className="estate-consent">
                    <Text className="estate-consent-label">该成员本人已同意留存电话并联系</Text>
                    <Switch
                      color="#34c759"
                      checked={memberConsent}
                      onChange={(e) => setMemberConsent(Boolean(e.detail.value))}
                    />
                  </Label>
                )}
                <Button className="re-toggle-btn" onClick={() => void submitAddMember()}>
                  + 添加成员
                </Button>
              </View>
              <View className="re-inline-card">
                <Text className="re-inline-card-title">补充购房诉求</Text>
                <Input
                  value={newPrefContent}
                  className="re-input"
                  placeholder="补充家庭购房要求（如：南北通透低公摊）"
                  onInput={(e) => setNewPrefContent(e.detail.value)}
                />
                <Button className="re-toggle-btn" onClick={() => void submitAddPreference()}>
                  + 记录购房诉求
                </Button>
              </View>
            </View>
          )}

          <View className="re-detail-origin-bar">
            <Text className="re-origin-label">获客来源</Text>
            <Text className="re-origin-val">
              {localizeSource(selectedDetail.originChannel || selectedDetail.sourceType) || "来源待确认"}
              {selectedDetail.originalSource &&
              selectedDetail.originalSource !== selectedDetail.originChannel &&
              selectedDetail.originalSource !== "UNKNOWN"
                ? ` · ${localizeSource(selectedDetail.originalSource)}`
                : ""}
            </Text>
          </View>

          {!selectedDetail.summaryRestricted && (
            <View className="re-detail-actions-wrap">
              {/* 主业务推进（不再重复出现“微信/通话录音”，顶部 Tab 已直达） */}
              <View className="re-detail-actions-primary">
                {hasReAction("followup") && (
                  <Button className="re-act-pill primary" onClick={() => setDetailTab("followup")}>
                    记跟进
                  </Button>
                )}
                {hasReAction("followup") && (
                  <Button className="re-act-pill soft" onClick={() => setFilingSheetVisible(true)}>
                    一键报备
                  </Button>
                )}
                {hasReAction("trade") && (
                  <Button className="re-act-pill soft" onClick={() => openQuote(selectedDetail.id)}>
                    客户报价
                  </Button>
                )}
              </View>

              {/* AI 辅助 */}
              <View className="re-detail-actions-ai">
                <Button className="re-act-pill ai" onClick={() => void runAiCopilot(selectedDetail.id)}>
                  AI 签单副驾驶
                </Button>
                <Button className="re-act-pill ai" onClick={() => setPricingId(selectedDetail.id)}>
                  购房费用试算
                </Button>
              </View>

              {/* 低频管理操作（轻量文字行，降低误触） */}
              <View className="re-detail-actions-manage">
                <Text className="re-manage-link" onClick={() => void togglePrivacy()}>
                  {selectedDetail.visibilityScope === "SUMMARY_ONLY" ? "改为公开详情" : "改为仅共享摘要"}
                </Text>
                {hasReAction("pool") && (
                  <Text className="re-manage-link danger" onClick={() => void openDrop()}>
                    投入公海
                  </Text>
                )}
              </View>
            </View>
          )}

          <ReMobileFilingSheet
            visible={filingSheetVisible}
            opportunityId={selectedDetail.id}
            customerName={selectedDetail.familyMembers?.[0]?.salutation || selectedDetail.title}
            customerPhoneMasked={selectedDetail.familyMembers?.[0]?.mobileMasked || ""}
            advisorName={formatUserDisplayName(selectedDetail.ownerUserName, "置业顾问")}
            onUpdateVisible={(v) => setFilingSheetVisible(v)}
            onClose={() => setFilingSheetVisible(false)}
            onUpdated={() => {
              if (selectedDetail) void loadTimeline(selectedDetail.id);
            }}
          />

          {dropVisible
            ? (() => {
                const dropNode = (
                  <View className="re-sheet-mask" onClick={() => setDropVisible(false)}>
                    <View className="re-sheet re-sheet-body" onClick={(e) => e.stopPropagation()}>
                      <View className="re-sheet-grabber" />
                      <View className="re-sheet-head">
                        <Text className="re-sheet-title">将客户投入公海</Text>
                        <Button className="re-sheet-close" onClick={() => setDropVisible(false)}>
                          ×
                        </Button>
                      </View>
                      <Text className="re-sheet-sub">
                        {selectedDetail.title} · 投入公海后团队将收到抢客提醒，先抢先得并完整保留来源链路
                      </Text>

                      <View className="re-sheet-group">
                        <Picker
                          mode="selector"
                          range={poolChoices}
                          rangeKey="poolName"
                          value={Math.max(0, poolIndex)}
                          onChange={(e) => setPoolIndex(Number(e.detail.value))}
                        >
                          <View className="re-sheet-row">
                            <Text className="re-sheet-label">
                              目标公海<Text className="re-sheet-req">*</Text>
                            </Text>
                            <View className="re-sheet-val">
                              <Text
                                className={`re-sheet-val-text${poolChoices[poolIndex]?.poolName ? "" : " is-placeholder"}`}
                              >
                                {poolChoices[poolIndex]?.poolName || "请选择目标公海"}
                              </Text>
                              <Text className="re-sheet-chevron">›</Text>
                            </View>
                          </View>
                        </Picker>
                      </View>

                      <View className="re-sheet-group-pad">
                        <Text className="re-sheet-field-label">
                          投入公海原因<Text className="re-sheet-req">*</Text>
                        </Text>
                        <View className="re-sheet-chips-grid">
                          {["客户暂缓购置", "预算区域不符", "多次未接通", "主动释放公海"].map((r) => (
                            <Button
                              key={r}
                              className={`re-sheet-chip ${dropReason === r ? "is-active" : ""}`}
                              onClick={() => setDropReason(r)}
                            >
                              {r}
                            </Button>
                          ))}
                        </View>
                        <Input
                          value={dropReason}
                          className="re-input"
                          style={{ marginTop: "10px" }}
                          placeholder="可点选上方原因或手动输入（必填）"
                          onInput={(e) => setDropReason(e.detail.value)}
                        />
                      </View>

                      <View className="re-sheet-group-pad">
                        <Text className="re-sheet-field-label">交接待办（选填）</Text>
                        <Textarea
                          value={dropNotes}
                          className="re-sheet-textarea"
                          placeholder="待办事项（每行一项）"
                          onInput={(e) => setDropNotes(e.detail.value)}
                        />
                      </View>

                      <View className="re-sheet-group-pad">
                        <Text className="re-sheet-field-label">预约接办人（有未完预约时必填）</Text>
                        <ReStaffPicker
                          value={delegateId ? Number(delegateId) : null}
                          options={teamChoices.map((u) => ({ userId: u.id, userName: u.label }))}
                          title="选择预约接办人"
                          placeholder="搜索或选择预约接办人"
                          clearable
                          onChange={(v) => setDelegateId(v ? String(v) : "")}
                        />
                      </View>

                      {dropError ? <Text className="re-sheet-error">{dropError}</Text> : null}

                      <View className="re-sheet-footer">
                        <Button className="re-sheet-btn-cancel" onClick={() => setDropVisible(false)}>
                          取消
                        </Button>
                        <Button
                          className="re-sheet-btn-danger"
                          disabled={dropping ? true : undefined}
                          loading={dropping}
                          onClick={() => void dropToPool()}
                        >
                          {dropping ? "提交中…" : "确认投入公海"}
                        </Button>
                      </View>
                    </View>
                  </View>
                );
                if (process.env.TARO_ENV !== "weapp" && typeof document !== "undefined" && document.body) {
                  return createPortal(dropNode, document.body);
                }
                return dropNode;
              })()
            : null}

          {pricingId && pricingId===selectedDetail?.id && <ReMobileAdvisorAiModal key={pricingId}
            visible initialTab="proposal" opportunityId={pricingId} onClose={() => setPricingId(undefined)} />}
          {aiModalVisible
            ? (() => {
                const aiNode = (
                  <View className="re-sheet-mask" onClick={() => setAiModalVisible(false)}>
                    <View className="re-sheet re-sheet-body" onClick={(e) => e.stopPropagation()}>
                      <View className="re-sheet-grabber" />
                      <View className="re-sheet-head">
                        <Text className="re-sheet-title">{aiModalTitle}</Text>
                        <Button className="re-sheet-close" onClick={() => setAiModalVisible(false)}>
                          ×
                        </Button>
                      </View>
                      <View className="re-sheet-group-pad">
                        {aiLoading ? (
                          <Text className="re-meta" style={{ margin: 0 }}>
                            AI 正在分析客户档案与成交策略…
                          </Text>
                        ) : (
                          <Text
                            style={{
                              whiteSpace: "pre-wrap",
                              fontSize: "13.5px",
                              lineHeight: 1.65,
                              color: "#1f2329",
                              display: "block"
                            }}
                          >
                            {aiModalContent}
                          </Text>
                        )}
                      </View>
                      <View className="re-sheet-footer">
                        <Button className="re-sheet-btn-cancel" onClick={() => setAiModalVisible(false)}>
                          关闭
                        </Button>
                        <Button
                          className="re-sheet-btn-primary"
                          disabled={aiLoading || !aiModalContent ? true : undefined}
                          onClick={copyAiText}
                        >
                          复制话术
                        </Button>
                      </View>
                    </View>
                  </View>
                );
                if (process.env.TARO_ENV !== "weapp" && typeof document !== "undefined" && document.body) {
                  return createPortal(aiNode, document.body);
                }
                return aiNode;
              })()
            : null}
        </View>
      )}
    </View>
  );
}
