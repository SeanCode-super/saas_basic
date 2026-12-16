<script setup lang="ts">
import { nextTick, ref, useId } from "vue";
import { measurementFields, roomTypes, type OpeningRoom } from "../../../../shared/real-estate/project";

defineProps<{ buildings?: string[]; lockIdentity?: boolean }>();
const room = defineModel<OpeningRoom>({ required: true });
const buildingList = useId();
const roomInput = ref<{focus():void}>();
function change(values: Partial<OpeningRoom>) { room.value = {...room.value,...values}; }
function focusRoom() { void nextTick(()=>roomInput.value?.focus()); }
defineExpose({focusRoom});
</script>

<template>
  <div class="room-fields">
    <label><span>楼栋<i aria-hidden="true">*</i></span>
      <input class="room-building" aria-label="楼栋" :list="buildingList" :value="room.buildingCode" :disabled="lockIdentity" maxlength="64" aria-required="true" placeholder="选择或填写楼栋"
        @input="change({buildingCode:($event.target as HTMLInputElement).value})"/>
      <datalist :id="buildingList"><option v-for="code in buildings" :key="code" :value="code"/></datalist>
    </label>
    <label>单元<el-input :model-value="room.unitNo" :disabled="lockIdentity" maxlength="32" @update:model-value="change({unitNo:$event})"/></label>
    <label><span>房号<i aria-hidden="true">*</i></span><el-input ref="roomInput" aria-label="房号" :model-value="room.roomNo" :disabled="lockIdentity" maxlength="32" placeholder="如 701" aria-required="true" @update:model-value="change({roomNo:$event})"/></label>
    <label>楼层<el-input-number :model-value="room.floorNo" :controls="false" @update:model-value="change({floorNo:$event})"/></label>
    <label><span>总价（元）<i aria-hidden="true">*</i></span><el-input-number aria-label="总价（元）" :model-value="room.totalPrice" :min="0.01" :precision="2" :controls="false" aria-required="true" placeholder="填写整套房的价格" @update:model-value="change({totalPrice:$event})"/></label>
    <label>户型<el-input :model-value="room.layoutText" @update:model-value="change({layoutText:$event})"/></label>
    <label>建筑面积（㎡）<el-input-number :model-value="room.areaSqm" :controls="false" :min="0.01" @update:model-value="change({areaSqm:$event})"/></label>
    <label>初始房态
      <el-select :model-value="room.unitStatus || 'AVAILABLE'" @update:model-value="change({unitStatus:$event})">
        <el-option value="AVAILABLE" label="可售"/><el-option value="OFF_SHELF" label="暂不销售"/>
      </el-select>
    </label>
    <details>
      <summary>放盘批次、用途和面积</summary>
      <div class="room-extra">
        <label>放盘批次<el-input :model-value="room.batchCode" @update:model-value="change({batchCode:$event})"/></label>
        <label>所属分期<el-input :model-value="room.phaseCode" @update:model-value="change({phaseCode:$event})"/></label>
        <label>用途
          <el-select :model-value="room.productType || 'RESIDENTIAL'" @update:model-value="change({productType:$event})">
            <el-option v-for="(label,value) in roomTypes" :key="value" :value="value" :label="label"/>
          </el-select>
        </label>
        <label>朝向<el-input :model-value="room.orientation" @update:model-value="change({orientation:$event})"/></label>
        <label v-for="field in measurementFields" :key="field.key">{{field.label}}
          <el-input-number v-if="field.numeric" :model-value="Number(room.measurements?.[field.key] ?? NaN)" :controls="false" :min="0"
            @update:model-value="change({measurements:{...room.measurements,[field.key]:$event}})"/>
          <el-input v-else :model-value="String(room.measurements?.[field.key] || '')"
            @update:model-value="change({measurements:{...room.measurements,[field.key]:$event}})"/>
        </label>
      </div>
    </details>
  </div>
</template>

<style scoped>
.room-fields, .room-extra { display:grid; gap:12px 16px; grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr)); }
.room-fields label { display:grid; align-content:start; gap:5px; }
.room-fields label i { margin-left:3px; color:var(--el-color-danger); font-style:normal; }
.room-fields details { grid-column:1 / -1; }
.room-extra { margin-top:12px; }
.room-fields summary { cursor:pointer; color:var(--sb-primary-color); }
.room-building { box-sizing:border-box; width:100%; min-height:32px; padding:0 11px; border:1px solid var(--sb-border-color); border-radius:var(--sb-radius-control); color:var(--sb-text-primary); background:var(--sb-stage-bg); font:inherit; }
.room-building:focus-visible, summary:focus-visible { outline:2px solid var(--sb-primary-color); outline-offset:1px; }
</style>
