'use strict'
// 试点报价假设。运营试算与顾问工作台共用，金额单位为元。基础包按已购席位汇集。
const pilotPolicy = (() => {
  const plans = Object.freeze([
    {kind:'person',name:'个人',base:99,n:1,extra:0,gift:20,seatGift:0,serve:28,job:'personal',use:'建盘、选房、接待、回访与个人收入'},
    {kind:'team',name:'团队',base:399,n:5,extra:59,gift:50,seatGift:10,serve:100,job:'team',use:'负责人兼接待、公海认领、分派与交接'},
    {kind:'company',name:'公司',base:1299,n:10,extra:69,gift:120,seatGift:12,serve:400,job:'company',use:'多店权限、案场、审批、核销与分佣'},
    {kind:'group',name:'集团',base:4999,n:20,extra:89,gift:400,seatGift:20,serve:1750,job:'group',use:'总部预算、直营管理、授权报送与合并'}
  ].map(Object.freeze))
  const included = Object.freeze({text:300,ocr:30,memo:30})
  const fees = Object.freeze({deep:0.30,longMinute:0.10})
  function allowance(plan, seats, baseGift=plan.gift) {
    if (!Number.isSafeInteger(seats)||seats<1||(plan.kind==='person'&&seats!==1)) throw Error('无效席位数')
    const count=Math.max(plan.n,seats)
    const plus=count-plan.n
    return {count, seatFee:plus*plan.extra, gift:(Math.round((baseGift+1e-9)*100)+plus*plan.seatGift*100)/100,
      text:count*included.text,ocr:count*included.ocr,memo:count*included.memo}
  }
  return Object.freeze({plans,included,fees,allowance})
})()
