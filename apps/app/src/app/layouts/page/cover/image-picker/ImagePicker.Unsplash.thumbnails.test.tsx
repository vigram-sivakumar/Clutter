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
    expect(screen.getByRole('progressbar', { name: 'Loading images' })).toBeInTheDocument();
    expect(tile).toBeDisabled();
    fireEvent.load(thumbnails(container)[0]!);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Use photo 1 by Person a as cover' })).toBe(tile));

    expect(screen.getByText('Person a')).toBeInTheDocument();
    expect(screen.getByText('Person b')).toBeInTheDocument();
    fireEvent.click(placeholders(container)[0]!.closest('button')!);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

describe('Unsplash thumbnail batch publication', () => {
  it('keeps one centred loader through metadata and all thumbnail decodes, then reveals the same cards', async () => {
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
    fireEvent.load(first!);
    fireEvent.load(last!);
    expect(screen.getByRole('progressbar', { name: 'Loading images' })).toBe(spinner);
    expect(screen.queryByRole('button', { name: 'Use photo 1 by Person a as cover' })).toBeNull();
    fireEvent.click(firstTile);
    expect(onSelect).not.toHaveBeenCalled();
    await act(async () => finishDecode());
    await waitFor(() => expect(screen.queryByRole('progressbar', { name: 'Loading images' })).toBeNull());
    expect(grid).toHaveAttribute('aria-busy', 'false');
    expect(screen.getByRole('button', { name: 'Use photo 1 by Person a as cover' })).toBe(firstTile);
    expect(firstTile).not.toBeDisabled();
    expect(thumbnails(container)[0]).toBe(first);
    fireEvent.click(firstTile);
    expect(onSelect).toHaveBeenCalledTimes(1);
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

  it('does not let a superseded thumbnail decode release the next search batch', async () => {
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
    expect(screen.getByRole('progressbar', { name: 'Loading images' })).toBeInTheDocument();
    fireEvent.load(thumbnails(container)[0]!);
    expect(screen.getByRole('progressbar', { name: 'Loading images' })).toBeInTheDocument();
    fireEvent.load(thumbnails(container)[1]!);
    await waitFor(() => expect(screen.queryByRole('progressbar', { name: 'Loading images' })).toBeNull());
    expect(screen.getByRole('button', { name: 'Use photo 1 by Person c as cover' })).not.toBeDisabled();
  });
});
