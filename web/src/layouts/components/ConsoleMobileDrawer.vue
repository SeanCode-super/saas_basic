<script setup lang="ts">
import { Close, Setting, SwitchButton, User } from "@element-plus/icons-vue";
import TianshuLogo from "@/components/brand/TianshuLogo.vue";
import NavigationAtlas from "@/components/platform/NavigationAtlas.vue";
import type { MenuNavItem } from "@/stores/modules/menu";

const props = defineProps<{
  visible: boolean;
  apps: MenuNavItem[];
  activeCode?: string;
  userInitial: string;
  userName: string;
  tenantName: string;
}>();

const emit = defineEmits<{
  (e: "update:visible", val: boolean): void;
  (e: "select", item: { id: string | number; code: string; title: string; path?: string; query?: Record<string, string>; children?: unknown[] }): void;
  (e: "open-profile"): void;
  (e: "open-settings"): void;
  (e: "logout"): void;
}>();
</script>

<template>
  <el-drawer
    :model-value="props.visible"
    direction="ltr"
    size="300px"
    :with-header="false"
    class="console-shell__mobile-drawer"
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="mobile-drawer__content">
      <div class="mobile-drawer__header">
        <TianshuLogo :size="24" show-text />
        <button
          class="mobile-drawer__close-btn"
          aria-label="关闭导航"
          @click="emit('update:visible', false)"
        >
          <el-icon><Close /></el-icon>
        </button>
      </div>

      <div class="mobile-drawer__user-card">
        <span class="mobile-drawer__user-avatar">{{ props.userInitial }}</span>
        <div class="mobile-drawer__user-info">
          <span class="mobile-drawer__user-name">{{ props.userName }}</span>
          <span class="mobile-drawer__tenant-badge">{{ props.tenantName }}</span>
        </div>
      </div>

      <div class="mobile-drawer__body">
        <NavigationAtlas
          :apps="props.apps"
          :active-code="props.activeCode"
          compact
          @select="emit('select', $event)"
        />
      </div>

      <div class="mobile-drawer__footer">
        <button class="mobile-drawer__footer-btn" @click="emit('update:visible', false); emit('open-profile')">
          <el-icon><User /></el-icon>
          <span>个人中心</span>
        </button>
        <button class="mobile-drawer__footer-btn" @click="emit('update:visible', false); emit('open-settings')">
          <el-icon><Setting /></el-icon>
          <span>偏好设置</span>
        </button>
        <button class="mobile-drawer__footer-btn is-logout" @click="emit('update:visible', false); emit('logout')">
          <el-icon><SwitchButton /></el-icon>
          <span>退出</span>
        </button>
      </div>
    </div>
  </el-drawer>
</template>

<style scoped lang="scss" src="./console-mobile-drawer.scss"></style>
