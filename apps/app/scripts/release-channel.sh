#!/bin/bash
# Single release entry point; version is explicit, never silently incremented.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE/.."
MODE="${1:-}"
VERSION="${2:-}"
OPTION="${3:-}"
[ "$#" -le 3 ] || { echo "Too many release arguments" >&2; exit 2; }
[[ "$VERSION" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || { echo 'Usage: npm run release:direct -- X.Y.Z or npm run release:appstore -- X.Y.Z' >&2; exit 2; }
case "$MODE" in
  direct)
    [ -z "$OPTION" ] || [ "$OPTION" = "--prepare" ] || { echo 'Direct release accepts only --prepare as an optional argument' >&2; exit 2; }
    ;;
  appstore)
    if [ "$OPTION" != "--prepare" ] && [ -n "$OPTION" ]; then export APP_STORE_BUILD_NUMBER="$OPTION"; fi
    : "${APP_STORE_BUILD_NUMBER:?Set APP_STORE_BUILD_NUMBER explicitly}"
    [ "${APP_STORE_DRY_RUN:-0}" != 1 ] || { echo 'Do not use APP_STORE_DRY_RUN with a release command' >&2; exit 1; }
    ;;
  *) echo 'Unknown distribution method' >&2; exit 2 ;;
esac
LOCK="$PWD/src-tauri/target/.clutter-release-lock"
mkdir -p "$(dirname "$LOCK")"
mkdir "$LOCK" 2>/dev/null || { echo "A release may already be running. Inspect $LOCK before removing a stale lock." >&2; exit 1; }
trap 'rmdir "$LOCK"' EXIT
CURRENT=$(node -p "require('./package.json').version")
[ "$CURRENT" = "$VERSION" ] || { echo 'Commit the reviewed version manifest changes before preparing a release.' >&2; exit 1; }
python3 -I "$HERE/release-provenance.py" source
npm run check:version
case "$MODE" in
  direct)
    if [ "$OPTION" = "--prepare" ]; then
      bash "$HERE/build-sparkle-integration.sh" direct
    else
      bash "$HERE/publish-update.sh"
    fi
    ;;
  appstore)
    if [ "$OPTION" = "--prepare" ]; then
      APP_STORE_UPLOAD=0 bash "$HERE/build-app-store.sh"
    else
      APP_STORE_UPLOAD=1 bash "$HERE/build-app-store.sh"
    fi
    ;;
esac
