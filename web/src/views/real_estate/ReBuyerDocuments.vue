<script setup lang="ts">
import { computed,ref,watch } from "vue";
import { ElMessage,ElMessageBox } from "element-plus";
import { http } from "@/api/http";
import { useAuthStore } from "@/stores/modules/auth";
import { buyerKinds,buyerPurposes,buyerReviews,buyerRoles,materialStatus,type BuyerDocumentsPanel,type BuyerDocumentItem,type BuyerReview,type BuyerDocumentAccess } from "../../../../shared/real-estate/buyer-documents";

const props=defineProps<{orderId?:number}>();
const auth=useAuthStore();
const eligible=computed(()=>["trade","cashier","cash_review","service"].some(a=>auth.hasPermission("biz_real_estate:"+a)));
const selectedOrder=ref<number>(),granted=ref<BuyerDocumentAccess[]>([]);
const account=computed(()=>[auth.currentUser?.tenantId,auth.currentUser?.userId].join(":"));
watch(account,()=>{open.value=false;panel.value=undefined;granted.value=[];file.value=undefined;});
const url=computed(()=>"/real-estate/orders/"+(props.orderId || selectedOrder.value)+"/buyer-documents");
const open=ref(false),busy=ref(false),error=ref(""),panel=ref<BuyerDocumentsPanel>();
const buyer=ref(""),kind=ref("IDENTITY"),basis=ref(""),file=ref<File>(),fileInput=ref<HTMLInputElement>(),requestId=ref("");
const review=ref<BuyerReview>({buyerRef:"",qualification:"PENDING",mortgageReview:"PENDING",missing:""});
const staff=ref<{id:number;label:string;deptName?:string}[]>([]),grantee=ref<number>(),purpose=ref("MORTGAGE"),validDays=ref(7),grantDoc=ref<number>();
const rows=computed(()=>panel.value?.items.filter(d=>d.buyerRef===buyer.value) || []);
const editable=computed(()=>panel.value?.canManage || rows.value.some(d=>d.purposes.includes("MORTGAGE")));
function initReview(){const saved=panel.value?.reviews.find(r=>r.buyerRef===buyer.value);review.value=saved?{...saved}:{buyerRef:buyer.value,qualification:"PENDING",mortgageReview:"PENDING",missing:""};}
watch(buyer,()=>{initReview();grantDoc.value=undefined;file.value=undefined;basis.value="";if(fileInput.value)fileInput.value.value="";});
watch(()=>props.orderId,()=>{panel.value=undefined;open.value=false;error.value="";buyer.value="";});
async function load(){const r=await http.get(url.value);panel.value=r.data.data;if(!panel.value?.buyers.some(b=>b.ref===buyer.value))buyer.value=panel.value?.buyers[0]?.ref || "";initReview();}
async function act(f:()=>Promise<void>){if(busy.value)return;busy.value=true;error.value="";try{await f();}catch(e:any){error.value=e.response?.data?.message || e.message || "操作失败，请重试";}finally{busy.value=false;}}
function enter(){open.value=true;selectedOrder.value=undefined;panel.value=undefined;void act(async()=>{
    if(props.orderId){await load();return;}granted.value=(await http.get("/real-estate/buyer-document-authorizations")).data.data;
    if(granted.value.length===1){selectedOrder.value=granted.value[0].orderId;await load();}
  });}
function pick(e:Event){file.value=(e.target as HTMLInputElement).files?.[0];requestId.value=crypto.randomUUID();}
async function upload(){if(!file.value || !basis.value.trim())return;const data=new FormData();data.set("file",file.value);data.set("buyerRef",buyer.value);data.set("kind",kind.value);data.set("basis",basis.value.trim());data.set("requestId",requestId.value);
  await http.post(url.value,data,{timeout:60000});file.value=undefined;basis.value="";if(fileInput.value)fileInput.value.value="";await load();ElMessage.success("材料已归档");}
async function saveReview(){await http.put(url.value+"/review",{...review.value,buyerRef:buyer.value});await load();ElMessage.success("核验记录已保存");}
async function download(row:BuyerDocumentItem,use:string){const who=account.value;const r=await http.get<Blob>(url.value+"/"+row.id+"/content",{params:{purpose:use},responseType:"blob",protectBinaryQuery:true});
  if(who!==account.value || !open.value)return;
  if(r.data.type.split(";")[0]!==row.mediaType)throw new Error("材料调阅未成功，请重新核对授权");
  const link=document.createElement("a");link.href=URL.createObjectURL(r.data);link.download=buyerKinds[row.kind]+"-"+row.id+"."+({"image/png":"png","image/jpeg":"jpg"}[row.mediaType] || "pdf");link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);}
async function staffSearch(keyword=""){const r=await http.get(url.value+"/staff",{params:{keyword}});staff.value=r.data.data;}
async function showGrant(row:BuyerDocumentItem){grantDoc.value=row.id;grantee.value=undefined;await staffSearch();}
async function grant(row:BuyerDocumentItem){if(!grantee.value)return;const date=new Date();date.setDate(date.getDate()+validDays.value);const until=new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,19);
  await http.post(url.value+"/"+row.id+"/grants",{userId:grantee.value,purpose:purpose.value,until});grantDoc.value=undefined;await load();ElMessage.success("已设置材料授权");}
async function end(row:number,grantId?:number){try{await ElMessageBox.confirm(grantId?"撤回后，该员工将不能再按此用途下载材料。":"撤回后，所有经办人将不能再下载这份材料。","确认撤回",{confirmButtonText:"撤回",cancelButtonText:"取消",type:"warning"});}catch{return;}
  if(grantId)await http.delete(url.value+"/"+row+"/grants/"+grantId);else await http.post(url.value+"/"+row+"/revoke");await load();}
</script>
<template>
  <el-button v-if="eligible" @click="enter">{{props.orderId?"买受人证件和授权材料":"授权给我的合同材料"}}</el-button>
  <el-dialog v-model="open" title="买受人材料" width="min(700px, 96vw)" append-to-body destroy-on-close>
    <label v-if="!props.orderId && granted.length">选择获授权的合同<el-select v-model="selectedOrder" filterable placeholder="选择合同与用途" @change="act(load)"><el-option v-for="g in granted" :key="g.orderId+'-'+g.purpose" :value="g.orderId" :label="g.orderNo+' · '+buyerPurposes[g.purpose]"/></el-select></label>
    <p v-else-if="!props.orderId && !busy && !error">当前没有待调阅的合同材料。</p><el-alert v-if="error" type="error" :title="error" show-icon :closable="false"/><div v-if="!panel && !busy && error"><el-button @click="act(load)">重新读取</el-button></div>
    <div v-if="panel?.buyers.length" class="buyer-file-form">
      <label>合同主体<el-select v-model="buyer"><el-option v-for="person in panel.buyers" :key="person.ref" :value="person.ref" :label="person.name+' · '+(buyerRoles[person.role] || person.role)"/></el-select></label>
      <section v-if="editable || panel.reviews.some(r=>r.buyerRef===buyer)"><h3>资格与按揭预审</h3><div class="buyer-cols">
        <label>购房资格<el-select v-model="review.qualification" :disabled="!editable"><el-option v-for="k in ['PENDING','PASSED','MISSING','REJECTED']" :key="k" :value="k" :label="buyerReviews[k]"/></el-select></label>
        <label>按揭预审<el-select v-model="review.mortgageReview" :disabled="!editable"><el-option v-for="(label,k) in buyerReviews" :key="k" :value="k" :label="label"/></el-select></label></div>
        <label>待补材料<el-input v-model="review.missing" :readonly="!editable" maxlength="500" placeholder="例如近六个月收入证明" /></label><el-button v-if="editable" :disabled="busy" @click="act(saveReview)">保存核验</el-button>
      </section>
      <section><h3>已归档材料</h3><p v-if="!rows.length">该买受人暂无材料。</p><article v-for="row in rows" :key="row.id">
        <strong>{{buyerKinds[row.kind]}}</strong> · {{materialStatus[row.status]}} · {{row.uploadedAt.slice(0,10)}}
        <div class="buyer-actions"><el-button v-for="use in row.purposes" :key="use" size="small" :disabled="busy" @click="act(()=>download(row,use))">{{buyerPurposes[use]}}下载</el-button>
        <template v-if="panel.canManage && row.status==='ACTIVE'"><el-button size="small" :disabled="busy" @click="act(()=>showGrant(row))">授权给员工</el-button><el-button link type="danger" @click="act(()=>end(row.id))">撤回材料</el-button></template></div>
        <div v-for="g in row.grants" :key="g.id">{{g.staffName}} · {{buyerPurposes[g.purpose]}} · 至 {{g.allowedUntil.slice(0,10)}} <el-button link @click="act(()=>end(row.id,g.id))">撤回授权</el-button></div>
        <div v-if="grantDoc===row.id" class="buyer-file-form"><label>授权员工<el-select v-model="grantee" filterable remote :remote-method="staffSearch" placeholder="搜索本店员工"><el-option v-for="u in staff" :key="u.id" :label="u.label" :value="u.id"/></el-select></label>
          <div class="buyer-cols"><label>使用用途<el-select v-model="purpose"><el-option v-for="(label,k) in buyerPurposes" :key="k" :value="k" :label="label"/></el-select></label><label>有效天数<el-input-number v-model="validDays" :min="1" :max="90"/></label></div>
          <el-button :disabled="busy || !grantee" @click="act(()=>grant(row))">确认授权</el-button></div>
      </article></section>
      <section v-if="panel.canManage"><h3>上传材料</h3><label>材料类型<el-select v-model="kind"><el-option v-for="(name,k) in buyerKinds" :key="k" :label="name" :value="k"/></el-select></label>
        <label>客户授权凭据<el-input v-model="basis" placeholder="填写书面授权编号或同意记录编号" maxlength="256"/></label>
        <div class="file-picker-row">
          <span class="file-picker-label">选择文件（PDF、JPG、PNG，最大 8 MB）</span>
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
            <el-button size="small" plain @click="fileInput?.click()">选择附件</el-button>
            <span style="font-size: 12px; color: #475569">{{ file ? file.name : '未选择文件' }}</span>
          </div>
          <input ref="fileInput" type="file" accept="application/pdf,image/jpeg,image/png" style="display: none" @change="pick" />
        </div>
        <el-button type="primary" :disabled="busy || !file || !basis.trim() || file.size>8*1024*1024" @click="act(upload)">归档到当前买受人</el-button></section>
    </div><p v-else-if="panel">{{panel.canManage?"请先在成交单登记买受人。":"没有授权给你的买受人材料。"}}</p><p v-else-if="busy">正在读取材料…</p>
  </el-dialog>
</template>
<style scoped>
.buyer-file-form,.buyer-file-form section,.buyer-file-form label{display:grid;gap:.55rem}.buyer-file-form{gap:1rem}.buyer-file-form section{border-top:1px solid var(--el-border-color-light);padding-top:.8rem}.buyer-file-form h3,.buyer-file-form p{margin:0}.buyer-file-form label{font-weight:500;gap:.3rem}.buyer-file-form button{justify-self:start}.buyer-file-form article{padding:.4rem 0}.buyer-cols,.buyer-actions{display:flex;flex-wrap:wrap;align-items:end;gap:.6rem}.buyer-cols label{flex:1;min-width:160px}.buyer-actions{margin:.4rem 0}
</style>
