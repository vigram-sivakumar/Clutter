#!/bin/bash
# Focused candidate verification, not a replacement for verify:portable/native.
# Run from any directory in a checked-out repo with locked dependencies.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT"
case "${1:-}" in
  ""|--run-app) ;;
  *) echo "Usage: bash apps/app/devtools/verify-collection-snapshot.sh [--run-app]" >&2; exit 2 ;;
esac
if [[ "$(uname -s)" != Darwin ]]; then
  echo "Native collection snapshot verification requires macOS." >&2
  exit 2
fi
if [[ ! -d node_modules ]]; then
  echo "Run npm ci --no-audit --no-fund first." >&2
  exit 2
fi

echo "Snapshot candidate: $(git rev-parse HEAD)"
uname -m
node --version
rustc --version
xcodebuild -version
echo "== Frontend compilation and actual renderer bundle =="
npm run build --workspace=apps/app
node --input-type=module -e '
import fs from "node:fs";
const root = "apps/app/dist/";
const id = JSON.parse(fs.readFileSync(root + "snapshot-build-id.json", "utf8"));
if (!/^[a-f0-9]{64}$/.test(id.sha256) || !fs.existsSync(root + "snapshot-renderer.html")) throw Error("Missing renderer build evidence");
console.log("Snapshot bundle identity:", id.sha256);
'
echo "== Focused portable cases =="
npm run test:run -- src/features/collection/snapshots src/features/collection/components src/app/spaces src/features/pdf src/app/layouts/page/body/WikiLinkHoverPreview.test.tsx src/features/markdown/editor/codemirror/wikilink src/app/layouts/page/PageHost.editorSync.test.tsx
echo "== Architecture ownership gates =="
node apps/app/scripts/audit-architecture.mjs --check-core-ui --check-native-owners --check-cycles --check-source-owners
echo "== Native snapshot cache / capture and command permissions =="
cargo test --locked --manifest-path apps/app/src-tauri/Cargo.toml snapshot_
cargo test --locked --manifest-path apps/app/src-tauri/Cargo.toml --test command_permissions
echo "Focused compilation and automated tests passed. Real-window, media, parity, lifecycle, full regression and packaged acceptance remain separate."
if [[ "${1:-}" == --run-app ]]; then
  echo "Opening development Clutter. Use a disposable Welcome Space; do not switch foreground apps during a capture sample."
  echo "SNAPSHOT_TRACE records contain timing, geometry and focus observations only. No snapshot files are exported."
  VITE_CLUTTER_SNAPSHOT_WARMUP=1 CLUTTER_SNAPSHOT_TRACE=1 npm run desktop
fi
