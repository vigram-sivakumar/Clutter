// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { useLayoutEffect, useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SnapshotConsumerContext, type SnapshotConsumer } from '@features/collection/snapshots/SnapshotConsumerContext';
import { WikiLinkWidget } from '@features/markdown/editor/codemirror/wikilink/WikiLinkWidget';
import type { WikiLinkResolution } from '@features/markdown/editor/codemirror/wikilink/wikiLinkResolution';
import { MarkdownBody } from './MarkdownBody';
import { WIKILINK_HOVER_DELAY_MS, type ResolveWikiLinkPreview } from './WikiLinkHoverPreview';

const service: SnapshotConsumer = {
  request: vi.fn(() => true),
  getState: () => ({ status: 'pending' }),
  getSnapshot: () => 0,
  subscribe: () => () => {},
  retainVisible: vi.fn(() => () => {}),
  reportImageFailure: vi.fn(),
};

const note = (pageId: string): WikiLinkResolution => ({
  status: 'resolved', pageId, displayLabel: 'Alias', icon: 'note', emoji: null, activate: vi.fn(),
});

function Widget({ resolution }: { resolution: WikiLinkResolution }) {
  const root = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const element = new WikiLinkWidget('Target', 'Alias', resolution).toDOM();
    root.current?.append(element);
    return () => element.remove();
  }, [resolution]);
  return <span ref={root} />;
}

const advance = (ms = WIKILINK_HOVER_DELAY_MS) => act(() => { vi.advanceTimersByTime(ms); });
const popup = () => document.querySelector('.wikilink-hover-preview');
const resolvePreview = vi.fn<ResolveWikiLinkPreview>(target => ({
  pageId: target.pageId, title: 'Real title', markdown: 'Body',
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class {
    constructor(private callback: IntersectionObserverCallback) {}
    observe() { this.callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver); }
    disconnect() {}
  });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

function mount(resolution: WikiLinkResolution = note('note-id'), enabled = true) {
  const result = render(
    <SnapshotConsumerContext.Provider value={enabled ? service : undefined}>
      <input aria-label="focus target" />
      <MarkdownBody resolveWikiLinkPreview={resolvePreview}>
        <Widget resolution={resolution} />
      </MarkdownBody>
    </SnapshotConsumerContext.Provider>);
  const link = result.container.querySelector<HTMLElement>('.tok-wikilink')!;
  return { ...result, link };
}

describe('WikiLink hover — shared passive preview', () => {
  it('opens the real note identity after delay, preserves focus and closes without intercepting click', () => {
    const { link, container } = mount();
    const input = container.querySelector('input')!;
    input.focus();
    const click = vi.fn();
    link.addEventListener('mousedown', click);
    fireEvent.mouseOver(link.querySelector('.tok-wikilink__title')!);
    advance(WIKILINK_HOVER_DELAY_MS - 1);
    expect(popup()).toBeNull();
    advance(1);
    expect(popup()).toHaveTextContent('Real title');
    expect(popup()).toHaveAttribute('aria-hidden', 'true');
    const card = popup()?.querySelector('.collection-card.note-preview-card');
    expect(card).not.toBeNull();
    expect(card).not.toHaveAttribute('role');
    expect(card).not.toHaveAttribute('tabindex');
    expect(card?.querySelector('.collection-card__header')).toHaveTextContent('Real title');
    expect(resolvePreview).toHaveBeenCalledWith({ pageId: 'note-id', path: 'Target', alias: 'Alias' });
    expect(service.request).toHaveBeenCalledWith('note-id', 'visible');
    expect(document.activeElement).toBe(input);
    fireEvent.mouseDown(link, { metaKey: true });
    expect(click).toHaveBeenCalledOnce();
    expect(popup()).toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it('cancels pending hover on exit, closes open preview on scroll and clears timers on navigation', () => {
    const { link, unmount } = mount();
    fireEvent.mouseOver(link);
    fireEvent.mouseOut(link, { relatedTarget: document.body });
    advance();
    expect(popup()).toBeNull();
    fireEvent.mouseOver(link);
    advance();
    expect(popup()).not.toBeNull();
    fireEvent.scroll(document);
    expect(popup()).toBeNull();
    fireEvent.mouseOver(link);
    unmount();
    advance();
    expect(popup()).toBeNull();
  });

  it('does not restart a hover when moving within a widget, or leave a stale preview when it is removed', async () => {
    const { link } = mount();
    const title = link.querySelector('.tok-wikilink__title')!;
    fireEvent.mouseOver(link);
    advance(200);
    fireEvent.mouseOut(link, { relatedTarget: title });
    fireEvent.mouseOver(title, { relatedTarget: link });
    advance(150);
    expect(popup()).not.toBeNull();
    await act(async () => { link.remove(); await Promise.resolve(); });
    expect(popup()).toBeNull();
  });

  it.each([
    { status: 'unresolved', displayLabel: 'Missing', activate: vi.fn() },
    { status: 'ambiguous', displayLabel: 'Ambiguous', activate: vi.fn() },
    { status: 'resolved', targetKind: 'folder', targetId: 'folder', displayLabel: 'Folder', icon: 'folder', emoji: null, activate: vi.fn() },
    { status: 'resolved', targetKind: 'image', targetId: 'asset', displayLabel: 'Asset', icon: 'image', emoji: null, activate: vi.fn() },
  ] satisfies WikiLinkResolution[])('never opens a preview for $displayLabel', resolution => {
    const { link } = mount(resolution);
    fireEvent.mouseOver(link);
    advance();
    expect(popup()).toBeNull();
    expect(service.request).not.toHaveBeenCalled();
    expect(resolution.activate).not.toHaveBeenCalled();
  });

  it.each([true, false])('keeps editor and hover sibling identities separate (enabled=%s)', enabled => {
    const first = note('first-target');
    const second = note('second-target');
    const third = note('third-target');
    const compose = (id: string, resolution: WikiLinkResolution) => (
      <SnapshotConsumerContext.Provider value={enabled ? service : undefined}>
        <MarkdownBody previewPageId={id} resolveWikiLinkPreview={resolvePreview}>
          <Widget key={id} resolution={resolution} />
        </MarkdownBody>
      </SnapshotConsumerContext.Provider>
    );
    const errors = vi.spyOn(console, 'error');
    try {
      const { container, rerender } = render(compose('a', first));
      const initial = container.querySelector<HTMLElement>('.tok-wikilink')!;
      fireEvent.mouseOver(initial);
      advance();
      if (enabled) expect(popup()).not.toBeNull();
      else expect(popup()).toBeNull();
      rerender(compose('b', second));
      expect(popup()).toBeNull();
      expect(initial.isConnected).toBe(false);
      expect(container.querySelectorAll('.tok-wikilink')).toHaveLength(1);
      const next = container.querySelector<HTMLElement>('.tok-wikilink')!;
      fireEvent.mouseOver(next);
      rerender(compose('c', third));
      advance();
      expect(popup()).toBeNull();
      expect(next.isConnected).toBe(false);
      expect(container.querySelectorAll('.tok-wikilink')).toHaveLength(1);
      expect(errors).not.toHaveBeenCalled();
    } finally {
      errors.mockRestore();
    }
  });

  it('keeps the production path unchanged while the snapshot gate is off', () => {
    const { link } = mount(note('note-id'), false);
    fireEvent.mouseOver(link);
    advance();
    expect(popup()).toBeNull();
    expect(service.request).not.toHaveBeenCalled();
  });
});
