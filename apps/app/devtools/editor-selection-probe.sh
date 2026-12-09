#!/usr/bin/env bash
# Attended, standalone macOS WKWebView diagnostic. No Tauri, CI, test run,
# personal Space, server, external network, dependency install or app build.
set -euo pipefail
[[ $(uname -s) == Darwin ]] || { echo "Requires macOS WebKit/AppKit." >&2; exit 1; }
command -v xcrun >/dev/null || { echo "Xcode command-line tools required." >&2; exit 1; }
command -v node >/dev/null || { echo "Node and existing npm ci dependencies required." >&2; exit 1; }
app=$(cd "$(dirname "$0")/.." && pwd)
fixture="$app/devtools/editor-selection-probe"
out=$(mktemp -d "${TMPDIR:-/tmp}/clutter-selection-probe.XXXXXX")
trap 'rm -rf "$out"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
cp "$fixture/index.html" "$out/index.html"
# Resolve the bundler via the already-installed Vite dependency, not npm
# exec or a network install. Build only this synthetic fixture.
node --input-type=module - "$app" "$fixture" "$out" <<'NODE'
import { createRequire } from 'node:module';
import { join } from 'node:path';
const [app, fixture, out] = process.argv.slice(2);
const require = createRequire(join(app, 'package.json'));
const viteRequire = createRequire(require.resolve('vite'));
const esbuild = viteRequire('esbuild');
const viewEntry = require.resolve('@codemirror/view');
console.log('CodeMirror entry: ' + viewEntry);
await esbuild.build({
  entryPoints: [join(fixture, 'fixture.js')],
  outfile: join(out, 'fixture.js'),
  bundle: true, platform: 'browser', format: 'iife', target: 'safari16',
});
NODE
xcrun swiftc "$fixture/Probe.swift" -o "$out/probe" -framework AppKit -framework WebKit
echo "Prepare a trial, click the indicated block once, and use Copy evidence."
"$out/probe" "$out/index.html"
