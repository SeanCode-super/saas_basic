import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { DEFAULT_MAP_ZOOM, defaultMapCenter } from "../../../../../shared/real-estate/map-location";
import { cityViewportCenter } from "../../../../../shared/real-estate/city-viewports";
import "./real-estate-map.css";

export interface BaiduMapPoint {
  id: string;
  lng: number;
  lat: number;
  label: string;
  focus?: boolean;
  poi?: boolean;
  adverse?: boolean;
}

export interface BaiduCamera {
  type: "view" | "bounds" | "zoom";
  center?: { lng: number; lat: number };
  zoom?: number;
  maxZoom?: number;
  amount?: number;
  points?: { lng: number; lat: number }[];
}

export interface ReBaiduBaseMapProps {
  apiKey?: string;
  points: BaiduMapPoint[];
  satellite: boolean;
  picking?: boolean;
  cityMode?: boolean;
  city?: string;
  className?: string;
  onSelect?: (id: string) => void;
  onPick?: (p: { lng: number; lat: number }) => void;
  onPositions?: (p: { id: string; x: number; y: number }[]) => void;
  onState?: (value: "ready" | "error") => void;
  onGesture?: () => void;
  onZoomLevel?: (value: number) => void;
}

export interface ReBaiduBaseMapHandle {
  move: (camera: BaiduCamera) => void;
  retry: () => void;
  sync: () => void;
}

const THEME_TOKENS = {
  paper: "--sb-stage-bg",
  text: "--sb-text-primary",
  edge: "--sb-border-strong",
  primary: "--sb-primary-color",
  ink: "--sb-on-primary",
  adverse: "--sb-danger-color"
} as const;

export const ReBaiduBaseMap = forwardRef<ReBaiduBaseMapHandle, ReBaiduBaseMapProps>(function ReBaiduBaseMap(
  props,
  ref
) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [loadKey, setLoadKey] = useState(0);
  const latestCameraRef = useRef<BaiduCamera | undefined>(undefined);
  const cameraNumberRef = useRef(0);
  const propsRef = useRef(props);
  propsRef.current = props;

  const syncTheme = useCallback(() => {
    const el = frameRef.current;
    if (!el) return;
    const style = getComputedStyle(el);
    const colors: Record<string, string> = {};
    for (const [name, token] of Object.entries(THEME_TOKENS)) {
      const value = style.getPropertyValue(token).trim();
      if (value && CSS.supports("color", value)) colors[name] = value;
    }
    el.contentWindow?.postMessage({ app: "re-baidu-theme", colors }, "*");
  }, []);

  const sync = useCallback(() => {
    const cur = propsRef.current;
    const points = cur.points
      .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
      .map((p) => ({ ...p }));
    const camera = latestCameraRef.current
      ? (JSON.parse(JSON.stringify(latestCameraRef.current)) as BaiduCamera)
      : undefined;
    const center = cur.city ? cityViewportCenter(cur.city, "BD09") : defaultMapCenter("BD09");
    frameRef.current?.contentWindow?.postMessage(
      {
        app: "re-baidu-model",
        model: {
          key: cur.apiKey,
          points,
          satellite: cur.satellite,
          picking: cur.picking,
          cityMode: cur.cityMode,
          center: center ?? { lng: 104, lat: 35 },
          zoom: center ? DEFAULT_MAP_ZOOM : 4,
          camera,
          cameraNumber: cameraNumberRef.current
        }
      },
      "*"
    );
  }, []);

  const frameReady = useCallback(() => {
    syncTheme();
    sync();
  }, [syncTheme, sync]);

  const move = useCallback(
    (camera: BaiduCamera) => {
      latestCameraRef.current = camera;
      cameraNumberRef.current += 1;
      sync();
    },
    [sync]
  );

  const retry = useCallback(() => {
    setLoadKey((k) => k + 1);
  }, []);

  useImperativeHandle(ref, () => ({ move, retry, sync }), [move, retry, sync]);

  useEffect(() => {
    sync();
  }, [props.points, props.satellite, props.picking, props.city, props.cityMode, props.apiKey, sync]);

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      const el = frameRef.current;
      if (!el || event.source !== el.contentWindow || event.origin !== "null" || event.data?.app !== "re-baidu") {
        return;
      }
      const cur = propsRef.current;
      const { type, value } = event.data;
      if (type === "ready") {
        frameReady();
      } else if (type === "selected" && cur.points.some((p) => p.id === value)) {
        cur.onSelect?.(value);
      } else if (type === "picked" && cur.picking && Number.isFinite(value?.lat) && Number.isFinite(value?.lng)) {
        cur.onPick?.(value);
      } else if (type === "positions" && cur.cityMode && Array.isArray(value)) {
        cur.onPositions?.(
          value.filter(
            (p: unknown): p is { id: string; x: number; y: number } =>
              typeof (p as { id?: unknown })?.id === "string" &&
              Number.isFinite((p as { x?: unknown }).x) &&
              Number.isFinite((p as { y?: unknown }).y)
          )
        );
      } else if (type === "map-state" && (value === "ready" || value === "error")) {
        cur.onState?.(value);
      } else if (type === "zoom-level" && Number.isFinite(value)) {
        cur.onZoomLevel?.(value);
      } else if (type === "gesture") {
        cur.onGesture?.();
      }
    };

    window.addEventListener("message", receive);
    const themeObserver = new MutationObserver(syncTheme);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-preset", "data-surface", "style"]
    });
    return () => {
      themeObserver.disconnect();
      window.removeEventListener("message", receive);
    };
  }, [frameReady, syncTheme]);

  return (
    <iframe
      key={`${props.apiKey ?? ""}/${loadKey}`}
      ref={frameRef}
      title="百度楼盘位置图"
      className={props.className ? `re-baidu-frame ${props.className}` : "re-baidu-frame"}
      src="/maps/baidu.html"
      sandbox="allow-scripts"
      referrerPolicy="origin"
      onLoad={frameReady}
    />
  );
});

export default ReBaiduBaseMap;
