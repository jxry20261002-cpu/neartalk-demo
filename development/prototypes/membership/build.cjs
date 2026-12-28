'use strict'
// Standalone, offline simulator. Do not include in the packaged client.
const fs=require('node:fs'),path=require('node:path')
const read=f=>fs.readFileSync(path.resolve(__dirname,f),'utf8')
const assets='../../candidate105/stage/assets/'
const src=read(assets+'index.html')
function fragment(from,to){
 const a=src.indexOf(from),b=src.indexOf(to,a+from.length)
 if(a<0||b<0)throw Error('Missing profile fragment '+from)
 return src.slice(a,b+to.length)
}
const header=fragment('<div class="app" id="shell"','</header>').replace('class="app" id="shell" hidden','class="app profile-screen" id="shell"')
const profile=fragment('<section class="page" id="me"','</section>\n<nav').slice(0,-5)
 .replace('class="page"','class="page active"')
 .replace('id="myStats" hidden','id="myStats"')
 .replace('id="myFollowing">—','id="myFollowing">12').replace('id="myFollowers">—','id="myFollowers">8')
 .replace('aria-haspopup="dialog" aria-controls="membershipSheet"','aria-controls="flow"')
const nav=fragment('<nav class="nav"','</nav>').replace('class="active" data-id="near" aria-current="page"','data-id="near"').replace('data-id="me"','class="active" aria-current="page" data-id="me"')
const sample=(header+profile+nav+'</div>').replace(/ on\w+="[^"]*"/gi,'')
if(/<script|https?:|<iframe/i.test(sample))throw Error('Check sample markup')
const cloud=read('../../preview/radar/sky.js').split('// Draw the clouds')[0]
const style=['nine.css','full.css','privacy.css'].map(f=>read(assets+f)).join('\n')
const html=`<!doctype html><html lang="zh-CN" data-surface="1"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>NearTalk · 会员付款模拟</title>
${fragment('<style>','</style>')}<style>${style}\n${read('demo.css')}</style></head>
<body>${fragment('<svg width="0"','</svg>')}${sample}
<div id="tools" class="sim"><span><i></i>模拟体验 · 不扣款</span><button id="scenes">切换场景 ﹀</button></div>
<main id="flow" class="sim" hidden></main>
<dialog id="drawer" class="sim" aria-labelledby="sheetTitle"></dialog>
<noscript>请用浏览器打开以体验模拟支付。</noscript>
<script>const $=id=>document.getElementById(id)
${cloud}
ntSky()
${read('demo.js')}</script></body></html>`
if(require.main===module)fs.writeFileSync(process.argv[2]||'NearTalk-Membership-Demo.html',html)
module.exports=html
