<script setup lang="ts">
import {
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch
} from "vue";
import { useRoute, useRouter, type RouteLocationNormalizedLoaded } from "vue-router";
import {
  ArrowDown,
  ArrowRight,
  CircleClose,
  Close,
  Refresh,
  Remove
} from "@element-plus/icons-vue";
import { useMenuStore } from "@/stores/modules/menu";
import { matchMenuTrail } from "@/utils/menu-navigation";
import { resolveRouteTagTitle } from "@/utils/tag-title";

interface TagItem {
  title: string;
  path: string;
  rawPath: string;
  rawQuery?: Record<string, unknown>;
  routeTitle?: string;
  name?: string;
  closable: boolean;
}

const route = useRoute();
const router = useRouter();
const menuStore = useMenuStore();
const scrollRef = ref<HTMLElement | null>(null);

const fixedHome: TagItem = {
  title: "控制台首页",
  path: "/dashboard",
  rawPath: "/dashboard",
  name: "dashboard",
  closable: false
};

const visitedTags = ref<TagItem[]>([fixedHome]);
const activeThumb = ref({ x: 0, w: 0, show: false });
const contextMenuVisible = ref(false);
const contextMenuTop = ref(0);
const contextMenuLeft = ref(0);
const selectedTag = ref<TagItem | null>(null);

function computeTagTitle(path: string, query?: Record<string, unknown>, routeTitle?: string): string {
  return resolveRouteTagTitle({
    path,
    query,
    routeTitle,
    navigation: menuStore.navigation
  });
}

function normalizeTagKey(rawPath: string): string {
  const clean = (rawPath || "").replace(/\/+$/, "") || "/";
  if (clean === "/dashboard") return "/dashboard";
  const reMatch = clean.match(/^(\/apps\/real_estate\/[^/]+\/[^/]+)(?:\/\d+)?$/);
  return reMatch ? reMatch[1] : clean;
}

function addTag(r: RouteLocationNormalizedLoaded) {
  if (!r.path || r.path === "/" || r.path === "/login") return;

  const fullPath = r.fullPath || r.path;
  const tagKey = normalizeTagKey(r.path);
  const routeTitle = typeof r.meta?.title === "string" ? r.meta.title : r.name ? String(r.name) : undefined;
  const title = computeTagTitle(tagKey, r.query as Record<string, unknown>, routeTitle);
  const existing = visitedTags.value.find((t) => normalizeTagKey(t.rawPath) === tagKey);
  if (!existing) {
    visitedTags.value.push({
      title,
      path: fullPath,
      rawPath: r.path,
      rawQuery: r.query as Record<string, unknown>,
      routeTitle,
      name: r.name ? String(r.name) : undefined,
      closable: tagKey !== "/dashboard"
    });
  } else {
    existing.title = title;
    existing.path = fullPath;
    existing.rawPath = r.path;
    existing.rawQuery = r.query as Record<string, unknown>;
  }
}

function syncTagSpringThumb() {
  void nextTick(() => {
    const container = scrollRef.value;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>(".tags-view-item.is-active");
    if (!activeEl) {
      activeThumb.value.show = false;
      return;
    }
    activeThumb.value = {
      x: activeEl.offsetLeft,
      w: activeEl.offsetWidth,
      show: true
    };
  });
}

function scrollActiveTagIntoView() {
  void nextTick(() => {
    const activeEl = scrollRef.value?.querySelector<HTMLElement>(".tags-view-item.is-active");
    activeEl?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    syncTagSpringThumb();
  });
}

watch(
  () => route.fullPath,
  () => {
    addTag(route);
    scrollActiveTagIntoView();
  },
  { immediate: true }
);

watch(
  () => menuStore.navigation,
  () => {
    // Remove finance/customer record tabs as soon as this identity or job loses the corresponding page.
    visitedTags.value = visitedTags.value.filter((tag) => !tag.rawPath.startsWith("/apps/real_estate/") ||
      matchMenuTrail(menuStore.navigation, tag.rawPath, tag.rawQuery || {}).length > 0);
    visitedTags.value.forEach((tag) => {
      if (tag.rawPath !== "/dashboard") {
        tag.title = computeTagTitle(tag.rawPath, tag.rawQuery, tag.routeTitle);
      }
    });
  }
);

function handleWheelScroll(e: WheelEvent) {
  const el = scrollRef.value;
  if (!el || el.scrollWidth <= el.clientWidth) return;
  if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
    e.preventDefault();
    el.scrollLeft += e.deltaY;
  }
}

function handleTagShortcut(e: KeyboardEvent) {
  if (e.altKey && e.key.toLowerCase() === "w") {
    const current = getActiveTag();
    if (current.closable) {
      e.preventDefault();
      handleCloseTag(current);
    }
  }
}

onMounted(() => {
  window.addEventListener("keydown", handleTagShortcut);
  syncTagSpringThumb();
  window.setTimeout(syncTagSpringThumb, 120);
});

function isActive(tag: TagItem) {
  return normalizeTagKey(route.path) === normalizeTagKey(tag.rawPath);
}

function handleSelectTag(tag: TagItem) {
  if (!isActive(tag)) {
    router.push(tag.path);
  }
}

function handleCloseTag(tag: TagItem, e?: Event) {
  if (e) e.stopPropagation();
  const idx = visitedTags.value.findIndex((t) => t.path === tag.path);
  if (idx === -1) return;

  visitedTags.value.splice(idx, 1);
  if (isActive(tag)) {
    const nextTag = visitedTags.value[idx] || visitedTags.value[idx - 1] || fixedHome;
    router.push(nextTag.path);
  }
}

function getActiveTag(): TagItem {
  return visitedTags.value.find((t) => isActive(t)) ?? fixedHome;
}

function openContextMenu(tag: TagItem, e: MouseEvent) {
  e.preventDefault();
  e.stopPropagation();
  selectedTag.value = tag;
  const menuWidth = 168;
  const menuHeight = tag.closable ? 208 : 172;
  const margin = 8;
  const maxLeft = Math.max(margin, window.innerWidth - menuWidth - margin);
  const maxTop = Math.max(margin, window.innerHeight - menuHeight - margin);
  contextMenuLeft.value = Math.min(Math.max(margin, e.clientX), maxLeft);
  contextMenuTop.value = Math.min(Math.max(margin, e.clientY + 6), maxTop);
  contextMenuVisible.value = true;
}

function closeContextMenu() {
  contextMenuVisible.value = false;
}

function handleEscapeKey(e: KeyboardEvent) {
  if (e.key === "Escape") {
    closeContextMenu();
  }
}

function bindGlobalDismissListeners() {
  document.addEventListener("click", closeContextMenu);
  window.addEventListener("scroll", closeContextMenu, true);
  window.addEventListener("resize", closeContextMenu);
  window.addEventListener("keydown", handleEscapeKey);
}

function unbindGlobalDismissListeners() {
  document.removeEventListener("click", closeContextMenu);
  window.removeEventListener("scroll", closeContextMenu, true);
  window.removeEventListener("resize", closeContextMenu);
  window.removeEventListener("keydown", handleEscapeKey);
}

watch(contextMenuVisible, (val) => {
  if (val) {
    bindGlobalDismissListeners();
  } else {
    unbindGlobalDismissListeners();
  }
});

onBeforeUnmount(() => {
  unbindGlobalDismissListeners();
  window.removeEventListener("keydown", handleTagShortcut);
});

async function refreshSelectedTag(targetTag?: TagItem) {
  const target = targetTag ?? selectedTag.value ?? getActiveTag();
  closeContextMenu();
  if (!target) return;
  if (!isActive(target)) {
    await router.push(target.path);
  }
  window.dispatchEvent(new CustomEvent("sb-refresh-active-view"));
}

function closeSelectedTag() {
  const target = selectedTag.value;
  closeContextMenu();
  if (target?.closable) {
    handleCloseTag(target);
  }
}

function closeOtherTags(targetTag?: TagItem) {
  const target = targetTag ?? selectedTag.value ?? getActiveTag();
  closeContextMenu();
  visitedTags.value = visitedTags.value.filter(
    (t) => !t.closable || t.path === target.path
  );
  if (!isActive(target)) {
    router.push(target.path);
  }
}

function closeRightTags() {
  const target = selectedTag.value ?? getActiveTag();
  closeContextMenu();
  const idx = visitedTags.value.findIndex((t) => t.path === target.path);
  if (idx !== -1) {
    visitedTags.value = visitedTags.value.filter((t, i) => !t.closable || i <= idx);
    if (!visitedTags.value.some((t) => isActive(t))) {
      router.push(target.path);
    }
  }
}

function closeAllTags() {
  closeContextMenu();
  visitedTags.value = [fixedHome];
  router.push(fixedHome.path);
}

async function handleToolbarCommand(command: string | number | Record<string, unknown>) {
  const activeTag = getActiveTag();
  if (command === "refresh") {
    await refreshSelectedTag(activeTag);
  } else if (command === "closeOthers") {
    closeOtherTags(activeTag);
  } else if (command === "closeAll") {
    closeAllTags();
  }
}
</script>

<template>
  <div class="tags-view-container">
    <div ref="scrollRef" class="tags-view-scroll" @wheel="handleWheelScroll">
      <span
        class="tags-spring-thumb"
        :class="{ 'is-visible': activeThumb.show }"
        :style="{
          transform: `translate3d(${activeThumb.x}px, -50%, 0)`,
          width: `${activeThumb.w}px`
        }"
        aria-hidden="true"
      />
      <TransitionGroup name="tag-chip">
        <div
          v-for="tag in visitedTags"
          :key="tag.path"
          class="tags-view-item"
          :class="{ 'is-active': isActive(tag) }"
          :title="`${tag.title}（中键关闭 / Alt+W 关闭当前）`"
          @click="handleSelectTag(tag)"
          @auxclick.middle.prevent="tag.closable && handleCloseTag(tag, $event)"
          @contextmenu="openContextMenu(tag, $event)"
        >
          <span class="tag-dot" v-if="isActive(tag)" />
          <span class="tag-title">{{ tag.title }}</span>
          <el-icon
            v-if="tag.closable"
            class="tag-close-btn"
            @click="handleCloseTag(tag, $event)"
          >
            <Close />
          </el-icon>
        </div>
      </TransitionGroup>
    </div>

    <!-- 右侧标签快捷操作下拉 -->
    <el-dropdown class="tags-view-actions" trigger="click" @command="handleToolbarCommand">
      <button type="button" class="tags-action-trigger" title="标签页操作" aria-label="标签页操作">
        <el-icon><ArrowDown /></el-icon>
      </button>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item command="refresh">
            <el-icon><Refresh /></el-icon>
            <span>刷新当前页</span>
          </el-dropdown-item>
          <el-dropdown-item command="closeOthers">
            <el-icon><CircleClose /></el-icon>
            <span>关闭其他标签</span>
          </el-dropdown-item>
          <el-dropdown-item command="closeAll" divided>
            <el-icon><Remove /></el-icon>
            <span>全部关闭</span>
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>

    <!-- 右键快捷菜单：Teleport 到 body，避免被祖先 backdrop-filter 劫持 position: fixed 坐标系 -->
    <Teleport to="body">
      <ul
        v-show="contextMenuVisible"
        :style="{ left: `${contextMenuLeft}px`, top: `${contextMenuTop}px` }"
        class="context-menu"
        role="menu"
        @contextmenu.prevent
      >
        <li role="menuitem" @click="refreshSelectedTag()">
          <el-icon><Refresh /></el-icon>
          <span>刷新当前页</span>
        </li>
        <li v-if="selectedTag?.closable" role="menuitem" @click="closeSelectedTag">
          <el-icon><Close /></el-icon>
          <span>关闭此标签</span>
        </li>
        <li role="menuitem" @click="closeOtherTags()">
          <el-icon><CircleClose /></el-icon>
          <span>关闭其他标签</span>
        </li>
        <li role="menuitem" @click="closeRightTags">
          <el-icon><ArrowRight /></el-icon>
          <span>关闭右侧标签</span>
        </li>
        <li role="menuitem" class="danger-item" @click="closeAllTags">
          <el-icon><Remove /></el-icon>
          <span>全部关闭</span>
        </li>
      </ul>
    </Teleport>
  </div>
</template>

<style scoped lang="scss">
.tags-view-container {
  height: 36px;
  width: 100%;
  background: var(--sb-tier1-bg, #fafafa);
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  border-radius: 0;
  border: 0;
  border-top: 1px solid var(--sb-border-subtle, #e8ecf2);
  box-shadow: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 12px;
  position: relative;
  z-index: 10;
  user-select: none;
  box-sizing: border-box;
}

.tags-view-scroll {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 4px 0 4px;
  overflow-x: auto;
  scrollbar-width: none;
}

.tags-spring-thumb {
  position: absolute;
  left: 0;
  top: 50%;
  height: 26px;
  border-radius: 7px;
  background: var(--sb-stage-bg, #ffffff);
  border: 1px solid var(--sb-border-subtle, #e2e8f0);
  box-shadow: 0 2px 6px -1px rgba(15, 23, 42, 0.08), 0 0 0 1px rgba(15, 23, 42, 0.02);
  pointer-events: none;
  z-index: 0;
  opacity: 0;
  transition:
    transform 300ms cubic-bezier(0.34, 1.28, 0.64, 1),
    width 260ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 150ms ease;
  will-change: transform, width;

  &.is-visible {
    opacity: 1;
  }
}

.tag-chip-enter-active,
.tag-chip-leave-active {
  transition: opacity 180ms ease, transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}
.tag-chip-enter-from,
.tag-chip-leave-to {
  opacity: 0;
  transform: scale(0.92);
}

.tags-view-actions {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
}

.tags-action-trigger {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--sb-text-muted, #64748b);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
  transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;

  &:hover {
    color: var(--sb-text-primary, #0f172a);
    border-color: var(--sb-border-subtle);
    background: var(--sb-stage-bg, #ffffff);
  }
}

.tags-view-scroll::-webkit-scrollbar {
  display: none;
}

.tags-view-item {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  height: 26px;
  line-height: 26px;
  border: 1px solid transparent;
  color: var(--sb-text-muted, #64748b);
  background: transparent;
  padding: 0 10px;
  font-size: 12px;
  font-weight: 500;
  border-radius: 7px;
  box-shadow: none;
  cursor: pointer;
  transition: color 150ms ease, background 150ms ease;
  white-space: nowrap;
  gap: 6px;

  &:hover:not(.is-active) {
    color: var(--sb-text-primary);
    background: rgba(15, 23, 42, 0.045);
  }

  &.is-active {
    background: transparent;
    color: var(--sb-primary-color, #1677ff);
    border-color: transparent;
    box-shadow: none;
    font-weight: 650;

    .tag-dot {
      background: var(--sb-primary-color, #1677ff);
      box-shadow: 0 0 0 2.5px var(--sb-primary-weak, rgba(22, 119, 255, 0.22));
    }

    .tag-close-btn {
      color: var(--sb-text-muted, #64748b);

      &:hover {
        background: var(--sb-primary-weak);
        color: var(--sb-primary-color);
      }
    }
  }
}

.tag-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--sb-primary-color, #2563eb);
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.2);
}

.tag-title {
  max-width: 150px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tag-close-btn {
  font-size: 11px;
  border-radius: 4px;
  padding: 1px;
  color: var(--sb-text-disabled, #94a3b8);
  transition: all 0.12s ease;

  &:hover {
    background: var(--sb-badge-primary-bg);
    color: var(--sb-badge-primary-text);
  }
}

.context-menu {
  position: fixed;
  background: var(--el-bg-color-overlay, rgba(255, 255, 255, 0.96));
  backdrop-filter: blur(20px) saturate(160%);
  -webkit-backdrop-filter: blur(20px) saturate(160%);
  border-radius: 12px;
  box-shadow:
    0 12px 32px -4px rgb(15 23 42 / 0.14),
    0 0 0 1px rgb(15 23 42 / 0.04);
  border: 1px solid var(--sb-border-color, #cbd5e1);
  padding: 6px;
  margin: 0;
  list-style: none;
  z-index: 9999;
  min-width: 156px;
  box-sizing: border-box;
}

.context-menu li {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 12.5px;
  color: var(--sb-text-primary, #1e293b);
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}

.context-menu li:hover {
  background: var(--el-fill-color-light, #f1f5f9);
  color: var(--el-color-primary, #2563eb);
}

.context-menu li.danger-item:hover {
  color: var(--el-color-danger, #dc2626);
  background: var(--el-color-danger-light-9, #fef2f2);
}

@media (max-width: 760px) {
  .tags-view-container {
    display: none !important;
  }
}
</style>
