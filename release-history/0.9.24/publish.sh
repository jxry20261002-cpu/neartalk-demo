#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
cfg=/opt/neartalk09
data=/var/lib/neartalk09
node=/opt/node24/bin/node
test "$(id -u)" = 0
systemctl is-active --quiet nt09
base="$data/release-565518b56f2e9b303d0b91b94b08891d093db682969704e65ebbe8ff97f3dc1e.apk"
target="$data/release-abd6de03173cf98c989a2bf17ebdc134a3cfac2f963a3db9f63d73211ca149a0.apk"
test -f "$base"
"$node" - "$cfg/release-plan.json" <<'JS'
const fs=require('fs'),p=JSON.parse(fs.readFileSync(process.argv[2],'utf8'))
if(!((p.code===34&&p.sha256==='565518b56f2e9b303d0b91b94b08891d093db682969704e65ebbe8ff97f3dc1e')||(p.code===35&&p.sha256==='4412c67fb98909e4198dcf9b244c03bef34f15c96021721ac4ef54a930cf2700')||(p.code===36&&p.sha256==='abd6de03173cf98c989a2bf17ebdc134a3cfac2f963a3db9f63d73211ca149a0')))throw Error('Unexpected release plan; no change')
JS
d=$(mktemp -d)
changed=0
backup=''
cleanup(){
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
}
trap cleanup EXIT
"$node" reconstruct.cjs "$base" release-delta.gz "$d/new.apk" delta-meta.json
"$node" - "$cfg/api.cjs" "$d/api.cjs" <<'JS'
const fs=require('fs'),crypto=require('crypto'),p=JSON.parse(fs.readFileSync('api-patch.json','utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex')
const old=fs.readFileSync(process.argv[2])
if(sha(old)===p.new){fs.writeFileSync(process.argv[3],old);process.exit(0)}
if(sha(old)!==p.base)throw Error('Baseline mismatch: api.cjs')
const lines=old.toString('utf8').match(/[^\n]*\n|[^\n]+$/g)||[]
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
 test "$(curl -ks --max-time 5 -o /dev/null -w '%{http_code}' https://127.0.0.1:8443/)" = 403
fi
install -o neartalk -g neartalk -m 600 "$d/new.apk" "$data/.release0924-$$.apk"
mv -f "$data/.release0924-$$.apk" "$target"
runuser -u neartalk -- test -r "$target"
install -o root -g neartalk -m 640 release-plan.json "$cfg/.release-plan0924-$$.json"
mv -f "$cfg/.release-plan0924-$$.json" "$cfg/release-plan.json"
runuser -u neartalk -- test -r "$cfg/release-plan.json"
changed=0
echo 'NT0924 OTA READY'
