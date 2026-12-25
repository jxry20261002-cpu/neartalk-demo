const {check}=require('./db.cjs')
const {checkText}=require('../../server/matcher.cjs').createMatcher(process.env.NT_MEDIA+'/',require('../../server/review.cjs').defaults)
function clean(value,len,empty=false){
 check(typeof value==='string'&&value.length<=len&&(empty||value.trim().length))
 check(!checkText(value),451)
 return value.trim()
}
module.exports={clean}
