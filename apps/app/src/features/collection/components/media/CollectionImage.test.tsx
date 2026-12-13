// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CollectionImage } from './CollectionImage';

afterEach(cleanup);

const image = (container: HTMLElement) => container.querySelector('img') as HTMLImageElement;

describe('CollectionImage', () => {
  it('draws the image, decorative, lazy and not draggable', () => {
    const { container } = render(<CollectionImage src="/a.png" />);

    expect(image(container)).toHaveAttribute('src', '/a.png');
    expect(image(container)).toHaveAttribute('alt', '');
    expect(image(container)).toHaveAttribute('loading', 'lazy');
    expect(image(container)).toHaveAttribute('draggable', 'false');
    expect(image(container)).toHaveClass('collection-image');
  });

  it('takes an alt when the image is not decorative', () => {
    const { container } = render(<CollectionImage src="/a.png" alt="Summit" />);

    expect(image(container)).toHaveAttribute('alt', 'Summit');
  });

  it('is framed at the centre by default, or at the given vertical focal point', () => {
    const { container, rerender } = render(<CollectionImage src="/a.png" />);
    expect(image(container).style.objectPosition).toBe('50% 50%');

    rerender(<CollectionImage src="/a.png" positionY={0} />);
    expect(image(container).style.objectPosition).toBe('50% 0%');

    rerender(<CollectionImage src="/a.png" positionY={80} />);
    expect(image(container).style.objectPosition).toBe('50% 80%');
  });

  it('shows the fallback, and no image, when there is no src', () => {
    const { container, rerender } = render(<CollectionImage fallback={<i data-testid="fb" />} />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByTestId('fb').parentElement).toHaveClass('collection-image__fallback');

    rerender(<CollectionImage src={null} fallback={<i data-testid="fb" />} />);
    expect(screen.getByTestId('fb')).toBeInTheDocument();

    rerender(<CollectionImage src="" fallback={<i data-testid="fb" />} />);
    expect(screen.getByTestId('fb')).toBeInTheDocument();
  });

  it('swaps to the fallback when the image fails to load', () => {
    const { container } = render(<CollectionImage src="/missing.png" fallback={<i data-testid="fb" />} />);
    expect(screen.queryByTestId('fb')).toBeNull();

    fireEvent.error(image(container));
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByTestId('fb')).toBeInTheDocument();
  });

  it('gives a new src a fresh try after a failure', () => {
    const { container, rerender } = render(<CollectionImage src="/missing.png" fallback={<i data-testid="fb" />} />);
    fireEvent.error(image(container));
    expect(screen.getByTestId('fb')).toBeInTheDocument();

    rerender(<CollectionImage src="/other.png" fallback={<i data-testid="fb" />} />);
    expect(image(container)).toHaveAttribute('src', '/other.png');
    expect(screen.queryByTestId('fb')).toBeNull();
  });

  it('draws nothing at all without a src or a fallback', () => {
    const { container } = render(<CollectionImage />);

    expect(container).toBeEmptyDOMElement();
  });

  it('adds a className to the image and to the fallback', () => {
    const { container, rerender } = render(<CollectionImage src="/a.png" className="mine" />);
    expect(image(container)).toHaveClass('collection-image', 'mine');

    rerender(<CollectionImage className="mine" fallback="x" />);
    expect(container.firstElementChild).toHaveClass('collection-image__fallback', 'mine');
  });
});

describe('CollectionImage progressive presentation', () => {
  const canonical = 'https://images.unsplash.com/photo-a?ixid=1&w=4800';
  const regular = 'https://images.unsplash.com/photo-a?ixid=1&w=1080';

  function dimensions(element: HTMLImageElement) {
    Object.defineProperties(element, {
      naturalWidth: { configurable: true, value: 1080 },
      naturalHeight: { configurable: true, value: 1080 },
    });
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, width: 1700, height: 900, top: 0, left: 0, right: 1700, bottom: 900,
      toJSON: () => ({}),
    });
  }

  it.each([true, false])('keeps the decoded regular image through quality load (success=%s)', async success => {
    const { container } = render(<CollectionImage src={canonical} className="collection-image--banner" fallback="Fallback" alt="Mountain" />);
    const initial = image(container);
    expect(initial.src).toBe(regular);
    expect(initial).toHaveAttribute('loading', 'lazy');
    const frame = initial.parentElement;
    expect(frame).toHaveClass('collection-image--banner');
    dimensions(initial);
    await act(async () => { fireEvent.load(initial); });
    const candidate = container.querySelector<HTMLImageElement>('img[data-quality-pending]')!;
    expect(candidate).not.toBeNull();
    expect(candidate.src).not.toBe(regular);
    expect(candidate).toHaveAttribute('loading', 'eager');
    expect(candidate).toHaveAttribute('aria-hidden', 'true');
    expect(image(container)).toBe(initial);
    await act(async () => {
      if (success) fireEvent.load(candidate);
      else fireEvent.error(candidate);
    });
    expect(container.querySelectorAll('img')).toHaveLength(1);
    expect(image(container)).toBe(success ? candidate : initial);
    expect(image(container).parentElement).toBe(frame);
    expect(image(container)).toHaveAttribute('alt', 'Mountain');
    expect(screen.queryByText('Fallback')).toBeNull();
  });

  it('does not retain another source or rewrite arbitrary URLs', async () => {
    const { container, rerender } = render(<CollectionImage src={canonical} fallback="Fallback" />);
    const initial = image(container);
    dimensions(initial);
    await act(async () => { fireEvent.load(initial); });
    const candidate = container.querySelector<HTMLImageElement>('img[data-quality-pending]')!;
    const external = 'https://example.com/image?w=4800';
    rerender(<CollectionImage src={external} fallback="Fallback" />);
    expect(container.querySelectorAll('img')).toHaveLength(1);
    expect(image(container).src).toBe(external);
    fireEvent.error(candidate);
    expect(image(container).src).toBe(external);
    expect(screen.queryByText('Fallback')).toBeNull();
  });
});

describe('compact cover thumbnail', () => {
  it('uses a single 200px lazy candidate and never starts a larger request', async () => {
    const { container } = render(<CollectionImage src="https://images.unsplash.com/photo-a?ixid=1&w=4800" displaySize="thumb" />);
    const node = image(container);
    expect(node).toHaveAttribute('src', 'https://images.unsplash.com/photo-a?ixid=1&w=200');
    expect(node).toHaveAttribute('loading', 'lazy');
    Object.defineProperties(node, { naturalWidth: { value: 200 }, naturalHeight: { value: 200 } });
    vi.spyOn(node, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, width: 1700, height: 900, top: 0, left: 0, right: 1700, bottom: 900, toJSON: () => ({}) });
    await act(async () => { fireEvent.load(node); });
    expect(container.querySelectorAll('img')).toHaveLength(1);
    expect(image(container)).toBe(node);
    expect(container.querySelector('[data-quality-pending]')).toBeNull();
  });
});
