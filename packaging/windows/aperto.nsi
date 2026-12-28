; Aperto Windows Installer (NSIS) — supports both x64 and ARM64 builds
; Usage: makensis /DARCH=x64 /DVERSION=0.9.0 /DSTAGE_DIR=stage packaging/windows/aperto.nsi

!ifndef ARCH
  !define ARCH "x64"
!endif
!ifndef VERSION
  !define VERSION "0.9.0"
!endif
!ifndef STAGE_DIR
  !define STAGE_DIR "stage"
!endif

!include "MUI2.nsh"

Name "Aperto ${VERSION} (${ARCH})"
OutFile "Aperto-Setup-windows-${ARCH}.exe"
InstallDir "$LOCALAPPDATA\Programs\Aperto"
InstallDirRegKey HKCU "Software\Aperto" "InstallDir"
RequestExecutionLevel user
Unicode true

!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\aperto-desktop.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Launch Aperto now"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "..\..\LICENSE"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "Aperto Desktop & Daemon" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"

  ; Stop running instances cleanly before upgrade
  nsExec::ExecToLog 'taskkill /F /IM aperto-desktop.exe'
  nsExec::ExecToLog 'taskkill /F /IM aperto-daemon.exe'

  File "${STAGE_DIR}\aperto-daemon.exe"
  File "${STAGE_DIR}\aperto-desktop.exe"
  File "uninstall.ps1"
  File "register-task.ps1"

  ; Store install dir and Add/Remove Programs metadata
  WriteRegStr HKCU "Software\Aperto" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Aperto" "DisplayName" "Aperto (${ARCH})"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Aperto" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Aperto" "Publisher" "Aperto Open Source"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Aperto" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Aperto" "URLInfoAbout" "https://github.com/Ehtisham-Haider/aperto"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Aperto" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Aperto" "NoRepair" 1

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateDirectory "$SMPROGRAMS\Aperto"
  CreateShortcut "$SMPROGRAMS\Aperto\Aperto.lnk" "$INSTDIR\aperto-desktop.exe"
  CreateShortcut "$SMPROGRAMS\Aperto\Uninstall Aperto.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\Aperto.lnk" "$INSTDIR\aperto-desktop.exe"

  ; Register logon scheduled task for background daemon
  nsExec::ExecToLog 'powershell -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\register-task.ps1" -BinaryPath "$INSTDIR\aperto-daemon.exe"'
SectionEnd

Section "Uninstall"
  ; Check Commitment Lock and restore hosts cleanly via daemon
  nsExec::ExecToStack '"$INSTDIR\aperto-daemon.exe" uninstall --restore-hosts'
  Pop $0
  ${If} $0 != 0
    MessageBox MB_OK|MB_ICONSTOP "Cannot uninstall Aperto while a Commitment Lock is active. Obtain a valid Ed25519 release token from your trusted contact first."
    Abort
  ${EndIf}

  nsExec::ExecToLog 'taskkill /F /IM aperto-desktop.exe'
  nsExec::ExecToLog 'taskkill /F /IM aperto-daemon.exe'
  nsExec::ExecToLog 'powershell -NoProfile -ExecutionPolicy Bypass -Command "Unregister-ScheduledTask -TaskName ApertoDaemon -Confirm:\$false -ErrorAction SilentlyContinue"'

  Delete "$SMPROGRAMS\Aperto\Aperto.lnk"
  Delete "$SMPROGRAMS\Aperto\Uninstall Aperto.lnk"
  RMDir "$SMPROGRAMS\Aperto"
  Delete "$DESKTOP\Aperto.lnk"
  Delete "$INSTDIR\aperto-daemon.exe"
  Delete "$INSTDIR\aperto-desktop.exe"
  Delete "$INSTDIR\uninstall.ps1"
  Delete "$INSTDIR\register-task.ps1"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"

  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Aperto"
  DeleteRegKey HKCU "Software\Aperto"
SectionEnd
