// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppThumbnail, useThumbnailLoadState } from './AppThumbnail';
import { createAppThumbnail } from './createAppThumbnail';

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('shared image identity', () => {
  it('uses the same frame, size and radius contract in React and DOM', () => {
    const props = { src: 'app://image.png', size: 40, radius: 10 };
    const { container } = render(<AppThumbnail {...props} />);
    const react = container.querySelector<HTMLElement>('.app-thumbnail')!;
    const dom = createAppThumbnail(props);
    expect(react.className).toBe(dom.className);
    expect(react.style.getPropertyValue('--thumbnail-size')).toBe('40px');
    expect(react.style.getPropertyValue('--thumbnail-size')).toBe(dom.style.getPropertyValue('--thumbnail-size'));
    expect(react.style.getPropertyValue('--thumbnail-radius')).toBe(dom.style.getPropertyValue('--thumbnail-radius'));
    for (const frame of [react, dom]) {
      expect(frame.className).toBe('app-thumbnail');
      const img = frame.querySelector('img')!;
      expect(img).toHaveAttribute('alt', '');
      expect(img).toHaveAttribute('draggable', 'false');
      fireEvent.load(img);
      expect(frame.dataset.thumbnailState).toBe('loaded');
    }
  });

  it('shows a loading fallback when requested, removes it on load and retries a changed source', () => {
    const { container, rerender } = render(<AppThumbnail src="old.png" fallback="A" showFallbackWhileLoading />);
    expect(container.textContent).toBe('A');
    fireEvent.load(container.querySelector('img')!);
    expect(container.textContent).toBe('');
    rerender(<AppThumbnail src="new.png" fallback="B" showFallbackWhileLoading />);
    expect(container.textContent).toBe('B');
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('B');
    rerender(<AppThumbnail src="third.png" fallback="C" showFallbackWhileLoading />);
    expect(container.querySelector('img')).toHaveAttribute('src', 'third.png');
  });

  it('native errors retain the same frame and replace the image with the supplied fallback', () => {
    const frame = createAppThumbnail({ src: 'missing.png', fallback: target => { target.textContent = 'icon'; } });
    fireEvent.error(frame.querySelector('img')!);
    expect(frame.dataset.thumbnailState).toBe('failed');
    expect(frame.querySelector('img')).toBeNull();
    expect(frame.textContent).toBe('icon');
  });

  it('prefers the existing emoji to the default glyph and removes it on load', () => {
    const options = { src: 'app://logo.png', showFallbackWhileLoading: true,
      fallbackEmoji: { text: '🚀', className: 'test-emoji' },
      fallback: (frame: HTMLElement) => { frame.textContent = 'default'; } };
    const loaded = createAppThumbnail(options);
    expect(loaded.querySelector('.test-emoji')?.textContent).toBe('🚀');
    fireEvent.load(loaded.querySelector('img')!);
    expect(loaded.querySelector('.test-emoji')).toBeNull();
    const failed = createAppThumbnail(options);
    fireEvent.error(failed.querySelector('img')!);
    expect(failed.querySelector('.test-emoji')?.textContent).toBe('🚀');
    expect(failed.textContent).not.toContain('default');
    expect(failed.querySelector('img')).toBeNull();
  });

  it('uses a fallback without initiating a load for a blank source', () => {
    const { container } = render(<AppThumbnail src=" " fallback="icon" />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('icon');
  });
});

describe('retained thumbnail replacement', () => {
  function Sample({ src, scope = 'note', reference = src, emoji }: { src: string; scope?: string; reference?: string; emoji?: string }) {
    const state = useThumbnailLoadState(src, { scope, reference: reference || undefined, fallback: emoji });
    return <AppThumbnail loadState={state} fallback={state.retainedFallback} showFallbackWhileLoading />;
  }
  const image = (container: HTMLElement, src: string) => container.querySelector<HTMLImageElement>('img[src="' + src + '"]')!;
  const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

  it('retains the actual loaded node, shows a spinner only after 300ms, then promotes the pending node', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<Sample src="a.png" />);
    const a = image(container, 'a.png');
    fireEvent.load(a);
    rerender(<Sample src="b.png" />);
    expect(image(container, 'a.png')).toBe(a);
    expect(a).toHaveAttribute('data-thumbnail-retained');
    const b = image(container, 'b.png');
    expect(b.style.visibility).toBe('hidden');
    tick(299);
    expect(screen.queryByRole('progressbar')).toBeNull();
    tick(1);
    expect(screen.getByRole('progressbar', { name: 'Loading icon…' })).toBeInTheDocument();
    fireEvent.load(b);
    expect(image(container, 'a.png')).toBeNull();
    expect(image(container, 'b.png')).toBe(b);
    expect(b.style.visibility).toBe('');
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('does not flash a spinner after quick replacement, supersession, removal or a page change', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<Sample src="a.png" />);
    fireEvent.load(image(container, 'a.png'));
    rerender(<Sample src="b.png" />);
    const b = image(container, 'b.png');
    rerender(<Sample src="c.png" />);
    fireEvent.load(b);
    expect(image(container, 'a.png')).not.toBeNull();
    expect(image(container, 'c.png').style.visibility).toBe('hidden');
    fireEvent.load(image(container, 'c.png'));
    tick(400);
    expect(screen.queryByRole('progressbar')).toBeNull();
    rerender(<Sample src="d.png" />);
    rerender(<Sample src="" />);
    expect(container.querySelector('img')).toBeNull();
    rerender(<Sample src="e.png" />);
    fireEvent.load(image(container, 'e.png'));
    rerender(<Sample src="f.png" scope="another-note" />);
    expect(image(container, 'e.png')).toBeNull();
    tick(400);
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('retains a previous emoji on replacement error, but not an unresolved initial reference', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<Sample src="" emoji="🚀" />);
    rerender(<Sample src="b.png" />);
    expect(container.textContent).toBe('🚀');
    tick(300);
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    fireEvent.error(image(container, 'b.png'));
    expect(container.textContent).toBe('🚀');
    expect(screen.queryByRole('progressbar')).toBeNull();
    rerender(<Sample src="" reference="missing.png" scope="another-note" />);
    expect(container.textContent).toBe('');
  });

  it('does not retain an image when its existing reference becomes unavailable', () => {
    const { container, rerender } = render(<Sample src="a.png" reference="asset.png" />);
    fireEvent.load(image(container, 'a.png'));
    rerender(<Sample src="" reference="asset.png" />);
    expect(container.querySelector('img')).toBeNull();
  });
});
