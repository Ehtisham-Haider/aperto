#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PREFIX="${PREFIX:-/usr/local}"
BIN_DIR="${PREFIX}/bin"

if [[ ! -f "${SCRIPT_DIR}/aperto-daemon" ]]; then
  echo "Error: aperto-daemon binary not found in ${SCRIPT_DIR}" >&2
  exit 1
fi

echo "Installing Aperto to ${BIN_DIR} ..."
install -Dm755 "${SCRIPT_DIR}/aperto-daemon" "${BIN_DIR}/aperto-daemon"
if [[ -f "${SCRIPT_DIR}/aperto-desktop" ]]; then
  install -Dm755 "${SCRIPT_DIR}/aperto-desktop" "${BIN_DIR}/aperto-desktop"
fi

if [[ -f "${SCRIPT_DIR}/aperto.desktop" ]]; then
  install -Dm644 "${SCRIPT_DIR}/aperto.desktop" /usr/share/applications/aperto.desktop
fi

if [[ -f "${SCRIPT_DIR}/aperto-daemon.service" ]]; then
  install -Dm644 "${SCRIPT_DIR}/aperto-daemon.service" /etc/systemd/system/aperto-daemon.service
  systemctl daemon-reload
  systemctl enable --now aperto-daemon.service || true
fi

echo "Aperto installed successfully."
