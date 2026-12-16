<script setup lang="ts">
import { Check, RefreshRight } from "@element-plus/icons-vue";
import { useThemeStore, type ThemePreset } from "@/stores/modules/theme";

const presetOptions: Array<{ value: ThemePreset; label: string; color: string }> = [
  { value: "standard", label: "商务蓝", color: "#1677ff" },
  { value: "graphite", label: "极简石墨", color: "#334155" },
  { value: "sage", label: "青黛护眼", color: "#0f766e" },
  { value: "warm", label: "暖纸护眼", color: "#7c5338" },
  { value: "navy", label: "深海藏蓝", color: "#1e3a8a" }
];

const props = defineProps<{
  visible: boolean;
  layoutMode: "mix" | "side" | "top";
  showBreadcrumbs: boolean;
  sidebarAccordion: boolean;
  enableWatermark: boolean;
  isPlatformScope: boolean;
}>();

const emit = defineEmits<{
  (e: "update:visible", val: boolean): void;
  (e: "set-layout-mode", mode: "mix" | "side" | "top"): void;
  (e: "toggle-breadcrumbs", val: string | number | boolean): void;
  (e: "toggle-sidebar-accordion", val: string | number | boolean): void;
  (e: "toggle-watermark", val: string | number | boolean): void;
  (e: "reset"): void;
}>();

const themeStore = useThemeStore();
</script>

<template>
  <el-drawer
    :model-value="props.visible"
    title="系统偏好与布局设置"
    size="420px"
    popper-class="console-shell__settings-drawer"
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="layout-drawer">
      <div class="layout-drawer__section">
        <div class="layout-drawer__section-header">
          <h4>导航布局模式</h4>
          <span class="layout-drawer__section-hint">选择最适合您工作流的菜单呈现方式</span>
        </div>

        <div class="layout-mode-cards">
          <div
            class="layout-mode-card"
            :class="{ 'is-active': props.layoutMode === 'mix' }"
            @click="emit('set-layout-mode', 'mix')"
          >
            <div class="layout-mode-card__preview preview--mix">
              <div class="preview__bar-top">
                <div class="preview__brand-dot" />
                <div class="preview__nav-pill" />
                <div class="preview__nav-pill" />
              </div>
              <div class="preview__split">
                <div class="preview__rail-sub">
                  <div class="preview__line" />
                  <div class="preview__line is-short" />
                </div>
                <div class="preview__body-content">
                  <div class="preview__card" />
                </div>
              </div>
            </div>
            <div class="layout-mode-card__body">
              <div class="layout-mode-card__title-row">
                <strong>顶层主域置顶模式 (Top-Side Mix)</strong>
                <span class="card-badge is-recommend">企业推荐</span>
              </div>
              <p>日常业务、组织与管理等顶层分组置于顶部，左侧专注具体功能</p>
            </div>
            <el-icon v-if="props.layoutMode === 'mix'" class="layout-mode-card__check"><Check /></el-icon>
          </div>

          <div
            class="layout-mode-card"
            :class="{ 'is-active': props.layoutMode === 'side' }"
            @click="emit('set-layout-mode', 'side')"
          >
            <div class="layout-mode-card__preview preview--side">
              <div class="preview__rail-full">
                <div class="preview__brand-dot" />
                <div class="preview__line" />
                <div class="preview__line" />
                <div class="preview__line is-short" />
              </div>
              <div class="preview__body-full">
                <div class="preview__bar-sub" />
                <div class="preview__body-content">
                  <div class="preview__card" />
                </div>
              </div>
            </div>
            <div class="layout-mode-card__body">
              <div class="layout-mode-card__title-row">
                <strong>左侧多级折叠树模式 (Sidebar Tree)</strong>
                <span class="card-badge">经典树形</span>
              </div>
              <p>日常业务、组织与管理等分组作为左侧一级折叠菜单，支持整树展开/收起</p>
            </div>
            <el-icon v-if="props.layoutMode === 'side'" class="layout-mode-card__check"><Check /></el-icon>
          </div>

          <div
            class="layout-mode-card"
            :class="{ 'is-active': props.layoutMode === 'top' }"
            @click="emit('set-layout-mode', 'top')"
          >
            <div class="layout-mode-card__preview preview--top">
              <div class="preview__bar-top is-full">
                <div class="preview__brand-dot" />
                <div class="preview__nav-pill" />
                <div class="preview__nav-pill" />
                <div class="preview__nav-pill" />
              </div>
              <div class="preview__body-full">
                <div class="preview__body-content">
                  <div class="preview__card" />
                </div>
              </div>
            </div>
            <div class="layout-mode-card__body">
              <div class="layout-mode-card__title-row">
                <strong>顶部菜单模式</strong>
                <span class="card-badge">最大画布</span>
              </div>
              <p>主菜单置顶展开，完全隐藏侧边栏，最大化横向工作区空间</p>
            </div>
            <el-icon v-if="props.layoutMode === 'top'" class="layout-mode-card__check"><Check /></el-icon>
          </div>
        </div>
      </div>

      <el-divider />

      <div class="layout-drawer__section">
        <div class="layout-drawer__section-header">
          <h4>界面显示与交互特性</h4>
        </div>

        <div class="layout-drawer__toggles">
          <div class="layout-toggle-row">
            <div class="toggle-meta">
              <span class="toggle-title">外观深浅主题</span>
              <span class="toggle-desc">一键切换浅色、暗夜深色或跟随操作系统自动适配</span>
            </div>
            <el-radio-group
              :model-value="themeStore.mode"
              size="small"
              @update:model-value="themeStore.setMode($event === 'dark' ? 'dark' : $event === 'system' ? 'system' : 'light')"
            >
              <el-radio-button value="light">浅色</el-radio-button>
              <el-radio-button value="dark">深色</el-radio-button>
              <el-radio-button value="system">自动</el-radio-button>
            </el-radio-group>
          </div>

          <div class="layout-toggle-row layout-toggle-row--stacked">
            <div class="toggle-meta">
              <span class="toggle-title">品牌主题配色</span>
              <span class="toggle-desc">按人因视觉精选：商务蓝、极简石墨、青黛护眼、暖纸护眼与深海藏蓝</span>
            </div>
            <div class="preset-chip-grid">
              <button
                v-for="item in presetOptions"
                :key="item.value"
                type="button"
                class="preset-chip"
                :class="{ 'is-active': themeStore.preset === item.value }"
                @click="themeStore.setPreset(item.value)"
              >
                <span class="preset-chip__dot" :style="{ backgroundColor: item.color }" />
                <span>{{ item.label }}</span>
              </button>
            </div>
          </div>

          <div class="layout-toggle-row">
            <div class="toggle-meta">
              <span class="toggle-title">空间画布质感</span>
              <span class="toggle-desc">默认推荐 Linear 级一体无界实底画布，可切换通透毛玻璃</span>
            </div>
            <el-radio-group
              :model-value="themeStore.surface"
              size="small"
              @update:model-value="themeStore.setSurface($event === 'glass' ? 'glass' : 'matte')"
            >
              <el-radio-button value="matte">一体实底</el-radio-button>
              <el-radio-button value="glass">流光玻璃</el-radio-button>
            </el-radio-group>
          </div>

          <div class="layout-toggle-row">
            <div class="toggle-meta">
              <span class="toggle-title">全局数据表行密度</span>
              <span class="toggle-desc">紧凑模式可在同屏多展示约 30% 台账与审批数据行</span>
            </div>
            <el-radio-group
              :model-value="themeStore.tableDensity"
              size="small"
              @update:model-value="themeStore.setTableDensity($event === 'compact' ? 'compact' : 'comfortable')"
            >
              <el-radio-button value="comfortable">舒适</el-radio-button>
              <el-radio-button value="compact">紧凑</el-radio-button>
            </el-radio-group>
          </div>

          <div class="layout-toggle-row">
            <div class="toggle-meta">
              <span class="toggle-title">显示面包屑导航</span>
              <span class="toggle-desc">在顶栏或工作区顶部展示当前所在功能层级路径</span>
            </div>
            <el-switch :model-value="props.showBreadcrumbs" @change="emit('toggle-breadcrumbs', $event)" />
          </div>

          <div class="layout-toggle-row">
            <div class="toggle-meta">
              <span class="toggle-title">侧栏手风琴模式</span>
              <span class="toggle-desc">开启时保持单菜单聚焦，展开新菜单自动收起其他；默认关闭，支持多菜单同时展开与自由折叠</span>
            </div>
            <el-switch :model-value="props.sidebarAccordion" @change="emit('toggle-sidebar-accordion', $event)" />
          </div>

          <div class="layout-toggle-row">
            <div class="toggle-meta">
              <span class="toggle-title">全局防截屏安全水印</span>
              <span class="toggle-desc">
                {{
                  props.isPlatformScope
                    ? "在系统全屏工作区浮现操作人与租户名称的半透明防泄密水印"
                    : "在系统全屏工作区浮现操作人与企业名称的半透明防泄密水印"
                }}
              </span>
            </div>
            <el-switch :model-value="props.enableWatermark" @change="emit('toggle-watermark', $event)" />
          </div>
        </div>
      </div>

      <el-divider />

      <div class="layout-drawer__actions">
        <el-button :icon="RefreshRight" plain @click="emit('reset')">恢复默认设置</el-button>
        <el-button type="primary" @click="emit('update:visible', false)">完成</el-button>
      </div>
    </div>
  </el-drawer>
</template>

<style scoped lang="scss" src="./console-preferences-drawer.scss"></style>
