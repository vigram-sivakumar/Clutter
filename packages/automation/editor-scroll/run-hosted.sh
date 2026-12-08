#!/usr/bin/env bash
# Dedicated hosted diagnostic, not the full regression or release suite.
# Reuse the existing disposable real-app build and isolation contract.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] || { echo 'Requires hosted Apple Silicon macOS' >&2; exit 1; }
repo="$(cd "$(dirname "$0")/../../.." && pwd)"
scratch="$(mktemp -d /private/tmp/clutter-scroll-build.XXXXXX)"
export CLUTTER_FAKE_HOME="$(mktemp -d /private/tmp/clutter-atomictest-scroll.XXXXXX)"
export CLUTTER_ATOMIC_TEST_BINARY="$scratch/clutter-atomictest"
mkdir -p "$CLUTTER_FAKE_HOME/Documents"
server=''
cleanup() {
  if [[ -n "$server" ]]; then kill "$server" 2>/dev/null || true; wait "$server" 2>/dev/null || true; fi
  rm -rf -- "$scratch" "$CLUTTER_FAKE_HOME"
}
trap cleanup EXIT
cd "$repo"
bash packages/automation/atomic-test/build-isolated-app.sh "$scratch"
# The isolated debug binary loads localhost:15421. Use the actual Vite
# dev frontend rather than its production bundle so the opt-in trace is active.
cd "$repo/apps/app"
CLUTTER_DESKTOP_BUILD=1 VITE_CLUTTER_EDITOR_SCROLL_TRACE=1 VITE_PORT=15421 \
  node ../../node_modules/vite/bin/vite.js --host localhost --port 15421 --strictPort >"$scratch/vite.log" 2>&1 &
server=$!
ready=0
for ((i=0;i<60;i++)); do
  if curl -fsS --max-time 2 http://localhost:15421/ >/dev/null; then ready=1; break; fi
  if ! kill -0 "$server" 2>/dev/null; then break; fi
  sleep 1
done
if [[ "$ready" != 1 ]]; then cat "$scratch/vite.log"; exit 1; fi
cd "$repo/packages/automation"
set +e
npx --no-install wdio run editor-scroll/wdio.conf.ts 2>&1 | tee "$scratch/wdio.log"
codes=("${PIPESTATUS[@]}")
set -e
if [[ "${codes[0]}" != 0 || "${codes[1]}" != 0 ]]; then
  tail -n 100 "$scratch/vite.log"
  exit 1
fi
grep -q 'SCROLL_DIAGNOSTIC_COMPLETE' "$scratch/wdio.log"
