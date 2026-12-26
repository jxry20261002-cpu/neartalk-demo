"""Optional protected signing. Not invoked by station.py or by public CI."""
import base64, json, os, subprocess, sys, tempfile
from pathlib import Path
import station as s

REPO = 'jxry20261002-cpu/neartalk-signing'
ENV = 'android-signing'
ROOT = Path(__file__).resolve().parent
PREFIX = 'NT92_'
PARTS = 16
def b64(data):
    return base64.b64encode(data).decode('ascii')
def decoded(value):
    return base64.b64decode(value,validate=True)
def wrap(data, output_key):
    # The original backup key never leaves the offline station.
    key = os.urandom(32)
    body = b64(s.protect(key,data,b'private-ci-92'))
    size = (len(body)+PARTS-1)//PARTS
    s.ensure(size<=44000 and len(output_key)==32,'Unexpected input size')
    values = {PREFIX+str(i):body[i*size:(i+1)*size] for i in range(PARTS)}
    values[PREFIX+'OUTPUT'] = b64(output_key)
    values[PREFIX+'KEY'] = b64(key)
    return values
def unwrap(values):
    body = decoded(''.join(values[PREFIX+str(i)] for i in range(PARTS)))
    return s.recover(decoded(values[PREFIX+'KEY']),body,b'private-ci-92')
def api(path):
    return json.loads(s.command(['gh','api','--hostname','github.com','repos/'+REPO+path]))
def guarded():
    repo=api('')
    s.ensure(repo['full_name']==REPO and repo['visibility']=='private' and not repo['fork']
             and repo['permissions']['admin'] and repo['default_branch']=='main','Private target required')
    branch=api('/branches/main')
    s.ensure(branch['protected'],'Protect main before activation')
    env=api('/environments/'+ENV)
    policy=env['deployment_branch_policy'] or {}
    s.ensure(env.get('can_admins_bypass') is False and policy.get('custom_branch_policies')
             and any(r['type']=='required_reviewers' and r.get('reviewers') for r in env['protection_rules']),
             'Require manual review and disallow bypass')
    allowed=api('/environments/'+ENV+'/deployment-branch-policies')
    s.ensure(allowed['total_count']==1 and [(p['name'],p.get('type')) for p in allowed['branch_policies']]==[('main','branch')],'Restrict to main only')
    tree=api('/git/trees/'+branch['commit']['sha']+'?recursive=1')
    expected={'station.py':'station.py','private_ci.py':'private_ci.py',
              '.github/workflows/sign.yml':'private-signing.yml.example'}
    paths={p['path'] for p in tree['tree'] if p['type']!='tree'}
    s.ensure(not tree['truncated'] and paths==set(expected),'Signing repository must contain exactly the reviewed files')
    for remote,local in expected.items():
        file=api('/contents/'+remote+'?ref='+branch['commit']['sha'])
        s.ensure(file['type']=='file' and base64.b64decode(file['content'])==(ROOT/local).read_bytes(),'Reviewed source mismatch')
    return branch['commit']['sha']
def provision():
    s.ensure(os.getenv('GITHUB_ACTIONS')!='true','Provision only from original workstation')
    tip=guarded()
    s.ensure(os.environ['NT_APPROVED_COMMIT']==tip,'Review the private signing commit first')
    endpoint='/environments/'+ENV+'/secrets'
    s.ensure(api(endpoint)['total_count']==0,'Use an empty dedicated signing environment')
    data=s.load_backup()
    key=os.urandom(32)
    s.write(s.safe(os.environ['NT_RESULT_KEY']),key)
    values=wrap(data,key)
    # Write the decryption key last. No usable partial set.
    for name,value in values.items():
        if name==PREFIX+'KEY':
            s.ensure(guarded()==tip,'Signing controls changed')
        subprocess.run(['gh','secret','set',name,'--repo','github.com/'+REPO,'--env',ENV],
                       input=value.encode(),check=True,capture_output=True)
    s.ensure({x['name'] for x in api(endpoint)['secrets']}==set(values),'Incomplete provisioning')
    print('Provisioned private environment. No workflow dispatched.')
def hosted():
    s.ensure(os.getenv('GITHUB_REPOSITORY')==REPO and os.getenv('GITHUB_REF')=='refs/heads/main'
             and os.getenv('GITHUB_EVENT_NAME')=='workflow_dispatch' and os.getenv('GITHUB_ACTIONS')=='true'
             and os.getenv('NT_VISIBILITY')=='private','Manual private main only')
    values={k:os.environ.pop(k) for k in list(os.environ) if k.startswith(PREFIX)}
    data=unwrap(values)
    target=Path(os.environ['RUNNER_TEMP'])/'result.ntsealed'
    with tempfile.TemporaryDirectory(dir=target.parent) as d:
        out=Path(d)/'out'
        s.finish(data,s.safe(out))
        result=s.pack({n:(out/n).read_bytes() for n in s.OUTPUTS})
        s.write(target,s.protect(decoded(values[PREFIX+'OUTPUT']),result,b'output-92'))
def result():
    blob=s.recover(s.read('NT_RESULT_KEY'),s.read('NT_SEALED'),b'output-92')
    files=s.unpack(blob,s.OUTPUTS)
    s.ensure(sorted(files['SHA256SUMS'].decode().splitlines())==
             sorted(f'{s.digest(b)}  {n}' for n,b in files.items() if n!='SHA256SUMS'),'Invalid manifest')
    out=s.safe(os.environ['NT_OUTPUT'])
    out.mkdir(mode=0o700)
    for n,b in files.items():
        s.write(out/n,b)
    s.command([s.sdk()/'apksigner','verify',out/'NearTalk-0.9.60-92.apk'])
    print('Verified private output. No distribution.')
if __name__=='__main__':
    os.umask(0o077)
    try:
        {'provision':provision,'hosted':hosted,'result':result}[sys.argv[1]]()
    except Exception as exc:
        raise SystemExit('Stopped: '+type(exc).__name__+'. Check environment and partial provisioning before retry.') from None
