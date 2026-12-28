import { observeTrafficLights } from './traffic-lights.mjs';
import { CoreClient, mediaReferencePath } from '@clutter/core';
import { createWorkspace, mountWelcome } from '@clutter/ui/app';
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
      'x-clutter-window-id': config.windowId,
    },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw Error('CONNECTION_UNAVAILABLE');
  return r.json();
});
const target = document.querySelector('#app');
if (config.titlebarOverlay) {
  const stop = observeTrafficLights(target, globalThis.__clutterSetTrafficLights);
  Object.defineProperty(globalThis, '__clutterSyncTrafficLights', { value: stop.refresh });
  addEventListener('pagehide', stop, { once: true });
}
const onStartupPhase = (event) => globalThis.__clutterHostEvent?.({ event });
let welcomeRoot;
let model;
let workspaceRoot;
let switching;
let creation;
let closing = false;

async function requestWorkspace(request) {
  const response = await fetch(config.url + '/workspace', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + config.token,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ ...request, windowId: config.windowId }),
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw Error('WORKSPACE_UNAVAILABLE');
  return result.value;
}

function buildWorkspace(space, initialPageId) {
  return createWorkspace(target, {
    client,
    ...config,
    showTabs: true,
    ...(space ? {
      spaceId: space.spaceId,
      spaceName: space.displayName,
      deferInitialEditor: true,
      initialPageId,
      onSwitchSpace: switchSpace,
      onCreateSpace: createProfileSpace,
      onUpdateSpace: updateSpaceAvatar,
      onRenameSpace: (spaceId, name, operationId) => changeProfileSpace({
        apiVersion: 1, method: 'space.rename', spaceId, name, operationId,
      }),
      onDeleteSpace: deleteProfileSpace,
    } : {}),
    mediaUrl,
    browseUnsplash,
    openUnsplashLink: globalThis.__clutterOpenUnsplashLink,
    onStartupPhase,
    reportDiagnostic: value => {
      const diagnostic = Object.fromEntries(Object.entries({ ...value, windowId: config.windowId })
        .filter(([, item]) => typeof item === 'string' && /^[a-zA-Z0-9_.:-]{1,128}$/.test(item)));
      console.error('[Clutter resource failure]', diagnostic);
      void fetch(config.url + '/diagnostics', {
        method: 'POST', headers: { authorization: 'Bearer ' + config.token, 'content-type': 'application/json' },
        body: JSON.stringify(diagnostic), signal: AbortSignal.timeout(2000),
      }).catch(() => {});
    },
    openWindow:
      typeof globalThis.__clutterOpenWindow === 'function'
        ? (request) => globalThis.__clutterOpenWindow(space
          ? { ...request, spaceId: space.spaceId }
          : request)
        : null,
    stateStore: {
      load: () => windowState({ action: 'read' }, space?.spaceId),
      save: (record) => windowState({ action: 'write', ...record }, space?.spaceId),
    },
  });
}

function showWorkspace(workspace) {
  welcomeRoot?.unmount();
  welcomeRoot = null;
  model = workspace.model;
  workspaceRoot = workspace.mount(workspaceRoot);
}

function startWorkspace(space = null, initialPageId = null) {
  const workspace = buildWorkspace(space, initialPageId);
  showWorkspace(workspace);
  // WindowWorkspace publishes failures for the rendered startup error frame.
  void model.start().catch(() => {});
}

async function createProfileSpace(name, operationId, avatar) {
  if (closing || creation || switching) return 'This window is busy. Try again.';
  const source = model;
  const request = client.execute({
    apiVersion: 1, method: 'space.create', name, operationId, ...(avatar ? { avatar } : {}),
  });
  creation = request;
  let result;
  try {
    result = await request;
  } finally {
    creation = undefined;
  }
  if (!result.ok) return result.error.code === 'OUTCOME_UNKNOWN'
    ? 'Couldn’t confirm creation. Try again.'
    : 'Couldn’t create the space. Try again.';

  const error = await switchSpace(result.value);
  if (error) {
    void source.refreshSpaces();
    return { error: 'Space created. ' + error, created: true };
  }
}

async function updateSpaceAvatar(spaceId, operationId, avatar) {
  return changeProfileSpace({
    apiVersion: 1, method: 'space.update', spaceId, operationId, patch: { avatar },
  });
}

async function changeProfileSpace(command) {
  if (closing || creation || switching) return 'This window is busy. Try again.';
  const source = model;
  const request = client.execute(command);
  creation = request;
  try {
    const result = await request;
    if (!result.ok) return result.error.code === 'OUTCOME_UNKNOWN'
      ? 'Couldn’t confirm the change. Try again.' : 'Couldn’t save the change. Try again.';
    await source.refreshSpaces();
  } finally {
    creation = undefined;
  }
}

async function deleteProfileSpace(spaceId, confirmationName, operationId) {
  if (closing || creation || switching) return 'This window is busy. Try again.';
  const source = model;
  const request = client.execute({
    apiVersion: 1, method: 'space.delete', spaceId, confirmationName, operationId,
  });
  creation = request;
  let result;
  try {
    result = await request;
  } finally {
    creation = undefined;
  }
  if (!result.ok) {
    if (result.error.code === 'SPACE_NAME_MISMATCH')
      return 'The Space name has changed. Enter its current name to confirm.';
    return result.error.code === 'OUTCOME_UNKNOWN'
      ? 'Couldn’t confirm deletion. Try again.' : 'Couldn’t delete the Space. Try again.';
  }
  await source.refreshSpaces();
}

let eventsController;
let eventsStopped = false;
let deletionActions = Promise.resolve();

async function connectWindowEvents() {
  let connected;
  const ready = new Promise(resolve => { connected = resolve; });
  void (async () => {
    while (!eventsStopped) {
      eventsController = new AbortController();
      try {
        const response = await fetch(config.url + '/window-events', {
          method: 'POST',
          headers: { authorization: 'Bearer ' + config.token, 'content-type': 'application/json' },
          body: JSON.stringify({ windowId: config.windowId, spaceId: model?.spaceId ?? null }),
          signal: eventsController.signal,
        });
        if (!response.ok || !response.body) throw Error('WINDOW_CONNECTION_UNAVAILABLE');
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let newline;
          while ((newline = buffer.indexOf('\n')) !== -1) {
            const event = JSON.parse(buffer.slice(0, newline));
            buffer = buffer.slice(newline + 1);
            if (event.type === 'connected') {
              connected();
              void model?.recoverResourceMutations().catch(()=>model?.notify('Could not reconcile the pending note change. Reconnect to retry.'));
            }
            if(event.type==='resources-prepare'){
              void (async()=>{
                const current=model,safe=current?.spaceId===event.spaceId ? await current.prepareResourceMutation(event.token,event.pageIds,event.creationOperationId) : false;
                const ack=await fetch(config.url+'/window-lifecycle',{method:'POST',headers:{authorization:'Bearer '+config.token,'content-type':'application/json'},body:JSON.stringify({windowId:config.windowId,token:event.token,safe})});
                if(!ack.ok)throw Error('SETTLEMENT_ACK_FAILED');
              })().catch(()=>eventsController?.abort());
            }
            if(event.type==='resources-finished'){
              deletionActions=deletionActions.then(()=>model?.spaceId===event.spaceId ? model.finishResourceMutation(event.token,event.unavailablePageIds):undefined)
                .catch(()=>eventsController?.abort());
            }
            if (event.type === 'space-deleted' && ['close', 'switch'].includes(event.action)) {
              deletionActions = deletionActions.then(() => applyDeletionAction(event)).catch(() => {
                model?.notify('Could not finish the window change. Reconnecting…');
                eventsController?.abort();
              });
            }
          }
        }
      } catch {
        if (!eventsStopped) model?.notify('Reconnecting to Clutter…');
      }
      if (!eventsStopped) await new Promise(resolve => setTimeout(resolve, 500));
    }
  })();
  return ready;
}

async function applyDeletionAction(event) {
  await creation?.catch(() => {});
  await switching?.catch(() => {});
  if (model?.spaceId !== event.spaceId) return;
  const source = model;
  switching = (async () => {
    await source.discardAfterSpaceDeletion();
    source.surfaces.destroy();
    workspaceRoot?.unmount();
    workspaceRoot = undefined;
    model = undefined;
    if (event.action === 'close') {
      clearInterval(poll);
      closing = true;
      if (typeof globalThis.__clutterCloseWindow === 'function') globalThis.__clutterCloseWindow();
      else globalThis.close();
    } else {
      await start(event.nextSpaceId);
    }
  })().finally(() => { switching = undefined; });
  return switching;
}

addEventListener('pagehide', () => {
  eventsStopped = true;
  eventsController?.abort();
});

// Stored media is displayed from same-origin owner URLs. The owner authorizes
// each request through Core (its UI replies carry the media session cookie);
// the WebView owns fetching, decoding and caching.
const mediaUrl = (reference) => mediaReferencePath(reference);

async function switchSpace(space) {
  if (model?.spaceId === space.spaceId) return;
  if (closing || creation || switching || !model?.ready) return 'This window is busy. Try again.';
  const source = model;
  switching = (async () => {
    const result = await source.prepareClose();
    if (!result.safe) {
      return 'Could not switch Spaces. Pending work needs to be saved or protected.';
    }

    let workspace;
    try {
      workspace = buildWorkspace(space);
      await workspace.model.start();
      try {
        await requestWorkspace({ action: 'select', spaceId: space.spaceId });
      } catch (error) {
        // The owner may have saved the selection even if its reply was lost.
        const selected = await requestWorkspace({ action: 'read', initialSpaceId: null });
        if (selected?.spaceId !== space.spaceId) throw error;
      }
    } catch {
      workspace?.model.surfaces.destroy();
      await source.resumeAfterRefusedClose();
      return 'Could not open that Space. This window is still in ' + source.spaceName + '.';
    }
    showWorkspace(workspace);
  })().finally(() => { switching = undefined; });
  return switching;
}

async function start(initialSpaceId = config.initialSpaceId ?? null) {
  if (config.spaceId !== null) {
    startWorkspace();
    return;
  }
  onStartupPhase('loading');
  try {
    const space = await requestWorkspace({ action: 'read', initialSpaceId });
    if (closing) return;
    if (space) {
      const initialPageId = initialSpaceId === null || space.spaceId === initialSpaceId
        ? config.initialPageId : null;
      startWorkspace(space, initialPageId);
    } else {
      welcomeRoot = mountWelcome(target, {
        titlebarOverlay: config.titlebarOverlay,
        onCreate(name, operationId, avatar) {
          if (closing) throw Error('WINDOW_CLOSING');
          if (!creation) {
            creation = requestWorkspace({ action: 'create', name, operationId, ...(avatar ? { avatar } : {}) })
              .then((space) => startWorkspace(space))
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
async function windowState(request, spaceId) {
  const r = await fetch(config.url + '/view-state', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + config.token,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ ...request, windowId: config.windowId, spaceId }),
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
    const source = model;
    if (source.spaceName !== undefined) {
      await source.refreshSpaces();
      if (!source.spaces.some(space => space.spaceId === source.spaceId)) return;
    }
    await source.sync();
  } catch {
    model?.notify('Connection unavailable. Pending work is retained.');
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
    if (switching) await switching;
    if (model && !(await model.resumeAfterRefusedClose())) return;
    clearInterval(poll);
    poll = setInterval(sync, 1000);
  },
  prepareClose: async () => {
    closing = true;
    if (creation) {
      await creation.catch(() => {});
      if (!closing) return { safe: false };
    }
    if (switching) {
      await switching;
      if (!closing) return { safe: false };
    }
    const result = model ? await model.prepareClose() : { safe: true };
    if (result.safe) clearInterval(poll);
    return result;
  },
};
void (async () => {
  if (config.spaceId === null) await connectWindowEvents();
  await start();
})();
