"""Pull requests from the fixed private workflow. No web listener, upload or release."""
import argparse
import base64
import datetime
import fcntl
import hashlib
import io
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile
import time
import zipfile
import enroll
from signer import HASH, JAR, baseline, build, candidate, require

OWNER = 368853598
PUBLIC = 'jxry20261002-cpu/neartalk-demo'
PRIVATE = 'jxry20261002-cpu/neartalk-signing'
GATE = 'e3748a20fb931795b3941f4864d142a72a9b5dde'
FIXTURE = '4c12c9c220361704b3b014cc8d0725bcc6e37840'
CI_HASH = '1c7db73abdddd65f04546bdfddc5949998a241248630919148016d497b0b88ab'
WORKFLOW = 'automatic.yml'
FILES = frozenset("""
AndroidManifest.xml assets/Apache-2.0.txt assets/NOTICE.txt assets/full.css
assets/full.js assets/index.html assets/nine.css assets/nine.js assets/posts.js
res/drawable/bubble.xml res/drawable/ic_notify.xml res/drawable/icon.xml
res/values/colors.xml res/values/styles.xml src/BlockUpdate.java src/DraftVault.java
src/Main.java src/NoticeState.java src/UpdateBridge.java src/UpdateFileProvider.java
""".split())
LIMIT = 8 * 1024 * 1024


def github(*args):
    env = {k: v for k, v in os.environ.items() if not k.startswith('NT_')}
    env.update(GH_HOST='github.com', GH_PROMPT_DISABLED='1')
    return subprocess.run(['gh', *args], capture_output=True, check=True, timeout=50,
                          stdin=subprocess.DEVNULL, env=env).stdout


def api(repo, path=''):
    return json.loads(github('api', '--hostname', 'github.com', 'repos/'+repo+path))


def content(repo, path, ref):
    data = api(repo, '/contents/'+path+'?ref='+ref)
    require(data['type'] == 'file' and data['encoding'] == 'base64', 'Expected file')
    return base64.b64decode(data['content'])


def repo_head(repo, rid, private):
    meta = api(repo)
    require(meta['id'] == rid and meta['owner']['id'] == OWNER and meta['full_name'] == repo
            and meta['private'] is private and not meta['fork'] and meta['default_branch'] == 'main',
            'Wrong repository')
    return api(repo, '/branches/main')['commit']['sha']


def check_run(run, rid, sha, workflow, path, event):
    require(run['repository']['id'] == run['head_repository']['id'] == rid and
            run['actor']['id'] == run['triggering_actor']['id'] == OWNER and
            run['event'] == event and run['head_branch'] == 'main' and run['head_sha'] == sha and
            run['workflow_id'] == workflow and run['path'] == '.github/workflows/'+path and
            run['status'] == 'completed' and run['conclusion'] == 'success' and run['run_attempt'] == 1,
            'Unexpected or unsuccessful run')


def check_job(repo, number, name):
    jobs = api(repo, f'/actions/runs/{number}/jobs')['jobs']
    require([j['conclusion'] for j in jobs if j['name'] == name] == ['success'], 'Required job missing')


def verify_source(source, ci, mode):
    require(re.fullmatch('[0-9a-f]{40}', source) and 0 < ci < 10**19, 'Invalid request')
    head = repo_head(PUBLIC, 1505308447, False)
    require((mode == 'verify' and source == FIXTURE) or
            (mode == 'candidate' and source == head), 'Not the selected revision')
    run = api(PUBLIC, f'/actions/runs/{ci}')
    check_run(run, 1505308447, source, 467903225, 'neartalk-dev.yml', 'push')
    check_job(PUBLIC, ci, 'verify')
    require(HASH(content(PUBLIC, '.github/workflows/neartalk-dev.yml', source)) == CI_HASH,
            'Unreviewed CI workflow')


def fetch_ticket(number, mode, since=0):
    require(0 < number < 10**19 and mode in ('verify', 'candidate'), 'Invalid run')
    require(repo_head(PRIVATE, 1512880877, True) == GATE, 'Unexpected private revision')
    run = api(PRIVATE, f'/actions/runs/{number}')
    check_run(run, 1512880877, GATE, 469705680, WORKFLOW, 'workflow_dispatch')
    check_job(PRIVATE, number, 'stage')
    issued = datetime.datetime.fromisoformat(run['created_at'].replace('Z', '+00:00')).timestamp()
    require(run['id'] == number and issued > since and -60 <= time.time()-issued <= 3600, 'Stale task')
    title = re.fullmatch(r'nt-auto (verify|candidate) ([0-9a-f]{40}) ([1-9][0-9]{0,18}) ([1-9][0-9]{1,8}) (0\.9\.[1-9][0-9]{0,6})',
                         run['display_title'])
    require(title and title[1] == mode, 'Request purpose')
    _, source, ci, code, version = title.groups()
    code = int(code)
    require((code, version) == (97, '0.9.65') if mode == 'verify' else
            code > 97 and int(version.split('.')[-1]) > 65, 'Version')
    verify_source(source, int(ci), mode)
    found = api(PRIVATE, f'/actions/runs/{number}/artifacts')
    require(found['total_count'] == 1, 'Expected one input')
    a, = found['artifacts']
    require(not a['expired'] and a['workflow_run']['id'] == number and
            a['workflow_run']['head_sha'] == GATE and 0 < a['size_in_bytes'] <= LIMIT and
            re.fullmatch('staged-[a-f0-9]{64}', a['name']) and
            re.fullmatch('sha256:[a-f0-9]{64}', a['digest']), 'Input metadata')
    return dict(run=number, source=source, ci=int(ci), code=code, version=version,
                mode=mode, tree=a['name'][7:], archive=a['digest'][7:], artifact=int(a['id']))


def unpack(raw, dest, digest):
    require(len(raw) <= LIMIT and HASH(raw) == digest, 'Wrong archive')
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        entries = z.infolist()
        require(len(entries) == len(FILES) and {e.filename for e in entries} == FILES and
                sum(e.file_size for e in entries) <= LIMIT, 'Archive layout')
        for e in entries:
            require(stat.S_IFMT(e.external_attr >> 16) in (0, stat.S_IFREG), 'Unexpected file type')
            out = dest/e.filename
            out.parent.mkdir(parents=True, exist_ok=True)
            with out.open('xb') as f:
                f.write(z.read(e))


def tree_hash(root):
    files = list(root.rglob('*'))
    require(not root.is_symlink() and all(not f.is_symlink() and (f.is_file() or f.is_dir())
            for f in files), 'Unexpected file type')
    inputs = sorted(p for p in files if p.is_file())
    require({p.relative_to(root).as_posix() for p in inputs} == FILES and
            sum(p.stat().st_size for p in inputs) <= LIMIT, 'Input layout')
    h = hashlib.sha256()
    for p in inputs:
        h.update(p.relative_to(root).as_posix().encode()+bytes([0]))
        h.update(hashlib.sha256(p.read_bytes()).digest())
    return h.hexdigest()


def stage(job, root, offline=None):
    dest = root/'input'
    dest.mkdir()
    if offline:
        require(tree_hash(offline) == job['tree'], 'Independent input differs')
        for name in FILES:
            (dest/name).parent.mkdir(parents=True, exist_ok=True)
            (dest/name).write_bytes((offline/name).read_bytes())
    else:
        data = github('api', '--hostname', 'github.com',
                      f"repos/{PRIVATE}/actions/artifacts/{job['artifact']}/zip")
        unpack(data, dest, job['archive'])
    require(tree_hash(dest) == job['tree'], 'Input differs from staged source')
    return dest


def allowed(job, current, previous):
    require(job['mode'] == 'candidate' and job['code'] > max(97, current, previous['code'])
            and int(job['version'].split('.')[-1]) > previous['patch']
            and job['run'] != previous['run'], 'Not a fresh candidate')


def persist(path, data, exclusive=False):
    with path.open('xb' if exclusive else 'wb') as out:
        out.write(data)
        out.flush()
        os.fsync(out.fileno())


def checkpoint(home, data):
    path = home/'next.json'
    persist(path, json.dumps(data).encode())
    path.replace(home/'state.json')
    fd = os.open(home, os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def produce(home, job, current, previous, src, jar, work, material):
    allowed(job, current, previous)
    require(tree_hash(src) == job['tree'], 'Wrong input')
    # Reserve before signing. A crash must not silently re-sign the same version.
    checkpoint(home, dict(previous, code=job['code'], patch=int(job['version'].split('.')[-1]),
                          run=job['run'], source=job['source'], tree=job['tree'], status='reserved'))
    apk = build(src, jar, work, material, job['code'], job['version'])
    wire, manifest = candidate(apk, material['update.bin'], job['code'], 'NearTalk 内测 '+job['version'])
    part = home/('.pending-'+str(job['run']))
    part.mkdir()
    persist(part/'large.bin', wire, True)
    persist(part/'large.json', (json.dumps(manifest, ensure_ascii=False, separators=(',', ':'))+'\n').encode(), True)
    part.rename(home/('candidate-'+str(job['code'])))
    checkpoint(home, dict(json.loads((home/'state.json').read_bytes()), status='done', digest=manifest['digest']))
    print('PASS encrypted candidate', job['code'], 'no publication')


def has_git_metadata(folder):
    git = folder/'.git'
    # The Cloud sandbox puts empty read-only mount points at the writable roots.
    if folder in (Path('/tmp'), Path('/workspace')) and git.is_dir() and not git.is_symlink():
        if not git.stat().st_mode & 0o222 and not any(git.iterdir()):
            return False
    return git.exists() or git.is_symlink()


def station(action, jar):
    home = Path(os.environ['NT_AUTO_HOME'])
    require(not os.getenv('GITHUB_ACTIONS') and home.is_absolute() and home.resolve() == home
            and home.is_dir() and home.stat().st_uid == os.getuid() and not home.stat().st_mode & 0o077
            and not any(has_git_metadata(p) for p in (home, *home.parents)), 'Private non-Git directory required')
    with (home/'lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        state = home/'state.json'
        if action == 'init':
            require(not state.exists() and {p.name for p in home.iterdir()} == {'lock'}, 'Already initialized')
            require(repo_head(PRIVATE, 1512880877, True) == GATE, 'Review intake revision')
            require(HASH(jar.read_bytes()) == JAR, 'Dependency')
            require(Path(os.environ['NT_NEW_VAULT']).resolve().parent !=
                    Path(os.environ['NT_NEW_RECOVERY']).resolve().parent, 'Keep backups separate')
            with tempfile.TemporaryDirectory(dir=home) as d:
                baseline(Path(os.environ['NT_97_LAB']), enroll.restored(), Path(d))
            checkpoint(home, dict(gate=GATE, since=int(time.time()), code=97, patch=65, run=0, status='ready'))
            print('PASS original 97 identity, station ready')
            return
        previous = json.loads(state.read_bytes())
        require(previous['gate'] == GATE and previous['status'] in ('ready', 'done'), 'Review previous state')
        runs = api(PRIVATE, '/actions/workflows/automatic.yml/runs?event=workflow_dispatch&branch=main&status=success&per_page=20')
        latest = next((r for r in runs['workflow_runs'] if r['display_title'].startswith('nt-auto candidate ')
                       and r['head_sha'] == GATE), None)
        if not latest or latest['id'] == previous['run']:
            return
        issued = datetime.datetime.fromisoformat(latest['created_at'].replace('Z', '+00:00')).timestamp()
        if issued <= max(previous['since'], time.time()-3600):
            return
        job = fetch_ticket(latest['id'], 'candidate', previous['since'])
        with tempfile.TemporaryDirectory(dir=home) as d:
            work = Path(d)
            local = home/'inbox'/str(job['run'])
            src = stage(job, work, local if local.is_dir() else None)
            current = json.loads(content(PUBLIC, 'lab/large.json', 'ntlab03'))['code']
            allowed(job, current, previous)
            require(HASH(jar.read_bytes()) == JAR, 'Dependency')
            require(api(PUBLIC, '/branches/main')['commit']['sha'] == job['source'], 'Stale source')
            material = enroll.restored()
            baseline(Path(os.environ['NT_97_LAB']), material, work)
            produce(home, job, current, previous, src, jar, work, material)


def request(args):
    if args == ['verify']:
        mode, source, ci, code, version = 'verify', FIXTURE, '51987699345', '97', '0.9.65'
    else:
        require(len(args) == 5 and args[0] == 'candidate', 'candidate SHA CI CODE VERSION')
        mode, source, ci, code, version = args
        require(re.fullmatch('[1-9][0-9]{1,8}', code) and re.fullmatch(r'0\.9\.[1-9][0-9]{0,6}', version)
                and int(code) > max(97, json.loads(content(PUBLIC, 'lab/large.json', 'ntlab03'))['code'])
                and int(version.split('.')[-1]) > 65, 'Refuse rollback')
    require(repo_head(PRIVATE, 1512880877, True) == GATE, 'Review private revision')
    verify_source(source, int(ci), mode)
    github('workflow', 'run', WORKFLOW, '--repo', PRIVATE, '--ref', 'main',
           '-f', 'mode='+mode, '-f', 'source='+source, '-f', 'ci='+ci,
           '-f', 'code='+code, '-f', 'version='+version)
    print('Submitted', mode, code, source, 'no publication')


def main():
    os.umask(0o077)
    if sys.argv[1:2] == ['request']:
        request(sys.argv[2:])
        return
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=('verify', 'init', 'once'))
    parser.add_argument('--run', type=int)
    parser.add_argument('--input', type=Path)
    args = parser.parse_args()
    jar = Path(os.environ['NT_JAR']).resolve()
    if args.action != 'verify':
        require(args.run is None and args.input is None, 'Unexpected arguments')
        station(args.action, jar)
        return
    job = fetch_ticket(args.run, 'verify')
    with tempfile.TemporaryDirectory() as d:
        src = stage(job, Path(d), args.input)
        env = {k: os.environ[k] for k in ('ANDROID_HOME','JAVA_HOME','HOME','PATH','LANG') if k in os.environ}
        subprocess.run([sys.executable, '-B', Path(__file__).with_name('test_signer.py'), src, jar],
                       env=env, check=True, timeout=150)
    print('PASS verified test request', job['run'], 'no production signing or publication')


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        # Never log command lines, signed download URLs, material paths or compiler output.
        raise SystemExit('Auto-signing stopped: '+type(exc).__name__) from None
