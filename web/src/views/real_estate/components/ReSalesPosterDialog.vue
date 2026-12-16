<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import QRCode from "qrcode";
import { GIFEncoder, applyPalette, quantize } from "gifenc";
import { Copy, Download, Film, Image as ImageIcon } from "@lucide/vue";
import { useAuthStore } from "@/stores/modules/auth";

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

const props = defineProps<{
  modelValue: boolean;
  payload: PosterPayload | null;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", value: boolean): void;
}>();

const authStore = useAuthStore();
const canvasRef = ref<HTMLCanvasElement | null>(null);
const rendering = ref(false);
const gifGenerating = ref(false);
const previewMode = ref<"png" | "gif">("png");
const previewDataUrl = ref("");
const gifPreviewUrl = ref("");
const gifFileSizeKb = ref(0);
const storageKey = computed(() => `re_advisor_card_${authStore.currentUser?.userId || "me"}`);
const advisorPhoneInput = ref("");
const advisorTitleInput = ref("资深置业顾问");

function revokeGifUrl() {
  if (gifPreviewUrl.value) {
    URL.revokeObjectURL(gifPreviewUrl.value);
    gifPreviewUrl.value = "";
  }
}

onBeforeUnmount(revokeGifUrl);

function loadSavedCardProfile() {
  try {
    const raw = localStorage.getItem(storageKey.value);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.phone) advisorPhoneInput.value = String(parsed.phone);
      if (parsed.title) advisorTitleInput.value = String(parsed.title);
      return;
    }
  } catch {
    // ignore
  }
  advisorPhoneInput.value = props.payload?.advisorPhone || "";
  advisorTitleInput.value = props.payload?.advisorTitle || "资深置业顾问";
}

function persistCardProfile() {
  try {
    localStorage.setItem(
      storageKey.value,
      JSON.stringify({ phone: advisorPhoneInput.value.trim(), title: advisorTitleInput.value.trim() })
    );
  } catch {
    // ignore
  }
}

const visible = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit("update:modelValue", v)
});

const advisorName = computed(
  () => props.payload?.advisorName || authStore.currentUser?.nickname || authStore.currentUser?.username || "专属置业顾问"
);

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

async function drawRealQrCode(ctx: CanvasRenderingContext2D, targetUrl: string, x: number, y: number, size: number) {
  ctx.fillStyle = "#ffffff";
  drawRoundedRect(ctx, x - 8, y - 8, size + 16, size + 16, 10, "#ffffff");
  const qrDataUrl = await QRCode.toDataURL(targetUrl, {
    width: size,
    margin: 1,
    errorCorrectionLevel: "M",
    color: { dark: "#0f172a", light: "#ffffff" }
  });
  const qrImg = await loadImage(qrDataUrl);
  ctx.drawImage(qrImg, x, y, size, size);
}

async function renderPoster() {
  if (!props.payload || !canvasRef.value) return;
  rendering.value = true;
  try {
    const p = props.payload;
    const canvas = canvasRef.value;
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

    ctx.fillStyle = "rgba(255,255,255,0.14)";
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

    // 7. Bottom Advisor Name Card + QR Code
    drawRoundedRect(ctx, 28, 926, W - 56, 198, 18, "#0f172a");
    // Avatar Circle
    ctx.beginPath();
    ctx.arc(88, 1004, 34, 0, Math.PI * 2);
    ctx.fillStyle = "#2563eb";
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 28px 'PingFang SC', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(advisorName.value.slice(0, 1), 88, 1014);
    ctx.textAlign = "left";

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 26px 'PingFang SC', sans-serif";
    ctx.fillText(advisorName.value, 140, 994);

    ctx.fillStyle = "#93c5fd";
    ctx.font = "500 16px 'PingFang SC', sans-serif";
    ctx.fillText(advisorTitleInput.value || "资深置业顾问", 140, 1024);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 18px Inter, 'PingFang SC', sans-serif";
    ctx.fillText(
      advisorPhoneInput.value.trim() ? `咨询专线：${advisorPhoneInput.value.trim()}` : "微信扫码 · 预约一对一专属看房",
      140,
      1062
    );

    ctx.fillStyle = "#94a3b8";
    ctx.font = "400 14px 'PingFang SC', sans-serif";
    ctx.fillText("免登录扫码查看高清详情 · 获取精准一房一价", 54, 1102);

    await drawRealQrCode(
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

    previewDataUrl.value = canvas.toDataURL("image/png");
  } finally {
    rendering.value = false;
  }
}

async function generateDynamicGif(autoDownload = false) {
  if (!props.payload) return;
  gifGenerating.value = true;
  previewMode.value = "gif";
  try {
    const p = props.payload;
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
    const qrDataUrl = await QRCode.toDataURL(shareTarget, {
      width: 196,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#0f172a", light: "#ffffff" }
    });
    const qrImg = await loadImage(qrDataUrl);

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

    const encoder = GIFEncoder();
    const pushFrame = (delayMs: number) => {
      const imgData = ctx.getImageData(0, 0, W, H);
      const palette = quantize(imgData.data, 192, { format: "rgb565" });
      const index = applyPalette(imgData.data, palette, "rgb565");
      encoder.writeFrame(index, W, H, { palette, delay: delayMs, repeat: 0 });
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
    ctx.fillText(`顾问：${advisorName.value} · 左右滑动或等待自动切换核心卖点`, 38, 588);
    drawStepIndicator(0);
    pushFrame(1350);

    // Frame 2: 核心参数 + 卖点亮点拆解屏
    ctx.fillStyle = "#f4f6f9";
    ctx.fillRect(0, 0, W, H);
    drawHeader("02 · 核心参数与卖点拆解");
    drawRoundedRect(ctx, 20, 160, W - 40, 488, 16, "#ffffff", "#e2e8f0");
    const metrics = (p.metrics || []).slice(0, 4);
    const cols = 2;
    const cellW = (W - 84) / cols;
    metrics.forEach((m, idx) => {
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      const mx = 36 + col * (cellW + 12);
      const my = 180 + row * 82;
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
    for (const [idx, h] of (p.highlights || ["南北通透高得房率", "优质楼层可预约实地复看"]).slice(0, 4).entries()) {
      drawRoundedRect(ctx, 36, hy, W - 72, 36, 8, "#eff6ff", "#bfdbfe");
      ctx.fillStyle = "#1d4ed8";
      ctx.font = "600 14px 'PingFang SC', sans-serif";
      ctx.fillText(`${idx + 1}. ${h.slice(0, 22)}`, 48, hy + 23);
      hy += 44;
    }
    if (p.pitchSummary) {
      ctx.fillStyle = "#475569";
      ctx.font = "400 13px 'PingFang SC', sans-serif";
      drawWrappedText(ctx, p.pitchSummary, 36, Math.min(hy + 14, 560), W - 72, 20, 3);
    }
    drawStepIndicator(1);
    pushFrame(1550);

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
    ctx.drawImage(qrImg, (W - 196) / 2, 192, 196, 196);

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 22px 'PingFang SC', sans-serif";
    ctx.fillText(`${advisorName.value} · ${advisorTitleInput.value || "资深置业顾问"}`, W / 2, 456);
    ctx.fillStyle = "#93c5fd";
    ctx.font = "600 16px 'PingFang SC', sans-serif";
    ctx.fillText(
      advisorPhoneInput.value.trim() ? `专线：${advisorPhoneInput.value.trim()}` : "免登录直达高清户型与一房一价表",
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
    pushFrame(1900);

    encoder.finish();
    const bytes = encoder.bytes();
    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    const blob = new Blob([copy], { type: "image/gif" });
    revokeGifUrl();
    gifPreviewUrl.value = URL.createObjectURL(blob);
    gifFileSizeKb.value = Math.max(1, Math.round(blob.size / 1024));

    if (autoDownload) {
      downloadGif();
    } else {
      ElMessage.success(`3帧循环动态卖点 GIF 已生成（${gifFileSizeKb.value} KB）`);
    }
  } catch (e: any) {
    ElMessage.error(e?.message || "生成动态 GIF 失败");
  } finally {
    gifGenerating.value = false;
  }
}

function downloadGif() {
  if (!gifPreviewUrl.value) return;
  const a = document.createElement("a");
  a.href = gifPreviewUrl.value;
  a.download = `${props.payload?.projectName || "楼盘"}-${props.payload?.headline || "动态卖点卡"}.gif`;
  a.click();
  ElMessage.success("动态卖点 GIF 已保存，可直接拖进微信聊天窗口发送");
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      previewMode.value = "png";
      revokeGifUrl();
      loadSavedCardProfile();
    }
  }
);

watch(
  () => [props.modelValue, props.payload, advisorPhoneInput.value, advisorTitleInput.value],
  async ([open]) => {
    if (open && props.payload) {
      persistCardProfile();
      await nextTick();
      await renderPoster();
    }
  },
  { deep: true }
);

function downloadPng() {
  if (!previewDataUrl.value) return;
  const a = document.createElement("a");
  a.href = previewDataUrl.value;
  a.download = `${props.payload?.projectName || "楼盘"}-${props.payload?.headline || "专属海报"}.png`;
  a.click();
  ElMessage.success("高清海报已保存，可直接发送给客户微信");
}

async function copyShareLink() {
  const url = props.payload?.shareUrl || window.location.href;
  try {
    await navigator.clipboard.writeText(url);
    ElMessage.success("专属选房链接已复制");
  } catch {
    ElMessage.info(url);
  }
}
</script>

<template>
  <el-dialog
    v-model="visible"
    title="生成客户专属微信海报"
    width="760px"
    align-center
    destroy-on-close
  >
    <div class="poster-layout">
      <div class="poster-stage-wrap">
        <div class="poster-mode-bar">
          <el-radio-group v-model="previewMode" size="small" @change="(m: any) => m === 'gif' && !gifPreviewUrl && generateDynamicGif(false)">
            <el-radio-button value="png">
              <ImageIcon :size="13" class="re-lucide-icon" style="margin-right: 4px" />高清 PNG 海报
            </el-radio-button>
            <el-radio-button value="gif">
              <Film :size="13" class="re-lucide-icon" style="margin-right: 4px" />动态卖点 GIF（3帧）
            </el-radio-button>
          </el-radio-group>
          <span v-if="previewMode === 'gif' && gifFileSizeKb" class="gif-size-tag">{{ gifFileSizeKb }} KB</span>
        </div>

        <div class="poster-stage" v-loading="rendering || gifGenerating">
          <canvas ref="canvasRef" style="display: none" />
          <img
            v-if="previewMode === 'png' && previewDataUrl"
            :src="previewDataUrl"
            alt="客户专属海报预览"
            class="poster-img"
          />
          <img
            v-else-if="previewMode === 'gif' && gifPreviewUrl"
            :src="gifPreviewUrl"
            alt="动态卖点 GIF 卡片预览"
            class="poster-img"
          />
        </div>
      </div>

      <div class="poster-controls">
        <h4>名片信息微调</h4>
        <el-form label-position="top" size="small">
          <el-form-item label="顾问姓名">
            <el-input :model-value="advisorName" disabled />
          </el-form-item>
          <el-form-item label="展示头衔">
            <el-input v-model="advisorTitleInput" placeholder="如：海淀豪宅资深置业顾问" />
          </el-form-item>
          <el-form-item label="咨询电话 / 微信号">
            <el-input v-model="advisorPhoneInput" placeholder="填写您的真实手机或微信号（自动记住）" />
          </el-form-item>
          <el-form-item v-if="payload?.shareUrl" label="扫码直达页面（免登录）">
            <el-input :model-value="payload.shareUrl" readonly />
          </el-form-item>
        </el-form>

        <div class="poster-tips">
          <strong>双模式微信转化用法</strong>
          <p>支持导出高清 PNG 长图或纯浏览器 1 秒合成的 <strong>3 帧循环动态 GIF 卖点卡</strong>（主视觉 · 卖点参数 · 扫码预约），发微信群/私聊点击率更高；客户扫码后访客雷达将实时推送提醒。</p>
        </div>

        <div class="poster-btns">
          <el-button type="primary" style="width: 100%" @click="downloadPng">
            <Download :size="14" class="re-lucide-icon" style="margin-right: 6px" />保存高清 PNG 发微信
          </el-button>
          <el-button
            type="success"
            plain
            style="width: 100%; margin-left: 0"
            :loading="gifGenerating"
            @click="gifPreviewUrl ? downloadGif() : generateDynamicGif(true)"
          >
            <Film :size="14" class="re-lucide-icon" style="margin-right: 6px" />
            {{ gifPreviewUrl ? `下载动态卖点 GIF（${gifFileSizeKb}KB）` : "1秒生成并下载动态卖点 GIF" }}
          </el-button>
          <el-button
            v-if="payload?.shareUrl"
            style="width: 100%; margin-left: 0"
            @click="copyShareLink"
          >
            <Copy :size="14" class="re-lucide-icon" style="margin-right: 6px" />复制带追踪的客户选房链接
          </el-button>
        </div>
      </div>
    </div>
  </el-dialog>
</template>

<style scoped>
.poster-layout {
  display: grid;
  grid-template-columns: 360px 1fr;
  gap: 20px;
  align-items: start;
}

.poster-stage-wrap {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.poster-mode-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.gif-size-tag {
  font-size: 11.5px;
  font-weight: 600;
  color: #059669;
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  padding: 2px 8px;
  border-radius: 99px;
}

.poster-stage {
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 12px;
  display: flex;
  justify-content: center;
  min-height: 520px;
}

.poster-img {
  width: 100%;
  max-width: 336px;
  height: auto;
  border-radius: 8px;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14);
}

.poster-controls h4 {
  margin: 0 0 12px;
  font-size: 14px;
  font-weight: 600;
  color: #0f172a;
}

.poster-tips {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 12.5px;
  color: #475569;
  line-height: 1.55;
  margin-bottom: 16px;
}

.poster-tips strong {
  display: block;
  margin-bottom: 4px;
  color: #0f172a;
}

.poster-tips p {
  margin: 0;
}

.poster-btns {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
</style>
