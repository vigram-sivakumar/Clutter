// Temporary upstream compatibility patch; see docs/lezer-markdown-fragment-boundary.md.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const require = createRequire(new URL('../apps/app/package.json', import.meta.url));
const dist = dirname(require.resolve('@lezer/markdown'));
const manifest = JSON.parse(readFileSync(join(dist, '..', 'package.json'), 'utf8'));
if (manifest.version !== '1.7.2') {
  throw new Error('Re-evaluate the Markdown fragment patch for @lezer/markdown ' + manifest.version);
}

const before = 'if (!this.fragment || this.fragment.from > (pos ? pos - 1 : 0))';
const after = 'if (!this.fragment || this.fragment.from > (pos ? pos - 1 : 0) || (this.fragment.openStart && this.fragment.from === lineStart))';

// Validate both distribution entry points before changing either. Do not silently
// accept a changed upstream implementation or patch only one module format.
const files = ['index.js', 'index.cjs'].map(name => {
  const path = join(dist, name);
  const source = readFileSync(path, 'utf8');
  if (source.split(after).length === 2 && !source.includes(before)) return { path, source, patched: true };
  if (source.split(before).length !== 2 || source.includes(after)) {
    throw new Error('Unexpected Markdown fragment reuse implementation: ' + path);
  }
  return { path, source: source.replace(before, after), patched: false };
});
for (const file of files) {
  if (!file.patched) writeFileSync(file.path, file.source, 'utf8');
}
console.log('Verified Markdown open-start fragment boundary patch (1.7.2, ESM and CJS).');
