#!/usr/bin/env bash
# Local Chromium or E2E_CALLS_BROWSER=webkit, disposable Synapse and coturn. Set E2E_CALLS_ORIG_REPOS
# to the directory with the two bare mirrors to also run the reference SDKs.
set -euo pipefail
cd "$(dirname "$0")/.."
engine=${E2E_CALLS_BROWSER:-chromium}
case "$engine" in chromium|webkit) ;; *) echo 'Expected chromium or webkit' >&2; exit 2 ;; esac
transport=${E2E_CALLS_TURN_TRANSPORT:-udp}
case "$transport" in udp|tcp) ;; *) echo 'TURN transport must be udp or tcp' >&2; exit 2 ;; esac
lab=$(mktemp -d)
turn_id=''
backup1=''
backup2=''
synapse_id=''
outage_pid=''
cleanup() {
  if [[ -n "$outage_pid" ]]; then
    kill "$outage_pid" 2>/dev/null || true
    wait "$outage_pid" 2>/dev/null || true
  fi
  if [[ -n "$synapse_id" ]]; then docker rm -f "$synapse_id" >/dev/null || true; fi
  for id in "$turn_id" "$backup1" "$backup2"; do
    if [[ -n "$id" ]]; then docker rm -f "$id" >/dev/null || true; fi
  done
  rm -rf -- "$lab"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

password=$(openssl rand -hex 24)
cat > "$lab/turn.conf" <<CONFIG
lt-cred-mech
user=probe:$password
realm=call.test
no-tls
no-multicast-peers
CONFIG
start_turn() {
  docker run -d --rm -p "127.0.0.1::3478/$1" \
    -v "$lab/turn.conf:/etc/coturn/turnserver.conf:ro" \
    coturn/coturn@sha256:ccdbc51e6f072130b0fc9eebda21f8d026d0a25581746c52557e887818011a3f \
    -c /etc/coturn/turnserver.conf
}
turn_id=$(start_turn "$transport")
turn_addr=$(docker port "$turn_id" "3478/$transport")
turn_uris="\"turn:$turn_addr?transport=$transport\""
if [[ "${E2E_CALLS_FAILOVER:-0}" == 1 ]]; then
  [[ "$engine" == chromium && "$transport" == udp ]] || { echo 'Failover requires Chromium and UDP' >&2; exit 2; }
  backup1=$(start_turn tcp)
  backup2=$(start_turn tcp)
  for backup in "$backup1" "$backup2"; do
    turn_uris+=",\"turn:$(docker port "$backup" 3478/tcp)?transport=tcp\""
  done
fi
cat > "$lab/homeserver.yaml" <<CONFIG
server_name: call.test
pid_file: /data/synapse.pid
listeners:
- port: 8008
  type: http
  resources:
  - names: [client]
database:
  name: sqlite3
  args:
    database: /data/homeserver.db
media_store_path: /data/media_store
signing_key_path: /data/call.test.signing.key
report_stats: false
enable_registration: true
enable_registration_without_verification: true
federation_domain_whitelist: []
rc_registration: {per_second: 10, burst_count: 100}
rc_message: {per_second: 50, burst_count: 100}
turn_uris: [$turn_uris]
turn_username: probe
turn_password: "$password"
turn_allow_guests: false
CONFIG
synapse_id=$(docker run -d --rm -p 127.0.0.1::8008 --tmpfs /data \
  -v "$lab/homeserver.yaml:/config.yaml:ro" -e SYNAPSE_CONFIG_PATH=/config.yaml \
  matrixdotorg/synapse@sha256:b425a347880b59350e76cee66da0a0aa68476b564c356952a9597f2e3fc2cfcc)
export E2E_CALLS_HOMESERVER="http://$(docker port "$synapse_id" 8008/tcp)"
export E2E_CALLS_TURN=1
for ((attempt=0; attempt<60; attempt++)); do
  if curl -fs "$E2E_CALLS_HOMESERVER/_matrix/client/versions" >/dev/null; then break; fi
  sleep 1
done
curl -fsS "$E2E_CALLS_HOMESERVER/_matrix/client/versions" >/dev/null
run_calls() {
  echo "Testing Nextgen with $1 (TURN over $transport)"
  E2E_CALLS_PEER_SDK="${2:-}" pnpm exec playwright test audio-calls.live --project="$engine" --workers=1 --reporter=line
}
# Only the disposable relays are disconnected. Never change host firewall rules.
if [[ -n "$backup1" ]]; then
  export E2E_CALLS_FAILOVER_DIR="$lab"
  export E2E_CALLS_BACKUP1 E2E_CALLS_BACKUP2
  E2E_CALLS_BACKUP1="$(docker port "$backup1" 3478/tcp)"
  E2E_CALLS_BACKUP2="$(docker port "$backup2" 3478/tcp)"
  (
    while [[ ! -f "$lab/block-0" ]]; do sleep 0.1; done
    docker pause "$turn_id" >/dev/null
    touch "$lab/blocked-0"
    while [[ ! -f "$lab/block-1" && ! -f "$lab/block-2" ]]; do sleep 0.1; done
    if [[ -f "$lab/block-1" ]]; then
      docker pause "$backup1" >/dev/null
      touch "$lab/blocked-1"
    else
      docker pause "$backup2" >/dev/null
      touch "$lab/blocked-2"
    fi
  ) &
  outage_pid=$!
  pnpm exec playwright test audio-calls.live -g 'TURN failover' --project=chromium --workers=1 --reporter=line
  exit 0
fi
# Only this disposable relay is suspended. Leave Matrix and the host network online.
if [[ "$engine" == chromium && "${E2E_CALLS_OUTAGE:-0}" == 1 ]]; then
  export E2E_CALLS_OUTAGE_DIR="$lab"
  (
    while true; do
      for suffix in '' '-recovery' '-caller' '-callee'; do
        [[ -f "$lab/pause$suffix" && ! -f "$lab/resumed$suffix" ]] || continue
        docker pause "$turn_id" >/dev/null
        touch "$lab/paused$suffix"
        while [[ ! -f "$lab/resume$suffix" ]]; do sleep 0.2; done
        docker unpause "$turn_id" >/dev/null
        touch "$lab/resumed$suffix"
      done
      sleep 0.2
    done
  ) &
  outage_pid=$!
fi
run_calls Nextgen
unset E2E_CALLS_OUTAGE_DIR
if [[ -z "${E2E_CALLS_ORIG_REPOS:-}" ]]; then exit 0; fi

# Load the snapshot's own SDK from its existing webpack module table.
# Replace only the GUI entry point. The SDK module itself stays byte-for-byte intact.
git --git-dir="$E2E_CALLS_ORIG_REPOS/pocketnet.gui.git" show \
  aeb30b12c8ae3f8fad761e9e57219225735d0e37:chat/matrix-element.js | \
  sed 's/return __webpack_require__(__webpack_require__.s = "5a74");/window.callProbeSDK = __webpack_require__("9083");/' > "$lab/bastyon.js"
run_calls Bastyon "$lab/bastyon.js"

mkdir -p "$lab/forta/patches"
git --git-dir="$E2E_CALLS_ORIG_REPOS/forta.chat.git" show \
  cdb823187779031f2ded5bceb5a9c9206b394381:patches/matrix-js-sdk-bastyon+23.2.5.patch \
  > "$lab/forta/patches/matrix-js-sdk-bastyon+23.2.5.patch"
npm install --prefix "$lab/forta" --ignore-scripts --no-audit --no-fund \
  matrix-js-sdk-bastyon@23.2.5 patch-package@8.0.0
(cd "$lab/forta" && ./node_modules/.bin/patch-package --error-on-fail)
esbuild_bin=$(node -p 'require.resolve("esbuild/bin/esbuild", {paths: [require.resolve("vite")]})')
"$esbuild_bin" "$lab/forta/node_modules/matrix-js-sdk-bastyon/lib/matrix.js" \
  --bundle --platform=browser --format=iife --global-name=callProbeSDK \
  --define:global=globalThis --define:process.env.NODE_ENV='"production"' --outfile="$lab/forta.js"
run_calls Forta "$lab/forta.js"
