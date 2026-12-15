param(
  [ValidateSet("start", "stop", "check", "setup", "commit")]
  [string]$Action = "start",
  [string]$Profile = "qa",
  [switch]$OpenBrowser,
  [switch]$InstallDependencies,
  [switch]$InstallBrowser
)
$ErrorActionPreference = "Stop"
$repository = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot "../.."))
$entry = Join-Path $repository "scripts/dev/lorsain-local.mjs"
$arguments = @($entry, $Action, "--profile", $Profile)
if ($OpenBrowser) { $arguments += "--open-browser" }
if ($InstallDependencies) { $arguments += "--install-dependencies" }
if ($InstallBrowser) { $arguments += "--install-browser" }
& node @arguments
exit $LASTEXITCODE
