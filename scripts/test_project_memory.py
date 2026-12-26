import unittest
from unittest.mock import patch
import project_memory as memory


class MemoryTests(unittest.TestCase):
    xml = ('<manifest xmlns:android="http://schemas.android.com/apk/res/android" '
           'package="app.sample" android:versionCode="88" android:versionName="0.9.56"/>')

    def test_version(self):
        self.assertIn('不一致', memory.version(self.xml, '{"code":87}'))
        self.assertIn('版本码一致', memory.version(self.xml, '{"code":88}'))
        for bad in ['{"code":true}', '{"code":"hidden"}']:
            with self.assertRaises(ValueError):
                memory.version(self.xml, bad)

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
