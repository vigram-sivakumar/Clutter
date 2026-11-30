import { describe, expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn().mockResolvedValue(undefined),
  isTauri: vi.fn().mockReturnValue(false),
}));

import { Application } from '../Application';
import { PageCreator } from './PageCreator';
import { PageFactory } from './PageFactory';
import { DailyNoteService } from '../daily-notes/DailyNoteService';
import { UuidGenerator } from '../../shared/identity/UuidGenerator';
import { InMemoryVaultFileSystem } from '../../vault/testing/InMemoryVaultFileSystem';
import { FakeIdGenerator } from '../../vault/testing/FakeIdGenerator';
import { VaultScanner } from '../../vault/ingest/VaultScanner';
import { VaultBuilder } from '../../vault/ingest/VaultBuilder';

const ROOT = '/vault';

function pageDocument(id: string, body = 'Content that must survive duplication.', extraFrontmatter = ''): string {
  return `---\nid: ${id}\n${extraFrontmatter}---\n${body}`;
}

// Exercise the actual Composition Root wiring, including the shared admission,
// source reader, write drain and explicit Sync registration. No watcher is
// started or manually emitted; duplicate() must settle independently of echoes.
async function setup(extraFrontmatter = '', extraFiles: Record<string, string> = {}) {
  const fileSystem = new InMemoryVaultFileSystem({
    [`${ROOT}/Idea.md`]: pageDocument('page-1', undefined, extraFrontmatter),
    ...extraFiles,
  });
  await fileSystem.createDirectory(ROOT);
  const scan = await new VaultScanner(fileSystem).scan(ROOT);
  const { vault } = new VaultBuilder(new FakeIdGenerator()).build(scan);
  const application = new Application(vault, fileSystem);
  Reflect.set(application, 'rootPath', ROOT);
  application.attachVault(vault, new PageCreator(new UuidGenerator(), new PageFactory()), new DailyNoteService());
  return { vault, fileSystem, workspace: application.workspace, pageOperations: application.pageOperations };
}

describe('PageOperations.duplicate', () => {
  it('duplicates a note into a new page with a fresh id, discoverable in the Vault with no caller-triggered refresh, without selecting or opening it', async () => {
    const { vault, fileSystem, workspace, pageOperations } = await setup();

    // A concrete "current selection" so we can prove duplicate() leaves it
    // alone — post-duplication navigation is the entry point's decision,
    // not this method's. See duplicateAndOpenPage.ts (topbar) and
    // Sidebar.Notes.tsx's onDuplicateNote (sidebar, deliberately unchanged).
    workspace.openPage('page-1');

    const newPageId = await pageOperations.duplicate('page-1');

    expect(newPageId).not.toBe('page-1');
    expect(vault.getPage(newPageId)?.path).toBe(`${ROOT}/Idea copy.md`);
    expect(await fileSystem.exists(`${ROOT}/Idea copy.md`)).toBe(true);
    expect(await fileSystem.readFile(`${ROOT}/Idea copy.md`)).toContain(
      'Content that must survive duplication.'
    );

    // The original is unchanged.
    expect(vault.getPage('page-1')?.path).toBe(`${ROOT}/Idea.md`);
    expect(await fileSystem.readFile(`${ROOT}/Idea.md`)).toBe(pageDocument('page-1'));

    // duplicate() itself never selects or opens the result — the current
    // selection is untouched.
    expect(workspace.activePageId).toBe('page-1');
  });

  it('carries the cover and its Unsplash credit into the copy (ADR-054)', async () => {
    const cover = 'https://images.unsplash.com/photo-a?ixid=1&w=1080';
    const credit = { name: 'Alex Doe', url: 'https://unsplash.com/@alex' };
    const { vault, fileSystem, pageOperations } = await setup(
      `cover: ${cover}\ncoverCredit: Alex Doe <https://unsplash.com/@alex>\n`
    );

    const newPageId = await pageOperations.duplicate('page-1');

    expect(vault.getPage(newPageId)!.metadata.cover).toBe(cover);
    expect(vault.getPage(newPageId)!.metadata.coverCredit).toEqual(credit);
    const copyText = await fileSystem.readFile(`${ROOT}/Idea copy.md`);
    expect(copyText).toContain(`cover: ${cover}`);
    expect(copyText).toContain('coverCredit: Alex Doe <https://unsplash.com/@alex>');
  });

  it('reassigns the frontmatter id when the copy collides with the source id, and persists the fix to disk', async () => {
    const { vault, fileSystem, pageOperations } = await setup();

    // Inspect the provider's raw copy before the real Sync registration repairs
    // its identity, without racing a timer or injecting a watcher notification.
    const duplicate = fileSystem.duplicate.bind(fileSystem);
    let rawCopy: string | undefined;
    const copySpy = vi.spyOn(fileSystem, 'duplicate').mockImplementation(async (source, kind) => {
      const destination = await duplicate(source, kind);
      rawCopy = await fileSystem.readFile(destination);
      return destination;
    });
    const newPageId = await pageOperations.duplicate('page-1');
    expect(copySpy).toHaveBeenCalledOnce();
    expect(rawCopy).toContain('id: page-1');

    expect(newPageId).not.toBe('page-1');
    expect(vault.getPage('page-1')).toBeDefined();
    expect(vault.getPage(newPageId)).toBeDefined();
    // The reassigned id was written back to the duplicate's own frontmatter.
    expect(await fileSystem.readFile(`${ROOT}/Idea copy.md`)).toContain(`id: ${newPageId}`);
    expect(await fileSystem.readFile(`${ROOT}/Idea.md`)).toContain('id: page-1');
  });

  it('avoids a name collision against an existing "<name> copy" page', async () => {
    const existing = pageDocument('page-existing-copy', 'Existing copy.');
    const { vault, fileSystem, pageOperations } = await setup('', {
      [`${ROOT}/Idea copy.md`]: existing,
    });

    const newPageId = await pageOperations.duplicate('page-1');

    expect(vault.getPage(newPageId)?.path).toBe(`${ROOT}/Idea copy 2.md`);
    // The pre-existing "copy" page is untouched.
    expect(vault.getPage('page-existing-copy')?.path).toBe(`${ROOT}/Idea copy.md`);
    expect(await fileSystem.readFile(`${ROOT}/Idea copy.md`)).toBe(existing);
  });

  it('duplicating a duplicate produces "copy 2", never "copy copy"', async () => {
    const { vault, pageOperations } = await setup();

    const firstCopyId = await pageOperations.duplicate('page-1');
    expect(vault.getPage(firstCopyId)?.path).toBe(`${ROOT}/Idea copy.md`);

    const secondCopyId = await pageOperations.duplicate(firstCopyId);

    expect(vault.getPage(secondCopyId)?.path).toBe(`${ROOT}/Idea copy 2.md`);
  });
});
