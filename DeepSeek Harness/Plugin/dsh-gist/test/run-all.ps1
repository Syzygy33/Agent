# Run every suite. The YAML fallback resolves `yaml` from a real profile, so the
# profile's node_modules is linked into each scratch profile.
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$node = 'D:\Program Files\Nodejs\node.exe'
$modules = Join-Path $env:DSH_HOME 'profiles\desktop\node_modules'
if (-not (Test-Path $modules)) { throw "profile node_modules not found: $modules" }
$env:GSYNC_TEST_MODULES = $modules

$failed = @()
foreach ($suite in @('smoke', 'transport', 'restore', 'connectivity', 'client', 'feedback', 'layout-stability', 'no-flash', 'pixel-stability')) {
  Write-Host "`n=== $suite ==="
  & $node (Join-Path $here "test\$suite.mjs")
  if ($LASTEXITCODE -ne 0) { $failed += $suite }
}

if ($failed.Count -gt 0) {
  Write-Host "`nFAILED: $($failed -join ', ')" -ForegroundColor Red
  exit 1
}
Write-Host "`nAll suites passed." -ForegroundColor Green
