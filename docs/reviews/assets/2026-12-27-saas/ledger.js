'use strict'
// 试点假设。企业的业务回款不进入本表。金额以元输入，展示账目在每行汇总后取整到分。
const plans=pilotPolicy.plans
const llms=[
 {id:'qwen3.7-flash-2026-07-15',name:'千问 3.7 Flash',input:.2,out:.8},
 {id:'qwen3.7-plus-2026-05-26',name:'千问 3.7 Plus',input:2,out:8},
 {id:'deepseek-flash',name:'DeepSeek Flash 高峰',input:2,out:8},
 {id:'deepseek-flash',name:'DeepSeek Flash 空闲',input:1,out:4},
 {id:'deepseek-v4-pro',name:'DeepSeek V4 Pro 高峰',input:9,out:27},
 {id:'deepseek-v4-pro',name:'DeepSeek V4 Pro 空闲',input:4.5,out:13.5}
]
const asrs=[{id:'fun-asr',rate:.00022},{id:'paraformer-v2',rate:.00008}]
const def={lite:0,deep:1,voice:0}
const num=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:4})
const pct=n=>n===null?'—':(100*n).toFixed(1)+'%'
const cny=n=>n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})
const money=n=>(n<0?'−':'')+'¥'+cny(Math.abs(n))
const round=n=>Math.sign(n)*Math.round((Math.abs(n)+1e-9)*100)/100
const sum=(rows,k)=>round(rows.reduce((a,b)=>a+b[k],0))
function preset(i){
 const p=plans[i]
 return {i,seats:[1,5,20,20][i],text:120,deep:10,audio:10,ocr:10,memo:20,serve:p.serve,host:0,ops:0,reserve:10,storage:.002,fee:.6,free:0,base:p.base,gift:p.gift}
}
function quote(x,r=def){
 const p=plans[x.i],s=x.seats,t=x.text*s,d=x.deep*s,n=x.audio*s,min=n*30,o=x.ocr*s
 const quota=pilotPolicy.allowance(p,s,x.gift)
 const accepted={text:Math.min(t,quota.text),ocr:Math.min(o,quota.ocr),memo:Math.min((x.memo||0)*s,quota.memo)}
 const stopped=t-accepted.text+o-accepted.ocr+(x.memo||0)*s-accepted.memo
 const shortMin=accepted.memo*2
 const cost=(m,i,k)=> (i*llms[m].input+k*llms[m].out)/1000000
 const lines=[
  ['日常文字（席位包）',accepted.text,'次',0,round(accepted.text*cost(r.lite,3000,500))],
  ['深度分析',d,'次',round(d*pilotPolicy.fees.deep),round(d*cost(r.deep,12000,1500))],
  ['长录音转写',min,'分钟',round(min*pilotPolicy.fees.longMinute),round(min*60*asrs[r.voice].rate)],
  ['长录音摘要（已含）',n,'份',0,round(n*cost(r.lite,10000,1000))],
  ['资料识别（席位包）',accepted.ocr,'页',0,round(accepted.ocr*(2000*.3+500*.5)/1000000)],
  ['本人两分钟复盘（席位包）',accepted.memo,'次',0,round(accepted.memo*(120*asrs[r.voice].rate+cost(r.lite,1000,300)))]
 ]
 const seatFee=quota.seatFee,sub=round(x.base+seatFee)
 const buy=sum(lines,4),list=sum(lines,3),credit=Math.min(list,quota.gift)
 const extra=x.free?0:round(list-credit),revenue=round(sub+x.host+extra)
 const channelCost=gross=>Math.floor((Math.round(gross*100)*Math.round(x.fee*10)+500)/1000)/100
 const reserve=round(buy*x.reserve/100),storage=round((min+shortMin)*x.storage),channel=channelCost(revenue)
 const direct=round(buy+reserve+storage+x.serve+x.ops+channel)
 const margin=round(revenue-direct)
 const avg=round((min*60*asrs[r.voice].rate+n*cost(r.lite,10000,1000))*(1+x.reserve/100)+storage)
 const perCall=1800*asrs[r.voice].rate+cost(r.lite,10000,1000)
 // 渠道费按整张账单舍入到分。找出能覆盖实际成本的首个整数分。
 if(!Number.isFinite(x.fee)||x.fee<0||x.fee>=100)throw Error('渠道费率无效')
 const fixed=round(direct-channel),other=round(extra+x.host+seatFee)
 const covers=cents=>{
  const gross=round(cents/100+other)
  return round(gross-channelCost(gross))>=fixed
 }
 let lo=0,hi=Math.max(0,Math.ceil((fixed/(1-x.fee/100)-other)*100)+1)
 while(lo<hi){
  const mid=Math.floor((lo+hi)/2)
  if(covers(mid))hi=mid
  else lo=mid+1
 }
 console.assert(round(margin+direct)===revenue && round(list-credit)===(x.free?round(list-credit):extra),'账目不平')
 return {x,lines,n,min,quota,accepted,shortMin,stopped,buy,list,sub,seatFee,extra,revenue,reserve,storage,channel,direct,margin,avg,perCall,credit,rate:revenue?margin/revenue:null,floor:lo/100}
}
const samples=[
 {name:'林岚的个人空间',...preset(0),text:91,deep:5,audio:4},
 {name:'朝阳选房小组',...preset(1),text:154,deep:8,audio:14},
 {name:'京和置业',...preset(2)},
 {name:'北辰房产集团',...preset(3),text:65,deep:14,audio:3,host:2800,ops:2100}
]
const labels=['订阅与托管','AI 超额收入','模型采购','月贡献']
const keys=['contract','extra','buy','margin']
function book(routes,mult=1){
 const rows=samples.map(x=>{const q=quote({...x,audio:Math.round(x.audio*mult)},routes);return {...q,contract:q.sub+x.host}})
 const totals=Object.fromEntries([...keys,'revenue','direct','min'].map(k=>[k,sum(rows,k)]))
 console.assert(round(totals.revenue-totals.direct)===totals.margin && round(totals.contract+totals.extra)===totals.revenue)
 return {rows,totals}
}
console.assert(quote(preset(2)).quota.gift===240 && quote(preset(2)).extra===420 && quote(preset(2)).revenue===2409)
