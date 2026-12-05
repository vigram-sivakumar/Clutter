// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SnapshotState } from '@features/collection/snapshots/SnapshotService';
import { attachSnapshotInspection } from './snapshotInspection';

function fixture() {
  const serviceListeners = new Set<() => void>();
  const sourceListeners = new Set<() => void>();
  const states = new Map<string, SnapshotState>();
  let active: string | undefined = 'a';
  const create = vi.fn(() => 'blob:local-snapshot');
  const revoke = vi.fn();
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = create;
    static revokeObjectURL = revoke;
  });
  const dispose = attachSnapshotInspection({
    getState: id => states.get(id) ?? { status: 'pending' },
    subscribe: listener => { serviceListeners.add(listener); return () => { serviceListeners.delete(listener); }; },
  }, () => active, listener => { sourceListeners.add(listener); return () => { sourceListeners.delete(listener); }; });
  const panel = document.querySelector<HTMLElement>('[data-snapshot-inspection]')!;
  const img = panel.querySelector('img')!;
  const publish = () => serviceListeners.forEach(listener => listener());
  const sourceChanged = () => sourceListeners.forEach(listener => listener());
  return {
    panel, img, create, revoke, dispose, serviceListeners, sourceListeners,
    setState(id: string, state: SnapshotState, source = false) {
      states.set(id, state);
      if (source) sourceChanged(); else publish();
    },
    switchTo(id: string | undefined) { active = id; sourceChanged(); },
  };
}
const ready = (): SnapshotState => ({
  status: 'ready', image: { width: 720, height: 96, png: new Uint8Array([1, 2, 3]) },
});

afterEach(() => { document.body.replaceChildren(); vi.unstubAllGlobals(); });

describe('local snapshot inspection', () => {
  it('observes the existing image, removes stale pixels on source change and revokes replaced URLs', () => {
    const f = fixture();
    expect(f.img.hidden).toBe(true);
    expect(f.panel.textContent).toContain('pending');
    const first = ready();
    f.setState('a', first);
    expect(f.img.hidden).toBe(false);
    expect(f.img.style.display).toBe('block');
    expect(f.img.getAttribute('src')).toBe('blob:local-snapshot');
    f.setState('a', first, true);
    expect(f.create).toHaveBeenCalledTimes(1);
    f.setState('a', { status: 'pending' }, true);
    expect(f.img.hasAttribute('src')).toBe(false);
    expect(f.img.hidden).toBe(true);
    expect(f.img.style.display).toBe('none');
    expect(f.revoke).toHaveBeenCalledOnce();
    f.setState('a', ready());
    expect(f.create).toHaveBeenCalledTimes(2);
    f.dispose();
    expect(f.revoke).toHaveBeenCalledTimes(2);
  });

  it('follows navigation and reports the previous note without painting its pixels', () => {
    const f = fixture();
    f.setState('a', ready());
    f.switchTo('b');
    expect(f.img.hidden).toBe(true);
    expect(f.panel.textContent).toContain('Previous note: ready');
    f.setState('a', { status: 'pending' });
    expect(f.panel.textContent).toContain('Previous note: pending');
    f.setState('a', ready());
    expect(f.panel.textContent).toContain('Previous note: ready');
    expect(f.create).toHaveBeenCalledTimes(1);
    f.setState('b', { status: 'empty' });
    expect(f.img.hidden).toBe(true);
    expect(f.panel.textContent).toContain('active: empty');
    f.dispose();
  });

  it('removes the panel, releases pixels and unsubscribes on Space teardown', () => {
    const f = fixture();
    f.setState('a', ready());
    f.dispose();
    f.dispose();
    expect(f.panel.isConnected).toBe(false);
    expect(f.revoke).toHaveBeenCalledOnce();
    expect(f.serviceListeners.size).toBe(0);
    expect(f.sourceListeners.size).toBe(0);
    f.setState('a', ready());
    expect(f.create).toHaveBeenCalledTimes(1);
  });
});
