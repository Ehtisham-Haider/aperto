#!/usr/bin/env bash
set -euo pipefail

APP_PATH="/Applications/Aperto.app"
DAEMON_BIN="/usr/local/bin/aperto-daemon"
PLIST_DEST="/Library/LaunchDaemons/dev.aperto.daemon.plist"

if [[ -x "${DAEMON_BIN}" ]]; then
  "${DAEMON_BIN}" uninstall --restore-hosts "$@"
fi

if [[ "${*:-}" == *"--dry-run"* ]]; then
  echo "[DryRun] Would unload LaunchDaemon and remove ${APP_PATH}."
  exit 0
fi

launchctl unload "${PLIST_DEST}" 2>/dev/null || true
rm -f "${PLIST_DEST}" "${DAEMON_BIN}"
rm -rf "${APP_PATH}"
echo "Aperto uninstalled cleanly."
