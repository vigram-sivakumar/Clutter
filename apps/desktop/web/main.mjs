import { CoreClient } from '@clutter/core';
import { mountWelcome, mountWorkspace } from '@clutter/ui/app';
const config = globalThis.__clutterHost;
if (
  !config ||
  config.url !== location.origin ||
  !config.token ||
  !config.windowId
)
  throw Error('HOST_BOOTSTRAP_REQUIRED');
const client = new CoreClient(async (command) => {
  const r = await fetch(config.url + '/api', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + config.token,
      'content-type': 'application/json',
    },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw Error('CONNECTION_UNAVAILABLE');
  return r.json();
});
const target = document.querySelector('#app');
const onStartupPhase = (event) => globalThis.__clutterHostEvent?.({ event });
let welcomeRoot;
let model;
let creation;
let closing = false;

async function requestWorkspace(request) {
  const response = await fetch(config.url + '/workspace', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + config.token,
      'content-type': 'application/json',
    },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw Error('WORKSPACE_UNAVAILABLE');
  return result.value;
}

function startWorkspace(space = null) {
  welcomeRoot?.unmount();
  welcomeRoot = null;
  ({ model } = mountWorkspace(target, {
    client,
    ...config,
    ...(space ? {
      spaceId: space.spaceId,
      spaceName: space.displayName,
      deferInitialEditor: true,
    } : {}),
    browseUnsplash,
    openUnsplashLink: globalThis.__clutterOpenUnsplashLink,
    onStartupPhase,
    openWindow:
      typeof globalThis.__clutterOpenWindow === 'function'
        ? (request) => globalThis.__clutterOpenWindow(request)
        : null,
    stateStore: {
      load: () => windowState({ action: 'read' }),
      save: (record) => windowState({ action: 'write', ...record }),
    },
  }));
  // WindowWorkspace publishes failures for the rendered startup error frame.
  void model.start().catch(() => {});
}

async function start() {
  if (config.spaceId !== null) {
    startWorkspace();
    return;
  }
  onStartupPhase('loading');
  try {
    const space = await requestWorkspace({ action: 'read' });
    if (closing) return;
    if (space) startWorkspace(space);
    else {
      welcomeRoot = mountWelcome(target, {
        titlebarOverlay: config.titlebarOverlay,
        onCreate(name) {
          if (closing) throw Error('WINDOW_CLOSING');
          if (!creation) {
            creation = requestWorkspace({ action: 'create', name })
              .then(startWorkspace)
              .finally(() => { creation = undefined; });
          }
          return creation;
        },
      });
      onStartupPhase('ready');
    }
  } catch {
    welcomeRoot = mountWelcome(target, {
      titlebarOverlay: config.titlebarOverlay,
      error: 'Could not open Clutter’s local data.',
    });
    onStartupPhase('error');
  }
}

async function browseUnsplash(request, signal) {
  const response = await fetch(config.url + '/unsplash', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + config.token,
      'content-type': 'application/json',
    },
    body: JSON.stringify(request),
    signal: signal ?? AbortSignal.timeout(10000),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw Error(result.error || 'failed');
  return result.value;
}
async function windowState(request) {
  const r = await fetch(config.url + '/view-state', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + config.token,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ ...request, windowId: config.windowId }),
    signal: AbortSignal.timeout(10000),
  });
  const result = await r.json();
  if (!r.ok || !result.ok) throw Error('WINDOW_STATE_UNAVAILABLE');
  return result.value;
}
let syncing = false;
const sync = async () => {
  if (syncing || !model?.ready || model.frozen) return;
  syncing = true;
  try {
    await model.sync();
  } catch {
    model.notify('Connection unavailable. Pending work is retained.');
  } finally {
    syncing = false;
  }
};
let poll = setInterval(sync, 1000);
addEventListener('focus', sync);
addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'r') {
    e.preventDefault();
    model?.notify('Close and reopen safely to reload this development build.');
  }
});
globalThis.clutterWindow = {
  resume: async () => {
    closing = false;
    if (model && !(await model.resumeAfterRefusedClose())) return;
    clearInterval(poll);
    poll = setInterval(sync, 1000);
  },
  prepareClose: async () => {
    closing = true;
    if (creation) await creation.catch(() => {});
    const result = model ? await model.prepareClose() : { safe: true };
    if (result.safe) clearInterval(poll);
    return result;
  },
};
void start();
