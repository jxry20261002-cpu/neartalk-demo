'use strict'
// Keep admission unchanged until the operator explicitly raises the limit.
const maxPeer=500
const memberLimit=Number(process.env.NT_MEMBER_LIMIT??200)
if(!Number.isInteger(memberLimit)||memberLimit<200||memberLimit>maxPeer)throw Error('NT_MEMBER_LIMIT must be 200..500')
module.exports={memberLimit,maxPeer}
