import { onBeforeUnmount, ref, watch, type Ref } from "vue";

/**
 * 灵感源自 ola 弹簧物理插值算法的轻量级响应式数值平滑过渡 Composable。
 * 适用于经营大屏 GMV、回款总额、目标达成率与 C 端价格/面积数字的顺滑过渡，自动尊重 prefers-reduced-motion。
 */
export function useSpringNumber(
  source: () => number | null | undefined,
  options?: { stiffness?: number; damping?: number; precision?: number }
): Ref<number> {
  const stiffness = options?.stiffness ?? 0.16;
  const damping = options?.damping ?? 0.74;
  const precision = options?.precision ?? 0;

  const initialVal = Number(source() || 0);
  const current = ref<number>(roundTo(initialVal));
  let rawCurrent = initialVal;
  let velocity = 0;
  let target = initialVal;
  let rafId: number | null = null;

  const reducedMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function roundTo(val: number): number {
    if (precision <= 0) return Math.round(val);
    const factor = 10 ** precision;
    return Math.round(val * factor) / factor;
  }

  function step() {
    const force = (target - rawCurrent) * stiffness;
    velocity = (velocity + force) * damping;
    rawCurrent = rawCurrent + velocity;
    const epsilon = precision > 0 ? 10 ** -precision * 0.25 : 0.02;
    const settled = Math.abs(target - rawCurrent) < epsilon && Math.abs(velocity) < epsilon;
    if (settled) {
      rawCurrent = target;
      current.value = roundTo(target);
      velocity = 0;
      rafId = null;
      return;
    }
    current.value = roundTo(rawCurrent);
    rafId = requestAnimationFrame(step);
  }

  watch(
    source,
    (val) => {
      const nextTarget = Number(val ?? 0);
      if (!Number.isFinite(nextTarget)) return;
      target = nextTarget;
      if (reducedMotion || typeof requestAnimationFrame === "undefined") {
        rawCurrent = target;
        current.value = roundTo(target);
        return;
      }
      if (rafId === null) {
        rafId = requestAnimationFrame(step);
      }
    },
    { immediate: true }
  );

  onBeforeUnmount(() => {
    if (rafId !== null && typeof cancelAnimationFrame !== "undefined") {
      cancelAnimationFrame(rafId);
    }
  });

  return current;
}
