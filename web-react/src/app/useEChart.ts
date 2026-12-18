import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import type { ECharts, EChartsOption } from "echarts";
import { useThemeStore } from "@/stores/theme";

export function useEChart(option: EChartsOption | null) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<ECharts | null>(null);
  const isDark = useThemeStore((s) => s.isDark);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const instance = echarts.init(el, isDark ? "dark" : undefined, { renderer: "canvas" });
    chartRef.current = instance;

    const observer = new ResizeObserver(() => {
      instance.resize();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      instance.dispose();
      chartRef.current = null;
    };
  }, [isDark]);

  useEffect(() => {
    if (!chartRef.current || !option) return;
    chartRef.current.setOption(
      {
        backgroundColor: "transparent",
        ...option
      },
      { notMerge: true }
    );
  }, [option, isDark]);

  return containerRef;
}
