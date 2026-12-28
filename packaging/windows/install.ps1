# Installs or upgrades Aperto on Windows 11 (ARM64 or x64).
param(
  [string]$SourceDir = $PSScriptRoot,
  [string]$InstallDir = "$env:LOCALAPPDATA\Programs\Aperto",
  [int]$DaemonPort = 47321,
  [switch]$NoShortcut,
  [switch]$NoAutoStart
)

$ErrorActionPreference = "Stop"

$daemonSrc = Join-Path $SourceDir "aperto-daemon.exe"
$desktopSrc = Join-Path $SourceDir "aperto-desktop.exe"

if (-not (Test-Path $daemonSrc)) {
  throw "aperto-daemon.exe not found in $SourceDir"
}

Write-Host "Installing Aperto to $InstallDir ..."
if (-not (Test-Path $InstallDir)) {
  New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
}

# Stop existing processes cleanly before upgrade
Get-Process -Name "aperto-desktop","aperto-daemon" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 300

# Backup previous version for rollback safety
$backupDir = "$InstallDir.bak"
if (Test-Path (Join-Path $InstallDir "aperto-daemon.exe")) {
  if (Test-Path $backupDir) { Remove-Item -Recurse -Force $backupDir }
  New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
  Copy-Item (Join-Path $InstallDir "*") $backupDir -Force -ErrorAction SilentlyContinue
  Write-Host "Backed up previous binaries to $backupDir"
}

Copy-Item $daemonSrc (Join-Path $InstallDir "aperto-daemon.exe") -Force
if (Test-Path $desktopSrc) {
  Copy-Item $desktopSrc (Join-Path $InstallDir "aperto-desktop.exe") -Force
}
Copy-Item (Join-Path $PSScriptRoot "uninstall.ps1") (Join-Path $InstallDir "uninstall.ps1") -Force -ErrorAction SilentlyContinue

# Register auto-start scheduled task for background daemon
if (-not $NoAutoStart) {
  $daemonInstalled = Join-Path $InstallDir "aperto-daemon.exe"
  $action = New-ScheduledTaskAction -Execute $daemonInstalled -Argument "serve --port $DaemonPort --auto-enforce-secs 30"
  $trigger = New-ScheduledTaskTrigger -AtLogOn
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
  Register-ScheduledTask -TaskName "ApertoDaemon" -Action $action -Trigger $trigger -Settings $settings -Description "Aperto local-first distraction enforcement daemon" -Force | Out-Null
  Write-Host "Registered scheduled task 'ApertoDaemon' (port $DaemonPort)."
}

# Create Start Menu & Desktop shortcuts
if (-not $NoShortcut -and (Test-Path (Join-Path $InstallDir "aperto-desktop.exe"))) {
  $wsh = New-Object -ComObject WScript.Shell
  $startMenu = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\Aperto.lnk"
  $shortcut = $wsh.CreateShortcut($startMenu)
  $shortcut.TargetPath = Join-Path $InstallDir "aperto-desktop.exe"
  $shortcut.WorkingDirectory = $InstallDir
  $shortcut.Description = "Aperto — Open to what matters. Closed to the noise."
  $shortcut.Save()

  $desktopLink = Join-Path ([Environment]::GetFolderPath("Desktop")) "Aperto.lnk"
  $ds = $wsh.CreateShortcut($desktopLink)
  $ds.TargetPath = Join-Path $InstallDir "aperto-desktop.exe"
  $ds.WorkingDirectory = $InstallDir
  $ds.Description = "Aperto — Open to what matters. Closed to the noise."
  $ds.Save()
  Write-Host "Created Start Menu and Desktop shortcuts."
}

Write-Host "Aperto installed successfully at $InstallDir."
