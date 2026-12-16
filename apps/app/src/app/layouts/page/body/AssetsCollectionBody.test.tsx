// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { buildResourceActionMenu } from '@core/presentation/resource-actions/buildResourceActionMenu';
import { folderEntry } from '@features/collection/testing/collectionEntry';
import { AssetsCollectionBody } from './AssetsCollectionBody';
import type { CollectionLayout } from '@core/properties/collectionViewConfig';
import type { PropertyId } from '@core/properties/collectionProperties';
import type { Asset, RemoteAsset } from '@core/vault/models/Asset';
import type { VaultResource } from '@core/vault/models/VaultResource';
import { localAsset } from '@core/vault/testing/localAsset';

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  Element.prototype.scrollIntoView = vi.fn();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  cleanup();
});

const resolveResourceUrl = (path: string) => `app://vault${path.replace('/vault', '')}`;

function makeResource(overrides: Partial<VaultResource> = {}): VaultResource {
  return {
    id: 'resource-1',
    kind: 'image',
    name: 'house.png',
    path: '/vault/Assets/house.png',
    parentId: 'assets-folder',
    ...overrides,
  };
}

function renderAssets(
  props: Partial<Omit<Parameters<typeof AssetsCollectionBody>[0], 'assets' | 'onOpenAsset'>> & {
    /** Vault files, listed as local assets (the common case). */
    resources?: VaultResource[];
    assets?: Asset[];
    onOpenResource?: (resource: VaultResource) => void;
    onOpenAsset?: (asset: Asset) => void;
  }
) {
  const { resources = [], assets, onOpenResource, onOpenAsset, ...rest } = props;

  return render(
    <AssetsCollectionBody
      onRenameResource={vi.fn()}
      resolveResourceUrl={resolveResourceUrl}
      // Keep name-only fixtures explicit unless a test requests the body's defaults.
      visible={['name']}
      {...rest}
      assets={assets ?? resources.map((resource) => localAsset(resource))}
      onOpenAsset={
        onOpenAsset ??
        (onOpenResource ? (asset) => asset.source === 'local' && onOpenResource(asset.resource) : undefined)
      }
    />
  );
}

/** The item element for each layout — the shared layer's own row/card class. */
const ITEM_SELECTOR: Record<CollectionLayout, string> = {
  list: '.collection-entry',
  table: '.collection-table-row',
  card: '.collection-card',
};
const LAYOUTS: CollectionLayout[] = ['list', 'table', 'card'];

const itemFor = (container: HTMLElement, viewMode: CollectionLayout, index = 0) =>
  container.querySelectorAll<HTMLElement>(ITEM_SELECTOR[viewMode])[index]!;

describe.each(LAYOUTS)('AssetsCollectionBody — %s layout', (viewMode) => {
  it('renders one item per resource it is given, nothing filtered or added', () => {
    const resources = [
      makeResource({ id: 'house', name: 'house.png', kind: 'image' }),
      makeResource({ id: 'manual', name: 'manual.pdf', kind: 'pdf' }),
      makeResource({ id: 'floorplan', name: 'floorplan.png', kind: 'image', parentId: null }),
    ];

    const { container } = renderAssets({ resources, viewMode });

    expect(container.querySelectorAll(ITEM_SELECTOR[viewMode])).toHaveLength(3);
    expect(screen.getByText('house')).toBeInTheDocument();
    expect(screen.getByText('manual')).toBeInTheDocument();
    expect(screen.getByText('floorplan')).toBeInTheDocument();
  });

  it('flashes only the revealed asset by durable identity without opening or selecting it', () => {
    const resources = [makeResource({ id: 'first' }), makeResource({ id: 'second' })];
    const onOpenResource = vi.fn();
    const onRevealHandled = vi.fn();
    const revealRequest = { destination: 'assets', resourceId: 'second', folderId: null } as const;
    const { container } = renderAssets({ resources, viewMode, onOpenResource, revealRequest, onRevealHandled,
      visible: viewMode === 'card' ? [] : ['name'] });
    const target = container.querySelector('[data-resource-id="second"]')!;
    expect(target).toHaveAttribute('data-reveal-highlight', 'visible');
    expect(container.querySelector('[data-resource-id="first"]')).not.toHaveAttribute('data-reveal-highlight');
    expect(target.getAttribute('aria-selected')).not.toBe('true');
    expect(onOpenResource).not.toHaveBeenCalled();
    expect(onRevealHandled).toHaveBeenCalledWith(revealRequest);
  });

  it('acknowledges an absent target without revealing a different asset', () => {
    const onRevealHandled = vi.fn();
    const revealRequest = { destination: 'assets', resourceId: 'missing', folderId: null } as const;
    const { container } = renderAssets({ resources: [makeResource()], viewMode, revealRequest, onRevealHandled });
    expect(container.querySelector('[data-reveal-highlight]')).toBeNull();
    expect(onRevealHandled).toHaveBeenCalledWith(revealRequest);
  });

  it('renders correctly with an empty collection', () => {
    const { container } = renderAssets({ resources: [], viewMode });

    expect(container.querySelectorAll(ITEM_SELECTOR[viewMode])).toHaveLength(0);
  });

  it('shows no kind/type label in any layout — the preview shows what it is', () => {
    const { container } = renderAssets({
      resources: [
        makeResource({ id: 'house', name: 'house.png', kind: 'image' }),
        makeResource({ id: 'manual', name: 'manual.pdf', kind: 'pdf' }),
      ],
      viewMode,
    });

    expect(container.querySelector('.card-title-section__metadata')).toBeNull();
    expect(screen.queryByText('Image')).toBeNull();
    expect(screen.queryByText('PDF')).toBeNull();
    expect(screen.queryByText('Type')).toBeNull();
  });

  it('distinguishes image and pdf items: by media in the card, by the preview that leads the name in List and Table', () => {
    const { container } = renderAssets({
      resources: [
        makeResource({ id: 'house', name: 'house.png', kind: 'image' }),
        makeResource({ id: 'manual', name: 'manual.pdf', kind: 'pdf' }),
      ],
      viewMode,
    });

    const item = (index: number) => itemFor(container, viewMode, index);
    if (viewMode === 'card') {
      expect(item(0).querySelector('.collection-card__media img')).not.toBeNull();
      expect(item(1).querySelector('.collection-card__media .asset-pdf-preview')).not.toBeNull();
      expect(item(0).querySelector('.card-title-section__leading')).toBeNull();
      expect(item(1).querySelector('.card-title-section__leading')).toBeNull();
      return;
    }
    // The preview (the image itself / a PDF icon) stands where the icon would, in the name.
    // The list's leading slot and the table's name cell are both the entry's.
    expect(item(0).querySelector('.collection-entry__leading .app-thumbnail img')).not.toBeNull();
    expect(item(1).querySelector('.collection-entry__leading .app-icon[data-icon="pdf"]')).not.toBeNull();
    // (the checkbox that swaps in on hover is in the leading box too — only the resting node is the preview)
    expect(item(0).querySelector('.collection-entry__leading-rest svg')).toBeNull();
    expect(item(1).querySelector('.asset-pdf-preview')).toBeNull();
  });

  it('clicking an image invokes onOpenResource with the resource — the existing image overlay', () => {
    const onOpenResource = vi.fn();
    const resource = makeResource({ id: 'house', name: 'house.png', kind: 'image' });
    const { container } = renderAssets({ resources: [resource], viewMode, onOpenResource });

    fireEvent.click(itemFor(container, viewMode));

    expect(onOpenResource).toHaveBeenCalledWith(resource);
  });

  it('clicking a pdf invokes onOpenResource with the resource — the existing PDF viewer', () => {
    const onOpenResource = vi.fn();
    const resource = makeResource({ id: 'manual', name: 'manual.pdf', kind: 'pdf' });
    const { container } = renderAssets({ resources: [resource], viewMode, onOpenResource });

    fireEvent.click(itemFor(container, viewMode));

    expect(onOpenResource).toHaveBeenCalledWith(resource);
  });

  it('has no three-dot / actions menu on its items, and adds no header controls of its own', () => {
    const { container } = renderAssets({
      resources: [makeResource(), makeResource({ id: 'r2', name: 'b.pdf', kind: 'pdf' })],
      viewMode,
    });

    expect(container.querySelector('button[aria-haspopup="menu"]')).toBeNull();
    expect(container.querySelector('[role="menu"]')).toBeNull();
    expect(container.querySelector('button[aria-label="Upload"], button[aria-label="New"]')).toBeNull();
  });

  describe('rename (F2 on a focused item)', () => {
    const startRename = (container: HTMLElement) => {
      const item = itemFor(container, viewMode);
      item.focus();
      fireEvent.keyDown(item, { key: 'F2' });
    };

    it('F2 turns the name into an inline editor seeded with the extension-free name', () => {
      const { container } = renderAssets({ resources: [makeResource({ name: 'house.png' })], viewMode });

      startRename(container);

      expect(screen.getByRole('textbox')).toHaveTextContent('house');
    });

    it('committing calls onRenameResource with the resource id and the extension-free typed value — two arguments only', () => {
      const onRenameResource = vi.fn();
      const { container } = renderAssets({
        resources: [makeResource({ name: 'house.png', path: '/vault/Projects/house.png', parentId: 'projects' })],
        viewMode,
        onRenameResource,
      });

      startRename(container);
      const field = screen.getByRole('textbox');
      fireEvent.input(field, { target: { textContent: 'cottage' } });
      fireEvent.blur(field);

      expect(onRenameResource).toHaveBeenCalledWith('resource-1', 'cottage');
      expect(onRenameResource.mock.calls[0]).toHaveLength(2);
    });

    it('preserves the extension — the typed value never includes it', () => {
      const onRenameResource = vi.fn();
      const { container } = renderAssets({
        resources: [makeResource({ kind: 'pdf', name: 'manual.pdf' })],
        viewMode,
        onRenameResource,
      });

      startRename(container);
      const field = screen.getByRole('textbox');
      fireEvent.input(field, { target: { textContent: 'guide' } });
      fireEvent.blur(field);

      expect(onRenameResource).toHaveBeenCalledWith('resource-1', 'guide');
    });

    it('an item mid-rename does not open the asset on click', () => {
      const onOpenResource = vi.fn();
      const { container } = renderAssets({ resources: [makeResource()], viewMode, onOpenResource });

      startRename(container);
      fireEvent.click(screen.getByRole('textbox'));

      expect(onOpenResource).not.toHaveBeenCalled();
    });

    it('only the focused item enters rename, and other keys do nothing', () => {
      const { container } = renderAssets({
        resources: [makeResource({ id: 'a', name: 'a.png' }), makeResource({ id: 'b', name: 'b.png' })],
        viewMode,
      });

      const second = itemFor(container, viewMode, 1);
      fireEvent.keyDown(second, { key: 'Enter' });
      expect(screen.queryByRole('textbox')).toBeNull();

      fireEvent.keyDown(second, { key: 'F2' });
      expect(screen.getAllByRole('textbox')).toHaveLength(1);
      expect(itemFor(container, viewMode, 1).querySelector('[role="textbox"]')).not.toBeNull();
      expect(itemFor(container, viewMode, 0).querySelector('[role="textbox"]')).toBeNull();
    });
  });
});

describe('AssetsCollectionBody — which layout renders', () => {
  const resources = () => [makeResource({ id: 'house', name: 'house.png', kind: 'image' })];

  it('List uses the shared list grid + list rows (the same ones notes use)', () => {
    const { container } = renderAssets({ resources: resources(), viewMode: 'list' });

    expect(container.querySelector('.collection-list > .collection-entry')).not.toBeNull();
    expect(container.querySelector('.collection-table, .collection-grid')).toBeNull();
  });

  it('Table uses the generic table with just Name — Size, Created and Last edited are the same Properties the card has (the preview leads the name)', () => {
    const { container } = renderAssets({ resources: resources(), viewMode: 'table' });

    expect([...container.querySelectorAll('.collection-table__header-cell')].map((c) => c.textContent)).toEqual([
      'Name',
    ]);
    expect(container.querySelector('.collection-table__body > .collection-table-row')).not.toBeNull();
    // No "new item" footer row: an asset has no "New" row of its own (Add lives in the header).
    expect(container.querySelector('.collection-table-row--new-item')).toBeNull();
  });

  it('List shows each asset\'s preview in place of an icon, leading the name, in the generic media frame', () => {
    const { container } = renderAssets({
      resources: [
        makeResource({ id: 'house', name: 'house.png', kind: 'image', path: '/vault/Assets/house.png' }),
        makeResource({ id: 'manual', name: 'manual.pdf', kind: 'pdf', path: '/vault/Assets/manual.pdf' }),
      ],
      viewMode: 'list',
    });

    const [imageRow, pdfRow] = [...container.querySelectorAll('.collection-entry')];
    expect(imageRow!.querySelector('.collection-entry__leading .app-thumbnail img')).toHaveAttribute(
      'src',
      'app://vault/Assets/house.png'
    );
    expect(pdfRow!.querySelector('.collection-entry__leading .app-icon[data-icon="pdf"]')).not.toBeNull();
    expect(imageRow!.querySelector('.collection-entry__trailing .collection-media')).toBeNull();
  });

  it('Table draws each asset with the generic header (led by the thumbnail) and text cells', () => {
    const { container } = renderAssets({
      resources: [
        makeResource({ id: 'house', name: 'house.png', kind: 'image', path: '/vault/Assets/house.png' }),
        makeResource({ id: 'manual', name: 'manual.pdf', kind: 'pdf', path: '/vault/Assets/manual.pdf' }),
      ],
      viewMode: 'table',
    });

    const [imageRow, pdfRow] = [...container.querySelectorAll('.collection-table-row')];
    for (const row of [imageRow!, pdfRow!]) {
      expect(row.children).toHaveLength(1);
      expect(row.children[0]).toHaveClass('collection-table-cell--header');
    }

    // The thumbnail leads the name, in place of an icon: the image itself / a PDF's first page, in the shared identity slot.
    expect(imageRow!.querySelector('.app-thumbnail img')).toHaveAttribute(
      'src',
      'app://vault/Assets/house.png'
    );
    expect(pdfRow!.querySelector('.collection-entry__leading .app-icon[data-icon="pdf"]')).not.toBeNull();
  });

  it('Table shows the kind icon when there is no URL resolver', () => {
    const { container } = renderAssets({
      resources: resources(),
      viewMode: 'table',
      resolveResourceUrl: undefined,
    });

    expect(container.querySelector('.app-thumbnail img')).toBeNull();
    expect(container.querySelector('.collection-entry__leading .app-icon')).not.toBeNull();
  });

  it('Card uses the generic grid of generic cards — one per asset, no asset-specific card', () => {
    const { container } = renderAssets({ resources: resources(), viewMode: 'card' });

    const card = container.querySelector('.collection-grid > .collection-card');
    expect(card).not.toBeNull();
    expect(card).toHaveClass('collection-card');
    // An asset card has a preview and a header, never page content.
    expect(card!.querySelector('.collection-card__content')).toBeNull();
    expect(container.querySelector('.note-page-canvas')).toBeNull();
  });

  it('defaults to the collection\'s own default layout (Card, from its definition) when no layout is given', () => {
    const { container } = renderAssets({ resources: resources() });

    expect(container.querySelector('.collection-card')).not.toBeNull();
    expect(container.querySelector('.collection-list')).toBeNull();
  });
});

describe('AssetsCollectionBody — Card previews', () => {
  it('an image card shows the resolved image (existing resolver), filling its area like a cover', () => {
    const { container } = renderAssets({
      resources: [makeResource({ id: 'house', name: 'house.png', path: '/vault/house.png' })],
      viewMode: 'card',
    });

    expect(container.querySelector('.collection-card__media img')).toHaveAttribute('src', 'app://vault/house.png');
  });

  it('a pdf card gets the PDF preview slot, not an image', () => {
    const { container } = renderAssets({
      resources: [makeResource({ id: 'manual', name: 'manual.pdf', kind: 'pdf', path: '/vault/manual.pdf' })],
      viewMode: 'card',
    });

    expect(container.querySelector('.asset-pdf-preview')).not.toBeNull();
    expect(container.querySelector('.collection-card__media img')).toBeNull();
  });
});

describe.each(LAYOUTS)('AssetsCollectionBody — sort (%s layout)', (viewMode) => {
  const resources = () => [
    makeResource({ id: 'z', name: 'zebra.png', kind: 'image', path: '/vault/zebra.png' }),
    makeResource({ id: 'a', name: 'apple.pdf', kind: 'pdf', path: '/vault/apple.pdf' }),
    makeResource({ id: 'm', name: 'mango.png', kind: 'image', path: '/vault/mango.png' }),
  ];
  const order = (container: HTMLElement) =>
    [...container.querySelectorAll<HTMLElement>(ITEM_SELECTOR[viewMode])].map((item) => item.dataset.resourceId);

  it('keeps the given order when there is no sort', () => {
    const { container } = renderAssets({ resources: resources(), viewMode });

    expect(order(container)).toEqual(['z', 'a', 'm']);
  });

  it('sorts by Name A→Z (down) and Z→A (up)', () => {
    const down = renderAssets({ resources: resources(), viewMode, sort: { property: 'name', direction: 'down' } });
    expect(order(down.container)).toEqual(['a', 'm', 'z']);
    cleanup();

    const up = renderAssets({ resources: resources(), viewMode, sort: { property: 'name', direction: 'up' } });
    expect(order(up.container)).toEqual(['z', 'm', 'a']);
  });

  it('sorts by File size (largest first for down), Created and Last edited (newest first) — the file facts the Properties show', () => {
    const sized = (id: string, size: number, createdAt: string, modifiedAt: string) =>
      localAsset(makeResource({ id, name: `${id}.png`, path: `/vault/${id}.png`, metadata: { size, createdAt, modifiedAt } }));
    const assets = [
      sized('a', 10, '2020-01-01T00:00:00.000Z', '2023-01-01T00:00:00.000Z'),
      sized('b', 900, '2022-01-01T00:00:00.000Z', '2021-01-01T00:00:00.000Z'),
      sized('c', 50, '2021-01-01T00:00:00.000Z', '2022-01-01T00:00:00.000Z'),
    ];

    for (const [property, down] of [
      ['size', ['b', 'c', 'a']],
      ['created', ['b', 'c', 'a']],
      ['updated', ['a', 'c', 'b']],
    ] as const) {
      const shown = renderAssets({ assets, viewMode, sort: { property, direction: 'down' } });
      expect(order(shown.container)).toEqual([...down]);
      cleanup();
      const up = renderAssets({ assets, viewMode, sort: { property, direction: 'up' } });
      expect(order(up.container)).toEqual([...down].reverse());
      cleanup();
    }
  });

  it('does not reorder the caller’s array', () => {
    const input = Object.freeze(resources());

    expect(() => renderAssets({ resources: input as VaultResource[], viewMode, sort: { property: 'name', direction: 'down' } })).not.toThrow();
  });
});

// The visible properties, as the page resolves them: the file facts, with or without the name.
const FACTS_ON: PropertyId[] = ['name', 'size', 'created', 'updated'];
const withoutName: PropertyId[] = ['size', 'created', 'updated'];

describe('AssetsCollectionBody — Name property (the card title)', () => {
  const hidden = withoutName;

  it('hides each card title in Card layout when the Name property is off', () => {
    const { container } = renderAssets({ resources: [makeResource()], viewMode: 'card', visible: hidden });

    expect(container.querySelector('.collection-card')).not.toBeNull();
    expect(container.querySelector('.card-title-section')).toBeNull();
  });

  it('shows it by default, and hiding it does not affect List or Table (the name is required there)', () => {
    const shown = renderAssets({ resources: [makeResource()], viewMode: 'card' });
    expect(shown.container.querySelector('.card-title-section')).not.toBeNull();
    shown.unmount();

    for (const viewMode of ['list', 'table'] as const) {
      const { container, unmount } = renderAssets({ resources: [makeResource()], viewMode, visible: hidden });
      expect(container.textContent).toContain('house');
      unmount();
    }
  });

  it('shows the default name without inventing unavailable size metadata', () => {
    const { container } = renderAssets({ resources: [makeResource()], viewMode: 'card', visible: undefined });

    expect(container.querySelector('.collection-card')).not.toBeNull();
    expect(container.querySelector('.card-title-section__title')).toHaveTextContent('house');
    expect(container.querySelector('.card-title-section__description')).toBeNull();
  });

  it('F2 does not start a rename while the card title is hidden', () => {
    const { container } = renderAssets({ resources: [makeResource()], viewMode: 'card', visible: hidden });
    const card = container.querySelector<HTMLElement>('.collection-card')!;

    card.focus();
    fireEvent.keyDown(card, { key: 'F2' });

    expect(container.querySelector('input')).toBeNull();
  });
});

describe('AssetsCollectionBody — metadata properties', () => {
  const withMetadata = makeResource({
    metadata: { size: 12_345, createdAt: '2020-01-02T03:04:05.000Z', modifiedAt: '2020-02-03T04:05:06.000Z' },
  });
  // The format and size share the line right under the title; Created and Edited are one plain line
  // each ("Created 2 Jan, 03:04"). Read back as "Label: value" so the assertions below stay about the facts.
  const lines = (container: HTMLElement) => [
    ...[...container.querySelectorAll('.card-title-section__description')].map((node) => `Size: ${node.querySelector('.card-title-section__description-part:last-child')?.textContent ?? node.textContent}`),
    ...[...container.querySelectorAll('.card-title-section__metadata-item')].map((node) =>
      node.textContent!.replace(/^(\w+) /, '$1: ')
    ),
  ];

  it('shows name and size on a card by default, with dates hidden', () => {
    const { container } = renderAssets({ resources: [withMetadata], viewMode: 'card', visible: undefined });

    expect(lines(container)).toEqual(['Size: 12 KB']);
    expect(container.querySelector('.card-title-section__title')).toHaveTextContent('house');
    expect([...container.querySelectorAll('.card-title-section__description-part')].map(part => part.textContent)).toEqual(['PNG', '12 KB']);
  });

  it('shows File size, Created and Edited once their properties are on, one per line', () => {
    const { container } = renderAssets({
      resources: [withMetadata],
      viewMode: 'card',
      visible: FACTS_ON,
    });

    const items = lines(container);
    expect(items).toHaveLength(3);
    expect(items[0]).toBe('Size: 12 KB');
    expect([...container.querySelectorAll('.card-title-section__description-part')].map(part => part.textContent)).toEqual(['PNG', '12 KB']);
    expect(items[1]).toMatch(/^Created: /);
    expect(items[2]).toMatch(/^Edited: /);
  });

  it('hides each one when its property is off', () => {
    const off = (key: 'size' | 'created' | 'updated'): PropertyId[] => FACTS_ON.filter((id) => id !== key);

    expect(lines(renderAssets({ resources: [withMetadata], viewMode: 'card', visible: off('size') }).container)).toHaveLength(2);
    cleanup();
    const noCreated = lines(renderAssets({ resources: [withMetadata], viewMode: 'card', visible: off('created') }).container);
    expect(noCreated.some((line) => line.startsWith('Created:'))).toBe(false);
    cleanup();
    const noEdited = lines(renderAssets({ resources: [withMetadata], viewMode: 'card', visible: off('updated') }).container);
    expect(noEdited.some((line) => line.startsWith('Edited:'))).toBe(false);
  });
});

describe('AssetsCollectionBody — remote assets', () => {
  const remote: RemoteAsset = {
    id: 'remote:https://example.com/mountain.jpg',
    source: 'remote',
    kind: 'image',
    name: 'mountain.jpg',
    url: 'https://example.com/mountain.jpg',
    references: [],
  };

  it.each(LAYOUTS)('%s lists a remote asset beside a vault file, previewed from its own URL', (viewMode) => {
    const { container } = renderAssets({ resources: [makeResource()], assets: [localAsset(makeResource()), remote], viewMode });

    expect(container.querySelectorAll(ITEM_SELECTOR[viewMode])).toHaveLength(2);
    expect(container.textContent).toContain('mountain');
    expect(container.querySelector(`img[src="${remote.url}"]`)).not.toBeNull();
  });

  it.each(LAYOUTS)('%s opens a remote asset with the asset itself', (viewMode) => {
    const onOpenAsset = vi.fn();
    const { container } = renderAssets({ assets: [remote], viewMode, onOpenAsset });

    fireEvent.click(itemFor(container, viewMode));

    expect(onOpenAsset).toHaveBeenCalledWith(remote);
  });

  it.each(LAYOUTS)('%s: F2 on a remote asset renames nothing (there is no file)', (viewMode) => {
    const { container } = renderAssets({ assets: [remote], viewMode });
    const item = itemFor(container, viewMode);

    item.focus();
    fireEvent.keyDown(item, { key: 'F2' });

    expect(container.querySelector('input')).toBeNull();
  });
});

describe('AssetsCollectionBody — the file-fact Properties govern List and Table, like the card', () => {
  const FACTS = { size: 12_345, createdAt: '2020-01-02T03:04:05.000Z', modifiedAt: '2020-02-03T04:05:06.000Z' };
  const file = () => localAsset(makeResource({ metadata: FACTS }));
  const on = FACTS_ON;
  const off: PropertyId[] = ['name'];
  const remote: RemoteAsset = {
    id: 'remote:https://example.com/mountain.jpg',
    source: 'remote',
    kind: 'image',
    name: 'mountain.jpg',
    url: 'https://example.com/mountain.jpg',
    references: [],
  };

  it('Table: File size, Created and Last edited are columns only while their Properties are on', () => {
    const shown = renderAssets({ assets: [file()], viewMode: 'table', visible: on });
    expect([...shown.container.querySelectorAll('.collection-table__header-cell')].map((c) => c.textContent)).toEqual([
      'Name',
      'Size',
      'Created',
      'Last edited',
    ]);
    expect(shown.container.querySelector('.collection-table-row__size')).toHaveTextContent('12 KB');
    expect(shown.container.querySelector('.collection-table-row__created')).toHaveAttribute('data-date', FACTS.createdAt);
    expect(shown.container.querySelector('.collection-table-row__updated')).toHaveAttribute('data-date', FACTS.modifiedAt);
    shown.unmount();

    const hidden = renderAssets({ assets: [file()], viewMode: 'table', visible: off });
    expect([...hidden.container.querySelectorAll('.collection-table__header-cell')].map((c) => c.textContent)).toEqual([
      'Name',
    ]);
  });

  it('Table: each property turns only its own column on', () => {
    for (const [key, label] of [
      ['size', 'Size'],
      ['created', 'Created'],
      ['updated', 'Last edited'],
    ] as const) {
      const { container, unmount } = renderAssets({ assets: [file()], viewMode: 'table', visible: [...off, key] });

      expect([...container.querySelectorAll('.collection-table__header-cell')].map((c) => c.textContent)).toEqual([
        'Name',
        label,
      ]);
      unmount();
    }
  });

  it('Table: a remote asset has no file, so its size and date cells are empty', () => {
    const { container } = renderAssets({ assets: [remote], viewMode: 'table', visible: on });

    for (const column of ['size', 'created', 'updated']) {
      expect(container.querySelector(`.collection-table-row__${column}`)).toBeEmptyDOMElement();
    }
  });

  it('List: the same Properties are the row metadata — size, created, last edited — and nothing when they are off', () => {
    const shown = renderAssets({ assets: [file()], viewMode: 'list', visible: on });
    const metadata = [...shown.container.querySelectorAll('.collection-entry-properties')].map((s) => s.textContent);
    expect(metadata[0]).toBe('12 KB');
    expect(metadata).toHaveLength(3);
    shown.unmount();

    const hidden = renderAssets({ assets: [file()], viewMode: 'list', visible: off });
    expect(hidden.container.querySelector('.collection-entry__trailing')).toBeNull();
  });

  it('the Card still lists the same facts as its own lines, from the same properties', () => {
    const { container } = renderAssets({ assets: [file()], viewMode: 'card', visible: on });

    // The size under the title, then Created and Edited — each one plain line, not a label span and a value span.
    expect(container.querySelector('.card-title-section__description')).not.toBeNull();
    expect([...container.querySelectorAll('.card-title-section__metadata-item')].map((n) => n.textContent!.split(' ')[0])).toEqual([
      'Created',
      'Edited',
    ]);
  });
});

describe('AssetsCollectionBody — Card grid', () => {
  it('uses the asset grid — up to 7 columns, at least 140px each, compact gap — and the 4:3 preview shape with natural card heights, set through the generic grid and card props', () => {
    const { container } = renderAssets({ resources: [makeResource()], viewMode: 'card' });

    const grid = container.querySelector<HTMLElement>('.collection-grid')!;
    expect(grid.style.getPropertyValue('--collection-grid-min')).toBe('140px');
    expect(grid.style.getPropertyValue('--collection-grid-max')).toBe('7');
    expect(grid).toHaveClass('collection-grid--compact');
    expect(grid.style.alignItems).toBe('start');
    expect(container.querySelector<HTMLElement>('.collection-card')!.style.aspectRatio).toBe('');
    expect(container.querySelector<HTMLElement>('.collection-card__media')!.style.aspectRatio).toBe('4 / 3');
  });
});

describe('AssetsCollectionBody — Create affordance', () => {
  it('renders exactly the asset cards, with no trailing Upload card even when creation is available', () => {
    const onCreate = vi.fn();
    const { container, queryByLabelText } = renderAssets({ resources: [makeResource(), makeResource({ id: 'r2', name: 'b.png' })], viewMode: 'card', onCreate });
    expect(container.querySelectorAll('.collection-grid > .collection-card')).toHaveLength(2);
    expect(queryByLabelText('Upload')).toBeNull();
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('List and Table end with the contextual "Upload" row, which calls the same handler', () => {
    for (const viewMode of ['list', 'table'] as const) {
      const onCreate = vi.fn();
      const { container, getByText, unmount } = renderAssets({ resources: [makeResource()], viewMode, onCreate });

      const row = getByText('Upload').closest(viewMode === 'list' ? '.collection-entry' : '.collection-table-row--new-item')!;
      expect(row.closest(viewMode === 'list' ? '.collection-list' : '.collection-table__body')!.lastElementChild).toBe(
        viewMode === 'list' ? row : row
      );
      expect(container.querySelector('.collection-card--empty')).toBeNull();

      fireEvent.click(row);
      expect(onCreate, viewMode).toHaveBeenCalledTimes(1);
      unmount();
    }
  });

  it('with no assets at all, every layout shows the empty state — and no Create row or card', () => {
    for (const viewMode of LAYOUTS) {
      const { container, getByRole, queryByText, queryByLabelText, unmount } = renderAssets({ resources: [], viewMode, onCreate: vi.fn() });

      expect(getByRole('status'), viewMode).toBeInTheDocument();
      expect(queryByText('Upload'), viewMode).toBeNull();
      expect(queryByLabelText('Upload'), viewMode).toBeNull();
      expect(container.querySelector('.collection-card--empty'), viewMode).toBeNull();
      unmount();
    }
  });

  it('nothing is created without a handler, in any layout', () => {
    for (const viewMode of LAYOUTS) {
      const { container, queryByText, unmount } = renderAssets({ resources: [makeResource()], viewMode });

      expect(container.querySelector('.collection-card--empty'), viewMode).toBeNull();
      expect(queryByText('Upload'), viewMode).toBeNull();
      unmount();
    }
  });
});

describe('AssetsCollectionBody — right-click menu', () => {
  const imageResources = [
    makeResource({ id: 'a', name: 'house.png', path: '/vault/Assets/house.png' }),
    makeResource({ id: 'b', name: 'boat.png', path: '/vault/Assets/boat.png' }),
  ];

  const assetMenu = (acted: string[]) => (asset: Asset) => {
    if (asset.source !== 'local') {
      return null;
    }
    const menu = buildResourceActionMenu('asset', { assetKind: asset.kind, status: 'active' }, 'overlay');
    return {
      menu,
      handlers: Object.fromEntries(menu.map((item) => [item.id, () => acted.push(`${item.id}:${asset.resource.id}`)])),
    };
  };

  const contextmenu = (element: Element) => {
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 30 });
    act(() => {
      element.dispatchEvent(event);
    });
    return event;
  };

  it.each(LAYOUTS)('%s: right-clicking an asset opens Clutter\'s menu and not the native one', (viewMode) => {
    const { container } = renderAssets({ resources: imageResources, viewMode, assetMenu: assetMenu([]) });

    const event = contextmenu(itemFor(container, viewMode));

    expect(event.defaultPrevented).toBe(true);
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('opens from the image and from the label inside a card, not only its edge', () => {
    const { container } = renderAssets({ resources: imageResources, viewMode: 'card', assetMenu: assetMenu([]) });
    const card = itemFor(container, 'card');

    for (const target of [card.querySelector('img')!, screen.getByText('house')]) {
      const event = contextmenu(target);
      expect(event.defaultPrevented).toBe(true);
      expect(screen.getByRole('menu')).toBeInTheDocument();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    }
  });

  it('acts on the right-clicked asset and highlights only that card while open', () => {
    const acted: string[] = [];
    const { container } = renderAssets({ resources: imageResources, viewMode: 'card', assetMenu: assetMenu(acted) });

    contextmenu(itemFor(container, 'card', 1));

    expect(container.querySelectorAll("[data-context-menu-open='true']")).toHaveLength(1);
    expect(itemFor(container, 'card', 1)).toHaveAttribute('data-context-menu-open', 'true');

    const archive = buildResourceActionMenu('asset', { assetKind: 'image', status: 'active' }, 'overlay').find((item) => item.id === 'archive')!;
    fireEvent.click(screen.getByText(archive.label));
    expect(acted).toEqual(['archive:b']);
    expect(container.querySelector("[data-context-menu-open='true']")).toBeNull();
  });

  it('still suppresses the native menu for an asset with no menu (a remote image)', () => {
    const remote: RemoteAsset = {
      id: 'remote:https://example.com/x.png',
      source: 'remote',
      kind: 'image',
      name: 'x.png',
      url: 'https://example.com/x.png',
      references: [],
    } as unknown as RemoteAsset;
    const { container } = renderAssets({ assets: [remote], viewMode: 'card', assetMenu: assetMenu([]) });

    const event = contextmenu(itemFor(container, 'card'));

    expect(event.defaultPrevented).toBe(true);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('a folder card opens the folder menu', () => {
    const { container } = renderAssets({
      resources: imageResources,
      viewMode: 'card',
      folders: [folderEntry({ id: 'f1', title: 'Trips' })],
      folderMenu: () => ({ menu: buildResourceActionMenu('folder', { status: 'active' }, 'context'), handlers: {} }),
    });

    const event = contextmenu(container.querySelector('.collection-grid--fixed-rows > .collection-card')!);

    expect(event.defaultPrevented).toBe(true);
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });
});

describe.each(LAYOUTS)('AssetsCollectionBody keyboard navigation — %s', (viewMode) => {
  it('moves focus without opening assets and leaves F2 to the existing rename owner', () => {
    const onOpenAsset = vi.fn();
    const { container } = renderAssets({
      viewMode, onOpenAsset,
      resources: [makeResource({ id: 'first', name: 'first.png' }), makeResource({ id: 'second', name: 'second.png' })],
    });
    const first = itemFor(container, viewMode);
    const second = itemFor(container, viewMode, 1);
    expect(first.tabIndex).toBe(0);
    expect(second.tabIndex).toBe(0);
    act(() => first.focus());
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(second).toHaveFocus();
    expect(onOpenAsset).not.toHaveBeenCalled();
    fireEvent.keyDown(second, { key: 'F2' });
    expect(screen.getByRole('textbox')).toHaveTextContent('second');
    expect(second).not.toHaveAttribute('data-roving-navigation-item');
    expect(onOpenAsset).not.toHaveBeenCalled();
  });
});

describe.each(LAYOUTS)('AssetsCollectionBody explicit rename return — %s', viewMode => {
  it.each(['Enter', 'Escape'])('returns to the renamed row on %s without activating the asset', key => {
    const onOpenAsset = vi.fn();
    const onRenameResource = vi.fn();
    const { container } = renderAssets({
      viewMode, onOpenAsset, onRenameResource,
      resources: [makeResource({ id: 'first', name: 'first.png' }), makeResource({ id: 'second', name: 'second.png' })],
    });
    const row = itemFor(container, viewMode, 1);
    act(() => row.focus());
    fireEvent.keyDown(row, { key: 'F2' });
    const field = screen.getByRole('textbox');
    expect(field).toHaveFocus();
    fireEvent.input(field, { target: { textContent: 'renamed' } });
    fireEvent.keyDown(field, { key });
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(row).toHaveFocus();
    expect(row).toHaveAttribute('tabindex', '0');
    expect(onOpenAsset).not.toHaveBeenCalled();
    if (key === 'Enter') expect(onRenameResource).toHaveBeenCalledExactlyOnceWith('second', 'renamed');
    else expect(onRenameResource).not.toHaveBeenCalled();
  });

  it('does not take focus back from an ordinary blur destination', () => {
    const { container } = renderAssets({
      viewMode, onOpenAsset: vi.fn(),
      resources: [makeResource({ id: 'first', name: 'first.png' }), makeResource({ id: 'second', name: 'second.png' })],
    });
    const first = itemFor(container, viewMode);
    const second = itemFor(container, viewMode, 1);
    act(() => first.focus());
    fireEvent.keyDown(first, { key: 'F2' });
    expect(screen.getByRole('textbox')).toHaveFocus();
    act(() => second.focus());
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(second).toHaveFocus();
  });
});
