const fs=require('fs'), path=require('path'),assert=require('node:assert/strict')
if(!fs.existsSync('workspace.html'))process.chdir('docs/reviews/assets/2026-12-27-saas')
const read=file=>fs.readFileSync(file,'utf8')
const w=read('workspace.html')
const admin=read('pilot-admin.js')
eval(read('pilot-policy.js')+'\n'+w.substring(w.indexOf('function seatPlan('),w.indexOf('const upgradePrice='))+'\n'+admin.substring(admin.indexOf('function pilotRemaining('),admin.indexOf('const pilotActions='))+`
let runs=0,owner; const active=()=>owner
for (let [kind,included,gift,increment] of [['person',1,20,0],['team',5,50,10],['company',10,120,12],['group',20,400,20]]) {
 const a={kind,id:'workspace-A',people:[]},b={kind,id:'workspace-B',people:[]}
 owner=a
 assert.equal(seatPlan(a).gift,gift)
 for(let [bucket,max] of Object.entries({text:300,ocr:30,memo:30})) {
  assert.equal(pilotRemaining(bucket),max*included)
  for(let invalid of [0,-1,.5,Infinity,NaN,undefined,'2',max*included+1]) {
   if(invalid===undefined)continue
   assert.equal(pilotConsume(bucket,invalid),false)
  }
  assert.equal(pilotConsume(bucket,max*included-1),true)
  assert.equal(pilotRemaining(bucket),1)
  assert.equal(pilotConsume(bucket,2),false)
  assert.equal(pilotConsume(bucket),true)
  assert.equal(pilotRemaining(bucket),0)
  assert.equal(pilotConsume(bucket),false)
  owner=b
  assert.equal(pilotRemaining(bucket),max*included)
  owner=a
  runs++
 }
 assert.equal(pilotConsume('unknown'),false)
 if (kind!=='person') {
  a.seats=included+1
  assert.equal(seatPlan(a).gift,gift+increment)
  assert.equal(pilotRemaining('memo'),30)
  assert.equal(pilotRemaining('ocr'),30)
  assert.equal(pilotRemaining('text'),300)
  assert.equal(pilotConsume('text',301),false)
  assert.equal(pilotConsume('text',300),true)
  assert.equal(pilotRemaining('text'),0)
 }
}
console.log('ok',runs,'buckets x cutoff, invalid count, workspace isolation and additional seats')
`)
