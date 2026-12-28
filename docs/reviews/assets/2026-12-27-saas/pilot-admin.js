'use strict'
// 离线评审。状态只保存在当前空间对象，原型按钮无真实审批、拨款或授权能力。
function pilotBusinessId(x,kind) {
  if (!x.publicId) x.publicId='ws-'+crypto.randomUUID()
  return x.publicId+'/'+kind+'/'+crypto.randomUUID()
}
function pilotRemaining(kind) {
  if(!Object.hasOwn(pilotPolicy.included,kind))return 0
  const x=active()
  return Math.max(0,seatPlan(x)[kind]-(x.packageUsage?.[kind]||0))
}
function pilotConsume(kind,count=1) {
  if(!Number.isSafeInteger(count)||count<1||count>pilotRemaining(kind))return false
  const x=active()
  x.packageUsage??={text:0,ocr:0,memo:0}
  x.packageUsage[kind]+=count
  return true
}
const pilotActions=Object.freeze({'资料建盘':'pilotImport','两分钟复盘':'pilotRecap','微信与企微卡片':'pilotShare','报价与发布管理':'pilotStock','报销用印':'pilotOffice'})
const isPilotMenu=name=>Object.hasOwn(pilotActions,name)||(name==='公海客户'&&active().kind==='team')
function openLeadDesk(name='今日工作'){
  if(job()!=='team'||entryAccess('team',name)==='—')return
  leadReception=true
  const x=active()
  selected=name
  directory=''
  x.filter=['待接手','咨询接待'].includes(name)?'待接手':['带看管理','复看安排','日历计划'].includes(name)?'带看':'全部'
  x.detail=['智能选盘','跟进与录音','家庭选房单','销售副驾'].includes(name)
  render()
  window.scrollTo(0,0)
}
function pilotMenuAction(name){
  if(!isPilotMenu(name)||entryAccess(job(),name)==='—')return false
  if(directory){directory='';render()}
  if(name==='公海客户'){pilotPool();return true}
  if(['两分钟复盘','微信与企微卡片'].includes(name)){
    if(job()==='team')openLeadDesk()
    if(!focused()||!mine().includes(focused())){
      drawer(name,'<p>请先认领或选中本人负责的客户。</p>');return true
    }
    if(name==='微信与企微卡片'&&key==='i'){drawer(name,'<p>当前团队只授权内部查看，不能分享。</p>');return true}
  }
  performAction(pilotActions[name])
  return true
}
function pilotPool(){
  const x=active()
  if(x.kind!=='team'||!['team','member'].includes(job()))return
  x.publicLeads??=x.id==='t'?[{id:pilotBusinessId(x,'lead'),name:'邹女士',district:'望京',rooms:3,budget:648}]:[]
  const lead=x.publicLeads.find(a=>!a.owner)
  const user=person(),j=job()
  const claimed=x.publicLeads.filter(r=>r.owner&&(j==='team'||r.owner===user))
  drawer('团队公海', '<p class="notice">认领前只显示购房需求。以首个成功认领为准，重复点击不会多建客户。</p>'+
    (lead?facts([['需求',lead.district+' · '+lead.rooms+' 居'],['预算上限',lead.budget+' 万元'],['认领后负责人',user]]):'<div class="empty">当前没有待认领客户</div>')+
    claimed.map(r=>facts([['已认领',r.name+' · '+r.owner],['来源','本团队公海']])).join(''),
    lead?'确认认领':'',()=>{
      if(active()!==x||person()!==user||job()!==j||lead.owner||!x.publicLeads.includes(lead))return
      const c=opportunity(lead.name,'团队公海 · 自主认领','刚刚',lead.district,lead.budget,lead.rooms,'想比较两套交通方便的房子。',0,user)
      c.sourceId=lead.id
      c.history.push(user+' 认领 · 保留公海来源')
      lead.owner=user
      x.cases.unshift(c)
      x.filter='全部'
      if(j==='team')leadReception=true
      setCase(c);selected='我的客户';done('认领成功，已进入本人客户')
    })
}
const officeStages=Object.freeze({
  '报销':['store','company','review','cashier'],
  '用印':['store','company','seal']
})
const officeActions=Object.freeze({store:'店长初审',company:'负责人审批',review:'资金复核',cashier:'登记付款回执',seal:'登记用印回执'})
function pilotOffice(){
  const x=active(),j=job(),u=person()
  if(x.kind!=='company'||entryAccess(j,'报销用印')==='—')return
  if(x.id!=='b')return drawer('报销用印','<p>原团队升级后需先核验主体并独立授权审批、复核、付款和印章保管岗位。</p>')
  const items=x.officeItems??=[]
  const pending=r=>r.status==='流转中'?officeStages[r.type][r.step]:null
  const shown=items.filter(r=>r.applicant===u||(officeStages[r.type].includes(j)&&(pending(r)===j||r.trail.some(e=>e.role===j))))
  const list=shown.map(r=>{
    const next=pending(r)
    const act=(op,t)=>btn(op,t,'link','data-biz="'+r.id+'" data-version="'+r.step+'"')
    const can=next===j&&u!==r.applicant&&!r.trail.some(e=>e.user===u)
    return '<div class="jobOffer"><span><b>'+r.type+' · '+r.detail+'</b><small>'+r.applicant+' · '+(next?'待'+officeActions[next]:r.status)+'</small><small>'+r.trail.map(e=>e.user+' '+e.action).join(' → ')+'</small></span>'+
      (can?'<div class="actions">'+act('officePass',officeActions[j])+act('officeReject','退回')+'</div>':r.applicant===u&&next&&r.step===0?act('officeCancel','撤回'):'')+'</div>'
  }).join('')
  drawer('报销用印','<p>报销经店长及负责人审批、资金复核后由出纳付款。用印经两级审批后仅印章保管员可执行。本人回避，退回需重新发起。演示不会付款或盖章。</p>'+
    (j==='sales'?'<div class="actions">'+btn('newExpense','发起报销')+btn('newSeal','发起用印')+'</div>':'')+
    (list||'<p class="notice">本岗位暂无相关单据。</p>'))
}
function officeTransition(op,b) {
  const x=active(),j=job(),u=person()
  if(x.id!=='b'||entryAccess(j,'报销用印')==='—')return
  const items=x.officeItems??=[]
  const valid=()=>active()===x&&person()===u&&job()===j
  if(op==='newExpense'||op==='newSeal'){
    if(j!=='sales')return
    const expense=op==='newExpense',type=expense?'报销':'用印'
    drawer('发起'+type,field('事由','purpose',expense?'带看交通费':'报备函','text','maxlength="50"')+
      (expense?field('金额（元）','feeAmount',80,'number','min="0.01" step="0.01"'):field('文件及版本','sealDoc','报备函 V1','text','maxlength="50"')),'提交申请',()=>{
      const t=clean('purpose'),d=expense?Number(el('feeAmount').value):clean('sealDoc')
      if(!valid()||!t||!d||(expense&&(!el('feeAmount').checkValidity()||!Number.isFinite(d))))return message('请检查申请内容')
      const detail=t+' · '+(expense?money(d):d)
      if(items.some(r=>r.applicant===u&&r.detail===detail&&r.status==='流转中'))return message('相同申请正在审批')
      items.push({id:pilotBusinessId(x,'oa'),type,detail,applicant:u,step:0,status:'流转中',trail:[]})
      pilotOffice()
    });return
  }
  const row=items.find(v=>v.id===b.dataset.biz)
  if(!row)return
  const can=()=>valid()&&row.status==='流转中'&&row.step===Number(b.dataset.version)&&
    (op==='officeCancel'?u===row.applicant&&row.step===0:officeStages[row.type][row.step]===j&&row.applicant!==u&&!row.trail.some(e=>e.user===u))
  if(!can())return
  const terminal=['seal','cashier'].includes(j),reason=op==='officeReject'
  const title=reason?'退回':op==='officeCancel'?'撤回':officeActions[j]
  drawer(title,facts([['申请人',row.applicant],['单据',row.detail]])+
    (reason||terminal?field(reason?'退回说明':'执行回执','receipt','','text','maxlength="60"'):''),'确认'+title,()=>{
    if(!can())return
    const ref=reason||terminal?clean('receipt'):''
    if((reason||terminal)&&!ref)return message('未提供回执或说明，未变更状态')
    row.trail.push({user:u,role:j,action:title+(ref?' · '+ref:'')})
    if(op!=='officePass')row.status='已'+title
    else if(++row.step===officeStages[row.type].length)row.status='已完成'
    pilotOffice()
  })
}
function pilotAdminAction(op,b){
  if(op==='leadReception'){openLeadDesk();return true}
  if(op==='leadOverview'){if(job()==='team'){resetNavigation();render()}return true}
  if(op==='pilotOffice'){pilotOffice();return true}
  if(['newExpense','newSeal','officePass','officeReject','officeCancel'].includes(op)){officeTransition(op,b);return true}
  return false
}
