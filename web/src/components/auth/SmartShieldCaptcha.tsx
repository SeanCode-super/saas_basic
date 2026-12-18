import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from "react";
import { RotateCw, X } from "lucide-react";
import {
  fetchSmartCaptchaChallenge,
  solveSmartCaptchaPow,
  verifySmartCaptcha,
  type SmartCaptchaChallenge
} from "@saas-basics/core-sdk/api/auth";
import "./SmartShieldCaptcha.css";

export interface CaptchaTicket {
  captchaId: string;
  passToken: string;
}

export interface SmartShieldCaptchaHandle {
  ensureVerified: () => Promise<CaptchaTicket | null>;
  resetShield: (escalateToSlider?: boolean) => void;
}

export interface SmartShieldCaptchaProps {
  dark?: boolean;
  modeHint?: string;
  autoVerify?: boolean;
  onVerified?: (ticket: CaptchaTicket) => void;
  onReset?: () => void;
}

const PUZZLE_VIEW_WIDTH = 312;
const PIECE_STRIP_WIDTH = 60;
const MAX_SLIDE_PX = PUZZLE_VIEW_WIDTH - PIECE_STRIP_WIDTH;
const AUTO_REFRESH_INTERVAL_MS = 240_000;

type ShieldStatus = "idle" | "checking" | "slider_ready" | "slider" | "verified" | "error";

function getAxiosCode(error: unknown): string {
  if (error && typeof error === "object") {
    const code = (error as { response?: { data?: { code?: unknown } } }).response?.data?.code;
    if (typeof code === "string") return code;
  }
  return "";
}

export const SmartShieldCaptcha = forwardRef<SmartShieldCaptchaHandle, SmartShieldCaptchaProps>(
  function SmartShieldCaptcha(
    { dark = false, modeHint = "SMART", autoVerify = true, onVerified, onReset },
    ref
  ) {
    const [status, setStatus] = useState<ShieldStatus>("idle");
    const [statusText, setStatusText] = useState("正在初始化安全护盾...");
    const [sliderOpen, setSliderOpen] = useState(false);
    const [sliderChallenge, setSliderChallenge] = useState<SmartCaptchaChallenge | null>(null);
    const [slideX, setSlideX] = useState(0);
    const [dragging, setDragging] = useState(false);
    const [shaking, setShaking] = useState(false);
    const [passed, setPassed] = useState(false);
    const [verifying, setVerifying] = useState(false);
    const [hint, setHint] = useState("向右拖动滑块完成拼图验证");

    const statusRef = useRef<ShieldStatus>("idle");
    const verifiedTicketRef = useRef<CaptchaTicket | null>(null);
    const sliderChallengeRef = useRef<SmartCaptchaChallenge | null>(null);
    const trackRef = useRef<HTMLDivElement | null>(null);
    const dragMaxTrackPxRef = useRef(MAX_SLIDE_PX);
    const draggingRef = useRef(false);
    const startClientXRef = useRef(0);
    const startTimeRef = useRef(0);
    const trailCountRef = useRef(0);
    const currentSlideXRef = useRef(0);
    const pendingResolveRef = useRef<((ticket: CaptchaTicket | null) => void) | null>(null);
    const refreshTimerRef = useRef<number | null>(null);
    const sliderTimerRef = useRef<number | null>(null);
    const inFlightAutoRef = useRef<Promise<CaptchaTicket | null> | null>(null);

    const onVerifiedRef = useRef(onVerified);
    const onResetRef = useRef(onReset);
    onVerifiedRef.current = onVerified;
    onResetRef.current = onReset;

    const updateStatus = useCallback((next: ShieldStatus, text: string) => {
      statusRef.current = next;
      setStatus(next);
      setStatusText(text);
    }, []);

    const clearRefreshTimer = useCallback(() => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    }, []);

    const resolvePending = useCallback((ticket: CaptchaTicket | null) => {
      const waiter = pendingResolveRef.current;
      pendingResolveRef.current = null;
      if (waiter) waiter(ticket);
    }, []);

    const syncTrackMetrics = useCallback(() => {
      const el = trackRef.current;
      if (el && el.clientWidth > 56) {
        dragMaxTrackPxRef.current = el.clientWidth - 48;
      } else {
        dragMaxTrackPxRef.current = MAX_SLIDE_PX;
      }
    }, []);

    const resetSliderState = useCallback(() => {
      currentSlideXRef.current = 0;
      draggingRef.current = false;
      startClientXRef.current = 0;
      startTimeRef.current = 0;
      trailCountRef.current = 0;
      setSlideX(0);
      setDragging(false);
      setShaking(false);
      setPassed(false);
      setVerifying(false);
      setHint("向右拖动滑块完成拼图验证");
    }, []);

    const scheduleAutoRefreshRef = useRef<() => void>(() => {});

    const autoCheckOnLoad = useCallback(async (): Promise<CaptchaTicket | null> => {
      if (inFlightAutoRef.current) {
        return inFlightAutoRef.current;
      }
      const run = async (): Promise<CaptchaTicket | null> => {
        if (modeHint === "SLIDER") {
          updateStatus("slider_ready", "请点击或登录完成滑动拼图核验");
          return null;
        }

        updateStatus("checking", "正在自动检测安全环境...");
        try {
          const startMs = Date.now();
          const challenge = await fetchSmartCaptchaChallenge("AUTO");
          if (challenge.challengeType === "SLIDER") {
            sliderChallengeRef.current = challenge;
            setSliderChallenge(challenge);
            resetSliderState();
            updateStatus("slider_ready", "检测到异常尝试，请完成拼图验证");
            return null;
          }

          const [nonce] = await Promise.all([
            solveSmartCaptchaPow(challenge.powSalt || "", challenge.powDifficulty || 3),
            new Promise((resolve) => setTimeout(resolve, 260))
          ]);

          const res = await verifySmartCaptcha({
            captchaId: challenge.captchaId,
            nonce,
            durationMs: Math.max(120, Date.now() - startMs),
            trailCount: 2
          });
          const ticket: CaptchaTicket = {
            captchaId: challenge.captchaId,
            passToken: res.passToken
          };
          verifiedTicketRef.current = ticket;
          updateStatus("verified", "安全环境自动核验通过");
          onVerifiedRef.current?.(ticket);
          scheduleAutoRefreshRef.current();
          return ticket;
        } catch (error: unknown) {
          if (getAxiosCode(error) === "AUTH_CAPTCHA_UPGRADE_SLIDER") {
            updateStatus("slider_ready", "请点击完成滑动拼图验证");
            return null;
          }
          updateStatus("error", "安全环境检测失败，点击重试");
          return null;
        }
      };

      const p = run().finally(() => {
        inFlightAutoRef.current = null;
      });
      inFlightAutoRef.current = p;
      return p;
    }, [modeHint, resetSliderState, updateStatus]);

    scheduleAutoRefreshRef.current = () => {
      clearRefreshTimer();
      if (!autoVerify) return;
      refreshTimerRef.current = window.setTimeout(() => {
        if (statusRef.current === "verified") {
          verifiedTicketRef.current = null;
          onResetRef.current?.();
          void autoCheckOnLoad();
        }
      }, AUTO_REFRESH_INTERVAL_MS);
    };

    const loadSliderChallenge = useCallback(async () => {
      resetSliderState();
      updateStatus("slider", "请完成滑动拼图核验");
      setSliderOpen(true);
      try {
        const challenge = await fetchSmartCaptchaChallenge("SLIDER");
        sliderChallengeRef.current = challenge;
        setSliderChallenge(challenge);
        window.requestAnimationFrame(syncTrackMetrics);
      } catch {
        updateStatus("error", "安全挑战加载失败，点击重试");
        setSliderOpen(false);
        resolvePending(null);
      }
    }, [resetSliderState, resolvePending, syncTrackMetrics, updateStatus]);

    const openPrefetchedSlider = useCallback((): Promise<CaptchaTicket | null> => {
      resetSliderState();
      updateStatus("slider", "请完成滑动拼图核验");
      setSliderOpen(true);
      window.requestAnimationFrame(syncTrackMetrics);
      return new Promise<CaptchaTicket | null>((resolve) => {
        resolvePending(null);
        pendingResolveRef.current = resolve;
      });
    }, [resetSliderState, resolvePending, syncTrackMetrics, updateStatus]);

    const openAndWaitSlider = useCallback((): Promise<CaptchaTicket | null> => {
      void loadSliderChallenge();
      return new Promise<CaptchaTicket | null>((resolve) => {
        resolvePending(null);
        pendingResolveRef.current = resolve;
      });
    }, [loadSliderChallenge, resolvePending]);

    const runVerificationFlow = useCallback(
      async (forceSlider = false): Promise<CaptchaTicket | null> => {
        if (statusRef.current === "checking") {
          return inFlightAutoRef.current;
        }
        const preferSlider = forceSlider || modeHint === "SLIDER";
        if (preferSlider) {
          return openAndWaitSlider();
        }

        updateStatus("checking", "正在进行智能环境核验...");
        try {
          const startMs = Date.now();
          const challenge = await fetchSmartCaptchaChallenge("AUTO");
          if (challenge.challengeType === "SLIDER") {
            sliderChallengeRef.current = challenge;
            setSliderChallenge(challenge);
            resetSliderState();
            updateStatus("slider", "请完成滑动拼图核验");
            setSliderOpen(true);
            window.requestAnimationFrame(syncTrackMetrics);
            return await new Promise<CaptchaTicket | null>((resolve) => {
              pendingResolveRef.current = resolve;
            });
          }

          const [nonce] = await Promise.all([
            solveSmartCaptchaPow(challenge.powSalt || "", challenge.powDifficulty || 3),
            new Promise((resolve) => setTimeout(resolve, 220))
          ]);

          const res = await verifySmartCaptcha({
            captchaId: challenge.captchaId,
            nonce,
            durationMs: Math.max(120, Date.now() - startMs),
            trailCount: 2
          });
          const ticket: CaptchaTicket = {
            captchaId: challenge.captchaId,
            passToken: res.passToken
          };
          verifiedTicketRef.current = ticket;
          updateStatus("verified", "安全环境自动核验通过");
          onVerifiedRef.current?.(ticket);
          scheduleAutoRefreshRef.current();
          return ticket;
        } catch (error: unknown) {
          if (getAxiosCode(error) === "AUTH_CAPTCHA_UPGRADE_SLIDER") {
            return openAndWaitSlider();
          }
          updateStatus("error", "核验未通过，请点击重试");
          return null;
        }
      },
      [modeHint, openAndWaitSlider, resetSliderState, syncTrackMetrics, updateStatus]
    );

    const handleSliderPointerMove = useCallback((event: PointerEvent) => {
      if (!draggingRef.current) return;
      const maxPx = dragMaxTrackPxRef.current;
      const deltaTrack = Math.max(0, Math.min(maxPx, event.clientX - startClientXRef.current));
      const nextX = Math.round((deltaTrack / Math.max(1, maxPx)) * MAX_SLIDE_PX);
      currentSlideXRef.current = nextX;
      trailCountRef.current += 1;
      setSlideX(nextX);
    }, []);

    const handleSliderPointerUpRef = useRef<() => void>(() => {});
    const handleSliderPointerUp = useCallback(() => {
      handleSliderPointerUpRef.current();
    }, []);

    handleSliderPointerUpRef.current = async () => {
      window.removeEventListener("pointermove", handleSliderPointerMove);
      window.removeEventListener("pointerup", handleSliderPointerUp);
      window.removeEventListener("pointercancel", handleSliderPointerUp);

      const challenge = sliderChallengeRef.current;
      if (!draggingRef.current || !challenge) return;
      draggingRef.current = false;
      setDragging(false);

      if (currentSlideXRef.current < 8) {
        currentSlideXRef.current = 0;
        setSlideX(0);
        return;
      }

      setVerifying(true);
      setHint("正在校验拼图轨迹...");
      const durationMs = Math.max(100, Date.now() - startTimeRef.current);

      try {
        const res = await verifySmartCaptcha({
          captchaId: challenge.captchaId,
          slideX: currentSlideXRef.current,
          durationMs,
          trailCount: Math.max(2, trailCountRef.current)
        });
        setPassed(true);
        setVerifying(false);
        setHint("安全核验通过");
        const ticket: CaptchaTicket = {
          captchaId: challenge.captchaId,
          passToken: res.passToken
        };
        verifiedTicketRef.current = ticket;
        updateStatus("verified", "滑动拼图核验已通过");
        onVerifiedRef.current?.(ticket);
        scheduleAutoRefreshRef.current();

        if (sliderTimerRef.current !== null) window.clearTimeout(sliderTimerRef.current);
        sliderTimerRef.current = window.setTimeout(() => {
          sliderTimerRef.current = null;
          setSliderOpen(false);
          resolvePending(ticket);
        }, 240);
      } catch {
        setVerifying(false);
        setShaking(true);
        setHint("拼图未对齐，已刷新图案");
        if (sliderTimerRef.current !== null) window.clearTimeout(sliderTimerRef.current);
        sliderTimerRef.current = window.setTimeout(() => {
          sliderTimerRef.current = null;
          setShaking(false);
          void loadSliderChallenge();
        }, 460);
      }
    };

    const handleSliderPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      if (verifying || passed || !sliderChallengeRef.current) return;
      syncTrackMetrics();
      draggingRef.current = true;
      startClientXRef.current = event.clientX;
      startTimeRef.current = Date.now();
      trailCountRef.current = 1;
      setDragging(true);
      setShaking(false);
      window.addEventListener("pointermove", handleSliderPointerMove);
      window.addEventListener("pointerup", handleSliderPointerUp);
      window.addEventListener("pointercancel", handleSliderPointerUp);
    };

    const handleBarClick = () => {
      if (statusRef.current === "verified" || statusRef.current === "checking") return;
      if (statusRef.current === "slider_ready") {
        if (sliderChallengeRef.current) {
          void openPrefetchedSlider();
        } else {
          void openAndWaitSlider();
        }
        return;
      }
      if (statusRef.current === "slider") {
        setSliderOpen(true);
        return;
      }
      void runVerificationFlow(false);
    };

    const closeSliderModal = () => {
      setSliderOpen(false);
      if (statusRef.current !== "verified") {
        updateStatus("slider_ready", "请点击或登录完成拼图验证");
      }
      resolvePending(null);
    };

    useImperativeHandle(
      ref,
      () => ({
        async ensureVerified() {
          if (verifiedTicketRef.current) return verifiedTicketRef.current;
          if (inFlightAutoRef.current) {
            const settled = await inFlightAutoRef.current;
            if (settled) return settled;
          }
          if (statusRef.current === "slider_ready") {
            if (sliderChallengeRef.current) return openPrefetchedSlider();
            return openAndWaitSlider();
          }
          return runVerificationFlow(false);
        },
        resetShield(escalateToSlider = false) {
          clearRefreshTimer();
          verifiedTicketRef.current = null;
          sliderChallengeRef.current = null;
          setSliderChallenge(null);
          setSliderOpen(false);
          resetSliderState();
          onResetRef.current?.();
          if (escalateToSlider) {
            updateStatus("slider_ready", "密码校验未通过，请拖动拼图继续");
          } else {
            void autoCheckOnLoad();
          }
        }
      }),
      [
        autoCheckOnLoad,
        clearRefreshTimer,
        openAndWaitSlider,
        openPrefetchedSlider,
        resetSliderState,
        runVerificationFlow,
        updateStatus
      ]
    );

    useEffect(() => {
      if (autoVerify) {
        void autoCheckOnLoad();
      }
      return () => {
        clearRefreshTimer();
        if (sliderTimerRef.current !== null) {
          window.clearTimeout(sliderTimerRef.current);
          sliderTimerRef.current = null;
        }
        window.removeEventListener("pointermove", handleSliderPointerMove);
        window.removeEventListener("pointerup", handleSliderPointerUp);
        window.removeEventListener("pointercancel", handleSliderPointerUp);
        resolvePending(null);
      };
    }, [autoVerify, autoCheckOnLoad, clearRefreshTimer, handleSliderPointerMove, handleSliderPointerUp, resolvePending]);

    const ratio = slideX / MAX_SLIDE_PX;
    const pieceLeftPercent = `${(slideX / PUZZLE_VIEW_WIDTH) * 100}%`;
    const thumbLeftPx = `${2 + Math.round(ratio * dragMaxTrackPxRef.current)}px`;
    const trackFillWidthPx = `${Math.round(ratio * dragMaxTrackPxRef.current) + 46}px`;

    return (
      <div className={`smart-shield${dark ? " is-dark" : ""}`}>
        <button type="button" className={`shield-bar state--${status}`} onClick={handleBarClick}>
          <span className="shield-indicator" aria-hidden="true">
            {status === "checking" ? (
              <span className="shield-spinner" />
            ) : status === "verified" ? (
              <svg viewBox="0 0 20 20" fill="none" className="shield-check">
                <path
                  d="M4.5 10.5L8.5 14.5L15.8 6.5"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              <svg viewBox="0 0 20 20" fill="none" className="shield-emblem">
                <path
                  d="M10 2.5L4 5.2V9.8C4 13.7 6.5 16.9 10 18C13.5 16.9 16 13.7 16 9.8V5.2L10 2.5Z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <circle cx="10" cy="10" r="2" fill="currentColor" />
              </svg>
            )}
          </span>
          <span className="shield-label">{statusText}</span>
          <span className="shield-brand">天枢智盾</span>
        </button>

        {sliderOpen && (
          <div className="slider-overlay" role="dialog" aria-label="安全滑动拼图验证">
            <div className={`slider-card${shaking ? " is-shaking" : ""}`}>
              <header className="slider-header">
                <span className="slider-title">拖动滑块完成安全拼图</span>
                <div className="slider-actions">
                  <button
                    type="button"
                    className="slider-icon-btn"
                    title="换一张拼图"
                    onClick={() => void loadSliderChallenge()}
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" className="slider-icon-btn" title="关闭" onClick={closeSliderModal}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </header>

              <div className="puzzle-stage">
                {sliderChallenge?.backgroundImageDataUrl && (
                  <img
                    src={sliderChallenge.backgroundImageDataUrl}
                    alt="安全拼图背景"
                    className="puzzle-bg"
                    draggable={false}
                  />
                )}
                {sliderChallenge?.pieceImageDataUrl && (
                  <img
                    src={sliderChallenge.pieceImageDataUrl}
                    alt="拼图滑块"
                    className="puzzle-piece"
                    style={{ left: pieceLeftPercent }}
                    draggable={false}
                  />
                )}
                {!sliderChallenge?.backgroundImageDataUrl && (
                  <div className="puzzle-loading">正在生成拼图...</div>
                )}
                {passed && <div className="puzzle-pass-banner">✓ 安全核验通过</div>}
              </div>

              <div ref={trackRef} className={`slider-track${passed ? " is-passed" : ""}`}>
                <div className="slider-fill" style={{ width: trackFillWidthPx }} />
                {slideX < 18 && !passed && <span className="track-hint">{hint}</span>}
                <button
                  type="button"
                  className={`slider-thumb${dragging ? " is-dragging" : ""}${passed ? " is-passed" : ""}`}
                  style={{ left: thumbLeftPx }}
                  aria-label="拖动拼图滑块"
                  onPointerDown={handleSliderPointerDown}
                >
                  {passed ? (
                    <svg viewBox="0 0 20 20" fill="none">
                      <path
                        d="M5 10.5L8.5 14L15.5 6.5"
                        stroke="currentColor"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 20 20" fill="none">
                      <path
                        d="M7.5 5.5L12 10L7.5 14.5M12 5.5L16.5 10L12 14.5"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);
