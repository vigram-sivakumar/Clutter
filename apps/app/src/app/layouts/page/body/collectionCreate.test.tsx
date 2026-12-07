// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type { Asset } from '@core/vault/models/Asset';
import { localAsset } from '@core/vault/testing/localAsset';
import { noteEntry } from '@features/collection/testing/collectionEntry';
import { noteVisible } from '@features/collection/testing/visibleProperties';
import { resolveCollectionView } from '@core/presentation/collection/resolveCollectionView';
import { ASSETS_COLLECTION } from '@core/presentation/collection/collectionDefinitions';

import { AssetsCollectionBody } from './AssetsCollectionBody';
import { CollectionBody } from './CollectionBody';

/** Every layout uses the same creation affordance and the collection's contextual label. */

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}
beforeAll(() => vi.stubGlobal('ResizeObserver', ResizeObserverMock));
afterAll(() => vi.unstubAllGlobals());
afterEach(cleanup);

const LAYOUTS = ['list', 'table', 'card'] as const;
const ROW_LAYOUTS = ['list', 'table'] as const;

const photo = (): Asset =>
  localAsset({ id: 'img', kind: 'image', name: 'house.png', path: '/vault/Assets/house.png', parentId: 'assets' });

/** The affordance each layout draws, and the element a click goes to. */
const AFFORDANCE = {
  list: (c: HTMLElement) => c.querySelector<HTMLElement>('.collection-list > .collection-entry--new'),
  table: (c: HTMLElement) => c.querySelector<HTMLElement>('.collection-table-row--new-item'),
  card: (c: HTMLElement) => c.querySelector<HTMLElement>('.collection-grid > .collection-card--empty'),
};

describe('Create — notes (a note collection)', () => {
  it.each(ROW_LAYOUTS)('%s ends with a contextual "New note" affordance that calls the bound handler', (layout) => {
    const onCreate = vi.fn();
    const { container } = render(
      <CollectionBody notes={[noteEntry()]} viewMode={layout} visible={noteVisible()} onCreate={onCreate} />
    );

    const affordance = AFFORDANCE[layout](container)!;
    expect(affordance, layout).not.toBeNull();
    expect(affordance.textContent).toBe('New note');

    fireEvent.click(affordance);
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it.each(LAYOUTS)('%s offers no Create without a handler', (layout) => {
    const { container } = render(<CollectionBody notes={[noteEntry()]} viewMode={layout} visible={noteVisible()} />);

    expect(AFFORDANCE[layout](container), layout).toBeNull();
  });
});

describe('Create — templates', () => {
  it.each(ROW_LAYOUTS)('%s uses the supplied New template label and handler', (layout) => {
    const onCreate = vi.fn();
    const { container } = render(
      <CollectionBody notes={[noteEntry()]} viewMode={layout} visible={noteVisible()} onCreate={onCreate} emptyCreateLabel="New template" />
    );
    const affordance = AFFORDANCE[layout](container)!;
    expect(affordance).not.toBeNull();
    expect(affordance.textContent).toBe('New template');
    fireEvent.click(affordance);
    expect(onCreate).toHaveBeenCalledOnce();
  });
});

describe('Create — assets', () => {
  it.each(ROW_LAYOUTS)('%s ends with an "Upload" affordance, calling the bound handler', (layout) => {
    const onCreate = vi.fn();
    const { container } = render(
      <AssetsCollectionBody
        assets={[photo()]}
        viewMode={layout}
        visible={resolveCollectionView(ASSETS_COLLECTION, { layout }).visible}
        resolveResourceUrl={(path) => `app://vault${path}`}
        onRenameResource={vi.fn()}
        onCreate={onCreate}
      />
    );

    const affordance = AFFORDANCE[layout](container)!;
    expect(affordance, layout).not.toBeNull();
    expect(affordance.textContent).toBe('Upload');

    fireEvent.click(affordance);
    expect(onCreate).toHaveBeenCalledTimes(1);
  });
});

describe('Create — a completely empty collection', () => {
  it.each(LAYOUTS)('notes, %s: the empty state replaces the layout, with no Create row or card', (layout) => {
    const { container, getByRole } = render(
      <CollectionBody notes={[]} viewMode={layout} visible={noteVisible()} onCreate={vi.fn()} />
    );

    expect(getByRole('status')).toBeInTheDocument();
    expect(AFFORDANCE[layout](container)).toBeNull();
    expect(container.querySelector('.collection-table, .collection-list')).toBeNull();
  });

  it.each(LAYOUTS)('assets, %s: the empty state replaces the layout, with no Create row or card', (layout) => {
    const { container, getByRole } = render(
      <AssetsCollectionBody
        assets={[]}
        viewMode={layout}
        resolveResourceUrl={(path) => path}
        onRenameResource={vi.fn()}
        onCreate={vi.fn()}
      />
    );

    expect(getByRole('status')).toBeInTheDocument();
    expect(AFFORDANCE[layout](container)).toBeNull();
  });

  it('a collection holding only folders is not empty: it keeps its folders — and the empty notes section offers no Create', () => {
    const { queryByRole, getByText, queryByText } = render(
      <CollectionBody
        folders={[{ ...noteEntry({ id: 'f', title: 'Folder' }), type: 'folder' }]}
        notes={[]}
        viewMode="table"
        visible={noteVisible()}
        onCreate={vi.fn()}
      />
    );

    expect(queryByRole('status')).toBeNull(); // not the whole-collection empty state
    expect(getByText('Folder')).toBeInTheDocument();
    expect(queryByText('New note')).toBeNull(); // no notes → no notes Create
  });

  it('a completely empty collection offers the page\'s own call to action — here "New note" — not the generic "Create"', () => {
    const onCreate = vi.fn();
    const { getByText, queryByText } = render(
      <CollectionBody notes={[]} viewMode="table" visible={noteVisible()} onCreate={onCreate} emptyCreateLabel="New note" />
    );

    expect(queryByText('Create')).toBeNull();
    fireEvent.click(getByText('New note'));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it('assets: the empty state\'s action is the page\'s label ("Upload") and calls the same handler', () => {
    const onCreate = vi.fn();
    const { getByText } = render(
      <AssetsCollectionBody assets={[]} resolveResourceUrl={(path) => path} onRenameResource={vi.fn()} onCreate={onCreate} emptyCreateLabel="Upload" />
    );

    fireEvent.click(getByText('Upload'));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it('assets: the empty state\'s call to action carries the icon the page passes', () => {
    const { container } = render(
      <AssetsCollectionBody assets={[]} resolveResourceUrl={(path) => path} onRenameResource={vi.fn()} onCreate={vi.fn()} emptyCreateLabel="Upload" emptyCreateIcon="upload" />
    );

    expect(container.querySelector('.collection-empty-state button svg, .collection-empty-state button img')).not.toBeNull();
  });

  it('folder sections have exactly one card per real folder in every layout', () => {
    for (const layout of LAYOUTS) {
      const { container, queryByLabelText, unmount } = render(
        <CollectionBody folders={[{ ...noteEntry({ id: 'f', title: 'Folder' }), type: 'folder' }]} notes={[noteEntry()]} viewMode={layout} visible={noteVisible()} onCreate={vi.fn()} />
      );
      expect(container.querySelectorAll('.collection-grid--fixed-rows > .collection-card')).toHaveLength(1);
      expect(queryByLabelText('New folder')).toBeNull();
      unmount();
    }
  });

  it.each(['New note', 'New template'])('card mode has no trailing %s action', (label) => {
    const onCreate = vi.fn();
    const { container, queryByLabelText } = render(<CollectionBody notes={[noteEntry()]} viewMode="card" onCreate={onCreate} emptyCreateLabel={label} />);
    expect(container.querySelectorAll('.collection-card')).toHaveLength(1);
    expect(queryByLabelText(label)).toBeNull();
    expect(onCreate).not.toHaveBeenCalled();
  });

  it.each(ROW_LAYOUTS)('notes, %s: Create appears once there is a note, and not before', (layout) => {
    const withNote = render(<CollectionBody notes={[noteEntry()]} viewMode={layout} visible={noteVisible()} onCreate={vi.fn()} />);
    expect(AFFORDANCE[layout](withNote.container), layout).not.toBeNull();
    withNote.unmount();

    const folderOnly = render(
      <CollectionBody
        folders={[{ ...noteEntry({ id: 'f', title: 'Folder' }), type: 'folder' }]}
        notes={[]}
        viewMode={layout}
        visible={noteVisible()}
        onCreate={vi.fn()}
      />
    );
    expect(AFFORDANCE[layout](folderOnly.container), layout).toBeNull();
  });

  it('a notes section that is not drawn (Daily Notes root) with no folders is empty too', () => {
    const { getByRole } = render(<CollectionBody folders={[]} notes={[noteEntry()]} showNotes={false} />);

    expect(getByRole('status')).toBeInTheDocument();
  });
});
