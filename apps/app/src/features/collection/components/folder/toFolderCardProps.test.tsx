// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CollectionCard } from '@features/collection/components/card/CollectionCard';
import type { CollectionEntryModel } from '../../page/CollectionEntryModel';
import { folderEntry, type EntryFixture } from '../../testing/collectionEntry';

import { FOLDER_GRID, toFolderCardProps } from './toFolderCardProps';

afterEach(cleanup);

const entry = (fixture: EntryFixture = {}): CollectionEntryModel =>
  folderEntry({ id: 'f1', title: 'Projects', onClick: () => {}, subfolderCount: 2, noteCount: 5, ...fixture });

const draw = (model: CollectionEntryModel) => render(<CollectionCard {...toFolderCardProps(model)} />);

describe('toFolderCardProps', () => {
  it('is a shared CollectionCard: the folder icon, its name and its counts as the description', () => {
    const { container } = draw(entry());
    const card = container.firstElementChild!;

    expect(card).toHaveClass('collection-card');
    expect(card.querySelector('.collection-card__media, .collection-card__content')).toBeNull();
    expect(card.querySelector('.card-title-section__title')).toHaveTextContent('Projects');
    expect(card.querySelector('.card-title-section__leading svg')).not.toBeNull();
    expect(card.querySelector('.card-title-section__description')).toHaveTextContent('2 Subfolders · 5 Notes');
    expect(card.querySelector('.collection-card__header .card-title-section')).not.toBeNull();
  });

  it.each([0, 1, 12])('shows %i actual assets rather than notes in an Assets folder', assetCount => {
    const { container } = draw(entry({ assetCount, noteCount: undefined }));
    expect(container.querySelector('.card-title-section__description')).toHaveTextContent(`2 Subfolders · ${assetCount} Assets`);
  });

  it("draws the folder's emoji instead of the icon", () => {
    const { container } = draw(entry({ emoji: '📁' }));

    expect(container.querySelector('.emoji-icon')).toHaveTextContent('📁');
  });

  it('a count the entry lacks defaults to zero, but an entry with no counts at all shows just its name', () => {
    const { container, rerender } = draw(entry({ subfolderCount: undefined }));
    expect(container.querySelector('.card-title-section__description')).toHaveTextContent('0 Subfolders · 5 Notes');

    rerender(<CollectionCard {...toFolderCardProps(entry({ subfolderCount: undefined, noteCount: undefined }))} />);
    expect(container.querySelector('.card-title-section__description')).toBeNull();
    expect(container.querySelector('.card-title-section__title')).toHaveTextContent('Projects');
  });

  it('is selected when the entry is, and opens the folder on click and Enter', () => {
    const onClick = vi.fn();
    const { container } = draw(entry({ selected: true, onClick }));
    const card = container.firstElementChild!;

    expect(card).toHaveClass('collection-card--selected');
    fireEvent.click(card);
    fireEvent.keyDown(card, { key: 'Enter' });
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('declares its grid: one tile tall rows of cards 200px to 1/5 of the row', () => {
    expect(FOLDER_GRID).toEqual({ columns: { min: 200, max: 5 }, rowHeight: 64 });
  });
});
