# Registers Aperto daemon to run automatically at logon on Windows 11 (ARM64 or x64).
param(
  [string]$BinaryPath = "$PSScriptRoot\..\..\target\release\aperto-daemon.exe",
  [int]$Port = 47321
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path $BinaryPath)) {
  throw "aperto-daemon binary not found at $BinaryPath. Build with 'cargo build --release --package aperto-daemon' first."
}

$resolved = (Resolve-Path $BinaryPath).Path
$action = New-ScheduledTaskAction -Execute $resolved -Argument "serve --port $Port"
$trigger = New-ScheduledTaskTrigger -AtLogOn
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName "ApertoDaemon" -Action $action -Trigger $trigger -Settings $settings -Description "Aperto local-first distraction enforcement daemon" -Force
Write-Host "Registered scheduled task 'ApertoDaemon' pointing to $resolved (port $Port)."
