export const originChannels = [
  {value:"UNKNOWN",label:"来源待确认"},
  {value:"SELF_DEVELOPED",label:"顾问自拓"},
  {value:"COMPANY_ASSIGNED",label:"公司资源"},
  {value:"REFERRAL",label:"客户转介绍"}
];
export function originLabel(value?:string) {
  return originChannels.find(row=>row.value===value)?.label || "来源待确认";
}
export type CandidateProject = {projectCode:string;projectName:string};
export function entrySubmissionKey(){
  let previous="",key="";
  return (payload:unknown)=>{
    const current=JSON.stringify(payload);
    if(!key || current!==previous){previous=current;key="estate-"+(globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2));}
    return key;
  };
}
