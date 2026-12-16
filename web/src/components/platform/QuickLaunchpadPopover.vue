<script setup lang="ts">
import { useRouter } from "vue-router";
import { industryEntries, type IndustryEntry } from "@/api/modules/industry";
import { computed, ref, watch } from "vue";
import {
  Bell,
  DataBoard,
  Document,
  Download,
  Grid,
  Monitor,
  Moon,
  Operation,
  Setting,
  Sunny
} from "@element-plus/icons-vue";
import { translate, type AppLocale } from "@/locales/messages";
import { useAuthStore } from "@/stores/modules/auth";
import { useLocaleStore } from "@/stores/modules/locale";
import {
  useThemeStore,
  type SurfaceStyle,
  type ThemeMode,
  type ThemePreset
} from "@/stores/modules/theme";

type LayoutMode = "mix" | "side" | "top";

const presetSwatches: Array<{ value: ThemePreset; color: string; labelKey: string }> = [
  { value: "standard", color: "#1677ff", labelKey: "launchpad.presetStandard" },
  { value: "graphite", color: "#334155", labelKey: "launchpad.presetGraphite" },
  { value: "sage", color: "#0f766e", labelKey: "launchpad.presetSage" },
  { value: "warm", color: "#7c5338", labelKey: "launchpad.presetWarm" },
  { value: "navy", color: "#1e3a8a", labelKey: "launchpad.presetNavy" }
];

defineProps<{
  layoutMode: LayoutMode;
}>();

const emit = defineEmits<{
  (e: "open-data-screen"): void;
  (e: "open-download-center"): void;
  (e: "open-server-monitor"): void;
  (e: "open-webhook-center"): void;
  (e: "open-api-docs"): void;
  (e: "open-settings"): void;
  (e: "change-layout", mode: LayoutMode): void;
  (e: "change-locale", locale: AppLocale): void;
}>();

const popoverVisible = ref(false);
const router = useRouter();
const installed = ref<IndustryEntry[]>([]);
watch(popoverVisible, async (open, _, onCleanup) => {
  let active = true;
  onCleanup(() => { active = false; });
  installed.value = [];
  if (!open) return;
  try {
    const list = await industryEntries();
    if (active) installed.value = list;
  } catch { /* Built-in shortcuts remain usable when the directory is unavailable. */ }
});
const authStore = useAuthStore();
const localeStore = useLocaleStore();
const themeStore = useThemeStore();

const t = (key: string) => translate(localeStore.locale, key);

const activePresetColor = computed(
  () => presetSwatches.find((item) => item.value === themeStore.preset)?.color ?? "#1677ff"
);

const quickApps = computed(() => {
  const list: Array<{
    key: string;
    label: string;
    icon: any;
    tone: string;
    event:
      | "open-data-screen"
      | "open-download-center"
      | "open-server-monitor"
      | "open-webhook-center"
      | "open-api-docs"
      | "open-settings";
  }> = [];
  if (authStore.isSuperAdmin) {
    list.push({ key: "screen", label: t("launchpad.dataScreen"), icon: DataBoard, tone: "blue", event: "open-data-screen" });
  }
  if (authStore.isSuperAdmin || authStore.hasPermission("file:object:query")) {
    list.push({ key: "download", label: t("launchpad.downloadCenter"), icon: Download, tone: "emerald", event: "open-download-center" });
  }
  if (authStore.isSuperAdmin || authStore.hasPermission("system:monitor:query")) {
    list.push({ key: "monitor", label: t("launchpad.serverMonitor"), icon: Monitor, tone: "indigo", event: "open-server-monitor" });
  }
  if (authStore.isSuperAdmin || authStore.hasPermission("integration:webhook:query")) {
    list.push({ key: "webhook", label: t("launchpad.webhookCenter"), icon: Bell, tone: "amber", event: "open-webhook-center" });
  }
  if (authStore.isSuperAdmin) {
    list.push({ key: "apidoc", label: t("launchpad.apiDocs"), icon: Document, tone: "cyan", event: "open-api-docs" });
  }
  list.push({ key: "prefs", label: t("launchpad.preferences"), icon: Setting, tone: "slate", event: "open-settings" });
  return list;
});

function triggerAction(
  event:
    | "open-data-screen"
    | "open-download-center"
    | "open-server-monitor"
    | "open-webhook-center"
    | "open-api-docs"
    | "open-settings"
) {
  popoverVisible.value = false;
  switch (event) {
    case "open-data-screen":
      emit("open-data-screen");
      break;
    case "open-download-center":
      emit("open-download-center");
      break;
    case "open-server-monitor":
      emit("open-server-monitor");
      break;
    case "open-webhook-center":
      emit("open-webhook-center");
      break;
    case "open-api-docs":
      emit("open-api-docs");
      break;
    case "open-settings":
      emit("open-settings");
      break;
  }
}

function selectTheme(mode: ThemeMode) {
  themeStore.setMode(mode);
}

function selectPreset(preset: ThemePreset) {
  themeStore.setPreset(preset);
}

function selectSurface(surface: SurfaceStyle) {
  themeStore.setSurface(surface);
}

function selectLocale(locale: AppLocale) {
  emit("change-locale", locale);
}

function selectLayout(mode: LayoutMode) {
  emit("change-layout", mode);
}
</script>

<template>
  <el-popover
    v-model:visible="popoverVisible"
    placement="bottom-end"
    :width="380"
    trigger="click"
    popper-class="launchpad-popover-panel"
  >
    <template #reference>
      <button
        type="button"
        class="launchpad-trigger-btn"
        :title="t('launchpad.hub')"
        :aria-label="t('launchpad.hub')"
      >
        <el-icon class="launchpad-trigger-icon"><Grid /></el-icon>
        <span class="launchpad-trigger-label">{{ t("launchpad.hub") }}</span>
        <span class="launchpad-theme-dot" :style="{ backgroundColor: activePresetColor }" />
      </button>
    </template>

    <div class="launchpad-body">
      <div class="launchpad-bento-grid">
        <button v-for="app in installed" :key="app.code" class="launchpad-tile" @click="popoverVisible = false; router.push('/industry/' + app.code)">
          <el-icon><Grid /></el-icon><span>{{ app.name }}</span>
        </button>
        <button
          v-for="item in quickApps"
          :key="item.key"
          type="button"
          class="launchpad-tile"
          @click="triggerAction(item.event)"
        >
          <span class="tile-icon" :class="`tone-${item.tone}`">
            <el-icon><component :is="item.icon" /></el-icon>
          </span>
          <span class="tile-label">{{ item.label }}</span>
        </button>
      </div>

      <div class="launchpad-divider" />

      <div class="launchpad-controls">
        <div class="control-row">
          <span class="control-label">
            <el-icon><component :is="themeStore.isDark ? Moon : Sunny" /></el-icon>
            {{ t("launchpad.theme") }}
          </span>
          <div class="segmented-group">
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': themeStore.mode === 'light' }"
              @click="selectTheme('light')"
            >
              {{ t("launchpad.themeLight") }}
            </button>
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': themeStore.mode === 'dark' }"
              @click="selectTheme('dark')"
            >
              {{ t("launchpad.themeDark") }}
            </button>
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': themeStore.mode === 'system' }"
              @click="selectTheme('system')"
            >
              {{ t("launchpad.themeSystem") }}
            </button>
          </div>
        </div>

        <div class="control-row">
          <span class="control-label">
            <el-icon><Operation /></el-icon>
            {{ t("launchpad.locale") }}
          </span>
          <div class="segmented-group">
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': localeStore.locale === 'zh-CN' }"
              @click="selectLocale('zh-CN')"
            >
              简体中文
            </button>
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': localeStore.locale === 'en-US' }"
              @click="selectLocale('en-US')"
            >
              English
            </button>
          </div>
        </div>

        <div class="control-row">
          <span class="control-label">
            <el-icon><Grid /></el-icon>
            {{ t("launchpad.layout") }}
          </span>
          <div class="segmented-group">
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': layoutMode === 'top' }"
              @click="selectLayout('top')"
            >
              {{ t("launchpad.layoutTop") }}
            </button>
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': layoutMode === 'mix' }"
              @click="selectLayout('mix')"
            >
              {{ t("launchpad.layoutMix") }}
            </button>
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': layoutMode === 'side' }"
              @click="selectLayout('side')"
            >
              {{ t("launchpad.layoutSide") }}
            </button>
          </div>
        </div>

        <div class="control-row control-row--stacked">
          <span class="control-label">
            <el-icon><Operation /></el-icon>
            {{ t("launchpad.preset") }}
          </span>
          <div class="segmented-group segmented-group--preset">
            <button
              v-for="item in presetSwatches"
              :key="item.value"
              type="button"
              class="seg-btn seg-btn--swatch"
              :class="{ 'is-active': themeStore.preset === item.value }"
              :title="t(item.labelKey)"
              :aria-label="t(item.labelKey)"
              @click="selectPreset(item.value)"
            >
              <span class="swatch-dot" :style="{ backgroundColor: item.color }" />
              {{ t(item.labelKey) }}
            </button>
          </div>
        </div>

        <div class="control-row">
          <span class="control-label">
            <el-icon><Grid /></el-icon>
            {{ t("launchpad.surface") }}
          </span>
          <div class="segmented-group">
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': themeStore.surface === 'matte' }"
              @click="selectSurface('matte')"
            >
              {{ t("launchpad.surfaceMatte") }}
            </button>
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': themeStore.surface === 'glass' }"
              @click="selectSurface('glass')"
            >
              {{ t("launchpad.surfaceGlass") }}
            </button>
          </div>
        </div>

        <div class="control-row">
          <span class="control-label">
            <el-icon><Operation /></el-icon>
            {{ t("launchpad.density") }}
          </span>
          <div class="segmented-group">
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': themeStore.tableDensity === 'comfortable' }"
              @click="themeStore.setTableDensity('comfortable')"
            >
              {{ t("launchpad.densityComfortable") }}
            </button>
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': themeStore.tableDensity === 'compact' }"
              @click="themeStore.setTableDensity('compact')"
            >
              {{ t("launchpad.densityCompact") }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </el-popover>
</template>

<style scoped lang="scss">
.launchpad-trigger-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border-radius: 9px;
  border: 1px solid var(--sb-border-color, #cbd5e1);
  background: var(--sb-surface-color, rgba(255, 255, 255, 0.92));
  color: var(--sb-text-primary, #0f172a);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: all 140ms ease;

  &:hover {
    border-color: var(--sb-primary-color, #2563eb);
    color: var(--sb-primary-color, #2563eb);
    background: var(--sb-primary-weak, rgba(37, 99, 235, 0.08));
  }
}

.launchpad-trigger-icon {
  font-size: 14px;
}

.launchpad-theme-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 255, 255, 0.85);
  box-shadow: 0 0 6px rgba(15, 23, 42, 0.25);
  flex-shrink: 0;
}

.launchpad-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.launchpad-bento-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.launchpad-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 10px 6px;
  border-radius: 12px;
  border: 1px solid var(--sb-border-subtle, #e2e8f0);
  background: var(--sb-surface-soft, rgba(248, 250, 252, 0.9));
  color: var(--sb-text-secondary, #1e293b);
  cursor: pointer;
  transition: transform 140ms ease, border-color 140ms ease, background 140ms ease;

  &:hover {
    transform: translateY(-1px);
    border-color: var(--sb-primary-border, rgba(37, 99, 235, 0.35));
    background: var(--sb-primary-weak, rgba(37, 99, 235, 0.08));
  }
}

.tile-icon {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 15px;

  &.tone-blue { background: rgba(37, 99, 235, 0.12); color: #2563eb; }
  &.tone-emerald { background: rgba(5, 150, 105, 0.12); color: #059669; }
  &.tone-indigo { background: rgba(79, 70, 229, 0.12); color: #4f46e5; }
  &.tone-amber { background: rgba(217, 119, 6, 0.12); color: #d97706; }
  &.tone-cyan { background: rgba(2, 132, 199, 0.12); color: #0284c7; }
  &.tone-slate { background: rgba(71, 85, 105, 0.12); color: #475569; }
}

.tile-label {
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
}

.launchpad-divider {
  height: 1px;
  background: var(--sb-border-subtle, #e2e8f0);
}

.launchpad-controls {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.control-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.control-row--stacked {
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
}

.control-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--sb-text-tertiary, #334155);
  white-space: nowrap;
}

.segmented-group {
  display: inline-flex;
  padding: 2px;
  border-radius: 8px;
  background: var(--sb-surface-contrast, #f1f5f9);
  border: 1px solid var(--sb-border-subtle, #e2e8f0);
}

.segmented-group--preset {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 3px;
  width: 100%;
  box-sizing: border-box;
}

.seg-btn {
  padding: 4px 9px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--sb-text-muted, #475569);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: all 140ms ease;

  &.is-active {
    background: var(--sb-cta-bg, #1677ff);
    color: #ffffff;
    font-weight: 600;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.20);
  }
}

.seg-btn--swatch {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 5px 6px;
}

.swatch-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.6);
}
</style>
