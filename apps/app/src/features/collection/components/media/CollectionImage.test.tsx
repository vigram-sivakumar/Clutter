// @vitest-environment jsdom

import { imageQualityRegistry } from '@shared/image/imageQualityRegistry';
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
  afterEach(() => imageQualityRegistry.forget(canonical, imageQualityRegistry.preferred(canonical, '')));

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
      if (success) {
        Object.defineProperties(candidate, { naturalWidth: { value: 2400 }, naturalHeight: { value: 2400 } });
        fireEvent.load(candidate);
      }
      else fireEvent.error(candidate);
    });
    expect(container.querySelectorAll('img')).toHaveLength(1);
    expect(image(container)).toBe(success ? candidate : initial);
    expect(image(container).parentElement).toBe(frame);
    expect(image(container)).toHaveAttribute('alt', 'Mountain');
    expect(screen.queryByText('Fallback')).toBeNull();
  });

  it.each([0, 800, 1080])('rejects a non-improving %ipx candidate and can still request a different tier', async width => {
    const { container } = render(<CollectionImage src={canonical} fallback="Fallback" />);
    const initial = image(container);
    dimensions(initial);
    await act(async () => { fireEvent.load(initial); });
    const candidate = container.querySelector<HTMLImageElement>('img[data-quality-pending]')!;
    expect(candidate).not.toBeNull();
    const rejectedSrc = candidate.src;
    Object.defineProperties(candidate, { naturalWidth: { value: width }, naturalHeight: { value: width } });
    await act(async () => { fireEvent.load(candidate); });
    expect(image(container)).toBe(initial);
    expect(candidate.isConnected).toBe(false);
    expect(container.querySelectorAll('img')).toHaveLength(1);
    expect(screen.queryByText('Fallback')).toBeNull();
    expect(imageQualityRegistry.preferred(canonical, regular)).toBe(regular);
    await act(async () => { window.dispatchEvent(new Event('resize')); });
    expect(container.querySelector('img[data-quality-pending]')).toBeNull();
    vi.mocked(initial.getBoundingClientRect).mockReturnValue({
      x: 0, y: 0, width: 3500, height: 3500, top: 0, left: 0, right: 3500, bottom: 3500,
      toJSON: () => ({}),
    });
    await act(async () => { window.dispatchEvent(new Event('resize')); });
    const larger = container.querySelector<HTMLImageElement>('img[data-quality-pending]')!;
    expect(larger).not.toBeNull();
    expect(larger.src).not.toBe(rejectedSrc);
    Object.defineProperties(larger, { naturalWidth: { value: 4800 }, naturalHeight: { value: 4800 } });
    await act(async () => { fireEvent.load(larger); });
    expect(image(container)).toBe(larger);
  });

  it('invalidates a contradicted shared quality hint and requests the useful alternative without replacing visible pixels', async () => {
    const { container } = render(<CollectionImage src={canonical} fallback="Fallback" />);
    const initial = image(container);
    dimensions(initial);
    const geometry = vi.mocked(initial.getBoundingClientRect);
    const small = { x: 0, y: 0, width: 100, height: 100, top: 0, left: 0, right: 100, bottom: 100, toJSON: () => ({}) };
    geometry.mockReturnValue(small);
    await act(async () => { fireEvent.load(initial); });
    expect(container.querySelector('[data-quality-pending]')).toBeNull();

    // Another occurrence previously loaded the highest quality.
    imageQualityRegistry.remember(canonical, canonical, 4800);
    geometry.mockReturnValue({ ...small, width: 1300, height: 900, right: 1300, bottom: 900 });
    await act(async () => { window.dispatchEvent(new Event('resize')); });
    const preferred = container.querySelector<HTMLImageElement>('img[data-quality-pending]')!;
    expect(preferred?.src).toBe(canonical);
    Object.defineProperties(preferred, { naturalWidth: { value: 800 }, naturalHeight: { value: 800 } });
    await act(async () => { fireEvent.load(preferred); });

    expect(preferred.isConnected).toBe(false);
    expect(image(container)).toBe(initial);
    expect(imageQualityRegistry.preferred(canonical, regular)).toBe(regular);
    const alternative = container.querySelector<HTMLImageElement>('img[data-quality-pending]')!;
    expect(alternative).not.toBeNull();
    expect(alternative.src).not.toBe(canonical);
    expect(alternative.src).not.toBe(regular);
    Object.defineProperties(alternative, { naturalWidth: { value: 1600 }, naturalHeight: { value: 1600 } });
    await act(async () => { fireEvent.load(alternative); });
    expect(image(container)).toBe(alternative);
    expect(imageQualityRegistry.preferred(canonical, regular)).toBe(alternative.src);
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

describe('session quality reuse', () => {
  it('reopens a previously sharpened cover at its loaded variant, without changing compact cells', async () => {
    const source = 'https://images.unsplash.com/photo-quality-reuse?ixid=1&w=4800';
    const first = render(<CollectionImage src={source} />);
    const regular = image(first.container);
    Object.defineProperties(regular, { naturalWidth: { value: 1080 }, naturalHeight: { value: 720 } });
    vi.spyOn(regular, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, width: 1700, height: 1100, top: 0, left: 0, right: 1700, bottom: 1100, toJSON: () => ({}),
    });
    await act(async () => { fireEvent.load(regular); });
    const sharp = first.container.querySelector<HTMLImageElement>('img[data-quality-pending]')!;
    expect(sharp).not.toBeNull();
    const sharpSrc = sharp.src;
    Object.defineProperties(sharp, { naturalWidth: { value: 2400 }, naturalHeight: { value: 1600 } });
    await act(async () => { fireEvent.load(sharp); });
    first.unmount();
    const second = render(<CollectionImage src={source} />);
    expect(image(second.container).src).toBe(sharpSrc);
    const compact = render(<CollectionImage src={source} displaySize="thumb" />);
    expect(image(compact.container).src).toBe(source.replace('4800', '200'));
    fireEvent.error(image(second.container));
    expect(image(second.container).src).toBe(source.replace('4800', '1080'));
    expect(second.container.querySelectorAll('img')).toHaveLength(1);
    expect(image(compact.container).src).toBe(source.replace('4800', '200'));
  });
});

it('uses a known sharper variant when another already-mounted cover needs more pixels', async () => {
  const source = 'https://images.unsplash.com/photo-shared-quality?ixid=1&w=4800';
  const first = render(<CollectionImage src={source} />);
  const second = render(<CollectionImage src={source} />);
  const regularA = image(first.container);
  const regularB = image(second.container);
  for (const node of [regularA, regularB]) {
    Object.defineProperties(node, { naturalWidth: { value: 1080 }, naturalHeight: { value: 1080 } });
  }
  const rect = (width: number) => ({
    x: 0, y: 0, width, height: width, top: 0, left: 0, right: width, bottom: width, toJSON: () => ({}),
  });
  vi.spyOn(regularA, 'getBoundingClientRect').mockReturnValue(rect(3000));
  const otherRect = vi.spyOn(regularB, 'getBoundingClientRect').mockReturnValue(rect(100));
  await act(async () => { fireEvent.load(regularB); fireEvent.load(regularA); });
  const sharp = first.container.querySelector<HTMLImageElement>('img[data-quality-pending]')!;
  expect(sharp).not.toBeNull();
  expect(second.container.querySelector('img[data-quality-pending]')).toBeNull();
  const sharpSrc = sharp.src;
  Object.defineProperties(sharp, { naturalWidth: { value: 4800 }, naturalHeight: { value: 4800 } });
  await act(async () => { fireEvent.load(sharp); });
  otherRect.mockReturnValue(rect(1300));
  await act(async () => { window.dispatchEvent(new Event('resize')); });
  expect(second.container.querySelector<HTMLImageElement>('img[data-quality-pending]')?.src).toBe(sharpSrc);
  expect(image(second.container)).toBe(regularB);
});
