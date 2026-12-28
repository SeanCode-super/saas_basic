'use strict'
const fs=require('node:fs'), path=require('node:path')
const cache=path.join(process.env.HOME||'','.npm','_npx')
const options=[process.env.PLAYWRIGHT_LIB,'playwright',...(fs.existsSync(cache)?fs.readdirSync(cache).sort().map(d=>path.join(cache,d,'node_modules/playwright')):[])]
const lib=options.find(n=>{try{return n && !!require.resolve(n)}catch{return false}})
if(!lib)throw Error('请安装 Playwright 和 Chrome，或通过 PLAYWRIGHT_LIB 指定依赖路径')
const artifact=process.env.QA||path.resolve(__dirname,'../../output/playwright/saas-strategy-1227')
fs.mkdirSync(artifact,{recursive:true})
module.exports={chromium:require(lib).chromium,pack:path.resolve(__dirname,'../../docs/reviews/assets/2026-12-27-saas'),artifact}
