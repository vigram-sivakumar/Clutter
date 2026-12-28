import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  cpSync,
  existsSync,
  realpathSync,
  readdirSync,
  symlinkSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { pack, manifest } from '../pack.mjs';
import {
  createSession,
  readSession,
  privateJSON,
  readJSON,
  hash,
  profileConnection,
  profileRoot,
  PROFILE_IDENTIFIER,
} from '../../../packages/desktop-runtime/src/host/session.mjs';
import { ensureOwner } from '../../../packages/desktop-runtime/src/host/launcher.mjs';
import { bootstrap } from '../host/bootstrap.mjs';
import {
  windowArguments,
  windowDirectory,
  readWindowRecord,
} from '../host/window-records.mjs';
import { prepareLockedTools } from './locks.mjs';
import { lock } from './runtime.mjs';
import { setLoopbackPolicy } from './plist.mjs';
import { fetchLockedCargo } from './cargo-cache.mjs';
import { watchFrontend, runDevelopment } from './development.mjs';
const source = resolve(dirname(fileURLToPath(import.meta.url)), '..'),
  root = resolve(source, '../..');
const [base, node, license, ...args] = process.argv.slice(2);
if (
  process.version !== lock.version ||
  process.platform !== 'darwin' ||
  process.arch !== 'arm64'
)
  throw Error('PINNED_MAC_RUNTIME_REQUIRED');
const run = (label, command, arguments_, options = {}) => {
  console.log('[' + label + ']');
  const output = execFileSync(command, arguments_, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    ...options,
  });
  return typeof output === 'string' ? output.trim() : '';
};
const development = args.includes('--dev');
const latest = join(base, development ? 'development.json' : 'latest.json');
let watcher;
const developmentState = { stopping: false, restarting: false };
const nativeDigest = hash(Buffer.concat([
  readFileSync(join(source, 'src-tauri/src/main.rs')),
  readFileSync(join(source, 'src-tauri/src/macos_termination.rs')),
  readFileSync(join(source, 'src-tauri/src/macos_traffic_lights.rs')),
  readFileSync(join(source, 'src-tauri/tauri.conf.json')),
]));
let current;
const previousOwner = existsSync(latest) ? readJSON(latest) : null;
try {
  if (development && existsSync(latest)) {
    const previous = readJSON(latest);
    if (previous.uiPid) {
      try {
        process.kill(previous.uiPid, 0);
        throw Error('Close the existing development session before starting another.');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    }
  }
  if (args.includes('--reopen') ||
      (development && existsSync(latest) && !args.includes('--new'))) {
    if (!existsSync(latest)) throw Error('NO_FOUNDATION_SESSION');
    current = readJSON(latest);
    readSession(current.session, current.resources);
    if (development && current.nativeDigest !== nativeDigest)
      throw Error('Native host changed. Run npm run desktop -- --new once to rebuild it.');
    if (development && Object.entries(current.runtimeInputs ?? {}).some(
      ([name, digest]) => !existsSync(resolve(root, name)) ||
        hash(readFileSync(resolve(root, name))) !== digest
    )) throw Error('Core or runtime changed. Run npm run desktop -- --new once to rebuild it.');
    if (current.uiPid) {
      try {
        process.kill(current.uiPid, 0);
        throw Error('FOUNDATION_WINDOW_MAY_STILL_BE_OPEN');
      } catch (e) {
        if (e.code !== 'ESRCH') throw e;
      }
    }
  } else {
    if (existsSync(latest) && !args.includes('--new'))
      throw Error('EXISTING_FOUNDATION_SESSION_USE_REOPEN_OR_EXPLICIT_NEW');
    const id = new Date().toISOString().replace(/[:.]/g, '-'),
      directory = join(base, 'builds', id),
      project = join(directory, 'project');
    mkdirSync(project, { recursive: true });
    cpSync(join(source, 'src-tauri'), join(project, 'src-tauri'), {
      recursive: true,
    });
    mkdirSync(join(project, 'frontend'));
    writeFileSync(
      join(project, 'frontend/index.html'),
      '<!doctype html><title>Clutter Structured</title>'
    );
    mkdirSync(join(project, 'src-tauri/CoreData'));
    writeFileSync(
      join(project, 'src-tauri/CoreData/placeholder.txt'),
      'Core resources copied after compilation.'
    );
    const provenance = prepareLockedTools(project);
    privateJSON(join(directory, 'dependency-provenance.json'), provenance);
    const chain = 'stable-aarch64-apple-darwin',
      compiler = run('rust-version', 'rustup', [
        'run',
        chain,
        'rustc',
        '--version',
        '--verbose',
      ]);
    if (
      !compiler.includes('release: 1.90.0') ||
      !compiler.includes(
        'commit-hash: 1159e78c4747b02ef996e55082b704c09b970588'
      )
    )
      throw Error('EXPECTED_EXISTING_RUST_1_90_0_NO_AUTO_INSTALL');
    const rustc = run('rustc-path', 'rustup', [
        'which',
        '--toolchain',
        chain,
        'rustc',
      ]),
      cargo = run('cargo-path', 'rustup', [
        'which',
        '--toolchain',
        chain,
        'cargo',
      ]);
    const tools = join(project, 'tools');
    mkdirSync(tools);
    symlinkSync(node, join(tools, 'node'));
    symlinkSync(cargo, join(tools, 'cargo'));
    symlinkSync(rustc, join(tools, 'rustc'));
    const target = join(base, 'cargo-target'),
      env = {
        ...process.env,
        PATH: tools + ':' + process.env.PATH,
        RUSTC: rustc,
        RUSTUP_TOOLCHAIN: chain,
        CARGO_TARGET_DIR: target,
        CARGO_HOME: join(base, 'cache/cargo'),
        MACOSX_DEPLOYMENT_TARGET: '14.0',
        RUSTFLAGS: '',
        CARGO_ENCODED_RUSTFLAGS: '',
        CARGO_RESOLVER_INCOMPATIBLE_RUST_VERSIONS: 'fallback',
      };
    mkdirSync(env.CARGO_HOME, { recursive: true, mode: 0o700 });
    run(
      'locked-native-tools',
      'npm',
      [
        'ci',
        '--ignore-scripts',
        '--workspaces=false',
        '--no-audit',
        '--no-fund',
      ],
      { cwd: project, env, stdio: 'inherit' }
    );
    console.log(
      '[locked-native-dependencies: private cache, then locked acquisition if needed]'
    );
    const acquisition = fetchLockedCargo(
      cargo,
      join(project, 'src-tauri/Cargo.toml'),
      (command, args, options = {}) =>
        spawnSync(command, args, {
          cwd: project,
          env: {
            ...env,
            ...(options.online ? { CARGO_NET_OFFLINE: 'false' } : {}),
          },
          stdio: 'inherit',
        })
    );
    if (
      hash(readFileSync(join(project, 'src-tauri/Cargo.lock'))) !==
      provenance.cargoSha256
    )
      throw Error('LOCK_CHANGED_DURING_ACQUISITION');
    const cli = JSON.parse(
        readFileSync(join(project, 'node_modules/@tauri-apps/cli/package.json'))
      ),
      bin = typeof cli.bin === 'string' ? cli.bin : cli.bin.tauri;
    run(
      'build-selected-tauri',
      node,
      [
        join(project, 'node_modules/@tauri-apps/cli', bin),
        'build',
        ...(development ? ['--features', 'tauri/devtools'] : []),
        '--bundles',
        'app',
        '--target',
        'aarch64-apple-darwin',
        '--',
        '--locked',
        '--offline',
      ],
      { cwd: project, env, stdio: 'inherit' }
    );
    if (
      hash(readFileSync(join(project, 'package-lock.json'))) !==
        provenance.npmSha256 ||
      hash(readFileSync(join(project, 'src-tauri/Cargo.lock'))) !==
        provenance.cargoSha256
    )
      throw Error('LOCK_CHANGED_DURING_BUILD');
    const built = join(target, 'aarch64-apple-darwin/release/bundle/macos'),
      names = readdirSync(built).filter((n) => n.endsWith('.app'));
    if (names.length !== 1) throw Error('EXPECTED_ONE_FOUNDATION_APP');
    const app = join(directory, 'Clutter Structured.app');
    cpSync(join(built, names[0]), app, { recursive: true, dereference: false });
    const resources = join(app, 'Contents/Resources/CoreData');
    const graph = await pack(resources, node);
    const inputs = Object.fromEntries(
      [...new Set([...graph.nodeInputs, ...graph.browserInputs])]
        .sort()
        .map((name) => [name, hash(readFileSync(resolve(root, name)))])
    );
    copyFileSync(license, join(resources, 'NODE-LICENSE.txt'));
    run('sign-pinned-node', '/usr/bin/codesign', [
      '--force',
      '--sign',
      '-',
      join(resources, 'runtime/node'),
    ]);
    manifest(resources);
    const plist = join(app, 'Contents/Info.plist');
    console.log('[local-network-policy]');
    setLoopbackPolicy(plist, (command, args) =>
      spawnSync(command, args, { encoding: 'utf8' })
    );
    run('sign-foundation', '/usr/bin/codesign', [
      '--force',
      '--sign',
      '-',
      app,
    ]);
    run('verify-foundation', '/usr/bin/codesign', [
      '--verify',
      '--deep',
      '--strict',
      app,
    ]);
    let profileDir;
    if (!args.includes('--disposable')) {
      const identifier = JSON.parse(
        readFileSync(join(source, 'src-tauri/tauri.conf.json'), 'utf8')
      ).identifier;
      if (identifier !== PROFILE_IDENTIFIER) throw Error('PROFILE_IDENTIFIER_MISMATCH');
      const appData = profileRoot();
      mkdirSync(appData, { recursive: true, mode: 0o700 });
      profileDir = join(realpathSync(appData), 'profile');
    }
    const previous = existsSync(latest) ? readJSON(latest) : null;
    let previousProfile = previous?.profileDir;
    if (development && profileDir && previous && previousProfile === undefined) {
      try {
        previousProfile = readSession(previous.session, previous.resources).profileDir;
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        // Older build records put the profile path only in the temporary session.
      }
    }
    const reuseWindow = development && profileDir && previousProfile === profileDir;
    const session = profileDir ? await profileConnection(resources) : await createSession(resources);
    if (previous) {
      const history = join(base, 'history');
      mkdirSync(history, { recursive: true });
      privateJSON(join(history, 'run-' + randomUUID() + '.json'), previous);
    }
    current = {
      format: 'clutter-structured-run53',
      app,
      resources,
      session,
      windowId: reuseWindow ? previous.windowId : randomUUID(),
      ...(development ? {
        ...(profileDir ? { profileDir } : {}),
        nativeDigest,
        runtimeInputs: Object.fromEntries(
          graph.nodeInputs.map((name) => [name, inputs[name]])
        ),
      } : {}),
    };
    privateJSON(latest, current);
    privateJSON(join(directory, 'build-report.json'), {
      status: 'built-signed-not-native-qualified',
      runtime: process.version,
      compiler,
      dependencyProvenance: provenance,
      cargoAcquisition: acquisition,
      graph,
      compiledInputSha256: inputs,
      nativeSourceSha256: hash(
        readFileSync(join(source, 'src-tauri/src/main.rs'))
      ),
      native: 'not-run',
      performance: 'not-run',
    });
  }
  if (args.includes('--no-launch')) {
    console.log('Built and signature-verified. Native launch was not requested.');
    process.exit(0);
  }
  const m = readSession(current.session, current.resources);
  const stopDevelopmentOwner = async (previous = false) => {
    // A rebuild can change bundles while the previous owner is still running.
    const stopped = previous && previousOwner ? readSession(previousOwner.session, previousOwner.resources) : m;
    try {
      const statusResponse = await fetch('http://127.0.0.1:' + stopped.port + '/status', {
        headers: { authorization: 'Bearer ' + stopped.tokens.ui },
        signal: AbortSignal.timeout(1000),
      });
      if (!statusResponse.ok) throw Error('DEVELOPMENT_OWNER_IDENTITY');
      const status = await statusResponse.json();
      if ((stopped.profileDir ? status.sessionId !== stopped.id : status.spaceId !== stopped.spaceId) ||
          status.bundleId !== stopped.bundleId ||
          status.runtimeBundled !== true)
        throw Error('DEVELOPMENT_OWNER_IDENTITY');
      const response = await fetch('http://127.0.0.1:' + stopped.port + '/control', {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + stopped.tokens.admin,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ action: 'stop' }),
        signal: AbortSignal.timeout(2000),
      });
      if (!response.ok) throw Error('DEVELOPMENT_OWNER_STOP_REFUSED');
      // Wait for the exact owner's listener to close before reconnecting.
      for (let attempt = 0; attempt < 40; attempt++) {
        try {
          await fetch('http://127.0.0.1:' + stopped.port + '/status', {
            signal: AbortSignal.timeout(200),
          });
        } catch { return; }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw Error('DEVELOPMENT_OWNER_STILL_STOPPING');
    } catch (error) {
      if (error.cause?.code !== 'ECONNREFUSED') throw error;
    }
  };
  if (development) {
    await stopDevelopmentOwner(true);
    watcher = await watchFrontend(join(base, 'development-web'), () => {
      developmentState.restarting = true;
    }, { runtimeInputs: current.runtimeInputs });
  }
  const endpoint = await ensureOwner(current.resources, current.session, {
    developmentUrl: watcher?.url,
  });
  const selectedWindow = windowArguments(args.filter((arg) => arg !== '--dev')).windowId;
  const windowsDirectory = windowDirectory(base, current.session);
  const requested = selectedWindow
    ? readWindowRecord(windowsDirectory, selectedWindow)
    : null;
  const host = {
    url: endpoint.url + '/',
    token: m.tokens.ui,
    spaceId: m.spaceId,
    windowId: requested?.windowId ?? current.windowId,
    initialPageId: requested?.initialPageId ?? null,
    initialSpaceId: requested?.initialSpaceId ?? null,
    windowsDirectory,
    bootNonce: randomUUID(),
    ...(development ? { development: true } : {}),
  };
  host.script = bootstrap(host, {
    caretTrace: process.env.CLUTTER_CARET_TRACE === '1',
  });
  const config = join(base, 'host-' + randomUUID() + '.json');
  privateJSON(config, host);
  if (development) {
    try {
      await runDevelopment(current, config, latest, watcher, developmentState);
    } finally {
      await stopDevelopmentOwner();
    }
    // Successful dev launch is established by the supervised app, not spawning.
  } else {
    const executable = join(
      current.app,
      'Contents/MacOS/clutter-foundation-desktop'
    );
    const child = spawn(executable, ['--host-config', config], {
      detached: true,
      stdio: 'ignore',
    });
    child.on('error', () =>
      console.error('Native window could not start; existing session retained.')
    );
    child.unref();
    current.uiPid = child.pid;
    privateJSON(latest, current);
    console.log(
      JSON.stringify(
        {
          status: 'native-window-launched-not-qualified',
          runtime: process.version,
          owner: 'headless-existing-Core',
          session: m.profileDir ? 'local-profile' : 'disposable-session',
          native: 'awaiting-user-observation',
          next: 'Use the new window only after its editor is ready. No old profiling suite is needed.',
          report: latest,
        },
        null,
        2
      )
    );
  }
} catch (e) {
  console.error('Structured setup stopped: ' + e.message);
  console.error(
    'No native pass inferred. Existing sessions and previous builds retained.'
  );
  process.exitCode = 1;
} finally {
  await watcher?.dispose();
}
