#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -z "${ANDROID_KEYSTORE_FILE:-}" && "$(uname)" == Darwin ]]; then
  export ANDROID_KEYSTORE_FILE="$HOME/Library/Application Support/Barteron Publisher/android-release.p12"
  ANDROID_KEYSTORE_PASSWORD=$(security find-generic-password -a barteron -s club.barteron.app.signing -w)
  export ANDROID_KEYSTORE_PASSWORD
fi
: "${ANDROID_KEYSTORE_FILE:?Set ANDROID_KEYSTORE_FILE to the absolute path of the Barteron NextGen signing key}"
: "${ANDROID_KEYSTORE_PASSWORD:?Set ANDROID_KEYSTORE_PASSWORD}"
[[ -f "$ANDROID_KEYSTORE_FILE" ]] || { echo "Barteron NextGen signing key not found" >&2; exit 1; }
version=$(node -p "require('./package.json').version")
(cd android && ./gradlew --no-daemon :app:assembleRelease)
out=android/app/build/outputs/apk/release
file="$out/Barteron NextGen_${version}_android.apk"
cp "$out/app-release.apk" "$file"
echo "$file"
