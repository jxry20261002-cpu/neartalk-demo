// Run from a local ntlab03 lab directory. In-memory synthetic fixtures only.
const {DatabaseSync}=require('node:sqlite'),crypto=require('node:crypto'),assert=require('node:assert/strict')
const build=Number(process.argv[2]||92)
function fixture(n){
 const db=new DatabaseSync(':memory:'),now=Date.now()
 db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT UNIQUE,session TEXT UNIQUE,expires INTEGER,used INTEGER DEFAULT 0,day INTEGER,mute INTEGER DEFAULT 0);CREATE TABLE msgs(seq INTEGER PRIMARY KEY AUTOINCREMENT,id INTEGER,peer INTEGER,text TEXT,time INTEGER,report INTEGER DEFAULT 0)')
 const insert=db.prepare('INSERT INTO users(id,name,session,expires) VALUES(?,?,?,?)')
 for(let i=1;i<=n;i++)insert.run(i,'Demo'+i,crypto.createHash('sha256').update('mock'+i).digest('hex'),now+86400000)
 const core=require('./core.cjs')(db,{sockets:new Map(),notify(){}})
 const call=(id,op,args={})=>core.request({version:12,build,campus:true,roomPreview:true,op,...args},'mock'+id,'127.0.0.1')
 return {db,call,core,now}
}
const {db,call,core,now}=fixture(500)
const {memberLimit,maxPeer}=require('./limits.cjs')
assert.equal(memberLimit,500)
assert.equal(maxPeer,500)
const portrait=db.prepare('INSERT INTO portraits VALUES(?,?,?)')
for(let i=2;i<=500;i++)portrait.run(i,'r','sample')
const known=[]
let cursor
for(let i=0;i<6;i++){
 const r=call(1,'sync',{known,delta:1,cursor})
 if(!cursor)assert.equal(r.peers.length,499)
 else assert.equal(r.base,cursor)
 cursor=r.cursor
 const pics=r.peers.filter(p=>p.jpeg)
 assert(pics.length<=96)
 for(const p of pics)known.push(p.id+':'+p.rev)
}
assert.equal(new Set(known).size,499)
for(const i of [199,200,201,500]){
 assert(call(i,'send',{target:1,text:'test',kind:'text',clientId:i.toString().padStart(32,'0')}).ack)
}
assert.deepEqual(core.unreadSnapshot(1,true,now,200).map(x=>x.peer),[199,200])
assert.deepEqual(core.unreadSnapshot(1,true).map(x=>x.peer),[199,200,201,500])
const add=db.prepare('INSERT INTO social_posts(author,body,ts,nonce) VALUES(?,?,?,?)')
add.run(4,'visible',now,'unique')
for(let i=0;i<1010;i++)add.run(5,'test',now,String(i))
assert.equal(call(1,'feed').items.length,16)
assert.equal(call(1,'feed',{before:17}).hasMore,false)
db.exec('INSERT INTO follows VALUES(1,4);INSERT INTO social_likes VALUES(1,5);INSERT INTO peer_blocks VALUES(5,1)')
const page=call(1,'feed',{filter:'following'})
assert.equal(page.items.length,1)
assert.equal(page.items[0].likes,0)
assert.equal(call(1,'feed').items[0].id,1)
assert.equal(call(1,'feed',{target:5}),403)
db.exec('INSERT INTO privileges(uid,suspended) VALUES(4,1)')
assert.equal(call(1,'feed').items.length,0)
assert(!call(1,'sync',{delta:1,build:93}).cursor)
assert(call(1,'sync',{delta:1,build:93,features:'delta1-room1'}).cursor)
db.close()
console.log('PASS 500 accounts, 499 portraits in batches, 200/500 unread compatibility, 1011 posts, filters and negotiated delta')
