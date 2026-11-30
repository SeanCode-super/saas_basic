<script setup lang="ts">
import {onMounted,ref} from "vue";
import {ElMessage} from "element-plus";
import {readReview,postReview,type SalesReport,type UnitReview} from "@/api/modules/real-estate-reviews";
import {estateTeamMembers,type TeamMember} from "@/api/modules/real-estate-operations";
import {listReProjects,type ReProjectRow} from "@/api/modules/real-estate";
import {useAuthStore} from "@/stores/modules/auth";
const today=new Date();const format=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
const period=ref<[string,string]>([format(new Date(today.getFullYear(),today.getMonth(),1)),format(today)]);
const project=ref<number>(),projects=ref<ReProjectRow[]>([]),report=ref<SalesReport>(),problem=ref(""),busy=ref(false);
const task=ref<UnitReview>(),open=ref(false),members=ref<TeamMember[]>([]),person=ref<number>(),title=ref(""),due=ref(format(today));
const auth=useAuthStore();
async function load(){if(!period.value) return;busy.value=true;problem.value="";
 try{report.value=await readReview<SalesReport>("analytics/visit-conversion",{from:period.value[0],through:period.value[1],projectId:project.value});}
 catch(e){report.value=undefined;problem.value=(e as Error).message;}finally{busy.value=false;}}
async function findProjects(q:string){projects.value=await listReProjects(false,{keyword:q,size:50});}
async function assign(row:UnitReview){task.value=row;person.value=undefined;title.value="核实改选原因并补充楼盘资料";members.value=await estateTeamMembers();open.value=true;}
async function save(){if(!task.value || !person.value || !title.value.trim())return;await postReview("analytics/units/"+task.value.id+"/review-task",{userId:person.value,title:title.value,due:due.value});open.value=false;ElMessage.success("已加入负责人的工作计划");}
onMounted(()=>{void findProjects("");void load();});
</script>
<template><section><h2>客户与带看转化</h2><div class="review-filters"><el-date-picker v-model="period" type="daterange" value-format="YYYY-MM-DD" range-separator="至" aria-label="统计期间"/>
<el-select v-model="project" placeholder="所有项目" filterable remote clearable :remote-method="findProjects" style="width:200px"><el-option v-for="p in projects" :key="p.id" :label="p.projectName" :value="p.id"/></el-select><el-button type="primary" :loading="busy" @click="load">查看统计</el-button></div>
<el-alert v-if="problem" type="error" :title="problem"/><template v-if="report"><dl class="totals">
<div><dt>邀约赴约率</dt><dd>{{report.attendancePercent==null?"无样本":report.attendancePercent+"%"}}</dd><small>实到 {{report.fulfilled}} 组 / 到期已接受 {{report.due}} 组</small></div>
<div><dt>提前双方取消</dt><dd>{{report.cancelled}} 组</dd></div><div><dt>自然到访</dt><dd>{{report.walkIns}} 组</dd></div>
<div><dt>净签约</dt><dd>{{report.netSigned}} 套</dd><small>签约 {{report.signed}} 套 · 撤约 {{report.rescinded}} 套</small></div></dl>
<p>按 {{report.timezone}} 的业务日期计算。改约取最后一次有效预约，自然到访单列。</p>
<h3>看过后改选的房号</h3><el-table :data="report.units" empty-text="所选期间暂无已登记房号的实际带看"><el-table-column prop="project" label="项目"/><el-table-column prop="unitLabel" label="房号"/><el-table-column prop="samples" label="实际带看组数"/><el-table-column prop="changed" label="改选组数"/><el-table-column prop="unknownReasons" label="原因待核"/>
<el-table-column label="已知原因" min-width="150"><template #default="{row}">价格 {{row.priceReasons}} · 户型 {{row.layoutReasons}} · 环境 {{row.surroundingsReasons}}</template></el-table-column>
<el-table-column v-if="auth.hasPermission('biz_real_estate:team')" label="跟进"><template #default="{row}"><el-button link type="primary" @click="assign(row)">派资料核查</el-button></template></el-table-column></el-table></template>
<el-dialog v-model="open" title="指派资料核查" width="460px"><el-form label-position="top"><el-form-item label="核查房号">{{task?.project}} {{task?.unitLabel}}</el-form-item>
<el-form-item label="负责人"><el-select v-model="person" filterable><el-option v-for="m in members" :key="m.id" :value="m.id" :label="m.label"/></el-select></el-form-item>
<el-form-item label="核查事项"><el-input v-model="title" maxlength="160"/></el-form-item><el-form-item label="完成日期"><el-date-picker v-model="due" value-format="YYYY-MM-DD"/></el-form-item></el-form>
<template #footer><el-button type="primary" :disabled="!person || !due || !title.trim()" @click="save">加入负责人工作计划</el-button></template></el-dialog></section></template>
<style scoped>.review-filters,.totals{display:flex;align-items:center;flex-wrap:wrap;gap:16px}.totals div{min-width:140px;padding:10px 0}.totals dd{margin:6px 0;font-size:25px;font-weight:600}.totals small,p{color:var(--el-text-color-secondary)}</style>
