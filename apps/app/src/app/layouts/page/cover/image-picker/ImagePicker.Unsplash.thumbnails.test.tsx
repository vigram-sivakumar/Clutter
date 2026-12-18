// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { listEditorialPhotos, searchPhotos } from '@core/integrations/unsplash/UnsplashApi';
import { ImagePickerUnsplash } from './ImagePicker.Unsplash';

vi.mock('@core/integrations/unsplash/UnsplashApi', () => ({
  UNSPLASH_SHUFFLE_MAX_PAGE: 11,
  listEditorialPhotos: vi.fn(),
  searchPhotos: vi.fn(),
  trackPhotoDownload: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@shared/native-interaction/openExternalUrl', () => ({ openExternalUrl: vi.fn() }));

// A thumbnail that does not load is replaced by a placeholder, so a broken-image icon is never left.

const photoNamed = (id: string) => ({
  id,
  urls: { small: `https://images.unsplash.com/${id}?ixid=x&w=400`, regular: `https://images.unsplash.com/${id}?ixid=x&w=1080` },
  user: { name: `Person ${id}`, links: { html: 'https://unsplash.com/@someone' } },
  links: { downloadLocation: `https://api.unsplash.com/photos/${id}/download?ixid=x` },
});

beforeEach(() => {
  localStorage.clear();
  vi.mocked(listEditorialPhotos).mockResolvedValue(['a', 'b'].map(photoNamed));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

const thumbnails = (container: HTMLElement) => container.querySelectorAll('img.image-picker-unsplash__image');
const placeholders = (container: HTMLElement) => container.querySelectorAll('.image-picker__thumbnail-placeholder');

describe('a thumbnail that does not load', () => {
  it('is replaced by a placeholder, with no broken-image icon', async () => {
    const { container } = render(<ImagePickerUnsplash onSelect={vi.fn()} />);
    await waitFor(() => expect(thumbnails(container)).toHaveLength(2));

    fireEvent.error(thumbnails(container)[0]!);

    expect(thumbnails(container)).toHaveLength(1);
    expect(placeholders(container)).toHaveLength(1);
    expect(placeholders(container)[0]).toHaveAttribute('aria-hidden', 'true');
  });

  it('keeps its credit and the other photos, and the tile is still pickable', async () => {
    const onSelect = vi.fn();
    const { container } = render(<ImagePickerUnsplash onSelect={onSelect} />);
    await waitFor(() => expect(thumbnails(container)).toHaveLength(2));

    const tile = thumbnails(container)[0]!.closest('button')!;
    expect(screen.getByRole('searchbox', { name: 'Search Unsplash' })).toBeTruthy();
    fireEvent.error(thumbnails(container)[0]!);
    expect(screen.queryByRole('progressbar', { name: 'Loading images' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Use photo 1 by Person a as cover' })).toBe(tile);
    expect(tile).not.toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Use photo 2 by Person b as cover' })).toBeNull();
    fireEvent.load(thumbnails(container)[0]!);
    await screen.findByRole('button', { name: 'Use photo 2 by Person b as cover' });

    expect(screen.getByText('Person a')).toBeInTheDocument();
    expect(screen.getByText('Person b')).toBeInTheDocument();
    fireEvent.click(placeholders(container)[0]!.closest('button')!);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

describe('Unsplash thumbnail readiness', () => {
  it('shows the list loader for metadata and reveals each card independently after decoding', async () => {
    let resolveMetadata!: (photos: ReturnType<typeof photoNamed>[]) => void;
    vi.mocked(listEditorialPhotos).mockImplementationOnce(() => new Promise(resolve => { resolveMetadata = resolve; }));
    const onSelect = vi.fn();
    const { container } = render(<ImagePickerUnsplash onSelect={onSelect} />);
    const grid = container.querySelector('.image-picker-unsplash__grid')!;
    const spinner = screen.getByRole('progressbar', { name: 'Loading images' });
    expect(spinner.closest('.image-picker-unsplash__loading')?.parentElement).toBe(grid);
    expect(grid).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => expect(resolveMetadata).toBeDefined());
    await act(async () => resolveMetadata(['a', 'b'].map(photoNamed)));
    await waitFor(() => expect(thumbnails(container)).toHaveLength(2));
    const [first, last] = Array.from(thumbnails(container));
    const firstTile = first!.closest('button')!;
    let finishDecode!: () => void;
    Object.defineProperty(last, 'decode', { value: () => new Promise<void>(resolve => { finishDecode = resolve; }) });
    expect(firstTile).toBeDisabled();
    expect(firstTile.parentElement).toHaveAttribute('aria-hidden', 'true');
    expect(spinner).not.toBeInTheDocument();
    expect(grid).toHaveAttribute('aria-busy', 'false');
    fireEvent.click(firstTile);
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.load(first!);
    fireEvent.load(last!);
    expect(screen.getByRole('button', { name: 'Use photo 1 by Person a as cover' })).toBe(firstTile);
    expect(firstTile).not.toBeDisabled();
    expect(thumbnails(container)[0]).toBe(first);
    const lastTile = last!.closest('button')!;
    expect(lastTile.parentElement).toHaveAttribute('aria-hidden', 'true');
    expect(lastTile).toBeDisabled();
    fireEvent.click(firstTile);
    expect(onSelect).toHaveBeenCalledTimes(1);

    await act(async () => finishDecode());
    expect(screen.getByRole('button', { name: 'Use photo 2 by Person b as cover' })).toBe(lastTile);
    expect(lastTile).not.toBeDisabled();
    expect(thumbnails(container)[1]).toBe(last);
  });

  it('retires stalled thumbnails to the existing placeholder instead of blocking forever', async () => {
    vi.useFakeTimers();
    const { container } = render(<ImagePickerUnsplash onSelect={vi.fn()} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(thumbnails(container)).toHaveLength(2);
    fireEvent.load(thumbnails(container)[0]!);
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
    expect(placeholders(container)).toHaveLength(1);
    expect(screen.queryByRole('progressbar', { name: 'Loading images' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Use photo 2 by Person b as cover' })).not.toBeDisabled();
  });

  it('does not let a superseded decode reveal a thumbnail in the next search', async () => {
    vi.mocked(searchPhotos).mockResolvedValueOnce(['c', 'd'].map(photoNamed));
    const { container } = render(<ImagePickerUnsplash onSelect={vi.fn()} />);
    await waitFor(() => expect(thumbnails(container)).toHaveLength(2));
    let finishOld!: () => void;
    const old = thumbnails(container)[0]!;
    Object.defineProperty(old, 'decode', { value: () => new Promise<void>(resolve => { finishOld = resolve; }) });
    fireEvent.load(old);
    fireEvent.load(thumbnails(container)[1]!);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search Unsplash' }), { target: { value: 'sea' } });
    await waitFor(() => expect(thumbnails(container)[0]?.getAttribute('src')).toContain('/c?'));
    await act(async () => finishOld());
    expect(screen.queryByRole('button', { name: /Use photo/ })).toBeNull();
    fireEvent.load(thumbnails(container)[0]!);
    expect(screen.getByRole('button', { name: 'Use photo 1 by Person c as cover' })).not.toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Use photo 2 by Person d as cover' })).toBeNull();
    fireEvent.load(thumbnails(container)[1]!);
    expect(screen.getByRole('button', { name: 'Use photo 2 by Person d as cover' })).not.toBeDisabled();
  });
});
