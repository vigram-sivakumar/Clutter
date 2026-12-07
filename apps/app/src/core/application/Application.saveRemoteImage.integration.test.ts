import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { featureFlags } from '../featureFlags';

const appFetchMock = vi.fn();

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn().mockResolvedValue(undefined),
  isTauri: vi.fn().mockReturnValue(false),
}));
vi.mock('@shared/helpers/appFetch', () => ({
  appFetch: (url: string, init?: unknown) => appFetchMock(url, init),
}));

import { Application, SpaceQuiescedError } from './Application';
import type { InFlightPaths } from '../vault/providers/InFlightPaths';
import { PageCreator } from './page/PageCreator';
import { PageFactory } from './page/PageFactory';
import { DailyNoteService } from './daily-notes/DailyNoteService';
import { UuidGenerator } from '../shared/identity/UuidGenerator';
import { InMemoryVaultFileSystem } from '../vault/testing/InMemoryVaultFileSystem';
import { FakeIdGenerator } from '../vault/testing/FakeIdGenerator';
import { VaultScanner } from '../vault/ingest/VaultScanner';
import { VaultBuilder } from '../vault/ingest/VaultBuilder';

const ROOT = '/vault';
const URL_ = 'https://img.example.com/photo/abc.jpg';

const image = () =>
  new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), { status: 200, headers: { 'content-type': 'image/jpeg' } });

async function setup(files: Record<string, string>) {
  const fileSystem = new InMemoryVaultFileSystem(files);
  await fileSystem.createDirectory(ROOT);
  // The in-memory file system lists only directories that exist explicitly.
  for (const directory of ['Assets', 'Proj', 'Archive']) {
    await fileSystem.createDirectory(`${ROOT}/${directory}`);
  }
  const scan = await new VaultScanner(fileSystem).scan(ROOT);
  const { vault } = new VaultBuilder(new FakeIdGenerator()).build(scan);
  const application = new Application(vault, fileSystem);
  Reflect.set(application, 'rootPath', ROOT);
  application.attachVault(vault, new PageCreator(new UuidGenerator(), new PageFactory()), new DailyNoteService());
  return { application, vault, fileSystem };
}

const files = () => ({
  [`${ROOT}/A.md`]: `---\nid: page-a\ncover: ${URL_}\n---\nIntro ![a](${URL_}) and [a link](${URL_})\n`,
  [`${ROOT}/B.md`]: `---\nid: page-b\n---\nOnly ![b](${URL_}) here\n`,
  [`${ROOT}/Hidden.md`]: `---\nid: page-h\ncover: ${URL_}\ncoverHidden: true\n---\nNo body image\n`,
  [`${ROOT}/Proj/.folder.md`]: `---\nid: folder-c\ncover: ${URL_}\n---\n`,
  [`${ROOT}/Assets/.keep`]: '',
});

describe('Application.saveRemoteImageToVault — real vault', () => {
  beforeEach(() => {
    featureFlags.remoteAssetsInCatalog = true;
    appFetchMock.mockReset();
    appFetchMock.mockImplementation(async () => image());
  });
  afterEach(() => {
    featureFlags.remoteAssetsInCatalog = false;
  });

  it('imports an explicit icon URL as a registered attachment without rewriting unrelated covers or links', async () => {
    const { application, vault, fileSystem } = await setup(files());
    await application.pageOperations.updateMetadata('page-a', { icon: '⭐' });
    await application.setResourceIconFromUpload('page', 'page-a', URL_);
    const page = vault.getPage('page-a')!;
    expect(page.metadata.icon).toBeNull();
    expect(page.metadata.iconImage).toMatch(/^Attachments\/.*\.jpg$/);
    expect(vault.getResourceByPath(ROOT + '/' + page.metadata.iconImage)?.kind).toBe('image');
    expect(await fileSystem.readFile(ROOT + '/A.md')).toContain('iconImage: ' + page.metadata.iconImage);
    expect(page.metadata.cover).toBe(URL_);
    expect(page.source.markdown).toContain(URL_);

    await application.setResourceIconFromUpload('folder', 'folder-c', URL_);
    const folder = vault.getFolder('folder-c')!;
    expect(folder.metadata.iconImage).toMatch(/^Attachments\/.*\.jpg$/);
    expect(folder.metadata.cover).toBe(URL_);
    expect(vault.getResourceByPath(ROOT + '/' + folder.metadata.iconImage)?.kind).toBe('image');
  });

  it('rejects a PDF response to an icon URL without replacing the current emoji', async () => {
    const { application, vault } = await setup(files());
    await application.pageOperations.updateMetadata('page-a', { icon: '⭐' });
    appFetchMock.mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'application/pdf' } }));
    await expect(application.setResourceIconFromUpload('page', 'page-a', URL_)).rejects.toThrow('supported image');
    expect(vault.getPage('page-a')?.metadata.icon).toBe('⭐');
    expect(vault.getPage('page-a')?.metadata.iconImage ?? null).toBeNull();
  });

  it('saves once, registers the file in the Vault, and rewrites covers + body images; links and hidden covers stay', async () => {
    const { application, vault, fileSystem } = await setup(files());

    const result = await application.saveRemoteImageToVault(URL_);

    // The file exists on disk AND in the Vault (so note images can resolve it).
    expect(await fileSystem.exists(result.assetPath)).toBe(true);
    expect(vault.getResourceByPath(result.assetPath)).toBeDefined();
    expect(result).toMatchObject({ rewritten: 4, failed: [], skippedArchived: 0, skippedHidden: 1, reusedExisting: false });

    const a = await fileSystem.readFile(`${ROOT}/A.md`);
    expect(a).toContain(`cover: ${result.reference}`);
    expect(a).toContain(`![a](${result.reference})`);
    expect(a).toContain(`[a link](${URL_})`); // a plain link is not an image use
    expect(await fileSystem.readFile(`${ROOT}/B.md`)).toContain(`![b](${result.reference})`);
    expect(await fileSystem.readFile(`${ROOT}/Proj/.folder.md`)).toContain(`cover: ${result.reference}`);
    expect(await fileSystem.readFile(`${ROOT}/Hidden.md`)).toContain(`cover: ${URL_}`);
  });

  it('an already-open note reflects the rewrite in its live editor session, and keeps it after navigating away and back', async () => {
    const { application, vault, fileSystem } = await setup(files());
    await application.pageOperations.open('page-b');
    const session = application.pageOperations.getSession('page-b')!;
    expect(session.currentRevision.markdown).toContain(URL_);

    const result = await application.saveRemoteImageToVault(URL_);

    expect(session.currentRevision.markdown).toContain(`![b](${result.reference})`);
    expect(session.currentRevision.markdown).not.toContain(URL_);

    // Let the session's autosave persist, then "navigate away and back" (close + reopen).
    await application.pageOperations.flushAll(2000);
    application.pageOperations.close('page-b');
    await application.pageOperations.open('page-b');

    expect(application.pageOperations.getSession('page-b')!.currentRevision.markdown).toContain(result.reference);
    expect(vault.getPage('page-b')!.source.markdown).toContain(result.reference);
    expect(await fileSystem.readFile(`${ROOT}/B.md`)).toContain(result.reference);
  });

  it('an open note using the image as both cover and body ends with both rewritten, in the editor and on disk', async () => {
    const { application, vault, fileSystem } = await setup(files());
    await application.pageOperations.open('page-a');
    const session = application.pageOperations.getSession('page-a')!;

    const result = await application.saveRemoteImageToVault(URL_);
    await application.pageOperations.flushAll(2000);

    expect(session.currentRevision.markdown).toContain(`![a](${result.reference})`);
    expect(vault.getPage('page-a')!.metadata.cover).toBe(result.reference);
    const onDisk = await fileSystem.readFile(`${ROOT}/A.md`);
    expect(onDisk).toContain(`cover: ${result.reference}`);
    expect(onDisk).toContain(`![a](${result.reference})`);
    expect(onDisk).not.toContain(`![a](${URL_})`);
  });

  it('the Assets catalog moves from one remote asset to one local asset carrying every use', async () => {
    const { application } = await setup(files());
    const remote = () => application.membershipSelector.getAllAssets().filter((a) => a.source === 'remote');
    expect(remote()).toHaveLength(1);

    const result = await application.saveRemoteImageToVault(URL_);

    const assets = application.membershipSelector.getAllAssets();
    expect(assets.filter((a) => a.source === 'remote')).toHaveLength(0);
    const local = assets.filter((a) => a.source === 'local' && a.resource.path === result.assetPath);
    expect(local).toHaveLength(1);
    expect(local[0]!.references.map((r) => `${r.usage}:${r.referrer.id}`).sort()).toEqual(
      ['cover:folder-c', 'cover:page-a', 'embed:page-a', 'embed:page-b'].sort()
    );
  });

  it('names the saved file after the display text typed in the Markdown', async () => {
    const { application, vault } = await setup({
      ...files(),
      [`${ROOT}/A.md`]: `---\nid: page-a\n---\n![Mountain at dawn](${URL_})\n`,
    });

    const result = await application.saveRemoteImageToVault(URL_);

    expect(result.reference).toBe('Assets/Mountain at dawn.jpg');
    expect(vault.getResourceByPath(`${ROOT}/Assets/Mountain at dawn.jpg`)!.name).toBe('Mountain at dawn.jpg');
  });

  it('a cover-only image (no display text) is named from its URL', async () => {
    const { application } = await setup({
      [`${ROOT}/A.md`]: `---\nid: page-a\ncover: ${URL_}\n---\nbody\n`,
      [`${ROOT}/Assets/.keep`]: '',
    });

    expect((await application.saveRemoteImageToVault(URL_)).reference).toBe('Assets/abc.jpg');
  });

  it('two different images with the same display text get "Name" and "Name 2"', async () => {
    const other = 'https://img.example.com/photo/other.jpg';
    appFetchMock.mockImplementation(async (url: string) =>
      url === other
        ? new Response(new Uint8Array([1, 2, 3, 4]), { status: 200, headers: { 'content-type': 'image/jpeg' } })
        : image()
    );
    const { application } = await setup({
      ...files(),
      [`${ROOT}/A.md`]: `---\nid: page-a\n---\n![Team](${URL_}) ![Team](${other})\n`,
    });

    const first = await application.saveRemoteImageToVault(URL_);
    const second = await application.saveRemoteImageToVault(other);

    expect(first.reference).toBe('Assets/Team.jpg');
    expect(second.reference).toBe('Assets/Team 2.jpg');
  });

  it('concurrent clicks share one download and one rewrite', async () => {
    const { application } = await setup(files());

    const first = application.saveRemoteImageToVault(URL_);
    const second = application.saveRemoteImageToVault(URL_);
    const third = application.saveRemoteImageToVault(URL_);

    expect(second).toBe(first);
    expect(third).toBe(first);
    await first;
    expect(appFetchMock).toHaveBeenCalledTimes(1);
  });

  it('clicking again after success reuses the identical saved file and has nothing left to rewrite', async () => {
    // An archived note keeps the same display text, so the name is still discoverable after the active notes were rewritten.
    const { application, fileSystem } = await setup({
      ...files(),
      [`${ROOT}/Archive/Old.md`]: `---\nid: page-old\nstatus: archived\n---\nOld ![a](${URL_})\n`,
    });
    const first = await application.saveRemoteImageToVault(URL_);

    const again = await application.saveRemoteImageToVault(URL_);

    expect(again).toMatchObject({ reusedExisting: true, rewritten: 0, reference: first.reference });
    expect(appFetchMock).toHaveBeenCalledTimes(2); // downloaded again to compare bytes, never written again
    expect((await fileSystem.readDirectory(`${ROOT}/Assets`)).filter((e) => e.name.endsWith('.jpg'))).toHaveLength(1);
  });

  it.each([
    ['a 404', () => new Response('nope', { status: 404 })],
    ['a 403', () => new Response('nope', { status: 403 })],
    ['an HTML page', () => new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } })],
  ])('%s changes nothing: no file, no rewritten note', async (_name, response) => {
    appFetchMock.mockImplementation(async () => response());
    const { application, fileSystem } = await setup(files());
    const before = await fileSystem.readFile(`${ROOT}/A.md`);

    await expect(application.saveRemoteImageToVault(URL_)).rejects.toThrow();

    expect(await fileSystem.readFile(`${ROOT}/A.md`)).toBe(before);
    expect((await fileSystem.readDirectory(`${ROOT}/Assets`)).filter((e) => e.name.endsWith('.jpg'))).toHaveLength(0);
  });

  it('a network failure changes nothing, and a later retry can succeed', async () => {
    appFetchMock.mockRejectedValueOnce(new TypeError('Load failed'));
    const { application, fileSystem } = await setup(files());

    await expect(application.saveRemoteImageToVault(URL_)).rejects.toThrow(/Load failed/);
    expect(await fileSystem.readFile(`${ROOT}/B.md`)).toContain(URL_);

    const retry = await application.saveRemoteImageToVault(URL_);
    expect(retry.rewritten).toBeGreaterThan(0);
  });

  it('if the saved file cannot be registered in the Vault, STOP: no note or folder is modified and the file stays', async () => {
    const { application, vault, fileSystem } = await setup(files());
    const before = {
      a: await fileSystem.readFile(`${ROOT}/A.md`),
      b: await fileSystem.readFile(`${ROOT}/B.md`),
      folder: await fileSystem.readFile(`${ROOT}/Proj/.folder.md`),
    };
    vi.spyOn(application.vaultSyncService, 'reconcileKnownPath').mockResolvedValue(undefined);

    await expect(application.saveRemoteImageToVault(URL_)).rejects.toThrow(/did not pick it up/);

    expect(await fileSystem.readFile(`${ROOT}/A.md`)).toBe(before.a);
    expect(await fileSystem.readFile(`${ROOT}/B.md`)).toBe(before.b);
    expect(await fileSystem.readFile(`${ROOT}/Proj/.folder.md`)).toBe(before.folder);
    expect(vault.getPage('page-a')!.metadata.cover).toBe(URL_);
    // The downloaded file is kept (no destructive cleanup), and a later retry reuses it.
    expect((await fileSystem.readDirectory(`${ROOT}/Assets`)).filter((e) => e.name.endsWith('.jpg'))).toHaveLength(1);
  });

  it('an archived note is left alone and counted', async () => {
    const { application, fileSystem } = await setup({
      ...files(),
      [`${ROOT}/Archive/Old.md`]: `---\nid: page-old\nstatus: archived\n---\nOld ![o](${URL_})\n`,
    });

    const result = await application.saveRemoteImageToVault(URL_);

    expect(result.skippedArchived).toBeGreaterThanOrEqual(1);
    expect(await fileSystem.readFile(`${ROOT}/Archive/Old.md`)).toContain(URL_);
  });
});

function ingressLatch() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  return { promise, release };
}

describe('ADR-083 admitted ingress and registration', () => {
  it('registers a local import before a waiting rename can move its containing folder', async () => {
    const { application, vault, fileSystem } = await setup(files());
    fileSystem.seedFile('/external/photo.png', 'photo bytes');
    const entered = ingressLatch();
    const proceed = ingressLatch();
    const copy = fileSystem.copyFile.bind(fileSystem);
    vi.spyOn(fileSystem, 'copyFile').mockImplementation(async (source, destination) => {
      entered.release();
      await proceed.promise;
      return copy(source, destination);
    });
    const move = fileSystem.moveFile.bind(fileSystem);
    const moving = vi.spyOn(fileSystem, 'moveFile').mockImplementation(async (from, to, options) => {
      expect(vault.getResourceByPath(ROOT + '/Proj/photo.png')).toBeDefined();
      return move(from, to, options);
    });

    const importing = application.importAsset('/external/photo.png', ROOT + '/Proj');
    await entered.promise;
    const rename = application.folderOperations.rename('folder-c', 'Renamed');
    try {
      await Promise.resolve();
      expect(moving).not.toHaveBeenCalled();
    } finally {
      proceed.release();
    }
    expect(await importing).toBe('Proj/photo.png');
    await rename;
    expect(vault.getResourceByPath(ROOT + '/Proj/photo.png')).toBeUndefined();
    expect(vault.getResourceByPath(ROOT + '/Renamed/photo.png')?.parentId).toBe('folder-c');
    expect(await fileSystem.readFile(ROOT + '/Renamed/photo.png')).toBe('photo bytes');
  });

  it('refuses an explicit destination superseded while import awaits admission', async () => {
    const { application, vault, fileSystem } = await setup(files());
    fileSystem.seedFile('/external/photo.png', 'photo bytes');
    const entered = ingressLatch();
    const proceed = ingressLatch();
    const move = fileSystem.moveFile.bind(fileSystem);
    vi.spyOn(fileSystem, 'moveFile').mockImplementation(async (from, to, options) => {
      entered.release();
      await proceed.promise;
      return move(from, to, options);
    });
    const copy = vi.spyOn(fileSystem, 'copyFile');
    const rename = application.folderOperations.rename('folder-c', 'Renamed');
    await entered.promise;
    const importing = application.importAsset('/external/photo.png', ROOT + '/Proj');
    const refusal = expect(importing).rejects.toThrow(/destination changed/);
    proceed.release();
    await Promise.all([rename, refusal]);
    expect(copy).not.toHaveBeenCalled();
    expect(vault.getFolder('folder-c')?.path).toBe(ROOT + '/Renamed');
    expect(await fileSystem.exists(ROOT + '/Proj/photo.png')).toBe(false);
    expect(await fileSystem.exists(ROOT + '/Renamed/photo.png')).toBe(false);
  });

  it('duplicates and persists a fresh id without receiving any watcher event', async () => {
    const { application, vault, fileSystem } = await setup(files());
    const original = await fileSystem.readFile(ROOT + '/A.md');
    const duplicate = vi.spyOn(fileSystem, 'duplicate');
    const id = await application.pageOperations.duplicate('page-a');
    const result = vault.getPage(id)!;
    expect(duplicate).toHaveBeenCalledOnce();
    expect(id).not.toBe('page-a');
    expect(result.path).toBe(ROOT + '/A copy.md');
    expect(result.source.markdown).toBe(vault.getPage('page-a')!.source.markdown);
    expect(await fileSystem.readFile(result.path)).toContain('id: ' + id);
    expect(await fileSystem.readFile(ROOT + '/A.md')).toBe(original);
  });

  it('does not replay or remove a completed duplicate when registration fails', async () => {
    const { application, fileSystem } = await setup(files());
    const original = await fileSystem.readFile(ROOT + '/A.md');
    const duplicate = vi.spyOn(fileSystem, 'duplicate');
    vi.spyOn(application.vaultSyncService, 'reconcileKnownPath').mockRejectedValueOnce(new Error('read refused'));
    await expect(application.pageOperations.duplicate('page-a')).rejects.toThrow(/written but not registered/);
    expect(duplicate).toHaveBeenCalledOnce();
    expect(await fileSystem.readFile(ROOT + '/A.md')).toBe(original);
    expect(await fileSystem.readFile(ROOT + '/A copy.md')).toBe(original);
    await application.vaultSyncService.reconcileKnownPath(ROOT + '/A copy.md');
    expect(application.vault.getPageByPath(ROOT + '/A copy.md')?.id).not.toBe('page-a');
  });

  it('does not hold the Space scope while a remote download is pending', async () => {
    const { application, vault } = await setup(files());
    const entered = ingressLatch();
    const proceed = ingressLatch();
    appFetchMock.mockReset();
    appFetchMock.mockImplementation(async () => {
      entered.release();
      await proceed.promise;
      return image();
    });
    const saving = application.saveRemoteImageToVault(URL_);
    await entered.promise;
    try {
      await application.pageOperations.rename('page-b', 'Renamed B');
      expect(vault.getPage('page-b')?.path).toBe(ROOT + '/Renamed B.md');
    } finally {
      proceed.release();
    }
    const result = await saving;
    expect(result.failed).toEqual([]);
    expect(vault.getPage('page-b')?.source.markdown).toContain(result.reference);
  });
});


describe('ADR-083 ingress ordering through Application', () => {
  const admissionOf = (application: Application): InFlightPaths => Reflect.get(application, 'inFlightPaths');

  it.each(['local', 'paste'] as const)('registers %s ingress before an archive or delete may validate changed descendants', async kind => {
    for (const structural of ['archive', 'delete'] as const) {
      const { application, vault, fileSystem } = await setup(files());
      fileSystem.seedFile('/external/photo.png', 'photo bytes');
      const entered = ingressLatch(), resume = ingressLatch();
      const copy = fileSystem.copyFile.bind(fileSystem);
      const write = fileSystem.writeBinaryFile.bind(fileSystem);
      vi.spyOn(fileSystem, 'copyFile').mockImplementation(async (from, to) => {
        entered.release(); await resume.promise; return copy(from, to);
      });
      vi.spyOn(fileSystem, 'writeBinaryFile').mockImplementation(async (path, bytes) => {
        entered.release(); await resume.promise; return write(path, bytes);
      });
      const importing = kind === 'local'
        ? application.importAsset('/external/photo.png', ROOT + '/Proj')
        : application.importPastedAsset('photo.png', 'image/png', new Uint8Array([65, 66]), ROOT + '/Proj');
      await entered.promise;
      const mutate = () => structural === 'archive'
        ? application.folderOperations.archive('folder-c')
        : application.folderOperations.delete('folder-c', { allowActive: true });
      const pending = mutate();
      const refusal = expect(pending).rejects.toThrow(/affected items changed/);
      try {
        await vi.waitFor(() => expect(admissionOf(application).pendingScopeCount).toBe(2));
        expect(vault.getResourceByPath(ROOT + '/Proj/photo.png')).toBeUndefined();
      } finally { resume.release(); }
      expect(await importing).toBe('Proj/photo.png');
      await refusal;
      expect(vault.getResourceByPath(ROOT + '/Proj/photo.png')?.parentId).toBe('folder-c');
      expect(await fileSystem.readFile(ROOT + '/Proj/photo.png')).toBe(kind === 'local' ? 'photo bytes' : 'AB');
      await mutate();
      if (structural === 'archive') {
        expect(vault.getResourceByPath(ROOT + '/Archive/Proj/photo.png')?.parentId).toBe('folder-c');
        expect(await fileSystem.readFile(ROOT + '/Archive/Proj/photo.png')).toBe(kind === 'local' ? 'photo bytes' : 'AB');
      } else {
        expect(vault.getFolder('folder-c')).toBeUndefined();
        expect(await fileSystem.exists(ROOT + '/Proj/photo.png')).toBe(false);
      }
      expect(admissionOf(application).pendingScopeCount).toBe(0);
    }
  });

  it.each(['archive', 'delete', 'rename'] as const)('refuses a queued paste when destination %s wins admission', async structural => {
    const { application, vault, fileSystem } = await setup(files());
    const entered = ingressLatch(), resume = ingressLatch();
    const move = fileSystem.moveFile.bind(fileSystem);
    const trash = fileSystem.trashFile.bind(fileSystem);
    vi.spyOn(fileSystem, 'moveFile').mockImplementation(async (from, to, options) => {
      if (from === ROOT + '/Proj') { entered.release(); await resume.promise; }
      return move(from, to, options);
    });
    vi.spyOn(fileSystem, 'trashFile').mockImplementation(async path => {
      if (path === ROOT + '/Proj') { entered.release(); await resume.promise; }
      return trash(path);
    });
    const write = vi.spyOn(fileSystem, 'writeBinaryFile');
    const mutation = structural === 'archive' ? application.folderOperations.archive('folder-c') :
      structural === 'delete' ? application.folderOperations.delete('folder-c', { allowActive: true }) :
      application.folderOperations.rename('folder-c', 'Renamed');
    await entered.promise;
    const importing = application.importPastedAsset('photo.png', 'image/png', new Uint8Array([65]), ROOT + '/Proj');
    const refusal = expect(importing).rejects.toThrow(/destination changed|archived folder/);
    try {
      await vi.waitFor(() => expect(admissionOf(application).pendingScopeCount).toBe(2));
      expect(write).not.toHaveBeenCalled();
    } finally { resume.release(); }
    await Promise.all([mutation, refusal]);
    expect(write).not.toHaveBeenCalled();
    expect(vault.getResourceByPath(ROOT + '/Proj/photo.png')).toBeUndefined();
    expect(await fileSystem.exists(ROOT + '/Proj/photo.png')).toBe(false);
    expect(admissionOf(application).pendingScopeCount).toBe(0);
  });

  it('holds binary ingress until same-scope registration and converges repeated external observations', async () => {
    const { application, vault, fileSystem } = await setup(files());
    const entered = ingressLatch(), resume = ingressLatch();
    const write = fileSystem.writeBinaryFile.bind(fileSystem);
    vi.spyOn(fileSystem, 'writeBinaryFile').mockImplementation(async (path, bytes) => {
      await write(path, bytes);
      entered.release();
      await resume.promise;
    });
    const importing = application.importPastedAsset('photo.png', 'image/png', new Uint8Array([65, 66]), ROOT + '/Proj');
    await entered.promise;
    const path = ROOT + '/Proj/photo.png';
    const observing = application.vaultSyncService.reconcileKnownPath(path);
    try {
      await vi.waitFor(() => expect(admissionOf(application).pendingScopeCount).toBe(2));
      expect(vault.getResourceByPath(path)).toBeUndefined();
    } finally { resume.release(); }
    expect(await importing).toBe('Proj/photo.png');
    const id = vault.getResourceByPath(path)?.id;
    expect(id).toBeDefined();
    await observing;
    await application.vaultSyncService.reconcileKnownPath(ROOT);
    expect(vault.getResourceByPath(path)?.id).toBe(id);
    expect([...vault.resources()].filter(resource => resource.path === path)).toHaveLength(1);
    expect(await fileSystem.readBinaryFile(path)).toEqual(new Uint8Array([65, 66]));
    expect(admissionOf(application).pendingScopeCount).toBe(0);
  });

  it('copies a cover from within the Space before a competing source-folder rename', async () => {
    const source = ROOT + '/Proj/source.png';
    const { application, vault, fileSystem } = await setup({ ...files(), [source]: 'photo bytes' });
    const entered = ingressLatch(), resume = ingressLatch();
    const copy = fileSystem.copyFile.bind(fileSystem);
    vi.spyOn(fileSystem, 'copyFile').mockImplementation(async (from, to) => {
      entered.release(); await resume.promise; return copy(from, to);
    });
    const importing = application.importCoverAsset(source);
    await entered.promise;
    const moving = application.folderOperations.rename('folder-c', 'Renamed');
    try {
      await vi.waitFor(() => expect(admissionOf(application).pendingScopeCount).toBe(2));
      expect(await fileSystem.exists(source)).toBe(true);
    } finally { resume.release(); }
    const reference = await importing;
    await moving;
    expect(reference).toBe('Attachments/source 2.png');
    expect(vault.getResourceByPath(ROOT + '/' + reference)).toBeDefined();
    expect(await fileSystem.readFile(ROOT + '/' + reference)).toBe('photo bytes');
    expect(await fileSystem.readFile(ROOT + '/Renamed/source.png')).toBe('photo bytes');
    expect(admissionOf(application).pendingScopeCount).toBe(0);
  });

  it.each(['paste', 'duplicate'] as const)('drains active %s and refuses new ingress before sealing the Space', async kind => {
    const { application, vault, fileSystem } = await setup(files());
    const entered = ingressLatch(), resume = ingressLatch();
    const write = fileSystem.writeBinaryFile.bind(fileSystem);
    const duplicate = fileSystem.duplicate.bind(fileSystem);
    vi.spyOn(fileSystem, 'writeBinaryFile').mockImplementation(async (path, bytes) => {
      entered.release(); await resume.promise; return write(path, bytes);
    });
    vi.spyOn(fileSystem, 'duplicate').mockImplementation(async (path, type) => {
      entered.release(); await resume.promise; return duplicate(path, type);
    });
    const seal = vi.fn();
    Reflect.set(application, 'sealFileSystem', seal);
    const work = kind === 'paste'
      ? application.importPastedAsset('photo.png', 'image/png', new Uint8Array([65]), ROOT + '/Proj')
      : application.pageOperations.duplicate('page-a');
    await entered.promise;
    const closing = application.quiesceForRename({ timeoutMs: 3000 });
    try {
      await expect(application.importAsset('/external/new.png')).rejects.toBeInstanceOf(SpaceQuiescedError);
      expect(seal).not.toHaveBeenCalled();
    } finally { resume.release(); }
    const result = await work;
    expect(await closing).toEqual({ ok: true });
    expect(seal).toHaveBeenCalledOnce();
    if (kind === 'paste') expect(vault.getResourceByPath(ROOT + '/' + result)).toBeDefined();
    else expect(vault.getPage(result)?.id).not.toBe('page-a');
    expect(admissionOf(application).pendingScopeCount).toBe(0);
  });

  it.each(['cover', 'paste'] as const)('rejects %s when its ensured folder disappears before the ensure result returns', async kind => {
    const { application, vault, fileSystem } = await setup(files());
    fileSystem.seedFile('/external/photo.png', 'photo bytes');
    const ensure = application.folderOperations.ensureReservedFolder.bind(application.folderOperations);
    vi.spyOn(application.folderOperations, 'ensureReservedFolder').mockImplementationOnce(async id => {
      const folder = await ensure(id);
      // Actual disk deletion and Sync reconciliation, before the caller
      // can capture the returned folder identity for its raw write.
      await fileSystem.trashFile(folder.path);
      await application.vaultSyncService.reconcileKnownPath(folder.path);
      return folder;
    });
    const copy = vi.spyOn(fileSystem, 'copyFile');
    const write = vi.spyOn(fileSystem, 'writeBinaryFile');
    const work = kind === 'cover' ? application.importCoverAsset('/external/photo.png') :
      application.importPastedAsset('photo.png', 'image/png', new Uint8Array([65]));
    await expect(work).rejects.toThrow(/destination changed/);
    expect(copy).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(vault.getFolderByPath(ROOT + '/Attachments')).toBeUndefined();
    expect(await fileSystem.exists(ROOT + '/Attachments/photo.png')).toBe(false);
    expect(admissionOf(application).pendingScopeCount).toBe(0);
  });

  it('refuses the obsolete source path when the in-Space source folder moves before cover copy', async () => {
    const source = ROOT + '/Proj/source.png';
    const { application, fileSystem } = await setup({ ...files(), [source]: 'photo bytes' });
    const entered = ingressLatch(), resume = ingressLatch();
    const move = fileSystem.moveFile.bind(fileSystem);
    vi.spyOn(fileSystem, 'moveFile').mockImplementation(async (from, to, options) => {
      if (from === ROOT + '/Proj') { entered.release(); await resume.promise; }
      return move(from, to, options);
    });
    const moving = application.folderOperations.rename('folder-c', 'Renamed');
    await entered.promise;
    const importing = application.importCoverAsset(source);
    const refusal = expect(importing).rejects.toThrow(/source file not found/);
    try {
      await vi.waitFor(() => expect(admissionOf(application).pendingScopeCount).toBeGreaterThan(1));
    } finally { resume.release(); }
    await Promise.all([moving, refusal]);
    expect(await fileSystem.readFile(ROOT + '/Renamed/source.png')).toBe('photo bytes');
    expect((await fileSystem.readDirectory(ROOT + '/Attachments')).filter(entry => entry.name.endsWith('.png'))).toEqual([]);
    expect(admissionOf(application).pendingScopeCount).toBe(0);
  });

  it('does not rewrite remote references after the registered resource is archived before the write', async () => {
    const { application, vault, fileSystem } = await setup(files());
    appFetchMock.mockReset();
    appFetchMock.mockImplementation(async () => image());
    const entered = ingressLatch(), resume = ingressLatch();
    const update = application.pageOperations.updateMetadata.bind(application.pageOperations);
    vi.spyOn(application.pageOperations, 'updateMetadata').mockImplementationOnce(async (...args) => {
      entered.release(); await resume.promise; return update(...args);
    });
    const saving = application.saveRemoteImageToVault(URL_);
    await entered.promise;
    try {
      const resource = [...vault.resources()].find(item => item.path.startsWith(ROOT + '/Assets/') && item.path.endsWith('.jpg'));
      expect(resource).toBeDefined();
      await application.resourceOperations.archiveResource(resource!.id);
    } finally { resume.release(); }
    const result = await saving;
    expect(result.failed.length).toBeGreaterThan(0);
    expect(result.rewritten).toBe(0);
    expect(await fileSystem.readFile(ROOT + '/A.md')).toContain(URL_);
    expect(await fileSystem.readFile(ROOT + '/B.md')).toContain(URL_);
    expect(await fileSystem.readFile(ROOT + '/Proj/.folder.md')).toContain(URL_);
    expect(await fileSystem.exists(result.assetPath)).toBe(false);
    expect(admissionOf(application).pendingScopeCount).toBe(0);
  });

});
