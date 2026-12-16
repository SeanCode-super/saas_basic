<script setup lang="ts">
import {computed,onMounted,reactive,ref,watch} from "vue";
import {ElMessage} from "element-plus";
import {readReview,postReview,type PolicyRow} from "@/api/modules/real-estate-reviews";
import {formatEnumLabel} from "@/utils/display-format";
import ReTablePager from "./components/ReTablePager.vue";
import {useClientPagination} from "./components/useTablePagination";
const names:Record<string,string>={HEADQUARTERS:"集团",CITY_REGION:"区域",STORE:"门店",PROJECT:"项目"};
const status:Record<string,string>={PUBLISHED:"已核准",PENDING:"待复核",REJECTED:"已退回"};
const day=new Date(),today=[day.getFullYear(),String(day.getMonth()+1).padStart(2,"0"),String(day.getDate()).padStart(2,"0")].join("-");
const entries=ref<PolicyRow[]>([]),nodes=ref<{id:number;name:string}[]>([]),scopeId=ref<number>(),scope=ref("HEADQUARTERS"),date=ref(today),result=ref<PolicyRow>(),error=ref(""),open=ref(false);
const { page: policyPage, size: policySize, total: policyTotal, pagedRows: pagedEntries } = useClientPagination(entries, 20);
const form=reactive({policyKey:"FILING_PROTECTION_DAYS",policyJson:'{"days":7}',effectiveFrom:today,effectiveUntil:"",reason:"",parentPolicyId:undefined as number|undefined});
const days=ref(7);
const dayRule=computed(()=>form.policyKey==="FILING_PROTECTION_DAYS");
const isException=computed(()=>scope.value!=="HEADQUARTERS");
let generation=0;
const more=ref(false);
async function loadNodes(query=""){const mine=++generation;const list=isException.value?await readReview<{id:number;name:string}[]>("group/policies/scopes",{scope:scope.value,search:query}):[];if(mine===generation)nodes.value=list;}
watch(scope,()=>{scopeId.value=undefined;result.value=undefined;void loadNodes();});
async function load(append=false){
  try {
    const page=await readReview<PolicyRow[]>("group/policies",{size:50,before:append?entries.value.at(-1)?.id:undefined});
    more.value=page.length===50;
    entries.value=append?[...entries.value,...page]:page;
  } catch(e){error.value=(e as Error).message;}
}
async function lookup(){result.value=undefined;error.value="";try{result.value=await readReview<PolicyRow>("group/policies/effective",{policyKey:form.policyKey,asOf:date.value,storeNodeId:scope.value==="STORE"?scopeId.value:undefined,cityRegionNodeId:scope.value==="CITY_REGION"?scopeId.value:undefined,projectId:scope.value==="PROJECT"?scopeId.value:undefined});}catch(e){error.value=(e as Error).message;}}
async function save(){error.value="";try{await postReview("group/policies",{...form,policyJson:dayRule.value?JSON.stringify({days:days.value}):form.policyJson,effectiveUntil:form.effectiveUntil||null,scopeLevel:scope.value,orgNodeId:scopeId.value});open.value=false;await load();ElMessage.success(isException.value?"已提交例外申请":"集团政策已登记");}catch(e){error.value=(e as Error).message;}}
async function decide(row:PolicyRow,approve:boolean){try{await postReview("group/policies/"+row.id+"/review",undefined,{approve});await load();ElMessage.success("已记录复核结果");}catch(e){error.value=(e as Error).message;}}
onMounted(load);
</script>
<template><section><h2>组织政策与项目规则</h2><el-form inline label-position="top"><el-form-item label="适用范围"><el-select v-model="scope" style="width:140px"><el-option v-for="(label,k) in names" :key="k" :label="label" :value="k"/></el-select></el-form-item>
<el-form-item v-if="isException" :label="names[scope]"><el-select v-model="scopeId" remote filterable :remote-method="loadNodes" placeholder="输入名称查找" style="width:210px"><el-option v-for="n in nodes" :key="n.id" :label="n.name" :value="n.id"/></el-select></el-form-item>
<el-form-item label="政策"><el-select v-model="form.policyKey" filterable allow-create style="width:220px"><el-option label="报备保护期" value="FILING_PROTECTION_DAYS"/><el-option label="客户回收天数" value="POOL_RECLAIM_DAYS"/>
<el-option v-for="k in [...new Set(entries.map(r=>r.policyKey))].filter(k=>!['FILING_PROTECTION_DAYS','POOL_RECLAIM_DAYS'].includes(k))" :key="k" :value="k"/></el-select></el-form-item>
<el-form-item label="查询业务日期"><el-date-picker v-model="date" value-format="YYYY-MM-DD"/></el-form-item></el-form>
<div><el-button :disabled="!date || (isException && !scopeId)" @click="lookup">查询当日有效规则</el-button><el-button type="primary" :disabled="isException && !scopeId" @click="open=true">{{isException?'申请例外':'新增集团政策'}}</el-button></div>
<el-alert v-if="error" type="error" :title="error"/><p v-if="result">当日采用{{names[result.scopeLevel]}}规则，版本 #{{result.id}}，内容 {{result.policyJson}}</p>
<h3>政策版本与审批记录</h3><el-table :data="pagedEntries" empty-text="尚未登记政策"><el-table-column prop="id" label="版本号" width="80"/><el-table-column label="政策" min-width="130"><template #default="{row}">{{formatEnumLabel(row.policyKey)}}</template></el-table-column><el-table-column label="范围"><template #default="{row}">{{names[row.scopeLevel]}} {{row.orgNodeId||''}}</template></el-table-column><el-table-column label="有效期" min-width="145"><template #default="{row}">{{row.effectiveFrom}} 至 {{row.effectiveUntil||'长期'}}</template></el-table-column><el-table-column label="状态"><template #default="{row}">{{status[row.status]}}</template></el-table-column><el-table-column prop="reason" label="审批依据"/><el-table-column label="办理"><template #default="{row}"><template v-if="row.status==='PENDING'"><el-button link type="primary" @click="decide(row,true)">核准</el-button><el-button link @click="decide(row,false)">退回</el-button></template></template></el-table-column></el-table><ReTablePager v-model:page="policyPage" v-model:size="policySize" :total="policyTotal"/><el-button v-if="more" style="margin-top:6px" @click="load(true)">加载更多历史版本</el-button>
<el-dialog v-model="open" :title="isException?'提交例外申请':'登记集团政策'" width="460px"><el-form label-position="top"><el-form-item label="生效日"><el-date-picker v-model="form.effectiveFrom" value-format="YYYY-MM-DD"/></el-form-item><el-form-item label="截止日（长期可留空）"><el-date-picker v-model="form.effectiveUntil" value-format="YYYY-MM-DD"/></el-form-item><el-form-item v-if="dayRule" label="到访核销后的保护天数"><el-input-number v-model="days" :min="1" :max="365" :precision="0"/> 天</el-form-item><el-form-item v-else label="规则内容（JSON）"><el-input v-model="form.policyJson" type="textarea"/></el-form-item><el-form-item v-if="isException" label="所依据的上级政策"><el-select v-model="form.parentPolicyId" clearable><el-option v-for="r in entries.filter(r=>r.policyKey===form.policyKey && r.status==='PUBLISHED' && r.scopeLevel!==scope)" :key="r.id" :value="r.id" :label="names[r.scopeLevel]+' #'+r.id+' '+r.effectiveFrom"/></el-select></el-form-item><el-form-item label="变更或例外依据"><el-input v-model="form.reason" maxlength="300"/></el-form-item></el-form><el-alert v-if="error" :title="error" type="error"/><template #footer><el-button type="primary" :disabled="!form.effectiveFrom || (isException && !form.reason.trim())" @click="save">提交</el-button></template></el-dialog></section></template>
