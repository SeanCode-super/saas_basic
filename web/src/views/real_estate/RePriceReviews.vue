<script setup lang="ts">
import {ref,watch} from "vue";
import {ElMessage,ElMessageBox} from "element-plus";
import {readReview,postReview,type PriceReview} from "@/api/modules/real-estate-reviews";
import {useAuthStore} from "@/stores/modules/auth";
const props=defineProps<{projectId:number}>(),emit=defineEmits<{changed:[]}>();
const rows=ref<PriceReview[]>([]),error=ref("");const auth=useAuthStore();
const money=(n:number)=>Number(n).toLocaleString("zh-CN");
const states:Record<string,string>={PENDING:"待复核",APPROVED:"已生效",REJECTED:"已退回"};
async function load(){error.value="";try{rows.value=await readReview<PriceReview[]>("projects/"+props.projectId+"/price-proposals");}catch(e){error.value=(e as Error).message;}}
watch(()=>props.projectId,load,{immediate:true});
async function review(row:PriceReview,approve:boolean){const result=await ElMessageBox.prompt("填写核价依据",approve?"确认公布新价格":"退回变价申请",{inputPattern:/\S/,inputErrorMessage:"请填写依据"}).catch(()=>null);
 if(!result)return;await postReview("price-proposals/"+row.id+"/review",{approve,note:result.value});await load();emit("changed");ElMessage.success(approve?"已更新房价并通知受影响的顾问":"已退回");}
</script>
<template><section><h3>变价复核</h3><p>导入已有房号的新价格后在这里复核。通过后房价才对销售生效。</p><el-alert v-if="error" :title="error" type="error"/><el-table v-else :data="rows" empty-text="暂无变价申请"><el-table-column prop="unitLabel" label="房号"/><el-table-column label="当前总价（元）"><template #default="{row}">{{money(row.oldTotal)}}</template></el-table-column><el-table-column label="申请总价（元）"><template #default="{row}">{{money(row.totalPrice)}}</template></el-table-column><el-table-column label="处理状态"><template #default="{row}">{{states[row.status]}}</template></el-table-column><el-table-column prop="note" label="审核依据"/><el-table-column v-if="auth.hasPermission('biz_real_estate:team') || auth.hasPermission('biz_real_estate:governance')" label="办理" min-width="120"><template #default="{row}"><template v-if="row.status==='PENDING'"><el-button link type="primary" @click="review(row,true)">核准</el-button><el-button link @click="review(row,false)">退回</el-button></template></template></el-table-column></el-table></section></template>
