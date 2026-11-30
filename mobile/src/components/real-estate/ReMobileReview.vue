<script setup lang="ts">
import {computed,ref,onMounted} from "vue";
import {reGet,rePost} from "../../utils/re-queues";
import {hasReAction} from "../../utils/re-navigation";
const p=defineProps<{kind:string}>();const policy=computed(()=>p.kind==="settings/policies");
const stamp=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
const now=new Date(),from=ref(stamp(new Date(now.getFullYear(),now.getMonth(),1))),through=ref(stamp(now)),data=ref<any>(),rows=ref<any[]>([]),error=ref(""),busy=ref(false);
const policyKey=ref("FILING_PROTECTION_DAYS"),levels=[{key:"HEADQUARTERS",text:"集团"},{key:"CITY_REGION",text:"区域"},{key:"STORE",text:"门店"},{key:"PROJECT",text:"项目"}];
const days=ref("7"),expiry=ref(""),basis=ref<number>();
const parents=computed(()=>rows.value.filter(row=>row.policyKey===policyKey.value && row.status==="PUBLISHED" && levels.findIndex(l=>l.key===row.scopeLevel)<level.value));
const level=ref(0),nodes=ref<any[]>([]),node=ref<number>(),applied=ref<any>(),form=ref(false),reason=ref(""),value=ref('{"days":7}');
const more=ref(false),scopeSearch=ref("");
async function readPolicies(append=false){
  try{
    const found=await reGet<any[]>("group/policies",{size:50,before:append?rows.value[rows.value.length-1]?.id:undefined});
    more.value=found.length===50;rows.value=append?[...rows.value,...found]:found;
  }catch(e:any){error.value=e.message;}
}
async function findNodes(){try{nodes.value=await reGet<any[]>("group/policies/scopes",{scope:levels[level.value].key,search:scopeSearch.value});}catch(e:any){error.value=e.message;}}
async function load(){busy.value=true;error.value="";try{if(policy.value){await readPolicies();}else{data.value=await reGet("analytics/visit-conversion",{from:from.value,through:through.value});}}catch(e:any){error.value=e.message;}finally{busy.value=false;}}
async function changeLevel(e:any){level.value=Number(e.detail.value);node.value=undefined;basis.value=undefined;applied.value=undefined;scopeSearch.value="";nodes.value=[];if(level.value)await findNodes();}
async function lookup(){try{error.value="";applied.value=await reGet("group/policies/effective",{policyKey:policyKey.value,asOf:through.value,storeNodeId:level.value===2?node.value:undefined,cityRegionNodeId:level.value===1?node.value:undefined,projectId:level.value===3?node.value:undefined});}catch(e:any){applied.value=undefined;error.value=e.message;}}
async function review(row:any,approve:boolean){const decision=await uni.showModal({title:approve?"核准例外":"退回例外",content:row.reason || row.policyKey});if(!decision.confirm)return;try{await rePost("group/policies/"+row.id+"/review",undefined,{approve});await load();}catch(e:any){error.value=e.message;}}
async function submit(){try{const content=policyKey.value==="FILING_PROTECTION_DAYS"?JSON.stringify({days:Number(days.value)}):value.value;JSON.parse(content);await rePost("group/policies",{scopeLevel:levels[level.value].key,orgNodeId:node.value,policyKey:policyKey.value,policyJson:content,parentPolicyId:level.value?basis.value:undefined,effectiveUntil:expiry.value || null,effectiveFrom:through.value,reason:reason.value});form.value=false;await load();}catch(e:any){error.value=e.message;}}
async function assign(row:any){try{const staff=await reGet<any[]>("team/members");if(!staff.length){error.value="没有可指派的人员";return;}assignRow.value=row;people.value=staff;}catch(e:any){error.value=e.message;}}
const people=ref<any[]>([]),assignRow=ref<any>();
async function choosePerson(e:any){const person=people.value[Number(e.detail.value)];if(!person || !assignRow.value)return;
 const note=await uni.showModal({title:"核查任务",editable:true,placeholderText:"说明需要补的资料"});if(!note.confirm || !note.content?.trim())return;
 try{await rePost("analytics/units/"+assignRow.value.id+"/review-task",{userId:person.id,title:note.content,due:stamp(now)});people.value=[];uni.showToast({title:"已加入今日计划"});}catch(e:any){error.value=e.message;}}
onMounted(load);
</script>
<template><view class="report"><template v-if="!policy"><picker mode="date" :value="from" @change="(e:any)=>from=e.detail.value"><view>自 {{from}}</view></picker><picker mode="date" :value="through" @change="(e:any)=>through=e.detail.value"><view>至 {{through}}</view></picker><button :disabled="busy" @click="load">查看所选期间</button>
<template v-if="data"><text class="lead">赴约率 {{data.attendancePercent==null?'无样本':data.attendancePercent+'%'}}</text><text>实到 {{data.fulfilled}} 组 / 到期已接受 {{data.due}} 组</text><text>提前取消 {{data.cancelled}} 组 · 自然到访 {{data.walkIns}} 组</text><text>净签约 {{data.netSigned}} 套（签 {{data.signed}}，撤 {{data.rescinded}}）</text><text>{{data.timezone}}</text>
<view v-for="row in data.units" :key="row.id" class="entry"><text>{{row.project}} · {{row.unitLabel}}</text><text>带看 {{row.samples}} 组 · 改选 {{row.changed}} 组 · 原因待核 {{row.unknownReasons}} 组</text><button v-if="hasReAction('team')" @click="assign(row)">派资料核查</button><picker v-if="assignRow?.id===row.id && people.length" :range="people" range-key="label" @change="choosePerson"><view>选择负责人</view></picker></view></template></template>
<template v-else><input v-model="policyKey" aria-label="政策标识" placeholder="政策标识"/><picker :range="levels" range-key="text" @change="changeLevel"><view>范围 · {{levels[level].text}}</view></picker>
<view v-if="level"><input v-model="scopeSearch" placeholder="查找门店、区域或项目" @confirm="findNodes"/><button @click="findNodes">查找</button></view><picker v-if="level" :range="nodes" range-key="name" @change="(e:any)=>node=nodes[Number(e.detail.value)]?.id"><view>{{nodes.find(n=>n.id===node)?.name||'选择适用项目或组织'}}</view></picker>
<picker mode="date" :value="through" @change="(e:any)=>through=e.detail.value"><view>业务日期 {{through}}</view></picker><button :disabled="!!level && !node" @click="lookup">查询当日有效规则</button>
<text v-if="applied">版本 #{{applied.id}} · {{applied.policyJson}}</text><button :disabled="!!level && !node" @click="form=!form">{{level?'申请范围例外':'新建集团政策'}}</button>
<view v-if="form" class="entry"><text>从 {{through}} 开始生效</text><template v-if="policyKey==='FILING_PROTECTION_DAYS'"><text>到访核销后的保护天数</text><input v-model="days" type="number" aria-label="保护天数"/></template><textarea v-else v-model="value" placeholder="规则内容（JSON）"/><picker mode="date" :value="expiry || through" @change="(e:any)=>expiry=e.detail.value"><view>截止日 {{expiry || '长期'}}</view></picker><button v-if="expiry" @click="expiry=''">改为长期</button><picker v-if="level && parents.length" :range="parents" range-key="id" @change="(e:any)=>basis=parents[Number(e.detail.value)].id"><view>上级依据 {{basis?'#'+basis:'选择政策版本'}}</view></picker><input v-model="reason" placeholder="变更依据"/><button :disabled="!!level && !reason.trim()" @click="submit">提交</button></view>
<view v-for="row in rows" :key="row.id" class="entry"><text>{{row.policyKey}} #{{row.id}}</text><text>{{row.effectiveFrom}} 至 {{row.effectiveUntil || '长期'}} · {{row.status==='PUBLISHED'?'已核准':row.status==='PENDING'?'待复核':'已退回'}}</text><text v-if="row.reason">{{row.reason}}</text><template v-if="row.status==='PENDING'"><button @click="review(row,true)">核准</button><button @click="review(row,false)">退回</button></template></view><button v-if="more" @click="readPolicies(true)">查看更多政策版本</button></template>
<text v-if="error" role="alert">{{error}}</text></view></template>
<style scoped>.report,.entry{display:grid;gap:10px}.report picker,.report input,.report textarea,.entry{padding:12px;border:1px solid #cdd8e0;border-radius:6px}.report button{min-height:44px;margin:0;font-size:16px}.lead{font-size:22px;font-weight:600}</style>
