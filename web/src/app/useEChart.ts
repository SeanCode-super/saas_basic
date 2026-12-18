import { useCallback, useEffect, useRef, useState } from "react";
import * as echarts from "echarts";
import type { ECharts, EChartsOption } from "echarts";
import { useThemeStore } from "@/stores/theme";

export function useEChart(option: EChartsOption | null) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const chartRef = useRef<ECharts | null>(null);
  const optionRef = useRef<EChartsOption | null>(option);
  optionRef.current = option;
  const isDark = useThemeStore((s) => s.isDark);

  const containerRef = useCallback((el: HTMLDivElement | null) => {
    setContainer(el);
  }, []);

  useEffect(() => {
    if (!container) return;

    const instance = echarts.init(container, isDark ? "dark" : undefined, { renderer: "canvas" });
    chartRef.current = instance;

    if (optionRef.current) {
      instance.setOption(
        {
          backgroundColor: "transparent",
          ...optionRef.current
        },
        { notMerge: true }
      );
    }

    const observer = new ResizeObserver(() => {
      instance.resize();
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
      instance.dispose();
      chartRef.current = null;
    };
  }, [container, isDark]);

  useEffect(() => {
    if (!chartRef.current || !option) return;
    chartRef.current.setOption(
      {
        backgroundColor: "transparent",
        ...option
      },
      { notMerge: true }
    );
  }, [option, isDark, container]);

  return containerRef;
}
