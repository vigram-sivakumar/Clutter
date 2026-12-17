// Test composition uses the same checksum-pinned runtime acquisition as desktop.
// Do not change the developer's global Node or let it silently change test scope.
import { readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';
import { acquireRuntime, lock } from '../apps/desktop/tools/runtime.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
try {
  let binary = process.execPath;
  if (process.version !== lock.version) {
    if (process.platform !== 'darwin')
      throw Error('Run the suite with Node ' + lock.version + ' on this platform.');
    const cache = resolve(root, execFileSync('git', [
      'rev-parse', '--git-path', 'clutter-structured53/cache',
    ], { cwd: root, encoding: 'utf8' }).trim());
    binary = (await acquireRuntime(cache, process.arch)).binary;
  }
  const directory = join(root, 'packages/desktop-runtime/test');
  const tests = readdirSync(directory).filter((name) => name.endsWith('.test.mjs'))
    .sort().map((name) => join(directory, name));
  console.log('Running tests with pinned Node ' + lock.version + '.');
  const child = spawn(binary, ['--test', ...process.argv.slice(2), ...tests], {
    cwd: root, stdio: 'inherit',
  });
  child.once('error', (error) => {
    console.error('Test runtime could not start: ' + error.message);
    process.exitCode = 1;
  });
  child.once('exit', (code) => { process.exitCode = code ?? 1; });
} catch (error) {
  console.error('Test setup failed: ' + error.message);
  process.exitCode = 1;
}
