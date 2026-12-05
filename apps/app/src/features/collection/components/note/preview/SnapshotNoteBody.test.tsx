// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SnapshotConsumerContext, type SnapshotConsumer } from '../../../snapshots/SnapshotConsumerContext';
import type { SnapshotState } from '../../../snapshots/SnapshotService';
import { SnapshotNoteBody } from './SnapshotNoteBody';
import { CollectionCard } from '../../card/CollectionCard';
import { toNoteCardProps } from '../toNoteCardProps';
import { noteEntry } from '../../../testing/collectionEntry';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function fixture() {
  let version = 0;
  let state: SnapshotState = { status: 'pending' };
  let callback: IntersectionObserverCallback | undefined;
  const listeners = new Set<() => void>();
  const request = vi.fn(() => true);
  const release = vi.fn();
  const retainVisible = vi.fn(() => release);
  const reportImageFailure = vi.fn();
  const create = vi.fn(() => 'blob:local-preview');
  const revoke = vi.fn();
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = create;
    static revokeObjectURL = revoke;
  });
  vi.stubGlobal('IntersectionObserver', class {
    constructor(fn: IntersectionObserverCallback) { callback = fn; }
    observe() {}
    disconnect() {}
  });
  const service: SnapshotConsumer = {
    request, retainVisible, reportImageFailure,
    getState: () => state,
    getSnapshot: () => version,
    subscribe: fn => { listeners.add(fn); return () => { listeners.delete(fn); }; },
  };
  return {
    service, request, create, revoke, retainVisible, release, reportImageFailure,
    visible(value: boolean) {
      act(() => callback?.([{ isIntersecting: value } as IntersectionObserverEntry], {} as IntersectionObserver));
    },
    publish(next: SnapshotState) {
      act(() => { state = next; version++; for (const fn of listeners) fn(); });
    },
  };
}
const ready = (): SnapshotState => ({
  status: 'ready', image: { png: new Uint8Array([1, 2, 3]), width: 720, height: 300 },
});

describe('snapshot note body', () => {
  it('requests only visible pending notes, preserves natural dimensions and revokes stale pixels', () => {
    const f = fixture();
    const { container, unmount } = render(
      <SnapshotConsumerContext.Provider value={f.service}>
        <SnapshotNoteBody pageId="a" markdown="Body" />
      </SnapshotConsumerContext.Provider>
    );
    expect(f.request).not.toHaveBeenCalled();
    expect(container.querySelector('.snapshot-note-body__skeleton')).not.toBeNull();
    f.visible(true);
    expect(f.request).toHaveBeenCalledWith('a', 'visible');
    expect(container.querySelector('.snapshot-note-body__skeleton')).not.toBeNull();
    f.publish(ready());
    expect(container.querySelector('img')).toHaveAttribute('src', 'blob:local-preview');
    expect(container.querySelector('img')).toHaveAttribute('width', '720');
    expect(container.querySelector('img')).toHaveAttribute('height', '300');
    expect(container.querySelector('img')).toHaveClass('snapshot-note-body__image--loading');
    expect(container.querySelector('.snapshot-note-body__skeleton')).not.toBeNull();
    fireEvent.load(container.querySelector('img')!);
    expect(container.querySelector('img')).not.toHaveClass('snapshot-note-body__image--loading');
    expect(container.querySelector('.snapshot-note-body__skeleton')).toBeNull();
    f.publish({ status: 'pending' });
    expect(container.querySelector('img')).toBeNull();
    expect(f.revoke).toHaveBeenCalledOnce();
    f.publish(ready());
    f.visible(false);
    expect(container.querySelector('img')).toBeNull();
    expect(f.revoke).toHaveBeenCalledTimes(2);
    expect(f.retainVisible).toHaveBeenCalledWith('a');
    expect(f.release).toHaveBeenCalledOnce();
    unmount();
  });

  it('leaves empty bodies blank but keeps the skeleton for failed or temporarily missing non-empty notes', () => {
    const f = fixture();
    const { container, rerender } = render(
      <SnapshotConsumerContext.Provider value={f.service}>
        <SnapshotNoteBody pageId="a" markdown=" " />
      </SnapshotConsumerContext.Provider>
    );
    f.visible(true);
    expect(f.request).not.toHaveBeenCalled();
    expect(container.querySelector('[data-snapshot-state="empty"]')).not.toBeNull();
    expect(container.querySelector('.snapshot-note-body__skeleton')).toBeNull();
    rerender(<SnapshotConsumerContext.Provider value={f.service}>
      <SnapshotNoteBody pageId="a" markdown="Body" />
    </SnapshotConsumerContext.Provider>);
    f.publish({ status: 'failed' });
    expect(container.querySelector('[data-snapshot-state="failed"]')).not.toBeNull();
    expect(container.querySelector('.snapshot-note-body__skeleton')).not.toBeNull();
    expect(container.querySelector('img, .note-page-canvas__page')).toBeNull();
    expect(container.textContent).toBe('');
    f.publish({ status: 'empty' });
    expect(container.querySelector('.snapshot-note-body__skeleton')).not.toBeNull();
  });

  it('keeps the skeleton on decode failure and reports the exact image to the owner', () => {
    const f = fixture();
    const { container } = render(<SnapshotConsumerContext.Provider value={f.service}>
      <SnapshotNoteBody pageId="a" markdown="Body" />
    </SnapshotConsumerContext.Provider>);
    f.visible(true);
    const first = ready();
    f.publish(first);
    fireEvent.error(container.querySelector('img')!);
    expect(f.reportImageFailure).toHaveBeenCalledWith('a', first.status === 'ready' ? first.image : undefined);
    expect(container.querySelector('.snapshot-note-body__skeleton')).not.toBeNull();
    f.publish({ status: 'failed' });
    expect(container.querySelector('img')).toBeNull();
    f.publish(ready());
    fireEvent.load(container.querySelector('img')!);
    expect(container.querySelector('.snapshot-note-body__skeleton')).toBeNull();
  });

  it('keeps loading before the service is attached', () => {
    const { container } = render(<SnapshotConsumerContext.Provider value={null}>
      <SnapshotNoteBody pageId="a" markdown="Body" />
    </SnapshotConsumerContext.Provider>);
    expect(container.querySelector('.snapshot-note-body__skeleton')).not.toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });

  it('uses the source-note id for matching entries and preserves card shell and activation', () => {
    const f = fixture();
    const onClick = vi.fn();
    const entry = { ...noteEntry({ id: 'n#tag-line-0', markdown: 'Body', title: 'Title', onClick }), noteId: 'n' };
    const { container } = render(
      <SnapshotConsumerContext.Provider value={f.service}>
        <CollectionCard {...toNoteCardProps(entry, { visible: ['name'], divider: true })} />
      </SnapshotConsumerContext.Provider>
    );
    f.visible(true);
    expect(f.request).toHaveBeenCalledWith('n', 'visible');
    const card = container.querySelector<HTMLElement>('.collection-card')!;
    expect(card.style.aspectRatio).toBe('4 / 5');
    expect(card.querySelector('.collection-card__divider')).not.toBeNull();
    f.publish(ready());
    expect(card).toHaveAttribute('role', 'button');
    expect(card).toHaveAttribute('tabindex', '0');
    expect([...container.querySelectorAll('[tabindex]')]).toEqual([card]);
    expect(card.querySelector('a, button, input, select, textarea, [role="button"], [tabindex], [contenteditable="true"]')).toBeNull();
    const raster = card.querySelector('img.snapshot-note-body__image')!;
    expect(raster).toBeInTheDocument();
    fireEvent.click(card);
    fireEvent.keyDown(card, { key: 'Enter' });
    fireEvent.keyDown(card, { key: ' ' });
    expect(onClick).toHaveBeenCalledTimes(3);
    onClick.mockClear();
    fireEvent.keyDown(raster, { key: 'Enter' });
    fireEvent.keyDown(raster, { key: ' ' });
    expect(onClick).not.toHaveBeenCalled();
  });
});
