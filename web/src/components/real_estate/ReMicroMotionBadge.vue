<script setup lang="ts">
defineProps<{
  variant: "ai-wave" | "radar-pulse" | "live-dot";
  label?: string;
}>();
</script>

<template>
  <span class="re-mm-wrap" :class="`is-${variant}`">
    <span v-if="variant === 'ai-wave'" class="re-mm-wave" aria-hidden="true">
      <i /><i /><i /><i />
    </span>
    <span v-else-if="variant === 'radar-pulse'" class="re-mm-radar" aria-hidden="true">
      <i class="ring" />
      <i class="core" />
    </span>
    <span v-else class="re-mm-live" aria-hidden="true">
      <i class="ring" />
      <i class="core" />
    </span>
    <span v-if="label" class="re-mm-label">{{ label }}</span>
  </span>
</template>

<style scoped>
.re-mm-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1;
}
.re-mm-wave {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 12px;
}
.re-mm-wave i {
  display: block;
  width: 2.5px;
  height: 12px;
  border-radius: 99px;
  background: var(--sb-primary-color, #1677ff);
  animation: reAiWavePulse 0.9s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}
.re-mm-wave i:nth-child(2) { animation-delay: 0.14s; }
.re-mm-wave i:nth-child(3) { animation-delay: 0.28s; }
.re-mm-wave i:nth-child(4) { animation-delay: 0.42s; }

.re-mm-radar,
.re-mm-live {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 10px;
  height: 10px;
}
.re-mm-radar .core {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #ef4444;
}
.re-mm-radar .ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 1.5px solid #ef4444;
  animation: reRadarRipple 1.6s cubic-bezier(0.22, 1, 0.36, 1) infinite;
}
.re-mm-live .core {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #10b981;
}
.re-mm-live .ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 1.5px solid #10b981;
  animation: reRadarRipple 1.8s cubic-bezier(0.22, 1, 0.36, 1) infinite;
}
.re-mm-label {
  color: inherit;
}
</style>
