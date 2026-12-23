from pathlib import Path
import hashlib,struct,gzip,base64,textwrap,json,zipfile,io
original=Path('../../v0922/ota/NearTalk-0.9.22.apk').read_bytes()
base=original
sections=[]
with zipfile.ZipFile(io.BytesIO(original)) as z:
 for i in z.infolist():
  if i.compress_type!=8:continue
  n,e=struct.unpack_from('<HH',original,i.header_offset+26)
  sections.append([i.header_offset+30+n+e,i.compress_size,i.file_size])
  base+=z.read(i)
new=Path('NearTalk-0.9.24.apk').read_bytes()
sha=lambda b:hashlib.sha256(b).hexdigest()
N=16
idx={}
for i in range(0,len(base)-N+1,4):
 k=base[i:i+N]
 if k not in idx:idx[k]=[i]
 elif len(idx[k])<12:idx[k].append(i)
p=0;lit=bytearray();ops=[];buf=bytearray()
def flush():
 if lit:
  ops.append((1,bytes(lit)));lit.clear()
while p<len(new):
 candidates=idx.get(new[p:p+N],[])
 best=0;start=0
 for at in candidates:
  end=N
  while p+end+256<=len(new) and at+end+256<=len(base) and new[p+end:p+end+256]==base[at+end:at+end+256]:end+=256
  while p+end<len(new) and at+end<len(base) and new[p+end]==base[at+end]:end+=1
  if end>best:best=end;start=at
 if best>=N:
  while lit and start>0 and new[p-1]==base[start-1]:
   lit.pop();p-=1;start-=1;best+=1
  flush();ops.append((0,start,best));p+=best
 else:
  lit.append(new[p]);p+=1
flush()
out=bytearray()
for op in ops:
 if op[0]==0:
  buf+=struct.pack('>BII',0,op[1],op[2]);out+=base[op[1]:op[1]+op[2]]
 else:
  buf+=struct.pack('>BI',1,len(op[1]))+op[1];out+=op[1]
assert bytes(out)==new
packed=gzip.compress(bytes(buf),mtime=0)
print('base',len(base),'new',len(new),'delta raw',len(buf),'compressed',len(packed),'copy bytes',sum(x[2] for x in ops if x[0]==0),'ops',len(ops))
Path('release-delta.gz').write_bytes(packed)
plan=dict(code=36,name='0.9.24',size=len(new),sha256=sha(new),notes='聊天列表长按置顶、取消置顶、删除会话；全新昵称编辑页。')
Path('release-plan.json').write_text(json.dumps(plan,ensure_ascii=False)+'\n')
Path('delta-meta.json').write_text(json.dumps({'base':sha(original),'sections':sections,'target':sha(new),'size':len(new),'delta':sha(packed)}))
