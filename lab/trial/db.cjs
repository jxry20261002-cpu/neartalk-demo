'use strict'
const {Pool,types}=require('node:module').createRequire(process.env.PGHOST+'/main.cjs')('pg')
const crypto=require('node:crypto')
const hash=value=>crypto.hash('sha256',value)
const token=(n=32)=>crypto.randomBytes(n).toString('hex')
const fail=status=>{throw Object.assign(Error('request rejected'),{status})}
const check=(ok,status=400)=>{if(!ok)fail(status)}
const valid=n=>Number.isSafeInteger(n)&&n>0
const meter={count:0,ms:0}
const query=async(c,text,values)=>{
 const t=performance.now()
 try{return await c.query({name:hash(text).slice(0,32),text,values})}
 finally{meter.count++;meter.ms+=performance.now()-t}
}
const q=c=>({
 query:(sql,...args)=>query(c,sql,args),
 one:async(sql,...args)=>(await query(c,sql,args)).rows[0],
 rows:async(sql,...args)=>(await query(c,sql,args)).rows
})
const schema=process.env.NT_SCHEMA
if(!/^nt_[a-z0-9_]{1,48}$/.test(schema||''))throw Error('Set NT_SCHEMA')
function pool(){
 const local=process.env.PGHOST?.startsWith('/')
 if(!local&&process.env.PGSSLMODE!=='verify-full')throw Error('Require private PostgreSQL socket or verify-full')
 const db=new Pool({max:Number(process.env.NT_POOL||12),connectionTimeoutMillis:3500,statement_timeout:6000,
  idle_in_transaction_session_timeout:12000,options:'-c search_path='+schema,types:{
   getTypeParser:(oid,format)=>oid===20&&format!=='binary'?s=>{
    const v=Number(s);if(!Number.isSafeInteger(v))throw Error('Unsafe integer');return v
   }:types.getTypeParser(oid,format)
  }})
 db.on('error',()=>console.error('PostgreSQL connection lost'))
 return db
}
async function transaction(db,fn){
 const client=await db.connect()
 try{
  await client.query('BEGIN')
  const result=await fn(q(client))
  await client.query('COMMIT')
  return result
 }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}
 finally{client.release()}
}
module.exports={meter,q,pool,transaction,valid,check,fail,hash,token,schema}
