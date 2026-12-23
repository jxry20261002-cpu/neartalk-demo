'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{performance}=require('node:perf_hooks')
const {DatabaseSync}=require('node:sqlite'),{createReview}=require('./review.cjs')
const d=fs.mkdtempSync(path.join(os.tmpdir(),'nt-review-test-')),db=new DatabaseSync(':memory:')
try{
 const r=createReview(db,d),sample=['裸聊','裸 聊','裸·聊','裸\u200b聊','殺了你','杀 了 你','shā le nǐ','ＬＵＯＬＩＡＯ','賭博平台代理','刷单返利','号召暴力袭击']
 for(const word of sample)assert(r.rejectText(1,'chat',word),word)
 for(const word of ['你好啊，今天怎么样','讨论政策新闻与历史','习近平','医学知识与生理健康','周末散步','我们一起学习编程','赌博危害科普'])assert(!r.rejectText(1,'chat',word),word)
 assert(r.summary().words>=900)
 const write=(f,x)=>{const tmp=path.join(d,'temp');fs.writeFileSync(tmp,JSON.stringify(x));fs.renameSync(tmp,path.join(d,f))}
 write('review-words.json',{'测试规则':['模拟新增词条']});assert(r.rejectText(1,'chat','模拟新增词条'))
 write('review-allow.json',['请不要裸聊']);assert(!r.rejectText(1,'chat','请不要裸聊'));assert(r.rejectText(1,'chat','请不要裸聊杀了你'))
 write('review-allow.json',[]);assert(r.rejectText(1,'chat','请不要裸聊'))
 const words=Array.from({length:50000},(_,i)=>'虚构测试词'+String(i).padStart(5,'0')+'结束')
 write('review-words.json',{'规模测试':words});let start=performance.now();assert(r.rejectText(1,'chat',words.at(-1)));const compileMs=performance.now()-start
 assert(r.summary().words>=50000)
 start=performance.now();for(let i=0;i<1000;i++)assert(!r.rejectText(1,'chat','这是一条正常聊天测试消息'.repeat(20)))
 console.log('SCALE',r.summary().words,'rules; compile ms',Math.round(compileMs),'1000 checks ms',Math.round(performance.now()-start),'RSS MB',Math.round(process.memoryUsage().rss/1048576))
 write('review-words.json',{'坏配置':[12]});assert.throws(()=>r.rejectText(1,'chat','正常文字'))
 write('review-words.json',{});assert(!r.rejectText(1,'chat','正常文字'));assert(r.rejectText(1,'chat','裸聊'))
 console.log('PASS keyword variants, safe text, custom hot reload, exact whitelist, 50k scale, invalid config fail closed, restored config')
}finally{db.close();fs.rmSync(d,{recursive:true,force:true})}
