// Only run against the disposable TLS server started by lab/test.sh.
const https=require('node:https'),fs=require('node:fs'),assert=require('node:assert/strict'),c=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const m=require('../../large.json'),db=require('../../storage.cjs')('db/devices105.sqlite')
const hash=b=>c.createHash('sha256').update(b).digest('hex')
const session=c.randomBytes(32).toString('hex')
const url='/lab/v2/update/'+m.sha256
function get(path,status,token,range){
 const headers={}
 if(token)headers.Authorization='Bearer '+token
 if(range)headers.Range=range
 return new Promise((ok,bad)=>{
  https.get({host:'127.0.0.1',port:18443,ca:fs.readFileSync('cert.pem'),path,headers},res=>{
   const digest=c.createHash('sha256')
   let result='',total=0
   res.on('data',b=>{if(path.endsWith('version'))result+=b;total+=b.length;digest.update(b)})
   res.on('error',bad)
   res.on('end',()=>{try{
    assert.equal(res.statusCode,status)
    if(status===206){
     const offset=Number(range.slice(6,-1))
     assert.equal(res.headers['content-range'],'bytes '+offset+'-'+(m.wire-1)+'/'+m.wire)
     assert.equal(total,m.wire-offset)
    }
    if(status===200&&path===url){
     assert.equal(total,m.wire);assert.equal(digest.digest('hex'),m.digest)
    }
    ok(result)
   }catch(e){bad(e)}})
  }).on('error',bad)
 })
}
;(async()=>{
 assert.deepEqual(JSON.parse(await get('/lab/v2/version',200)),m)
 await get(url,401)
 await get(url,401,session,'bytes=524316-')
 db.prepare('UPDATE users SET session=?,expires=? WHERE id=1').run(hash(session),Date.now()+60000)
 await get(url+'a',404,session)
 await get(url,416,session,'bytes=1-')
 await get(url,416,session,'bytes=0-9,20-30')
 await get(url,416,session,'bytes='+m.wire+'-')
 await get(url,200,session)
 await get(url,m.wire>524316?206:416,session,'bytes=524316-')
 await get(url,206,session,'bytes=0-')
 db.prepare('UPDATE users SET expires=0 WHERE id=1').run()
 await get(url,401,session,'bytes=524316-')
 console.log('PASS v2 manifest, authenticated stream, encrypted digest, resume, invalid ranges, expired login')
})().finally(()=>db.close())
