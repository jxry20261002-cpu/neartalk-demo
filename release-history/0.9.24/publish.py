from pathlib import Path
import hashlib,base64,gzip,tarfile,io,json,textwrap,subprocess,zipfile,difflib
sha=lambda b:hashlib.sha256(b).hexdigest()
meta=json.loads(Path('delta-meta.json').read_text())
old=Path('../../v0922/server/api.cjs').read_bytes();new=Path('../server/api.cjs').read_bytes()
a=old.decode().splitlines(keepends=True);b=new.decode().splitlines(keepends=True)
ops=[[i,j,''.join(b[k:l])] for t,i,j,k,l in difflib.SequenceMatcher(None,a,b,autojunk=False).get_opcodes() if t!='equal']
for i,j,s in reversed(ops):a[i:j]=[s]
assert ''.join(a).encode()==new
patch={'base':sha(old),'new':sha(new),'ops':ops}
Path('api-patch.json').write_text(json.dumps(patch,ensure_ascii=False))
prev=json.loads(Path('../../v0923/ota/release-plan.json').read_text())
setup=f'''#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
cfg=/opt/neartalk09
data=/var/lib/neartalk09
node=/opt/node24/bin/node
test "$(id -u)" = 0
systemctl is-active --quiet nt09
base="$data/release-{meta['base']}.apk"
target="$data/release-{meta['target']}.apk"
test -f "$base"
"$node" - "$cfg/release-plan.json" <<'JS'
const fs=require('fs'),p=JSON.parse(fs.readFileSync(process.argv[2],'utf8'))
if(!((p.code===34&&p.sha256==='{meta['base']}')||(p.code===35&&p.sha256==='{prev['sha256']}')||(p.code===36&&p.sha256==='{meta['target']}')))throw Error('Unexpected release plan; no change')
JS
d=$(mktemp -d)
changed=0
backup=''
cleanup(){{
 rc=$?
 trap - EXIT
 if [ "$rc" != 0 ] && [ "$changed" = 1 ]; then
  set +e
  if cp -p "$backup/api.cjs" "$cfg/api.cjs" && cp -p "$backup/release-plan.json" "$cfg/release-plan.json" && systemctl restart nt09 && systemctl is-active --quiet nt09; then
   echo 'NT0924 ROLLED BACK'
  else
   echo 'ROLLBACK NEEDS INSPECTION'
  fi
 fi
 rm -rf "$d"
 exit "$rc"
}}
trap cleanup EXIT
"$node" reconstruct.cjs "$base" release-delta.gz "$d/new.apk" delta-meta.json
"$node" - "$cfg/api.cjs" "$d/api.cjs" <<'JS'
const fs=require('fs'),crypto=require('crypto'),p=JSON.parse(fs.readFileSync('api-patch.json','utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex')
const old=fs.readFileSync(process.argv[2])
if(sha(old)===p.new){{fs.writeFileSync(process.argv[3],old);process.exit(0)}}
if(sha(old)!==p.base)throw Error('Baseline mismatch: api.cjs')
const lines=old.toString('utf8').match(/[^\\n]*\\n|[^\\n]+$/g)||[]
for(const [i,j,s] of [...p.ops].reverse())lines.splice(i,j-i,s)
const next=Buffer.from(lines.join(''));if(sha(next)!==p.new)throw Error('Hash mismatch: api.cjs')
fs.writeFileSync(process.argv[3],next)
JS
"$node" --check "$d/api.cjs"
backup=$(mktemp -d "$cfg/.release-backup0924.XXXXXX")
cp -p "$cfg/api.cjs" "$cfg/release-plan.json" "$backup/"
echo "Backup: $backup"
if ! cmp -s "$d/api.cjs" "$cfg/api.cjs"; then
 (cd "$data" && runuser -u neartalk -- "$node" "$cfg/backup.cjs")
 changed=1
 install -o root -g neartalk -m 640 "$d/api.cjs" "$cfg/api.cjs"
 systemctl restart nt09
 sleep 3
 systemctl is-active --quiet nt09
 test "$(curl -ks --max-time 5 -o /dev/null -w '%{{http_code}}' https://127.0.0.1:8443/)" = 403
fi
install -o neartalk -g neartalk -m 600 "$d/new.apk" "$data/.release0924-$$.apk"
mv -f "$data/.release0924-$$.apk" "$target"
runuser -u neartalk -- test -r "$target"
install -o root -g neartalk -m 640 release-plan.json "$cfg/.release-plan0924-$$.json"
mv -f "$cfg/.release-plan0924-$$.json" "$cfg/release-plan.json"
runuser -u neartalk -- test -r "$cfg/release-plan.json"
changed=0
echo 'NT0924 OTA READY'
'''
Path('publish.sh').write_text(setup)
files=['publish.sh','api-patch.json','reconstruct.cjs','release-delta.gz','delta-meta.json','release-plan.json']
b=io.BytesIO()
with tarfile.open(fileobj=b,mode='w') as t:
 for f in files:
  raw=Path(f).read_bytes();i=tarfile.TarInfo(f);i.size=len(raw);i.mode=0o600;t.addfile(i,io.BytesIO(raw))
payload=gzip.compress(b.getvalue(),mtime=0)
chunks=[payload[i:i+6500] for i in range(0,len(payload),6500)]
for i,c in enumerate(chunks,1):
 p=Path(f'../deliver/NearTalk0924-OTA-Part{i:02}.txt')
 txt=f'''(
set -euo pipefail
umask 077
mkdir -p /root/nt0924-ota
cd /root/nt0924-ota
t=$(mktemp)
trap 'rm -f "$t"' EXIT
base64 -d > "$t" <<'NT0924_PAYLOAD'
{chr(10).join(textwrap.wrap(base64.b64encode(c).decode(),48))}
NT0924_PAYLOAD
printf '%s  %s\\n' '{sha(c)}' "$t" | sha256sum -c -
mv -f "$t" part-{i:02}
echo 'NT0924 PART {i}/{len(chunks)} OK'
'''
 if i==len(chunks):
  txt+=f'''cat {' '.join(f'part-{j:02}' for j in range(1,i+1))} > "$t"
printf '%s  %s\\n' '{sha(payload)}' "$t" | sha256sum -c -
mkdir -p release
tar -xzf "$t" -C release
bash -n release/publish.sh
echo 'NT0924 OTA VERIFIED'
'''
 p.write_text(txt+')\n');subprocess.run(['bash','-n',str(p)],check=True)
 print(p,p.stat().st_size)
subprocess.run(['bash','-n','publish.sh'],check=True)
assert gzip.decompress(b''.join(chunks))==b.getvalue()
with zipfile.ZipFile('../deliver/NearTalk-0.9.24-Source.zip','w',zipfile.ZIP_DEFLATED) as z:
 for x in Path('../app').rglob('*'):
  if x.is_file() and x.name!='GateConfig.java':z.write(x,str(x.relative_to('..')))
 for x in files+['delta.py','publish.py','NearTalk-0.9.24.apk']:z.write(x,'ota/'+x)
 for x in ['ui-test.cjs','nickname-test.cjs','layout-test.cjs']:z.write('../'+x,x)
 for x in Path('../server').iterdir():
  if x.is_file():z.write(x,'server/'+x.name)
 z.writestr('README.txt','0.9.24 long press conversation pin/unpin/delete, plus 0.9.23 nickname editor. No changes to message notification behavior. Requires original private GateConfig.java and existing signing key to rebuild; neither included. OTA uses exact 0.9.22 published APK and server API, accepts release plan 0.9.22 or 0.9.23 or same 0.9.24. Back up before server migration. Test actual Android touch behavior after updating.\n')
print('archive size',len(payload), 'chunks',len(chunks))
