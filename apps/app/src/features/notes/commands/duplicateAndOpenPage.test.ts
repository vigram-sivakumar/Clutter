import { describe, expect, it, vi } from 'vitest';
import { duplicateAndOpenPage } from './duplicateAndOpenPage';
import type { PageOperations } from '@core/application/page/PageOperations';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn().mockResolvedValue(undefined),
  isTauri: vi.fn().mockReturnValue(false),
}));

import { Application } from '@core/application/Application';
import { PageCreator } from '@core/application/page/PageCreator';
import { PageFactory } from '@core/application/page/PageFactory';
import { DailyNoteService } from '@core/application/daily-notes/DailyNoteService';
import { UuidGenerator } from '@core/shared/identity/UuidGenerator';
import { InMemoryVaultFileSystem } from '@core/vault/testing/InMemoryVaultFileSystem';
import { FakeIdGenerator } from '@core/vault/testing/FakeIdGenerator';
import { VaultScanner } from '@core/vault/ingest/VaultScanner';
import { VaultBuilder } from '@core/vault/ingest/VaultBuilder';

describe('duplicateAndOpenPage', () => {
  it('duplicates the page, then opens the resulting duplicate', async () => {
    const duplicate = vi.fn().mockResolvedValue('page-copy');
    const open = vi.fn().mockResolvedValue(undefined);
    const pageOperations = { duplicate, open } as unknown as PageOperations;

    await duplicateAndOpenPage(pageOperations, 'page-1');

    expect(duplicate).toHaveBeenCalledWith('page-1');
    expect(open).toHaveBeenCalledWith('page-copy');
    // open() is called with the *duplicate's* id, never the source's.
    expect(open).not.toHaveBeenCalledWith('page-1');
  });

  it('opens only after duplicate() resolves, using its returned id', async () => {
    const callOrder: string[] = [];
    const duplicate = vi.fn().mockImplementation(async () => {
      callOrder.push('duplicate');
      return 'page-copy';
    });
    const open = vi.fn().mockImplementation(async () => {
      callOrder.push('open');
    });
    const pageOperations = { duplicate, open } as unknown as PageOperations;

    await duplicateAndOpenPage(pageOperations, 'page-1');

    expect(callOrder).toEqual(['duplicate', 'open']);
  });
});

describe('duplicateAndOpenPage: end-to-end topbar scenario', () => {
  const ROOT = '/vault';

  async function setup() {
    const fileSystem = new InMemoryVaultFileSystem({
      [ROOT + '/Note A.md']: '---\nid: page-a\n---\nBody',
    });
    await fileSystem.createDirectory(ROOT);
    const scan = await new VaultScanner(fileSystem).scan(ROOT);
    const { vault } = new VaultBuilder(new FakeIdGenerator()).build(scan);
    const application = new Application(vault, fileSystem);
    Reflect.set(application, 'rootPath', ROOT);
    application.attachVault(
      vault,
      new PageCreator(new UuidGenerator(), new PageFactory()),
      new DailyNoteService()
    );
    return {
      vault,
      workspace: application.workspace,
      pageOperations: application.pageOperations,
    };
  }

  it('Note A open, topbar-duplicating Note A opens the resulting copy', async () => {
    const { vault, workspace, pageOperations } = await setup();

    // Note A is the currently open page — the topbar's Duplicate targets it.
    workspace.openPage('page-a');
    expect(workspace.activePageId).toBe('page-a');

    await duplicateAndOpenPage(pageOperations, 'page-a');

    const copyId = vault.getPageByPath(`${ROOT}/Note A copy.md`)?.id;
    expect(copyId).toBeDefined();
    expect(copyId).not.toBe('page-a');
    // The copy is now open — not Note A, and not left unopened.
    expect(workspace.activePageId).toBe(copyId);
  });
});
