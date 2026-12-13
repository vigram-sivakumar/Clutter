// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ImagePickerAsset } from './ImagePicker.Asset';
import { CoverAssetsProvider } from './CoverAssetsContext';

afterEach(cleanup);

describe('asset picker thumbnail', () => {
  it('keeps the tile and selection identity when the image fails and retries a changed source', () => {
    const onSelect = vi.fn();
    const asset = { id: 'asset-1', name: 'Mountain', previewUrl: 'asset://localhost/vault/old.png', cover: 'Assets/old.png' };
    const picker = (previewUrl: string) => (
      <CoverAssetsProvider value={() => [{ ...asset, previewUrl }]}>
        <ImagePickerAsset onSelect={onSelect} />
      </CoverAssetsProvider>
    );
    const { rerender } = render(picker(asset.previewUrl));
    const tile = screen.getByRole('button', { name: 'Mountain' });
    const first = tile.querySelector('img')!;
    expect(first).toHaveAttribute('src', asset.previewUrl);
    fireEvent.error(first);
    expect(tile.querySelector('img')).toBeNull();
    expect(tile.querySelector('.image-picker__thumbnail-placeholder')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(tile);
    expect(onSelect).toHaveBeenCalledWith(asset.cover);
    const nextUrl = 'asset://localhost/vault/renamed.png';
    rerender(picker(nextUrl));
    expect(screen.getByRole('button', { name: 'Mountain' })).toBe(tile);
    expect(tile.querySelector('img')).toHaveAttribute('src', nextUrl);
    fireEvent.error(first);
    expect(tile.querySelector('img')).toHaveAttribute('src', nextUrl);
    expect(tile.querySelector('.image-picker__thumbnail-placeholder')).toBeNull();
  });
});
