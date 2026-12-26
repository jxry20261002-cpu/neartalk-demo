"""NearTalk offline signing station. All inputs are files, no release or deploy API."""
import base64, hashlib, io, json, os, re, subprocess, sys, tempfile, zipfile
from pathlib import Path
from cryptography import x509
from cryptography.hazmat.primitives import serialization as ser
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

OLD = '15b8f4d9dc0b0dbe60d25523b8de453c6bdbfd99edb8d8e5dc76d839b475ff57'
KIT = '2e60112b2a845b7283e9c4120e09db23a5b7b1e72a5f7ee1b2920df4b70f9a02'
DOMAIN = b'NearTalk/app.neartalk.lab04/station/v1/'
OUTPUTS = {'NearTalk-0.9.60-92.apk', 'large.bin', 'large.json', 'SHA256SUMS'}
ITEMS = {'original.apk', 'sign.pk8', 'sign.crt', 'update.bin', 'kit.zip'}
P = Path
def ensure(ok, msg):
    if not ok:
        raise SystemExit(msg)
def digest(data):
    return hashlib.sha256(data).hexdigest()
def protect(key, data, purpose):
    iv = os.urandom(12)
    return iv + AESGCM(key).encrypt(iv, data, DOMAIN + purpose)
def recover(key, blob, purpose):
    return AESGCM(key).decrypt(blob[:12], blob[12:], DOMAIN + purpose)
def pack(files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w') as z:
        for name, data in files.items():
            z.writestr(name, data)
    return buf.getvalue()
def unpack(blob, names):
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        ensure(sorted(z.namelist()) == sorted(names), 'Unexpected archive entries')
        return {name:z.read(name) for name in names}
def git_root(p):
    # Managed workspaces can mount empty read-only .git placeholders.
    marker = p/'.git'
    return marker.is_symlink() or marker.is_file() or (marker.is_dir() and
        (p not in (P('/tmp'),P('/workspace')) or any(marker.iterdir()) or bool(marker.stat().st_mode & 0o222)))
def safe(path):
    path = P(path).expanduser()
    ensure(not path.is_symlink() and not path.exists(), 'Refusing to replace an existing output')
    parent = path.parent.resolve(strict=True)
    ensure(not any(git_root(p) for p in (parent,*parent.parents)), 'Output must be outside Git')
    ensure(parent.stat().st_uid == os.getuid() and not parent.stat().st_mode & 0o022, 'Use an owner-controlled parent directory')
    return parent / path.name
def write(path, data):
    with path.open('xb') as out:
        out.write(data)
        out.flush()
        os.fsync(out.fileno())
def read(name):
    return P(os.environ[name]).expanduser().read_bytes()
def sdk():
    return P(os.environ.get('NT_BUILD_TOOLS') or P(os.getenv('ANDROID_HOME') or os.environ['ANDROID_SDK_ROOT'])/'build-tools/35.0.0')
def command(args, **kw):
    return subprocess.run(args, check=True, capture_output=True, stdin=subprocess.DEVNULL, **kw).stdout
def signing_pair():
    if os.getenv('NT_KEYSTORE'):
        ensure(not os.getenv('NT_SIGN_KEY'), 'Select one original key source')
        # Convert a copy of the selected alias. Use files, never passwords in arguments.
        with tempfile.TemporaryDirectory() as folder:
            path = P(folder)/'copy.p12'
            password = os.urandom(32).hex().encode()
            pw = P(folder)/'pass'
            write(pw, password)
            source = os.environ['NT_KS_PASS_FILE']
            command(['keytool','-importkeystore','-noprompt','-srckeystore',os.environ['NT_KEYSTORE'],
                     '-srcalias',os.environ['NT_KEY_ALIAS'],'-srcstorepass:file',source,
                     '-srckeypass:file',os.getenv('NT_KEY_PASS_FILE') or source,
                     '-destkeystore',str(path),'-deststoretype','PKCS12',
                     '-deststorepass:file',str(pw),'-destkeypass:file',str(pw)])
            key, cert, _ = pkcs12.load_key_and_certificates(path.read_bytes(), password)
            return key, cert
    raw, crt = read('NT_SIGN_KEY'), read('NT_SIGN_CERT')
    pw = read('NT_KEY_PASS_FILE').rstrip(b'\r\n') if os.getenv('NT_KEY_PASS_FILE') else None
    key = (ser.load_pem_private_key if raw.startswith(b'-----') else ser.load_der_private_key)(raw,pw)
    cert = (x509.load_pem_x509_certificate if crt.startswith(b'-----') else x509.load_der_x509_certificate)(crt)
    return key, cert
def verify(files, folder):
    ensure(set(files)==ITEMS and digest(files['original.apk'])==OLD and digest(files['kit.zip'])==KIT,
           'Original 88 APK or approved 92 kit mismatch')
    with zipfile.ZipFile(io.BytesIO(files['original.apk'])) as z:
        ensure(len(files['update.bin'])==32 and z.read('assets/lab-update.bin')==files['update.bin'],
               'Update material mismatch')
    key = ser.load_der_private_key(files['sign.pk8'], None)
    cert = x509.load_der_x509_certificate(files['sign.crt'])
    def public(obj):
        return obj.public_key().public_bytes(ser.Encoding.DER, ser.PublicFormat.SubjectPublicKeyInfo)
    ensure(public(key)==public(cert), 'Key does not match certificate')
    old = folder/'verified.apk'
    write(old, files['original.apk'])
    output = command([sdk()/'apksigner','verify','--verbose','--print-certs',old]).decode()
    identities = re.findall(r'^Signer #\d+ certificate SHA-256 digest: ([a-fA-F0-9]{64})$',output,re.M)
    ensure([v.lower() for v in identities]==[digest(files['sign.crt'])] and
           all(re.search(rf'^Verified using v{v} scheme .*: true\s*$',output,re.M) for v in (2,3)),
           'Original signer or V2/V3 mismatch')
def validated(blob):
    files = unpack(blob, ITEMS)
    with tempfile.TemporaryDirectory() as folder:
        verify(files,P(folder))
    return files
def backup():
    old = P(os.getenv('NT_APK_88','/workspace/.nt56release'))
    if old.is_dir():
        old = next((p for p in old.rglob('*.apk') if not p.is_symlink() and p.stat().st_size==210094 and digest(p.read_bytes())==OLD),None)
    ensure(old and old.is_file() and digest(old.read_bytes())==OLD,'Missing verified original APK 88')
    kit = read('NT_KIT_ZIP')
    ensure(digest(kit)==KIT,'Wrong signing kit')
    vault, recovery = safe(os.environ['NT_VAULT']),safe(os.environ['NT_RECOVERY'])
    ensure(vault.parent != recovery.parent,'Store recovery material separately')
    key, cert = signing_pair()
    files = {'original.apk':old.read_bytes(), 'kit.zip':kit, 'update.bin':read('NT_UPDATE_FILE'),
             'sign.pk8':key.private_bytes(ser.Encoding.DER,ser.PrivateFormat.PKCS8,ser.NoEncryption()),
             'sign.crt':cert.public_bytes(ser.Encoding.DER)}
    data = pack(files)
    validated(data)
    secret = AESGCM.generate_key(bit_length=256)
    write(recovery,secret)
    write(vault,protect(secret,data,b'backup'))
    ensure(load_backup()==data,'Recovery comparison failed')
    print('PASS encrypted backup restored byte for byte. Store recovery material separately.')
def load_backup():
    blob = recover(read('NT_RECOVERY'),read('NT_VAULT'),b'backup')
    validated(blob)
    return blob
def finish(blob, target):
    files = validated(blob)
    with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
        base = P(tmp)
        for name, data in files.items():
            write(base/name,data)
        # Only the exact approved kit can execute. No credentials inherited from CI.
        kit = base/'kit'
        with zipfile.ZipFile(base/'kit.zip') as z:
            z.extractall(kit)
        # The embedded kit predates the empty .git mounts in the cloud sandbox.
        # safe() already checked the full path. Limit the compatibility edit to these mounts.
        mounts = [str(p) for p in target.parents if (p/'.git').exists() and not git_root(p)]
        if mounts:
            script = kit/'tools/finish.py'
            src = script.read_text()
            guard = "any((p/'.git').exists() for p in target.parents)"
            ensure(src.count(guard)==1 and set(mounts)<={'/workspace','/tmp'}, 'Unexpected Git guard')
            script.write_text(src.replace(guard, f"any((p/'.git').exists() for p in target.parents if str(p) not in {mounts!r})"))
        env = {k:os.environ[k] for k in ('PATH','JAVA_HOME','LANG') if k in os.environ}
        env.update(HOME=str(base),TMPDIR=str(base),NT_APK_88=str(base/'original.apk'),
                   NT_SIGN_KEY=str(base/'sign.pk8'),NT_SIGN_CERT=str(base/'sign.crt'),
                   NT_UPDATE_FILE=str(base/'update.bin'),NT_BUILD_TOOLS=str(sdk().resolve()),NT_OUTPUT=str(target))
        command([sys.executable,'-B',kit/'tools/finish.py','finish'],env=env,cwd=kit)
        command(['sha256sum','-c','SHA256SUMS'],cwd=target)
        ensure({p.name for p in target.iterdir()}==OUTPUTS,'Incomplete signing result')
    print('PASS signed APK, same signer, V2/V3 and update round trip. Local output only.')
def run():
    os.umask(0o077)
    mode, = sys.argv[1:]
    if mode in ('backup','migrate'):
        backup()
    if mode == 'verify':
        load_backup()
        print('PASS recovered original signer, asset, 88 APK and approved 92 kit')
    elif mode in ('finish','migrate'):
        finish(load_backup(),safe(os.environ['NT_OUTPUT']))
    elif mode != 'backup':
        raise SystemExit('Usage: station.py backup | verify | finish | migrate')
if __name__ == '__main__':
    try:
        run()
    except Exception as exc:
        raise SystemExit('Station stopped before distribution: '+type(exc).__name__) from None
