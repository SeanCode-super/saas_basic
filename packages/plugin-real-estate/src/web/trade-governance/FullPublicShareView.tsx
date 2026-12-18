import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { toast } from "sonner";
import { Button, InlineAlert, Input, ModalDialog, Select, StatusBadge, Textarea } from "@saas-basics/ui";
import {
  askPublicReAdvisor,
  pingPublicShareRadar,
  submitPublicReShareFeedback,
  viewPublicReShare,
  type ReAiPublicAdvisorResult,
  type RePublicShareGuestView
} from "../../api";
import { formatExactMoney } from "../../utils/re-money";
import {
  familyShareNotes,
  summarizeShareReactions,
  type UnitReactionKind
} from "../../../../../shared/real-estate/share-feedback";
import { DataTableShell, SENTINEL_ALL, TD_CLS, TH_CLS, errMsg } from "./_shared";
import "./FullPublicPages.css";

const DEFAULT_ADVISOR_QUESTIONS = [
  "这套房首付和月供大概多少？",
  "几套方案里哪套总价门槛最低？",
  "能帮我约一下周末带家人复看吗？"
];

export function FullPublicShareView() {
  const params = useParams<{ token?: string }>();
  const token = String(params.token || "");

  const [phoneLast4, setPhoneLast4] = useState("");
  const [feedbackScope, setFeedbackScope] = useState("ADVISOR_ONLY");
  const [likedNotes, setLikedNotes] = useState("");
  const [room, setRoom] = useState("");
  const [revisit, setRevisit] = useState(false);
  const [reactions, setReactions] = useState<Record<string, UnitReactionKind>>({});
  const [loading, setLoading] = useState(false);
  const [shareData, setShareData] = useState<RePublicShareGuestView | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  const [aiQuestion, setAiQuestion] = useState("");
  const [aiAsking, setAiAsking] = useState(false);
  const [aiAnswer, setAiAnswer] = useState<ReAiPublicAdvisorResult | null>(null);

  const [fpPreviewVisible, setFpPreviewVisible] = useState(false);
  const [fpPreviewImage, setFpPreviewImage] = useState("");
  const [fpPreviewTitle, setFpPreviewTitle] = useState("");

  const stayTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const staySecondsRef = useRef(0);

  const notes = useMemo(() => familyShareNotes(shareData?.memberFeedbackJson), [shareData]);
  const reactionSummary = useMemo(() => summarizeShareReactions(shareData?.memberFeedbackJson), [shareData]);

  useEffect(() => {
    return () => {
      if (stayTimerRef.current) {
        clearInterval(stayTimerRef.current);
        stayTimerRef.current = null;
      }
    };
  }, []);

  const sendRadar = useCallback(
    (
      eventType: string,
      extra?: { unitId?: number; unitLabel?: string; floorPlanName?: string; staySeconds?: number; detailText?: string },
      overridePhone?: string
    ) => {
      const p4 = (overridePhone ?? phoneLast4).trim();
      if (!token || !p4) return;
      void pingPublicShareRadar(token, {
        phoneLast4: p4,
        eventType,
        ...extra
      }).catch(() => {});
    },
    [token, phoneLast4]
  );

  const openFloorPlanPreview = (row: RePublicShareGuestView["units"][number]) => {
    if (!row.floorPlanImageUrl) return;
    setFpPreviewImage(row.floorPlanImageUrl);
    setFpPreviewTitle(`${row.projectName} · ${row.unitLabel} · ${row.floorPlanName || row.layoutText || "户型图"}`);
    setFpPreviewVisible(true);
    sendRadar("VIEW_FLOOR_PLAN", {
      unitId: row.unitId,
      unitLabel: row.unitLabel,
      floorPlanName: row.floorPlanName || row.layoutText
    });
  };

  const askAdvisor = async (preset?: string) => {
    const q = (preset ?? aiQuestion).trim();
    if (!q) return;
    setAiQuestion(q);
    setAiAsking(true);
    try {
      const res = await askPublicReAdvisor(token, phoneLast4.trim(), q);
      setAiAnswer(res);
      sendRadar("ASK_AI", { detailText: q.slice(0, 80) });
    } catch (e: unknown) {
      toast.error(errMsg(e, "AI 置业顾问暂不可用"));
    } finally {
      setAiAsking(false);
    }
  };

  const toggleReaction = (unitLabel: string, kind: UnitReactionKind, unitId?: number) => {
    setReactions((prev) => {
      const next = { ...prev };
      if (next[unitLabel] === kind) {
        delete next[unitLabel];
      } else {
        next[unitLabel] = kind;
        if (kind === "FAVORITE") {
          sendRadar("FAVORITE_UNIT", { unitId, unitLabel });
        }
      }
      return next;
    });
  };

  const verifyAndLoad = async () => {
    const p4 = phoneLast4.trim();
    if (!p4) {
      toast.warning("请输入受邀人手机尾号4位进行核验");
      return;
    }
    setLoading(true);
    setErrorMsg("");
    try {
      const data = await viewPublicReShare(token, p4);
      setShareData(data);
      setFeedbackScope(data.feedbackScope || "ADVISOR_ONLY");
      const parsedNotes = familyShareNotes(data.memberFeedbackJson);
      const previous = parsedNotes.find((entry) => entry.mine);
      setLikedNotes(previous?.note || "");
      setRoom(previous?.room || "");
      setRevisit(previous?.revisit || false);
      setReactions(previous?.reactions ? { ...previous.reactions } : {});
      const firstUnit = data.units?.[0];
      sendRadar("OPEN_SHARE", { unitId: firstUnit?.unitId, unitLabel: firstUnit?.unitLabel }, p4);
      if (stayTimerRef.current) clearInterval(stayTimerRef.current);
      staySecondsRef.current = 0;
      stayTimerRef.current = setInterval(() => {
        staySecondsRef.current += 25;
        sendRadar(
          "DURATION_PING",
          {
            unitId: firstUnit?.unitId,
            unitLabel: firstUnit?.unitLabel,
            staySeconds: staySecondsRef.current
          },
          p4
        );
      }, 25000);
    } catch (err: unknown) {
      setErrorMsg(errMsg(err, "链接已撤回或核验失败"));
      setShareData(null);
    } finally {
      setLoading(false);
    }
  };

  const submitFeedback = async () => {
    if (!shareData) return;
    if (!likedNotes.trim() && Object.keys(reactions).length === 0) {
      toast.warning("请至少收藏/排除一套房源或填写选房意见");
      return;
    }
    try {
      const updated = await submitPublicReShareFeedback(token, {
        phoneLast4: phoneLast4.trim(),
        feedbackScope,
        memberFeedbackJson: JSON.stringify({
          note: likedNotes.trim(),
          room,
          revisit: feedbackScope === "GROUP" && revisit,
          reactions,
          submittedAt: new Date().toISOString()
        })
      });
      setShareData(updated);
      toast.success("您的选房意见与偏好标记已保存");
    } catch (err: unknown) {
      toast.error(errMsg(err, "提交失败"));
    }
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
          {!shareData ? (
            <div>
              <p className="re-verify-tip">请输入您预留手机号的最后 4 位数字，核验后查看受邀房源清单：</p>
              <div className="re-verify-row">
                <Input
                  value={phoneLast4}
                  onChange={(e) => setPhoneLast4(e.target.value.slice(0, 4))}
                  maxLength={4}
                  placeholder="如：8888"
                  className="w-[180px]"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void verifyAndLoad();
                  }}
                />
                <Button variant="primary" loading={loading} onClick={() => void verifyAndLoad()}>
                  核验查看房源
                </Button>
              </div>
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
                      <th className={TH_CLS}>参考总价（元）</th>
                      <th className={TH_CLS}>我的态度</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shareData.units.map((row) => (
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
                        <td className={TD_CLS}>{formatExactMoney(row.totalPrice)}</td>
                        <td className={TD_CLS}>
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="xs"
                              variant={reactions[row.unitLabel] === "FAVORITE" ? "primary" : "outline"}
                              onClick={() => toggleReaction(row.unitLabel, "FAVORITE", row.unitId)}
                            >
                              {reactions[row.unitLabel] === "FAVORITE" ? "已收藏" : "收藏"}
                            </Button>
                            <Button
                              size="xs"
                              variant={reactions[row.unitLabel] === "EXCLUDE" ? "danger" : "outline"}
                              onClick={() => toggleReaction(row.unitLabel, "EXCLUDE", row.unitId)}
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
                {shareData.units.map((row) => (
                  <div key={row.unitId} className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <strong className="text-sm text-slate-900">
                        {row.projectName} · {row.unitLabel}
                      </strong>
                      <StatusBadge tone="primary">{formatExactMoney(row.totalPrice)}</StatusBadge>
                    </div>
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
                        onClick={() => toggleReaction(row.unitLabel, "FAVORITE", row.unitId)}
                      >
                        {reactions[row.unitLabel] === "FAVORITE" ? "已收藏" : "收藏这套"}
                      </Button>
                      <Button
                        size="xs"
                        variant={reactions[row.unitLabel] === "EXCLUDE" ? "danger" : "outline"}
                        onClick={() => toggleReaction(row.unitLabel, "EXCLUDE", row.unitId)}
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
                          onChange={() => setFeedbackScope(opt.value)}
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {feedbackScope === "GROUP" && (
                  <div className="pl-[108px]">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-700">
                      <input type="checkbox" checked={revisit} onChange={(e) => setRevisit(e.target.checked)} />
                      <span>请顾问在下次复看时确认这个问题</span>
                    </label>
                  </div>
                )}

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

                <div className="pl-[108px]">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={!likedNotes.trim() && Object.keys(reactions).length === 0}
                    onClick={() => void submitFeedback()}
                  >
                    提交收藏与选房意见
                  </Button>
                </div>
              </div>

              {/* 7x24h AI 置业顾问 */}
              <section className="re-guest-ai">
                <h4>7×24h AI 置业顾问（严控幻觉 · 仅据实解答本方案房源）</h4>
                <div className="re-guest-ai__chips">
                  {(aiAnswer?.suggestedQuestions || DEFAULT_ADVISOR_QUESTIONS).map((q) => (
                    <Button key={q} size="xs" variant="outline" onClick={() => void askAdvisor(q)}>
                      {q}
                    </Button>
                  ))}
                </div>
                <div className="re-guest-ai__row">
                  <Input
                    value={aiQuestion}
                    onChange={(e) => setAiQuestion(e.target.value)}
                    placeholder="输入您关心的问题（如：首付月供、总价最低哪套）"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void askAdvisor();
                    }}
                  />
                  <Button variant="primary" size="sm" loading={aiAsking} onClick={() => void askAdvisor()}>
                    咨询 AI 顾问
                  </Button>
                </div>
                {aiAnswer && (
                  <div className="re-guest-ai__reply">
                    <p>{aiAnswer.answer}</p>
                    {aiAnswer.citedFacts?.length ? (
                      <small>核验依据：{aiAnswer.citedFacts.join(" | ")}</small>
                    ) : null}
                  </div>
                )}
              </section>
            </>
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
          {fpPreviewImage && (
            <img
              src={fpPreviewImage}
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
