"""Trusted Android station. Never run the candidate's build scripts here."""
import base64, hashlib, io, json, os, re, shutil, subprocess, sys, tempfile, zipfile
from pathlib import Path as P
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives import serialization as ser
from cryptography import x509

ANCHOR='1dc04abcd58e7b6a791e3002a2148553133449d10acae0cbe584ce364b34dd26'
JAR='eed0fb6f5ef5db17d087039f1e829cfe827363b2863265258a96f0ed323313b7'
BLOCK=524288
DOMAIN=b'NearTalk/app.neartalk.lab04/station/v1/backup'
HASH=lambda b:hashlib.sha256(b).hexdigest()
def require(ok,msg):
    if not ok: raise ValueError(msg)
def run(*args):
    env={k:os.environ[k] for k in ('JAVA_HOME','PATH','ANDROID_HOME','HOME','LANG') if k in os.environ}
    return subprocess.run(args,check=True,capture_output=True,stdin=subprocess.DEVNULL,env=env).stdout.decode()
def sdk(name):
    return P(os.environ['ANDROID_HOME'])/'build-tools/35.0.0'/name
def readzip(b,name):
    with zipfile.ZipFile(io.BytesIO(b)) as z:
        require(z.namelist().count(name)==1,'APK entry')
        return z.read(name)
def inspect(path,m,code,version):
    data=path.read_bytes()
    out=run(sdk('apksigner'),'verify','--verbose','--print-certs',path)
    require(re.findall(r'^Signer #\d+ certificate SHA-256 digest: (\w+)$',out,re.M)==[HASH(m['sign.crt'])],'Signer mismatch')
    for v in (2,3):
        require(re.search(r'^Verified using v%d scheme .*: true\s*$'%v,out,re.M),'V2/V3 missing')
    info=run(sdk('aapt'),'dump','badging',path).splitlines()[0]
    require(info.startswith(f"package: name='app.neartalk.lab04' versionCode='{code}' versionName='{version}' "),'Identity mismatch')
    require(readzip(data,'assets/lab-update.bin')==m['update.bin'],'Update key mismatch')
    dex=readzip(data,'classes.dex')
    for k in ('host','pin','next'):
        require(m[k]+b'\0' in dex,'Endpoint or pin mismatch')
    return data
def check(m):
    require(set(m)=={'sign.crt','sign.pk8','update.bin','pin','next','host'},'Material schema')
    require(len(m['update.bin'])==32 and re.fullmatch(rb'[A-Za-z0-9.-]{1,253}',m['host']),'Update or host')
    require(m['pin']!=m['next'] and all(re.fullmatch(rb'[0-9A-F]{64}',m[k]) for k in ('pin','next')),'Dual pins')
    def pub(k):
        return k.public_key().public_bytes(ser.Encoding.DER,ser.PublicFormat.SubjectPublicKeyInfo)
    require(pub(ser.load_der_private_key(m['sign.pk8'],None))==pub(x509.load_der_x509_certificate(m['sign.crt'])),'Certificate mismatch')
def seal(data,key):
    h=HASH(data); aes=AESGCM(key); out=bytearray()
    for i in range(0,len(data),BLOCK):
        iv=os.urandom(12)
        out+=iv+aes.encrypt(iv,data[i:i+BLOCK],f'{h}:{i}'.encode())
    return bytes(out)
def recover(meta,b,key):
    size=meta['size']; h=meta['sha256']
    require(meta['format']==2 and meta['abi']=='arm64-v8a' and 0<size<=64*1024**2 and
            len(b)==meta['wire']==size+28*((size+BLOCK-1)//BLOCK) and HASH(b)==meta['digest'],'Manifest')
    buf=bytearray()
    for i in range(0,size,BLOCK):
        start=i+28*(i//BLOCK)
        block=b[start:start+BLOCK+28]
        buf+=AESGCM(key).decrypt(block[:12],block[12:],f'{h}:{i}'.encode())
    require(HASH(buf)==h,'Digest')
    return bytes(buf)
def baseline(folder,m,work,anchor=ANCHOR):
    check(m)
    meta=json.loads((folder/'large.json').read_bytes())
    require(meta['code']==97 and meta['sha256']==anchor,'Wrong trust anchor')
    path=work/'baseline.apk'
    path.write_bytes(recover(meta,(folder/'large.bin').read_bytes(),m['update.bin']))
    inspect(path,m,97,'0.9.65')
def build(src,jar,work,m,code,version):
    require(HASH(jar.read_bytes())==JAR,'Dependency digest')
    require(re.fullmatch(r'0\.9\.\d+',version) and code>=97,'Version')
    files=list(src.rglob('*'))
    require(len(files)<200 and not src.is_symlink() and all(not f.is_symlink() and (f.is_dir() or f.is_file()) for f in files),'Input tree')
    root=work/'app'
    shutil.copytree(src,root)
    main=root/'src/Main.java'; s=main.read_text()
    for tag,k in [('__HOST__','host'),('__PIN__','pin'),('__NEXT_PIN__','next')]:
        require(s.count(tag)==1,'Template mismatch')
        s=s.replace(tag,m[k].decode('ascii'))
    main.write_text(s)
    with (root/'assets/lab-update.bin').open('xb') as f:f.write(m['update.bin'])
    sdkjar=P(os.environ['ANDROID_HOME'])/'platforms/android-35/android.jar'
    cls=work/'classes';dex=work/'dex';cls.mkdir();dex.mkdir()
    run('javac','-proc:none','--release','8','-encoding','UTF-8','-classpath',str(sdkjar)+':'+str(jar),'-d',cls,*sorted((root/'src').glob('*.java')))
    run(sdk('d8'),'--release','--min-api','26','--lib',sdkjar,'--output',dex,*sorted(cls.rglob('*.class')),jar)
    raw=work/'raw.apk';aligned=work/'aligned.apk';apk=work/'signed.apk'
    run(sdk('aapt'),'package','-f','-M',root/'AndroidManifest.xml','-S',root/'res','-A',root/'assets','-I',sdkjar,'-F',raw)
    run('zip','-qj',raw,*sorted(dex.glob('*.dex')))
    run(sdk('zipalign'),'-f','4',raw,aligned)
    require(run(sdk('aapt'),'dump','badging',aligned).startswith(f"package: name='app.neartalk.lab04' versionCode='{code}' versionName='{version}' "),'Wrong unsigned candidate')
    for k in ('sign.pk8','sign.crt'):(work/k).write_bytes(m[k])
    run(sdk('apksigner'),'sign','--key',work/'sign.pk8','--cert',work/'sign.crt','--v2-signing-enabled','true','--v3-signing-enabled','true','--out',apk,aligned)
    run(sdk('zipalign'),'-c','4',apk)
    return inspect(apk,m,code,version)
def candidate(data,key,code,notes):
    wire=seal(data,key)
    meta=dict(format=2,code=code,abi='arm64-v8a',size=len(data),wire=len(wire),sha256=HASH(data),digest=HASH(wire),notes=notes)
    require(len(json.dumps(meta,ensure_ascii=False).encode())<=2048 and recover(meta,wire,key)==data,'OTA round trip')
    return wire,meta

def encode(m):
    return base64.b64encode(json.dumps({k:base64.b64encode(v).decode() for k,v in m.items()}).encode())
def decode(raw):
    m={k:base64.b64decode(v,validate=True) for k,v in json.loads(base64.b64decode(raw,validate=True)).items()}
    check(m)
    return m
def hosted():
    env=os.environ
    require(env.get('GITHUB_REPOSITORY')=='jxry20261002-cpu/neartalk-signing' and
            env.get('GITHUB_REF')=='refs/heads/main' and env.get('GITHUB_EVENT_NAME')=='workflow_dispatch'
            and env.get('NT_PRIVATE')=='true' and env.get('GITHUB_ACTIONS')=='true','Only private manual main')
    m=decode(env.pop('NT_MATERIAL'))
    code=int(env['NT_CODE']); version=env['NT_VERSION']; mode=env['NT_MODE']
    current=json.loads(P('live/large.json').read_bytes())['code']
    require(re.fullmatch('[a-f0-9]{40}',env['NT_SHA']),'Commit')
    if mode=='verify':
        require((code,version,env['NT_SHA'])==(97,'0.9.65','b8a666be65da479cbb45079cd8f824a860124219'),'Rehearsal only')
    else:
        require(mode=='candidate' and code>max(97,current) and env['NT_NOTES'].strip(),'Refuse rollback')
    with tempfile.TemporaryDirectory() as d:
        work=P(d)
        baseline(P('anchor'),m,work)
        apk=build(P('input'),P('nv.jar').resolve(),work,m,code,version)
        wire,meta=candidate(apk,m['update.bin'],code,env['NT_NOTES'])
        if mode=='candidate':
            out=P('candidate');out.mkdir()
            (out/'large.bin').write_bytes(wire)
            (out/'large.json').write_text(json.dumps(meta,ensure_ascii=False,separators=(',',':'))+'\n')
        print('PASS original 97 signer, V2/V3, pins, OTA recovery, code',code,'source',env['NT_SHA'],'digest',meta['digest'])
if __name__=='__main__':
    os.umask(0o077)
    try:hosted()
    except Exception as exc:raise SystemExit('Signing stopped: '+type(exc).__name__) from None
