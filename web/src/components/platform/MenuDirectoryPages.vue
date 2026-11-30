<script setup lang="ts">
import type { MenuNavItem } from "@/stores/modules/menu";
import { useRoute } from "vue-router";

defineProps<{ nodes: MenuNavItem[] }>();
defineEmits<{ select: [item: MenuNavItem] }>();
const route = useRoute();
function containsCurrent(node: MenuNavItem): boolean {
  return (Boolean(node.path) && (route.path === node.path || route.path.startsWith(node.path + "/")))
    || node.children.some(containsCurrent);
}
</script>

<template>
  <div class="directory-pages">
    <template v-for="node in nodes" :key="node.id">
      <details v-if="node.children.length" :open="containsCurrent(node)">
        <summary>{{ node.title }}</summary>
        <MenuDirectoryPages :nodes="node.children" @select="$emit('select', $event)" />
      </details>
      <button v-else-if="node.path" type="button" :aria-current="containsCurrent(node) ? 'page' : undefined"
              @click="$emit('select', node)">{{ node.title }}</button>
    </template>
  </div>
</template>

<style scoped>
.directory-pages { display: grid; gap: 2px; }
.directory-pages .directory-pages { margin-inline-start: 12px; }
.directory-pages summary, .directory-pages button { padding: 6px 10px; cursor: pointer; font: inherit; color: inherit; }
.directory-pages button { border: 0; background: transparent; text-align: left; }
.directory-pages button:hover, .directory-pages button[aria-current="page"] { color: var(--el-color-primary); background: var(--el-fill-color-light); }
</style>
