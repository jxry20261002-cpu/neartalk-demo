'use strict'
// Only the server configuration can activate a regional capacity profile.
const sg=process.env.NT_MARKET==='SG'
function setting(name,base,min,max){
 const value=Number(process.env[name]??base)
 if(!Number.isSafeInteger(value)||value<min||value>max)throw Error(name+' must be '+min+'..'+max)
 return value
}
const scale=sg&&process.env.NT_SG_SCALE==='1'
const maxPeer=sg&&!scale?5000:1000000
const memberLimit=setting('NT_MEMBER_LIMIT',sg?maxPeer:10000,200,maxPeer)
const limits=sg?{
 posts:setting('NT_SG_POSTS',50000,1000,200000),
 social:setting('NT_SG_SOCIAL_MIB',2048,64,8192),
 rooms:setting('NT_SG_ROOMS_MIB',1024,96,4096),
 boxes:setting('NT_SG_BOXES_MIB',4096,160,12288),
 sockets:setting('NT_SG_SOCKETS',4096,768,scale?12000:8192),
 rps:setting('NT_SG_RPS',240,100,500),
 mbps:setting('NT_SG_MBPS',200,1,1000)
}:{posts:1000,social:64,rooms:96,boxes:160,sockets:setting("NT_CN_SOCKETS",12000,768,12000),rps:100,mbps:3}
if(limits.social+limits.rooms+limits.boxes>16384)throw Error('SG payload budget exceeds 16 GiB')
module.exports={sg,scale,memberLimit,maxPeer,...limits}
