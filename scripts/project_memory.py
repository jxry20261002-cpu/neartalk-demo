"""Render a read-only summary of two published refs. Never execute service code."""
import json
import re
import subprocess
import xml.etree.ElementTree as ET

REPO = 'jxry20261002-cpu/neartalk-demo'
URL = 'https://github.com/' + REPO
ANDROID = '{http://schemas.android.com/apk/res/android}'
MODULES = [
    ('development/candidate117/', '国内版 0.9.81'),
    ('development/candidate115/', '国内版 0.9.80'),
    ('development/candidate113/', '国内版 0.9.79'),
    ('development/candidate111/', '国内版 0.9.78'),
    ('development/preview/radar/', '雷达'),
    ('development/preview/multi/', '升级组件'),
    ('development/preview/ops/', '运营界面'),
    ('development/preview/campus/', '发现'),
    ('development/design/', '视觉验证'),
    ('development/preview/full/tests/', '交互测试'),
    ('development/preview/full/', '完整客户端'),
    ('development/app/', '界面资源'),
    ('development/LAUNCH_CHECKLIST.md', '内测验收'),
    ('development/', '开发验证'),
    ('lab/large.', '更新包'), ('lab/', '内测服务'),
    ('.github/', '自动化'), ('scripts/', '工具'),
    ('docs/', '文档'), ('PROJECT_MEMORY.md', '项目记忆'),
    ('AGENTS.md', '协作约定'), ('DESIGN.md', '设计规范'),
]


def git(*args):
    return subprocess.check_output(['git', *args], text=True).strip()


def api(path):
    return json.loads(subprocess.check_output(['gh', 'api', 'repos/' + REPO + '/' + path]))


def version(xml, metadata):
    root = ET.fromstring(xml)
    name = root.attrib[ANDROID + 'versionName']
    code = root.attrib[ANDROID + 'versionCode']
    package = root.attrib['package']
    lab = json.loads(metadata)['code']
    if not (re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+', name)
            and re.fullmatch('[1-9][0-9]*', code)
            and re.fullmatch('[a-zA-Z][a-zA-Z0-9_.]+', package)
            and type(lab) is int and lab > 0):
        raise ValueError('Invalid public version metadata')
    state = '一致' if int(code) == lab else '不一致，需核对两端发布进度'
    return f'客户端 **{name}**（{code}），包名 `{package}`。内测发布记录版本码 **{lab}**。两端版本码{state}。'


def evidence(workflow, branch, sha):
    data = api(f'actions/workflows/{workflow}.yml/runs?branch={branch}&head_sha={sha}&per_page=30')
    for run in data['workflow_runs']:
        if (run['head_sha'] != sha or run['head_branch'] != branch
                or run['event'] not in ('push', 'workflow_dispatch', 'schedule')):
            continue
        rid = int(run['id'])
        result = run['conclusion']
        if workflow == 'ntlab03' and result == 'success':
            jobs = api(f'actions/runs/{rid}/jobs')['jobs']
            result = next((j['conclusion'] for j in jobs if j['name'] == 'deploy'), 'unknown')
        label = {None: '进行中', 'success': '通过', 'failure': '失败', 'cancelled': '取消',
                 'skipped': '已跳过', 'timed_out': '超时'}.get(result, '待核对')
        return f'[{label}]({URL}/actions/runs/{rid})'
    return '此提交暂无记录'


def rows(head):
    for sha in git('rev-list', '--first-parent', '--max-count=8', head).splitlines():
        # Avoid copying titles, arbitrary filenames, release notes or logs to the page.
        files = git('diff-tree', '-m', '--no-commit-id', '--name-only', '-r', sha).splitlines()
        tags = {next((label for prefix, label in MODULES if f.startswith(prefix)), '其他') for f in files}
        day = git('show', '-s', '--format=%cs', sha)
        yield f'| {day} | [`{sha[:8]}`]({URL}/commit/{sha}) | {"、".join(sorted(tags)) or "查看提交"} |'


def released_manifest(paths):
    # Only a committed client release record counts. Drafts have no update.json.
    codes = [int(m[1]) for path in paths.splitlines()
             if (m := re.fullmatch(r'development/candidate([1-9][0-9]*)/update[.]json', path))]
    if not codes:
        raise ValueError('No Android release record')
    return f'development/candidate{max(codes)}/stage/AndroidManifest.xml'


def render():
    main, lab = git('rev-parse', 'HEAD'), git('rev-parse', 'refs/remotes/origin/ntlab03')
    published = git('show', lab + ':lab/published.json')
    cached = git('show', lab + ':lab/large.json')
    manifest = released_manifest(git('ls-tree', '-r', '--name-only', main, 'development'))
    info = version(git('show', main + ':' + manifest), published)
    if json.loads(cached) != json.loads(published):
        info += ' **仓库密文配套清单与发布记录不同，巡检不能通过，禁止部署。**'
    else:
        info += ' 仓库密文配套清单与发布记录一致，实际文件以自动巡检为准。'
    out = ['# NearTalk · 开发进度', '',
           f'[项目记忆]({URL}/blob/main/PROJECT_MEMORY.md) · [版本验收]({URL}/blob/main/development/LAUNCH_CHECKLIST.md) · [刷新记录]({URL}/actions/workflows/project-memory.yml)', '',
           info, '', '以下结果只对应表中提交。部署成功不能证明手机已安装或真机已验收。', '',
           '| 分支 | 最新提交 | 隔离开发验证 | 内测部署任务 |', '|---|---|---|---|']
    for branch, sha in [('main', main), ('ntlab03', lab)]:
        checks = evidence('neartalk-dev', branch, sha)
        deploy = evidence('ntlab03', branch, sha) if branch == 'ntlab03' else '不适用'
        out.append(f'| {branch} | [`{sha[:8]}`]({URL}/commit/{sha}) | {checks} | {deploy} |')
    for branch, sha in [('main', main), ('ntlab03', lab)]:
        out.extend(['', f'## {branch} 最近变更', '', '| 提交日期 | 代码差异 | 涉及范围 |', '|---|---|---|', *rows(sha)])
    return '\n'.join(out) + '\n'


if __name__ == '__main__':
    print(render(), end='')
