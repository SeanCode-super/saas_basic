import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Calendar, CheckCircle2, Home, MapPin, Maximize2, Sparkles } from "lucide-react";
import { Button, InlineAlert, Input, ModalDialog } from "@saas-basics/ui";
import {
  getPublicFloorPlan,
  submitPublicFloorPlanInquiry,
  type PublicFloorPlanInquiryResult,
  type PublicFloorPlanView
} from "../../api";
import { useSpringNumber } from "../hooks/useSpringNumber";
import { ReMicroMotionBadge } from "../components/ReMicroMotionBadge";
import { errMsg } from "./_shared";
import "./FullPublicPages.css";

function formatWanRange(min?: number, max?: number) {
  if (!min && !max) return "一房一价";
  const f = (v: number) => (v >= 10000 ? `${(v / 10000).toFixed(1).replace(/\.0$/, "")}万` : `${v}元`);
  if (min && max && Math.abs(min - max) > 1000) return `约 ${f(min)} - ${f(max)}`;
  return `约 ${f(min || max || 0)}`;
}

export function FullPublicFloorPlanView() {
  const params = useParams<{ floorPlanId?: string; token?: string }>();
  const [searchParams] = useSearchParams();

  const floorPlanId = Number(params.floorPlanId || params.token || 0);
  const posterToken = searchParams.get("posterToken") || undefined;

  // A different share can have a different advisor even when the floor plan is identical.
  return <FloorPlanBooking key={`${floorPlanId}/${posterToken || ""}`} floorPlanId={floorPlanId} posterToken={posterToken} />;
}

function FloorPlanBooking({ floorPlanId, posterToken }: { floorPlanId: number; posterToken?: string }) {
  const active = useRef(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [plan, setPlan] = useState<PublicFloorPlanView | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);

  const springStock = useSpringNumber(plan?.availableUnitCount ?? 0, { precision: 0 });
  const springArea = useSpringNumber(plan?.areaSqm ?? 0, { precision: 1 });
  const springEfficiency = useSpringNumber(plan?.efficiencyRate ?? 0, { precision: 1 });

  const [submitting, setSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<PublicFloorPlanInquiryResult | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [mobile, setMobile] = useState("");
  const [visitDate, setVisitDate] = useState("");
  const [remark, setRemark] = useState("");

  const imageUrl = imageFailed ? "" : plan?.imageUrl?.trim();

  useEffect(() => {
    let cancelled = false;
    active.current = true;
    async function load() {
      try {
        if (!Number.isSafeInteger(floorPlanId) || floorPlanId <= 0) throw new Error("户型链接参数无效");
        const result = await getPublicFloorPlan(floorPlanId, posterToken);
        if (!result || Number(result.id) !== floorPlanId) throw new Error("户型资料已变更，请重新获取链接");
        if (!cancelled) setPlan(result);
      } catch (e: unknown) {
        if (!cancelled) setErrorMsg(errMsg(e, "该户型页面暂不可访问"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
      active.current = false;
    };
  }, [floorPlanId, posterToken]);

  const submitInquiry = async () => {
    if (!plan || submitting) return;
    if (!customerName.trim()) {
      toast.warning("请填写您的称呼（如：张先生）");
      return;
    }
    if (!/^1[3-9]\d{9}$/.test(mobile.trim())) {
      toast.warning("请填写正确的 11 位手机号码");
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitPublicFloorPlanInquiry(plan.id, {
        customerName: customerName.trim(),
        mobile: mobile.trim(),
        visitDate: visitDate || undefined,
        remark: remark.trim() || undefined,
        posterToken
      });
      if (!active.current) return;
      if (!res?.submitted) throw new Error(res?.message || "未收到预约确认，请重试");
      setSubmittedResult(res);
      toast.success("预约提交成功！");
    } catch (e: unknown) {
      if (active.current) toast.error(errMsg(e, "预约提交失败，请重试"));
    } finally {
      if (active.current) setSubmitting(false);
    }
  };

  return (
    <main className="pfp-shell">
      <div className="pfp-container">
        {loading && (
          <div className="sb-delayed-loading pfp-card text-center text-sm text-slate-500">正在加载臻选户型信息...</div>
        )}

        {!loading && errorMsg && <InlineAlert tone="danger" title={errorMsg} />}

        {!loading && !errorMsg && plan && (
          <>
            {/* Hero Banner */}
            <header className="pfp-hero">
              <div className="pfp-hero-top">
                <span className="pfp-badge">
                  <Home size={13} />
                  {plan.layoutCode} 臻选户型品鉴
                </span>
                {plan.availableUnitCount > 0 && (
                  <span className="pfp-stock re-tabular">
                    <ReMicroMotionBadge variant="live-dot" />
                    当前在售 {springStock} 套
                  </span>
                )}
              </div>
              <h1>{plan.projectName}</h1>
              <p className="pfp-sub">
                {plan.layoutName} · {[plan.city, plan.district].filter(Boolean).join(" / ")}
              </p>
              <div className="pfp-price-row">
                <span className="pfp-price re-tabular">{formatWanRange(plan.priceMin, plan.priceMax)}</span>
                {plan.address && (
                  <span className="pfp-addr">
                    <MapPin size={13} />
                    {plan.address}
                  </span>
                )}
              </div>

              {/* Embedded Floating Glass Metrics Strip */}
              <div className="pfp-specs">
                <div>
                  <span>居室结构</span>
                  <strong>{plan.roomStructure || "待核实"}</strong>
                </div>
                <div>
                  <span>参考建面</span>
                  <strong className="re-tabular">{plan.areaSqm ? `${springArea}㎡` : "-"}</strong>
                </div>
                <div>
                  <span>采光朝向</span>
                  <strong>{plan.orientation?.trim() || "待核实"}</strong>
                </div>
                <div>
                  <span>参考得房率</span>
                  <strong className="re-tabular">{plan.efficiencyRate ? `${springEfficiency}%` : "-"}</strong>
                </div>
              </div>
            </header>

            {/* High-Res Floor Plan Gallery Card */}
            <section className="pfp-card">
              {imageUrl ? (
                <button type="button" className="pfp-img-box w-full" onClick={() => setZoomOpen(true)}>
                  <img src={imageUrl} alt={plan.layoutName} className="pfp-img" onError={() => setImageFailed(true)} />
                  <span className="pfp-zoom-tip">
                    <Maximize2 size={13} />
                    放大查看户型图
                  </span>
                </button>
              ) : (
                <p className="py-6 text-center text-sm text-slate-500">户型图待核实，可联系接待顾问确认。</p>
              )}

              {plan.highlights && plan.highlights.length > 0 && (
                <div className="pfp-tags">
                  {plan.highlights.map((t) => (
                    <span key={t} className="pfp-tag">
                      <CheckCircle2 size={12} />
                      {t}
                    </span>
                  ))}
                </div>
              )}

              {plan.aiPitchScript && (
                <div className="pfp-pitch">
                  <h3>
                    <Sparkles size={14} style={{ color: "#1677ff" }} />
                    专业顾问 · 户型核心价值解读
                  </h3>
                  <p>{plan.aiPitchScript}</p>
                </div>
              )}
            </section>

            {/* Advisor & Direct Viewing Booking Form */}
            <section className="pfp-card pfp-booking">
              <div className="pfp-advisor-row">
                <div className="pfp-avatar">{(plan.advisorName || "顾").slice(0, 1)}</div>
                <div style={{ flex: 1 }}>
                  <div className="pfp-advisor-name">
                    <strong>{plan.advisorName}</strong>
                    <span className="pfp-verified-pill">{plan.advisorUserId ? "预约顾问" : "案场统一接待"}</span>
                  </div>
                  <p>提交预约后，由接待人员与您确认到访时间和房源报价。</p>
                </div>
              </div>

              {submittedResult ? (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center">
                  <CheckCircle2 className="mx-auto mb-2 h-10 w-10 text-emerald-600" />
                  <div className="text-base font-semibold text-emerald-900">预约已收到</div>
                  <p className="mt-1 text-xs text-emerald-700">{submittedResult.message}</p>
                </div>
              ) : (
                <div className="mt-3.5 space-y-3 text-xs">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block font-medium text-slate-700">
                        您的称呼 <span className="text-rose-500">*</span>
                      </span>
                      <Input
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value.slice(0, 32))}
                        placeholder="如：林先生 / 陈女士"
                        maxLength={32}
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block font-medium text-slate-700">
                        联系电话（用于发送一房一价） <span className="text-rose-500">*</span>
                      </span>
                      <Input
                        value={mobile}
                        onChange={(e) => setMobile(e.target.value.slice(0, 11))}
                        placeholder="请输入 11 位手机号"
                        maxLength={11}
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block font-medium text-slate-700">期望看房日期（选填）</span>
                      <Input
                        type="date"
                        value={visitDate}
                        onChange={(e) => setVisitDate(e.target.value)}
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block font-medium text-slate-700">重点关注问题（选填）</span>
                      <Input
                        value={remark}
                        onChange={(e) => setRemark(e.target.value.slice(0, 120))}
                        placeholder="如：想看低楼层/了解首付20%月供"
                        maxLength={120}
                      />
                    </label>
                  </div>
                  <Button
                    variant="primary"
                    size="lg"
                    className="w-full"
                    loading={submitting}
                    onClick={() => void submitInquiry()}
                  >
                    <Calendar size={15} />
                    预约看房
                  </Button>
                </div>
              )}
            </section>

            <footer className="pfp-disclaimer">{plan.disclaimerText}</footer>
          </>
        )}
      </div>

      <ModalDialog
        open={zoomOpen}
        onOpenChange={setZoomOpen}
        title={plan ? `${plan.projectName} · ${plan.layoutName}` : "高清户型图"}
        maxWidth="920px"
      >
        <div className="rounded-xl bg-slate-50 p-3 text-center">
          {plan && imageUrl && (
            <img
              src={imageUrl}
              alt={plan.layoutName}
              className="mx-auto max-h-[75vh] max-w-full object-contain"
            />
          )}
        </div>
      </ModalDialog>
    </main>
  );
}

export default FullPublicFloorPlanView;
