"""Original station only. Never print or persist decoded credentials."""
import base64,io,json,os,subprocess,sys,tempfile,zipfile
from pathlib import Path as P
from signer import AESGCM,DOMAIN,baseline,encode,decode,require
REPO='jxry20261002-cpu/neartalk-signing'
ENV='android-signing'
ROOT=P(__file__).resolve().parent
def api(path):
    return json.loads(subprocess.check_output(['gh','api','--hostname','github.com','repos/'+REPO+path],stderr=subprocess.PIPE))
def guard(sha):
    repo=api('')
    require(repo['full_name']==REPO and repo['visibility']=='private' and not repo['fork'] and repo['default_branch']=='main','Repository')
    branch=api('/branches/main')
    require(branch['protected'] and branch['commit']['sha']==sha,'Branch')
    e=api('/environments/'+ENV)
    require(e.get('can_admins_bypass') is False and (e['deployment_branch_policy'] or {}).get('custom_branch_policies')
        and any(x['type']=='required_reviewers' and x.get('reviewers') for x in e['protection_rules']),'Review')
    rules=api('/environments/'+ENV+'/deployment-branch-policies')
    require(rules['total_count']==1 and [(x['name'],x['type']) for x in rules['branch_policies']]==[('main','branch')],'Policy')
    tree=api('/git/trees/'+sha+'?recursive=1')
    files={'signer.py':'signer.py','prepare.sh':'prepare.sh','.github/workflows/sign.yml':'sign.yml.example'}
    require(not tree['truncated'] and {x['path'] for x in tree['tree'] if x['type']!='tree'}==set(files),'Unexpected files')
    for path,local in files.items():
        file=api('/contents/'+path+'?ref='+sha)
        require(file['type']=='file' and base64.b64decode(file['content'])==(ROOT/local).read_bytes(),'Source mismatch')
def read(name):
    p=P(os.environ[name])
    require(p.is_file() and not p.is_symlink() and p.stat().st_uid==os.getuid() and not p.stat().st_mode&0o077,'Private file required')
    return p.read_bytes()
def original():
    if os.getenv('NT_VAULT'):
        src=read('NT_VAULT')
        blob=AESGCM(read('NT_RECOVERY')).decrypt(src[:12],src[12:],DOMAIN)
        with zipfile.ZipFile(io.BytesIO(blob)) as z:
            m={name:z.read(name) for name in ('sign.pk8','sign.crt','update.bin')}
    else:
        m={k:read(n) for k,n in [('sign.pk8','NT_SIGN_KEY'),('sign.crt','NT_SIGN_CERT'),('update.bin','NT_UPDATE_FILE')]}
    for k in ('host','pin','next'):m[k]=read('NT_'+k.upper()+'_FILE').strip()
    return m
def backup(m):
    vault,key=[P(os.environ[n]) for n in ['NT_NEW_VAULT','NT_NEW_RECOVERY']]
    for p in (vault,key):
        parent=p.parent.resolve(strict=True)
        require(parent.stat().st_uid==os.getuid() and not parent.stat().st_mode&0o077 and
            not any((d/'.git').exists() and not (str(d) in ('/tmp','/workspace') and (d/'.git').is_dir() and not any((d/'.git').iterdir()) and not (d/'.git').stat().st_mode&0o222) for d in [parent,*parent.parents]),'Private directory outside Git required')
    require(vault.parent.resolve()!=key.parent.resolve() and not key.exists() and not vault.exists(),'Store separately')
    secret=os.urandom(32);iv=os.urandom(12)
    with key.open('xb') as f:f.write(secret);f.flush();os.fsync(f.fileno())
    with vault.open('xb') as f:f.write(iv+AESGCM(secret).encrypt(iv,encode(m),b'NearTalk97'));f.flush();os.fsync(f.fileno())
    require(restored()==m,'Restore')
def restored():
    wire=read('NT_NEW_VAULT')
    return decode(AESGCM(read('NT_NEW_RECOVERY')).decrypt(wire[:12],wire[12:],b'NearTalk97'))
def main():
    os.umask(0o077)
    require(not os.getenv('GITHUB_ACTIONS'),'Original machine only')
    mode=sys.argv[1]
    m=original() if mode=='backup' else restored()
    with tempfile.TemporaryDirectory() as d:baseline(P(os.environ['NT_97_LAB']),m,P(d))
    if mode=='backup':
        backup(m)
        print('PASS 97 anchor, encrypted backup, separate recovery and byte-for-byte restore')
        return
    require(mode=='enroll','Mode')
    guard(os.environ['NT_APPROVED_COMMIT'])
    path='/environments/'+ENV+'/secrets'
    require(api(path)['total_count']==0,'Refuse replacing secrets')
    subprocess.run(['gh','secret','set','NT_MATERIAL','-R','github.com/'+REPO,'--env',ENV],
        input=encode(m),check=True,capture_output=True)
    require([x['name'] for x in api(path)['secrets']]==['NT_MATERIAL'],'Check enrollment')
    print('Environment provisioned. Verify-only run required.')
if __name__=='__main__':
    try: main()
    except Exception as exc: raise SystemExit('Enrollment stopped: '+type(exc).__name__) from None
