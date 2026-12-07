// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { VaultResource } from '@core/vault/models/VaultResource';
import type { Asset, RemoteAsset } from '@core/vault/models/Asset';
import { localAsset } from '@core/vault/testing/localAsset';
import type { PropertyId } from '@core/properties/collectionProperties';
import { CollectionCard } from '@features/collection/components/card/CollectionCard';

import { ASSET_MEDIA_ASPECT_RATIO, ASSET_GRID, toAssetCardProps, type AssetCardOptions } from './toAssetCardProps';

vi.mock('@features/pdf/usePdfDocument', () => ({
  usePdfDocument: vi.fn(() => ({ status: 'loading' as const })),
}));

afterEach(cleanup);

const image = (overrides: Partial<VaultResource> = {}): VaultResource => ({
  id: 'img',
  kind: 'image',
  name: 'house.png',
  path: '/vault/house.png',
  parentId: null,
  ...overrides,
});
const pdf = (): VaultResource => ({ id: 'doc', kind: 'pdf', name: 'manual.pdf', path: '/vault/manual.pdf', parentId: null });

/** An asset as the generic card draws it — the mapper's props through the real primitive. */
// Every property an asset card can draw, visible — what a card shows unless a test narrows it.
const ALL: PropertyId[] = ['name', 'size', 'created', 'updated'];

function renderCard(asset: Asset, options: Partial<AssetCardOptions> = {}) {
  return render(<CollectionCard {...toAssetCardProps(asset, { visible: ALL, ...options })} />);
}
const METADATA = { size: 12_345, createdAt: '2020-01-02T03:04:05.000Z', modifiedAt: '2020-02-03T04:05:06.000Z' };

describe('toAssetCardProps', () => {
  it('draws a card of the asset shape, on the generic card — no asset-specific card component', () => {
    const { container } = renderCard(localAsset(image()), { url: 'app://house.png' });
    const card = container.firstElementChild!;

    expect(card).toHaveClass('collection-card');
    expect((card as HTMLElement).style.aspectRatio).toBe('');
    expect(card).toHaveClass('collection-card--fixed-media');
    expect(card.querySelector<HTMLElement>('.collection-card__media')!.style.aspectRatio).toBe(ASSET_MEDIA_ASPECT_RATIO);
    expect(ASSET_MEDIA_ASPECT_RATIO).toBe('4 / 3');
    expect(ASSET_GRID).toEqual({ min: 140, max: 7 });
  });

  it('keeps the same preview ratio with no properties, name only, and all properties', () => {
    const asset = localAsset(image({ metadata: METADATA }));
    for (const visible of [[], ['name'], ALL] as PropertyId[][]) {
      const { container, unmount } = renderCard(asset, { url: 'x', visible });
      const root = container.firstElementChild as HTMLElement;
      expect(root.style.aspectRatio).toBe('');
      expect(root.querySelector<HTMLElement>('.collection-card__media')!.style.aspectRatio).toBe('4 / 3');
      expect(Boolean(root.querySelector('.collection-card__main'))).toBe(visible.length > 0);
      unmount();
    }
  });

  it('shows the extension-free asset name without a leading icon or a size line when size is unavailable', () => {
    const { getByText, queryByText, container } = renderCard(localAsset(image()), { url: 'app://house.png' });

    expect(getByText('house')).toBeInTheDocument();
    expect(queryByText('Image')).toBeNull();
    expect(container.querySelector('.card-title-section__leading')).toBeNull();
    expect(container.querySelector('.card-title-section__metadata')).toBeNull();
  });

  it('a PDF without file size has no format line', () => {
    const { queryByText, container } = renderCard(localAsset(pdf()), { url: 'app://manual.pdf' });

    expect(queryByText('PDF')).toBeNull();
    expect(container.querySelector('.card-title-section__metadata')).toBeNull();
  });

  it.each(['art.v2.PNG', 'photo.jpg', 'logo.SvG', 'document.pdf'])('derives the uppercase format from %s and keeps the two values together', (name) => {
    const resource = image({ name, kind: name.endsWith('.pdf') ? 'pdf' : 'image', metadata: METADATA });
    const { container, rerender } = renderCard(localAsset(resource), { visible: ['name', 'size'] });
    expect([...container.querySelectorAll('.card-title-section__description-part')].map(part => part.textContent)).toEqual([name.split('.').at(-1)!.toUpperCase(), '12 KB']);
    expect(container.querySelector('.card-title-section__leading')).toBeNull();
    rerender(<CollectionCard {...toAssetCardProps(localAsset(resource), { visible: ['name'] })} />);
    expect(container.querySelector('.card-title-section__description')).toBeNull();
  });

  it('does not invent a format for an extensionless filename', () => {
    const { container } = renderCard(localAsset(image({ name: 'house', metadata: METADATA })), { visible: ['size'] });
    expect(container.querySelector('.card-title-section__description')).toHaveTextContent('12 KB');
    expect(container.querySelector('.card-title-section__description-part')).toBeNull();
  });

  it('an image asset renders its image from the url it is given, with no alt noise', () => {
    const { container } = renderCard(localAsset(image()), { url: 'app://vault/house.png' });

    const img = container.querySelector<HTMLImageElement>('.collection-card__media img')!;
    expect(img).toHaveAttribute('src', 'app://vault/house.png');
    expect(img).toHaveAttribute('alt', '');
    expect(container.querySelector('.asset-pdf-preview')).toBeNull();
  });

  it('a PDF asset renders the PDF preview (the existing pdf.js pieces), never an <img>', () => {
    const { container } = renderCard(localAsset(pdf()), { url: 'app://vault/manual.pdf' });

    expect(container.querySelector('.asset-pdf-preview')).not.toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });

  it('clicking opens the asset with the asset — and Enter/Space on the focused card does too', () => {
    const onClick = vi.fn();
    const asset = localAsset(image());
    const { container } = renderCard(asset, { url: 'x', onClick });
    const card = container.firstElementChild!;

    fireEvent.click(card);
    fireEvent.keyDown(card, { key: 'Enter' });

    expect(onClick).toHaveBeenCalledTimes(2);
    expect(onClick).toHaveBeenCalledWith(asset);
  });

  it('without onClick (while renaming) the card is inert', () => {
    const { container } = renderCard(localAsset(image()), { url: 'x' });

    expect(container.firstElementChild).not.toHaveAttribute('role');
  });

  it('shows the rename editor in place of the title when given one', () => {
    const { container, queryByText } = renderCard(localAsset(image()), {
      url: 'x',
      titleContent: <input aria-label="rename" />,
    });

    expect(container.querySelector('input[aria-label="rename"]')).not.toBeNull();
    expect(queryByText('house')).toBeNull();
  });

  it('has no actions menu and no note props (no cover, no markdown, no description)', () => {
    const { container } = renderCard(localAsset(image()), { url: 'x' });

    expect(container.querySelector('button, [aria-haspopup]')).toBeNull();
    expect(container.querySelector('.note-page-canvas, .card-title-section__description')).toBeNull();
  });

  it('puts the fixed-ratio media first and the icon-free header under it — no content, nothing laid over the media', () => {
    const { container } = renderCard(localAsset(image()), { url: 'x' });

    const card = container.firstElementChild as HTMLElement;
    const [first, second] = [...card.children];
    expect(first).toHaveClass('collection-card__media');
    expect(card.style.getPropertyValue('--collection-card-media-height')).toBe('');
    expect(second).toHaveClass('collection-card__main');
    expect(second!.querySelector('.collection-card__header .card-title-section__title')).not.toBeNull();
    expect(card.querySelector('.collection-card__content, .collection-card__divider')).toBeNull();
  });

  it('with the name not visible, drops the title section and leaves the media', () => {
    const { container } = renderCard(localAsset(image()), { url: 'x', visible: ['size', 'created', 'updated'] });

    const card = container.firstElementChild!;
    expect(card.querySelector('.card-title-section')).toBeNull();
    expect([...card.children]).toHaveLength(1);
    expect(card.children[0]).toHaveClass('collection-card__media');
    expect(card.querySelector('.collection-card__main')).toBeNull();
  });

  it('puts the format and size together under the name, then Created and Edited, each one plain line', () => {
    const withMetadata = renderCard(localAsset(image({ metadata: METADATA })), { url: 'x' });
    const header = withMetadata.container.querySelector('.card-title-section')!;
    expect([...header.children].map((c) => c.className.split(' ')[0])).toEqual([
      'card-title-section__heading',
      'card-title-section__description',
      'card-title-section__metadata',
    ]);
    expect(header.querySelector('.card-title-section__description')).toHaveTextContent('12 KB');
    expect([...header.querySelectorAll('.card-title-section__description-part')].map(part => part.textContent)).toEqual(['PNG', '12 KB']);
    const line = header.querySelector('.card-title-section__metadata')!;
    expect(line).toHaveClass('card-title-section__metadata');
    const rows = [...line.querySelectorAll('.card-title-section__metadata-item')];
    expect(rows.map((row) => row.textContent!.split(' ')[0])).toEqual(['Created', 'Edited']);
    // One string per line — no label span apart from a value span.
    expect(rows.every((row) => row.children.length === 0)).toBe(true);
    withMetadata.unmount();

    const without = renderCard(localAsset(image()), { url: 'x' });
    expect(without.container.querySelector('.card-title-section__metadata')).toBeNull();
    expect(without.container.querySelector('.card-title-section__description')).toBeNull();
  });

  describe('a remote asset', () => {
    const remote: RemoteAsset = {
      id: 'remote:https://example.com/mountain.jpg',
      source: 'remote',
      kind: 'image',
      name: 'mountain.jpg',
      url: 'https://example.com/mountain.jpg',
      references: [],
    };

    it('shows the image from its URL under its extension-free name, with no file metadata line', () => {
      const { container, getByText } = renderCard(remote, {
        url: remote.url,
        visible: ALL,
      });

      expect(container.querySelector('img')).toHaveAttribute('src', remote.url);
      expect(getByText('mountain')).toBeInTheDocument();
      // A URL has no file size or timestamps to show, however the properties are set.
      expect(container.querySelector('.card-title-section__metadata')).toBeNull();
    });

    it('is not a rename target (no data-resource-id) and opens with the asset on click', () => {
      const onClick = vi.fn();
      const { container } = renderCard(remote, { url: remote.url, onClick });
      const card = container.firstElementChild!;

      expect(card.hasAttribute('data-resource-id')).toBe(false);
      fireEvent.click(card);
      expect(onClick).toHaveBeenCalledWith(remote);
    });
  });

  it('a vault file carries its resource id for the F2-to-rename handler', () => {
    const { container } = renderCard(localAsset(image()), { url: 'x' });

    expect(container.firstElementChild).toHaveAttribute('data-resource-id', 'img');
  });

  it('hiding the title keeps the metadata lines — they are their own properties', () => {
    const { container, queryByText } = renderCard(localAsset(image({ metadata: METADATA })), {
      url: 'x',
      visible: ['size', 'created', 'updated'],
    });

    const header = container.querySelector('.collection-card__header')!;
    expect(header.querySelector('.card-title-section__description')).toHaveTextContent('12 KB');
    expect([...header.querySelectorAll('.card-title-section__description-part')].map(part => part.textContent)).toEqual(['PNG', '12 KB']);
    expect([...header.querySelectorAll('.card-title-section__metadata-item')].map((node) => node.textContent!.split(' ')[0])).toEqual([
      'Created',
      'Edited',
    ]);
    // Only the name is gone — not even an empty name row is left behind.
    expect(queryByText('house')).toBeNull();
    expect(header.querySelector('.card-title-section__heading')).toBeNull();
  });

  it('keeps the preview full-height and selection in the corner when all properties are hidden', () => {
    const selection = { id: 'img', checked: false, active: false, label: 'Select house', onToggle: vi.fn() };
    const onClick = vi.fn();
    const props = toAssetCardProps(localAsset(image()), { url: 'x', visible: [], onClick });
    const { container, queryByText, rerender } = render(<CollectionCard {...props} selection={selection} />);
    const card = container.firstElementChild!;
    const checkbox = card.querySelector(':scope > .collection-card__selection [role="checkbox"]')!;
    expect(checkbox).toHaveAttribute('aria-label', 'Select house');
    expect(checkbox).toHaveClass('checkbox--filled');
    expect(checkbox.querySelector('[data-icon="checkboxUnchecked"] rect')).not.toBeNull();
    expect(card.querySelector('.collection-card__main')).toBeNull();
    expect(card.querySelector('.collection-card__media img')).not.toBeNull();
    expect(queryByText('house')).toBeNull();
    fireEvent.click(checkbox);
    expect(selection.onToggle).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
    rerender(<CollectionCard {...props} selection={{ ...selection, checked: true, active: true }} />);
    expect(checkbox).toHaveAttribute('aria-checked', 'true');
    expect(checkbox).toHaveClass('checkbox--filled', 'checkbox--checked');
    expect(checkbox.querySelector('[data-icon="checkboxChecked"] rect')).not.toBeNull();
    expect(card.querySelector('.collection-card__main')).toBeNull();
    expect(card.querySelectorAll('[role="checkbox"]')).toHaveLength(1);
  });

  it('keeps enabled asset properties in the footer and the single checkbox in the corner', () => {
    const selection = { id: 'img', checked: false, active: false, label: 'Select house', onToggle: vi.fn() };
    const { container } = render(<CollectionCard
      {...toAssetCardProps(localAsset(image({ metadata: METADATA })), { url: 'x', visible: ALL })}
      selection={selection} />);
    expect(container.querySelector('.collection-card__header .card-title-section__title')).toHaveTextContent('house');
    expect(container.querySelector('.collection-card__header .card-title-section__description')).toHaveTextContent('12 KB');
    expect(container.querySelector('.collection-card__header [role="checkbox"]')).toBeNull();
    expect(container.querySelector('.card-title-section__leading')).toBeNull();
    expect(container.querySelectorAll('.collection-card__selection [role="checkbox"]')).toHaveLength(1);
  });

  it('with the title and every metadata line off, nothing is laid over the media', () => {
    const { container } = renderCard(localAsset(image({ metadata: { ...METADATA, size: 1 } })), {
      url: 'x',
      visible: [],
    });

    expect(container.querySelector('.collection-card__header')).toBeNull();
  });
});
