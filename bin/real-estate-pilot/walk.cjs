'use strict'
const {chromium,pack:dir,artifact:out}=require('./chrome.cjs')
const path=require('node:path'), fs=require('node:fs')
const base=require('node:url').pathToFileURL(dir+'/').href
const results={mode:'本地 Chrome，file 协议，页面演示',views:0,widths:[320,375,390,720,768,931,1100,1101,1280,1440],findings:[],checks:[],errors:[]}
async function run(b){
 const page=await b.newPage()
 page.setDefaultTimeout(4500)
 page.on('pageerror',e=>results.errors.push(String(e)))
 page.on('console',m=>{if(['error','assert'].includes(m.type()))results.errors.push(m.text().slice(0,250))})
 page.on('request', req=>{if(req.url().startsWith('http'))results.errors.push('外发 '+req.url().slice(0,90))})
 const ok=(t,c)=>{if(!c)throw Error('Failed '+t);results.checks.push(t)}
 const has=async t=>(await page.locator('body').innerText()).includes(t)
 const check=async t=>ok(t,await has(t))
 const a=(key,n='')=>page.locator('[data-action="'+key+'"]'+(n!==''?'[data-id="'+n+'"]':'')).filter({visible:true}).first().click()
 const go=async k=>{await page.goto(base+'index.html#'+k);await page.waitForFunction(id=>document.querySelector('nav a[aria-current]')?.hash==='#'+id,k)}
 const snap=async k=>page.screenshot({path:out+'/'+k+'.png'})
 const widths=results.widths
 for(const w of widths){
  await page.setViewportSize({width:w,height:w<721?844:940})
  for(const k of ['overview','renew','clients','plans','bills','models','cost','tests','delivery','tickets','matrix','design','product.html','ai.html','engineering.html','evaluation.html','workspace.html#personal','workspace.html#team','workspace.html#sales','workspace.html#group']){
    if(k.includes('.html'))await page.goto(base+k)
    else await go(k)
    const found=await page.evaluate(()=>{
     const wide=document.documentElement.scrollWidth-window.innerWidth
     let cuts=[...document.querySelectorAll('button,input,select,a.btn,h1,h2,svg.chart')].filter(n=>{let r=n.getBoundingClientRect();return r.width>0&&(r.right>innerWidth+1||r.left< -1||((n.matches('button,a.btn,h1,h2')&&n.scrollWidth>n.clientWidth+2)))})
     return [wide,...cuts.slice(0,3).map(n=>n.textContent.slice(0,20)||n.id)]
    })
    if(found[0]>1||found.length>1)results.findings.push([w,k,found])
    results.views++
    if([390,1440].includes(w)&&['cost','overview','models','product.html','ai.html','design','matrix','tests'].includes(k))await snap(k.split('.')[0]+w)
  }
 }
 console.log('views',results.views,results.findings.slice(0,6),results.errors.slice(0,5))
 await go('overview');await check('6,211.09')
 for(const n of [0,1,2,3]){await a('metric',n);ok('切换图表 '+n,await page.locator('.kpis [aria-pressed=true]').getAttribute('data-id')==String(n))}
 await go('cost'); await check('1,870.65');await check('100.27');await check('538.35')
 await a('stress');await check('−¥42.87');await check('当前方案亏损')
 await page.fill('#audio','155');await check('¥7.00');await page.fill('#audio','156');await check('−¥2.98')
 await page.fill('#audio','-1');await check('暂不能计算')
 await a('scene');await check('1,870.65')
 const download=async (key,what)=>{const p=page.waitForEvent('download');await a(key);const d=await p;ok(what,fs.statSync(await d.path()).size>85)}
 await download('sheet','导出试算')
 await go('models');await page.selectOption('#voice','1');await a('route');await go('cost');await check('43.15');await check('1,933.48')
 await go('models');await a('defaults');await go('cost');await check('100.27')
 for(const i of [0,1,3,2]){await page.selectOption('#version',String(i));await check(['77.13','379.95','1,870.65','3,353.55'][i])}
 await go('matrix');await check('102 项');await page.fill('#query','经营大屏');await a('path');await check('仅电脑');await a('close')
 await page.fill('#query','');await page.selectOption('#who','1');await check('独立顾问');await page.selectOption('#menuKind','1');ok('按岗且按类型筛选',await page.locator('#list tbody tr').count()>0)
 await go('tests');await a('grade',0);await a('next');await a('grade',3);await check('2 / 30');await download('results','导出评审');await download('inputs','导出盲测')
 await go('clients');await page.selectOption('#clientFilter','2');await check('暂无试用空间')
 await a('open');await page.fill('#newName','京和置业');await a('create');await check('请填写不重复的示例名称');await page.fill('#newName','京北试用组');await a('create');await check('京北试用组')
 await go('renew');await check('待激活');await a('follow');await a('saveVisit');await check('安排首次培训');await go('bills');await a('credit');await a('credit');await check('¥118.00')
 await go('delivery');for(let i=0;i<3;i++)await a('advance');await a('fail');await check('已阻止切换')
 for(let i=0;i<5;i++)await a('advance');await check('演练完成')
 await go('tickets');await check('重复通知已忽略');await a('support');await check('本期报送未授权');await a('support');await check('无权读取')
 await page.setViewportSize({width:390,height:844});await page.click('#toggle');await page.click('nav a[href="#models"]');await page.waitForSelector('#voice');ok('手机菜单收起',!(await page.locator('#rail').isVisible()))
 for(const k of ['personal','team','member','company','sales','store','site','finance','cashier','review','after','admin','seal','group','analyst','budget','compare','catalog','menus']){
  await page.goto(base+'workspace.html#'+k);await page.waitForTimeout(45)
  ok('工作台 '+k,(await page.locator('body').innerText()).length>65)
 }
 await page.setViewportSize({width:1440,height:900})
 for(const [role,price] of [['sales','¥0.00'],['group','¥0.30']]){
  await page.goto(base+'workspace.html#'+role);await page.waitForTimeout(90)
  const ai=page.getByRole('button',{name:/AI 额度/}).first()
  await ai.click()
  await check('拟使用字段');await check(price)
  await page.getByRole('button',{name:role==='sales'?'使用基础包生成':'模拟生成并扣费'}).click()
  await check('请先核对');await check(price)
 }
}

;(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true})
 try{await run(b)}catch(e){results.errors.push(e.stack);console.error(e)}
 finally{
   await b.close()
   if(results.findings.length||results.errors.length||results.views!==200)process.exitCode=1
   fs.writeFileSync(out+'/walk.json',JSON.stringify(results,null,2))
   console.log(results.views,results.findings.length,results.checks.length,results.errors.length)
 }
})()
