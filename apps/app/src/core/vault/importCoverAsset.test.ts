import { describe, expect, it } from 'vitest';

import { InMemoryVaultFileSystem } from './testing/InMemoryVaultFileSystem';
import { ensureAssetsDirectory } from './initialize/ensureAssetsDirectory';

const ROOT = '/vault';

describe('ensureAssetsDirectory', () => {
  it('creates Assets/ lazily when missing', async () => {
    const fileSystem = new InMemoryVaultFileSystem();

    await ensureAssetsDirectory(fileSystem, ROOT);

    expect(await fileSystem.exists(`${ROOT}/Assets`)).toBe(true);
  });

  it('is idempotent when Assets/ already exists', async () => {
    const fileSystem = new InMemoryVaultFileSystem();
    await fileSystem.createDirectory(`${ROOT}/Assets`);

    await ensureAssetsDirectory(fileSystem, ROOT);

    expect(await fileSystem.exists(`${ROOT}/Assets`)).toBe(true);
  });
});

describe('InMemoryVaultFileSystem.copyFile', () => {
  it('copies bytes without removing the source file', async () => {
    const fileSystem = new InMemoryVaultFileSystem();
    fileSystem.seedFile('/source/photo.png', 'bytes');

    await fileSystem.copyFile('/source/photo.png', `${ROOT}/Assets/photo.png`);

    expect(fileSystem.getFileSync('/source/photo.png')).toBe('bytes');
    expect(fileSystem.getFileSync(`${ROOT}/Assets/photo.png`)).toBe('bytes');
  });
});
