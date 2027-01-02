#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
web=android/tv/build/web/public
VITE_CAPACITOR=true NODE_OPTIONS=--max-old-space-size=5120 pnpm exec vite build --mode tv --outDir "$web" --emptyOutDir
mv "$web/tv.html" "$web/index.html"
mkdir -p "$web/img"
cp public/img/bastyon_logo_white.svg "$web/img/"
node scripts/check-legacy-syntax.mjs "$web"
if [[ "${1:-}" == --web-only ]]; then exit 0; fi
cd android
./gradlew -PbastyonTv :tv:assembleDebug "$@"
