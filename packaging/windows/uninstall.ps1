# Safely uninstalls Aperto from Windows 11 (ARM64 or x64).
param(
  [string]$InstallDir = "$env:LOCALAPPDATA\Programs\Aperto",
  [switch]$PurgeConfig,
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$daemonExe = Join-Path $InstallDir "aperto-daemon.exe"

if (Test-Path $daemonExe) {
  $uninstallArgs = @("uninstall", "--restore-hosts")
  if ($PurgeConfig) { $uninstallArgs += "--purge-config" }
  if ($DryRun) { $uninstallArgs += "--dry-run" }
  & $daemonExe @uninstallArgs
  if ($LASTEXITCODE -ne 0) {
    throw "Uninstall aborted because an active Commitment Lock is protecting this installation. Obtain a valid Ed25519 release token from your trusted contact first."
  }
}

if ($DryRun) {
  Write-Host "[DryRun] Would stop processes, remove scheduled task 'ApertoDaemon', shortcuts, and $InstallDir"
  exit 0
}

Get-Process -Name "aperto-desktop","aperto-daemon" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName "ApertoDaemon" -Confirm:$false -ErrorAction SilentlyContinue

$startMenu = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\Aperto.lnk"
$desktopLink = Join-Path ([Environment]::GetFolderPath("Desktop")) "Aperto.lnk"
if (Test-Path $startMenu) { Remove-Item $startMenu -Force }
if (Test-Path $desktopLink) { Remove-Item $desktopLink -Force }

if (Test-Path $InstallDir) {
  Remove-Item -Recurse -Force $InstallDir -ErrorAction SilentlyContinue
}

Write-Host "Aperto uninstalled cleanly."
