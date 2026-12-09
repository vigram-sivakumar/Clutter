// Temporary, version-guarded WKWebView compatibility candidate.
// See docs/editor/semantic-block-selection.md. CM6 remains the sole
// native and logical selection owner; do not restore scrollTop afterward.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const version = '6.43.9';
const marker = '// Clutter: atomic WebKit semantic range';
// Exact compiled block supplied by the owner from BOTH locked distributions.
// The compiler puts else/catch on separate lines. Do not match a loose
// collapse/extend pair elsewhere or rely on the TypeScript source layout.
const before = [
  "                }",
  "                else if (rawSel.extend) {",
  "                    // Selection.extend can be used to create an 'inverted' selection",
  "                    // (one where the focus is before the anchor), but not all",
  "                    // browsers support it yet.",
  "                    rawSel.collapse(anchor.node, anchor.offset);",
  "                    // Safari will ignore the call above when the editor is",
  "                    // hidden, and then raise an error on the call to extend",
  "                    // (#940).",
  "                    try {",
  "                        rawSel.extend(head.node, head.offset);",
  "                    }",
  "                    catch (_) { }",
  "                }",
  "                else {",
].join('\n');
const after = [
  "                }",
  "                else if (rawSel.extend) {",
  "                    // Clutter: atomic WebKit semantic range",
  "                    let clutterSelectionSet = false;",
  "                    if (browser.webkit && !browser.chrome && !this.hasComposition &&",
  "                        this.view.dom.getAttribute(\"data-semantic-block-selection\") === \"active\" &&",
  "                        typeof rawSel.setBaseAndExtent === \"function\") {",
  "                        try {",
  "                            rawSel.setBaseAndExtent(anchor.node, anchor.offset, head.node, head.offset);",
  "                            clutterSelectionSet = true;",
  "                        }",
  "                        catch (_) { /* Preserve the upstream fallback. */ }",
  "                    }",
  "                    if (!clutterSelectionSet) {",
  "                        // Selection.extend can be used to create an 'inverted' selection",
  "                        // (one where the focus is before the anchor), but not all",
  "                        // browsers support it yet.",
  "                        rawSel.collapse(anchor.node, anchor.offset);",
  "                        // Safari will ignore the call above when the editor is",
  "                        // hidden, and then raise an error on the call to extend",
  "                        // (#940).",
  "                        try {",
  "                            rawSel.extend(head.node, head.offset);",
  "                        }",
  "                        catch (_) { }",
  "                    }",
  "                }",
  "                else {",
].join('\n');

export function patchSelectionSource(source) {
  const originals = source.split(before).length - 1;
  const patched = source.split(after).length - 1;
  const markers = source.split(marker).length - 1;
  if (originals === 0 && patched === 1 && markers === 1) return source;
  if (originals !== 1 || patched !== 0 || markers !== 0)
    throw new Error('Unexpected CodeMirror nonempty DOM selection implementation (expected exact locked distribution)');
  return source.replace(before, after);
}

export function applyPatch() {
  const require = createRequire(new URL('../apps/app/package.json', import.meta.url));
  const dist = dirname(require.resolve('@codemirror/view'));
  const manifest = JSON.parse(readFileSync(join(dist, '..', 'package.json'), 'utf8'));
  if (manifest.version !== version) throw new Error('Re-evaluate the CodeMirror semantic selection patch for @codemirror/view ' + manifest.version);
  // Validate both formats before writing either, and retain every upstream
  // branch outside this narrow nonempty-range operation.
  const files = ['index.js', 'index.cjs'].map(name => {
    const path = join(dist, name);
    const source = readFileSync(path, 'utf8');
    try { return { path, source, patched: patchSelectionSource(source) }; }
    catch (error) { throw new Error(error.message + ': ' + path); }
  });
  for (const { path, source, patched } of files) {
    if (source !== patched) writeFileSync(path, patched, 'utf8');
  }
  console.log('Verified atomic WebKit semantic selection patch (' + version + ', ESM and CJS).');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) applyPatch();
