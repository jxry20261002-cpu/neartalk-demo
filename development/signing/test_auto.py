"""Local integration test. All keys, state, inputs and outputs are disposable."""
import datetime as dt
import json
import os
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path
from unittest import mock

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa

import auto
import signer


def deny(fn, *args):
    try:
        fn(*args)
    except ValueError:
        return
    raise AssertionError('Expected rejection')


def disposable():
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    who = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, 'DISPOSABLE AUTOMATION TEST')])
    now = dt.datetime.now(dt.timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(who).issuer_name(who).public_key(key.public_key())
            .serial_number(7).not_valid_before(now-dt.timedelta(days=1))
            .not_valid_after(now+dt.timedelta(days=1)).sign(key, hashes.SHA256()))
    return {'sign.pk8': key.private_bytes(serialization.Encoding.DER, serialization.PrivateFormat.PKCS8,
                                         serialization.NoEncryption()),
            'sign.crt': cert.public_bytes(serialization.Encoding.DER), 'update.bin': os.urandom(32),
            'host': b'127.0.0.1', 'pin': b'1'*64, 'next': b'2'*64}


def test(home, fixture, jar):
    rid = 1512880877
    run = dict(repository={'id': rid}, head_repository={'id': rid}, head_branch='main',
               actor={'id': auto.OWNER}, triggering_actor={'id': auto.OWNER}, head_sha=auto.GATE,
               status='completed', conclusion='success', workflow_id=469705680, run_attempt=1,
               path='.github/workflows/automatic.yml', event='workflow_dispatch')
    policy = (rid, auto.GATE, 469705680, auto.WORKFLOW, 'workflow_dispatch')
    auto.check_run(run, *policy)
    for k, v in [('repository', {'id': 1}), ('head_sha', 'a'*40), ('actor', {'id': 1}),
                 ('head_branch', 'dev'), ('run_attempt', 2), ('conclusion', 'failure'),
                 ('triggering_actor', {'id': 2}), ('path', 'untrusted'), ('event', 'push')]:
        deny(auto.check_run, dict(run, **{k:v}), *policy)
    print('PASS owner, repository, revision, workflow, status, branch and rerun policy')
    staged = home/'independent'
    shutil.copytree(fixture, staged)
    manifest = staged/'AndroidManifest.xml'
    manifest.write_text(manifest.read_text().replace('versionCode="97"', 'versionCode="98"')
                        .replace('versionName="0.9.65"', 'versionName="0.9.66"'))
    z = home/'test.zip'
    with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED) as out:
        for name in auto.FILES:
            out.write(staged/name, name)
    data = z.read_bytes()
    job = dict(run=123, mode='candidate', source='4'*40, code=98, version='0.9.66',
               artifact=1, archive=signer.HASH(data), tree=auto.tree_hash(staged))
    prev = dict(run=0, patch=65, code=97, gate=auto.GATE, since=0, status='ready')
    for bad in [dict(job, mode='verify'), dict(job, code=97), dict(job, version='0.9.65')]:
        deny(auto.allowed, bad, 97, prev)
    deny(auto.allowed, job, 98, prev)
    deny(auto.unpack, data+b'x', home/'x', job['archive'])
    with zipfile.ZipFile(z, 'a') as out:
        out.writestr('../unexpected', b'x')
    deny(auto.unpack, z.read_bytes(), home/'x', signer.HASH(z.read_bytes()))
    dest = home/'check'
    dest.mkdir()
    with mock.patch.object(auto, 'github', return_value=data):
        src = auto.stage(job, dest)
    assert auto.tree_hash(src) == job['tree']
    (src/'assets/posts.js').write_bytes(b'changed')
    deny(auto.produce, home, job, 97, prev, src, jar, dest, {})
    assert not (home/'state.json').exists()
    print('PASS no test promotion, rollback, forged archive, unsafe path or input tampering')
    # Exercise the timed polling path with isolated data and a disposable identity.
    root = home/'station'
    root.mkdir()
    os.environ['NT_AUTO_HOME'] = str(root)
    os.environ['NT_97_LAB'] = str(home/'empty')
    m = disposable()
    signer.check(m)
    assert not (home/'empty').exists()
    auto.checkpoint(root, prev)
    shutil.copytree(staged, root/'inbox/123')
    latest = dict(id=123, head_sha=auto.GATE, display_title='nt-auto candidate example',
                  created_at=dt.datetime.now(dt.timezone.utc).isoformat())
    def fake_api(repo, path):
        if path == '/branches/main':
            return {'commit': {'sha': job['source']}}
        return {'workflow_runs': [latest]}
    with mock.patch.object(auto, 'api', side_effect=fake_api), \
            mock.patch.object(auto, 'fetch_ticket', return_value=job) as ticket, \
            mock.patch.object(auto, 'content', return_value=b'{"code":97}'), \
            mock.patch.object(auto.enroll, 'restored', return_value=m), \
            mock.patch.object(auto, 'baseline') as anchor:
        auto.station('once', jar)
        auto.station('once', jar)
        anchor.assert_called_once()
        ticket.assert_called_once()
    state = json.loads((root/'state.json').read_bytes())
    assert state['status'] == 'done' and state['run'] == 123
    deny(auto.allowed, job, 97, state)
    out = root/'candidate-98'
    assert {p.name for p in out.iterdir()} == {'large.json','large.bin'}
    meta = json.loads((out/'large.json').read_bytes())
    payload = signer.recover(meta, (out/'large.bin').read_bytes(), m['update.bin'])
    assert meta['digest'] == state['digest']
    apk = home/'check.apk'
    apk.write_bytes(payload)
    signer.inspect(apk, m, 98, '0.9.66')
    assert not list(root.rglob('*.apk'))
    auto.checkpoint(root, dict(state, status='reserved'))
    deny(auto.station, 'once', jar)
    print('PASS disposable candidate, encrypted-only output, one claim across polls, fail closed on interrupted signing')


if __name__ == '__main__':
    os.umask(0o077)
    with tempfile.TemporaryDirectory() as tmp:
        test(Path(tmp), Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve())
