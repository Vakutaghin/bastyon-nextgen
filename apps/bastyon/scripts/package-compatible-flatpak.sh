#!/usr/bin/env bash
# Package our Tauri 2 DEB with GNOME's maintained WebKitGTK runtime.
# Only package a trusted build. No maintainer scripts are run.
set -euo pipefail

deb="${1:?expected a Bastyon x86_64 .deb}"
out="${2:?expected output .flatpak}"
id=com.bastyon.app
runtime=50
arch=x86_64
if [[ $(dpkg-deb -f "$deb" Package) != bastyon-next-gen || $(dpkg-deb -f "$deb" Architecture) != amd64 ]]; then
  echo 'Expected bastyon-next-gen for amd64' >&2
  exit 1
fi
[[ ! -e "$out" ]] || { echo "Output already exists: $out" >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
dpkg-deb -x "$deb" "$work/deb"
src="$work/deb/usr"
app="$work/build"
install -Dm755 "$src/bin/app" "$app/files/bin/bastyon-nextgen"
for size in 32x32 128x128; do
  icon="share/icons/hicolor/$size/apps"
  install -Dm644 "$src/$icon/app.png" "$app/files/$icon/$id.png"
done
# Don't take over bastyon:// or pocketnet:// handlers during the preview.
mkdir -p "$app/files/share/applications"
cat > "$app/files/share/applications/$id.desktop" <<DESKTOP
[Desktop Entry]
Name=Bastyon NextGen Compatible
Exec=bastyon-nextgen
Icon=$id
Type=Application
Categories=Network;InstantMessaging;
StartupWMClass=Bastyon-nextgen
Terminal=false
DESKTOP
cat > "$app/metadata" <<META
[Application]
name=$id
runtime=org.gnome.Platform/$arch/$runtime
sdk=org.gnome.Sdk/$arch/$runtime
META

flatpak build-finish --command=bastyon-nextgen --share=network --share=ipc \
  --socket=wayland --socket=fallback-x11 --socket=pulseaudio --device=dri \
  --talk-name=org.kde.StatusNotifierWatcher --env=GTK_USE_PORTAL=1 "$app"
flatpak build-export --arch="$arch" "$work/repo" "$app" preview
flatpak build-bundle --arch="$arch" --runtime-repo=https://dl.flathub.org/repo/flathub.flatpakrepo \
  "$work/repo" "$work/bastyon.flatpak" "$id" preview
mv -n "$work/bastyon.flatpak" "$out"
