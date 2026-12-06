// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSnapshotDisplay } from './SnapshotDisplay';

afterEach(() => vi.unstubAllGlobals());

describe('snapshot browser display resource', () => {
  it('retains one URL through preload release and revokes exactly once on owner disposal', async () => {
    const create = vi.fn(() => 'blob:shared');
    const revoke = vi.fn();
    vi.stubGlobal('URL', class extends URL { static createObjectURL = create; static revokeObjectURL = revoke; });
    const elements: { src: string; naturalWidth: number; naturalHeight: number; decode: () => Promise<void>; removeAttribute: (name: string) => void }[] = [];
    vi.stubGlobal('Image', class {
      constructor() {
        const element = { src: '', naturalWidth: 720, naturalHeight: 48,
          decode: vi.fn(async () => {}), removeAttribute: vi.fn() };
        elements.push(element);
        return element;
      }
    });
    const display = createSnapshotDisplay({ png: new Uint8Array([1]), width: 720, height: 48 });
    await display.preload();
    expect(elements[0]!.src).toBe('blob:shared');
    display.releaseDecoded();
    expect(elements[0]!.removeAttribute).toHaveBeenCalledWith('src');
    expect(revoke).not.toHaveBeenCalled();
    await display.preload();
    expect(elements[1]!.src).toBe('blob:shared');
    expect(create).toHaveBeenCalledOnce();
    display.dispose();
    display.dispose();
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:shared');
  });
});
