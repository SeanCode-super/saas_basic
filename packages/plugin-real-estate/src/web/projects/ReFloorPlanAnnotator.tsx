import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { toast } from "sonner";
import {
  Circle as CircleIcon,
  Download,
  Hand,
  MoveUpRight,
  PenTool,
  Tag as TagIcon,
  Trash2,
  Undo2
} from "lucide-react";
import { Button, Input } from "@saas-basics/ui";

type ToolMode = "pen" | "arrow" | "circle" | "select";

type AnnotationShape =
  | { id: number; kind: "pen"; color: string; points: Array<{ x: number; y: number }> }
  | { id: number; kind: "arrow"; color: string; x1: number; y1: number; x2: number; y2: number }
  | { id: number; kind: "circle"; color: string; cx: number; cy: number; rx: number; ry: number }
  | { id: number; kind: "sticker"; color: string; x: number; y: number; text: string };

export interface ReFloorPlanAnnotatorProps {
  imageUrl: string;
  title: string;
  highlights?: string[];
}

const PALETTE = [
  { color: "#ef4444", label: "重点标红" },
  { color: "#1677ff", label: "动线蓝" },
  { color: "#059669", label: "采光通透绿" },
  { color: "#d97706", label: "赠送空间金" }
];

const PRESET_TAGS = ["南北通透", "主卧独立套房", "宽景阳台", "动静分区", "U型明厨"];
const STAGE_HEIGHT = 440;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function measureSticker(ctx: CanvasRenderingContext2D, text: string) {
  ctx.save();
  ctx.font = "700 13px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  const tw = ctx.measureText(text).width;
  ctx.restore();
  return { width: tw + 16, height: 28 };
}

function hitTestShape(ctx: CanvasRenderingContext2D, shape: AnnotationShape, x: number, y: number): boolean {
  if (shape.kind === "sticker") {
    const { width, height } = measureSticker(ctx, shape.text);
    return x >= shape.x && x <= shape.x + width && y >= shape.y && y <= shape.y + height;
  }
  if (shape.kind === "circle") {
    const nx = (x - shape.cx) / Math.max(10, shape.rx + 8);
    const ny = (y - shape.cy) / Math.max(10, shape.ry + 8);
    return nx * nx + ny * ny <= 1.2;
  }
  if (shape.kind === "arrow") {
    const minX = Math.min(shape.x1, shape.x2) - 10;
    const maxX = Math.max(shape.x1, shape.x2) + 10;
    const minY = Math.min(shape.y1, shape.y2) - 10;
    const maxY = Math.max(shape.y1, shape.y2) + 10;
    if (x < minX || x > maxX || y < minY || y > maxY) return false;
    const dx = shape.x2 - shape.x1;
    const dy = shape.y2 - shape.y1;
    const lenSq = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - shape.x1) * dx + (y - shape.y1) * dy) / lenSq));
    const px = shape.x1 + t * dx;
    const py = shape.y1 + t * dy;
    return Math.hypot(x - px, y - py) <= 12;
  }
  if (shape.kind === "pen") {
    for (const pt of shape.points) {
      if (Math.hypot(pt.x - x, pt.y - y) <= 12) return true;
    }
  }
  return false;
}

function translateShape(shape: AnnotationShape, dx: number, dy: number): AnnotationShape {
  if (shape.kind === "sticker") return { ...shape, x: shape.x + dx, y: shape.y + dy };
  if (shape.kind === "circle") return { ...shape, cx: shape.cx + dx, cy: shape.cy + dy };
  if (shape.kind === "arrow") {
    return { ...shape, x1: shape.x1 + dx, y1: shape.y1 + dy, x2: shape.x2 + dx, y2: shape.y2 + dy };
  }
  return { ...shape, points: shape.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
}

function renderScene(
  ctx: CanvasRenderingContext2D,
  stageW: number,
  stageH: number,
  bgImage: HTMLImageElement | null,
  shapes: AnnotationShape[]
) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, stageW, stageH);

  if (bgImage && bgImage.complete && bgImage.naturalWidth > 0) {
    const pad = 16;
    const availW = stageW - pad * 2;
    const availH = stageH - pad * 2;
    const natW = bgImage.naturalWidth || 800;
    const natH = bgImage.naturalHeight || 600;
    const scale = Math.min(availW / natW, availH / natH);
    const drawW = natW * scale;
    const drawH = natH * scale;
    ctx.drawImage(bgImage, (stageW - drawW) / 2, (stageH - drawH) / 2, drawW, drawH);
  }

  for (const shape of shapes) {
    ctx.save();
    if (shape.kind === "pen" && shape.points.length > 0) {
      ctx.strokeStyle = shape.color;
      ctx.lineWidth = 3.5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(shape.points[0].x, shape.points[0].y);
      for (let i = 1; i < shape.points.length; i++) {
        ctx.lineTo(shape.points[i].x, shape.points[i].y);
      }
      ctx.stroke();
    } else if (shape.kind === "arrow") {
      const { x1, y1, x2, y2, color } = shape;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = 12;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    } else if (shape.kind === "circle") {
      ctx.strokeStyle = shape.color;
      ctx.fillStyle = `${shape.color}1c`;
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.ellipse(shape.cx, shape.cy, Math.max(4, shape.rx), Math.max(4, shape.ry), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (shape.kind === "sticker") {
      const { width, height } = measureSticker(ctx, shape.text);
      ctx.shadowColor = "rgba(15, 23, 42, 0.22)";
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = shape.color;
      drawRoundedRect(ctx, shape.x, shape.y, width, height, 6);
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 13px 'PingFang SC', 'Microsoft YaHei', sans-serif";
      ctx.textBaseline = "middle";
      ctx.fillText(shape.text, shape.x + 8, shape.y + height / 2);
    }
    ctx.restore();
  }
}

export function ReFloorPlanAnnotator({ imageUrl, title, highlights }: ReFloorPlanAnnotatorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const nextIdRef = useRef(1);

  const [stageWidth, setStageWidth] = useState(620);
  const [activeTool, setActiveTool] = useState<ToolMode>("pen");
  const [activeColor, setActiveColor] = useState("#ef4444");
  const [customTagText, setCustomTagText] = useState("");
  const [shapes, setShapes] = useState<AnnotationShape[]>([]);

  const interactionRef = useRef<{
    mode: "draw" | "drag";
    shapeId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
  } | null>(null);

  const shapesRef = useRef(shapes);
  shapesRef.current = shapes;

  const stickerChoices = useMemo(
    () =>
      [...(highlights || []).slice(0, 3), ...PRESET_TAGS]
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .slice(0, 6),
    [highlights]
  );

  const redraw = useCallback(
    (overrideShapes?: AnnotationShape[]) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(stageWidth * dpr);
      const targetH = Math.round(STAGE_HEIGHT * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      renderScene(ctx, stageWidth, STAGE_HEIGHT, bgImgRef.current, overrideShapes ?? shapesRef.current);
      ctx.restore();
    },
    [stageWidth]
  );

  // Observe container width
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const syncWidth = () => {
      const w = Math.max(360, Math.floor(el.clientWidth || 620));
      setStageWidth((prev) => (Math.abs(prev - w) > 8 ? w : prev));
    };
    syncWidth();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(syncWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Load background floor plan image when imageUrl changes
  useEffect(() => {
    let active = true;
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (!active) return;
      bgImgRef.current = img;
      redraw();
    };
    img.onerror = () => {
      if (!active) return;
      bgImgRef.current = null;
      redraw();
    };
    img.src = imageUrl || "/floor-plans/layout-3r2h2b.svg";
    setShapes([]);
    return () => {
      active = false;
    };
  }, [imageUrl, redraw]);

  useEffect(() => {
    redraw(shapes);
  }, [shapes, stageWidth, redraw]);

  const getPointerPos = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const pos = getPointerPos(e);

    if (activeTool === "select") {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const cur = shapesRef.current;
      for (let i = cur.length - 1; i >= 0; i--) {
        if (hitTestShape(ctx, cur[i], pos.x, pos.y)) {
          interactionRef.current = {
            mode: "drag",
            shapeId: cur[i].id,
            startX: pos.x,
            startY: pos.y,
            lastX: pos.x,
            lastY: pos.y
          };
          return;
        }
      }
      return;
    }

    const id = nextIdRef.current++;
    let newShape: AnnotationShape;
    if (activeTool === "pen") {
      newShape = { id, kind: "pen", color: activeColor, points: [pos, pos] };
    } else if (activeTool === "arrow") {
      newShape = { id, kind: "arrow", color: activeColor, x1: pos.x, y1: pos.y, x2: pos.x + 2, y2: pos.y + 2 };
    } else {
      newShape = { id, kind: "circle", color: activeColor, cx: pos.x, cy: pos.y, rx: 4, ry: 4 };
    }
    interactionRef.current = {
      mode: "draw",
      shapeId: id,
      startX: pos.x,
      startY: pos.y,
      lastX: pos.x,
      lastY: pos.y
    };
    setShapes((prev) => [...prev, newShape]);
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const inter = interactionRef.current;
    if (!inter) return;
    const pos = getPointerPos(e);

    if (inter.mode === "drag") {
      const dx = pos.x - inter.lastX;
      const dy = pos.y - inter.lastY;
      inter.lastX = pos.x;
      inter.lastY = pos.y;
      setShapes((prev) => prev.map((s) => (s.id === inter.shapeId ? translateShape(s, dx, dy) : s)));
      return;
    }

    setShapes((prev) =>
      prev.map((s) => {
        if (s.id !== inter.shapeId) return s;
        if (s.kind === "pen") return { ...s, points: [...s.points, pos] };
        if (s.kind === "arrow") return { ...s, x2: pos.x, y2: pos.y };
        if (s.kind === "circle") {
          return {
            ...s,
            cx: (inter.startX + pos.x) / 2,
            cy: (inter.startY + pos.y) / 2,
            rx: Math.max(6, Math.abs(pos.x - inter.startX) / 2),
            ry: Math.max(6, Math.abs(pos.y - inter.startY) / 2)
          };
        }
        return s;
      })
    );
  };

  const handlePointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    if (interactionRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      interactionRef.current = null;
    }
  };

  const addPitchSticker = (rawText: string) => {
    const txt = rawText.trim();
    if (!txt) return;
    const offset = (shapes.length % 5) * 24;
    const id = nextIdRef.current++;
    setShapes((prev) => [
      ...prev,
      { id, kind: "sticker", color: activeColor, x: 42 + offset, y: 42 + offset, text: txt }
    ]);
    setActiveTool("select");
    setCustomTagText("");
  };

  const undoLast = () => {
    setShapes((prev) => prev.slice(0, -1));
  };

  const clearAll = () => {
    setShapes([]);
  };

  const exportAnnotatedPng = () => {
    try {
      const out = document.createElement("canvas");
      const scale = 2;
      out.width = stageWidth * scale;
      out.height = STAGE_HEIGHT * scale;
      const ctx = out.getContext("2d");
      if (!ctx) return;
      ctx.scale(scale, scale);
      renderScene(ctx, stageWidth, STAGE_HEIGHT, bgImgRef.current, shapes);
      const dataUrl = out.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `${(title || "户型讲盘标注").replace(/[\\/:*?"<>|]/g, "_")}_讲盘标注.png`;
      a.click();
      toast.success("高清户型讲盘标注图已导出，可直接发客户微信");
    } catch (e) {
      toast.error((e as Error)?.message || "导出标注图失败，请确认图片允许跨域导出");
    }
  };

  const handleTagKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addPitchSticker(customTagText);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-subtle p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "pen" as const, label: "动线画笔", Icon: PenTool },
            { id: "arrow" as const, label: "采光箭头", Icon: MoveUpRight },
            { id: "circle" as const, label: "圈重点", Icon: CircleIcon },
            { id: "select" as const, label: "拖拽移动", Icon: Hand }
          ].map(({ id, label, Icon }) => {
            const active = activeTool === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTool(id)}
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? "border-brand bg-brand text-brand-fg"
                    : "border-line-strong bg-surface text-fg-secondary hover:border-brand hover:text-brand"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          {PALETTE.map((c) => (
            <button
              key={c.color}
              type="button"
              title={c.label}
              onClick={() => setActiveColor(c.color)}
              style={{ background: c.color }}
              className={`h-5 w-5 rounded-full border-2 border-white transition-transform cursor-pointer ${
                activeColor === c.color
                  ? "scale-115 shadow-[0_0_0_2px_#0f172a]"
                  : "shadow-[0_0_0_1px_#cbd5e1]"
              }`}
            />
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" size="xs" disabled={shapes.length === 0} onClick={undoLast}>
            <Undo2 className="h-3.5 w-3.5" />
            撤销
          </Button>
          <Button variant="outline" size="xs" disabled={shapes.length === 0} onClick={clearAll}>
            <Trash2 className="h-3.5 w-3.5" />
            清空
          </Button>
          <Button variant="primary" size="xs" onClick={exportAnnotatedPng}>
            <Download className="h-3.5 w-3.5" />
            导出讲盘图
          </Button>
        </div>
      </div>

      {/* 一键投放可拖拽卖点贴纸 */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5">
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-fg-secondary">
          <TagIcon className="h-3.5 w-3.5" />
          卖点贴纸：
        </span>
        {stickerChoices.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => addPitchSticker(t)}
            className="rounded-full border border-brand-border bg-brand-soft px-2 py-0.5 text-[11.5px] font-semibold text-brand-text hover:bg-brand/15 cursor-pointer"
          >
            + {t}
          </button>
        ))}
        <div className="ml-auto inline-flex items-center gap-1">
          <Input
            className="h-7 w-[170px] text-xs"
            value={customTagText}
            placeholder="自定义标注（如：实得6.8m）"
            onChange={(e) => setCustomTagText(e.target.value)}
            onKeyDown={handleTagKeyDown}
          />
          <Button
            variant="outline"
            size="xs"
            disabled={!customTagText.trim()}
            onClick={() => addPitchSticker(customTagText)}
          >
            贴上
          </Button>
        </div>
      </div>

      <div
        ref={containerRef}
        className={`w-full overflow-hidden rounded-xl border border-line-strong bg-white ${
          activeTool === "select" ? "cursor-grab" : "cursor-crosshair"
        }`}
        style={{ minHeight: `${STAGE_HEIGHT}px` }}
      >
        <canvas
          ref={canvasRef}
          style={{ width: `${stageWidth}px`, height: `${STAGE_HEIGHT}px`, display: "block", touchAction: "none" }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />
      </div>
    </div>
  );
}

export default ReFloorPlanAnnotator;
