import { parseWindowState } from '../packages/ui/src/windowState.mjs';
// Disposable native-observation helper. Accepted content uses real bundled peers;
// actor-bound protection is read through the existing UI API. Never direct SQL.
import { mkdirSync, lstatSync, existsSync, readdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { pageContent } from '../packages/editor/src/schema.mjs';
import { qualifiedEngine } from '../packages/editor/src/backend.mjs';
import { WindowNavigation } from '../packages/ui/src/navigation.mjs';
import { windowDirectory, readWindowRecord } from '../apps/desktop/host/window-records.mjs';
import { readSession } from '../packages/desktop-runtime/src/host/session.mjs';
import { privateRead, privateWrite, bundledClient, peerRequest } from './check-clients.mjs';

const resetFlags = { failSaves: false, failProtection: false, failViewState: false };
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const requireThat = (value, code) => { if (!value) throw Error(code); };
const accepted = (reply) => { requireThat(reply?.ok === true, 'PEER_COMMAND_FAILED'); return reply.value; };
export const testProcessAlive = (pid, probe = process.kill) => {
  if (!Number.isSafeInteger(pid) || pid < 1) return false;
  try { probe(pid, 0); return true; } catch (error) {
    if (error.code === 'ESRCH') return false;
    if (['EPERM', 'EACCES'].includes(error.code))
      throw Error('TEST_PROCESS_PROBE_DENIED_RUN_CHECK_FROM_TERMINAL');
    throw error;
  }
};
function privateDirectory(path) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  const st = lstatSync(path);
  requireThat(st.isDirectory() && !st.isSymbolicLink() &&
    (process.platform === 'win32' || ((st.mode & 0o077) === 0 && st.uid === process.getuid())),
  'PRIVATE_CHECK_DIRECTORY_REQUIRED');
}
function target(locator) {
  const current = privateRead(locator);
  requireThat(current.format === 'clutter-structured-run53' &&
    typeof current.resources === 'string' && typeof current.session === 'string', 'WRONG_STRUCTURED_RUN');
  return current;
}
function identity(current) {
  const metadata = readSession(current.session, current.resources); // Canonical, private disposable session/bundle checks.
  requireThat(metadata.vaultDir && !metadata.profileDir, 'FRESH_EMPTY_DISPOSABLE_SPACE_REQUIRED');
  return {
    metadata,
    key: createHash('sha256').update(JSON.stringify([
      current.session, current.resources, metadata.spaceId, metadata.bundleId,
    ])).digest('hex'),
  };
}
function owner(current) {
  const result = bundledClient(current, ['--ensure']);
  const status = result.frames[0];
  requireThat(result.status === 0 && status?.ok && status.ready && status.runtimeBundled,
    'BUNDLED_OWNER_REQUIRED');
  return status;
}
function control(current, flags) {
  const result = bundledClient(current, ['--control', JSON.stringify(flags)]);
  requireThat(result.status === 0 && result.frames[0]?.ok === true, 'FAULT_CONTROL_FAILED');
}
function readBoth(plan, record) {
  const command = { apiVersion: 1, spaceId: plan.spaceId, method: 'page.read', pageId: record.pageId };
  const reads = ['cli', 'mcp'].map((mode) => accepted(peerRequest(plan.current, mode, command)));
  requireThat(reads[0].head === reads[1].head &&
    JSON.stringify(reads[0].content) === JSON.stringify(reads[1].content), 'CLIENT_ROOTS_DIFFER');
  return reads[0];
}
const text = (node) => typeof node.text === 'string' ? node.text : (node.content ?? []).map(text).join('\n');
const bodyText = (read) => read.content.value.content.slice(1).map(text).join('\n');
const recoveryPhases = ['prepare-recovery', 'verify-protected', 'restart-owner', 'verify-recovered'];
async function uiRead(plan, endpoint, request) {
  const m = readSession(plan.current.session, plan.current.resources);
  const response = await fetch(`http://127.0.0.1:${m.port}${endpoint}`, {
    method: 'POST', headers: {
      authorization: 'Bearer ' + m.tokens.ui, 'content-type': 'application/json',
    }, body: JSON.stringify(request), signal: AbortSignal.timeout(10000),
  });
  requireThat(response.ok, 'UI_RECOVERY_READ_FAILED');
  return accepted(await response.json());
}
async function protectionEvidence(plan) {
  const recovery = plan.recovery, note = recovery.note;
  requireThat(readBoth(plan, note).head === note.baselineHead, 'RECOVERY_BASELINE_ALREADY_CHANGED');
  const matches = [], directory = join(plan.current.session, 'window-state');
  // Window-state files contain only opaque layout/IDs. The owner port validates
  // each snapshot; shared navigation/scope code owns its interpretation.
  for (const file of readdirSync(directory).filter((name) => name.endsWith('.json'))) {
    const { windowId } = privateRead(join(directory, file));
    requireThat(typeof windowId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(windowId), 'SAVED_WINDOW_ID_REQUIRED');
    const state = await uiRead(plan, '/view-state', { action: 'read', windowId });
    requireThat(state.value, 'SAVED_WINDOW_LAYOUT_REQUIRED');
    const navigation = new WindowNavigation(() => { throw Error('READ_ONLY_NAVIGATION'); }, parseWindowState(JSON.parse(state.value)).navigation);
    for (const tab of navigation.tabs) for (const pane of tab.panes)
      if (navigation.page(pane) === note.pageId) matches.push({ state, navigation, tab, pane, windowId });
  }
  requireThat(matches.length === 1 && matches[0].tab.id !== matches[0].navigation.activeTab.id,
    'RECOVERY_NOTE_MUST_BE_IN_ONE_HIDDEN_TAB');
  const { state, navigation, tab, pane, windowId } = matches[0];
  // Reuse the UI's scope implementation without opening a context or a view.
  const { EditorWorkspace } = await import('../packages/ui/src/editor-workspace.mjs');
  const workspace = new EditorWorkspace({ client: null, spaceId: plan.spaceId,
    pageId: note.pageId, windowId });
  const { contextId } = await workspace.scope(navigation.viewKey(tab, pane));
  const draft = await uiRead(plan, '/api', { apiVersion: 1, spaceId: plan.spaceId,
    method: 'editor.recovery', pageId: note.pageId, contextId });
  requireThat(draft.baseHead === note.baselineHead && draft.head !== note.baselineHead && draft.generation > 0,
    'PENDING_PROTECTION_REQUIRED');
  const projected = qualifiedEngine.project({ pageId: note.pageId, kind: 'note', head: draft.head,
    bytes: Buffer.from(draft.payload, 'base64') });
  const body = bodyText(projected);
  requireThat(body.includes(note.baseline) && body.includes(note.marker), 'PROTECTED_UI_MARKER_REQUIRED');
  return { windowId, contextId, tabId: tab.id, paneId: pane.id, generation: draft.generation,
    head: draft.head, baseHead: draft.baseHead, windowStateRevision: state.revision };
}
function recoveryReopenCommand(plan, recordsDirectory) {
  const windowId = plan.recovery.protection.windowId;
  if (windowId === plan.recovery.current.windowId) return 'npm run desktop:reopen';
  // Native already persisted this child locator before showing its window.
  readWindowRecord(windowDirectory(resolve(recordsDirectory, '..'), plan.current.session), windowId);
  return 'npm run desktop:reopen -- --window-id ' + windowId;
}
async function runRecoveryPhase(phase, plan, path, current, recordsDirectory) {
  if (phase === 'prepare-recovery') {
    requireThat(plan.phase === 'verified-saved' && !plan.recovery, 'FINISH_PREVIOUS_CHECK_BEFORE_RECOVERY');
    requireThat(testProcessAlive(current.uiPid), 'LIVE_TEST_WINDOW_REQUIRED');
    requireThat(typeof current.windowId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(current.windowId),
      'MAIN_WINDOW_ID_REQUIRED');
    const running = owner(current);
    const recovery = plan.recovery = { phase: 'preparing', current, instanceId: running.instanceId,
      note: { title: 'Lifecycle — protected note', baseline: 'ACCEPTED RECOVERY', marker: 'PROTECTED DRAFT',
        pageId: 'lifecycle_' + randomUUID().replaceAll('-', ''), operationId: randomUUID() } };
    privateWrite(path, plan); // Preserve the reset target and fixture IDs before writes.
    try {
      const note = recovery.note;
      accepted(peerRequest(current, 'cli', { apiVersion: 1, spaceId: plan.spaceId,
        method: 'page.create', pageId: note.pageId, operationId: note.operationId, kind: 'note',
        content: pageContent(note.title, note.baseline), properties: {} }));
      note.baselineHead = readBoth(plan, note).head;
      privateWrite(path, plan);
      requireThat(testProcessAlive(current.uiPid), 'TEST_WINDOW_CLOSED_BEFORE_ARMING');
      control(current, { ...resetFlags, failSaves: true });
      recovery.phase = 'save-failure-armed';
      recovery.faultsDisabled = false;
      privateWrite(path, plan);
    } catch (error) {
      try { control(current, resetFlags); recovery.phase = 'preparation-failed-safe'; recovery.faultsDisabled = true; }
      catch { recovery.phase = 'reset-required'; }
      privateWrite(path, plan);
      throw error;
    }
    return { status: 'recovery-save-failure-armed', title: recovery.note.title,
      next: 'In the main window Refresh pages, open protected note, open clean peer in a new tab. Return to protected note and append PROTECTED DRAFT to its body. Switch to clean peer so protected note is hidden, then Cmd+Q. Report whether all windows close. Do not reopen yet.',
      reset: 'node tools/check-lifecycle.mjs --reset', native: 'requires-user-observation' };
  }
  const recovery = plan.recovery;
  requireThat(recovery, 'PREPARE_RECOVERY_FIRST');
  if (phase === 'verify-recovered') {
    requireThat(['owner-restarted', 'verified-recovered'].includes(recovery.phase), 'RESTART_OWNER_FIRST');
    requireThat(owner(current).instanceId === recovery.restartedInstanceId, 'RECOVERY_OWNER_CHANGED');
    const read = readBoth(plan, recovery.note), body = bodyText(read);
    requireThat(read.head !== recovery.note.baselineHead && body.includes(recovery.note.baseline) &&
      body.includes(recovery.note.marker), 'RECOVERED_UI_MARKER_NOT_SAVED');
    recovery.phase = 'verified-recovered';
    privateWrite(path, plan);
    return { status: 'recovered-save-verified', cliMcpAgree: true, protectedMarkerAccepted: true,
      nativeHiddenTabAndRecovery: 'requires-user-observation',
      scope: 'controlled graceful owner restart, not crash or power loss' };
  }
  // Never stop an owner while the original native process can still hold a draft.
  requireThat(!testProcessAlive(recovery.current.uiPid), 'CLOSE_ALL_TEST_WINDOWS_BEFORE_RECOVERY_CHECK');
  if (phase === 'verify-protected') {
    requireThat(['save-failure-armed', 'protection-verified'].includes(recovery.phase), 'RECOVERY_FAULT_CHECK_REQUIRED');
    requireThat(owner(current).instanceId === recovery.instanceId, 'OWNER_CHANGED_BEFORE_PROTECTION_CHECK');
    recovery.protection = await protectionEvidence(plan);
    const reopenCommand = recoveryReopenCommand(plan, recordsDirectory);
    recovery.phase = 'protection-verified';
    privateWrite(path, plan);
    return { status: 'hidden-protection-verified', acceptedBaselineUnchanged: true, cliMcpAgree: true,
      protectedUiMarkerPresent: true, hiddenTabIdentityRecorded: true,
      reopenCommand,
      next: 'Run --restart-owner while all test windows remain closed.', native: 'requires-user-observation' };
  }
  requireThat(['protection-verified', 'restart-requested'].includes(recovery.phase) && recovery.protection,
    'PROTECTION_EVIDENCE_REQUIRED_BEFORE_RESTART');
  const reopenCommand = recoveryReopenCommand(plan, recordsDirectory);
  if (recovery.phase === 'protection-verified')
    requireThat(JSON.stringify(await protectionEvidence(plan)) === JSON.stringify(recovery.protection),
      'PROTECTION_OR_WINDOW_IDENTITY_CHANGED');
  const running = owner(current);
  if (running.instanceId === recovery.instanceId) {
    recovery.phase = 'restart-requested';
    privateWrite(path, plan);
    const stopped = bundledClient(current, ['--control', 'stop']);
    requireThat(stopped.status === 0 && stopped.frames[0]?.ok, 'OWNER_STOP_NOT_CONFIRMED');
    const metadata = readSession(current.session, current.resources);
    let down = false;
    for (let n = 0; n < 60; n++) {
      try {
        const response = await fetch(`http://127.0.0.1:${metadata.port}/status`, {
          headers: { authorization: 'Bearer ' + metadata.tokens.automation }, signal: AbortSignal.timeout(200),
        });
        if (!response.ok) { down = true; break; }
      } catch { down = true; break; }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    requireThat(down, 'OWNER_STILL_STOPPING');
  } else requireThat(recovery.phase === 'restart-requested', 'OWNER_CHANGED_BEFORE_CONTROLLED_RESTART');
  const restarted = owner(current);
  requireThat(restarted.instanceId !== recovery.instanceId, 'OWNER_DID_NOT_RESTART');
  requireThat(JSON.stringify(await protectionEvidence(plan)) === JSON.stringify(recovery.protection),
    'PROTECTION_NOT_PRESERVED_AFTER_RESTART');
  control(current, resetFlags);
  recovery.restartedInstanceId = restarted.instanceId;
  recovery.faultsDisabled = true;
  recovery.phase = 'owner-restarted';
  privateWrite(path, plan);
  return { status: 'controlled-owner-restart-verified', newOwnerInstance: true, sameProtectedMarkerAndContext: true,
    faultsDisabled: true, reopenCommand,
    next: 'Run reopenCommand to restore the protected window. Select the protected-note tab, click Recover protected work, then Save. Report the native observation before --verify-recovered.',
    scope: 'graceful stop/restart only; no crash or power-loss claim' };
}
export async function runLifecycleCheck({ phase, locator, recordsDirectory }) {
  requireThat(['prepare', 'verify-refusal', 'reset', 'verify-saved', ...recoveryPhases].includes(phase), 'UNKNOWN_LIFECYCLE_PHASE');
  recordsDirectory = resolve(recordsDirectory);
  privateDirectory(recordsDirectory);
  const activeFile = join(recordsDirectory, 'active.json');
  const activePlan = () => {
    const active = privateRead(activeFile);
    requireThat(/^[a-f0-9]{64}$/.test(active.identity), 'INVALID_ACTIVE_CHECK');
    const path = join(recordsDirectory, active.identity, 'plan.json');
    const plan = privateRead(path);
    requireThat(plan.format === 'clutter-lifecycle-refusal' && plan.identity === active.identity &&
      identity(plan.current).key === active.identity, 'WRONG_ARMED_SESSION');
    return { plan, path };
  };
  if (phase === 'prepare') {
    if (existsSync(activeFile)) {
      const { plan } = activePlan();
      requireThat(['faults-disabled', 'verified-saved', 'preparation-failed-safe'].includes(plan.phase),
        'ACTIVE_CHECK_USE_RESET_FIRST');
      requireThat(!plan.recovery || plan.recovery.faultsDisabled, 'ACTIVE_RECOVERY_USE_RESET_FIRST');
    }
    const current = target(locator), { metadata, key } = identity(current);
    requireThat(testProcessAlive(current.uiPid), 'LIVE_TEST_WINDOW_REQUIRED');
    const running = owner(current);
    const command = (method, extra = {}) => ({ apiVersion: 1, spaceId: metadata.spaceId, method, ...extra });
    const listed = accepted(peerRequest(current, 'cli', command('page.list')));
    requireThat(listed.pages.length === 0 && !listed.next, 'FRESH_EMPTY_DISPOSABLE_SPACE_REQUIRED');
    const directory = join(recordsDirectory, key);
    privateDirectory(directory);
    const path = join(directory, 'plan.json');
    const plan = {
      format: 'clutter-lifecycle-refusal', identity: key, current,
      spaceId: metadata.spaceId, instanceId: running.instanceId, phase: 'preparing',
      notes: [
        { title: 'Lifecycle — clean peer', baseline: 'ACCEPTED PEER', marker: 'PEER RESUMED' },
        { title: 'Lifecycle — pending work', baseline: 'ACCEPTED DRAFT', marker: 'REFUSAL DRAFT' },
      ].map((note) => ({ ...note, pageId: 'lifecycle_' + randomUUID().replaceAll('-', ''), operationId: randomUUID() })),
    };
    privateWrite(path, plan);
    privateWrite(activeFile, { identity: key }); // Persist reset target before any mutation/fault.
    try {
      for (const note of plan.notes) {
        accepted(peerRequest(current, 'cli', command('page.create', {
          pageId: note.pageId, operationId: note.operationId, kind: 'note',
          content: pageContent(note.title, note.baseline), properties: {},
        })));
        note.baselineHead = readBoth(plan, note).head;
        privateWrite(path, plan);
      }
      requireThat(testProcessAlive(current.uiPid), 'TEST_WINDOW_CLOSED_BEFORE_ARMING');
      control(current, { ...resetFlags, failSaves: true, failProtection: true });
      plan.phase = 'faults-armed';
      privateWrite(path, plan);
    } catch (error) {
      try { control(current, resetFlags); plan.phase = 'preparation-failed-safe'; }
      catch { plan.phase = 'reset-required'; }
      privateWrite(path, plan);
      throw error;
    }
    return { status: 'faults-armed-awaiting-native-observation',
      titles: plan.notes.map((note) => note.title),
      next: 'Refresh pages. Open clean peer in one window and pending work in a new window. Append REFUSAL DRAFT to pending-work body. Use the quit entry named in the current checklist (Cmd+Q or Dock Quit), confirm both windows stay open and the draft remains, then append PEER RESUMED in clean-peer body. Run --verify-refusal before --reset.',
      reset: 'node tools/check-lifecycle.mjs --reset',
      native: 'not-verified-by-helper' };
  }
  const { plan, path } = activePlan();
  if (phase === 'reset') {
    // Deliberately use the saved armed session, not today's latest locator.
    control(plan.current, resetFlags);
    if (plan.recovery) plan.recovery.faultsDisabled = true;
    else plan.phase = 'faults-disabled';
    privateWrite(path, plan);
    return { status: 'faults-disabled', next: plan.recovery
      ? 'Save any open pending work. Keep recovery evidence; do not restart without --verify-protected.'
      : 'Click Save in both test windows, then run --verify-saved.',
      native: 'not-verified-by-helper' };
  }
  requireThat(identity(target(locator)).key === plan.identity, 'TEST_TARGET_CHANGED_USE_RESET');
  if (recoveryPhases.includes(phase)) return runRecoveryPhase(phase, plan, path, target(locator), recordsDirectory);
  if (phase === 'verify-refusal') {
    requireThat(plan.phase === 'faults-armed', 'ARMED_CHECK_REQUIRED');
    requireThat(testProcessAlive(plan.current.uiPid), 'ORIGINAL_TEST_PROCESS_EXITED');
    requireThat(owner(plan.current).instanceId === plan.instanceId, 'OWNER_RESTARTED_DURING_REFUSAL_CHECK');
    for (const note of plan.notes)
      requireThat(readBoth(plan, note).head === note.baselineHead, 'ACCEPTED_HEAD_CHANGED_WHILE_FAULTS_ARMED');
    plan.refusalEvidence = { sameOwner: true, originalUiProcessAlive: true, acceptedHeadsUnchanged: true,
      cliMcpAgree: true, nativeWindowRetentionAndEditability: 'requires-user-observation' };
    privateWrite(path, plan);
    return { status: 'refusal-data-checks-pass-awaiting-observation', ...plan.refusalEvidence,
      next: 'Run --reset, then Save in both windows and run --verify-saved.' };
  }
  requireThat(['faults-disabled', 'verified-saved'].includes(plan.phase), 'RESET_FAULTS_BEFORE_SAVE_VERIFICATION');
  requireThat(plan.refusalEvidence, 'REFUSAL_EVIDENCE_REQUIRED');
  for (const note of plan.notes) {
    const read = readBoth(plan, note);
    const body = read.content.value.content.slice(1).map(text).join('\n');
    requireThat(body.includes(note.baseline) && body.includes(note.marker) && read.head !== note.baselineHead,
      'RESUMED_UI_MARKER_NOT_SAVED');
  }
  plan.phase = 'verified-saved';
  privateWrite(path, plan);
  return { status: 'resumed-saves-verified', cliMcpAgree: true, bothUiMarkersSaved: true,
    nativeAllWindowQuitRefusal: 'requires-user-observation',
    next: 'Return the native observation. Protected-context/owner-restart recovery is a separate next check.' };
}
if (import.meta.main) {
  try {
    requireThat(process.argv.length === 3 &&
      ['prepare', 'verify-refusal', 'reset', 'verify-saved', ...recoveryPhases].some((phase) => process.argv[2] === '--' + phase),
      'USE_DOCUMENTED_LIFECYCLE_PHASE');
    const base = resolve(root, execFileSync('git', ['rev-parse', '--git-path', 'clutter-structured53'],
      { cwd: root, encoding: 'utf8' }).trim());
    console.log(JSON.stringify(await runLifecycleCheck({ phase: process.argv[2].slice(2),
      locator: join(base, 'latest.json'), recordsDirectory: join(base, 'lifecycle-check') }), null, 2));
  } catch (error) {
    console.error('Lifecycle check stopped: ' + error.message + '. If faults may be armed, use --reset.');
    process.exitCode = 1;
  }
}
