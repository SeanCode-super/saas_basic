<template>
  <view class="re-location-map" :class="{full:fill}">
    <view :id="mapId" class="map-surface" :scene="scene" :change:scene="renderer.update"/>
    <view v-if="baseStatus.progress" class="estate-map-progress" role="progressbar" :aria-label="baseStatus.progress.label"
      aria-valuemin="0" aria-valuemax="100" :aria-valuenow="baseStatus.progress.percent">
      <view class="estate-map-progress-label"><text>{{baseStatus.progress.label}}</text><text v-if="baseStatus.progress.percent!=null">{{baseStatus.progress.percent}}%</text></view>
      <view class="estate-map-progress-track"><view class="estate-map-progress-fill" :class="{'is-indeterminate':baseStatus.progress.percent==null}" :style="{width:baseStatus.progress.percent==null?undefined:baseStatus.progress.percent+'%'}"/></view>
    </view>
    <view v-else-if="baseStatus.warning" class="map-issue" role="status">
      <text>{{baseStatus.warning}}</text><button size="mini" @click="retry++">重试底图</button>
    </view>
  </view>
</template>
<script lang="ts">
import {defineComponent, type PropType} from "vue";
import {DEFAULT_MAP_ZOOM} from "../../../../shared/real-estate/map-location";
import {initialBasemapStatus, type BasemapStatus} from "../../../../shared/real-estate/city-basemap";
import type {MapPoint} from "../../utils/re-project-location";
declare const __ESTATE_MAP_PIN_CSS__: string;
let instance = 0;
export default defineComponent({
  props:{
    center:{type:Object as PropType<MapPoint>,required:true},
    points:{type:Array as PropType<Array<MapPoint & {id:number;label:string;available?:number;total?:number;price?:string}>>,default:()=>[]},
    nearby:{type:Array as PropType<Array<MapPoint & {id:number;label:string;adverse:boolean}>>,default:()=>[]},activePoi:Number,picking:Boolean,
    selectedPoint:{type:Object as PropType<MapPoint|null>,default:null},
    fitBounds:{type:Array as PropType<[MapPoint,MapPoint]|null>,default:null},
    zoom:{type:Number,default:DEFAULT_MAP_ZOOM},cameraRevision:{type:Number,default:0},
    focusId:Number,fill:Boolean,city:{type:String,default:""}
  },
  emits:["pick","select","group","viewport","poi"],
  data(){return {mapId:"estate-mobile-map-"+(++instance),retry:0,baseStatus:initialBasemapStatus};},
  computed:{
    scene():object{return {mapId:this.mapId,pinStyle:__ESTATE_MAP_PIN_CSS__,center:this.center,points:this.points,nearby:this.nearby,activePoi:this.activePoi,picking:this.picking,
      selected:this.selectedPoint,zoom:this.zoom,fitBounds:this.fitBounds,cameraRevision:this.cameraRevision,
      focusId:this.focusId,fill:this.fill,city:this.city,retry:this.retry};}
  },
  methods:{
    picked(point:MapPoint){if(this.picking)this.$emit("pick",point);},
    selected(id:number){if(this.points.some(p=>p.id===id))this.$emit("select",id);},
    poi(id:number){if(this.nearby.some(p=>p.id===id))this.$emit("poi",id);},
    grouped(ids:number[]){this.$emit("group",ids);},
    changeViewport(value:MapPoint & {zoom:number}){this.$emit("viewport",value);},
    basemapChanged(status:BasemapStatus){this.baseStatus=status;}
  }
});
</script>
<script module="renderer" lang="renderjs">
import L from "leaflet";
import { cityBasemap } from "../../../../shared/real-estate/city-basemap";
import { OSM_CREDIT } from "../../../../shared/real-estate/reference-regions";
export default {
  mounted(){this.$nextTick(()=>{if(this.latest && !this.disposed)this.paint(this.latest);});},
  beforeUnmount(){this.disposed=true;this.basemap?.dispose();cancelAnimationFrame(this.frame);this.map?.remove();},
  methods:{
    update(value,_previous,owner){
      if(!value || this.disposed)return;
      if(owner?.callMethod)this.ownerBridge=owner;
      this.latest=value;this.paint(value);
    },
    notifyOwner(method,value){
      // App-Plus may run a prop observer before its RenderJS mounted hook provides $ownerInstance.
      const owner=this.ownerBridge || this.$ownerInstance;
      if(owner && !this.disposed)owner.callMethod(method,value);
    },
    sendViewport(){
      if(this.disposed || !this.map || !this.latest.fill)return;
      const c=this.map.getCenter(),b=this.map.getBounds();
      this.notifyOwner("changeViewport",{lng:c.lng,lat:c.lat,zoom:this.map.getZoom(),west:b.getWest(),east:b.getEast(),south:b.getSouth(),north:b.getNorth()});
    },
    drawPins(){
      if(!this.map || !this.latest || !this.dots)return;
      const scene=this.latest, groups=[], cells=new Map();
      const w=120,h=49;
      for(const p of scene.points){
        const px=this.map.project([p.lat,p.lng],this.map.getZoom()),x=Math.floor(px.x/w),y=Math.floor(px.y/h);
        let near=null;
        if(scene.fill)for(let dx=-1;dx<=1 && !near;dx++)for(let dy=-1;dy<=1 && !near;dy++){
          near=(cells.get((x+dx)+"/"+(y+dy)) || []).find(g=>Math.abs(g.x-px.x)<w && Math.abs(g.y-px.y)<h);
        }
        if(near){near.rows.push(p);continue;}
        const group={x:px.x,y:px.y,rows:[p]},key=x+"/"+y;
        groups.push(group);if(!cells.has(key))cells.set(key,[]);cells.get(key).push(group);
      }
      this.dots.clearLayers();
      for(const {rows} of groups){
        const p=rows[0],many=rows.length>1,active=!many && scene.focusId===p.id;
        const name=many?rows.length+" 个项目":p.label;
        const title=document.createElement("span");title.textContent=name;
        if(!scene.fill){
          L.circleMarker([p.lat,p.lng],{radius:9,color:"white",weight:2,fillColor:"var(--ios-primary)",fillOpacity:1})
            .bindTooltip(title).on("click",()=>this.notifyOwner("selected",p.id)).addTo(this.dots);
          continue;
        }
        const box=document.createElement("span"),facts=document.createElement("span");
        box.className="estate-pin-card"+(active?" focused":"")+(many?" grouped":"");title.className="estate-pin-title";facts.className="estate-pin-facts";
        const totals=rows.reduce((sum,r)=>sum+(r.total || 0),0);
        const missing=rows.some(r=>r.total>0 && !Number.isSafeInteger(r.available));
        const available=rows.reduce((sum,r)=>sum+(Number.isSafeInteger(r.available)?r.available:0),0);
        const inventory=totals?(missing?"可售数待核":"可售 "+available+" 套"):"房源待录入";
        const price=!many && p.price && !p.price.includes("待核") ? p.price.replace(/^总价\s*/,"") : "";
        facts.textContent=[inventory,price].filter(Boolean).join(" · ");
        box.append(title,facts);
        const icon=L.divIcon({className:"estate-project-map-pin",html:box,iconSize:[130,50],iconAnchor:[65,50]});
        const marker=L.marker([p.lat,p.lng],{icon,keyboard:true,title:name,alt:name,zIndexOffset:active?900:0})
          .on("click",()=>{if(many)this.notifyOwner("grouped",rows.map(v=>v.id));else this.notifyOwner("selected",p.id);}).addTo(this.dots);
        marker.getElement()?.setAttribute("aria-label",name+"，"+facts.textContent);
      }
    },
    paint(scene){
      const host=document.getElementById(scene.mapId);
      if(!host){cancelAnimationFrame(this.frame);this.frame=requestAnimationFrame(()=>{if(!this.disposed)this.paint(this.latest);});return;}
      if(!this.map){
        // uni-app scopes component CSS. Leaflet creates the tile panes and controls directly in the WebView.
        if(!document.getElementById("estate-leaflet-style")){
          const style=document.createElement("link");style.id="estate-leaflet-style";style.rel="stylesheet";
          style.href=new URL("./static/estate-map/leaflet.css",document.baseURI).href;document.head.appendChild(style);
        }
        if(!document.getElementById("estate-project-pin-style")){
          const pins=document.createElement("link");pins.id="estate-project-pin-style";pins.rel="stylesheet";
          pins.href=new URL("./static/estate-map/"+scene.pinStyle,document.baseURI).href;document.head.appendChild(pins);
        }
        // An in-flight Leaflet zoom transition can discard a city change made during the animation.
        this.map=L.map(host,{scrollWheelZoom:false,zoomAnimation:false,attributionControl:true,minZoom:0,maxZoom:19});
        this.basemap=cityBasemap(L,this.map,new URL("./static/estate-map/",document.baseURI).href,
          state=>this.notifyOwner("basemapChanged",state));
        this.map.attributionControl.setPrefix(false);
        if(scene.fill)this.map.attributionControl.addAttribution('<a href="https://www.geonames.org/" target="_blank" rel="noopener">GeoNames</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>');
        this.basemap.configure(()=>[L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
          maxZoom:19,attribution:OSM_CREDIT
        })],"prefer-city",scene.city);
        this.dots=L.layerGroup().addTo(this.map);
        this.selection=L.layerGroup().addTo(this.map);
        this.map.on("moveend",()=>{this.sendViewport();this.basemap.sync(this.latest.city);});
        this.map.on("zoomend",()=>this.drawPins());
        this.map.on("click",event=>{
          if(this.latest.picking)this.notifyOwner("picked",{lng:event.latlng.lng,lat:event.latlng.lat});
        });
        this.resize=typeof ResizeObserver==="function"?new ResizeObserver(()=>this.map?.invalidateSize()):null;
        this.resize?.observe(host);
        this.map.once("unload",()=>this.resize?.disconnect());
      }
      const c=scene.center;
      const centerKey=JSON.stringify([c.lng,c.lat,scene.zoom,scene.fitBounds,scene.cameraRevision]);
      if(this.centerKey!==centerKey){
        this.centerKey=centerKey;
        if(scene.fitBounds){const b=scene.fitBounds;this.map.fitBounds([[b[0].lat,b[0].lng],[b[1].lat,b[1].lng]],{padding:[35,35],maxZoom:scene.zoom,animate:false});}
        else this.map.setView([c.lat,c.lng],scene.zoom,{animate:false});
      }
      if(this.lastRetry!==undefined && this.lastRetry!==scene.retry)this.basemap.sync(scene.city,true);
      this.lastRetry=scene.retry;
      const pointsKey=JSON.stringify([scene.points,scene.focusId]);
      if(this.pointsKey!==pointsKey){
        this.drawPins();
        this.pointsKey=pointsKey;
      }
      const nearbyKey=JSON.stringify([scene.nearby,scene.activePoi]);
      if(this.nearbyKey!==nearbyKey){
        this.nearbyKey=nearbyKey;
        if(!this.poiLayer)this.poiLayer=L.layerGroup().addTo(this.map);
        this.poiLayer.clearLayers();
        for(const p of scene.nearby || []){
          const content=document.createElement("span");content.className="estate-poi-label"+(p.adverse?" adverse":"")+(scene.activePoi===p.id?" active":"");
          content.textContent=p.label;
          const icon=L.divIcon({className:"estate-poi-marker",html:content,iconSize:null,iconAnchor:[8,4]});
          L.marker([p.lat,p.lng],{icon,title:p.label,keyboard:true,zIndexOffset:scene.activePoi===p.id?1500:1000}).on("click",()=>this.notifyOwner("poi",p.id)).addTo(this.poiLayer);
        }
      }
      if(this.referenceCity!==scene.city){this.referenceCity=scene.city;this.basemap.sync(scene.city);}
      this.selection.clearLayers();
      if(scene.selected)L.circleMarker([scene.selected.lat,scene.selected.lng],{radius:8,color:"white",weight:3,
        fillColor:"var(--ios-primary)",fillOpacity:1,interactive:false}).addTo(this.selection);
    }
  }
};
</script>
<style>
@import "../../../../shared/real-estate/map-entry-progress.css";
.re-location-map { position:relative; }
.re-location-map .map-surface{position:relative;z-index:0;height:260px;width:100%;border-radius:var(--ios-radius-sm);background:#f1f5f9}
.re-location-map.full,.re-location-map.full .map-surface{height:100%;width:100%;border-radius:0}
.re-location-map.full{position:relative}
.re-location-map.full .map-issue{
  position:absolute;z-index:1;bottom:26px;left:10px;right:10px;padding:6px 10px;
  border:1px solid #f0dfb9;border-radius:var(--ios-radius-sm);
  background:#fff9ed;box-shadow:var(--ios-glass-shadow-sm);font-size:13px;line-height:1.45;
}
.re-location-map.full .map-issue button{flex:none;min-height:40px;padding:0 8px;border-radius:var(--ios-radius-sm);background:var(--ios-glass-bg-elevated)}
.re-location-map .map-issue{display:flex;align-items:center;gap:8px;color:#92400e;font-size:14px}
.re-location-map .map-issue button{min-height:44px;margin:0;color:var(--ios-primary-dark)}

</style>
