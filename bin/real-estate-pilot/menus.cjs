'use strict'
// 只从当前评审原型的显式岗位定义生成。默认只核对，--write 才重建。
function emit(path,data){
 if(process.argv.includes('--write'))fs.writeFileSync(path,data)
 else if(fs.readFileSync(path,'utf8')!==data)throw Error('岗位矩阵过期 '+path)
}
const fs=require('fs'), path=require('path')
const file=p=>path.join(path.resolve(__dirname,'../../docs/reviews/assets/2026-12-27-saas'),p)
const html=fs.readFileSync(file('workspace.html'),'utf8')
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)))
const data=Function(section('const platformPages=','Object.assign(icons') .split('Object.assign(')[0].split('const icons=')[0]+'\n'+section('const customers=[','categoryIcons.系统治理')+'\n'+section('const phonePaths={','const jumps={')+'\nreturn {platformPages,inside,jobs,editions,templates,phonePaths,entryAccess}')()
const {platformPages,inside,jobs,editions,templates,phonePaths,entryAccess}=data
console.log(platformPages.length,Object.keys(phonePaths).length,Object.keys(inside).length,Object.keys(jobs).length)
const quote=s=>'"'+String(s).replace(/"/g,'""')+'"'
const rows=[['一级目录','入口','类别','个人','团队','公司','集团总部',...Object.values(jobs).map(x=>x[0]),'PC 路径','手机路径','页内位置']]
const active=Object.fromEntries(Object.entries(templates).map(([r,items])=>[r,Object.values(items).flat()]))
for(const name of new Set([...platformPages.map(t=>t[0]),...Object.keys(inside),...Object.values(active).flat()])){
  const page=platformPages.find(p=>p[0]===(inside[name]?.[0]||name))
  const visible=r=>entryAccess(r,name)
  const roles=Object.values(editions).map(ls=>ls.some(r=>visible(r)==='直达')?'直达':ls.some(r=>visible(r)==='页内')?'页内':'—')
  rows.push([page?.[1]||Object.values(templates).map(t=>Object.keys(t).find(section=>t[section].includes(name))).find(Boolean),name,inside[name]?'页内':page?'平台页面':'方案入口',...roles,...Object.keys(jobs).map(visible),page?.[3]||'原型',phonePaths[page?.[0]]||(page?'仅电脑':'原型'),inside[name]?inside[name].slice(0,2).join(' / '):''])
}
emit(file('menus.csv'),'\ufeff'+rows.map(r=>r.map(quote).join(',')).join('\r\n')+'\r\n')
emit(file('menus.js'),'const MENU='+JSON.stringify({rows,jobs,editions})+';\n')

console.log(rows.length-1,rows.filter(r=>r[2]==='方案入口').length)


const assert=require('node:assert/strict')
assert.deepEqual(Object.values(editions).flat(),Object.keys(jobs))
for(const [id,menu] of Object.entries(active)){
 assert.equal(menu.length,new Set(menu).size,id+'有重复入口')
 for(const name of menu)assert.equal(entryAccess(id,name),'直达')
}
for(const [item,role] of [['公海客户','member'],['我的佣金','store'],['报销用印','seal'],['报销用印','sales'],['报销用印','company'],['报销用印','cashier'],['报销用印','review'],['报销用印','store'],['咨询接待','team'],['智能选盘','team'],['跟进与录音','team'],['两分钟复盘','personal']])assert.equal(entryAccess(role,item),'直达',role+' '+item)
for (const role of Object.keys(jobs))assert.equal(entryAccess(role,'经理协助'),role==='sales'?'页内':role==='store'?'直达':'—')
for(const name of ['我的佣金','报销用印','客户分派','外部选房协作'])assert.equal(entryAccess('personal',name),'—')
assert(rows.every(r=>r.length===rows[0].length))
assert(rows.slice(1).every(r=>r.slice(7,-3).every(cell=>['直达','页内','—'].includes(cell))))
