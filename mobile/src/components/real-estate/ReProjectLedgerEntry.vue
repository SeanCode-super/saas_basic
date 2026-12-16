<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { request } from "../../utils/request";
import { hasReAction } from "../../utils/re-navigation";
import { apiGetReProject, apiCreateOrUpdateReProject } from "../../api/real-estate";
import { roomTypes, type Sandtable, type BuildingProfile } from "../../../../shared/real-estate/project";
import ReMobileModelEditor from "./ReMobileModelEditor.vue";

const props = defineProps<{ project: any }>();
const emit = defineEmits<{ saved: [string, number?] }>();

const active = ref<"building" | "room" | "model">();
const busy = ref(false);
const problem = ref("");
const model = ref<Sandtable | null>(null);
const source = ref<any>();

const names = computed(() =>
  ((props.project.dossier?.buildings || []) as BuildingProfile[]).map((b) => b.code)
);
const products = Object.keys(roomTypes);
const newRoom = () => ({
  buildingCode: "",
  unitNo: "1",
  roomNo: "",
  floorNo: "",
  layoutText: "",
  areaSqm: "",
  totalPrice: "",
  productType: "RESIDENTIAL"
});
const room = ref(newRoom());
const building = ref({ code: "", floors: "", elevators: "", homesPerFloor: "" });
let revision = 0;

watch(
  () => props.project.id,
  () => {
    revision++;
    active.value = undefined;
    busy.value = false;
    problem.value = "";
  }
);

async function open(mode: "building" | "room" | "model") {
  if (!hasReAction("unit") || busy.value) return;
  if (active.value === mode) {
    active.value = undefined;
    return;
  }
  const generation = ++revision;
  active.value = mode;
  problem.value = "";
  source.value = undefined;
  model.value = null;
  building.value = { code: "", floors: "", elevators: "", homesPerFloor: "" };
  room.value = { ...newRoom(), buildingCode: names.value.length === 1 ? names.value[0] : "" };
  if (mode === "model") {
    busy.value = true;
    try {
      const p = await apiGetReProject(props.project.id, true, true);
      if (generation === revision) {
        source.value = p;
        model.value = p.sandtable || null;
      }
    } catch (e: any) {
      if (generation === revision) problem.value = e?.message || "无法读取项目沙盘";
    } finally {
      if (generation === revision) busy.value = false;
    }
  }
}

function parseNum(v: string, positive: boolean, integer = false) {
  if (!v.trim()) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || (positive && n <= 0) || (integer && !Number.isInteger(n))) {
    throw new Error("请核对填写的数字");
  }
  return n;
}

async function save() {
  if (busy.value || !hasReAction("unit")) return;
  const action = active.value;
  const id = props.project.id;
  const generation = revision;
  try {
    let roomId: number | undefined;
    busy.value = true;
    problem.value = "";
    if (action === "building") {
      const b = building.value;
      if (!b.code.trim()) throw new Error("请填写楼栋编号");
      await request({
        url: "/api/real-estate/projects/" + id + "/buildings",
        method: "POST",
        silent: true,
        data: {
          code: b.code.trim(),
          floors: parseNum(b.floors, true, true),
          elevators: parseNum(b.elevators, true, true),
          homesPerFloor: parseNum(b.homesPerFloor, true, true)
        }
      });
    } else if (action === "room") {
      const r = room.value;
      if (
        !r.buildingCode.trim() ||
        !r.roomNo.trim() ||
        !/^\d+(\.\d{1,2})?$/.test(r.totalPrice) ||
        Number(r.totalPrice) <= 0
      ) {
        throw new Error("请填写楼栋、房号和大于零的总价（最多两位小数）");
      }
      const row = await request<{ id: number }>({
        url: "/api/real-estate/projects/" + id + "/units",
        method: "POST",
        silent: true,
        data: {
          ...r,
          buildingCode: r.buildingCode.trim(),
          unitNo: r.unitNo.trim() || "1",
          roomNo: r.roomNo.trim(),
          totalPrice: Number(r.totalPrice),
          currency: "CNY",
          floorNo: parseNum(r.floorNo, false, true),
          areaSqm: parseNum(r.areaSqm, true)
        }
      });
      roomId = row.id;
    } else if (action === "model") {
      const original = source.value;
      if (!original || !model.value) throw new Error("请先上传楼盘图片并核对楼栋");
      await apiCreateOrUpdateReProject({
        ...original,
        registration: {
          expectedVersion: original.version,
          dossier: original.dossier,
          model: model.value
        }
      });
    } else {
      return;
    }
    if (generation !== revision) return;
    active.value = undefined;
    emit("saved", action, roomId);
    uni.showToast({
      title: action === "room" ? "房号已录入" : action === "building" ? "楼栋已新增" : "沙盘已保存",
      icon: "success"
    });
  } catch (e: any) {
    if (generation === revision) problem.value = e.message || "保存失败，填写内容已保留";
  } finally {
    if (generation === revision) busy.value = false;
  }
}
</script>

<template>
  <view v-if="hasReAction('unit')" class="le-root">
    <view class="le-bar">
      <button class="le-tab-btn" :class="{ active: active === 'building' }" @click="open('building')">+ 新增楼栋</button>
      <button class="le-tab-btn" :class="{ active: active === 'room' }" @click="open('room')">+ 录入房号</button>
      <button class="le-tab-btn" :class="{ active: active === 'model' }" @click="open('model')">
        {{ project.sandtable ? "维护沙盘" : "上传沙盘" }}
      </button>
    </view>

    <view v-if="active" class="le-sheet">
      <view class="le-sheet-head">
        <text class="le-sheet-title">
          {{ active === "building" ? "新增楼栋" : active === "room" ? "录入单个房号" : "项目 3D 沙盘维护" }}
        </text>
        <button class="le-close" @click="active = undefined">收起</button>
      </view>

      <template v-if="active === 'building'">
        <view class="le-grid-2">
          <view class="le-field">
            <text class="le-label">楼栋编号 *</text>
            <input v-model="building.code" class="le-input" maxlength="60" placeholder="如 1# / 17栋" />
          </view>
          <view class="le-field">
            <text class="le-label">地上层数</text>
            <input v-model="building.floors" class="le-input" type="number" placeholder="如 18" />
          </view>
          <view class="le-field">
            <text class="le-label">每单元梯数</text>
            <input v-model="building.elevators" class="le-input" type="number" placeholder="如 2" />
          </view>
          <view class="le-field">
            <text class="le-label">每层户数</text>
            <input v-model="building.homesPerFloor" class="le-input" type="number" placeholder="如 2" />
          </view>
        </view>
      </template>

      <template v-else-if="active === 'room'">
        <view class="le-grid-2">
          <view class="le-field">
            <text class="le-label">楼栋编号 *</text>
            <input v-model="room.buildingCode" class="le-input" maxlength="60" placeholder="如 1#" />
          </view>
          <view class="le-field">
            <text class="le-label">单元号</text>
            <input v-model="room.unitNo" class="le-input" maxlength="32" placeholder="如 1" />
          </view>
        </view>
        <picker v-if="names.length" :range="names" @change="room.buildingCode = names[Number($event.detail.value)]">
          <view class="le-picker-bar">
            <text>从已登记楼栋快速选择</text>
            <text class="le-arrow">›</text>
          </view>
        </picker>
        <view class="le-grid-2">
          <view class="le-field">
            <text class="le-label">房号 *</text>
            <input v-model="room.roomNo" class="le-input" maxlength="32" placeholder="如 1602" />
          </view>
          <view class="le-field">
            <text class="le-label">总价(元) *</text>
            <input v-model="room.totalPrice" class="le-input" type="digit" placeholder="如 12800000" />
          </view>
          <view class="le-field">
            <text class="le-label">面积(㎡)</text>
            <input v-model="room.areaSqm" class="le-input" type="digit" placeholder="如 136" />
          </view>
          <view class="le-field">
            <text class="le-label">所在楼层</text>
            <input v-model="room.floorNo" class="le-input" type="number" placeholder="如 16" />
          </view>
        </view>
        <view class="le-field">
          <text class="le-label">户型描述</text>
          <input v-model="room.layoutText" class="le-input" maxlength="60" placeholder="如 4室2厅2卫" />
        </view>
        <picker :range="products.map((p) => roomTypes[p])" @change="room.productType = products[Number($event.detail.value)]">
          <view class="le-picker-bar">
            <text>物业类型：{{ roomTypes[room.productType] }}</text>
            <text class="le-arrow">›</text>
          </view>
        </picker>
      </template>

      <template v-else>
        <text v-if="busy && !source" class="le-hint">正在读取项目沙盘配置…</text>
        <ReMobileModelEditor v-if="source" v-model="model" :buildings="source.dossier?.buildings" />
      </template>

      <text v-if="problem" class="le-error" role="alert">{{ problem }}</text>
      <view class="le-footer">
        <button class="le-btn cancel" :disabled="busy" @click="active = undefined">取消</button>
        <button class="le-btn primary" :disabled="busy || (active === 'model' && !model)" @click="save">
          {{ active === "building" ? "保存楼栋" : active === "room" ? "保存房号" : "保存沙盘" }}
        </button>
      </view>
    </view>
  </view>
</template>

<style scoped>
.le-root {
  margin-top: 12px;
}
.le-bar {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.le-tab-btn {
  margin: 0;
  height: 36px;
  padding: 0 6px;
  border-radius: 10px;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 12.5px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}
.le-tab-btn.active {
  background: #2563eb;
  color: #fff;
}
.le-tab-btn::after,
.le-close::after,
.le-btn::after {
  border: none;
}
.le-sheet {
  margin-top: 12px;
  padding: 14px;
  border-radius: 14px;
  background: #f8fbff;
  border: 1px solid #bfdbfe;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.le-sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.le-sheet-title {
  font-size: 14.5px;
  font-weight: 700;
  color: #0f172a;
}
.le-close {
  margin: 0;
  padding: 0 10px;
  height: 26px;
  border-radius: 999px;
  background: #e2e8f0;
  color: #475569;
  font-size: 11.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.le-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px 10px;
}
.le-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.le-label {
  font-size: 11.5px;
  color: #64748b;
  font-weight: 500;
}
.le-input {
  width: 100%;
  height: 38px;
  min-height: 38px;
  line-height: 38px;
  padding: 0 10px;
  border-radius: 9px;
  background: #fff;
  border: 1px solid #cbd5e1;
  font-size: 13.5px;
  color: #0f172a;
  box-sizing: border-box;
}
.le-picker-bar {
  height: 38px;
  padding: 0 12px;
  border-radius: 9px;
  background: #fff;
  border: 1px solid #cbd5e1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  color: #1d4ed8;
  font-weight: 500;
}
.le-arrow {
  font-size: 16px;
  color: #94a3b8;
}
.le-hint {
  font-size: 13px;
  color: #64748b;
}
.le-error {
  font-size: 12px;
  color: #dc2626;
}
.le-footer {
  display: grid;
  grid-template-columns: 1fr 1.6fr;
  gap: 8px;
  margin-top: 2px;
}
.le-btn {
  margin: 0;
  height: 38px;
  border-radius: 10px;
  font-size: 13.5px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}
.le-btn.cancel {
  background: #e2e8f0;
  color: #334155;
}
.le-btn.primary {
  background: linear-gradient(135deg, #2563eb, #1d4ed8);
  color: #fff;
}
</style>
