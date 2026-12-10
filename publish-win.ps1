# Build (and optionally publish) MiaOfficeManager for Windows (x64 + arm64) from a blank checkout.
# Usage: .\publish-win.ps1 [-Publish] [-AllowUnsigned] [-NoBump]
# First platform to publish bumps minor. Second platform: -Publish -NoBump
[CmdletBinding()]
param(
  [switch]$Publish,
  [switch]$AllowUnsigned,
  [switch]$NoBump
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

if ($env:OS -ne 'Windows_NT') {
  Write-Error 'publish-win.ps1 must run on Windows.'
}

function Require-Command([string]$Name, [string]$Hint) {
  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    throw "Missing '$Name'. $Hint"
  }
}

Require-Command git 'Install Git for Windows: https://git-scm.com/download/win'
Require-Command node 'Install Node.js 20+ from https://nodejs.org/ and re-run.'

$nodeMajor = [int](node -p "process.versions.node.split('.')[0]")
if ($nodeMajor -lt 20) {
  throw "Node.js 20+ required (found $(node -v))."
}

Require-Command corepack 'corepack is required to activate pnpm (ships with Node 20+).'
corepack enable | Out-Null
corepack prepare pnpm@11.5.2 --activate

Require-Command python 'Python 3.11+ required for node-gyp. Install from https://www.python.org/downloads/'
python -m pip install --user --upgrade setuptools | Out-Null

# node-pty needs a Visual C++ toolchain (Visual Studio Build Tools).
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
if (-not (Test-Path $vswhere)) {
  throw "Visual Studio Build Tools with the Desktop C++ workload are required for node-pty. See https://github.com/microsoft/node-pty#dependencies"
}

Write-Host 'Installing dependencies…'
pnpm install --frozen-lockfile

$argsList = @('win')
if ($Publish) { $argsList += '--publish' }
if ($AllowUnsigned) { $argsList += '--allow-unsigned' }
if ($NoBump) { $argsList += '--no-bump' }

if ($Publish) {
  Require-Command gh 'Install GitHub CLI: https://cli.github.com/'
}

node (Join-Path $Root 'tools\local-release.cjs') @argsList
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
