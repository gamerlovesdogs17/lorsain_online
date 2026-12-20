param(
  [ValidateSet("start", "stop", "check", "setup", "commit")]
  [string]$Action = "start",
  [string]$Profile = "terena",
  [switch]$NoOpenBrowser,
  [switch]$InstallDependencies,
  [switch]$InstallBrowser
)
$ErrorActionPreference = "Stop"
$repository = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot "../.."))
$entry = Join-Path $repository "scripts/dev/lorsain-local.mjs"
$arguments = @($entry, $Action, "--profile", $Profile)
if ($NoOpenBrowser) { $arguments += "--no-open-browser" }
if ($InstallDependencies) { $arguments += "--install-dependencies" }
if ($InstallBrowser) { $arguments += "--install-browser" }
& node @arguments
exit $LASTEXITCODE
