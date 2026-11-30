<script setup lang="ts">
import { computed, ref } from "vue";

export interface QuickStepOption {
  label: string;
  deltaYuan: number;
}

const props = withDefaults(
  defineProps<{
    modelValue?: number;
    placeholder?: string;
    min?: number;
    precision?: number;
    steps?: QuickStepOption[];
  }>(),
  {
    modelValue: undefined,
    placeholder: "请输入精确金额(元)",
    min: 0,
    precision: 0,
    steps: () => [
      { label: "+1万", deltaYuan: 10000 },
      { label: "+10万", deltaYuan: 100000 },
      { label: "+100万", deltaYuan: 1000000 }
    ]
  }
);

const emit = defineEmits<{
  (e: "update:modelValue", val: number | undefined): void;
}>();

const inputUnit = ref<"YUAN" | "WAN">("YUAN");

const displayVal = computed<number | undefined>({
  get() {
    if (props.modelValue === undefined || props.modelValue === null) {
      return undefined;
    }
    return inputUnit.value === "WAN"
      ? Number((props.modelValue / 10000).toFixed(4))
      : props.modelValue;
  },
  set(v) {
    if (v === undefined || v === null || Number.isNaN(v)) {
      emit("update:modelValue", undefined);
      return;
    }
    if (inputUnit.value === "WAN") {
      emit("update:modelValue", Math.round(v * 10000));
    } else {
      emit("update:modelValue", props.precision > 0 ? Number(v.toFixed(props.precision)) : Math.round(v));
    }
  }
});

const wanHint = computed(() => {
  if (props.modelValue === undefined || props.modelValue === null || props.modelValue === 0) {
    return "0 元";
  }
  const exact = props.modelValue.toLocaleString("zh-CN", { maximumFractionDigits: props.precision });
  if (Math.abs(props.modelValue) >= 10000) {
    const wan = Number((props.modelValue / 10000).toFixed(4));
    return `¥${exact} 元（约 ${wan} 万）`;
  }
  return `¥${exact} 元`;
});

function applyDelta(deltaYuan: number) {
  const base = props.modelValue ?? 0;
  const next = Math.max(props.min, base + deltaYuan);
  emit("update:modelValue", next);
}

function toggleUnit() {
  inputUnit.value = inputUnit.value === "YUAN" ? "WAN" : "YUAN";
}
</script>

<template>
  <div class="re-money-input">
    <div class="re-money-row">
      <el-input-number
        v-model="displayVal"
        :min="inputUnit === 'WAN' ? min / 10000 : min"
        :precision="inputUnit === 'WAN' ? 4 : precision"
        :step="inputUnit === 'WAN' ? 1 : 1000"
        :controls="false"
        :placeholder="inputUnit === 'WAN' ? '按万元快速换算(可精确到元)' : placeholder"
        class="re-money-number"
      />
      <el-button size="small" plain class="re-unit-switch" @click="toggleUnit">
        {{ inputUnit === "YUAN" ? "元 ⇄ 万" : "万 ⇄ 元" }}
      </el-button>
    </div>
    <div class="re-money-helper">
      <span class="re-money-readout">{{ wanHint }}</span>
      <div class="re-money-chips">
        <button
          v-for="s in steps"
          :key="s.label"
          type="button"
          class="re-step-chip"
          @click="applyDelta(s.deltaYuan)"
        >
          {{ s.label }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.re-money-input {
  width: 100%;
}

.re-money-row {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
}

.re-money-number {
  flex: 1;
}

.re-money-number :deep(.el-input__inner) {
  text-align: left;
  font-variant-numeric: tabular-nums;
}

.re-unit-switch {
  flex-shrink: 0;
  font-size: 12px;
}

.re-money-helper {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 4px;
  line-height: 1.3;
}

.re-money-readout {
  font-size: 12px;
  color: #475569;
  font-variant-numeric: tabular-nums;
}

.re-money-chips {
  display: flex;
  gap: 4px;
}

.re-step-chip {
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  color: #334155;
  border-radius: 4px;
  padding: 1px 6px;
  font-size: 11px;
  cursor: pointer;
}

.re-step-chip:hover {
  border-color: #2563eb;
  color: #2563eb;
  background: #eff6ff;
}
</style>
