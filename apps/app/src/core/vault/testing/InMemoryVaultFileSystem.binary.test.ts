import { describe, expect, it } from 'vitest';
import { InMemoryVaultFileSystem } from './InMemoryVaultFileSystem';

describe('InMemoryVaultFileSystem binary byte fidelity', () => {
  it('round-trips every byte value, including Windows-1252 control range', async () => {
    const disk = new InMemoryVaultFileSystem();
    const bytes = Uint8Array.from({ length: 256 }, (_, index) => index);
    await disk.writeBinaryFile('/asset.bin', bytes);
    expect(await disk.readBinaryFile('/asset.bin')).toEqual(bytes);
  });

  it('preserves a large byte sequence through copy and move without altering the source', async () => {
    const disk = new InMemoryVaultFileSystem();
    const bytes = Uint8Array.from({ length: 200_003 }, (_, index) => index % 256);
    await disk.writeBinaryFile('/asset.bin', bytes);
    await disk.copyFile('/asset.bin', '/copy.bin');
    await disk.moveFile('/copy.bin', '/moved.bin', { noClobber: true });
    expect(await disk.readBinaryFile('/asset.bin')).toEqual(bytes);
    expect(await disk.readBinaryFile('/moved.bin')).toEqual(bytes);
    expect(await disk.exists('/copy.bin')).toBe(false);
  });
});
