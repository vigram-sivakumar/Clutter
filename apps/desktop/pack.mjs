import { build } from 'esbuild';
import {
  mkdirSync,
  copyFileSync,
  writeFileSync,
  readFileSync,
  chmodSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  hash,
  privateJSON,
} from '../../packages/desktop-runtime/src/host/session.mjs';
const source = dirname(fileURLToPath(import.meta.url));
const emojiCatalogue = {
  name: 'emoji-catalogue',
  setup(build) {
    build.onLoad({ filter: /[/\\]emojibase-data[/\\]en[/\\]data\.json$/ }, ({ path }) => {
      const entries = JSON.parse(readFileSync(path, 'utf8'));
      const projected = entries.map(({ hexcode, emoji, label, group, tags, skins }) => ({
        hexcode, emoji, label, group, tags,
        skins: skins?.map(({ tone, emoji }) => ({ tone, emoji })),
      }));
      return { loader: 'json', contents: JSON.stringify(projected), watchFiles: [path] };
    });
  },
};
export function browserOptions(entry, output) {
  return {
    absWorkingDir: resolve(source, '../..'),
    entryPoints: [entry],
    outfile: output,
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'safari17',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    metafile: true,
    plugins: [emojiCatalogue],
  };
}
export function checkBrowserGraph(inputs) {
  if (inputs.some((p) =>
    /docs\/foundation|sqlite|node:|(?:^|\/)host\/|editor\/(?:src\/)?(backend|engine|page-codec|page-model|qualified-replica)\.mjs/.test(p)
  )) throw Error('INVALID_BROWSER_GRAPH');
}
export async function pack(resources, nodePath) {
  for (const name of ['web', 'runtime', 'bin'])
    mkdirSync(join(resources, name), { recursive: true });
  copyFileSync(nodePath, join(resources, 'runtime/node'));
  chmodSync(join(resources, 'runtime/node'), 0o755);
  const browser = await build(browserOptions(
    join(source, 'web/main.mjs'), join(resources, 'web/app.js')
  ));
  const browserInputs = Object.keys(browser.metafile.inputs);
  checkBrowserGraph(browserInputs);
  const nodeInputs = [];
  for (const name of ['owner', 'launcher', 'native-start']) {
    const result = await build({
      absWorkingDir: resolve(source, '../..'),
      entryPoints: [
        name === 'native-start' ? join(source, 'host/native-start.mjs') : resolve(
          source,
          '../../packages/desktop-runtime/src/host',
          name + '.mjs'
        ),
      ],
      outfile: join(resources, name + '.mjs'),
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'node24',
      banner: { js: "import { createRequire as clutterCreateRequire } from 'node:module'; const require = clutterCreateRequire(import.meta.url);" },
      metafile: true,
    });
    nodeInputs.push(...Object.keys(result.metafile.inputs));
  }
  if (nodeInputs.some((p) => /docs\/foundation|apps\/app\//.test(p)))
    throw Error('INVALID_NODE_GRAPH');
  copyFileSync(
    join(source, 'web/index.html'),
    join(resources, 'web/index.html')
  );
  const styles = await build({
    absWorkingDir: resolve(source, '../..'),
    entryPoints: [resolve(source, '../../packages/ui/src/App.css')],
    outfile: join(resources, 'web/style.css'),
    bundle: true,
    platform: 'browser',
    target: 'safari17',
    metafile: true,
  });
  writeFileSync(
    join(resources, 'bin/clutter'),
    '#!/bin/sh\nclutter_bin="${0%/*}"\nclutter_bin="$(CDPATH= cd "$clutter_bin" && pwd)"\nexec "$clutter_bin/../runtime/node" "$clutter_bin/../launcher.mjs" "$@"\n',
    { mode: 0o755 }
  );
  return {
    browserInputs,
    styleInputs: Object.keys(styles.metafile.inputs),
    nodeInputs,
    browserBytes: readFileSync(join(resources, 'web/app.js')).length,
  };
}
export function manifest(resources) {
  const files = Object.fromEntries(
    [
      'runtime/node',
      'owner.mjs',
      'launcher.mjs',
      'native-start.mjs',
      'bin/clutter',
      'web/app.js',
      'web/style.css',
      'web/index.html',
    ].map((name) => [name, hash(readFileSync(join(resources, name)))])
  );
  privateJSON(join(resources, 'bundle.json'), {
    format: 'clutter-structured-desktop53',
    files,
  });
}
