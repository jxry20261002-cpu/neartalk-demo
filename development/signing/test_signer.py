"""Disposable, offline Android fixture. No export of the APK or keys."""
import datetime as dt
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives import hashes
from cryptography.exceptions import InvalidTag
from signer import *

os.umask(0o077)
def bad(fn):
    try:fn()
    except (InvalidTag,ValueError):return
    raise RuntimeError('Expected rejection')
with tempfile.TemporaryDirectory() as tmp:
    root=P(tmp);src=P(sys.argv[1]).resolve();jar=P(sys.argv[2]).resolve()
    key=rsa.generate_private_key(public_exponent=65537,key_size=2048)
    who=x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME,'OFFLINE TEST ONLY')])
    now=dt.datetime.now(dt.timezone.utc)
    cert=x509.CertificateBuilder().subject_name(who).issuer_name(who).public_key(key.public_key()).serial_number(1).not_valid_before(now-dt.timedelta(days=1)).not_valid_after(now+dt.timedelta(days=1)).sign(key,hashes.SHA256())
    m={'sign.pk8':key.private_bytes(ser.Encoding.DER,ser.PrivateFormat.PKCS8,ser.NoEncryption()),'sign.crt':cert.public_bytes(ser.Encoding.DER),'update.bin':os.urandom(32),'host':b'127.0.0.1','pin':b'A'*64,'next':b'B'*64}
    check(m)
    import enroll
    for name in ("NT_NEW_VAULT","NT_NEW_RECOVERY"):
        (root/name).mkdir(mode=0o700);os.environ[name]=str(root/name/"file")
    enroll.backup(m);require(enroll.restored()==m,"Test restore")
    bad(lambda:enroll.backup(m))
    print("PASS encrypted fixture backup, restore and overwrite refusal")
    bad(lambda:check(dict(m,next=m['pin'])))
    data=build(src,jar,root,m,97,'0.9.65')
    print('PASS disposable 97 APK, V2/V3, dual pins, alignment and sign identity',flush=True)
    wire,meta=candidate(data,m['update.bin'],97,'fixture')
    (root/'large.bin').write_bytes(wire);(root/'large.json').write_text(json.dumps(meta))
    bad(lambda:baseline(root,m,root))
    baseline(root,m,root,meta['sha256'])
    bad(lambda:recover(meta,wire,os.urandom(32)))
    tamper=bytearray(wire);tamper[-1]^=1
    bad(lambda:recover(dict(meta,digest=HASH(tamper)),bytes(tamper),m['update.bin']))
    old=P(__file__).resolve().parent.parent/'preview/multi/BlockUpdate.java'
    harness=root/'Read.java'
    harness.write_text("""package app.neartalk.lab04;
import java.io.*;
class Read {public static void main(String[] args)throws Exception{
 File dir=new File(args[0]); BlockUpdate b=new BlockUpdate(dir,Integer.parseInt(args[1]),Integer.parseInt(args[2]),args[3]);
 try(InputStream src=new FileInputStream(new File(dir,"large.bin"));InputStream key=new FileInputStream(new File(dir,"app/assets/lab-update.bin"))){
 b.receive(src,key,0,n->{});b.checkDigest();
 }
}}""")
    run('javac','-d',root,old,harness)
    for payload in [data,data+os.urandom(BLOCK*2)]:
        wire,meta=candidate(payload,m['update.bin'],97,'fixture')
        (root/'large.bin').write_bytes(wire)
        run('java','-cp',root,'app.neartalk.lab04.Read',root,str(len(payload)),str(len(wire)),meta['sha256'])
        require((root/('lab-v2-'+meta['sha256']+'.part')).read_bytes()==payload,'Actual Java reader')
    print('PASS Java 97 OTA reader: single and multiple blocks. Rejected false identity, bad key, tamper and duplicate pins.')
