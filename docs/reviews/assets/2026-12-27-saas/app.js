'use strict'
const $=x=>document.getElementById(x)
const map=[
 ['经营管理',['overview','订阅与服务成本','M3 3v18h18M7 16l5-6 3 3 6-8'],['renew','激活与续费','M3 11a9 9 0 1 1 3 7M3 5v6h6M12 6v6l4 2'],['clients','租户与席位','M4 21V3h11v18m-8-14h5m-5 4h5m-5 4h5M2 21h20m-4-11h3v11'],['plans','套餐与报价','M2 6l10-4 10 4-10 5zM2 12l10 5 10-5M2 17l10 5 10-5'],['bills','账单与核对','M5 3h14v18l-4-2-3 2-3-2-4 2zM9 8h6M9 12h4']],
 ['AI 服务',['models','模型选型','M4 6h16M4 12h16M4 18h16M9 4v4M16 10v4M7 16v4'],['cost','用量与利润试算','M4 3h16v18H4zM7 7h10M8 12h1m3 0h1m3 0h1M8 16h1m3 0h1m3 0h1'],['tests','房产样本盲评','M8 4H4v17h16V4h-4M8 3h8v4H8zM8 14l3 3 5-6']],
 ['交付与服务',['delivery','环境与迁移','M3 3h18v7H3zM3 14h18v7H3zM7 6v1m0 10v1'],['tickets','工单与审计','M2 5h20v5a2 2 0 0 0 0 4v5H2v-5a2 2 0 0 0 0-4zM16 5v4m0 5v5']],
 ['产品评审',['matrix','版本与岗位菜单','M3 3h18v18H3zM3 9h18M9 9v12'],['design','产品与研发方案','M5 2h9l5 5v15H5zM14 2v5h5M8 12h8M8 16h6']]
]
const pages=Object.fromEntries(map.flatMap(g=>g.slice(1)))
function nav(k){$('nav').innerHTML=map.map(([group,...links])=>`<div class="group">${group}</div>`+links.map(([id,label,d])=>`<a href="#${id}" ${k===id?'aria-current="page"':''}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" aria-hidden="true"><path d="${d}"/></svg>${label}</a>`).join('')).join('')}
nav('overview')
const old='workspace.html#'
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const go=(id,label,cls='btn')=>`<a class="${cls}" href="#${id}">${label}</a>`
const jump=(href,name,cls='')=>`<a class="${cls}" href="${href}" target="_blank" rel="noopener noreferrer">${name} ↗</a>`
const btn=(a,s,c='',i='')=>`<button type="button" data-action="${a}" data-id="${i}" class="${c}">${s}</button>`
const sel=(id,items,ix,label)=>`<select aria-label="${label}" id="${id}">${items.map((v,i)=>`<option value="${i}" ${i===ix?'selected':''}>${esc(v)}</option>`).join('')}</select>`
const title=(line,act='')=>`<div class="top"><div><h1>${pages[page]}</h1><p>${line}</p></div><div class="tools">${act}</div></div>`
const panel=(h,s,a='',tail='')=>`<section class="panel">${h?`<div class="bar"><h2>${h}</h2>${a}</div>`:''}${s}${tail?`<div class="tail">${tail}</div>`:''}</section>`
const pad=s=>`<div class="pad">${s}</div>`
const detail=(s,t='')=>`<b>${s}</b>${t?`<small>${t}</small>`:''}`
const row=(s,t)=>`<div class="row"><span>${s}</span><span>${t}</span></div>`
const facts=rows=>'<dl>'+rows.map(([l,s])=>`<div><dt>${l}</dt><dd>${s}</dd></div>`).join('')+'</dl>'
const table=(heads,rows,cl='')=>`<table class="${cl}"><thead><tr>${heads.map(l=>`<th scope="col">${l}</th>`).join('')}</tr></thead><tbody>${rows.map(c=>'<tr>'+c.map((s,i)=>`<td data-l="${heads[i]}"><i>${s}</i></td>`).join('')+'</tr>').join('')}</tbody></table>`
const kpis=cols=>'<div class="kpis">'+cols.map(([l,n])=>`<div>${l}<b>${n}</b></div>`).join('')+'</div>'
const bar=(n,total)=>`<span class="mini"><span style="width:${total>0?Math.max(0,Math.min(100,n/total*100)):0}%"></span></span>`
const cash=n=>n<0?`<span class="bad">${money(n)}</span>`:money(n)
const note=s=>`<p class="note">${s}</p>`
const plural=n=>plans[n].name+'版'
const buttons=s=>`<div class="tools">${s}</div>`
const aria=(name,value)=>`<label>${name}${value}</label>`
const modelInfo=()=>`${llms[route.lite].name} / ${llms[route.deep].name} / ${asrs[route.voice].id}`
let route={...def},scenario=preset(2),metric=3,trial=[],events=[],page='overview',timer
const api=$('popup')
const logs=message=>events.unshift({when:new Date().toLocaleTimeString('zh-CN',{hour12:false}),message})
function toast(t){clearTimeout(timer);$('notice').textContent=t;$('notice').hidden=false;timer=setTimeout(()=>$('notice').hidden=true,3200)}
function modal(heading,s){api.innerHTML=`<div class="bar"><h2 id="popTitle">${heading}</h2>${btn('close','关闭')}</div>`+pad(s);api.showModal()}
function download(file,rows){
 const data=rows.map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n')
 const url=URL.createObjectURL(new Blob(['\ufeff',data],{type:'text/csv;charset=UTF-8'}))
 const a=document.createElement('a');a.href=url;a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)
}
const invoice=()=>book(route)
const tenantName=q=>detail(q.x.name,plural(q.x.i)+' · '+q.x.seats+' 席')
function overview(){
 const {rows,totals:t}=invoice()
 const share=sum(rows.map(r=>r.lines[2]),4)/t.buy
 const tabs=`<div class="kpis">${keys.map((k,i)=>`<button type="button" data-action="metric" data-id="${i}" aria-pressed="${i===metric}">${labels[i]}（元）<b>${cny(t[k])}</b></button>`).join('')}</div>`
 const graph=pad(`<div class="legend"><strong>每人每月增加带看长录音后，${labels[metric]}怎么变</strong><span>每场 30 分钟 · 元 / 月</span></div><svg id="curve" role="img" class="chart" aria-label="每人额外录音场数和${labels[metric]}"></svg><div class="legend" id="point"></div>`)
 const grid=table(['付费空间','月录音分钟','订阅与托管','AI 超额收入','模型采购','全部直接成本','月贡献','测算'],rows.map((q,i)=>[tenantName(q),num(q.min),money(q.contract),money(q.extra),money(q.buy),money(q.direct),detail(cash(q.margin),bar(q.margin,Math.max(...rows.map(a=>a.margin)))),btn('calc','查看','flat',i)]))
 return title(`4 个模拟空间每月长录音 ${num(t.min)} 分钟，长录音转写费占采购的 ${pct(share)}。`,go('models','切换模型')+go('cost','试算一家公司','btn primary'))+
 panel('',tabs+graph,'',`月贡献 = 服务收入 ${money(t.revenue)} − 直接成本 ${money(t.direct)}。成本含模型采购，未计获客、税费及研发。`)+
 panel('各空间的收入和成本',grid,btn('exportBook','导出测算','flat'),'按整月模拟，未接入真实账号及支付。试用空间单独登记。')+
 panel('交付与核对',pad(row(detail('京和置业 · 申请独立环境',failed?'旧链接异常，已恢复源端写入。':'演练进度 · '+steps[stage][0]),go('delivery','查看交付'))+row(detail('朝阳选房小组 · 充值到账核对',recharged?'已核对，重复通知未入账。':'待核对重复回调和付款主体。'),go('bills','查看账单'))))
}
function draw(){
 const el=$('curve');if(!el)return
 const w=el.clientWidth,h=el.clientHeight
 if(!w||!h)return
 const v=Array.from({length:13},(_,i)=>sum(samples.map(x=>{const q=quote({...x,audio:x.audio+i},route);return {...q,contract:q.sub+x.host}}),keys[metric]))
 const lo=Math.min(...v),hi=Math.max(...v),inc=Math.max(1,Math.ceil(Math.max(hi-lo,hi*.06)/4))
 const mag=10**Math.floor(Math.log10(inc)),step=Math.max(1,[1,1.25,1.5,2,2.5,3,4,5,6,8,10].map(x=>Math.ceil(x*mag)).find(i=>(Math.floor(lo/i)+4)*i>=hi&&i>=inc)||inc)
 const start=Math.max(0,Math.floor(lo/step)*step),l=55,ww=w-l-15,hh=h-50
 const X=i=>l+ww*i/12,Y=n=>h-31-hh*(n-start)/(step*4)
 const text=(x,y,t,a='end')=>`<text x="${x}" y="${y}" text-anchor="${a}">${t}</text>`
 el.setAttribute('viewBox',`0 0 ${w} ${h}`)
 el.innerHTML=Array.from({length:5},(_,i)=>{const tick=start+i*step,yy=Y(tick);return `<line x1="${l}" y1="${yy}" x2="${w-15}" y2="${yy}" stroke="#e2e8f0"/>`+text(l-8,yy+4,num(tick))}).join('')+
 (w<490?[0,4,8,12]:[0,2,4,6,8,10,12]).map(i=>text(X(i),h-8,i?'+'+i:'当前','middle')).join('')+
 `<polyline points="${v.map((n,i)=>X(i)+','+Y(n)).join(' ')}" stroke="var(--blue)" fill="none" stroke-width="2.5"/><g id="cross"></g>`
 function hover(i){
  $('cross').innerHTML=`<line x1="${X(i)}" x2="${X(i)}" y1="19" y2="${h-31}" stroke="#90a6c2" stroke-dasharray="4 4"/><circle cx="${X(i)}" cy="${Y(v[i])}" r="4" fill="var(--blue)"/>`
  const d=round(v[i]-v[0]);$('point').innerHTML=`<strong>${i?'每人增加 '+i+' 场':'当前用量'} · ${money(v[i])}</strong><span>较当前${d===0?'不变':(d>0?'增加 ':'减少 ')+money(Math.abs(d))}</span>`
 }
 hover(6);el.onpointermove=e=>hover(Math.min(12,Math.max(0,Math.round((e.clientX-el.getBoundingClientRect().left-l)*12/ww))))
 el.onpointerleave=()=>hover(6)
}
window.addEventListener('resize',draw)

function field(key,label,step=1,max=1000000,min=0){
 return aria(label,`<input type="number" id="${key}" name="${key}" required min="${min}" max="${max}" value="${scenario[key]}" step="${step}">`)
}
const group=(h,f)=>`<fieldset><legend>${h}</legend><div class="pair">${f}</div></fieldset>`
function costing(){
 const x=scenario
 const p=plans[x.i]
 return title('按一个月试算，所有席位采用相同用量。',btn('stress','重度用量')+btn('scene','恢复示例','',x.i)+btn('sheet','导出明细','primary'))+
 `<div id="mobileTotal"></div><div class="two">${panel('每月假设',pad(`<form id="simulation">
 ${group('软件与用量',aria('空间版本',sel('version',plans.map(p=>p.name+'版'),x.i,'空间版本'))+field('seats','计费席位',1,x.i?5000:1,1)+field('base','软件基础费（元）',.01)+field('gift','基础月赠额（元）',.01)+field('memo','本人两分钟复盘 / 人',1,5000)+field('text','日常文字 / 人',1,50000)+field('deep','深度分析 / 人',1,5000)+field('audio','半小时录音 / 人',1,1488)+field('ocr','识别页数 / 人',1,5000))}
 <p class="hint">含 ${p.n} 席${x.i?'，每增一席 '+p.extra+' 元并增赠 '+p.seatGift+' 元':'，多人协作需创建团队'}。每个已购席位另含文字 300 次、识别 30 页、本人两分钟复盘 30 次。按空间共享，达限停止对应任务。</p>
 <label class="check"><input type="checkbox" id="free" ${x.free?'checked':''}>压力测试 · 免收全部 AI 超额费用</label>
 ${group('交付与直接成本',field('serve','服务分摊（元）',.01)+field('reserve','采购重试预留 %',.1,100)+field('storage','音频存储流量 / 分钟',.001,100)+field('fee','渠道费率 %',.1,20)+field('host','专属托管收入（元）',.01)+field('ops','专属交付月成本（元）',.01))}
 </form>`),'','服务分摊包括共享资源、日常支持与第三方服务。样例金额需用实际合同和工时替换。')}<div id="estimate"></div></div>`
}
function estimate(){
 const f=$('simulation');if(!f)return
 if(!f.checkValidity()){$('mobileTotal').textContent='请检查输入内容';$('estimate').innerHTML=panel('暂不能计算',pad('<p class="bad">请检查金额、席位和次数。次数须为非负整数，个人仅限 1 席。</p>'));return}
 const x={...scenario,free:+$('free').checked}
 for(const [k,v] of new FormData(f))x[k]=Number(v)
 scenario=x
 const q=quote(x,route)
 const meter=table(['任务','用量','抵扣前','采购成本'],q.lines.map(([t,n,u,z,c])=>[t,num(n)+' '+u,money(z),money(c)]).concat([['合计','—',money(q.list),money(q.buy)]]))
 const result=kpis([['月贡献',cash(q.margin)],['贡献率',pct(q.rate)],['月服务收入',money(q.revenue)],['直接成本',money(q.direct)]])
 const lost=q.margin<0
 $('mobileTotal').innerHTML=row(detail('月贡献 '+cash(q.margin),x.free?'免收超额费用 · 每人 '+x.audio+' 场':'服务收入 '+money(q.revenue)),btn('jumpEstimate','查看明细','flat'))
 $('estimate').innerHTML=panel('',result+pad(`<p class="${lost?'bad':''}">${lost?'当前方案亏损。':''}其他条件不变，软件基础费至少为 <b>${money(q.floor)}</b> 才能覆盖列示成本。</p><small>仅看直接贡献，不含研发、获客、销售激励和税费。免收超额部分会减少收入。</small>`))+
 panel('AI 服务明细',pad(note('已购 '+q.quota.count+' 席 · 本月赠额 '+money(q.quota.gift)+' · 文字 '+q.quota.text+' 次 / 资料 '+q.quota.ocr+' 页 / 复盘 '+q.quota.memo+' 次。'+(q.stopped?'超出基础包的 '+num(q.stopped)+' 个请求已停止，不采购、不扣费。':'基础包内不扣赠额。')))+meter,go('models','更换模型',''),`${modelInfo()}。半小时录音含一次摘要，单场采购 ${q.perCall.toFixed(4)} 元。`)+
 panel('从报价到贡献',pad(facts([['基础费及增席',money(x.base)+' + '+money(q.seatFee)],['专属托管',money(x.host)],['当月赠额',money(q.quota.gift)],['赠额抵扣',money(q.credit)],['AI 超额实收',x.free?'压力测试 · ¥0.00':money(q.extra)],['采购及重试预留',money(q.buy)+' + '+money(q.reserve)],['音频存储流量',money(q.storage)],['日常及专属服务',money(x.serve)+' + '+money(x.ops)],['渠道成本',money(q.channel)]])))
}
function models(){
 return title('先核对授权和事实，再用同一批任务盲评效果，比较合格结果的总成本。',go('tests','做盲评')+go('cost','按席位试算','btn primary'))+
 panel('共享云 · 候选组合',pad(`<div class="grid">${aria('日常文字与录音摘要',sel('lite',llms.map(m=>m.name),route.lite,'日常文字'))}${aria('复杂选盘与经营分析',sel('deep',llms.map(m=>m.name),route.deep,'深度文字'))}${aria('离线录音转写',sel('voice',asrs.map(m=>m.id),route.voice,'转写方案'))}</div><div id="modelSum" aria-live="polite" class="line"></div>`),btn('defaults','恢复建议组合','flat'),'仅模拟本页及试算器，不会转发数据或启用供应商。采购费不含渠道、存储和重试。')+
 panel('任务与决策边界',table(['房产业务','首选处理','业务限制'],[
 ['楼栋、价格、通勤、佣金','销控、地图、规则和账本','模型无改价、锁房和资金操作权'],
 ['口述跟进、获客内容、摘要','千问 3.7 Flash','提取证据，顾问确认才入档或发送'],
 ['家庭方案、复杂异议、管理简报','千问 3.7 Plus','只解释已筛选房源和已授权指标'],
 ['带看录音','Fun-ASR，另测 Paraformer','先查录音授权，角色与关键数字人工复核'],
 ['顾问两分钟口述','本人复盘，按席位包含','仅本人独白。新增、冲突、低置信信息分别复核'],
 ['新房资料建盘','文本解析或 Qwen VL OCR','授权后生成待核草稿。报价与房态必须经人核验'],
 ['公开店铺','结构化卡片、预生成 FAQ、留资','试点匿名实时模型调用为零，调价后旧卡提示重核'],
 ['第二供应商','DeepSeek Flash / V4 Pro','先测脱敏文本，未经许可禁止转发或自动切换'],
 ['内网或拒绝外发','规则功能，或客户批准的本地模型','单独验收。外部 AI、地图、分享分别授权']
 ],'tleft'),'', '建议用于对照试验。未进行真实模型效果测试。')+
 panel('公开价口径 · 人民币',table(['模型标识','百万输入','百万输出'],llms.map(m=>[detail(m.name,m.id),money(m.input),money(m.out)]).concat([['qwen-vl-ocr-2025-11-20','¥0.30','¥0.50']])),buttons(jump('https://help.aliyun.com/zh/model-studio/model-pricing','阿里云百炼')+jump('https://api-docs.deepseek.com/zh-cn/quick_start/pricing/','DeepSeek')),'百炼北京，单次输入 ≤ 32K。Fun-ASR 0.00022 元 / 秒，Paraformer-v2 0.00008 元 / 秒。DeepSeek 无缓存，按峰谷分别试算。未套用免费额度或折扣。')
}
function routeReview(){
 const next={lite:+$('lite').value,deep:+$('deep').value,voice:+$('voice').value},v=book(next).totals,base=book(def).totals,q=quote(scenario,next)
 $('modelSum').innerHTML=row(detail('四个示例空间每月采购 '+money(v.buy),'比建议组合'+(v.buy===base.buy?'持平':(v.buy>base.buy?'多 ':'少 ')+money(Math.abs(round(v.buy-base.buy))))+' · 半小时录音 '+q.perCall.toFixed(4)+' 元'),btn('route','应用组合','primary'))+
 note('当前生效 · '+modelInfo()+(JSON.stringify(next)===JSON.stringify(route)?'':'。新选择尚未应用。'))
}
function planView(){
 const rows=plans.map((p,i)=>[detail(plural(i),p.use),money(p.base),p.n+' 席',i?money(p.extra)+' / 席':'—',money(p.gift)+(i?' + '+money(p.seatGift)+' / 增席':''),btn('scene','试算','flat',i)])
 return title('试点月付报价。组织版本、部署方式和 AI 用量分别计价。',go('matrix','看岗位菜单')+go('cost','自定义报价','btn primary'))+
 panel('共享云 · 建议测试价',table(['版本与用途','月基础费','含席位','增席 / 月','AI 赠额','报价'],rows),'','同空间一人多岗只占一席。个人创建独立团队，原个人空间继续保留。直营门店按组织权限管理。')+
 panel('每次任务怎么结算',table(['任务','试点单价','成本用量假设'],[['日常文字','每席含 300 次','输入 3,000，输出 500 Token'],['两分钟本人复盘','每席含 30 次','120 秒转写 + 摘要 1,000 输入、300 输出'],['复杂分析','¥0.30 / 次','输入 12,000，输出 1,500 Token'],['录音含摘要','¥0.10 / 分钟','每 30 分钟含 10,000 输入、1,000 输出 Token'],['资料识别','每席含 30 页','输入 2,000，输出 500 Token']]),'','基础包按空间共享，未用完不结转，达限可手工继续。仅长录音与深度分析扣赠额，付费需确认。按冻结发起账期和成功秒数结算。')+
 panel('交付选择',pad(row(detail('共享云','同一产品按租户隔离，开通订阅后授权。'),go('clients','查看租户'))+row(detail('专属托管','按项目核算实施、资源、备份、支持和升级。'),go('delivery','迁移演练'))+row(detail('客户自管','离线许可、本地身份、网络和模型单独验收。'),go('design','交付边界'))))
}

const roster=()=>samples.concat(trial)
let stage=0,failed=false,recharged=false,service=0,grade={},caseId=0,clientFilter=0
const milestones=['发出首份选房单','首次分派并接手','首次到访与报备核对','首份授权经营汇总']
let follow={}
function renew(){
 const members=roster().map((x,i)=>({x,i,trial:i>=4,days:i<4?5:14,active:i<4?[3,0,8,4][i]:0,done:i<4,goal:milestones[x.i]}))
 const due=members.filter(x=>x.days<=7).length
 const pending=members.filter(x=>!x.done||!x.active||x.days<=7).filter(x=>!follow[x.i])
 const info=m=>m.trial?'先完成首个关键动作':!m.active?'近 7 天未使用，先排查接待交接':'核对使用价值和下期席位'
 const entries=members.slice().sort((a,b)=>Number(!!follow[a.i])-Number(!!follow[b.i])||a.active-b.active)
 return title('12 月 27 日 · 先看尚未激活的空间和即将到期的订阅。',go('clients','开通试用')+go('plans','看报价','btn primary'))+
 panel('',kpis([['当前试用',trial.length+' 家'],['近 7 天活跃',members.filter(x=>x.active).length+' 家'],['7 天内到期',due+' 家'],['待首次处理',pending.length+' 家']])+pad(note('空间近 7 天完成过接手、选盘、报备或报送等业务动作即视为活跃。试用转付费与续费率需要完整到期批次，当前无可用历史分母。')))+
 panel('客户成功待办',table(['空间','首次价值','近 7 天有效动作','剩余天数','回访建议','处理'],entries.map(m=>[
 detail(esc(m.x.name),m.trial?'试用 · '+plural(m.x.i):'已订阅 · '+plural(m.x.i)),
 detail(m.done?'已完成':'待激活',m.goal),m.active+' 次',m.days+' 天',follow[m.i]||info(m),btn('follow','记录回访','flat',m.i)
 ])),'','仅展示空间授权的使用汇总。回访意见不会触发自动续订、扣款或外发消息。')+
 panel('续费和停用',pad(row(detail('确认续费','复核届时席位、资源和附加费用。已结算的订单才延长服务期限。'),go('bills','核对账单'))+row(detail('暂不续费','核查未结佣金、审批和客户交接。按合同保留限期只读与导出，单独确认清理。'),go('tickets','支持工单'))))
}


function clients(){
 return title('查看空间开通和资源归属。运营人员看不到客户、录音或佣金明细。',btn('open','开通试用','primary'))+
 panel('空间台账',`<div id="tenants"></div>`,sel('clientFilter',['全部状态','已订阅','试用'],clientFilter,'筛选状态'),'试用空间只记录开通状态，不计入四个样例的收入。')+
 panel('开户规则',pad(row(detail('个人','仅创建一位顾问，按需开通房源和客户模块。'),jump(old+'personal','看个人端'))+row(detail('独立团队','团队另有空间。邀请不转移个人客户和旧店铺链接。'),jump(old+'team','看团队端'))+row(detail('企业与集团','管理员分配岗位，财务和集团报送需单独授权。'),jump(old+'company','看公司端'))))
}
function listing(){
 const entries=roster().map((s,i)=>[detail(esc(s.name),'TS-'+(3101+i)),plural(s.i),s.seats+' / '+Math.max(s.seats,plans[s.i].n),s.host?'专属托管':'共享云',i>=4?'试用':'已订阅',btn('tenant','查看空间','flat',i)]).filter((x,i)=>!clientFilter||(clientFilter===2)===(i>=4))
 $('tenants').innerHTML=entries.length?table(['名称','版本','已用 / 已购','环境','状态','操作'],entries):pad('暂无试用空间。可从右上角开通试用。')
}
function bills(){
 const b=invoice()
 return title('按月核对服务收入。充值进入预付余额，实际使用时才计入服务收入。',btn('exportBook','导出测算'))+
 panel('服务账单 · 整月试算',table(['空间','订阅与托管','AI 标价','赠额抵扣','超额应收','服务合计'],b.rows.map(q=>[tenantName(q),money(q.contract),money(q.list),money(q.credit),money(q.extra),money(q.revenue)])),'','假设所有超额服务均已获准并收款。服务合计 '+money(b.totals.revenue)+'，不包含房产交易回款。')+
 panel('异常核对 · 朝阳选房小组',pad(facts([['预付充值单','AI-1227-009'],['通知','同一笔 ¥100.00 的支付成功通知收到两次'],['余额变动',recharged?'¥18.00 → ¥118.00':'¥18.00 · 待核对'],['软件有效期','2027 年 1 月 1 日 · 保持不变']])+buttons(btn('credit',recharged?'再次模拟重复通知':'核验并模拟入账','primary')+go('tickets','看操作记录'))),'','此处演练单笔核销，独立于上方月度测算。只在本页修改示例余额。')
}
const steps=[
 ['核对经营主体','主体、付费方和管理员已确认，原企业用户和权限不变。','发起预演'],
 ['准备目标环境','使用相同发行包，为应用、数据库、缓存、文件、密钥和备份分配独立资源。','确认环境就绪'],
 ['业务数据比对','核对客户、录音、回款、佣金、在途审批与未结 AI 任务。此时源端仍可写。','进入短暂停写'],
 ['原入口复测','旧海报必须只产生一次咨询，已撤回分享继续失效。待处理回调需要去重。','确认核对无差异'],
 ['切换前确认','新环境尚未接受写入。原环境保持只读，最后检查余额与公开链接。','模拟单点切换'],
 ['目标环境已接收写入','新环境有一条新咨询。出现问题须先停写，再核对并回补增量。','签认验收'],
 ['演练完成','签认客户、回款和 AI 余额，原环境按约定只读留存，单独批准清理。','重新演练']
]
function delivery(){
 return title('京和置业 · 共享云迁至专属托管。演练在独立副本进行，台账与计费保持不变。',go('tickets','操作记录'))+
 panel('迁移工单 · TS-3103',pad(`<h2 class="${failed?'bad':''}">${failed?'旧海报回流异常，已阻止切换':steps[stage][0]}</h2><p>${failed?'已恢复源端写入。修复后重新核对数据、暂停源端写入再复测。':steps[stage][1]}</p><div class="line">${buttons(btn('advance',failed?'修复并重新核对':steps[stage][2],'primary')+(!failed&&stage===3?btn('fail','模拟旧链接失效'):'')+(!failed&&stage>0&&stage<5?btn('back','取消并恢复源端'):'')+(stage===5?btn('recover','查看回补条件'):''))}</div>`))+
 panel('切换检查单',table(['核对项','原环境基线','预演副本','核对结果'],[['客户档案','342 户'],['待报备','7 组'],['录音附件','86 份'],['净回款','936 万元'],['已发佣金','21 万元'],['在途 AI 任务','3 笔'],['旧海报新增咨询','1 条']].map(([s,n],i)=>{const checked=stage>=(i===6?4:3);return [s,n,failed&&i===6?'0 条':checked?n:'—',failed&&i===6?'<span class="bad">不一致</span>':checked?'一致':'待核对']})),'','示意数字用于演练，实际需逐笔核对业务 ID、附件校验和、财务期间、权限和接收人。')
}
const supportStates=['待授权','已获限时授权','已关闭']
function tickets(){
 return title('运营只能申请所需的诊断项。以下角色确认均为本地演示。')+
 panel('支持工单 · 北辰房产集团',pad(facts([['事项','总部报表缺少京和置业'],['申请范围','仅报送状态和期间，不含指标值或业务明细'],['处理状态',supportStates[service]],['诊断结果',service===1?'本期报送未授权。请独立公司负责人决定是否发布。':'无权读取']])+buttons(btn('support',['模拟客户授权 30 分钟','关闭并撤销授权','重新申请'][service],'primary')+jump(old+'group','查看总部业务端','btn'))),'','业务授权和协查授权分别处理。原型按步骤模拟，不设真实计时器。')+
 panel('本次会话的操作记录',pad(events.length?events.map(e=>row(e.message,e.when)).join(''):'尚未操作。开通、充值、选型变更、迁移和协查都会留痕。'),'', '刷新将清空本次演练。正式审计应记录操作者、审批人、有效期、对象和变更前后状态。')
}
function matrix(){
 return title('按四种版本和 16 个示例岗位核对入口。此表不授予任何业务权限。',jump(old+'compare','试用四种模式','btn')+'<a class="btn primary" href="menus.csv" download>下载完整对照表</a>')+
 panel('菜单覆盖',pad(`<div class="filters"><input id="query" placeholder="搜索功能或一级菜单" aria-label="搜索功能"><div>${sel('menuKind',['全部入口','平台页面','页内','方案入口'],0,'入口类型')}</div><div>${sel('who',['四种版本对比',...Object.values(MENU.jobs).map(a=>a[0])],0,'岗位')}</div></div><div id="count"></div>`)+'<div id="list"></div>','','页内表示已明确授权的子功能，父页可见不自动获得子功能权限。方案入口含原型操作和工作台，不代表独立路由。集团列仅指总部。')
}
function menus(){
 const w=+$('who').value,k=+$('menuKind').value,q=$('query').value.trim().toLowerCase()
 const rows=MENU.rows.slice(1).filter(r=>(!w||r[w+6]!=='—')&&(!k||r[2]===$('menuKind').selectedOptions[0].text)&&r.slice(0,3).join(' ').toLowerCase().includes(q))
 const role=Object.keys(MENU.jobs)[w-1]
 $('count').innerHTML=`<span class="minor">匹配 ${rows.length} 项 · 全部含 43 个平台页面、12 个页内功能和 47 个方案入口</span> ${w?jump(old+role,'打开这个岗位'):''}`
 $('list').innerHTML=rows.length?table(['功能与目录',...(w?['岗位入口']:MENU.rows[0].slice(3,7)),'类别','详情'],rows.map(r=>[detail(r[1],r[0]),...(w?[r[w+6]]:r.slice(3,7)),r[2],btn('path','路径','flat',MENU.rows.indexOf(r))])):pad('未找到该项。可清空搜索或切回四种版本对比。')
}
function tests(){
 const [kind,s,expect,veto,mode]=cases[caseId]
 const scored=Object.values(grade)
 return title(cases.length+' 道合成题 · 仅供校准。正式盲评按匿名任务号分发，评审员不接触采购信息。','<a download href="scorecard.csv" class="btn">业务盲评表</a>'+btn('inputs','导出盲测题面')+btn('results','导出本次判断','primary'))+
 panel('人工盲评记录',kpis([['已评样例',scored.length+' / '+cases.length],['A 优先',scored.filter(x=>x===0).length],['B 优先',scored.filter(x=>x===1).length],['双否决',scored.filter(x=>x===3).length]])+
 pad(aria('选择样例',sel('question',cases.map(([k,s],i)=>(grade[i]!=null?'已评 · ':'')+(i+1)+' · '+k+' · '+s.slice(0,13)),caseId,'选择样例'))+
 `<div class="line"><h2>${mode} · ${kind} · 题面</h2><p>${s}</p></div>
 <details><summary>核对证据和否决条件</summary><div class="line">${expect}<p class="bad">直接否决 · ${veto}</p></div></details>
 <div class="line"><h3>查看外部匿名结果后记录</h3><div class="chips slim line">${['A 优先','B 优先','同等可用','两项都否决'].map((t,i)=>`<button data-action="grade" data-id="${i}" aria-pressed="${grade[caseId]===i}">${t}</button>`).join('')}</div>${buttons(btn('prev','上一题')+btn('next','下一题')+btn('clearScore','清除此题','flat'))}</div>`),'','未评项没有分数。只保存当前页面的人工选择，刷新前请导出。此处不向模型发送请求。')+
 panel('执行盲评',pad('顾问和主管分别填 8 列盲评表。跑批管理员隔离保管系统记录，锁定两份评分后按任务号揭盲。')+pad(jump('evaluation.html','操作与复核')+' · '+jump('ai.html#ai-quality','查看验收条件')))+
 panel('选型门槛',pad('首轮看零红线、错误分类与编辑秒数。拦截题只核对拒绝与禁止外发，提取题按应提取字段，生成题按首次可用与编辑时间。合成题不计入真实样本。按场景、介质、模型版本和题型分别去重。每组音频至少 100 段、文字至少 300 条，达量后复核覆盖与精度。提取同时检查字段准确率与业务合格率，确认虚构暂停整条路线。'))
}

function design(){
 return title('从一户家庭的首次咨询，到一家公司的月度服务成本。',jump(old+'sales','体验销售工作台','btn primary'))+
 panel('四种业务空间',pad(`<div class="worklinks">${plans.map((p,i)=>jump(old+p.job,detail(plural(i),p.use))).join('')}</div>`),go('matrix','全部菜单',''),'仅评审可跨岗位查看。业务端与运营端示例分别运行，切换不会传递账号或数据。业务端仅演练任务报价和额度扣减，运营端提供月度费用模拟。')+
 panel('首轮试点 · 新房渠道与买方顾问',pad(row(detail('从一张报价截图开始','开通个人空间，核验建盘。接待后发家庭卡片，带看后两分钟复盘。'),jump(old+'personal','独立顾问'))+row(detail('负责人兼一线','团队公海领取、本人接待和成员分派在同一岗位完成。'),jump(old+'team','团队负责人'))+row(detail('试点与放量','试点先验安全、账务和完整工作流程。放量再验千户、时钟、乱序与峰值。'),jump('engineering.html#gates','发布条件'))))+
 panel('一户家庭的购房过程',pad(row(detail('顾问接待','顾女士的预算是 650 万元。比较两套可选房源，了解家人分歧。'),jump(old+'sales','顾问'))+row(detail('安排看房','经理答复顾问求助，案场核验报备，回传到访结果。'),buttons(jump(old+'store','店长')+jump(old+'site','案场')))+row(detail('成交结算','收款登记与复核分岗，佣金争议走更正流程。'),buttons(jump(old+'cashier','出纳')+jump(old+'review','复核')+jump(old+'finance','佣金')))+row(detail('总部看经营结果','接收获授权的指标，关注直营回款缺口。'),jump(old+'group','总部'))))+
 panel('评审文档',pad(row(detail('产品与工程','商业体系、归属、研发改造、交付与试点验收。'),jump('product.html','阅读设计'))+row(detail('AI 选型与成本','候选模型、单价、录音、盲测和停用条件。'),jump('ai.html','查看依据'))+row(detail('工程验收','31 项生产标准、超标准目标和验证证据。'),jump('engineering.html#s6','逐项查看'))+row(detail('研发清单','含源码位置、责任方向和待验证状态。'),'<a href="backlog.csv" download>下载清单</a>')))
}
function render(){
 const hash=location.hash.slice(1); page=Object.hasOwn(pages,hash)?hash:'overview'
 document.title=pages[page]+' · 天枢房产'
 document.body.classList.remove('open');$('toggle').textContent='菜单'
 if(api.open)api.close()
 nav(page)
 $('main').innerHTML=({overview,renew,clients,plans:planView,bills,models,cost:costing,tests,delivery,tickets,matrix,design})[page]()
 if(page==='overview')draw()
 if(page==='models')routeReview()
 if(page==='clients')listing()
 if(page==='matrix')menus()
 if(page==='cost')estimate()
}
function navigate(key){if(page===key)render();else location.hash=key}
window.addEventListener('hashchange',()=>{render();window.scrollTo(0,0)})
$('toggle').onclick=()=>{$('toggle').textContent=document.body.classList.toggle('open')?'关闭':'菜单'}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('open'))$('toggle').click()})
document.addEventListener('input',e=>{
 if(e.target.closest('#simulation')&&e.target.id!=='version')estimate()
 if(e.target.id==='query')menus()
})
document.addEventListener('change',e=>{
 const id=e.target.id,n=+e.target.value
 if(id==='version'){scenario=preset(n);render()}
 if(id==='clientFilter'){clientFilter=n;listing()}
 if(id==='question'){caseId=n;render()}
 if(['lite','deep','voice'].includes(id))routeReview()
 if(['who','menuKind'].includes(id))menus()
})
document.addEventListener('click',e=>{
 if(e.target.closest('nav a')&&document.body.classList.contains('open'))$('toggle').click()
 const a=e.target.closest('[data-action]');if(!a)return
 const i=+a.dataset.id,t=a.dataset.action
 switch(t){
 case 'close':api.close();break
 case 'reset':modal('重置本次演示',note('当前页面的盲评、试算和操作记录将被清空。已下载的文件保留。')+buttons(btn('restart','确认重置','primary')));break
 case 'restart':location.reload();break
 case 'metric':metric=i;render();break
 case 'jumpEstimate':$('estimate').scrollIntoView();break
 case 'stress':scenario={...preset(2),audio:160,free:1};render();toast('已载入 20 席公司，每人 160 场，免收超额费');break
 case 'calc':scenario={...samples[i]};navigate('cost');break
 case 'scene':scenario=preset(i);navigate('cost');break
 case 'defaults':route={...def};logs('试算恢复建议组合');render();break
 case 'route':route={lite:+$('lite').value,deep:+$('deep').value,voice:+$('voice').value};logs('变更试算组合 · '+modelInfo());render();toast('已更新试算，未调用模型');break
 case 'follow':modal('记录回访 · '+esc(roster()[i].name),aria('处理结果',sel('outcome',['安排首次培训','处理活跃下降','下期席位待确认','有续费意向，待下单','暂不续费，待交接'],0,'处理结果'))+note('只记本次模拟回访。客户的续费意向不计入实付。')+btn('saveVisit','保存意见','primary',i));break
 case 'saveVisit':follow[i]=$('outcome').selectedOptions[0].text;logs('回访 · '+esc(roster()[i].name)+' · '+follow[i]);render();break
 case 'open':modal('开通共享云试用',aria('示例空间名称','<input id="newName" maxlength="30" placeholder="输入虚构名称">')+aria('初始模板',sel('newVersion',plans.map(p=>p.name+'版'),1,'初始模板'))+'<p class="hint">初始 1 位负责人，模拟试用 14 天，不含付费调用。新开企业不复制原空间数据。</p><p id="trialError" class="bad"></p><div class="line">'+btn('create','模拟开通','primary')+'</div>');break
 case 'create':{
  const name=$('newName').value.trim()
  if(!name||roster().some(x=>x.name===name)){$('trialError').textContent='请填写不重复的示例名称';return}
  trial.push({...preset(+$('newVersion').value),name,seats:1});logs('模拟开通试用 · '+esc(name));clientFilter=2;render();break
 }
 case 'tenant':{const x=roster()[i],p=plans[x.i];modal('空间档案',facts([['名称',esc(x.name)],['当前版本',plural(x.i)],['经营主体',x.i?'组织自行管理':'个人'],['状态',i<4?'订阅样例':'14 天试用'],['AI 付费',i<4?'空间承担，预算封顶':'未开启'],['交付',x.host?'天枢专属托管':'天枢共享云']])+note(p.use)+buttons(btn('scene','按该版试算','primary',x.i)+jump(old+p.job,'查看岗位样例','btn')));break}
 case 'credit':if(recharged){logs('充值重复通知已忽略');toast('已核销，余额仍为 ¥118.00')}else{recharged=true;logs('充值 AI-1227-009 · 余额增加 100 元，重复回调已忽略');render()};break
 case 'support':service=(service+1)%3;logs('协查 · '+supportStates[service]);render();break
 case 'advance':if(failed){failed=false;stage=2}else stage=(stage+1)%steps.length;logs('迁移 · '+steps[stage][0]);render();break
 case 'fail':if(stage===3){failed=true;logs('旧链接失败，恢复源环境写入');render()};break
 case 'back':if(stage<5){stage=0;logs('演练取消，恢复源环境写入');render()};break
 case 'recover':modal('已写入新咨询',note('暂停目标端写入，按咨询编号、资金流水及 AI 任务号核对切换后的新增记录。完成增量回补和双人复核后，再批准恢复源端。当前禁止直接回切。'));break
 case 'path':{
  const r=MENU.rows[i];modal(r[1],facts([['目录',r[0]],['类别',r[2]],['电脑入口',r.at(-3)],['手机入口',r.at(-2)],['页内位置',r.at(-1)||'—']])+note('示例岗位直达 · '+Object.keys(MENU.jobs).filter((k,j)=>r[j+7]==='直达').map(k=>MENU.jobs[k][0]).join('、').replace(/^$/,'无')+'。页内授权 · '+Object.keys(MENU.jobs).filter((k,j)=>r[j+7]==='页内').map(k=>MENU.jobs[k][0]).join('、').replace(/^$/,'无'))+jump(old+'catalog','原目录说明','btn'));break
 }
 case 'prev':caseId=(caseId+cases.length-1)%cases.length;render();break
 case 'next':caseId=(caseId+1)%cases.length;render();break
 case 'grade':grade[caseId]=i;render();break
 case 'clearScore':delete grade[caseId];render();break
 case 'inputs':download('房产盲测题面.csv',[['题号','题型','类别','模拟材料'],...cases.map(([k,s,e,v,m],i)=>[i+1,m,k,s])]);break
 case 'results':download('房产人工判断.csv',[['编号','类别','题面','核对要点','否决条件','题型','人工判断'],...cases.map((c,i)=>[i+1,...c,['A 优先','B 优先','同等可用','双否决'][grade[i]]||'未评'])]);break
 case 'exportBook':download('模拟月度服务.csv',[['样例','订阅与托管','AI 超额','模型采购','总收入','直接成本','月贡献','组合'],...invoice().rows.map(q=>[q.x.name,q.contract,q.extra,q.buy,q.revenue,q.direct,q.margin,modelInfo()])]);break
 case 'sheet':{
  if(!$('simulation').reportValidity())return
  const q=quote(scenario,route)
  download('模拟单空间成本.csv',[['组合',modelInfo()],['版本',plural(scenario.i)],...Array.from($('simulation').querySelectorAll('input')).map(f=>[f.parentElement.textContent.trim(),f.type==='checkbox'?f.checked:f.value]),['任务','数量','单位','标价','采购'],...q.lines,['当月赠额',q.quota.gift],['未受理轻任务',q.stopped],['赠额抵扣',q.credit],['软件收入',q.sub],['AI 收入',q.extra],['模型采购',q.buy],['存储',q.storage],['预留',q.reserve],['渠道',q.channel],['总收入',q.revenue],['直接成本',q.direct],['月贡献',q.margin],['贡献率',pct(q.rate)]])
  break
 }
 }
})
render()

