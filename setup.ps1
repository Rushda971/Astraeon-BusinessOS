$ErrorActionPreference = 'Stop'
$ProjectRoot = $PSScriptRoot

function Invoke-ProjectNpm {
  param([Parameter(Mandatory = $true)][string[]]$Arguments)

  Write-Host "`n> npm $($Arguments -join ' ')" -ForegroundColor Cyan
  & npm @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "npm $($Arguments -join ' ') failed with exit code $LASTEXITCODE. Fix that step before continuing."
  }
}

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
  throw 'Node.js and npm are required. Install Node.js 20 or newer, then reopen PowerShell.'
}

$nodeVersionText = (& node -p 'process.versions.node' 2>$null)
if ($LASTEXITCODE -ne 0 -or [version]$nodeVersionText -lt [version]'20.0') {
  throw "Node.js 20 or newer is required. Detected: $nodeVersionText"
}

Set-Location -LiteralPath $ProjectRoot
Write-Host "Astraeon project root: $ProjectRoot" -ForegroundColor Green
Write-Host 'Close any running Astraeon dev servers before installing to prevent Windows EPERM file locks.' -ForegroundColor Yellow

Invoke-ProjectNpm -Arguments @('ci', '--prefix', $ProjectRoot)
Invoke-ProjectNpm -Arguments @('ci', '--prefix', (Join-Path $ProjectRoot 'server'))
Invoke-ProjectNpm -Arguments @('ci', '--prefix', (Join-Path $ProjectRoot 'client\app'))
Invoke-ProjectNpm -Arguments @('--prefix', $ProjectRoot, 'run', 'db:migrate')
Invoke-ProjectNpm -Arguments @('--prefix', $ProjectRoot, 'run', 'db:generate')

Write-Host "`nSetup completed. Start the app from $ProjectRoot with: npm run dev" -ForegroundColor Green
