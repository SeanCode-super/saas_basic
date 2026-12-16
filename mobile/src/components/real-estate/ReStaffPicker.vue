<script setup lang="ts">
import { computed, ref } from "vue";
import AppIcon from "../ui/AppIcon.vue";

export interface StaffOption {
  userId: number;
  userName: string;
  deptName?: string;
}

const props = withDefaults(
  defineProps<{
    modelValue: number | null | undefined;
    options: StaffOption[];
    placeholder?: string;
    title?: string;
    clearable?: boolean;
  }>(),
  {
    placeholder: "选择或搜索人员",
    title: "选择人员",
    clearable: false
  }
);

const emit = defineEmits<{
  (e: "update:modelValue", value: number | null): void;
  (e: "change", option: StaffOption | null): void;
}>();

const open = ref(false);
const query = ref("");

const selectedOption = computed(() =>
  props.options.find((o) => Number(o.userId) === Number(props.modelValue)) || null
);

const filteredOptions = computed(() => {
  const kw = query.value.trim().toLowerCase();
  if (!kw) return props.options;
  return props.options.filter((o) =>
    `${o.userName || ""} ${o.deptName || ""}`.toLowerCase().includes(kw)
  );
});

function showSheet() {
  query.value = "";
  open.value = true;
}

function choose(opt: StaffOption) {
  emit("update:modelValue", opt.userId);
  emit("change", opt);
  open.value = false;
}

function clearSelection() {
  emit("update:modelValue", null);
  emit("change", null);
}
</script>

<template>
  <view class="sp-wrap">
    <view class="sp-trigger" @click="showSheet">
      <view v-if="selectedOption" class="sp-selected">
        <view class="sp-mini-avatar">{{ (selectedOption.userName || "人").slice(0, 1) }}</view>
        <text class="sp-sel-name">{{ selectedOption.userName }}</text>
        <text v-if="selectedOption.deptName" class="sp-sel-dept">{{ selectedOption.deptName }}</text>
      </view>
      <text v-else class="sp-placeholder">{{ placeholder }}</text>
      <view class="sp-right">
        <view v-if="clearable && selectedOption" class="sp-clear" @click.stop="clearSelection">×</view>
        <text class="sp-chevron">›</text>
      </view>
    </view>

    <view v-if="open" class="modal-overlay sp-mask" @click="open = false">
      <view class="sp-sheet" @click.stop>
        <view class="sp-sheet-head">
          <text class="sp-sheet-title">{{ title }}</text>
          <button class="sp-close-btn" @click="open = false">关闭</button>
        </view>
        <view class="sp-search-box">
          <AppIcon name="search" :size="15" color="#94a3b8" />
          <input
            v-model="query"
            class="sp-search-input"
            placeholder="输入姓名或部门关键字搜索..."
            confirm-type="search"
          />
          <view v-if="query" class="sp-clear" @click="query = ''">×</view>
        </view>
        <scroll-view scroll-y class="sp-list">
          <view v-if="!filteredOptions.length" class="sp-empty">未找到匹配人员</view>
          <view
            v-for="opt in filteredOptions"
            :key="opt.userId"
            class="sp-row"
            :class="{ active: Number(modelValue) === Number(opt.userId) }"
            @click="choose(opt)"
          >
            <view class="sp-avatar">{{ (opt.userName || "人").slice(0, 1) }}</view>
            <view class="sp-row-info">
              <text class="sp-row-name">{{ opt.userName }}</text>
              <text v-if="opt.deptName" class="sp-row-dept">{{ opt.deptName }}</text>
            </view>
            <text v-if="Number(modelValue) === Number(opt.userId)" class="sp-check">✓</text>
          </view>
        </scroll-view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.sp-wrap {
  width: 100%;
}
.sp-trigger {
  min-height: 42px;
  padding: 6px 12px;
  border-radius: 10px;
  background: #f4f7fb;
  border: 1px solid #e2e8f0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  box-sizing: border-box;
}
.sp-selected {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}
.sp-mini-avatar {
  width: 24px;
  height: 24px;
  border-radius: 999px;
  background: linear-gradient(135deg, #2563eb, #38bdf8);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.sp-sel-name {
  font-size: 14px;
  font-weight: 600;
  color: #0f172a;
}
.sp-sel-dept {
  font-size: 11px;
  color: #475569;
  background: #e2e8f0;
  padding: 2px 7px;
  border-radius: 999px;
}
.sp-placeholder {
  font-size: 14px;
  color: #64748b;
  flex: 1;
}
.sp-right {
  display: flex;
  align-items: center;
  gap: 6px;
}
.sp-clear {
  width: 20px;
  height: 20px;
  border-radius: 999px;
  background: #cbd5e1;
  color: #fff;
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.sp-chevron {
  font-size: 18px;
  color: #94a3b8;
  line-height: 1;
}
.sp-mask {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: rgba(15, 23, 42, 0.45);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.sp-sheet {
  width: 100%;
  max-width: 480px;
  max-height: 76vh;
  background: #fff;
  border-radius: 20px 20px 0 0;
  padding: 16px 16px calc(20px + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  gap: 12px;
  box-sizing: border-box;
}
.sp-sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.sp-sheet-title {
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
}
.sp-close-btn {
  margin: 0;
  padding: 0 12px;
  height: 30px;
  border-radius: 999px;
  background: #f1f5f9;
  color: #475569;
  font-size: 12.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.sp-close-btn::after {
  border: none;
}
.sp-search-box {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 12px;
  border-radius: 12px;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
}
.sp-search-input {
  flex: 1;
  font-size: 14px;
  color: #0f172a;
}
.sp-list {
  max-height: 52vh;
}
.sp-empty {
  text-align: center;
  padding: 28px 0;
  color: #94a3b8;
  font-size: 13px;
}
.sp-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  margin-bottom: 6px;
  background: #f8fafc;
}
.sp-row.active {
  background: #eff6ff;
  border: 1px solid #bfdbfe;
}
.sp-avatar {
  width: 34px;
  height: 34px;
  border-radius: 999px;
  background: linear-gradient(135deg, #2563eb, #38bdf8);
  color: #fff;
  font-size: 14px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.sp-row-info {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}
.sp-row-name {
  font-size: 14.5px;
  font-weight: 600;
  color: #0f172a;
}
.sp-row-dept {
  font-size: 12px;
  color: #64748b;
  margin-top: 2px;
}
.sp-check {
  font-size: 16px;
  font-weight: 700;
  color: #2563eb;
}
</style>
