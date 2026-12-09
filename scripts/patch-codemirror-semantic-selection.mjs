// Temporary, version-guarded WKWebView compatibility candidate.
// See docs/editor/semantic-block-selection.md. CM6 remains the sole
// native and logical selection owner; do not restore scrollTop afterward.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const version = '6.43.9';
const marker = '// Clutter: atomic WebKit semantic range';
const branch = /(\} else if \(rawSel\.extend\) \{)(\r?\n)((?:[ \t]*\/\/[^\r\n]*\r?\n)*)([ \t]*)rawSel\.collapse\(anchor\.node, anchor\.offset\);?[ \t]*\r?\n((?:[ \t]*\/\/[^\r\n]*\r?\n)*)[ \t]*try\s*\{\s*rawSel\.extend\(head\.node, head\.offset\);?\s*\}\s*catch\s*(?:\([^)]*\)\s*)?\{\s*\}(\r?\n[ \t]*\} else \{)/g;

export function patchSelectionSource(source) {
  const matches = [...source.matchAll(branch)];
  if (source.includes(marker)) {
    // Verify the exact generated guard/body rather than accepting a marker alone.
    const patched = /\} else if \(rawSel\.extend\) \{\r?\n([ \t]*)\/\/ Clutter: atomic WebKit semantic range\r?\n[\s\S]*?\r?\n[ \t]*if \(!clutterSelectionSet\) \{\r?\n([\s\S]*?)\r?\n[ \t]*\}(\r?\n[ \t]*\} else \{)/g;
    const found = [...source.matchAll(patched)];
    if (found.length !== 1 || source.split(marker).length !== 2 || matches.length !== 0)
      throw new Error('Unexpected patched CodeMirror selection implementation');
    const m = found[0];
    const unwrapped = m[2].split(/\r?\n/).map(line => line.startsWith('    ')?line.slice(4):line).join('\n');
    const original = source.slice(0, m.index) + '} else if (rawSel.extend) {\n' + unwrapped + m[3] + source.slice(m.index + m[0].length);
    if (patchSelectionSource(original) !== source)
      throw new Error('Modified CodeMirror semantic selection patch');
    return source;
  }
  if (matches.length !== 1) throw new Error('Unexpected CodeMirror nonempty DOM selection implementation');
  const m = matches[0];
  const indent = m[4], lineEnd = m[2];
  const originalBody = m[0].slice(m[1].length + lineEnd.length, -m[6].length);
  const lines = [
    marker,
    'let clutterSelectionSet = false;',
    'if (browser.webkit && !browser.chrome && !this.hasComposition &&',
    '    this.view.dom.getAttribute("data-semantic-block-selection") === "active" &&',
    '    typeof rawSel.setBaseAndExtent === "function") {',
    '    try {',
    '        rawSel.setBaseAndExtent(anchor.node, anchor.offset, head.node, head.offset);',
    '        clutterSelectionSet = true;',
    '    } catch (_) { /* Preserve the upstream fallback. */ }',
    '}',
    'if (!clutterSelectionSet) {',
  ].map(line => indent + line);
  const body = originalBody.split(/\r?\n/).map(line => '    ' + line);
  const replacement = m[1] + lineEnd + [...lines, ...body, indent + '}'].join(lineEnd) + m[6];
  return source.slice(0, m.index) + replacement + source.slice(m.index + m[0].length);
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
