import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn().mockResolvedValue(undefined),
  isTauri: vi.fn().mockReturnValue(false),
}));

import { Application } from './Application';
import { PageCreator } from './page/PageCreator';
import { PageFactory } from './page/PageFactory';
import { DailyNoteService } from './daily-notes/DailyNoteService';
import { UuidGenerator } from '../shared/identity/UuidGenerator';
import { VaultBuilder, VaultScanner } from '../vault/ingest';
import { InMemoryVaultFileSystem } from '../vault/testing/InMemoryVaultFileSystem';
import { BrowserFileSystemWatcher } from '../vault/providers/BrowserFileSystemWatcher';
import type { VaultFileChange, VaultFileChangeListener } from '../vault/providers/VaultFileSystemWatcher';

const ROOT = '/vault';
const document = (id: string, body: string) => '---\nid: ' + id + '\n---\n' + body;
const body = '[[Old|label]] ![[Old#Heading]] [[Old#^block]] [[Other/Old]]';
const rewritten = '[[New|label]] ![[New#Heading]] [[New#^block]] [[Other/Old]]';

function latch() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  return { promise, release };
}

async function setup(files: Record<string, string> = {
  '/vault/Old.md': document('target', '# Heading\nBody ^block'),
  '/vault/Source.md': document('source', body),
}) {
  const disk = new InMemoryVaultFileSystem(files);
  await disk.createDirectory(ROOT);
  for (const path of Object.keys(files)) await disk.createDirectory(path.slice(0, path.lastIndexOf('/')));
  const { vault } = new VaultBuilder(new UuidGenerator()).build(await new VaultScanner(disk).scan(ROOT));
  const app = new Application(vault, disk);
  Reflect.set(app, 'rootPath', ROOT);
  Reflect.set(app, 'isRootConfirmedMissing', async () => false);
  const listeners = new Set<VaultFileChangeListener>();
  const subscribe = vi.spyOn(BrowserFileSystemWatcher.prototype, 'subscribe').mockImplementation(listener => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  });
  try {
    app.attachVault(vault, new PageCreator(new UuidGenerator(), new PageFactory()), new DailyNoteService());
  } finally {
    subscribe.mockRestore();
  }
  const feedback = vi.fn();
  app.folderOperations.pageReferenceFeedback = feedback;
  const emit = (event: VaultFileChange) => { for (const listener of [...listeners]) listener(event); };
  const move = async (from: string, to: string) => {
    await disk.moveFile(ROOT + '/' + from, ROOT + '/' + to);
    emit({ type: 'moved', fromPath: from, toPath: to });
  };
  const idle = async () => {
    // Application registration is synchronous before Sync's idle boundary.
    await app.vaultSyncService.whenIdle();
    const active = Reflect.get(app, 'activeWrites') as Set<Promise<unknown>>;
    await Promise.allSettled([...active]);
    await app.vaultSyncService.whenIdle();
  };
  return { app, disk, vault, feedback, emit, move, idle };
}

afterEach(() => vi.restoreAllMocks());

describe('ADR-084 external relocation through Application', () => {
  it.each(['paired', 'source-only', 'destination-first'] as const)(
    'durably rewrites exact links and embeds for a %s page relocation, once', async origin => {
      const { app, disk, vault, feedback, emit, idle } = await setup();
      const execute = vi.spyOn(app.pageOperations, 'rewriteReferences');
      await disk.moveFile(ROOT + '/Old.md', ROOT + '/New.md');
      if (origin === 'paired') emit({ type: 'moved', fromPath: 'Old.md', toPath: 'New.md' });
      else if (origin === 'source-only') emit({ type: 'deleted', path: 'Old.md' });
      else emit({ type: 'created', path: 'New.md', isDirectory: false });
      await idle();
      expect(vault.getPage('target')?.path).toBe(ROOT + '/New.md');
      expect(vault.getPage('source')?.source.markdown).toBe(rewritten);
      expect(await disk.readFile(ROOT + '/Source.md')).toContain(rewritten);
      expect(feedback).not.toHaveBeenCalled();
      emit({ type: 'moved', fromPath: 'Old.md', toPath: 'New.md' });
      await idle();
      expect(execute).toHaveBeenCalledTimes(1);
    }
  );

  it('rewrites a dirty open source using its live text without losing the user edit', async () => {
    const { app, disk, move, idle, feedback } = await setup();
    await app.pageOperations.open('source');
    app.pageOperations.commitEdit('source', body + '\nUser text');
    await move('Old.md', 'New.md');
    await idle();
    const session = app.pageOperations.getSession('source')!;
    expect(session.currentRevision.markdown).toBe(rewritten + '\nUser text');
    expect(session.isDirty).toBe(false);
    expect(await disk.readFile(ROOT + '/Source.md')).toContain(rewritten + '\nUser text');
    expect(feedback).not.toHaveBeenCalled();
  });

  it('rewrites a compound folder relocation with actual descendant destinations in one source save', async () => {
    const { app, disk, emit, idle, vault, feedback } = await setup({
      '/vault/Box/.folder.md': document('box', ''),
      '/vault/Box/Keep.md': document('keep', 'Keep'),
      '/vault/Box/Deep.md': document('deep', 'Deep'),
      '/vault/Source.md': document('source', '[[Box/]] [[Box/Keep]] ![[Box/Deep]]'),
    });
    const execute = vi.spyOn(app.pageOperations, 'rewriteReferences');
    await disk.moveFile(ROOT + '/Box', ROOT + '/Renamed');
    await disk.moveFile(ROOT + '/Renamed/Deep.md', ROOT + '/Elsewhere.md');
    emit({ type: 'changed', path: '' });
    await idle();
    expect(vault.getPage('deep')?.path).toBe(ROOT + '/Elsewhere.md');
    expect(await disk.readFile(ROOT + '/Source.md')).toContain('[[Renamed/]] [[Renamed/Keep]] ![[Elsewhere]]');
    expect(execute).toHaveBeenCalledTimes(1);
    expect(feedback).not.toHaveBeenCalled();
  });

  it('does not run a second maintenance batch for an internal rename echo', async () => {
    const { app, disk, emit, idle } = await setup();
    const capture = vi.spyOn(app.pageOperations, 'captureExternalRelocationReferences');
    await app.pageOperations.rename('target', 'New');
    emit({ type: 'moved', fromPath: 'Old.md', toPath: 'New.md' });
    await idle();
    expect(capture).not.toHaveBeenCalled();
    expect(await disk.readFile(ROOT + '/Source.md')).toContain(rewritten);
  });

  it('reports unrepresentable targets through the existing incomplete feedback', async () => {
    const { disk, move, idle, feedback } = await setup();
    await move('Old.md', 'New#title.md');
    await idle();
    expect(await disk.readFile(ROOT + '/Source.md')).toContain(body);
    expect(feedback).toHaveBeenCalledWith(expect.objectContaining({
      complete: false, skipped: [expect.objectContaining({ pageId: 'source', reason: 'unsupported-title' })],
    }));
  });

  it.each(['reoccupied', 'superseded', 'changed-source'] as const)(
    'refuses stale %s evidence at the actual mutation boundary', async reason => {
      const { app, disk, move, idle, feedback } = await setup();
      const started = latch(), resume = latch();
      const original = app.pageOperations.rewriteReferences.bind(app.pageOperations);
      const spy = vi.spyOn(app.pageOperations, 'rewriteReferences').mockImplementationOnce(async (...args) => {
        started.release();
        await resume.promise;
        return original(...args);
      });
      await move('Old.md', 'New.md');
      await started.promise;
      try {
        if (reason === 'reoccupied') {
          disk.seedFile(ROOT + '/Old.md', document('replacement', 'Other'));
        } else if (reason === 'superseded') {
          await move('New.md', 'Final.md');
          await app.vaultSyncService.whenIdle();
        } else {
          disk.seedFile(ROOT + '/Source.md', document('source', body + '\nExternal edit'));
        }
      } finally {
        resume.release();
      }
      await idle();
      expect(spy).toHaveBeenCalled();
      expect(await disk.readFile(ROOT + '/Source.md')).toContain(body);
      if (reason === 'changed-source') expect(await disk.readFile(ROOT + '/Source.md')).toContain('External edit');
      expect(feedback).toHaveBeenCalledWith(expect.objectContaining({ complete: false }));
    }
  );

  it('includes a receipt delivered during normal close before sealing and disposing', async () => {
    const { app, disk, move } = await setup();
    const entered = latch(), resume = latch();
    const read = disk.readFile.bind(disk);
    let held = false;
    vi.spyOn(disk, 'readFile').mockImplementation(async path => {
      if (path === ROOT + '/New.md' && !held) {
        held = true;
        entered.release();
        await resume.promise;
      }
      return read(path);
    });
    const seal = vi.fn();
    Reflect.set(app, 'sealFileSystem', seal);
    await move('Old.md', 'New.md');
    await entered.promise;
    const closing = app.close();
    expect(seal).not.toHaveBeenCalled();
    resume.release();
    await closing;
    expect(await disk.readFile(ROOT + '/Source.md')).toContain(rewritten);
    expect(seal).toHaveBeenCalledOnce();
  });

  it('drains a registered continuation during quiesce before sealing', async () => {
    const { app, disk, move } = await setup();
    const entered = latch(), resume = latch();
    const original = app.pageOperations.rewriteReferences.bind(app.pageOperations);
    vi.spyOn(app.pageOperations, 'rewriteReferences').mockImplementationOnce(async (...args) => {
      entered.release();
      await resume.promise;
      return original(...args);
    });
    const seal = vi.fn();
    Reflect.set(app, 'sealFileSystem', seal);
    await move('Old.md', 'New.md');
    await entered.promise;
    const quiescing = app.quiesceForRename({ timeoutMs: 2000 });
    expect(seal).not.toHaveBeenCalled();
    resume.release();
    expect(await quiescing).toEqual({ ok: true });
    expect(await disk.readFile(ROOT + '/Source.md')).toContain(rewritten);
    expect(seal).toHaveBeenCalledOnce();
  });

  it('refuses a registered but not yet executed rewrite after root loss', async () => {
    const { app, disk, move, idle } = await setup();
    const entered = latch(), resume = latch();
    const original = app.pageOperations.rewriteReferences.bind(app.pageOperations);
    vi.spyOn(app.pageOperations, 'rewriteReferences').mockImplementationOnce(async (...args) => {
      entered.release();
      await resume.promise;
      return original(...args);
    });
    await move('Old.md', 'New.md');
    await entered.promise;
    Reflect.get(app, 'handleRootLost').call(app);
    resume.release();
    await idle();
    expect(await disk.readFile(ROOT + '/Source.md')).toContain(body);
  });
});
