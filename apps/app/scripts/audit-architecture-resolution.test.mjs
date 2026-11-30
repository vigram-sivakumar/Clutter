import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createAuditResolver } from './audit-architecture-resolution.mjs';

test('audit resolution preserves tsconfig-relative aliases and distinguishes exact asset evidence', () => {
  const root = mkdtempSync(join(tmpdir(), 'clutter-audit-'));
  try {
    const files = {
      'apps/app/tsconfig.json': JSON.stringify({ compilerOptions: { module: 'ESNext', moduleResolution: 'Bundler', paths: { '@core/*': ['./src/core/*'], '@styles/*': ['./src/styles/*'] } }, include: ['src'] }),
      'apps/app/src/entry.ts': '',
      'apps/app/src/core/owner.ts': 'export const owner = 1;',
      'apps/app/src/styles/theme.css': '',
      'apps/app/src/icon.svg': '',
      'apps/app/src/data.ts': '',
    };
    for (const [name, content] of Object.entries(files)) {
      const path = join(root, name);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }
    const diagnostics = [];
    const resolve = createAuditResolver(root, new Set(Object.keys(files)), error => diagnostics.push(error));
    const entry = join(root, 'apps/app/src/entry.ts');
    assert.equal(resolve('@core/owner', entry).target, 'apps/app/src/core/owner.ts');
    assert.equal(resolve('@core/owner', entry).resolution, 'typescript');
    assert.equal(resolve('./data', entry).resolution, 'typescript');
    assert.equal(resolve('@styles/theme.css', entry).resolution, 'tracked-asset');
    assert.equal(resolve('./icon.svg?raw', entry).target, 'apps/app/src/icon.svg');
    assert.equal(resolve('./icon.svg?raw', entry).resolution, 'tracked-asset');
    assert.equal(resolve('@core/missing', entry).resolution, 'unresolved-local');
    assert.equal(resolve('./missing.css', entry).resolution, 'unresolved-local');
    assert.equal(resolve('@vendor/package', entry).resolution, 'external');
    assert.deepEqual(diagnostics, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
