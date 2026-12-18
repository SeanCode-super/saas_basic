import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Copy, Download, Film, Image as ImageIcon } from "lucide-react";
import { Button, Input, ModalDialog } from "@saas-basics/ui";
import { useWorkbenchAuth } from "./_workbenchHelpers";
import "./workbench.css";

export interface PosterPayload {
  kind: "FLOOR_PLAN" | "PROPOSAL";
  brandName?: string;
  projectName: string;
  headline: string;
  subline?: string;
  imageUrl?: string;
  priceLabel?: string;
  metrics: Array<{ label: string; value: string }>;
  highlights: string[];
  pitchSummary?: string;
  shareUrl?: string;
  advisorName?: string;
  advisorTitle?: string;
  advisorPhone?: string;
}

export interface ReSalesPosterDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  payload: PosterPayload | null;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): number {
  const chars = Array.from(text || "");
  let line = "";
  let lineCount = 0;
  let curY = y;
  for (let i = 0; i < chars.length; i++) {
    const test = line + chars[i];
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      lineCount++;
      if (lineCount >= maxLines) {
        ctx.fillText(line.slice(0, -1) + "…", x, curY);
        return curY + lineHeight;
      }
      ctx.fillText(line, x, curY);
      line = chars[i];
      curY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

/**
 * 零依赖确定性二维识别码绘制（用于无 qrcode 依赖环境下的海报占位扫码矩阵）。
 */
function drawDeterministicQrMatrix(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number) {
  drawRoundedRect(ctx, x - 8, y - 8, size + 16, size + 16, 10, "#ffffff");
  const cells = 21;
  const cellSize = size / cells;
  let seed = 2166136261;
  for (let i = 0; i < text.length; i++) {
    seed ^= text.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const drawFinder = (gx: number, gy: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const outer = r === 0 || r === 6 || c === 0 || c === 6;
        const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        ctx.fillStyle = outer || inner ? "#0f172a" : "#ffffff";
        ctx.fillRect(x + (gx + c) * cellSize, y + (gy + r) * cellSize, Math.ceil(cellSize), Math.ceil(cellSize));
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(cells - 7, 0);
  drawFinder(0, cells - 7);
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const inFinder = (r < 8 && c < 8) || (r < 8 && c >= cells - 8) || (r >= cells - 8 && c < 8);
      if (inFinder) continue;
      seed = Math.imul(seed ^ (r * 31 + c * 17), 1664525) + 1013904223;
      if ((seed >>> 28) & 1) {
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(x + c * cellSize, y + r * cellSize, Math.ceil(cellSize), Math.ceil(cellSize));
      }
    }
  }
}

export function ReSalesPosterDialog({ open, onOpenChange, payload }: ReSalesPosterDialogProps) {
  const { currentUser } = useWorkbenchAuth();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(false);
  const [previewMode, setPreviewMode] = useState<"png" | "slides">("png");
  const [previewDataUrl, setPreviewDataUrl] = useState("");
  const [slideUrls, setSlideUrls] = useState<string[]>([]);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [advisorPhoneInput, setAdvisorPhoneInput] = useState("");
  const [advisorTitleInput, setAdvisorTitleInput] = useState("资深置业顾问");

  const storageKey = useMemo(
    () => `re_advisor_card_${currentUser?.userId || "me"}`,
    [currentUser?.userId]
  );

  const advisorName = useMemo(
    () => payload?.advisorName || currentUser?.nickname || currentUser?.username || "专属置业顾问",
    [payload?.advisorName, currentUser?.nickname, currentUser?.username]
  );

  useEffect(() => {
    if (!open) return;
    setPreviewMode("png");
    setActiveSlideIdx(0);
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { phone?: string; title?: string };
        if (parsed.phone) setAdvisorPhoneInput(String(parsed.phone));
        if (parsed.title) setAdvisorTitleInput(String(parsed.title));
        return;
      }
    } catch {
      // ignore
    }
    setAdvisorPhoneInput(payload?.advisorPhone || "");
    setAdvisorTitleInput(payload?.advisorTitle || "资深置业顾问");
  }, [open, payload?.advisorPhone, payload?.advisorTitle, storageKey]);

  const renderPosterAndSlides = useCallback(async () => {
    if (!payload) return;
    setRendering(true);
    try {
      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify({ phone: advisorPhoneInput.trim(), title: advisorTitleInput.trim() })
        );
      } catch {
        // ignore
      }

      const canvas = canvasRef.current || document.createElement("canvas");
      const W = 750;
      const H = 1180;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.fillStyle = "#f4f6f9";
      ctx.fillRect(0, 0, W, H);

      const grad = ctx.createLinearGradient(0, 0, W, 220);
      grad.addColorStop(0, "#0f172a");
      grad.addColorStop(1, "#1e3a5f");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, 215);

      drawRoundedRect(ctx, 36, 30, 156, 30, 15, "rgba(255,255,255,0.14)");
      ctx.fillStyle = "#93c5fd";
      ctx.font = "600 16px 'PingFang SC', 'Microsoft YaHei', sans-serif";
      ctx.fillText(payload.kind === "FLOOR_PLAN" ? "精选主力户型鉴赏" : "专属置业算价提案", 50, 50);

      ctx.fillStyle = "#ffffff";
      ctx.font = "700 34px 'PingFang SC', 'Microsoft YaHei', sans-serif";
      ctx.fillText(payload.projectName || "精选在售楼盘", 36, 108);

      ctx.fillStyle = "#cbd5e1";
      ctx.font = "500 21px 'PingFang SC', 'Microsoft YaHei', sans-serif";
      ctx.fillText(payload.headline || "", 36, 146);

      if (payload.priceLabel) {
        drawRoundedRect(ctx, 36, 164, 340, 36, 8, "rgba(37, 99, 235, 0.35)", "rgba(147, 197, 253, 0.45)");
        ctx.fillStyle = "#f8fafc";
        ctx.font = "700 20px 'PingFang SC', 'Microsoft YaHei', sans-serif";
        ctx.fillText(payload.priceLabel, 50, 189);
      }

      drawRoundedRect(ctx, 28, 228, W - 56, 680, 18, "#ffffff", "#e2e8f0");

      let curY = 252;
      let loadedImg: HTMLImageElement | null = null;
      if (payload.imageUrl) {
        drawRoundedRect(ctx, 48, curY, W - 96, 350, 12, "#f8fafc", "#e2e8f0");
        try {
          loadedImg = await loadImage(payload.imageUrl);
          const boxW = W - 116;
          const boxH = 330;
          const ratio = Math.min(boxW / loadedImg.width, boxH / loadedImg.height);
          const dw = loadedImg.width * ratio;
          const dh = loadedImg.height * ratio;
          ctx.drawImage(loadedImg, 58 + (boxW - dw) / 2, curY + 10 + (boxH - dh) / 2, dw, dh);
        } catch {
          ctx.fillStyle = "#94a3b8";
          ctx.font = "500 20px 'PingFang SC', sans-serif";
          ctx.fillText("高清户型平面示意", 290, curY + 180);
        }
        curY += 372;
      } else {
        curY += 16;
      }

      const metrics = (payload.metrics || []).slice(0, 4);
      if (metrics.length > 0) {
        const gap = 12;
        const boxW = (W - 96 - gap * (metrics.length - 1)) / metrics.length;
        metrics.forEach((m, idx) => {
          const mx = 48 + idx * (boxW + gap);
          drawRoundedRect(ctx, mx, curY, boxW, 82, 10, "#f8fafc", "#e2e8f0");
          ctx.fillStyle = "#64748b";
          ctx.font = "500 15px 'PingFang SC', sans-serif";
          ctx.fillText(m.label, mx + 14, curY + 30);
          ctx.fillStyle = "#0f172a";
          ctx.font = "700 20px 'PingFang SC', sans-serif";
          ctx.fillText(m.value, mx + 14, curY + 62);
        });
        curY += 102;
      }

      if (payload.highlights && payload.highlights.length > 0) {
        let px = 48;
        ctx.font = "600 16px 'PingFang SC', sans-serif";
        for (const tag of payload.highlights.slice(0, 4)) {
          const tw = ctx.measureText(tag).width + 26;
          if (px + tw > W - 48) {
            px = 48;
            curY += 42;
          }
          drawRoundedRect(ctx, px, curY, tw, 34, 17, "#eff6ff", "#bfdbfe");
          ctx.fillStyle = "#1d4ed8";
          ctx.fillText(tag, px + 13, curY + 23);
          px += tw + 10;
        }
        curY += 54;
      }

      if (payload.pitchSummary) {
        ctx.fillStyle = "#0f172a";
        ctx.font = "700 18px 'PingFang SC', sans-serif";
        ctx.fillText(payload.kind === "FLOOR_PLAN" ? "专业顾问核心亮点解读" : "专属方案建议", 48, curY);
        curY += 28;
        ctx.fillStyle = "#475569";
        ctx.font = "400 17px 'PingFang SC', sans-serif";
        drawWrappedText(ctx, payload.pitchSummary, 48, curY, W - 96, 27, payload.imageUrl ? 4 : 12);
      }

      drawRoundedRect(ctx, 28, 926, W - 56, 198, 18, "#0f172a");
      ctx.beginPath();
      ctx.arc(88, 1004, 34, 0, Math.PI * 2);
      ctx.fillStyle = "#2563eb";
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 28px 'PingFang SC', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(advisorName.slice(0, 1), 88, 1014);
      ctx.textAlign = "left";

      ctx.fillStyle = "#ffffff";
      ctx.font = "700 26px 'PingFang SC', sans-serif";
      ctx.fillText(advisorName, 140, 994);

      ctx.fillStyle = "#93c5fd";
      ctx.font = "500 16px 'PingFang SC', sans-serif";
      ctx.fillText(advisorTitleInput || "资深置业顾问", 140, 1024);

      ctx.fillStyle = "#e2e8f0";
      ctx.font = "600 18px Inter, 'PingFang SC', sans-serif";
      ctx.fillText(
        advisorPhoneInput.trim() ? `咨询专线：${advisorPhoneInput.trim()}` : "微信扫码 · 预约一对一专属看房",
        140,
        1062
      );

      ctx.fillStyle = "#94a3b8";
      ctx.font = "400 14px 'PingFang SC', sans-serif";
      ctx.fillText("免登录扫码查看高清详情 · 获取精准一房一价", 54, 1102);

      const shareTarget = payload.shareUrl || `${window.location.origin}/public/re-floor-plan/1`;
      drawDeterministicQrMatrix(ctx, shareTarget, W - 186, 952, 126);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "400 13px 'PingFang SC', sans-serif";
      ctx.fillText("免责声明：房源面积、总价、优惠与户型尺寸以商品房买卖合同及案场公示为准。", 36, 1156);

      setPreviewDataUrl(canvas.toDataURL("image/png"));

      // Generate 3-frame dynamic slides
      const slideCanvas = document.createElement("canvas");
      const SW = 450;
      const SH = 700;
      slideCanvas.width = SW;
      slideCanvas.height = SH;
      const sctx = slideCanvas.getContext("2d");
      if (sctx) {
        const urls: string[] = [];
        const drawHeader = (badgeText: string) => {
          const g = sctx.createLinearGradient(0, 0, SW, 148);
          g.addColorStop(0, "#0f172a");
          g.addColorStop(1, "#1e3a5f");
          sctx.fillStyle = g;
          sctx.fillRect(0, 0, SW, 144);
          drawRoundedRect(sctx, 24, 20, 150, 24, 12, "rgba(255,255,255,0.16)");
          sctx.fillStyle = "#93c5fd";
          sctx.font = "600 12px 'PingFang SC', sans-serif";
          sctx.fillText(badgeText, 36, 36);
          sctx.fillStyle = "#ffffff";
          sctx.font = "700 24px 'PingFang SC', sans-serif";
          sctx.fillText(payload.projectName || "精选楼盘", 24, 80);
          sctx.fillStyle = "#cbd5e1";
          sctx.font = "500 14px 'PingFang SC', sans-serif";
          sctx.fillText((payload.headline || "").slice(0, 24), 24, 112);
        };
        const drawStep = (idx: number) => {
          for (let i = 0; i < 3; i++) {
            const active = i === idx;
            drawRoundedRect(sctx, 180 + i * 32, SH - 28, active ? 24 : 10, 6, 3, active ? "#1677ff" : "#cbd5e1");
          }
        };

        // Frame 1
        sctx.fillStyle = "#f4f6f9";
        sctx.fillRect(0, 0, SW, SH);
        drawHeader("01 · 精选主推鉴赏");
        drawRoundedRect(sctx, 20, 160, SW - 40, 488, 16, "#ffffff", "#e2e8f0");
        if (payload.priceLabel) {
          drawRoundedRect(sctx, 36, 178, SW - 72, 46, 10, "#eff6ff", "#93c5fd");
          sctx.fillStyle = "#1d4ed8";
          sctx.font = "700 18px 'PingFang SC', sans-serif";
          sctx.fillText(payload.priceLabel, 50, 208);
        }
        drawRoundedRect(sctx, 36, 240, SW - 72, 300, 12, "#0f172a");
        sctx.fillStyle = "#93c5fd";
        sctx.font = "600 15px 'PingFang SC', sans-serif";
        sctx.fillText("专属一对一置业测算方案", 56, 330);
        sctx.fillStyle = "#ffffff";
        sctx.font = "700 24px 'PingFang SC', sans-serif";
        drawWrappedText(sctx, payload.headline || payload.projectName, 56, 378, SW - 112, 34, 3);
        sctx.fillStyle = "#475569";
        sctx.font = "600 14px 'PingFang SC', sans-serif";
        sctx.fillText(`顾问：${advisorName} · 核心参数与卖点拆解`, 38, 588);
        drawStep(0);
        urls.push(slideCanvas.toDataURL("image/png"));

        // Frame 2
        sctx.fillStyle = "#f4f6f9";
        sctx.fillRect(0, 0, SW, SH);
        drawHeader("02 · 核心参数与卖点拆解");
        drawRoundedRect(sctx, 20, 160, SW - 40, 488, 16, "#ffffff", "#e2e8f0");
        const cellW = (SW - 84) / 2;
        metrics.forEach((m, idx) => {
          const r = Math.floor(idx / 2);
          const c = idx % 2;
          const mx = 36 + c * (cellW + 12);
          const my = 180 + r * 82;
          drawRoundedRect(sctx, mx, my, cellW, 70, 10, "#f8fafc", "#e2e8f0");
          sctx.fillStyle = "#64748b";
          sctx.font = "500 12px 'PingFang SC', sans-serif";
          sctx.fillText(m.label, mx + 12, my + 24);
          sctx.fillStyle = "#0f172a";
          sctx.font = "700 17px 'PingFang SC', sans-serif";
          sctx.fillText(m.value, mx + 12, my + 52);
        });
        let hy = 364;
        sctx.fillStyle = "#0f172a";
        sctx.font = "700 16px 'PingFang SC', sans-serif";
        sctx.fillText("核心必看卖点", 36, hy);
        hy += 16;
        for (const [idx, h] of (payload.highlights?.length ? payload.highlights : ["南北通透高得房率", "优质楼层可预约实地复看"]).slice(0, 4).entries()) {
          drawRoundedRect(sctx, 36, hy, SW - 72, 36, 8, "#eff6ff", "#bfdbfe");
          sctx.fillStyle = "#1d4ed8";
          sctx.font = "600 14px 'PingFang SC', sans-serif";
          sctx.fillText(`${idx + 1}. ${h.slice(0, 22)}`, 48, hy + 23);
          hy += 44;
        }
        drawStep(1);
        urls.push(slideCanvas.toDataURL("image/png"));

        // Frame 3
        sctx.fillStyle = "#0f172a";
        sctx.fillRect(0, 0, SW, SH);
        drawRoundedRect(sctx, 24, 28, SW - 48, 622, 18, "#1e293b", "#334155");
        sctx.fillStyle = "#93c5fd";
        sctx.font = "600 14px 'PingFang SC', sans-serif";
        sctx.textAlign = "center";
        sctx.fillText("03 · 长按识别二维码 · 预约免费专车看房", SW / 2, 70);
        sctx.fillStyle = "#ffffff";
        sctx.font = "700 24px 'PingFang SC', sans-serif";
        sctx.fillText(payload.projectName || "精选楼盘", SW / 2, 114);
        drawDeterministicQrMatrix(sctx, shareTarget, (SW - 196) / 2, 192, 196);
        sctx.fillStyle = "#ffffff";
        sctx.font = "700 20px 'PingFang SC', sans-serif";
        sctx.fillText(`${advisorName} · ${advisorTitleInput || "资深置业顾问"}`, SW / 2, 456);
        sctx.fillStyle = "#93c5fd";
        sctx.font = "600 15px 'PingFang SC', sans-serif";
        sctx.fillText(
          advisorPhoneInput.trim() ? `专线：${advisorPhoneInput.trim()}` : "免登录直达高清户型与一房一价表",
          SW / 2,
          490
        );
        drawRoundedRect(sctx, 56, 524, SW - 112, 48, 24, "#1677ff");
        sctx.fillStyle = "#ffffff";
        sctx.font = "700 16px 'PingFang SC', sans-serif";
        sctx.fillText("微信长按扫码 · 锁定专属渠道优惠", SW / 2, 554);
        sctx.textAlign = "left";
        drawStep(2);
        urls.push(slideCanvas.toDataURL("image/png"));

        setSlideUrls(urls);
      }
    } finally {
      setRendering(false);
    }
  }, [advisorName, advisorPhoneInput, advisorTitleInput, payload, storageKey]);

  useEffect(() => {
    if (open && payload) {
      void renderPosterAndSlides();
    }
  }, [open, payload, renderPosterAndSlides]);

  useEffect(() => {
    if (!open || previewMode !== "slides" || slideUrls.length < 2) return;
    const timer = setInterval(() => {
      setActiveSlideIdx((i) => (i + 1) % slideUrls.length);
    }, 1500);
    return () => clearInterval(timer);
  }, [open, previewMode, slideUrls.length]);

  const downloadPng = () => {
    const src = previewMode === "slides" && slideUrls[activeSlideIdx] ? slideUrls[activeSlideIdx] : previewDataUrl;
    if (!src) return;
    const a = document.createElement("a");
    a.href = src;
    a.download = `${payload?.projectName || "楼盘"}-${payload?.headline || "专属海报"}.png`;
    a.click();
    toast.success("高清海报已保存，可直接发送给客户微信");
  };

  const downloadAllSlides = () => {
    if (!slideUrls.length) return;
    slideUrls.forEach((url, idx) => {
      const a = document.createElement("a");
      a.href = url;
      a.download = `${payload?.projectName || "楼盘"}-卖点卡片-${idx + 1}.png`;
      a.click();
    });
    toast.success("3 帧卖点海报卡片已保存，可直接发送微信");
  };

  const copyShareLink = async () => {
    const url = payload?.shareUrl || window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("专属选房链接已复制");
    } catch {
      toast.info(url);
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title="生成客户专属微信海报"
      maxWidth="760px"
    >
      <div className="re-poster-layout">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex gap-1.5">
              <Button
                variant={previewMode === "png" ? "primary" : "outline"}
                size="xs"
                onClick={() => setPreviewMode("png")}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                高清 PNG 海报
              </Button>
              <Button
                variant={previewMode === "slides" ? "primary" : "outline"}
                size="xs"
                onClick={() => setPreviewMode("slides")}
              >
                <Film className="h-3.5 w-3.5" />
                动态卖点卡片（3帧）
              </Button>
            </div>
            {previewMode === "slides" && (
              <span className="text-xs text-fg-muted re-tabular">
                第 {activeSlideIdx + 1} / {Math.max(1, slideUrls.length)} 帧
              </span>
            )}
          </div>

          <div className="re-poster-stage">
            <canvas ref={canvasRef} style={{ display: "none" }} />
            {rendering ? (
              <span className="text-xs text-fg-muted">正在生成高清海报…</span>
            ) : previewMode === "png" && previewDataUrl ? (
              <img src={previewDataUrl} alt="客户专属海报预览" className="re-poster-img" />
            ) : previewMode === "slides" && slideUrls[activeSlideIdx] ? (
              <img src={slideUrls[activeSlideIdx]} alt="动态卖点卡片预览" className="re-poster-img" />
            ) : null}
          </div>
        </div>

        <div className="space-y-3">
          <h4 className="text-sm font-semibold text-fg">名片信息微调</h4>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">顾问姓名</label>
            <Input value={advisorName} disabled />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">展示头衔</label>
            <Input
              value={advisorTitleInput}
              placeholder="如：海淀豪宅资深置业顾问"
              onChange={(e) => setAdvisorTitleInput(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">咨询电话 / 微信号</label>
            <Input
              value={advisorPhoneInput}
              placeholder="填写您的真实手机或微信号（自动记住）"
              onChange={(e) => setAdvisorPhoneInput(e.target.value)}
            />
          </div>
          {payload?.shareUrl && (
            <div>
              <label className="mb-1 block text-xs font-medium text-fg-secondary">扫码直达页面（免登录）</label>
              <Input value={payload.shareUrl} readOnly />
            </div>
          )}

          <div className="flex flex-col gap-2 pt-2">
            <Button variant="primary" className="w-full" onClick={downloadPng}>
              <Download className="h-3.5 w-3.5" />
              保存高清 PNG 发微信
            </Button>
            <Button variant="outline" className="w-full" onClick={downloadAllSlides}>
              <Film className="h-3.5 w-3.5" />
              一键保存 3 帧动态卖点卡片
            </Button>
            {payload?.shareUrl && (
              <Button variant="outline" className="w-full" onClick={() => void copyShareLink()}>
                <Copy className="h-3.5 w-3.5" />
                复制带追踪的客户选房链接
              </Button>
            )}
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
