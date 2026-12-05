import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Only known frontend presentation paths qualify. All other paths, including
// native adapters, dependencies, build/CI tooling and unknown files, fail closed.
const frontend = /^apps\/app\/src\/(?:components|design-system|features|app\/layouts)\/.+\.(?:tsx?|css)$/;
const documentation = /^docs\/.+\.md$/;
const boundary = /(?:native|tauri|snapshot|platform|ipc|filesystem|watcher|bridge|updater|automation|persistence|sync|appshell)/i;
const sha = /^[0-9a-f]{40}$/;
const zero = /^0+$/;

export function verificationScope({ event, ref, before, after }, git = args => execFileSync('git', args, { encoding: 'utf8' })) {
  const full = reason => ({ native: true, reason });
  if (event !== 'push' || !ref?.startsWith('refs/heads/testing/')) return full('full acceptance event');
  if (!sha.test(before ?? '') || !sha.test(after ?? '') || zero.test(before) || zero.test(after)) return full('new branch or missing revision');
  try {
    if (git(['rev-parse', 'HEAD']).trim() !== after) return full('checkout revision mismatch');
    git(['merge-base', '--is-ancestor', before, after]);
    // No rename detection: both old and new paths must qualify.
    const raw = git(['diff', '--name-only', '--no-renames', '-z', before, after, '--']);
    if (!raw.endsWith('\0')) return full('empty or unavailable change list');
    const paths = raw.slice(0, -1).split('\0');
    if (!paths.every(path => documentation.test(path) || (frontend.test(path) && !boundary.test(path)))) return full('native-sensitive or unclassified paths');
    // Direct native calls in presentation code also force full verification.
    // Inspect both trees, including removed files, without executing their code.
    const uiPaths = paths.filter(path => !documentation.test(path));
    const patch = uiPaths.length ? git(['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--unified=0', before, after, '--', ...uiPaths.map(path => ':(literal)' + path)]) : '';
    if (/(?:@tauri-apps|\binvoke\s*\(|\b__TAURI\b|\b__TAURI_INTERNALS__\b)/.test(patch)) return full('native boundary change');
    return { native: false, reason: 'frontend/documentation-only testing push; native acceptance still required before promotion' };
  } catch {
    return full('change comparison unavailable');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const result = verificationScope({ event: process.env.GITHUB_EVENT_NAME, ref: process.env.GITHUB_REF,
    before: process.env.VERIFICATION_BEFORE, after: process.env.GITHUB_SHA });
  console.log(`Native verification: ${result.native ? 'required' : 'not scheduled'} (${result.reason})`);
  appendFileSync(process.env.GITHUB_OUTPUT, `native=${result.native}\n`);
}
