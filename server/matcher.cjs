'use strict'
const fs=require('node:fs'),path=require('node:path')
const openWords=require('./review-open.json')
const importedMap=require('./review-convert.json')
const common=Object.fromEntries(Array.from('單墊覽費視頻個帳號實證銀開賣買槍彈藥隱發轉錢騙違盜錄曝賭資產賺還發報聯繫誘話賬殺約償嫖網罵斂騷襲組織脅兌編舉親', (k,i)=>[k,'单垫览费视频个帐号实证银开卖买枪弹药隐发转钱骗违盗录曝赌资产赚还发报联系诱话账杀约偿嫖网骂敛骚袭组织胁兑编举亲'[i]]))
const variants={...common,...importedMap}
const normalize=v=>String(v).normalize('NFKD').toLowerCase().replace(/[\p{Z}\p{P}\p{C}\p{M}\p{S}]/gu,'').replace(/[\p{Script=Han}]/gu,k=>variants[k]||k)
const MAX_BYTES=4*1024*1024,MAX_RULES=60000,MAX_NODES=350000,MAX_CHARS=1500000
function fileStamp(file){
 try{const st=fs.statSync(file);if(!st.isFile()||st.size>MAX_BYTES)throw Error('Review configuration size');return [st.ino,st.size,st.mtimeMs,st.ctimeMs].join(':')}
 catch(e){if(e.code==='ENOENT')return 'absent';throw e}
}
function readJson(file,stamp,empty){if(stamp==='absent')return empty;const b=fs.readFileSync(file);if(b.length>MAX_BYTES)throw Error('Review configuration size');return JSON.parse(b.toString('utf8'))}
function validTerm(w){return typeof w==='string'&&w.length<=100&&normalize(w).length>=2&&normalize(w).length<=80}
function compile(defaults,custom,allow,overlay={}){
 const seen=new Map(),root=new Map();let nodes=0,chars=0
 if(!Array.isArray(allow)||allow.length>2000||allow.some(w=>!validTerm(w)))throw Error('Review allow config')
 const whitelist=new Set(allow.map(normalize))
 for(const source of [defaults,openWords,custom,overlay]){
  if(!source||typeof source!=='object'||Array.isArray(source))throw Error('Review words config')
  for(const [category,words] of Object.entries(source)){
   if(!category||category.length>40||!Array.isArray(words)||words.length>MAX_RULES)throw Error('Review category config')
   for(const word of words){
    if(!validTerm(word))throw Error('Review word config')
    const w=normalize(word);if(seen.has(w))continue
    chars+=w.length
    if(seen.size>=MAX_RULES||chars>MAX_CHARS)throw Error('Review words limit')
    seen.set(w,category)
    let at=root;for(const ch of w){
     if(!at.has(ch)){if(++nodes>MAX_NODES)throw Error('Review trie limit');at.set(ch,{next:new Map(),category:null})}
     const n=at.get(ch);at=n.next
    }
    // Keep terminal metadata on a sentinel distinct from text characters.
    at.set('',category)
   }
  }
 }
 const rules=[...seen].map(([word,category])=>[category,word])
 return {root,whitelist,rules,nodes}
}
function createMatcher(cfg,defaults,overlayFile=path.resolve(cfg)==='/opt/neartalk09'?'/var/lib/neartalk09/dashboard-words.json':undefined){
 const customFile=path.join(cfg,'review-words.json'),allowFile=path.join(cfg,'review-allow.json')
 let current=null,lastKey=null
 function ready(){
  const a=fileStamp(customFile),b=fileStamp(allowFile),o=overlayFile?fileStamp(overlayFile):'absent',key=a+'|'+b+'|'+o
  if(current&&key===lastKey)return current
  const fresh=compile(defaults,readJson(customFile,a,{}),readJson(allowFile,b,[]),readJson(overlayFile,o,{}))
  current=fresh;lastKey=key;return current
 }
 ready()
 function checkText(text){
  const {root,whitelist}=ready(),s=normalize(text)
  // Only a whole-message explicit exception is permitted. No substring bypass.
  if(whitelist.has(s))return null
  const input=Array.from(s)
  for(let i=0;i<input.length;i++){
   let at=root
   for(let j=i;j<input.length&&j<i+80;j++){
    const n=at.get(input[j]);if(!n)break
    at=n.next;const cat=at.get('');if(cat)return cat
   }
  }
  return null
 }
 return {checkText,rules:()=>ready().rules,summary:()=>{const r=ready(),categories={};for(const [k] of r.rules)categories[k]=(categories[k]||0)+1;return {words:r.rules.length,allow:r.whitelist.size,nodes:r.nodes,categories}}}
}
module.exports={createMatcher,normalize,MAX_BYTES,MAX_RULES}
