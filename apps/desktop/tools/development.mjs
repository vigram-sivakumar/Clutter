import { context } from 'esbuild';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { browserOptions, checkBrowserGraph } from '../pack.mjs';
import { privateJSON } from '../../../packages/desktop-runtime/src/host/session.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));

export async function watchFrontend(directory, onJavaScriptChange = () => {}, {
  entry = resolve(root, 'apps/desktop/web/dev-main.mjs'),
  stylesheet = resolve(root, 'packages/ui/src/App.css'),
  runtimeInputs = {},
} = {}) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const command = join(directory, 'command.json');
  writeFileSync(command, JSON.stringify({ quit: 0 }), { mode: 0o600 });
  let javascript;
  const options = browserOptions(
    entry, join(directory, 'app.js')
  );
  delete options.outfile;
  const watcher = await context({
    ...options,
    entryPoints: {
      app: entry,
      style: stylesheet,
    },
    outdir: directory,
    plugins: [...options.plugins, {
      name: 'development-boundaries',
      setup(build) {
        build.onStart(() => {
          try {
            for (const [name, digest] of Object.entries(runtimeInputs)) {
              if (createHash('sha256').update(readFileSync(resolve(root, name))).digest('hex') !== digest)
                throw Error('RUNTIME_CHANGED');
            }
          } catch {
            return { errors: [{ text: 'Core or runtime changed. Close the development session and run npm run desktop -- --new to rebuild both clients and owner.' }] };
          }
        });
        build.onEnd((result) => {
          if (result.errors.length) return;
          try {
            checkBrowserGraph(Object.keys(result.metafile.inputs));
          } catch (error) {
            return { errors: [{ text: error.message }] };
          }
          const next = createHash('sha256')
            .update(readFileSync(join(directory, 'app.js'))).digest('hex');
          if (javascript && javascript !== next) onJavaScriptChange();
          javascript = next;
        });
      },
    }],
  });
  try {
    await watcher.rebuild();
    const { port } = await watcher.serve({
      host: '127.0.0.1', port: 0, servedir: directory,
    });
    await watcher.watch();
    return {
      url: 'http://127.0.0.1:' + port + '/',
      requestQuit: (quit) => writeFileSync(command, JSON.stringify({ quit })),
      dispose: () => watcher.dispose(),
    };
  } catch (error) {
    await watcher.dispose();
    throw error;
  }
}

export async function runDevelopment(
  current, config, latest, watcher, state, launch = spawn
) {
  let requests = 0;
  const requestStop = () => {
    state.stopping = true;
    watcher.requestQuit(++requests);
    console.log('Closing Clutter through its save guard. If closing is refused, resolve the reported save problem and press Ctrl+C again.');
  };
  process.on('SIGINT', requestStop);
  process.on('SIGTERM', requestStop);
  const input = (bytes) => {
    if ([...bytes].some((byte) => byte === 3 || byte === 24)) requestStop();
  };
  const terminal = process.stdin.isTTY;
  const wasRaw = process.stdin.isRaw;
  if (terminal) {
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', input);
  }
  console.log('Clutter development is running. CSS updates live. JavaScript changes reopen the window after saving. Ctrl+C or Ctrl+X closes the session.');
  try {
    do {
      state.restarting = false;
      const child = launch(
        join(current.app, 'Contents/MacOS/clutter-foundation-desktop'),
        ['--host-config', config],
        { detached: true, stdio: 'inherit' }
      );
      current.uiPid = child.pid;
      privateJSON(latest, current);
      const [code, signal] = await once(child, 'exit');
      if (code !== 0 || signal) {
        throw Error('Native app stopped (' + (signal ?? code) +
          '). The test Space is retained. Launch this command from your Mac Terminal.');
      }
    } while (state.restarting && !state.stopping);
  } finally {
    process.off('SIGINT', requestStop);
    process.off('SIGTERM', requestStop);
    if (terminal) {
      process.stdin.off('data', input);
      process.stdin.setRawMode(!!wasRaw);
      process.stdin.pause();
    }
  }
}
