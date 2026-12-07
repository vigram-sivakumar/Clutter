// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AppThumbnail } from './AppThumbnail';
import { createAppThumbnail } from './createAppThumbnail';

afterEach(cleanup);

describe('shared image identity', () => {
  it('uses the same frame, size, radius and border contract in React and DOM', () => {
    const props = { src: 'app://image.png', size: 40, radius: 10, border: false, outline: 'shape' as const };
    const { container } = render(<AppThumbnail {...props} />);
    const react = container.querySelector<HTMLElement>('.app-thumbnail')!;
    const dom = createAppThumbnail(props);
    expect(react.className).toBe(dom.className);
    expect(react.style.getPropertyValue('--thumbnail-size')).toBe('40px');
    expect(react.style.getPropertyValue('--thumbnail-size')).toBe(dom.style.getPropertyValue('--thumbnail-size'));
    expect(react.style.getPropertyValue('--thumbnail-radius')).toBe(dom.style.getPropertyValue('--thumbnail-radius'));
    for (const frame of [react, dom]) {
      expect(frame).toHaveClass('app-thumbnail--borderless', 'app-thumbnail--shape-outline');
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
    const options = { src: 'app://logo.png', outline: 'shape' as const, showFallbackWhileLoading: true,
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
