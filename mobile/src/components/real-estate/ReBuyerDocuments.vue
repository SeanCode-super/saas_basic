<script setup lang="ts">
import {computed,onUnmounted,ref,watch} from "vue";
import {request,prepareMobileBinaryDownload,uploadFile} from "../../utils/request";
import {sessionGeneration} from "../../utils/warm-cache";
import {hasReAction} from "../../utils/re-navigation";
import {buyerKinds,buyerPurposes,buyerReviews,buyerRoles,materialStatus,type BuyerDocumentsPanel,type BuyerDocumentItem,type BuyerReview,type BuyerDocumentAccess} from "../../../../shared/real-estate/buyer-documents";

const p=defineProps<{orderId?:number}>();
const eligible=computed(()=>["trade","cashier","cash_review","service"].some(a=>hasReAction(a)));
const selectedOrder=ref<number>(),granted=ref<BuyerDocumentAccess[]>([]);
const path=computed(()=>"/api/real-estate/orders/"+(p.orderId || selectedOrder.value)+"/buyer-documents");
const open=ref(false),busy=ref(false),error=ref(""),panel=ref<BuyerDocumentsPanel>();
const buyer=ref(""),kind=ref("IDENTITY"),basis=ref(""),selectedPath=ref(""),requestId=ref("");
const staff=ref<{id:number;label:string}[]>([]),staffId=ref<number>(),grantId=ref<number>(),purpose=ref("MORTGAGE"),days=ref(7);
const review=ref<BuyerReview>({buyerRef:"",qualification:"PENDING",mortgageReview:"PENDING",missing:""});
const preview=ref(""),previewMime=ref("");
const browse=ref(false),folders=ref<{url:string;name:string;folder:boolean}[]>([]),folderStack=ref<string[]>([]);
const mobilePdfRoots=[{url:"_documents/",name:"文档",folder:true},{url:"_downloads/",name:"下载",folder:true},{url:"_doc/",name:"应用文件",folder:true}];
function pickPath(f:string){selectedPath.value=f;requestId.value=Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);}
function pdfList(){browse.value=true;folderStack.value=[];folders.value=[...mobilePdfRoots];}
function openPath(entry:{url:string;folder:boolean}){
  if(!entry.folder){pickPath(entry.url);browse.value=false;return;}
  // #ifdef APP-PLUS
  plus.io.resolveLocalFileSystemURL(entry.url,(dir:any)=>{
    const reader=dir.createReader(),rows:{url:string;name:string;folder:boolean}[]=[];
    const next=()=>reader.readEntries((items:any[])=>{
      for(const node of items){if(!node.name.startsWith(".") && (node.isDirectory || /\.pdf$/i.test(node.name)))rows.push({url:node.toLocalURL(),name:node.name,folder:node.isDirectory});}
      if(items.length){next();return;}
      folderStack.value.push(entry.url);folders.value=rows.sort((a,b)=>Number(b.folder)-Number(a.folder)||a.name.localeCompare(b.name));
    },()=>{error.value="设备未允许读取该目录，请选择其他位置";});
    next();
  },()=>{error.value="该文档目录不可用，请选择其他位置";});
  // #endif
}
function backFolder(){folderStack.value.pop();const last=folderStack.value.pop();if(last)openPath({url:last,folder:true});else pdfList();}
const items=computed(()=>panel.value?.items.filter(d=>d.buyerRef===buyer.value) || []);
const mayReview=computed(()=>panel.value?.canManage || items.value.some(d=>d.purposes.includes("MORTGAGE")));
const buyerName=computed(()=>panel.value?.buyers.find(b=>b.ref===buyer.value)?.name || "选择买受人");
const purposeKeys=Object.keys(buyerPurposes),kindKeys=Object.keys(buyerKinds),qualKeys=["PENDING","PASSED","MISSING","REJECTED"],mortgageKeys=Object.keys(buyerReviews);
function initReview(){const stored=panel.value?.reviews.find(r=>r.buyerRef===buyer.value);review.value=stored?{...stored}:{buyerRef:buyer.value,qualification:"PENDING",mortgageReview:"PENDING",missing:""};}
function dispose(){const current=preview.value;preview.value="";previewMime.value="";if(!current)return;
  // #ifdef H5
  URL.revokeObjectURL(current);
  // #endif
  // #ifdef APP-PLUS
  plus.io.resolveLocalFileSystemURL(current,(entry:any)=>entry.remove(()=>{},()=>{}),()=>{});
  // #endif
}
watch(buyer,()=>{dispose();initReview();selectedPath.value="";basis.value="";grantId.value=undefined;});
watch(()=>p.orderId,()=>{dispose();open.value=false;panel.value=undefined;buyer.value="";});
onUnmounted(dispose);
async function load(){panel.value=await request<BuyerDocumentsPanel>({url:path.value,method:"GET"});if(!panel.value.buyers.some(b=>b.ref===buyer.value))buyer.value=panel.value.buyers[0]?.ref || "";initReview();}
async function act(job:()=>Promise<void>){if(busy.value)return;busy.value=true;error.value="";try{await job();}catch(e:any){error.value=e.message || e.errMsg || "操作失败，请重试";}finally{busy.value=false;}}
function toggle(){open.value=!open.value;if(open.value)void act(async()=>{if(p.orderId){await load();return;}selectedOrder.value=undefined;granted.value=await request({url:"/api/real-estate/buyer-document-authorizations",method:"GET"});if(granted.value.length===1){selectedOrder.value=granted.value[0].orderId;await load();}});else{dispose();panel.value=undefined;selectedPath.value="";basis.value="";}}
function choose(){
  // #ifdef H5
  uni.chooseFile({count:1,extension:[".jpg",".jpeg",".png",".pdf"],success:r=>{const file=r.tempFilePaths[0];if(file)pickPath(file);}});
  // #endif
  // #ifndef H5
  uni.chooseImage({count:1,sizeType:["original"],success:r=>{const file=r.tempFilePaths[0];if(file)pickPath(file);}});
  // #endif
}
async function send(){await uploadFile({url:path.value,filePath:selectedPath.value,formData:{buyerRef:buyer.value,kind:kind.value,basis:basis.value.trim(),requestId:requestId.value}});
  selectedPath.value="";basis.value="";await load();uni.showToast({title:"材料已归档"});}
async function saveReview(){await request({url:path.value+"/review",method:"PUT",data:{...review.value,buyerRef:buyer.value}});await load();uni.showToast({title:"核验已保存"});}
async function view(d:BuyerDocumentItem,use:string){
  dispose();const generation=sessionGeneration();const {url,header}=await prepareMobileBinaryDownload(path.value+"/"+d.id+"/content",{purpose:use});
  // #ifdef H5
  const res=await fetch(url,{headers:header,cache:"no-store"});if(!res.ok || res.headers.get("Content-Type")?.split(";")[0]!==d.mediaType)throw new Error("此材料的调阅授权已经结束");
  const data=await res.blob();if(generation!==sessionGeneration() || !open.value)return;preview.value=URL.createObjectURL(data);previewMime.value=d.mediaType;
  // #endif
  // #ifdef APP-PLUS
  const result=await uni.downloadFile({url,header});
  const remove=(f:string)=>plus.io.resolveLocalFileSystemURL(f,(e:any)=>e.remove(()=>{},()=>{}),()=>{});
  if(result.statusCode!==200 || generation!==sessionGeneration() || !open.value){if(result.tempFilePath)remove(result.tempFilePath);throw new Error("此材料的调阅授权已结束");}
  const ext=d.mediaType==="image/png"?"png":d.mediaType==="image/jpeg"?"jpg":"pdf";
  const name="review-"+d.id+"-"+Date.now()+"."+ext;
  try{preview.value=await new Promise<string>((resolve,reject)=>plus.io.resolveLocalFileSystemURL(result.tempFilePath,(entry:any)=>plus.io.requestFileSystem(plus.io.PRIVATE_DOC,sys=>entry.copyTo(sys.root,name,(copy:any)=>resolve(copy.toLocalURL()),reject),reject),reject));}finally{remove(result.tempFilePath);}
  if(generation!==sessionGeneration() || !open.value){dispose();return;}previewMime.value=d.mediaType;
  if(ext==="pdf")uni.openDocument({filePath:preview.value,fileType:"pdf",showMenu:false,fail:()=>{error.value="设备未能打开 PDF，请在电脑端查看。";dispose();}});
  // #endif
}
async function openGrant(d:BuyerDocumentItem){staff.value=await request({url:path.value+"/staff",method:"GET"});staffId.value=undefined;grantId.value=d.id;}
async function grant(d:BuyerDocumentItem){const to=new Date();to.setDate(to.getDate()+Number(days.value));const until=new Date(to.getTime()-to.getTimezoneOffset()*60000).toISOString().slice(0,19);
  await request({url:path.value+"/"+d.id+"/grants",method:"POST",data:{userId:staffId.value,purpose:purpose.value,until}});grantId.value=undefined;await load();}
async function revoke(doc:number,grant?:number){const ok=await new Promise<boolean>(r=>uni.showModal({title:grant?"撤回员工授权":"撤回材料",content:grant?"该员工将无法通过此用途查看。":"所有经办人将无法再次调阅此材料。",confirmText:"撤回",success:v=>r(v.confirm),fail:()=>r(false)}));if(!ok)return;
  await request({url:path.value+"/"+doc+(grant?"/grants/"+grant:"/revoke"),method:grant?"DELETE":"POST"});dispose();await load();}
</script>
<template><view v-if="eligible" class="evidence"><button size="mini" @click="toggle">{{open?"收起买受人材料":p.orderId?"买受人证件和授权材料":"授权给我的合同材料"}}</button>
 <view v-if="open" class="form"><picker v-if="!p.orderId && granted.length" :range="granted.map(g=>g.orderNo+' · '+buyerPurposes[g.purpose])" @change="selectedOrder=granted[Number($event.detail.value)].orderId;act(load)"><view class="control">{{granted.find(g=>g.orderId===selectedOrder)?.orderNo || "选择获授权合同"}}　›</view></picker>
  <text v-if="!p.orderId && !granted.length && !busy && !error">当前没有待调阅的合同材料。</text><text v-if="error" class="error">{{error}}</text><button v-if="error && !panel && !busy" @click="act(load)">重新读取</button><text v-if="busy">处理中…</text>
  <template v-if="panel?.buyers.length"><picker :range="panel.buyers.map(b=>b.name+' · '+(buyerRoles[b.role] || b.role))" @change="buyer=panel!.buyers[Number($event.detail.value)].ref"><view class="control">合同主体　{{buyerName}}　›</view></picker>
   <template v-if="mayReview || panel.reviews.some(r=>r.buyerRef===buyer)"><text class="heading">资格与按揭预审</text>
    <picker :disabled="!mayReview" :range="qualKeys.map(k=>buyerReviews[k])" @change="review.qualification=qualKeys[Number($event.detail.value)]"><view class="control">购房资格　{{buyerReviews[review.qualification]}}　›</view></picker>
    <picker :disabled="!mayReview" :range="mortgageKeys.map(k=>buyerReviews[k])" @change="review.mortgageReview=mortgageKeys[Number($event.detail.value)]"><view class="control">按揭预审　{{buyerReviews[review.mortgageReview]}}　›</view></picker>
    <input v-model="review.missing" :disabled="!mayReview" maxlength="500" class="control buyer-missing-field" aria-label="需补交的材料" placeholder="需补交的材料"/><button v-if="mayReview" size="mini" :disabled="busy" @click="act(saveReview)">保存核验</button></template>
   <text class="heading">已归档材料</text><text v-if="!items.length">该买受人暂无材料。</text>
   <view v-for="d in items" :key="d.id" class="form"><text>{{buyerKinds[d.kind]}} · {{materialStatus[d.status]}}</text><view class="actions">
    <button v-for="use in d.purposes" :key="use" size="mini" :disabled="busy" @click="act(()=>view(d,use))">{{buyerPurposes[use]}}查看</button>
    <template v-if="panel.canManage && d.status==='ACTIVE'"><button size="mini" @click="act(()=>openGrant(d))">授权给员工</button><button size="mini" @click="act(()=>revoke(d.id))">撤回材料</button></template></view>
    <view v-for="g in d.grants" :key="g.id"><text>{{g.staffName}} · {{buyerPurposes[g.purpose]}} · 至 {{g.allowedUntil.slice(0,10)}}</text><button size="mini" @click="act(()=>revoke(d.id,g.id))">撤回授权</button></view>
    <view v-if="grantId===d.id" class="form"><picker :range="staff" range-key="label" @change="staffId=staff[Number($event.detail.value)].id"><view class="control">{{staff.find(u=>u.id===staffId)?.label || '选择本店员工'}}　›</view></picker>
    <picker :range="purposeKeys.map(k=>buyerPurposes[k])" @change="purpose=purposeKeys[Number($event.detail.value)]"><view class="control">{{buyerPurposes[purpose]}}　›</view></picker>
    <picker :range="['1天','7天','30天','90天']" @change="days=[1,7,30,90][Number($event.detail.value)]"><view class="control">有效 {{days}} 天　›</view></picker><button :disabled="busy || !staffId" @click="act(()=>grant(d))">确认授权</button></view>
   </view>
   <view v-if="preview" class="form"><image v-if="previewMime.startsWith('image/')" mode="widthFix" :src="preview"/>
    <!-- #ifdef H5 --><iframe v-if="previewMime==='application/pdf'" title="已授权买受人资料" :src="preview" style="height:60vh;width:100%;border:0"/><!-- #endif -->
    <button size="mini" @click="dispose">结束调阅</button></view>
   <template v-if="panel.canManage"><text class="heading">上传材料</text><picker :range="kindKeys.map(k=>buyerKinds[k])" @change="kind=kindKeys[Number($event.detail.value)]"><view class="control">{{buyerKinds[kind]}}　›</view></picker>
    <input v-model="basis" maxlength="256" class="control buyer-consent-field" aria-label="客户书面授权号或同意记录号" placeholder="客户书面授权号或同意记录号"/><!-- #ifdef H5 --><button size="mini" @click="choose">{{selectedPath?"重新选择材料":"选择文件"}}</button><!-- #endif -->
    <!-- #ifdef APP-PLUS --><view class="actions"><button size="mini" @click="choose">拍照或选择图片</button><button size="mini" @click="pdfList">从应用文档选择 PDF</button></view>
    <view v-if="browse" class="form"><button v-if="folderStack.length" size="mini" @click="backFolder">上一级目录</button><text v-if="!folders.length">此目录没有 PDF。</text><button v-for="f in folders" :key="f.url" size="mini" @click="openPath(f)">{{f.name}}{{f.folder?"　›":""}}</button><button size="mini" @click="browse=false">关闭选择器</button></view>
    <text v-if="selectedPath">已选择材料，可提交归档。</text><!-- #endif -->
    <button type="primary" :disabled="busy || !selectedPath || !basis.trim()" @click="act(send)">归档到当前买受人</button></template>
  </template><text v-else-if="panel">{{panel.canManage?"请先登记合同买受人。":"没有授权给你的买受人材料。"}}</text></view></view></template>
<style scoped>.evidence{margin-top:16rpx}.form{display:flex;flex-direction:column;align-items:stretch;gap:14rpx;margin:16rpx 0}.heading{font-weight:650;margin-top:12rpx}.actions{display:flex;flex-wrap:wrap;gap:10rpx}.control{padding:15rpx;background:#f4f6f8;border-radius:8rpx}.form button{margin:0;align-self:flex-start}.form image{width:100%}.error{color:#913924}</style>
