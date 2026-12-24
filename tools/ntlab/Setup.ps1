# Windows PowerShell 5.1, current user only
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$repo = 'jxry20261002-cpu/neartalk-demo'
$envPath = "repos/$repo/environments/ntlab03"
$ip = (Read-Host 'ECS IPv4').Trim()
if ($ip -notmatch '^([0-9]{1,3}\.){3}[0-9]{1,3}$' -or -not ($ip -as [ipaddress])) {throw 'Invalid IPv4'}
$key = "$HOME\.ssh\neartalk_deploy"
function Confirm-Exit([string]$task) {
  if ($LASTEXITCODE -ne 0) { throw "$task failed. Stop here." }
}
if (!(Get-Command gh.exe -ErrorAction SilentlyContinue)) {
  Write-Host 'Install GitHub CLI with: winget install --id GitHub.cli -e'
  throw 'After installation, reopen this setup.'
}
if (!(Test-Path -LiteralPath $key)) {throw 'Missing Windows neartalk_deploy key'}
$found = @(ssh-keygen.exe -F $ip -f "$HOME\.ssh\known_hosts" | Where-Object { $_ -match ' ssh-ed25519 ' })
if ($found.Count -ne 1) {throw 'Expected one verified ED25519 host key in known_hosts'}
$known = $ip + ' ssh-ed25519 ' + ($found[0] -split ' ')[2]
$ErrorActionPreference = "Continue"
gh.exe auth status --hostname github.com > $null
$loginCode = $LASTEXITCODE
$ErrorActionPreference = "Stop"
if ($loginCode -ne 0) {
  gh.exe auth login --hostname github.com --web --git-protocol https --skip-ssh-key
  Confirm-Exit 'GitHub login'
}
gh.exe api user --jq .login
Confirm-Exit 'GitHub account'
$admin = gh.exe api "repos/$repo" --jq .permissions.admin
if ($admin -ne 'true') {throw 'Sign in with the repository owner account.'}
$existing = gh.exe api "repos/$repo/environments" --jq '.environments[].name'
Confirm-Exit 'List environments'
if ($existing -notcontains 'ntlab03') {
  '{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}' | gh.exe api -X PUT $envPath --input - --silent
  Confirm-Exit 'Create environment'
}
$policy = gh.exe api $envPath --jq .deployment_branch_policy.custom_branch_policies
if ($policy -ne 'true') {throw 'Require custom branch policies on ntlab03'}
$rules = @(gh.exe api "$envPath/deployment-branch-policies" --paginate --jq '.branch_policies[] | [.type,.name] | @tsv')
Confirm-Exit 'Read branch policies'
if (!$rules.Count) {
  gh.exe api "$envPath/deployment-branch-policies" -X POST -f name=ntlab03 -f type=branch --silent
  Confirm-Exit 'Restrict ntlab03 environment'
} elseif ($rules.Count -ne 1 -or $rules[0] -ne "branch`tntlab03") {throw 'Unexpected environment rules'}
$names = @(gh.exe secret list --env ntlab03 --repo $repo --json name --jq '.[].name')
Confirm-Exit 'List environment secrets'
if ($names -contains 'NTLAB_KEY') {throw 'NTLAB_KEY exists. Do not overwrite.'}
$work = Join-Path "$HOME\.ssh" ('ntci-' + [guid]::NewGuid().ToString('N'))
New-Item -Path $work -ItemType Directory | Out-Null
try {
  $ci = Join-Path $work 'ci'
  ssh-keygen.exe -q -t ed25519 -C ntci03 -N '""' -f $ci
  Confirm-Exit 'Create temporary Actions-only key'
  $pub = (Get-Content -LiteralPath "$ci.pub" -Raw).Trim()
  if ($pub -notmatch '^ssh-ed25519 [A-Za-z0-9+/=]+ ntci03$') {throw 'Invalid generated public key'}
  $script = (Get-Content -LiteralPath .\init -Raw).Replace('__DEPLOY__',(Get-Content -LiteralPath .\deploy -Raw)).Replace('__PUB__',$pub).Replace('__IP__',$ip).Replace("`r",'')
  $setup = Join-Path $work 'ntci03.sh'
  [IO.File]::WriteAllText($setup,$script,[Text.Encoding]::ASCII)
  $hash = (Get-FileHash -LiteralPath $setup -Algorithm SHA256).Hash.ToLowerInvariant()
  scp.exe -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes -i $key $setup "ntdeploy@${ip}:ntci03.sh"
  Confirm-Exit 'Upload public setup file'
  $ip | gh.exe secret set NTLAB_HOST --repo $repo --env ntlab03
  Confirm-Exit 'Set test host'
  $known | gh.exe secret set NTLAB_KNOWN --repo $repo --env ntlab03
  Confirm-Exit 'Pin host key'
  gh.exe variable set NTLAB_ENABLED --repo $repo --body yes
  Confirm-Exit 'Enable test branch'
  $command = "install -m 600 /home/ntdeploy/ntci03.sh /root/ntci03.sh && echo '$hash  /root/ntci03.sh' | sha256sum -c - && bash /root/ntci03.sh"
  [IO.File]::WriteAllText((Join-Path $PSScriptRoot 'Workbench.txt'),$command)
  Get-Content -LiteralPath $ci | gh.exe secret set NTLAB_KEY --repo $repo --env ntlab03
  Confirm-Exit 'Store dedicated Actions key'
  Write-Host 'SETUP_OK - Run the command in Workbench.txt in your ECS root terminal.'
} finally {
  Remove-Item -LiteralPath $work -Force -Recurse
}
