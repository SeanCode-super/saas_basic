<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import Konva from "konva";
import { ElMessage } from "element-plus";
import {
  Circle as CircleIcon,
  Download,
  Hand,
  MoveUpRight,
  PenTool,
  Tag as TagIcon,
  Trash2,
  Undo2
} from "@lucide/vue";

type ToolMode = "pen" | "arrow" | "circle" | "select";

const props = defineProps<{
  imageUrl: string;
  title: string;
  highlights?: string[];
}>();

const containerRef = ref<HTMLDivElement | null>(null);
const activeTool = ref<ToolMode>("pen");
const activeColor = ref("#ef4444");
const customTagText = ref("");
const annotationCount = ref(0);

const palette = [
  { color: "#ef4444", label: "重点标红" },
  { color: "#1677ff", label: "动线蓝" },
  { color: "#059669", label: "采光通透绿" },
  { color: "#d97706", label: "赠送空间金" }
];

const presetTags = ["南北通透", "主卧独立套房", "宽景阳台", "动静分区", "U型明厨"];

let stage: Konva.Stage | null = null;
let bgLayer: Konva.Layer | null = null;
let drawLayer: Konva.Layer | null = null;
let resizeObserver: ResizeObserver | null = null;

const historyNodes: Konva.Node[] = [];
let isDrawing = false;
let currentLine: Konva.Line | null = null;
let currentArrow: Konva.Arrow | null = null;
let currentEllipse: Konva.Ellipse | null = null;
let startPt: { x: number; y: number } | null = null;

function initStage() {
  if (!containerRef.value) return;
  destroyStage();

  const width = Math.max(360, containerRef.value.clientWidth || 620);
  const height = 440;

  stage = new Konva.Stage({
    container: containerRef.value,
    width,
    height
  });

  bgLayer = new Konva.Layer();
  drawLayer = new Konva.Layer();
  stage.add(bgLayer);
  stage.add(drawLayer);

  // Crisp pure paper backdrop for clean PNG export
  bgLayer.add(
    new Konva.Rect({
      x: 0,
      y: 0,
      width,
      height,
      fill: "#ffffff"
    })
  );

  loadBackgroundImage(width, height);
  bindPointerEvents();
}

function loadBackgroundImage(stageW: number, stageH: number) {
  if (!bgLayer) return;
  const img = new window.Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    if (!bgLayer) return;
    const pad = 16;
    const availW = stageW - pad * 2;
    const availH = stageH - pad * 2;
    const natW = img.naturalWidth || 800;
    const natH = img.naturalHeight || 600;
    const scale = Math.min(availW / natW, availH / natH);
    const drawW = natW * scale;
    const drawH = natH * scale;

    bgLayer.add(
      new Konva.Image({
        image: img,
        x: (stageW - drawW) / 2,
        y: (stageH - drawH) / 2,
        width: drawW,
        height: drawH
      })
    );
    bgLayer.batchDraw();
  };
  img.src = props.imageUrl || "/floor-plans/layout-3r2h2b.svg";
}

function bindPointerEvents() {
  if (!stage || !drawLayer) return;

  stage.on("mousedown touchstart", () => {
    if (activeTool.value === "select" || !stage || !drawLayer) return;
    const pos = stage.getPointerPosition();
    if (!pos) return;
    isDrawing = true;
    startPt = pos;

    if (activeTool.value === "pen") {
      currentLine = new Konva.Line({
        stroke: activeColor.value,
        strokeWidth: 3.5,
        globalCompositeOperation: "source-over",
        lineCap: "round",
        lineJoin: "round",
        points: [pos.x, pos.y, pos.x, pos.y],
        draggable: true
      });
      drawLayer.add(currentLine);
      historyNodes.push(currentLine);
    } else if (activeTool.value === "arrow") {
      currentArrow = new Konva.Arrow({
        points: [pos.x, pos.y, pos.x + 2, pos.y + 2],
        pointerLength: 10,
        pointerWidth: 10,
        fill: activeColor.value,
        stroke: activeColor.value,
        strokeWidth: 3,
        lineCap: "round",
        draggable: true
      });
      drawLayer.add(currentArrow);
      historyNodes.push(currentArrow);
    } else if (activeTool.value === "circle") {
      currentEllipse = new Konva.Ellipse({
        x: pos.x,
        y: pos.y,
        radiusX: 4,
        radiusY: 4,
        stroke: activeColor.value,
        strokeWidth: 3,
        fill: `${activeColor.value}1c`,
        dash: [6, 4],
        draggable: true
      });
      drawLayer.add(currentEllipse);
      historyNodes.push(currentEllipse);
    }
    annotationCount.value = historyNodes.length;
  });

  stage.on("mousemove touchmove", (e) => {
    if (!isDrawing || !stage || !drawLayer || !startPt) return;
    e.evt.preventDefault();
    const pos = stage.getPointerPosition();
    if (!pos) return;

    if (activeTool.value === "pen" && currentLine) {
      currentLine.points(currentLine.points().concat([pos.x, pos.y]));
    } else if (activeTool.value === "arrow" && currentArrow) {
      currentArrow.points([startPt.x, startPt.y, pos.x, pos.y]);
    } else if (activeTool.value === "circle" && currentEllipse) {
      currentEllipse.x((startPt.x + pos.x) / 2);
      currentEllipse.y((startPt.y + pos.y) / 2);
      currentEllipse.radiusX(Math.max(6, Math.abs(pos.x - startPt.x) / 2));
      currentEllipse.radiusY(Math.max(6, Math.abs(pos.y - startPt.y) / 2));
    }
    drawLayer.batchDraw();
  });

  stage.on("mouseup touchend", () => {
    isDrawing = false;
    currentLine = null;
    currentArrow = null;
    currentEllipse = null;
    startPt = null;
  });
}

function addPitchSticker(rawText: string) {
  const txt = rawText.trim();
  if (!txt || !stage || !drawLayer) return;
  const offset = (historyNodes.length % 5) * 24;
  const label = new Konva.Label({
    x: 42 + offset,
    y: 42 + offset,
    draggable: true
  });
  label.add(
    new Konva.Tag({
      fill: activeColor.value,
      cornerRadius: 6,
      shadowColor: "rgba(15, 23, 42, 0.22)",
      shadowBlur: 8,
      shadowOffsetY: 3
    })
  );
  label.add(
    new Konva.Text({
      text: txt,
      fontSize: 13,
      fontStyle: "bold",
      fontFamily: "PingFang SC, Microsoft YaHei, sans-serif",
      padding: 7,
      fill: "#ffffff"
    })
  );
  drawLayer.add(label);
  drawLayer.batchDraw();
  historyNodes.push(label);
  annotationCount.value = historyNodes.length;
  activeTool.value = "select";
  customTagText.value = "";
}

function undoLast() {
  const node = historyNodes.pop();
  if (node) {
    node.destroy();
    drawLayer?.batchDraw();
    annotationCount.value = historyNodes.length;
  }
}

function clearAll() {
  while (historyNodes.length > 0) {
    historyNodes.pop()?.destroy();
  }
  drawLayer?.batchDraw();
  annotationCount.value = 0;
}

function exportAnnotatedPng() {
  if (!stage) return;
  try {
    const dataUrl = stage.toDataURL({ pixelRatio: 2, mimeType: "image/png" });
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `${(props.title || "户型讲盘标注").replace(/[\\/:*?"<>|]/g, "_")}_讲盘标注.png`;
    a.click();
    ElMessage.success("高清户型讲盘标注图已导出，可直接发客户微信");
  } catch (e: any) {
    ElMessage.error(e?.message || "导出标注图失败，请确认图片允许跨域导出");
  }
}

function destroyStage() {
  historyNodes.length = 0;
  annotationCount.value = 0;
  if (stage) {
    stage.destroy();
    stage = null;
    bgLayer = null;
    drawLayer = null;
  }
}

onMounted(async () => {
  await nextTick();
  initStage();
  if (containerRef.value && typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(() => {
      if (stage && containerRef.value) {
        const w = Math.max(360, containerRef.value.clientWidth);
        if (Math.abs(w - stage.width()) > 20) {
          initStage();
        }
      }
    });
    resizeObserver.observe(containerRef.value);
  }
});

watch(
  () => props.imageUrl,
  () => {
    void nextTick(() => initStage());
  }
);

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  destroyStage();
});
</script>

<template>
  <div class="fp-annotator">
    <div class="fpa-toolbar">
      <div class="fpa-tools">
        <button type="button" class="fpa-btn" :class="{ active: activeTool === 'pen' }" @click="activeTool = 'pen'">
          <PenTool :size="14" class="re-lucide-icon" /> 动线画笔
        </button>
        <button type="button" class="fpa-btn" :class="{ active: activeTool === 'arrow' }" @click="activeTool = 'arrow'">
          <MoveUpRight :size="14" class="re-lucide-icon" /> 采光箭头
        </button>
        <button type="button" class="fpa-btn" :class="{ active: activeTool === 'circle' }" @click="activeTool = 'circle'">
          <CircleIcon :size="14" class="re-lucide-icon" /> 圈重点
        </button>
        <button type="button" class="fpa-btn" :class="{ active: activeTool === 'select' }" @click="activeTool = 'select'">
          <Hand :size="14" class="re-lucide-icon" /> 拖拽移动
        </button>
      </div>

      <div class="fpa-colors">
        <button
          v-for="c in palette"
          :key="c.color"
          type="button"
          class="fpa-swatch"
          :class="{ active: activeColor === c.color }"
          :style="{ background: c.color }"
          :title="c.label"
          @click="activeColor = c.color"
        />
      </div>

      <div class="fpa-actions">
        <el-button size="small" :disabled="annotationCount === 0" @click="undoLast">
          <Undo2 :size="13" class="re-lucide-icon" style="margin-right: 4px" />撤销
        </el-button>
        <el-button size="small" :disabled="annotationCount === 0" @click="clearAll">
          <Trash2 :size="13" class="re-lucide-icon" style="margin-right: 4px" />清空
        </el-button>
        <el-button size="small" type="primary" @click="exportAnnotatedPng">
          <Download :size="13" class="re-lucide-icon" style="margin-right: 4px" />导出讲盘图
        </el-button>
      </div>
    </div>

    <!-- 一键投放可拖拽卖点贴纸 -->
    <div class="fpa-stickers">
      <span class="fpa-sticker-lbl"><TagIcon :size="13" class="re-lucide-icon" /> 一键贴卖点（可拖动）：</span>
      <button
        v-for="t in [...(highlights || []).slice(0, 3), ...presetTags].filter((v, i, arr) => arr.indexOf(v) === i).slice(0, 6)"
        :key="t"
        type="button"
        class="fpa-chip"
        @click="addPitchSticker(t)"
      >
        + {{ t }}
      </button>
      <div class="fpa-custom-tag">
        <el-input
          v-model="customTagText"
          size="small"
          placeholder="自定义标注（如：实得6.8m）"
          style="width: 170px"
          @keyup.enter="addPitchSticker(customTagText)"
        />
        <el-button size="small" plain :disabled="!customTagText.trim()" @click="addPitchSticker(customTagText)">贴上</el-button>
      </div>
    </div>

    <div
      ref="containerRef"
      class="fpa-stage-box"
      :class="{ 'is-grab': activeTool === 'select' }"
    />
    <div class="fpa-hint">
      提示：使用「动线画笔 / 采光箭头 / 圈重点」直接在户型图上涂画，或点击上方卖点贴纸后拖动到对应房间，点「导出讲盘图」生成 2 倍高清 PNG 发给客户。
    </div>
  </div>
</template>

<style scoped>
.fp-annotator {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.fpa-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 8px 10px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
}
.fpa-tools,
.fpa-colors,
.fpa-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.fpa-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 7px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #334155;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 140ms var(--sb-ease-out, ease);
}
.fpa-btn:hover { border-color: var(--sb-primary-color, #1677ff); color: var(--sb-primary-color, #1677ff); }
.fpa-btn.active {
  background: var(--sb-primary-color, #1677ff);
  border-color: var(--sb-primary-color, #1677ff);
  color: #ffffff;
}
.fpa-swatch {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 2px solid #ffffff;
  box-shadow: 0 0 0 1px #cbd5e1;
  cursor: pointer;
  transition: transform 120ms ease;
}
.fpa-swatch.active {
  transform: scale(1.18);
  box-shadow: 0 0 0 2px #0f172a;
}
.fpa-stickers {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding: 6px 10px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
}
.fpa-sticker-lbl {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-weight: 600;
  color: #475569;
}
.fpa-chip {
  padding: 3px 8px;
  border-radius: 99px;
  border: 1px solid #dbeafe;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.fpa-chip:hover { background: #dbeafe; }
.fpa-custom-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}
.fpa-stage-box {
  width: 100%;
  min-height: 440px;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  overflow: hidden;
  cursor: crosshair;
}
.fpa-stage-box.is-grab {
  cursor: grab;
}
.fpa-hint {
  font-size: 11.5px;
  color: #64748b;
}
</style>
