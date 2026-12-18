import { useEffect, useRef, useState } from "react";

/**
 * 灵感源自 ola 弹簧物理插值算法的轻量级响应式数值平滑过渡 Hook。
 */
export function useSpringNumber(
  targetValue: number | null | undefined,
  options?: { stiffness?: number; damping?: number; precision?: number }
): number {
  const stiffness = options?.stiffness ?? 0.16;
  const damping = options?.damping ?? 0.74;
  const precision = options?.precision ?? 0;

  const roundTo = (val: number): number => {
    if (precision <= 0) return Math.round(val);
    const factor = 10 ** precision;
    return Math.round(val * factor) / factor;
  };

  const initial = Number(targetValue ?? 0);
  const [current, setCurrent] = useState<number>(() => roundTo(Number.isFinite(initial) ? initial : 0));
  const rawRef = useRef<number>(Number.isFinite(initial) ? initial : 0);
  const velocityRef = useRef<number>(0);
  const targetRef = useRef<number>(Number.isFinite(initial) ? initial : 0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const nextTarget = Number(targetValue ?? 0);
    if (!Number.isFinite(nextTarget)) return;
    targetRef.current = nextTarget;

    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion || typeof requestAnimationFrame === "undefined") {
      rawRef.current = nextTarget;
      setCurrent(roundTo(nextTarget));
      return;
    }

    const step = () => {
      const force = (targetRef.current - rawRef.current) * stiffness;
      velocityRef.current = (velocityRef.current + force) * damping;
      rawRef.current = rawRef.current + velocityRef.current;
      const epsilon = precision > 0 ? 10 ** -precision * 0.25 : 0.02;
      const settled =
        Math.abs(targetRef.current - rawRef.current) < epsilon && Math.abs(velocityRef.current) < epsilon;
      if (settled) {
        rawRef.current = targetRef.current;
        velocityRef.current = 0;
        setCurrent(roundTo(targetRef.current));
        rafRef.current = null;
        return;
      }
      setCurrent(roundTo(rawRef.current));
      rafRef.current = requestAnimationFrame(step);
    };

    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(step);
    }

    return () => {
      if (rafRef.current !== null && typeof cancelAnimationFrame !== "undefined") {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetValue, stiffness, damping, precision]);

  return current;
}
