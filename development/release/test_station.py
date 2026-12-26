"""Local throwaway APK with a distinct, non-NearTalk package. No network, no real credentials."""
import os, subprocess, tempfile, zipfile, unittest, shutil
from pathlib import Path as P
from unittest.mock import patch
from cryptography.exceptions import InvalidTag
import station as s

class Tests(unittest.TestCase):
    def test_integrity(self):
        k = os.urandom(32)
        v = s.protect(k,b'sample',b'backup')
        self.assertEqual(s.recover(k,v,b'backup'),b'sample')
        for key, data, purpose in [(os.urandom(32),v,b'backup'),(k,v[:-1],b'backup'),
                                   (k,v,b'output'),(k,v[:-1]+bytes([v[-1]^1]),b'backup')]:
            with self.assertRaises(InvalidTag):
                s.recover(key,data,purpose)
        with self.assertRaises(SystemExit):
            s.unpack(s.pack({'../escape':b''}),{'original.apk'})
        with self.assertRaises(SystemExit):
            s.validated(s.pack(dict.fromkeys(s.ITEMS,b'invalid')))
    def test_separation(self):
        with tempfile.TemporaryDirectory(dir='/tmp') as d:
            base=P(d)
            s.write(base/'old',b'keep')
            with self.assertRaises(SystemExit):
                s.safe(base/'old')
            (base/'.git').mkdir()
            with self.assertRaises(SystemExit):
                s.safe(base/'new')
            self.assertEqual((base/'old').read_bytes(),b'keep')
    def test_original_and_recovery(self):
        with tempfile.TemporaryDirectory(dir='/tmp') as d:
            root=P(d)
            # Use only SDK test inputs. The original app and kit cannot pass these fixture hashes.
            for n in ('vault','separate','assets'):
                (root/n).mkdir()
            sdk=s.sdk()
            manifest=root/'AndroidManifest.xml'
            manifest.write_text('<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="org.example.stationfixture" android:versionCode="1"><uses-sdk android:minSdkVersion="26"/><application/></manifest>')
            asset=root/'assets/lab-update.bin'
            asset.write_bytes(os.urandom(32))
            ks=root/'test.p12'
            password=root/'pw'
            password.write_bytes(os.urandom(22).hex().encode())
            s.command(['keytool','-genkeypair','-alias','fixture','-keyalg','EC','-validity','2',
                       '-dname','CN=Temporary local fixture','-storetype','PKCS12','-keystore',ks,
                       '-storepass:file',password])
            raw=root/'raw.apk'
            apk=root/'test.apk'
            s.command([sdk/'aapt','package','-f','-M',manifest,'-A',root/'assets','-I',
                       sdk.parents[1]/'platforms/android-35/android.jar','-F',raw])
            s.command([sdk/'apksigner','sign','--ks',ks,'--ks-pass','file:'+str(password),
                       '--v2-signing-enabled','true','--v3-signing-enabled','true','--v4-signing-enabled','false',
                       '--out',apk,raw])
            kit=root/'test.zip'
            kit.write_bytes(os.urandom(245431))
            config=dict(NT_APK_88=str(apk), NT_KIT_ZIP=str(kit), NT_UPDATE_FILE=str(asset),
                        NT_VAULT=str(root/'vault/sample'),NT_RECOVERY=str(root/'separate/key'),
                        NT_KEYSTORE=str(ks),NT_KEY_ALIAS='fixture',NT_KS_PASS_FILE=str(password),
                        NT_BUILD_TOOLS=str(sdk),PATH=os.environ['PATH'],HOME=str(root))
            with patch.dict(os.environ,config,clear=True), patch.object(s,'OLD',s.digest(apk.read_bytes())), patch.object(s,'KIT',s.digest(kit.read_bytes())):
                s.backup()
                backup=s.load_backup()
                files=s.validated(backup)
                self.assertEqual(files['update.bin'],asset.read_bytes())
                self.assertNotIn(files['sign.pk8'],s.read('NT_VAULT'))
                self.assertEqual((root/'vault/sample').stat().st_mode & 0o777,0o600)
                with self.assertRaises(SystemExit):
                    s.backup()
                for entry in ('update.bin','original.apk','kit.zip'):
                    with self.assertRaises(SystemExit):
                        s.validated(s.pack({**files,entry:os.urandom(32)}))
                for n in ('sign.pk8','sign.crt'):
                    (root/n).write_bytes(files[n])
                del os.environ['NT_KEYSTORE']
                os.environ.update(NT_SIGN_KEY=str(root/'sign.pk8'),NT_SIGN_CERT=str(root/'sign.crt'))
                key,cert=s.signing_pair()
                self.assertEqual(s.digest(cert.public_bytes(s.ser.Encoding.DER)), s.digest(files['sign.crt']))
                self.assertEqual(key.public_key().public_numbers(),cert.public_key().public_numbers())
                s.command([sdk/'apksigner','sign','--key',root/'sign.pk8','--cert',root/'sign.crt',
                           '--out',root/'restored.apk',raw])
                def identity(p):
                    report=s.command([sdk/'apksigner','verify','--print-certs',p])
                    return [line for line in report.splitlines() if b'certificate SHA-256' in line]
                self.assertTrue(identity(apk))
                self.assertEqual(identity(apk),identity(root/'restored.apk'))
if __name__=='__main__':
    os.umask(0o077)
    unittest.main(verbosity=2)
