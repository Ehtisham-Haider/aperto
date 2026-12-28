#!/usr/bin/env bash
set -euo pipefail

PREFIX="${PREFIX:-/usr/local}"
BIN_DIR="${PREFIX}/bin"
PURGE_CONFIG=0
DRY_RUN=0

for arg in "$@"; do
  case "$arg" in
    --purge-config) PURGE_CONFIG=1 ;;
    --dry-run) DRY_RUN=1 ;;
  esac
done

if [[ -x "${BIN_DIR}/aperto-daemon" ]]; then
  ARGS=(uninstall --restore-hosts)
  [[ "$PURGE_CONFIG" -eq 1 ]] && ARGS+=(--purge-config)
  [[ "$DRY_RUN" -eq 1 ]] && ARGS+=(--dry-run)
  "${BIN_DIR}/aperto-daemon" "${ARGS[@]}"
fi

if [[ "$DRY_RUN" -eq 1 ]]; then
  echo "[DryRun] Would disable systemd unit and remove Aperto binaries and desktop entry."
  exit 0
fi

systemctl disable --now aperto-daemon.service 2>/dev/null || true
rm -f /etc/systemd/system/aperto-daemon.service
systemctl daemon-reload 2>/dev/null || true
rm -f /usr/share/applications/aperto.desktop
rm -f "${BIN_DIR}/aperto-daemon" "${BIN_DIR}/aperto-desktop"

echo "Aperto uninstalled cleanly."
