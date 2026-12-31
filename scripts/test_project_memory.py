import unittest
from unittest.mock import patch
import project_memory as memory


class MemoryTests(unittest.TestCase):
    xml = ('<manifest xmlns:android="http://schemas.android.com/apk/res/android" '
           'package="app.sample" android:versionCode="88" android:versionName="0.9.56"/>')

    def test_current_release_excludes_drafts(self):
        paths = ('development/candidate113/update.json\n'
                 'development/candidate115/update.json\n'
                 'development/candidate99/update.json\n'
                 'development/candidate117/stage/AndroidManifest.xml\n'
                 'development/candidate119/api/update.json')
        self.assertEqual(memory.released_manifest(paths),
                         'development/candidate115/stage/AndroidManifest.xml')
        with self.assertRaises(ValueError):
            memory.released_manifest('development/candidate117/stage/AndroidManifest.xml')

    def test_version(self):
        self.assertIn('不一致', memory.version(self.xml, '{"code":87}'))
        self.assertIn('版本码一致', memory.version(self.xml, '{"code":88}'))
        for bad in ['{"code":true}', '{"code":"hidden"}']:
            with self.assertRaises(ValueError):
                memory.version(self.xml, bad)

    @patch('project_memory.rows', return_value=[])
    @patch('project_memory.evidence', return_value='fixture')
    @patch('project_memory.git')
    def test_release_and_cached_package_are_distinct(self, git, evidence, rows):
        for cached, warning in [('{"code":87}', True), ('{"code":88}', False)]:
            git.side_effect = ['a'*40, 'b'*40, '{"code":88}', cached, 'development/candidate88/update.json', self.xml]
            report = memory.render()
            self.assertIn('版本码一致', report)
            self.assertEqual('禁止部署' in report, warning)

    @patch('project_memory.api')
    def test_evidence(self, api):
        run = dict(head_sha='abc', head_branch='ntlab03', id=42, event='push', conclusion='success')
        data = {'workflow_runs': [run]}
        api.return_value = data
        self.assertIn('暂无', memory.evidence('neartalk-dev', 'main', 'abc'))
        self.assertIn('暂无', memory.evidence('ntlab03', 'ntlab03', 'def'))
        api.side_effect = [data, {'jobs': [{'name': 'deploy', 'conclusion': 'skipped'}]}]
        self.assertIn('已跳过', memory.evidence('ntlab03', 'ntlab03', 'abc'))

    @patch('project_memory.git')
    def test_no_filename_leak(self, git):
        git.side_effect = ['01234567', 'lab/PRIVATE.txt\nunknown/PRIVATE.txt', '2026-01-01']
        row, = memory.rows('main')
        self.assertIn('内测服务', row)
        self.assertNotIn('PRIVATE', row)


if __name__ == '__main__':
    unittest.main()
