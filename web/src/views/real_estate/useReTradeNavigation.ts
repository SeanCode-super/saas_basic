import {computed} from "vue";
import {useRouter,type LocationQueryRaw} from "vue-router";
import {useRePageAccess,useReWorkPage} from "./useReWorkPage";
export function tradeId(value:unknown){const n=Number(value);return Number.isSafeInteger(n)&&n>0?n:undefined;}
export function useReTradeNavigation(){
  const router=useRouter();const {route,handle,recordId}=useReWorkPage(),allowed=useRePageAccess();
  const origin=computed(()=>{const from=String(route?.query?.from || "");return /^(contracts|onsite)\/[a-z]+$/.test(from) && allowed(from)?from:"";});
  function go(target:string,id?:number,context:{projectId?:number;opportunityId?:number;unitId?:number;newQuote?:string;batch?:string}={}){
    if(!allowed(target))return;
    void router.push({path:"/apps/real_estate/"+target+(id?"/"+id:""),query:{...context,from:handle.value||undefined,fromId:recordId.value}});
  }
  function back(){if(origin.value)void router.push({path:"/apps/real_estate/"+origin.value+(tradeId(route.query.fromId)?"/"+tradeId(route.query.fromId):""),query:{projectId:tradeId(route.query.projectId),opportunityId:tradeId(route.query.opportunityId)}});}
  function savedRecord(id:number,projectId:number,opportunityId:number){
    const query:LocationQueryRaw={...route.query,projectId:String(projectId),opportunityId:String(opportunityId)};
    delete query.newQuote;delete query.unitId;
    return router.replace({path:"/apps/real_estate/"+handle.value+"/"+id,query});
  }
  return {go,allowed,origin,back,savedRecord};
}
