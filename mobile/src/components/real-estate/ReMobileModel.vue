<template>
  <view class="mobile-model" :class="{ compact }">
    <view class="model-stage-wrap">
      <view :id="hostId" class="model-host" :scene="payload" :change:scene="modelView.sceneChanged"></view>
      <view class="model-tools">
        <button v-for="label in ['复位','俯视','左转','右转','放大','缩小']" :key="label" class="mt-btn" @click="command(label)">{{ label }}</button>
      </view>
    </view>
    <text v-if="error" class="model-err">{{ error }}</text>

    <view v-if="model.nodes.length" class="model-bld-bar">
      <text class="model-sec-label">选择楼栋定位（点击联动 3D 模型）</text>
      <scroll-view scroll-x class="model-chips-scroll" :show-scrollbar="false">
        <view class="model-chips">
          <button
            v-for="(n, i) in model.nodes"
            :key="n.key"
            class="model-chip"
            :class="{ active: selected === n.key }"
            @click="pick(n.key)"
          >
            {{ n.buildingCode || `楼栋 ${i + 1}` }}
          </button>
        </view>
      </scroll-view>
    </view>

    <view v-if="selectedNode" class="model-info-card">
      <view class="model-info-top">
        <text class="model-info-name">{{ selectedNode.buildingCode || "已选楼栋" }}</text>
        <text class="model-info-badge" :class="{ ok: selectedNode.verified }">
          {{ selectedNode.verified ? "楼号已核对" : "楼号待核" }}
        </text>
      </view>
      <text class="model-info-meta">
        {{ registeredFloors ? `地上 ${registeredFloors} 层（楼栋档案）` : selectedNode.floors ? `地上 ${selectedNode.floors} 层（沙盘标注）` : "楼高示意" }}
      </text>
      <button v-if="selectedNode.verified" class="view-rooms" @click="$emit('building', selectedNode.buildingCode)">
        查看 {{ selectedNode.buildingCode }} 在售房号 →
      </button>
    </view>
  </view>
</template>
<script lang="ts">
import { defineComponent, type PropType } from "vue";
import {dossierFloorCounts,modelWithDossierFloors,type BuildingProfile,type Sandtable} from "../../../../shared/real-estate/project";
let nextViewer=0;
export default defineComponent({
  props:{compact:Boolean,model:{type:Object as PropType<Sandtable>,required:true},buildings:{type:Array as PropType<BuildingProfile[]>,default:()=>[]}},
  emits:["building","select"],
  data(){return{hostId:"estate-model-stage-"+(++nextViewer),selected:"",camera:"",sequence:0,error:""};},
  computed:{
    floorCounts(){return dossierFloorCounts(this.buildings);},
    viewModel(){return modelWithDossierFloors(this.model,this.floorCounts);},
    payload():any {return {hostId:this.hostId,model:this.viewModel,key:this.selected,camera:this.camera,seq:this.sequence};},
    selectedNode(){return this.model.nodes.find(n=>n.key===this.selected);},
    registeredFloors():number|undefined{const n=this.selectedNode;return n?.verified && n.buildingCode ? this.floorCounts.get(n.buildingCode.trim()) : undefined;}
  },
  methods:{
    pick(key:string){this.selected=key;this.$emit("select",key);},
    chooseIndex(event:any){const n=this.model.nodes[Number(event.detail.value)];if(n)this.pick(n.key);},
    reportError(message:string){this.error=message;},
    command(label:string){this.camera=label;this.sequence++;}
  }
});
</script>
<script module="modelView" lang="renderjs">
import { createSandtableViewer } from "../../../../shared/real-estate/sandtable-viewer";
export default {
  mounted(){if(this.pendingScene)this.paint(this.pendingScene);},
  beforeUnmount(){this.pendingScene=null;cancelAnimationFrame(this.layoutFrame);this.modelViewer?.destroy();},
  methods:{
    sceneChanged(value){this.pendingScene=value;this.layoutAttempts=0;if(value)this.paint(value);},
    paint(value){
      if(!value?.model)return;
      const host=document.getElementById(value.hostId);
      if(!host){
        if(this.layoutFrame)return;
        if(this.layoutAttempts>=24){this.$ownerInstance.callMethod("reportError","无法显示楼栋，请重新打开三维沙盘");return;}
        this.layoutAttempts=(this.layoutAttempts || 0)+1;
        this.layoutFrame=requestAnimationFrame(()=>{this.layoutFrame=0;if(this.pendingScene)this.paint(this.pendingScene);});
        return;
      }
      if(!this.modelViewer){
        const canvas=document.createElement("canvas");
        canvas.style.cssText="width:100%;height:100%;display:block;touch-action:none";
        canvas.setAttribute("aria-label","可拖动和缩放的三维楼栋模型");
        host.appendChild(canvas);
        try{this.modelViewer=createSandtableViewer(canvas,node=>this.$ownerInstance.callMethod("pick",node.key));}
        catch(e){canvas.remove();this.$ownerInstance.callMethod("reportError",e.message);return;}
      }
      this.modelViewer.update(value.model,value.key);
      if(this.cameraSeq!==value.seq && value.camera)this.modelViewer.camera(value.camera);
      this.cameraSeq=value.seq;
    }
  }
};
</script>
<style scoped>
.mobile-model {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 12px;
  color: var(--ios-text-primary);
}
.model-stage-wrap {
  border-radius: 14px;
  overflow: hidden;
  border: 1px solid #dbe4f0;
  background: #eff2eb;
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.05);
}
.model-host {
  position: relative;
  height: 310px;
  background: #eff2eb;
  --estate-model-label-border: var(--ios-text-tertiary);
  --estate-model-label-text: var(--ios-text-primary);
  --estate-model-label-bg: var(--ios-glass-bg-elevated);
  --estate-model-label-active: var(--ios-primary);
  --estate-model-label-on-active: white;
}
.model-tools {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 6px;
  padding: 8px;
  background: rgba(255, 255, 255, 0.94);
  border-top: 1px solid #e2e8f0;
}
.mt-btn {
  margin: 0;
  height: 32px;
  padding: 0;
  border-radius: 8px;
  background: #f1f5f9;
  color: #334155;
  font-size: 12px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}
.mt-btn::after,
.model-chip::after,
.view-rooms::after {
  border: none;
}
.model-err {
  font-size: 12.5px;
  color: #dc2626;
}
.model-bld-bar {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.model-sec-label {
  font-size: 12px;
  color: #64748b;
  font-weight: 600;
}
.model-chips-scroll {
  width: 100%;
  white-space: nowrap;
}
.model-chips {
  display: inline-flex;
  gap: 8px;
}
.model-chip {
  margin: 0;
  height: 32px;
  padding: 0 14px;
  border-radius: 999px;
  background: #f1f5f9;
  color: #334155;
  font-size: 12.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}
.model-chip.active {
  background: #2563eb;
  color: #fff;
}
.model-info-card {
  background: #f8fbff;
  border: 1px solid #bfdbfe;
  border-radius: 14px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.model-info-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.model-info-name {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
}
.model-info-badge {
  padding: 2px 8px;
  border-radius: 999px;
  background: #fef3c7;
  color: #b45309;
  font-size: 11px;
  font-weight: 600;
}
.model-info-badge.ok {
  background: #ecfdf5;
  color: #047857;
}
.model-info-meta {
  font-size: 12.5px;
  color: #475569;
}
.mobile-model .view-rooms {
  margin: 2px 0 0;
  width: 100%;
  height: 38px;
  border-radius: 10px;
  background: linear-gradient(135deg, #2563eb, #1d4ed8);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}
.mobile-model.compact .model-host {
  height: 175px;
}
.mobile-model.compact .mt-btn {
  height: 28px;
  font-size: 11px;
}
</style>
