import {FamilyDesk} from "./FamilyDesk";
import GuestTour from "./GuestTour";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GuestBudget, GuestConsent, useGuestInterest } from "./GuestInterest";
import { useParams } from "react-router-dom";
import { toast } from "sonner";
import { Button, InlineAlert, Input, ModalDialog, Select, StatusBadge, Textarea } from "@saas-basics/ui";
import {
  getPublicReShareFaq,
  revokePublicReChannelConsent,
  submitPublicReShareFeedback,
  viewPublicReShare,
  type RePublicShareFaqResult,
  type RePublicShareGuestView
} from "../../api";
import { comparisonRows } from "../../../../../shared/real-estate/comparison";
import {
  familyShareNotes,
  hasOwnActivity,
  summarizeShareReactions,
  type UnitReactionKind
} from "../../../../../shared/real-estate/share-feedback";
import { DataTableShell, SENTINEL_ALL, TD_CLS, TH_CLS, errMsg } from "./_shared";
import "./FullPublicPages.css";

const FAQ = ["各套房的总价是多少？", "哪套房总价最低？", "各套房的户型和面积是多少？"];

export function FullPublicShareView() {
  const params = useParams<{ token?: string }>();
  const token = String(params.token || "");

  return <GuestComparison key={token} token={token} />;
}

function GuestComparison({ token }: { token: string }) {
  const [phoneLast4, setPhoneLast4] = useState("");
  const [feedbackScope, setFeedbackScope] = useState("ADVISOR_ONLY");
  const [allowChannel, setAllowChannel] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawn, setWithdrawn] = useState(false);
  const [withdrawError, setWithdrawError] = useState("");
  const [saving, setSaving] = useState(false);
  const [priority, setPriority] = useState("");
  const [likedNotes, setLikedNotes] = useState("");
  const [room, setRoom] = useState("");
  const [visitAt,setVisitAt]=useState(""),[visitUnit,chooseUnit]=useState("");
  const [changes,setChanges]=useState<string[]>([]);
  const [revisit, setRevisit] = useState(false);
  const [reactions, setReactions] = useState<Record<string, UnitReactionKind>>({});
  const [loading, setLoading] = useState(false);
  const [shareData, setShareData] = useState<RePublicShareGuestView | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  const [asking, setAsking] = useState("");
  const [answer, setAnswer] = useState<RePublicShareFaqResult | null>(null);
  const faqRequest = useRef(0);
  const clearAnswer = useCallback(() => {
    faqRequest.current++;
    setAsking("");
    setAnswer(null);
  }, []);

  const [fpPreviewVisible, setFpPreviewVisible] = useState(false);
  const [fpPreviewImage, setFpPreviewImage] = useState("");
  const [fpPreviewTitle, setFpPreviewTitle] = useState("");

  const [previewUnit,setPreviewUnit]=useState<number>();
  const [ready,setReady]=useState(false);
  const interest=useGuestInterest(fpPreviewVisible && ready ? previewUnit : undefined);
  const shareActivity=feedbackScope==="ADVISOR_ONLY" && interest.consent && Object.keys(interest.counts).length>0;

  const rows = comparisonRows(shareData?.units ?? []);
  const notes = useMemo(() => familyShareNotes(shareData?.memberFeedbackJson), [shareData]);
  const reactionSummary = useMemo(() => summarizeShareReactions(shareData?.memberFeedbackJson), [shareData]);

  const epoch = useRef(0);
  const verifiedSuffix = useRef("");
  const [recovering, setRecovering] = useState(false);
  const [uncertainGrant, setUncertainGrant] = useState(false);
  const dismissQuote = useCallback((message: string) => {
    ++epoch.current;
    clearAnswer();
    setShareData(null);
    setErrorMsg(message);
    setFpPreviewVisible(false);
    setFpPreviewImage("");
    setPreviewUnit(undefined);
    setReady(false);
    setChanges([]);
  }, [clearAnswer]);

  // Revalidate a visible card without overwriting an in-progress review. Never
  // cache prices, consent, or a draft in browser storage. Older reads cannot
  // restore a quote or grant after a rejection or withdrawal.
  useEffect(() => {
    if (!shareData || loading || saving || withdrawing) return;
    const revision = epoch.current;
    let live = true;
    let checking = false;
    const current = () => live && epoch.current === revision;
    const check = async () => {
      if (!current() || checking || document.visibilityState === "hidden") return;
      checking = true;
      try {
        const latest = await viewPublicReShare(token, phoneLast4.trim());
        if (!current()) return;
        if (JSON.stringify(latest.units) !== JSON.stringify(shareData.units)) {
          dismissQuote("房态或报价已变动，已暂停展示和试算。请重新核验或联系顾问。");
        } else if (shareData.allowChannelFeedback && !latest.allowChannelFeedback) {
          setAllowChannel(false);
          setShareData(latest);
        }
      } catch (err: unknown) {
        if (current()) dismissQuote(errMsg(err, "无法确认最新房态，恢复连接后请重新核验。"));
      } finally { checking = false; }
    };
    const offline = () => {
      if (current()) dismissQuote("网络已断开，报价和试算已暂停。恢复连接后请重新核验。");
    };
    const timer = window.setInterval(check, 30000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    window.addEventListener("focus", check);
    window.addEventListener("offline", offline);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("offline", offline);
    };
  }, [shareData, loading, saving, withdrawing, token, phoneLast4, dismissQuote]);

  const openFloorPlanPreview = (row: RePublicShareGuestView["units"][number]) => {
    if (!row.floorPlanImageUrl) return;
    setFpPreviewImage(row.floorPlanImageUrl);
    setFpPreviewTitle(`${row.projectName} · ${row.unitLabel} · ${row.floorPlanName || row.layoutText || "户型图"}`);
    setFpPreviewVisible(true);
    setReady(false);
    setPreviewUnit(row.unitId);
  };

  const ask = async (question: string) => {
    if (loading || saving || asking || withdrawing) return;
    const request = ++faqRequest.current;
    setAsking(question);
    setAnswer(null);
    try {
      const result = await getPublicReShareFaq(token, phoneLast4.trim(), question);
      if (request === faqRequest.current) setAnswer(result);
    } catch (error: unknown) {
      if (request !== faqRequest.current) return;
      dismissQuote(errMsg(error, "房源核验失败，请重试或联系顾问。"));
    } finally {
      if (request === faqRequest.current) setAsking("");
    }
  };

  const toggleReaction = (unitLabel: string, kind: UnitReactionKind) => {
    setReactions((prev) => {
      const next = { ...prev };
      if (next[unitLabel] === kind) {
        delete next[unitLabel];
      } else {
        next[unitLabel] = kind;
      }
      return next;
    });
  };

  const withdrawChannel = async () => {
    if (loading || saving || withdrawing || withdrawn) return;
    const suffix = phoneLast4.trim();
    if (!/^[0-9]{4}$/.test(suffix)) {
      setWithdrawError("请先输入受邀手机号的最后 4 位数字。");
      return;
    }
    if (!window.confirm("撤回后，顾问将不能再补录或查阅本卡的渠道消息。已提交的选房意见保留，重新授权需要新卡。确认撤回？")) return;
    clearAnswer();
    ++epoch.current;
    setWithdrawing(true);
    setWithdrawError("");
    try {
      const result = await revokePublicReChannelConsent(token, suffix);
      if (!result?.revoked) throw new Error("撤回未确认，请重试。");
      setAllowChannel(false);
      setWithdrawn(true);
      setUncertainGrant(false);
      setShareData((data) => data && { ...data, allowChannelFeedback: false });
    } catch (error: unknown) {
      setWithdrawError(errMsg(error, "撤回未确认，请保持原浏览器并重试。"));
    } finally {
      setWithdrawing(false);
    }
  };

  const verifyAndLoad = async () => {
    if (loading || withdrawing || saving) return;
    const p4 = phoneLast4.trim();
    if (!/^[0-9]{4}$/.test(p4)) {
      toast.warning("请输入受邀人手机尾号4位进行核验");
      return;
    }
    clearAnswer();
    const request = ++epoch.current;
    setLoading(true);
    setErrorMsg("");
    setWithdrawError("");
    try {
      const data = await viewPublicReShare(token, p4);
      if (request !== epoch.current) return;
      const resume = !shareData && p4 === verifiedSuffix.current;
      verifiedSuffix.current = p4;
      setChanges(shareData?shareData.units.flatMap(old=>{
        const live=data.units.find(r=>r.unitId===old.unitId);
        const name=old.projectName+" "+old.unitLabel;
        return !live?[name+" 暂不可查看，请核实房态"]:Number(live.totalPrice)!==Number(old.totalPrice)?[name+" 总价已变化，请重新测算"]:[];
      }):[]);
      setShareData(data);
      setUncertainGrant(false);
      if (resume) {
        // Restore only this visitor's in-memory draft. Never auto-submit or
        // silently grant permission while re-opening a changed order.
        setAllowChannel(data.allowChannelFeedback === true && !withdrawn);
        if (!data.units.some(unit => unit.unitId === Number(visitUnit))) {
          setVisitAt("");
          setRevisit(false);
          chooseUnit(String(data.units[0]?.unitId || ""));
        }
        return;
      }
      setFeedbackScope(data.feedbackScope || "ADVISOR_ONLY");
      setAllowChannel(data.allowChannelFeedback === true && data.feedbackScope === "ADVISOR_ONLY");
      const parsedNotes = familyShareNotes(data.memberFeedbackJson);
      const previous = parsedNotes.find((entry) => entry.mine);
      setPriority(previous?.priority || "");
      setLikedNotes(previous?.note || "");
      setRoom(previous?.room || "");
      setRevisit(previous?.revisit || false);
      const last=data.units.find(u=>u.unitId===previous?.visitUnit);
      chooseUnit(String(last?.unitId||data.units[0]?.unitId||""));
      setVisitAt(last&&previous?.visitAt&&Date.parse(previous.visitAt)>Date.now()?previous.visitAt.slice(0,16):"");
      setReactions(previous?.reactions ? { ...previous.reactions } : {});
      interest.reset();
    } catch (err: unknown) {
      if (request === epoch.current) dismissQuote(errMsg(err, "链接已撤回或核验失败"));
    } finally {
      setLoading(false);
    }
  };

  const requestRevisit = !!shareData?.units.length && feedbackScope !== "SELF_ONLY" && revisit;
  const priorActivity = hasOwnActivity(shareData?.memberFeedbackJson);
  const hasFeedback = !!shareData?.allowChannelFeedback || allowChannel || priorActivity || shareActivity || !!notes.find(n=>n.mine) || !!priority || !!likedNotes.trim() || Object.keys(reactions).length > 0 || requestRevisit;

  const submitFeedback = async () => {
    if (!shareData || saving || withdrawing || loading) return;
    const timed=requestRevisit&&feedbackScope==="ADVISOR_ONLY"&&!!visitAt;
    if(timed&&(!shareData.units.some(u=>u.unitId===Number(visitUnit))||!(Date.parse(visitAt)>Date.now())||Date.parse(visitAt)>Date.now()+90*86400000)){
      toast.warning("请选当前可看房源和未来 90 天内的时段");return;
    }
    if (!hasFeedback) {
      toast.warning("请选择房源态度、勾选复看或填写意见");
      return;
    }
    clearAnswer();
    const request = ++epoch.current;
    setSaving(true);
    try {
      const updated = await submitPublicReShareFeedback(token, {
        phoneLast4: phoneLast4.trim(),
        feedbackScope,
        allowChannelFeedback: shareData.channel ? allowChannel && feedbackScope === "ADVISOR_ONLY" : undefined,
        memberFeedbackJson: JSON.stringify({
          ...(shareActivity ? {shareActivity:true,interest:interest.counts}:{}),
          note: likedNotes.trim(),
          priority,
          room,
          revisit: requestRevisit,
          ...(timed?{visitAt:visitAt.length===16?visitAt+":00":visitAt,visitUnit:Number(visitUnit)}:{}),
          reactions,
          submittedAt: new Date().toISOString()
        })
      });
      if (request !== epoch.current) return;
      setUncertainGrant(false);
      setShareData(updated);
      setAllowChannel(updated.allowChannelFeedback === true);
      toast.success(priorActivity && !shareActivity ? "已移除原查看与试算摘要，其他反馈已更新" : "您的选房意见与偏好标记已保存");
    } catch (err: unknown) {
      if (request !== epoch.current) return;
      const response = (err as { response?: { status?: number; data?: { code?: string } } } | null)?.response;
      const status = response?.status;
      // Chrome can retry an interrupted encrypted request before the page learns
      // of the lost response. Treat the replay rejection as an unknown outcome.
      const replay = response?.data?.code === "TRANSPORT_REPLAY_DETECTED";
      dismissQuote(errMsg(err, "未能确认提交结果，已暂停报价与试算。"));
      if (!replay && status && status >= 400 && status < 500) return;
      // A lost response can follow a committed grant. Recover by reading, never
      // by auto-posting. The original verification cookie survives this loss.
      if (allowChannel) setUncertainGrant(true);
      const recovery = epoch.current;
      setRecovering(true);
      try {
        const fresh = await viewPublicReShare(token, phoneLast4.trim());
        if (recovery !== epoch.current) return;
        if (JSON.stringify(fresh.units) !== JSON.stringify(shareData.units)) {
          dismissQuote("房态或报价已变动，已暂停展示和试算。请联系顾问。");
          return;
        }
        setShareData(fresh);
        setUncertainGrant(false);
        setErrorMsg("");
        toast.warning("上次提交回执未收到，已重新核验房态。请核对意见与授权，可重试提交。");
      } catch (failure: unknown) {
        if (recovery === epoch.current) dismissQuote(errMsg(failure, "请联网后重新核验。"));
      } finally { setRecovering(false); }
    } finally { setSaving(false); }
  };

  return (
    <main className="re-guest-shell" data-watermark={shareData?.watermarkText || "天枢受邀家庭只读选房页"}>
      <div className="re-guest-card">
        <div className="re-guest-card__head">
          <div className="re-guest-header">
            <h2>天枢受邀家庭选房单</h2>
            <StatusBadge tone="neutral">免员工账号 · 尾号轻量核验 · 支持即时撤回</StatusBadge>
          </div>
        </div>

        <div className="re-guest-card__body">
          {recovering ? <p role="status">正在重新核验房态与授权，请稍候…</p> : !shareData ? (
            <div>
              <p className="re-verify-tip">请输入您预留手机号的最后 4 位数字，核验后查看受邀房源清单：</p>
              <div className="re-verify-row">
                <Input
                  disabled={loading || withdrawing}
                  value={phoneLast4}
                  onChange={(e) => setPhoneLast4(e.target.value.replace(/[^0-9]/g, "").slice(0, 4))}
                  maxLength={4}
                  placeholder="如：8888"
                  className="w-[180px]"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void verifyAndLoad();
                  }}
                />
                <Button variant="primary" loading={loading} disabled={withdrawing} onClick={() => void verifyAndLoad()}>
                  核验查看房源
                </Button>
              </div>
              {verifiedSuffix.current && verifiedSuffix.current === phoneLast4 && (
                <div className="mt-3 space-y-2">
                  <p role="status">已暂停报价和试算。填写的内容仅在本页暂存，刷新或离开前请自行保留。</p>
                  {likedNotes && <Textarea aria-label="本页暂存的选房意见" value={likedNotes} readOnly />}
                </div>
              )}
              {errorMsg && (
                <div className="mt-3">
                  <InlineAlert tone="danger" title={errorMsg} />
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="re-watermark">{shareData.watermarkText}</div>
              <div className="mb-3.5">
                <InlineAlert tone="warning" title={shareData.disclaimerText} />
              </div>

              <FamilyDesk data={shareData} busy={loading || withdrawing} changes={changes} refresh={()=>{if(window.confirm("刷新会重新读取房态、已提交的意见和日程，未提交的修改将清空。确认刷新？"))void verifyAndLoad()}}/>
              {!!shareData.tours?.length && <GuestTour scenes={shareData.tours} units={shareData.units} revisit={revisit}
                onRevisit={feedbackScope !== "SELF_ONLY" ? () => setRevisit(true) : undefined} />}
              <h2 className="text-base font-semibold">{rows.length > 1 ? "选房对比 · 以第一套为基准" : rows.length ? "选房方案" : "暂无可展示的房源"}</h2>
              <p className="mb-3 text-xs text-slate-600">仅显示当前符合条件的房源。标价会随房源更新，正式报价请向顾问确认。</p>
              {/* Desktop Table */}
              <div className="re-guest-desktop-table mb-4">
                <DataTableShell>
                  <thead>
                    <tr>
                      <th className={TH_CLS}>项目</th>
                      <th className={TH_CLS}>房号</th>
                      <th className={TH_CLS}>户型与户型图</th>
                      <th className={TH_CLS}>面积(㎡)</th>
                      <th className={TH_CLS}>有效优惠方案</th>
                      <th className={TH_CLS}>参考总价与差额</th>
                      <th className={TH_CLS}>我的态度</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shareData.units.map((row, i) => (
                      <tr key={row.unitId}>
                        <td className={TD_CLS}>{row.projectName}</td>
                        <td className={TD_CLS}>{row.unitLabel}</td>
                        <td className={TD_CLS}>
                          <div className="flex items-center gap-2">
                            {row.floorPlanImageUrl && (
                              <img
                                src={row.floorPlanImageUrl}
                                alt="户型图"
                                onClick={() => openFloorPlanPreview(row)}
                                className="h-[34px] w-[44px] cursor-zoom-in rounded border border-slate-200 bg-slate-50 object-contain"
                              />
                            )}
                            <div>
                              <div>{row.layoutText || "-"}</div>
                              {row.floorPlanImageUrl && (
                                <Button
                                  variant="link"
                                  size="xs"
                                  className="h-auto p-0"
                                  onClick={() => openFloorPlanPreview(row)}
                                >
                                  看户型图
                                </Button>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className={TD_CLS}>{row.areaSqm ?? "-"}</td>
                        <td className={TD_CLS}>
                          {row.approvedBenefits?.length
                            ? row.approvedBenefits.map((label) => <div key={label}>{label}</div>)
                            : "暂无"}
                        </td>
                        <td className={TD_CLS}>{rows[i].price}<div className="text-xs text-slate-600">{rows[i].delta}</div><GuestBudget row={row} record={interest.calculate}/></td>
                        <td className={TD_CLS}>
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="xs"
                              variant={reactions[row.unitLabel] === "FAVORITE" ? "primary" : "outline"}
                              onClick={() => toggleReaction(row.unitLabel, "FAVORITE")}
                            >
                              {reactions[row.unitLabel] === "FAVORITE" ? "已收藏" : "收藏"}
                            </Button>
                            <Button
                              size="xs"
                              variant={reactions[row.unitLabel] === "EXCLUDE" ? "danger" : "outline"}
                              onClick={() => toggleReaction(row.unitLabel, "EXCLUDE")}
                            >
                              {reactions[row.unitLabel] === "EXCLUDE" ? "已排除" : "排除"}
                            </Button>
                          </div>
                          {reactionSummary[row.unitLabel] && (
                            <div className="mt-1 text-[11px] text-slate-500">
                              收藏 {reactionSummary[row.unitLabel].favorites} · 排除{" "}
                              {reactionSummary[row.unitLabel].excludes}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </DataTableShell>
              </div>

              {/* Mobile Cards */}
              <div className="re-guest-mobile-cards mb-4 space-y-2.5">
                {shareData.units.map((row, i) => (
                  <div key={row.unitId} className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <strong className="text-sm text-slate-900">
                        {row.projectName} · {row.unitLabel}
                      </strong>
                      <StatusBadge tone="primary">{rows[i].price}</StatusBadge>
                    </div>
                    <GuestBudget row={row} record={interest.calculate}/>
                    {rows[i].delta && <p className="mb-2 text-xs font-medium">{rows[i].delta}</p>}
                    <div className="mb-2 text-xs text-slate-500">
                      {row.layoutText || "-"} · 面积 {row.areaSqm || "-"} ㎡
                    </div>
                    {row.floorPlanImageUrl && (
                      <div className="mb-2 cursor-zoom-in" onClick={() => openFloorPlanPreview(row)}>
                        <img
                          src={row.floorPlanImageUrl}
                          alt="户型图"
                          className="max-h-[180px] w-full rounded-lg border border-slate-200 bg-slate-50 object-contain"
                        />
                      </div>
                    )}
                    {(row.approvedBenefits || []).map((label) => (
                      <div key={label} className="text-xs text-slate-600">
                        可选方案 · {label}
                      </div>
                    ))}
                    <div className="mt-2 flex items-center gap-2">
                      <Button
                        size="xs"
                        variant={reactions[row.unitLabel] === "FAVORITE" ? "primary" : "outline"}
                        onClick={() => toggleReaction(row.unitLabel, "FAVORITE")}
                      >
                        {reactions[row.unitLabel] === "FAVORITE" ? "已收藏" : "收藏这套"}
                      </Button>
                      <Button
                        size="xs"
                        variant={reactions[row.unitLabel] === "EXCLUDE" ? "danger" : "outline"}
                        onClick={() => toggleReaction(row.unitLabel, "EXCLUDE")}
                      >
                        {reactions[row.unitLabel] === "EXCLUDE" ? "已排除" : "暂不考虑"}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Shared Family Notes */}
              {notes.length > 0 && (
                <section aria-label="已分享的意见" className="mb-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  {notes.map((entry, idx) => (
                    <p key={idx} className="m-0 mb-1 last:mb-0 text-slate-700">
                      <strong>{entry.mine ? "我的意见" : "家人意见"}</strong>
                      {entry.room && <span> · {entry.room}</span>}
                      {entry.note && <span> {entry.note}</span>}
                    </p>
                  ))}
                </section>
              )}

              {/* Feedback Form */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-xs">
                {shareData.units.length > 0 && (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="w-24 font-medium text-slate-700">针对哪个房号</span>
                    <Select
                      size="sm"
                      className="w-56"
                      value={room || SENTINEL_ALL}
                      onValueChange={(v) => setRoom(v === SENTINEL_ALL ? "" : v)}
                      options={[
                        { value: SENTINEL_ALL, label: "整份清单" },
                        ...shareData.units.map((u) => ({ value: u.unitLabel, label: u.unitLabel }))
                      ]}
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <span className="w-24 font-medium text-slate-700">反馈可见范围</span>
                  <div className="flex flex-wrap gap-3">
                    {[
                      { value: "SELF_ONLY", label: "仅自己可见（本浏览器）" },
                      { value: "ADVISOR_ONLY", label: "仅对置业顾问可见" },
                      { value: "GROUP", label: "对家庭组公开" }
                    ].map((opt) => (
                      <label key={opt.value} className="inline-flex cursor-pointer items-center gap-1.5 text-slate-700">
                        <input
                          type="radio"
                          name="feedbackScope"
                          value={opt.value}
                          checked={feedbackScope === opt.value}
                          onChange={() => { interest.allow(false); setAllowChannel(false); setFeedbackScope(opt.value); }}
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {shareData.channel && !withdrawn && feedbackScope === "ADVISOR_ONLY" && (
                  <label className="inline-flex items-start gap-2 text-slate-700">
                    <input type="checkbox" checked={allowChannel} disabled={saving || withdrawing}
                      onChange={(event) => setAllowChannel(event.target.checked)} />
                    <span>允许顾问将我在{shareData.channel === "WECHAT" ? "微信" : "企业微信"}提供的本次选房文字或已同意转写的语音意见录入本单，用于安排回访。不会读取聊天记录。授权后可在本页底部单独撤回。</span>
                  </label>
                )}
                {shareData.allowChannelFeedback && !allowChannel && <p>提交后将撤回本卡的补录授权。如需重新授权，请让顾问生成新卡片。</p>}
                {priorActivity && !shareActivity && <p className="text-slate-600">再次提交将移除本设备之前分享的查看与试算摘要。</p>}
                {feedbackScope==="ADVISOR_ONLY" && <GuestConsent interest={interest} units={shareData.units}/>}
                {feedbackScope !== "SELF_ONLY" && shareData.units.length > 0 && (
                  <div className="sm:pl-[108px]">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-700">
                      <input type="checkbox" checked={revisit} onChange={(e) => setRevisit(e.target.checked)} />
                      <span>我想复看，请顾问联系我约时间</span>
                    </label>
                    {requestRevisit&&(feedbackScope==="ADVISOR_ONLY"?<div className="mt-2 flex flex-wrap gap-2">
                      <label>复看房源<select className="mt-1 block w-full rounded-lg border border-line bg-surface p-2" value={visitUnit} onChange={e=>chooseUnit(e.target.value)}>{shareData.units.map(u=><option key={u.unitId} value={u.unitId}>{u.projectName} {u.unitLabel}</option>)}</select></label>
                      <label>希望复看时间<input type="datetime-local" className="mt-1 block w-full rounded-lg border border-line bg-surface p-2" value={visitAt} onChange={e=>setVisitAt(e.target.value)}/></label>
                      <p className="basis-full text-xs text-fg-muted">选填，按项目当地时间选择未来 90 天内的时段。改期请选原房源再提交，顾问确认前原日程仍有效。取消请联系顾问。</p>
                    </div>:<p>如需指定复看时间，请将意见范围改为仅顾问可见。</p>)}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-24 font-medium text-slate-700">最在意哪一点</span>
                  {["总价", "通勤", "采光", "安静", "空间", "交付"].map((key) => (
                    <Button key={key} size="xs" variant={priority === key ? "primary" : "outline"}
                      onClick={() => setPriority(priority === key ? "" : key)}>{key}</Button>
                  ))}
                </div>
                <div className="flex flex-wrap items-start gap-3">
                  <span className="w-24 pt-1.5 font-medium text-slate-700">我的选房意见</span>
                  <div className="min-w-[240px] flex-1">
                    <Textarea
                      rows={2}
                      maxLength={1200}
                      value={likedNotes}
                      onChange={(e) => setLikedNotes(e.target.value)}
                      placeholder="如：喜欢 1201 南北通透，想确认周末复看"
                    />
                  </div>
                </div>

                <div className="sm:pl-[108px]">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={!hasFeedback || saving || withdrawing}
                    onClick={() => void submitFeedback()}
                  >
                    {shareData.allowChannelFeedback && !allowChannel ? "撤回授权并更新反馈" : "提交收藏与选房意见"}
                  </Button>
                </div>
              </div>

              <section aria-label="房源问答" className="re-guest-faq">
                <h4>房源问答</h4>
                <p className="mb-3 text-xs">点选问题，重新核对本清单中可查看的房源。其他问题请在上方留言。</p>
                <div className="re-guest-faq__chips">
                  {FAQ.map((question) => (
                    <Button key={question} size="xs" variant="outline" loading={asking === question}
                      disabled={!!asking || loading || saving || withdrawing} onClick={() => void ask(question)}>
                      {question}
                    </Button>
                  ))}
                </div>
                <div aria-live="polite">
                  {answer && (
                    <div className="re-guest-faq__reply">
                      <p>{answer.answer}</p>
                      {!!answer.citedFacts.length && (
                        <ul className="m-0 list-disc pl-4 text-xs">
                          {answer.citedFacts.map((fact, index) => <li key={index}>{fact}</li>)}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              </section>
            </>
          )}
          {withdrawn ? (
            <p className="mt-4 text-sm" role="status">已撤回本卡的补录授权。其他选房意见保留，如需重新授权请让顾问生成新卡。</p>
          ) : (!shareData || shareData.allowChannelFeedback || uncertainGrant) && (
            <section aria-label="管理补录授权" className="mt-4 space-y-2 border-t border-line pt-3 text-sm">
              <p>曾授权顾问补录微信或企业微信意见？即使房源或链接已失效，也可用原浏览器和受邀手机号后四位单独撤回。</p>
              <Button size="sm" variant="outline" disabled={loading || saving || withdrawing}
                loading={withdrawing} onClick={() => void withdrawChannel()}>
                撤回本卡补录授权
              </Button>
              {withdrawError && <InlineAlert tone="danger" title={withdrawError} />}
            </section>
          )}
        </div>
      </div>

      <ModalDialog
        open={fpPreviewVisible}
        onOpenChange={setFpPreviewVisible}
        title={fpPreviewTitle}
        maxWidth="760px"
      >
        <div className="rounded-xl bg-slate-50 p-3 text-center">
          {fpPreviewImage && fpPreviewVisible && (
            <img
              key={String(previewUnit)} onLoad={()=>setReady(true)} src={fpPreviewImage}
              alt="高清户型图"
              className="mx-auto max-h-[68vh] max-w-full object-contain"
            />
          )}
        </div>
      </ModalDialog>
    </main>
  );
}

export default FullPublicShareView;
