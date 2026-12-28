#!/usr/bin/env bash
set -euo pipefail

VERSION="${1:-0.9.0}"
ARCH="${2:-amd64}"
STAGE_DIR="${3:-dist}"
OUT_DEB="${4:-dist/aperto_${VERSION}_${ARCH}.deb}"

PKG_ROOT="$(mktemp -d)"
trap 'rm -rf "${PKG_ROOT}"' EXIT

mkdir -p "${PKG_ROOT}/DEBIAN" \
  "${PKG_ROOT}/usr/local/bin" \
  "${PKG_ROOT}/usr/share/applications" \
  "${PKG_ROOT}/etc/systemd/system"

install -m755 "${STAGE_DIR}/aperto-daemon" "${PKG_ROOT}/usr/local/bin/aperto-daemon"
install -m755 "${STAGE_DIR}/aperto-desktop" "${PKG_ROOT}/usr/local/bin/aperto-desktop"
install -m644 "packaging/linux/aperto.desktop" "${PKG_ROOT}/usr/share/applications/aperto.desktop"
install -m644 "packaging/linux/aperto-daemon.service" "${PKG_ROOT}/etc/systemd/system/aperto-daemon.service"

cat > "${PKG_ROOT}/DEBIAN/control" <<EOF
Package: aperto
Version: ${VERSION}
Section: utils
Priority: optional
Architecture: ${ARCH}
Maintainer: Aperto Open Source <contact@ehtishamhaider.dev>
Description: Open to what matters. Closed to the noise.
 Privacy-first, local-first digital distraction control desktop app and daemon.
EOF

cat > "${PKG_ROOT}/DEBIAN/postinst" <<'EOF'
#!/usr/bin/env bash
set -e
if command -v systemctl >/dev/null 2>&1; then
  systemctl daemon-reload || true
fi
EOF
chmod 755 "${PKG_ROOT}/DEBIAN/postinst"

cat > "${PKG_ROOT}/DEBIAN/prerm" <<'EOF'
#!/usr/bin/env bash
set -e
if [ -x /usr/local/bin/aperto-daemon ]; then
  /usr/local/bin/aperto-daemon uninstall --restore-hosts
fi
if command -v systemctl >/dev/null 2>&1; then
  systemctl disable --now aperto-daemon.service || true
fi
EOF
chmod 755 "${PKG_ROOT}/DEBIAN/prerm"

mkdir -p "$(dirname "${OUT_DEB}")"
dpkg-deb --build "${PKG_ROOT}" "${OUT_DEB}"
echo "Built Debian package: ${OUT_DEB}"
