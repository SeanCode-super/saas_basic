<script setup lang="ts">
import { ref } from "vue";
import {
  roomTypes,
  measurementFields,
  projectFieldGroups,
  type ProjectDossier,
  type OpeningRoom,
  type BuildingProfile
} from "../../../../shared/real-estate/project";

const props = defineProps<{ modelValue: ProjectDossier; editable?: boolean; rooms?: OpeningRoom[] }>();
const emit = defineEmits<{
  (e: "update:modelValue", v: ProjectDossier): void;
  (e: "update:rooms", v: OpeningRoom[]): void;
}>();

const open = ref<string>(props.editable ? "" : projectFieldGroups[0]?.label || "");

const groupAccents = ["#2563eb", "#0ea5e9", "#8b5cf6", "#10b981", "#f59e0b"];

const buildingFields: { key: keyof BuildingProfile; label: string; numeric?: boolean }[] = [
  { key: "code", label: "楼栋编号" },
  { key: "phase", label: "分期" },
  { key: "permit", label: "本栋预售证" },
  { key: "useType", label: "物业类型" },
  { key: "floors", label: "地上层数", numeric: true },
  { key: "undergroundFloors", label: "地下层数", numeric: true },
  { key: "unitCount", label: "单元数", numeric: true },
  { key: "elevators", label: "每单元几梯", numeric: true },
  { key: "homesPerFloor", label: "每单元每层几户", numeric: true },
  { key: "floorHeight", label: "标准层高(米)", numeric: true },
  { key: "structure", label: "建筑结构" },
  { key: "notes", label: "梯户差异说明" }
];

function factVal(key: string): string {
  const facts = props.modelValue?.facts;
  if (!facts || !Object.prototype.hasOwnProperty.call(facts, key)) return "";
  const v = facts[key];
  return v === undefined || v === null || typeof v === "function" ? "" : String(v);
}

function filledCount(fields: { key: string }[]) {
  return fields.filter((f) => factVal(f.key).trim() !== "").length;
}

function toggle(key: string) {
  open.value = open.value === key ? "" : key;
}

function setFact(key: string, value: string) {
  emit("update:modelValue", {
    ...props.modelValue,
    facts: { ...props.modelValue.facts, [key]: value }
  });
}

function setBuilding(i: number, key: string, value: any) {
  emit("update:modelValue", {
    ...props.modelValue,
    buildings: props.modelValue.buildings.map((b, n) => (n === i ? { ...b, [key]: value } : b))
  });
}

function setRoom(i: number, key: string, value: any) {
  emit(
    "update:rooms",
    (props.rooms || []).map((r, n) => (n === i ? { ...r, [key]: value } : r))
  );
}

const states = ["待售", "在售", "停售", "售罄"];
</script>

<template>
  <view class="dos-root">
    <!-- 档案分组手风琴卡片 -->
    <view v-for="(g, gi) in projectFieldGroups" :key="g.label" class="dos-card" :class="{ expanded: open === g.label }">
      <view class="dos-head" @click="toggle(g.label)">
        <view class="dos-head-left">
          <view class="dos-dot" :style="{ background: groupAccents[gi % groupAccents.length] }" />
          <text class="dos-title">{{ g.label }}</text>
        </view>
        <view class="dos-head-right">
          <text class="dos-count-pill">{{ filledCount(g.fields) }}/{{ g.fields.length }}</text>
          <text class="dos-chevron">{{ open === g.label ? "▾" : "›" }}</text>
        </view>
      </view>

      <view v-if="open === g.label" class="dos-body">
        <template v-for="f in g.fields" :key="f.key">
          <view v-if="editable || factVal(f.key)" class="dos-row">
            <text class="dos-key">{{ f.label }}<text v-if="f.unit" class="dos-unit">({{ f.unit }})</text></text>
            <text v-if="!editable" class="dos-val">{{ factVal(f.key) }}</text>
            <picker
              v-else-if="f.type === 'select'"
              class="dos-ctrl"
              :range="f.options"
              @change="setFact(f.key, f.options![Number($event.detail.value)])"
            >
              <view class="dos-picker-val">{{ factVal(f.key) || "请选择" }} ›</view>
            </picker>
            <picker
              v-else-if="f.type === 'date'"
              class="dos-ctrl"
              mode="date"
              @change="setFact(f.key, String($event.detail.value))"
            >
              <view class="dos-picker-val">{{ factVal(f.key) || "选择日期" }} ›</view>
            </picker>
            <input
              v-else
              class="dos-input"
              :value="factVal(f.key)"
              :type="['integer', 'number', 'percent'].includes(f.type) ? 'digit' : 'text'"
              placeholder="待补充"
              @input="setFact(f.key, $event.detail.value)"
            />
          </view>
        </template>
        <text v-if="!editable && !filledCount(g.fields)" class="dos-empty">该分组暂无已登记资料</text>
      </view>
    </view>

    <!-- 楼栋与梯户分组 -->
    <view class="dos-card" :class="{ expanded: open === 'buildings' }">
      <view class="dos-head" @click="toggle('buildings')">
        <view class="dos-head-left">
          <view class="dos-dot" style="background: #0f766e" />
          <text class="dos-title">楼栋与梯户</text>
        </view>
        <view class="dos-head-right">
          <text class="dos-count-pill teal">{{ modelValue.buildings.length }} 栋</text>
          <text class="dos-chevron">{{ open === "buildings" ? "▾" : "›" }}</text>
        </view>
      </view>

      <view v-if="open === 'buildings'" class="dos-body">
        <text v-if="!modelValue.buildings.length" class="dos-empty">尚未登记楼栋信息</text>

        <!-- 只读模式：精致楼栋卡片 -->
        <template v-if="!editable">
          <view v-for="(b, i) in modelValue.buildings" :key="i" class="bld-card">
            <view class="bld-top">
              <text class="bld-name">{{ b.code || `楼栋 ${i + 1}` }}</text>
              <text class="bld-state">{{ b.status || "在售" }}</text>
            </view>
            <view class="bld-chips">
              <text v-if="b.floors" class="bld-chip">地上 {{ b.floors }} 层</text>
              <text v-if="b.elevators || b.homesPerFloor" class="bld-chip">{{ b.elevators || "-" }} 梯 {{ b.homesPerFloor || "-" }} 户</text>
              <text v-if="b.floorHeight" class="bld-chip">层高 {{ b.floorHeight }}m</text>
              <text v-if="b.unitCount" class="bld-chip">{{ b.unitCount }} 单元</text>
              <text v-if="b.useType" class="bld-chip">{{ b.useType }}</text>
              <text v-if="b.structure" class="bld-chip">{{ b.structure }}</text>
            </view>
            <text v-if="b.permit || b.deliveryDate" class="bld-foot">
              {{ [b.permit ? `预售证：${b.permit}` : "", b.deliveryDate ? `交付：${b.deliveryDate}` : ""].filter(Boolean).join(" · ") }}
            </text>
            <text v-if="b.notes" class="bld-foot">{{ b.notes }}</text>
          </view>
        </template>

        <!-- 编辑模式 -->
        <template v-else>
          <view v-for="(b, i) in modelValue.buildings" :key="i" class="bld-edit-card">
            <view class="bld-top">
              <text class="bld-name">{{ b.code || "新楼栋" }}</text>
              <button class="dos-del-btn" @click="emit('update:modelValue', { ...modelValue, buildings: modelValue.buildings.filter((_, n) => n !== i) })">移除</button>
            </view>
            <view v-for="f in buildingFields" :key="f.key" class="dos-row">
              <text class="dos-key">{{ f.label }}</text>
              <input
                class="dos-input"
                :value="b[f.key]"
                :type="f.numeric ? 'digit' : 'text'"
                @input="setBuilding(i, f.key, f.numeric ? ($event.detail.value ? Number($event.detail.value) : undefined) : $event.detail.value)"
              />
            </view>
            <view class="dos-row">
              <text class="dos-key">销售状态</text>
              <picker class="dos-ctrl" :range="states" @change="setBuilding(i, 'status', states[Number($event.detail.value)])">
                <view class="dos-picker-val">{{ b.status || "选择状态" }} ›</view>
              </picker>
            </view>
            <view class="dos-row">
              <text class="dos-key">交付日期</text>
              <picker class="dos-ctrl" mode="date" @change="setBuilding(i, 'deliveryDate', $event.detail.value)">
                <view class="dos-picker-val">{{ b.deliveryDate || "选择日期" }} ›</view>
              </picker>
            </view>
          </view>
          <button class="dos-add-btn" @click="emit('update:modelValue', { ...modelValue, buildings: [...modelValue.buildings, { code: '' }] })">
            + 添加楼栋资料
          </button>
        </template>
      </view>
    </view>

    <!-- 编辑模式：首批在售房号 -->
    <view v-if="editable && rooms" class="dos-card" :class="{ expanded: open === 'rooms' }">
      <view class="dos-head" @click="toggle('rooms')">
        <view class="dos-head-left">
          <view class="dos-dot" style="background: #dc2626" />
          <text class="dos-title">首批在售房号</text>
        </view>
        <view class="dos-head-right">
          <text class="dos-count-pill">{{ rooms.length }} 套</text>
          <text class="dos-chevron">{{ open === "rooms" ? "▾" : "›" }}</text>
        </view>
      </view>
      <view v-if="open === 'rooms'" class="dos-body">
        <view v-for="(r, i) in rooms" :key="i" class="bld-edit-card">
          <view class="bld-top">
            <text class="bld-name">{{ r.buildingCode || "楼栋" }} - {{ r.roomNo || `房号 ${i + 1}` }}</text>
            <button class="dos-del-btn" @click="emit('update:rooms', rooms.filter((_, n) => n !== i))">移除</button>
          </view>
          <view
            v-for="f in [
              { key: 'buildingCode', label: '楼栋' },
              { key: 'unitNo', label: '单元' },
              { key: 'roomNo', label: '房号' },
              { key: 'floorNo', label: '楼层' },
              { key: 'layoutText', label: '户型' },
              { key: 'batchCode', label: '放盘批次' },
              { key: 'phaseCode', label: '分期' },
              { key: 'orientation', label: '朝向' },
              { key: 'areaSqm', label: '建筑面积(㎡)' },
              { key: 'totalPrice', label: '总价(元)' }
            ]"
            :key="f.key"
            class="dos-row"
          >
            <text class="dos-key">{{ f.label }}</text>
            <input
              class="dos-input"
              :value="r[f.key as keyof OpeningRoom]"
              @input="setRoom(i, f.key, ['totalPrice', 'floorNo', 'areaSqm'].includes(f.key) ? Number($event.detail.value) : $event.detail.value)"
            />
          </view>
          <view class="dos-row">
            <text class="dos-key">用途</text>
            <picker class="dos-ctrl" :range="Object.values(roomTypes)" @change="setRoom(i, 'productType', Object.keys(roomTypes)[Number($event.detail.value)])">
              <view class="dos-picker-val">{{ roomTypes[r.productType || "RESIDENTIAL"] }} ›</view>
            </picker>
          </view>
          <view v-for="f in measurementFields" :key="f.key" class="dos-row">
            <text class="dos-key">{{ f.label }}</text>
            <input
              class="dos-input"
              :value="r.measurements?.[f.key]"
              :type="f.numeric ? 'digit' : 'text'"
              @input="setRoom(i, 'measurements', { ...r.measurements, [f.key]: f.numeric ? ($event.detail.value === '' ? undefined : Number($event.detail.value)) : $event.detail.value })"
            />
          </view>
        </view>
        <button class="dos-add-btn" @click="emit('update:rooms', [...rooms, { buildingCode: modelValue.buildings[0]?.code || '', roomNo: '', unitNo: '1' }])">
          + 添加在售房号
        </button>
      </view>
    </view>
  </view>
</template>

<style scoped>
.dos-root {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 14px;
}
.dos-card {
  background: #ffffff;
  border: 1px solid #e7edf5;
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.025);
}
.dos-card.expanded {
  border-color: #cbd5e1;
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.05);
}
.dos-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 13px 14px;
  background: #f8fafc;
}
.dos-card.expanded .dos-head {
  background: linear-gradient(135deg, #f8fbff 0%, #eff6ff 100%);
  border-bottom: 1px solid #e2e8f0;
}
.dos-head-left {
  display: flex;
  align-items: center;
  gap: 9px;
}
.dos-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  flex-shrink: 0;
}
.dos-title {
  font-size: 14.5px;
  font-weight: 700;
  color: #0f172a;
}
.dos-head-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dos-count-pill {
  padding: 2px 8px;
  border-radius: 999px;
  background: #eef2f7;
  color: #475569;
  font-size: 11px;
  font-weight: 600;
}
.dos-count-pill.teal {
  background: #ccfbf1;
  color: #0f766e;
}
.dos-chevron {
  font-size: 16px;
  color: #64748b;
  line-height: 1;
}
.dos-body {
  padding: 6px 14px 12px;
}
.dos-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 0;
  border-bottom: 1px solid #f1f5f9;
}
.dos-row:last-child {
  border-bottom: none;
}
.dos-key {
  font-size: 12.5px;
  color: #64748b;
  flex-shrink: 0;
}
.dos-unit {
  font-size: 11px;
  color: #94a3b8;
}
.dos-val {
  font-size: 13px;
  font-weight: 550;
  color: #0f172a;
  text-align: right;
  word-break: break-all;
}
.dos-ctrl {
  flex: 1;
  max-width: 60%;
}
.dos-picker-val {
  text-align: right;
  font-size: 13px;
  color: #1d4ed8;
  font-weight: 500;
  padding: 4px 0;
}
.dos-input {
  flex: 1;
  max-width: 60%;
  height: 36px;
  min-height: 36px;
  line-height: 36px;
  padding: 0 10px;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid #dbe4f0;
  font-size: 13px;
  color: #0f172a;
  text-align: right;
  box-sizing: border-box;
}
.dos-empty {
  display: block;
  padding: 12px 0;
  text-align: center;
  font-size: 12.5px;
  color: #94a3b8;
}
.bld-card {
  background: #f8fafc;
  border: 1px solid #e7edf5;
  border-radius: 12px;
  padding: 12px;
  margin-top: 8px;
}
.bld-edit-card {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 10px 12px;
  margin-top: 8px;
}
.bld-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.bld-name {
  font-size: 14.5px;
  font-weight: 700;
  color: #0f172a;
}
.bld-state {
  padding: 2px 8px;
  border-radius: 999px;
  background: #ecfdf5;
  color: #047857;
  font-size: 11px;
  font-weight: 600;
}
.bld-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.bld-chip {
  padding: 3px 8px;
  border-radius: 6px;
  background: #fff;
  border: 1px solid #e2e8f0;
  font-size: 11.5px;
  color: #334155;
  font-weight: 500;
}
.bld-foot {
  display: block;
  margin-top: 6px;
  font-size: 11.5px;
  color: #64748b;
}
.dos-del-btn {
  margin: 0;
  padding: 0 10px;
  height: 26px;
  border-radius: 999px;
  background: #fee2e2;
  color: #b91c1c;
  font-size: 11.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.dos-add-btn {
  margin: 10px 0 0;
  width: 100%;
  height: 38px;
  border-radius: 10px;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 13px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}
.dos-del-btn::after,
.dos-add-btn::after {
  border: none;
}
</style>
