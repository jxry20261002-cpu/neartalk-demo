-- Redis 6.2. Only update an existing, still fresh approximate location.
local prefix,id,now=ARGV[1],ARGV[2],tonumber(ARGV[3])
local key=prefix..'p:'..id
local rate=prefix..'limit:uid:'..id
local n=redis.call('incr',rate)
if n==1 then redis.call('pexpire',rate,60000) end
if n>90 then return 0 end
redis.call('set',prefix..'s:'..id,'1','PX',12000)
local old=redis.call('get',key)
if old then
 local p=cjson.decode(old)
 if now>=p.freshUntil then
  redis.call('del',key)
  redis.call('zrem',prefix..'expiry',id)
  redis.call('zrem',prefix..'geo',id)
 else
  p.offlineAt=now+12000
  local deadline=p.freshUntil
  if p.extended and p.offlineAt<=p.freshUntil then deadline=p.offlineAt+3600000 end
  redis.call('set',key,cjson.encode(p),'PXAT',deadline)
  redis.call('zadd',prefix..'expiry',deadline,id)
 end
end
return 1
