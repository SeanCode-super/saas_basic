<template>
  <view class="mobile-model" :class="{compact}">
    <view :id="hostId" class="model-host" :scene="payload" :change:scene="modelView.sceneChanged"></view>
    <view class="model-tools"><button v-for="label in ['复位','俯视','左转','右转','放大','缩小']" :key="label" size="mini" @click="command(label)">{{label}}</button></view>
    <text v-if="error">{{error}}</text>
    <picker v-if="model.nodes.length" :range="model.nodes.map((n,i)=>n.buildingCode || '待核位置 '+(i+1))" @change="chooseIndex"><view class="model-choice">{{selectedNode?.buildingCode || '选择楼栋'}}</view></picker>
    <text v-if="selectedNode">{{registeredFloors ? '地上 '+registeredFloors+' 层（楼栋档案）' : selectedNode.floors ? '地上 '+selectedNode.floors+' 层（沙盘标注）' : '楼高示意'}} · {{selectedNode.verified?'楼号已核对':'楼号待核'}}</text>
    <button v-if="selectedNode?.verified" class="view-rooms" size="mini" @click="$emit('building',selectedNode.buildingCode)">查看该栋在售房号</button>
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
.mobile-model{display:grid;gap:8px;color:var(--ios-text-primary)}
.model-tools{display:flex;flex-wrap:wrap;gap:4px}
.model-tools button,.model-choice{border:1px solid var(--ios-glass-border-subtle);border-radius:var(--ios-radius-sm);background:var(--ios-glass-bg-elevated);color:var(--ios-primary-dark)}
.model-tools button{margin:0}
.model-choice{padding:10px;min-height:44px}
.mobile-model .view-rooms{background:var(--ios-primary);color:white;min-height:44px;line-height:44px}
.mobile-model.compact .model-host{height:175px}.mobile-model.compact .model-tools{display:flex}.mobile-model.compact .model-tools button{min-height:36px;min-width:40px;padding:0 5px;font-size:12px}
</style>
