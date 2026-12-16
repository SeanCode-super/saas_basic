/**
 * 天枢 60fps 全局鼠标追光与微光边缘引擎 (Cursor Spotlight & Specular Rim Engine)
 * 单一全局事件委托 + rAF 节流，零组件入侵，自动尊重 prefers-reduced-motion。
 */

const SPOTLIGHT_SELECTOR = [
  ".sb-spotlight",
  ".exec-kpi-card",
  ".exec-panel",
  ".exec-plat-card",
  ".mgmt-ai-panel",
  ".ai-daily-card",
  ".fp-card",
  ".re-kpi-card",
  ".pfp-card",
  ".auth-prism-card",
  ".ad-row"
].join(", ");

const TILT_SELECTOR = ".auth-prism-card, .sb-tilt-3d";

let initialized = false;

export function initLivingSpotlightEngine(): void {
  if (initialized || typeof window === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  if (window.matchMedia?.("(pointer: coarse)").matches) return;

  initialized = true;

  let activeEl: HTMLElement | null = null;
  let pendingEvent: PointerEvent | null = null;
  let rafId = 0;

  function clearEl(el: HTMLElement | null) {
    if (!el) return;
    el.style.setProperty("--spot-o", "0");
    if (el.matches(TILT_SELECTOR)) {
      el.style.setProperty("--tilt-x", "0deg");
      el.style.setProperty("--tilt-y", "0deg");
    }
  }

  function flush() {
    rafId = 0;
    const ev = pendingEvent;
    pendingEvent = null;
    if (!ev) return;

    const target = ev.target instanceof Element ? ev.target.closest<HTMLElement>(SPOTLIGHT_SELECTOR) : null;
    if (activeEl && activeEl !== target) {
      clearEl(activeEl);
    }
    activeEl = target;
    if (!target) return;

    const rect = target.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    target.style.setProperty("--sx", `${x.toFixed(1)}px`);
    target.style.setProperty("--sy", `${y.toFixed(1)}px`);
    target.style.setProperty("--spot-o", "1");

    if (target.matches(TILT_SELECTOR)) {
      const nx = (x / rect.width - 0.5) * 2; // -1..1
      const ny = (y / rect.height - 0.5) * 2;
      target.style.setProperty("--tilt-x", `${(-ny * 2.4).toFixed(2)}deg`);
      target.style.setProperty("--tilt-y", `${(nx * 2.4).toFixed(2)}deg`);
    }
  }

  window.addEventListener(
    "pointermove",
    (ev) => {
      if (ev.pointerType === "touch") return;
      pendingEvent = ev;
      if (!rafId) {
        rafId = window.requestAnimationFrame(flush);
      }
    },
    { passive: true }
  );

  document.addEventListener(
    "pointerleave",
    () => {
      clearEl(activeEl);
      activeEl = null;
    },
    { passive: true }
  );
}
