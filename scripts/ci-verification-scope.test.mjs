import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { verificationScope } from './ci-verification-scope.mjs';

const before = 'a'.repeat(40), after = 'b'.repeat(40);
const input = { event: 'push', ref: 'refs/heads/testing/ui', before, after };
const body = 'apps/app/src/app/layouts/page/body/MarkdownBody.tsx';
const fakeGit = (paths, patch = '') => args => {
  if (args[0] === 'rev-parse') return after + '\n';
  if (args[0] === 'merge-base') return '';
  if (args[0] === 'diff') return args.includes('--name-only') ? paths.map(p => p + '\0').join('') : patch;
  throw Error('unexpected git command');
};

test('frontend-only testing push skips native, not full acceptance events', () => {
  assert.equal(verificationScope(input, fakeGit([body])).native, false);
  assert.equal(verificationScope(input, fakeGit([body, 'docs/editor/collection-card-preview-investigation.md'])).native, false);
  assert.equal(verificationScope(input, fakeGit(['docs/editor/collection-card-preview-investigation.md'])).native, false);
  for (const event of ['pull_request', 'workflow_dispatch', 'schedule']) {
    assert.equal(verificationScope({ ...input, event }, fakeGit([body])).native, true);
  }
  for (const ref of ['refs/heads/main', 'refs/tags/v1', 'refs/heads/feature/ui']) {
    assert.equal(verificationScope({ ...input, ref }, fakeGit([body])).native, true);
  }
});

test('mixed, native-sensitive and unknown paths always require native', () => {
  for (const path of ['apps/app/src-tauri/src/lib.rs', 'apps/app/src-tauri/tauri.conf.json',
    'apps/app/src/features/collection/snapshots/SnapshotService.ts', 'apps/app/src/core/application/Application.ts',
    'package-lock.json', 'apps/app/package.json', 'apps/app/vite.config.ts', '.github/workflows/verification.yml',
    'scripts/verify.mjs', 'packages/automation/package.json', 'unknown.file']) {
    assert.equal(verificationScope(input, fakeGit([body, path])).native, true, path);
  }
  assert.equal(verificationScope(input, fakeGit([body], '+import { invoke } from "@tauri-apps/api/core";')).native, true);
});

test('missing, empty, non-ancestor and wrong-revision evidence fails closed', () => {
  for (const change of [{ before: '0'.repeat(40) }, { before: undefined }, { after: 'bad' }]) {
    assert.equal(verificationScope({ ...input, ...change }, fakeGit([body])).native, true);
  }
  assert.equal(verificationScope(input, fakeGit([])).native, true);
  assert.equal(verificationScope(input, () => { throw Error('missing object'); }).native, true);
  assert.equal(verificationScope(input, () => before).native, true);
  assert.equal(verificationScope(input, args => {
    if (args[0] === 'rev-parse') return after;
    throw Error('not ancestor');
  }).native, true);
});

test('actual Git comparison covers multi-commit pushes, removals and renames', () => {
  const dir = mkdtempSync(join(tmpdir(), 'clutter-ci-scope-'));
  const git = args => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const write = (path, value) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), value); };
  const commit = () => { git(['add', '-A']); git(['commit', '-m', 'fixture']); return git(['rev-parse', 'HEAD']).trim(); };
  try {
    git(['init']); git(['config', 'user.email', 'test@example.invalid']); git(['config', 'user.name', 'Test']);
    const native = 'apps/app/src-tauri/fixture.rs';
    write(body, 'export const a = 1;\n'); write(native, 'fixture\n');
    const start = commit();
    write(body, 'export const a = 2;\n'); const ui = commit();
    assert.equal(verificationScope({ ...input, before: start, after: ui }, git).native, false);
    const moved = 'apps/app/src/components/Moved.ts';
    mkdirSync(dirname(join(dir, moved)), { recursive: true }); renameSync(join(dir, native), join(dir, moved));
    const renamed = commit();
    assert.equal(verificationScope({ ...input, before: start, after: renamed }, git).native, true);
    assert.equal(verificationScope({ ...input, before: ui, after: renamed }, git).native, true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
