import os, unittest
from unittest.mock import patch
import private_ci as c
from cryptography.exceptions import InvalidTag

class PrivateControls(unittest.TestCase):
    def test_wrap(self):
        data=os.urandom(474000)
        wrapped=c.wrap(data,os.urandom(32))
        self.assertEqual(c.unwrap(wrapped),data)
        self.assertLessEqual(max(map(len,wrapped.values())),44000)
        template=(c.ROOT/'private-signing.yml.example').read_text()
        for name in wrapped:
            self.assertIn('secrets.'+name+' ',template)
        with self.assertRaises(InvalidTag):
            c.unwrap({**wrapped,'NT92_KEY':c.b64(os.urandom(32))})
        with self.assertRaises(InvalidTag):
            c.unwrap({**wrapped,'NT92_3':wrapped['NT92_4']})
    def test_reject_unsafe_workflow(self):
        base=dict(GITHUB_REPOSITORY=c.REPO,GITHUB_REF='refs/heads/main',GITHUB_EVENT_NAME='workflow_dispatch',
                  GITHUB_ACTIONS='true',NT_VISIBILITY='private')
        for key,value in [('GITHUB_REPOSITORY','other'),('GITHUB_REF','refs/heads/test'),('GITHUB_EVENT_NAME','push'),('NT_VISIBILITY','public')]:
            with patch.dict(os.environ,{**base,key:value},clear=True),self.assertRaises(SystemExit):
                c.hosted()
    def test_guard(self):
        repo=dict(full_name=c.REPO,visibility='private',fork=False,permissions={'admin':True},default_branch='main')
        branch=dict(protected=True,commit={'sha':'reviewed'})
        policy=dict(can_admins_bypass=False,deployment_branch_policy={'custom_branch_policies':True},
                    protection_rules=[{'type':'required_reviewers','reviewers':['reviewer']}])
        for responses in [[dict(repo,visibility='public')],[repo,dict(branch,protected=False)],
                          [repo,branch,dict(policy,can_admins_bypass=True)],[repo,branch,dict(policy,protection_rules=[])],
                          [repo,branch,policy,{'total_count':0}]]:
            with patch.object(c,'api',side_effect=responses),self.assertRaises(SystemExit):
                c.guarded()
if __name__=='__main__':
    unittest.main(verbosity=2)
