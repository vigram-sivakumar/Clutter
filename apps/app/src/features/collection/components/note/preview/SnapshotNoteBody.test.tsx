// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SnapshotConsumerContext, type SnapshotConsumer } from '../../../snapshots/SnapshotConsumerContext';
import type { SnapshotState } from '../../../snapshots/SnapshotService';
import { SnapshotNoteBody } from './SnapshotNoteBody';
import { NotePreviewBody as NativeNotePreviewBody } from './NotePreviewBody.native';
import { NotePreviewCard } from './NotePreviewCard';
import { CollectionCard } from '../../card/CollectionCard';
import { toNoteCardProps } from '../toNoteCardProps';
import { noteEntry } from '../../../testing/collectionEntry';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
function expectCrossfade(container: HTMLElement) {
  expect(container.querySelector('.snapshot-note-body__image')).not.toHaveClass('snapshot-note-body__image--loading');
  expect(container.querySelector('.snapshot-note-body__image')).toHaveClass('snapshot-note-body__image--fading');
  expect(container.querySelector('.snapshot-note-body__skeleton-layer')).toHaveClass('snapshot-note-body__skeleton-layer--fading');
}
function finishCrossfade(container: HTMLElement) {
  expectCrossfade(container);
  advance(199);
  expect(container.querySelector('.snapshot-note-body__skeleton')).not.toBeNull();
  advance(1);
  expect(container.querySelector('.snapshot-note-body__skeleton')).toBeNull();
  expect(container.querySelector('.snapshot-note-body__image')).not.toHaveClass('snapshot-note-body__image--fading');
}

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
  display: { url: 'blob:local-preview' },
});

describe('snapshot note body', () => {
  it('requests only visible pending notes, preserves natural dimensions and detaches stale pixels without revoking the owner URL', () => {
    const f = fixture();
    const { container, unmount } = render(
      <SnapshotConsumerContext.Provider value={f.service}>
        <SnapshotNoteBody pageId="a" markdown="Body" />
      </SnapshotConsumerContext.Provider>
    );
    expect(f.request).not.toHaveBeenCalled();
    expect(container.querySelector('.snapshot-note-body__skeleton')).not.toBeNull();
    expect(Array.from(container.querySelectorAll('.snapshot-note-body__skeleton-group'), group => group.children.length)).toEqual([4, 2]);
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
    advance(999);
    expect(container.querySelector('img')).toHaveClass('snapshot-note-body__image--loading');
    expect(container.querySelector('.snapshot-note-body__skeleton')).not.toBeNull();
    advance(1);
    finishCrossfade(container);
    f.publish({ status: 'pending' });
    expect(container.querySelector('img')).toBeNull();
    expect(f.revoke).not.toHaveBeenCalled();
    f.publish(ready());
    f.visible(false);
    expect(container.querySelector('img')).toBeNull();
    expect(f.revoke).not.toHaveBeenCalled();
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
    advance(1000);
    finishCrossfade(container);
  });


  it('holds one continuous visible skeleton across retries and starts the fade immediately after a slow decode', () => {
    const f = fixture();
    const { container } = render(<SnapshotConsumerContext.Provider value={f.service}>
      <SnapshotNoteBody pageId="a" markdown="Body" />
    </SnapshotConsumerContext.Provider>);
    const skeleton = container.querySelector('.snapshot-note-body__skeleton');
    f.visible(true);
    advance(400);
    f.publish({ status: 'failed' });
    advance(300);
    f.publish(ready());
    expect(container.querySelector('.snapshot-note-body__skeleton')).toBe(skeleton);
    advance(600);
    fireEvent.load(container.querySelector('img')!);
    finishCrossfade(container);
  });

  it('does not add a hold or fade for a ready image already decoded at visible entry', () => {
    const f = fixture();
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(720);
    f.publish(ready());
    const { container } = render(<SnapshotConsumerContext.Provider value={f.service}>
      <SnapshotNoteBody pageId="a" markdown="Body" />
    </SnapshotConsumerContext.Provider>);
    f.visible(true);
    expect(container.querySelector('.snapshot-note-body__skeleton')).toBeNull();
    expect(container.querySelector('img')).not.toHaveClass('snapshot-note-body__image--loading');
    expect(container.querySelector('img')).not.toHaveClass('snapshot-note-body__image--fading');
  });

  it('reopens a current cached card with the same borrowed URL and no minimum hold even if DOM decode is asynchronous', () => {
    const f = fixture();
    f.publish(ready());
    const mount = () => render(<SnapshotConsumerContext.Provider value={f.service}>
      <SnapshotNoteBody pageId="a" markdown="Body" />
    </SnapshotConsumerContext.Provider>);
    const first = mount();
    f.visible(true);
    const url = first.container.querySelector('img')!.getAttribute('src');
    fireEvent.load(first.container.querySelector('img')!);
    expect(first.container.querySelector('.snapshot-note-body__skeleton')).toBeNull();
    first.unmount();
    const reopened = mount();
    expect(reopened.container.querySelector('img')).toHaveAttribute('src', url);
    f.visible(true);
    fireEvent.load(reopened.container.querySelector('img')!);
    expect(reopened.container.querySelector('.snapshot-note-body__skeleton')).toBeNull();
    expect(reopened.container.querySelector('img')).not.toHaveClass('snapshot-note-body__image--fading');
    expect(f.request).not.toHaveBeenCalled();
    expect(f.create).not.toHaveBeenCalled();
    expect(f.revoke).not.toHaveBeenCalled();
  });

  it('uses the ready raster before its returning visibility lease and retains the same DOM image during routine checks', () => {
    const f = fixture();
    const media = ready();
    if (media.status !== 'ready') throw new Error('Missing test raster');
    f.publish(media);
    const { container } = render(<SnapshotConsumerContext.Provider value={f.service}>
      <SnapshotNoteBody pageId="a" markdown="Body" />
    </SnapshotConsumerContext.Provider>);
    const image = container.querySelector('img')!;
    expect(image).toHaveAttribute('src', media.display?.url);
    f.visible(true);
    fireEvent.load(image);
    expect(f.retainVisible).toHaveBeenCalledWith('a');
    f.publish(media);
    expect(container.querySelector('img')).toBe(image);
    expect(container.querySelector('.snapshot-note-body__skeleton')).toBeNull();
    expect(f.request).not.toHaveBeenCalled();
  });

  it('hides known-invalidated media and immediately reveals the reused URL after proof and decode', () => {
    const f = fixture();
    const media = ready();
    if (media.status !== 'ready') throw new Error('Missing test raster');
    f.publish(media);
    const { container } = render(<SnapshotConsumerContext.Provider value={f.service}>
      <SnapshotNoteBody pageId="a" markdown="Body" />
    </SnapshotConsumerContext.Provider>);
    f.visible(true);
    fireEvent.load(container.querySelector('img')!);
    f.publish({ status: 'pending', revalidating: true });
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('[data-snapshot-revalidating="true"]')).not.toBeNull();
    f.publish(media);
    fireEvent.load(container.querySelector('img')!);
    expect(container.querySelector('.snapshot-note-body__skeleton')).toBeNull();
    expect(container.querySelector('img')).not.toHaveClass('snapshot-note-body__image--fading');
    expect(container.querySelector('img')).toHaveAttribute('src', media.display?.url);
  });

  it('cancels the hold and fade on invalidation and offscreen transitions without showing old pixels', () => {
    const f = fixture();
    const { container, unmount } = render(<SnapshotConsumerContext.Provider value={f.service}>
      <SnapshotNoteBody pageId="a" markdown="Body" />
    </SnapshotConsumerContext.Provider>);
    f.visible(true);
    f.publish(ready());
    fireEvent.load(container.querySelector('img')!);
    advance(500);
    f.publish({ status: 'pending' });
    expect(container.querySelector('img')).toBeNull();
    advance(500);
    expect(container.querySelector('.snapshot-note-body__skeleton')).not.toBeNull();
    f.publish(ready());
    fireEvent.load(container.querySelector('img')!);
    expectCrossfade(container);
    f.visible(false);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.snapshot-note-body__skeleton-layer')).not.toHaveClass('snapshot-note-body__skeleton-layer--fading');
    advance(200);
    expect(container.querySelector('.snapshot-note-body__skeleton')).not.toBeNull();
    f.visible(true);
    fireEvent.load(container.querySelector('img')!);
    expect(container.querySelector('img')).not.toHaveClass('snapshot-note-body__image--loading');
    expect(container.querySelector('.snapshot-note-body__skeleton')).toBeNull();
    unmount();
    expect(f.revoke).not.toHaveBeenCalled();
  });

  it('swaps immediately after the minimum hold with reduced motion, without a crossfade', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const f = fixture();
    const { container } = render(<SnapshotConsumerContext.Provider value={f.service}>
      <SnapshotNoteBody pageId="a" markdown="Body" />
    </SnapshotConsumerContext.Provider>);
    f.visible(true);
    f.publish(ready());
    fireEvent.load(container.querySelector('img')!);
    advance(999);
    expect(container.querySelector('.snapshot-note-body__skeleton')).not.toBeNull();
    advance(1);
    expect(container.querySelector('.snapshot-note-body__skeleton')).toBeNull();
    expect(container.querySelector('img')).not.toHaveClass('snapshot-note-body__image--fading');
  });

  it('a standalone raster body never mounts the browser Markdown painter', () => {
    const { container } = render(<SnapshotNoteBody pageId="a" markdown="Body" />);
    expect(container.querySelector('.snapshot-note-body__skeleton')).not.toBeNull();
    expect(container.querySelector('.scaled-canvas, .note-page-canvas__body, .cm-editor')).toBeNull();
  });

  it('the native build entry cannot select a browser painter even with an absent service', () => {
    const f = fixture();
    const { container, rerender } = render(<NativeNotePreviewBody pageId="a" markdown="Body" />);
    expect(container.querySelector('.snapshot-note-body__skeleton')).not.toBeNull();
    expect(container.querySelector('.scaled-canvas, .note-page-canvas__body, .cm-editor')).toBeNull();
    rerender(<SnapshotConsumerContext.Provider value={f.service}>
      <NativeNotePreviewBody pageId="a" markdown="Body" />
    </SnapshotConsumerContext.Provider>);
    f.visible(true);
    expect(f.request).toHaveBeenCalledWith('a', 'visible');
    f.publish(ready());
    expect(container.querySelector('img.snapshot-note-body__image')).not.toBeNull();
    expect(container.querySelector('.scaled-canvas, .note-page-canvas__body, .cm-editor')).toBeNull();
  });

  it('keeps loading before the service is attached', () => {
    const { container } = render(<SnapshotConsumerContext.Provider value={null}>
      <SnapshotNoteBody pageId="a" markdown="Body" />
    </SnapshotConsumerContext.Provider>);
    expect(container.querySelector('.snapshot-note-body__skeleton')).not.toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.scaled-canvas, .note-page-canvas__body, .cm-editor')).toBeNull();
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

describe('floating note preview snapshot consumer', () => {
  it('borrows the existing service by source id, keeps header and cover separate and releases on close', () => {
    const f = fixture();
    const { container, unmount } = render(<SnapshotConsumerContext.Provider value={f.service}>
      <NotePreviewCard pageId="source-note" title="Alias" markdown="Body"
        showHeader cover="cover.png" coverPositionAbove={25}
        resolvers={{ resolveCoverImage: () => 'asset://localhost/cover.png' }} />
    </SnapshotConsumerContext.Provider>);
    f.visible(true);
    expect(f.request).toHaveBeenCalledWith('source-note', 'visible');
    expect(f.retainVisible).toHaveBeenCalledWith('source-note');
    const card = container.querySelector<HTMLElement>('.note-preview-card.collection-card')!;
    expect(card).toHaveTextContent('Alias');
    expect(card.style.aspectRatio).toBe('4 / 5');
    const banner = card.querySelector<HTMLImageElement>('.collection-card__content > img.collection-image--banner')!;
    expect(banner).toHaveAttribute('src', 'asset://localhost/cover.png');
    expect(banner.style.objectPosition).toBe('50% 25%');
    expect(banner.nextElementSibling).toHaveClass('snapshot-note-body');
    expect(card.querySelector('.snapshot-note-body__cover, .note-page-canvas__cover')).toBeNull();
    expect(card).not.toHaveAttribute('role');
    expect(card).not.toHaveAttribute('tabindex');
    expect(Array.from(container.querySelectorAll('.snapshot-note-body__skeleton-group'), group => group.children.length)).toEqual([4, 2]);
    f.publish({ status: 'failed' });
    expect(container.querySelector('.snapshot-note-body__skeleton')).not.toBeNull();
    expect(container.querySelector('.note-preview-card__empty')).toBeNull();
    f.publish(ready());
    const raster = container.querySelector('img.snapshot-note-body__image')!;
    fireEvent.load(raster);
    advance(1000);
    finishCrossfade(container);
    expect(container.querySelector('.note-page-canvas__page, .cm-editor, [tabindex], button, a')).toBeNull();
    unmount();
    expect(f.release).toHaveBeenCalledOnce();
    expect(f.revoke).not.toHaveBeenCalled();
  });

  it('retains empty/unresolved behaviour and never requests an unresolved target', () => {
    const f = fixture();
    const { container, rerender } = render(<SnapshotConsumerContext.Provider value={f.service}>
      <NotePreviewCard pageId={null} title="Missing" />
    </SnapshotConsumerContext.Provider>);
    expect(container).toHaveTextContent('Empty note');
    expect(container.querySelector('.snapshot-note-body')).toBeNull();
    rerender(<SnapshotConsumerContext.Provider value={f.service}>
      <NotePreviewCard pageId="empty" title="Empty" markdown=" " />
    </SnapshotConsumerContext.Provider>);
    expect(container).toHaveTextContent('Empty note');
    expect(f.request).not.toHaveBeenCalled();
    expect(f.retainVisible).not.toHaveBeenCalled();
  });

  it('retains the non-native browser path and cover visibility without a second layout', () => {
    const { container } = render(<NotePreviewCard pageId="a" title="A" markdown="Body"
      cover="cover.png" coverHidden resolvers={{ resolveCoverImage: () => 'asset://localhost/cover.png' }} />);
    expect(container.querySelector('.collection-card__content > .note-page-canvas')).not.toBeNull();
    expect(container.querySelector('.collection-card__header')).toBeNull();
    expect(container.querySelector('.note-page-canvas__body')).toHaveTextContent('Body');
    expect(container.querySelector('img, .snapshot-note-body')).toBeNull();
  });
});
