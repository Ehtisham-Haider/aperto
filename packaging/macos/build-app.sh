#!/usr/bin/env bash
set -euo pipefail

VERSION="${1:-0.9.0}"
STAGE_DIR="${2:-dist}"
OUT_DIR="${3:-dist}"
APP_DIR="${OUT_DIR}/Aperto.app"

rm -rf "${APP_DIR}"
mkdir -p "${APP_DIR}/Contents/MacOS" "${APP_DIR}/Contents/Resources"

install -m755 "${STAGE_DIR}/aperto-desktop" "${APP_DIR}/Contents/MacOS/aperto-desktop"
install -m755 "${STAGE_DIR}/aperto-daemon" "${APP_DIR}/Contents/MacOS/aperto-daemon"
install -m644 "packaging/macos/dev.aperto.daemon.plist" "${APP_DIR}/Contents/Resources/dev.aperto.daemon.plist"

cat > "${APP_DIR}/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>Aperto</string>
  <key>CFBundleDisplayName</key>
  <string>Aperto</string>
  <key>CFBundleIdentifier</key>
  <string>dev.aperto.desktop</string>
  <key>CFBundleVersion</key>
  <string>${VERSION}</string>
  <key>CFBundleShortVersionString</key>
  <string>${VERSION}</string>
  <key>CFBundleExecutable</key>
  <string>aperto-desktop</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>LSMinimumSystemVersion</key>
  <string>13.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
EOF

echo "Built macOS app bundle: ${APP_DIR}"

if command -v hdiutil >/dev/null 2>&1; then
  DMG_PATH="${OUT_DIR}/Aperto-${VERSION}-macos-arm64.dmg"
  rm -f "${DMG_PATH}"
  hdiutil create -volname "Aperto ${VERSION}" -srcfolder "${APP_DIR}" -ov -format UDZO "${DMG_PATH}"
  echo "Built macOS DMG: ${DMG_PATH}"
fi
