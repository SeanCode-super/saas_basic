import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Copy, Download, Film, Image as ImageIcon } from "lucide-react";
import { Button, Input, ModalDialog, SegmentedTabs } from "@saas-basics/ui";
import { drawQrCodeToCanvas, encodeGif89a, type GifFrameInput } from "./_mediaEncoders";
import { useProjectsAuth } from "./_projectsHelpers";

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
        ctx.fillText(`${line.slice(0, -1)}…`, x, curY);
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

function drawRealQrCode(ctx: CanvasRenderingContext2D, targetUrl: string, x: number, y: number, size: number) {
  drawRoundedRect(ctx, x - 8, y - 8, size + 16, size + 16, 10, "#ffffff");
  drawQrCodeToCanvas(ctx, targetUrl, x, y, size, "#0f172a", "#ffffff");
}

export function ReSalesPosterDialog({ open, onOpenChange, payload }: ReSalesPosterDialogProps) {
  const { currentUser } = useProjectsAuth();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [rendering, setRendering] = useState(false);
  const [gifGenerating, setGifGenerating] = useState(false);
  const [previewMode, setPreviewMode] = useState<"png" | "gif">("png");
  const [previewDataUrl, setPreviewDataUrl] = useState("");
  const [gifPreviewUrl, setGifPreviewUrl] = useState("");
  const [gifFileSizeKb, setGifFileSizeKb] = useState(0);
  const [advisorPhoneInput, setAdvisorPhoneInput] = useState("");
  const [advisorTitleInput, setAdvisorTitleInput] = useState("资深置业顾问");

  const storageKey = useMemo(
    () => `re_advisor_card_${currentUser?.tenantId || "t"}_${currentUser?.userId || "me"}`,
    [currentUser?.tenantId, currentUser?.userId]
  );
  const advisorName = useMemo(
    () => payload?.advisorName || currentUser?.nickname || currentUser?.username || "专属置业顾问",
    [payload?.advisorName, currentUser?.nickname, currentUser?.username]
  );

  const gifUrlRef = useRef("");
  const revokeGifUrl = useCallback(() => {
    if (gifUrlRef.current) {
      URL.revokeObjectURL(gifUrlRef.current);
      gifUrlRef.current = "";
    }
    setGifPreviewUrl("");
  }, []);

  useEffect(() => revokeGifUrl, [revokeGifUrl]);

  // Load saved card profile on open
  useEffect(() => {
    if (!open) return;
    setPreviewMode("png");
    revokeGifUrl();
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.phone) setAdvisorPhoneInput(String(parsed.phone));
        else setAdvisorPhoneInput(payload?.advisorPhone || "");
        if (parsed.title) setAdvisorTitleInput(String(parsed.title));
        else setAdvisorTitleInput(payload?.advisorTitle || "资深置业顾问");
        return;
      }
    } catch {
      // ignore
    }
    setAdvisorPhoneInput(payload?.advisorPhone || "");
    setAdvisorTitleInput(payload?.advisorTitle || "资深置业顾问");
  }, [open, storageKey, payload?.advisorPhone, payload?.advisorTitle, revokeGifUrl]);

  const renderPoster = useCallback(async () => {
    if (!payload) return;
    const canvas = canvasRef.current || document.createElement("canvas");
    setRendering(true);
    try {
      const p = payload;
      const W = 750;
      const H = 1180;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // 1. Background
      ctx.fillStyle = "#f4f6f9";
      ctx.fillRect(0, 0, W, H);

      // 2. Top Luxury Slate Banner
      const grad = ctx.createLinearGradient(0, 0, W, 220);
      grad.addColorStop(0, "#0f172a");
      grad.addColorStop(1, "#1e3a5f");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, 215);

      drawRoundedRect(ctx, 36, 30, 156, 30, 15, "rgba(255,255,255,0.14)");
      ctx.fillStyle = "#93c5fd";
      ctx.font = "600 16px 'PingFang SC', 'Microsoft YaHei', sans-serif";
      ctx.fillText(p.kind === "FLOOR_PLAN" ? "精选主力户型鉴赏" : "专属置业算价提案", 50, 50);

      ctx.fillStyle = "#ffffff";
      ctx.font = "700 34px 'PingFang SC', 'Microsoft YaHei', sans-serif";
      ctx.fillText(p.projectName || "精选在售楼盘", 36, 108);

      ctx.fillStyle = "#cbd5e1";
      ctx.font = "500 21px 'PingFang SC', 'Microsoft YaHei', sans-serif";
      ctx.fillText(p.headline || "", 36, 146);

      if (p.priceLabel) {
        drawRoundedRect(ctx, 36, 164, 290, 36, 8, "rgba(37, 99, 235, 0.35)", "rgba(147, 197, 253, 0.45)");
        ctx.fillStyle = "#f8fafc";
        ctx.font = "700 20px 'PingFang SC', 'Microsoft YaHei', sans-serif";
        ctx.fillText(p.priceLabel, 50, 189);
      }

      // 3. Main Content White Card
      drawRoundedRect(ctx, 28, 228, W - 56, 680, 18, "#ffffff", "#e2e8f0");

      let curY = 252;
      if (p.imageUrl) {
        drawRoundedRect(ctx, 48, curY, W - 96, 350, 12, "#f8fafc", "#e2e8f0");
        try {
          const img = await loadImage(p.imageUrl);
          const boxW = W - 116;
          const boxH = 330;
          const ratio = Math.min(boxW / img.width, boxH / img.height);
          const dw = img.width * ratio;
          const dh = img.height * ratio;
          ctx.drawImage(img, 58 + (boxW - dw) / 2, curY + 10 + (boxH - dh) / 2, dw, dh);
        } catch {
          ctx.fillStyle = "#94a3b8";
          ctx.font = "500 20px 'PingFang SC', sans-serif";
          ctx.fillText("高清户型平面示意", 290, curY + 180);
        }
        curY += 372;
      } else {
        curY += 16;
      }

      // 4. Key Metrics Grid (up to 4)
      const metrics = (p.metrics || []).slice(0, 4);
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

      // 5. Highlights Pills
      if (p.highlights && p.highlights.length > 0) {
        let px = 48;
        ctx.font = "600 16px 'PingFang SC', sans-serif";
        for (const tag of p.highlights.slice(0, 4)) {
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

      // 6. Pitch / Proposal Summary
      if (p.pitchSummary) {
        ctx.fillStyle = "#0f172a";
        ctx.font = "700 18px 'PingFang SC', sans-serif";
        ctx.fillText(p.kind === "FLOOR_PLAN" ? "专业顾问核心亮点解读" : "专属方案建议", 48, curY);
        curY += 28;
        ctx.fillStyle = "#475569";
        ctx.font = "400 17px 'PingFang SC', sans-serif";
        drawWrappedText(ctx, p.pitchSummary, 48, curY, W - 96, 27, p.imageUrl ? 4 : 12);
      }

      // 7. Bottom Advisor Name Card + Real QR Code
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

      drawRealQrCode(
        ctx,
        p.shareUrl || `${window.location.origin}/public/re-floor-plan/1`,
        W - 186,
        952,
        126
      );

      // 8. Disclaimer footer
      ctx.fillStyle = "#94a3b8";
      ctx.font = "400 13px 'PingFang SC', sans-serif";
      ctx.fillText("免责声明：房源面积、总价、优惠与户型尺寸以商品房买卖合同及案场公示为准。", 36, 1156);

      setPreviewDataUrl(canvas.toDataURL("image/png"));
    } finally {
      setRendering(false);
    }
  }, [payload, advisorName, advisorPhoneInput, advisorTitleInput]);

  useEffect(() => {
    if (!open || !payload) return;
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ phone: advisorPhoneInput.trim(), title: advisorTitleInput.trim() })
      );
    } catch {
      // ignore
    }
    const id = requestAnimationFrame(() => {
      void renderPoster();
    });
    return () => cancelAnimationFrame(id);
  }, [open, payload, advisorPhoneInput, advisorTitleInput, storageKey, renderPoster]);

  const downloadGifFromUrl = useCallback(
    (url: string) => {
      if (!url) return;
      const a = document.createElement("a");
      a.href = url;
      a.download = `${payload?.projectName || "楼盘"}-${payload?.headline || "动态卖点卡"}.gif`;
      a.click();
      toast.success("动态卖点 GIF 已保存，可直接拖进微信聊天窗口发送");
    },
    [payload]
  );

  const generateDynamicGif = async (autoDownload = false) => {
    if (!payload) return;
    setGifGenerating(true);
    setPreviewMode("gif");
    try {
      const p = payload;
      const W = 450;
      const H = 700;
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;

      let planImg: HTMLImageElement | null = null;
      if (p.imageUrl) {
        try {
          planImg = await loadImage(p.imageUrl);
        } catch {
          planImg = null;
        }
      }

      const shareTarget = p.shareUrl || `${window.location.origin}/public/re-floor-plan/1`;

      const drawStepIndicator = (stepIdx: number) => {
        for (let i = 0; i < 3; i++) {
          const active = i === stepIdx;
          drawRoundedRect(ctx, 180 + i * 32, H - 28, active ? 24 : 10, 6, 3, active ? "#1677ff" : "#cbd5e1");
        }
      };

      const drawHeader = (badgeText: string) => {
        const grad = ctx.createLinearGradient(0, 0, W, 148);
        grad.addColorStop(0, "#0f172a");
        grad.addColorStop(1, "#1e3a5f");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, 144);
        drawRoundedRect(ctx, 24, 20, 140, 24, 12, "rgba(255,255,255,0.16)");
        ctx.fillStyle = "#93c5fd";
        ctx.font = "600 12px 'PingFang SC', 'Microsoft YaHei', sans-serif";
        ctx.fillText(badgeText, 36, 36);
        ctx.fillStyle = "#ffffff";
        ctx.font = "700 24px 'PingFang SC', 'Microsoft YaHei', sans-serif";
        ctx.fillText(p.projectName || "精选楼盘", 24, 80);
        ctx.fillStyle = "#cbd5e1";
        ctx.font = "500 14px 'PingFang SC', 'Microsoft YaHei', sans-serif";
        ctx.fillText((p.headline || "").slice(0, 24), 24, 112);
      };

      const frames: GifFrameInput[] = [];
      const captureFrame = (delayMs: number) => {
        const imgData = ctx.getImageData(0, 0, W, H);
        frames.push({ width: W, height: H, rgba: imgData.data, delayMs });
      };

      // Frame 1: 主视觉与户型/价格冲击屏
      ctx.fillStyle = "#f4f6f9";
      ctx.fillRect(0, 0, W, H);
      drawHeader("01 · 精选主推鉴赏");
      drawRoundedRect(ctx, 20, 160, W - 40, 488, 16, "#ffffff", "#e2e8f0");
      if (p.priceLabel) {
        drawRoundedRect(ctx, 36, 178, W - 72, 46, 10, "#eff6ff", "#93c5fd");
        ctx.fillStyle = "#1d4ed8";
        ctx.font = "700 19px 'PingFang SC', sans-serif";
        ctx.fillText(p.priceLabel, 50, 208);
      }
      if (planImg) {
        drawRoundedRect(ctx, 36, 240, W - 72, 300, 12, "#f8fafc", "#e2e8f0");
        const bw = W - 92;
        const bh = 280;
        const sc = Math.min(bw / planImg.width, bh / planImg.height);
        const dw = planImg.width * sc;
        const dh = planImg.height * sc;
        ctx.drawImage(planImg, 46 + (bw - dw) / 2, 250 + (bh - dh) / 2, dw, dh);
      } else {
        drawRoundedRect(ctx, 36, 240, W - 72, 300, 12, "#0f172a");
        ctx.fillStyle = "#93c5fd";
        ctx.font = "600 15px 'PingFang SC', sans-serif";
        ctx.fillText("专属一对一置业测算方案", 56, 330);
        ctx.fillStyle = "#ffffff";
        ctx.font = "700 26px 'PingFang SC', sans-serif";
        drawWrappedText(ctx, p.headline || p.projectName, 56, 378, W - 112, 36, 3);
      }
      ctx.fillStyle = "#475569";
      ctx.font = "600 14px 'PingFang SC', sans-serif";
      ctx.fillText(`顾问：${advisorName} · 左右滑动或等待自动切换核心卖点`, 38, 588);
      drawStepIndicator(0);
      captureFrame(1350);

      // Frame 2: 核心参数 + 卖点亮点拆解屏
      ctx.fillStyle = "#f4f6f9";
      ctx.fillRect(0, 0, W, H);
      drawHeader("02 · 核心参数与卖点拆解");
      drawRoundedRect(ctx, 20, 160, W - 40, 488, 16, "#ffffff", "#e2e8f0");
      const metrics = (p.metrics || []).slice(0, 4);
      const cols = 2;
      const cellW = (W - 84) / cols;
      metrics.forEach((m, idx) => {
        const rowIdx = Math.floor(idx / cols);
        const colIdx = idx % cols;
        const mx = 36 + colIdx * (cellW + 12);
        const my = 180 + rowIdx * 82;
        drawRoundedRect(ctx, mx, my, cellW, 70, 10, "#f8fafc", "#e2e8f0");
        ctx.fillStyle = "#64748b";
        ctx.font = "500 12px 'PingFang SC', sans-serif";
        ctx.fillText(m.label, mx + 12, my + 24);
        ctx.fillStyle = "#0f172a";
        ctx.font = "700 17px 'PingFang SC', sans-serif";
        ctx.fillText(m.value, mx + 12, my + 52);
      });

      let hy = 364;
      ctx.fillStyle = "#0f172a";
      ctx.font = "700 16px 'PingFang SC', sans-serif";
      ctx.fillText("核心必看卖点", 36, hy);
      hy += 16;
      const hlList = (p.highlights?.length ? p.highlights : ["南北通透高得房率", "优质楼层可预约实地复看"]).slice(0, 4);
      hlList.forEach((h, idx) => {
        drawRoundedRect(ctx, 36, hy, W - 72, 36, 8, "#eff6ff", "#bfdbfe");
        ctx.fillStyle = "#1d4ed8";
        ctx.font = "600 14px 'PingFang SC', sans-serif";
        ctx.fillText(`${idx + 1}. ${h.slice(0, 22)}`, 48, hy + 23);
        hy += 44;
      });
      if (p.pitchSummary) {
        ctx.fillStyle = "#475569";
        ctx.font = "400 13px 'PingFang SC', sans-serif";
        drawWrappedText(ctx, p.pitchSummary, 36, Math.min(hy + 14, 560), W - 72, 20, 3);
      }
      drawStepIndicator(1);
      captureFrame(1550);

      // Frame 3: 专属顾问名片 + 真实 ISO 扫码预约屏
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, W, H);
      drawRoundedRect(ctx, 24, 28, W - 48, 622, 18, "#1e293b", "#334155");
      ctx.fillStyle = "#93c5fd";
      ctx.font = "600 14px 'PingFang SC', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("03 · 长按识别二维码 · 预约免费专车看房", W / 2, 70);

      ctx.fillStyle = "#ffffff";
      ctx.font = "700 24px 'PingFang SC', sans-serif";
      ctx.fillText(p.projectName || "精选楼盘", W / 2, 114);
      if (p.priceLabel) {
        ctx.fillStyle = "#fbbf24";
        ctx.font = "700 17px 'PingFang SC', sans-serif";
        ctx.fillText(p.priceLabel, W / 2, 148);
      }

      drawRoundedRect(ctx, (W - 224) / 2, 178, 224, 224, 16, "#ffffff");
      drawQrCodeToCanvas(ctx, shareTarget, (W - 196) / 2, 192, 196, "#0f172a", "#ffffff");

      ctx.fillStyle = "#ffffff";
      ctx.font = "700 22px 'PingFang SC', sans-serif";
      ctx.fillText(`${advisorName} · ${advisorTitleInput || "资深置业顾问"}`, W / 2, 456);
      ctx.fillStyle = "#93c5fd";
      ctx.font = "600 16px 'PingFang SC', sans-serif";
      ctx.fillText(
        advisorPhoneInput.trim() ? `专线：${advisorPhoneInput.trim()}` : "免登录直达高清户型与一房一价表",
        W / 2,
        490
      );

      drawRoundedRect(ctx, 56, 524, W - 112, 48, 24, "#1677ff");
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 16px 'PingFang SC', sans-serif";
      ctx.fillText("微信长按扫码 · 锁定专属渠道优惠", W / 2, 554);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "400 11px 'PingFang SC', sans-serif";
      ctx.fillText("面积与价格以案场最终公示及买卖合同为准", W / 2, 616);
      ctx.textAlign = "left";
      drawStepIndicator(2);
      captureFrame(1900);

      const bytes = encodeGif89a(frames);
      const safeBytes = new Uint8Array(bytes.byteLength);
      safeBytes.set(bytes);
      const blob = new Blob([safeBytes.buffer], { type: "image/gif" });
      revokeGifUrl();
      const url = URL.createObjectURL(blob);
      gifUrlRef.current = url;
      const kb = Math.max(1, Math.round(blob.size / 1024));
      setGifPreviewUrl(url);
      setGifFileSizeKb(kb);

      if (autoDownload) {
        downloadGifFromUrl(url);
      } else {
        toast.success(`3帧循环动态卖点 GIF 已生成（${kb} KB）`);
      }
    } catch (e) {
      toast.error((e as Error)?.message || "生成动态 GIF 失败");
    } finally {
      setGifGenerating(false);
    }
  };

  const downloadPng = () => {
    if (!previewDataUrl) return;
    const a = document.createElement("a");
    a.href = previewDataUrl;
    a.download = `${payload?.projectName || "楼盘"}-${payload?.headline || "专属海报"}.png`;
    a.click();
    toast.success("高清海报已保存，可直接发送给客户微信");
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

  const handleModeChange = (m: "png" | "gif") => {
    setPreviewMode(m);
    if (m === "gif" && !gifPreviewUrl) {
      void generateDynamicGif(false);
    }
  };

  return (
    <ModalDialog open={open} onOpenChange={onOpenChange} title="生成客户专属微信海报" maxWidth="760px">
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-[360px_1fr] items-start">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <SegmentedTabs
              size="sm"
              value={previewMode}
              onChange={handleModeChange}
              options={[
                {
                  value: "png",
                  label: (
                    <span className="inline-flex items-center gap-1">
                      <ImageIcon className="h-3.5 w-3.5" />
                      高清 PNG 海报
                    </span>
                  )
                },
                {
                  value: "gif",
                  label: (
                    <span className="inline-flex items-center gap-1">
                      <Film className="h-3.5 w-3.5" />
                      动态卖点 GIF（3帧）
                    </span>
                  )
                }
              ]}
            />
            {previewMode === "gif" && gifFileSizeKb > 0 && (
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11.5px] font-semibold text-emerald-700">
                {gifFileSizeKb} KB
              </span>
            )}
          </div>

          <div className="relative flex min-h-[520px] items-center justify-center rounded-xl border border-line bg-surface-subtle p-3">
            <canvas ref={canvasRef} style={{ display: "none" }} />
            {(rendering || gifGenerating) && (
              <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-surface/75 text-xs font-medium text-fg-secondary">
                {gifGenerating ? "正在渲染 3 帧动态 GIF…" : "正在合成高清海报…"}
              </div>
            )}
            {previewMode === "png" && previewDataUrl && (
              <img
                src={previewDataUrl}
                alt="客户专属海报预览"
                className="w-full max-w-[336px] h-auto rounded-lg shadow-lg"
              />
            )}
            {previewMode === "gif" && gifPreviewUrl && (
              <img
                src={gifPreviewUrl}
                alt="动态卖点 GIF 卡片预览"
                className="w-full max-w-[336px] h-auto rounded-lg shadow-lg"
              />
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <h4 className="m-0 text-sm font-semibold text-fg">名片信息微调</h4>
          <div className="flex flex-col gap-2.5 text-xs">
            <label className="flex flex-col gap-1 text-fg-secondary">
              <span>顾问姓名</span>
              <Input className="h-8 text-xs" value={advisorName} disabled />
            </label>
            <label className="flex flex-col gap-1 text-fg-secondary">
              <span>展示头衔</span>
              <Input
                className="h-8 text-xs"
                value={advisorTitleInput}
                placeholder="如：海淀豪宅资深置业顾问"
                onChange={(e) => setAdvisorTitleInput(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-fg-secondary">
              <span>咨询电话 / 微信号</span>
              <Input
                className="h-8 text-xs"
                value={advisorPhoneInput}
                placeholder="填写您的真实手机或微信号（自动记住）"
                onChange={(e) => setAdvisorPhoneInput(e.target.value)}
              />
            </label>
            {payload?.shareUrl && (
              <label className="flex flex-col gap-1 text-fg-secondary">
                <span>扫码直达页面（免登录）</span>
                <Input className="h-8 text-xs" value={payload.shareUrl} readOnly />
              </label>
            )}
          </div>

          <div className="mt-2 flex flex-col gap-2.5">
            <Button variant="primary" className="w-full" onClick={downloadPng}>
              <Download className="h-3.5 w-3.5" />
              保存高清 PNG 发微信
            </Button>
            <Button
              variant="soft"
              className="w-full"
              loading={gifGenerating}
              onClick={() => (gifPreviewUrl ? downloadGifFromUrl(gifPreviewUrl) : void generateDynamicGif(true))}
            >
              <Film className="h-3.5 w-3.5" />
              {gifPreviewUrl ? `下载动态卖点 GIF（${gifFileSizeKb}KB）` : "1秒生成并下载动态卖点 GIF"}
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

export default ReSalesPosterDialog;
