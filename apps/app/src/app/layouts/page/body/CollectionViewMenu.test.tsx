// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { PROPERTY_IDS, isSortableProperty, propertyLabel, type PropertyId } from '@core/properties/collectionProperties';
import type { CollectionSort } from '@core/properties/collectionSort';
import type { CollectionLayout, PropertyOverrides } from '@core/properties/collectionViewConfig';
import {
  ALL_COLLECTION_DEFINITIONS,
  ARCHIVE_COLLECTION,
  ASSETS_COLLECTION,
  FOLDER_COLLECTION,
  TASKS_COLLECTION,
  TASKS_COMPLETED_COLLECTION,
  TASK_INBOX_COLLECTION,
  type CollectionDefinition,
} from '@core/presentation/collection/collectionDefinitions';
import { resolveCollectionView, type ResolvedCollectionView } from '@core/presentation/collection/resolveCollectionView';

import { CollectionViewMenu } from './CollectionViewMenu';

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  cleanup();
});

function renderMenu(
  overrides: {
    definition?: CollectionDefinition;
    layout?: CollectionLayout;
    propertyOverrides?: PropertyOverrides;
    sort?: CollectionSort;
    /** A hand-made view, for a shape no definition produces. */
    view?: ResolvedCollectionView;
    resetView?: { enabled: boolean; onReset: () => void };
    keyboard?: boolean;
  } = {}
) {
  const onLayoutChange = vi.fn();
  const onPropertyChange = vi.fn();
  const onSortChange = vi.fn();
  const view =
    overrides.view ??
    resolveCollectionView(overrides.definition ?? FOLDER_COLLECTION, {
      layout: overrides.layout ?? 'list',
      // The List has its own overrides; every other layout uses the shared ones.
      ...((overrides.layout ?? 'list') === 'list'
        ? { listPropertyOverrides: overrides.propertyOverrides }
        : { propertyOverrides: overrides.propertyOverrides }),
      sort: overrides.sort,
    });
  const utils = render(
    <CollectionViewMenu
      view={view}
      onLayoutChange={onLayoutChange}
      onPropertyChange={onPropertyChange}
      onSortChange={onSortChange}
      resetView={overrides.resetView}
    />
  );
  const trigger = utils.getByRole('button', { name: 'View options' });
  if (overrides.keyboard) {
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
  } else fireEvent.pointerDown(trigger);
  fireEvent.click(trigger);
  return { ...utils, onLayoutChange, onPropertyChange, onSortChange };
}

/** Navigates from the root view into the Properties submenu. */
function openPropertiesSubmenu(getByText: (text: string) => HTMLElement) {
  fireEvent.click(getByText('Properties'));
}

const menuLabels = () => [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.querySelector('.menu__item-label')?.textContent?.trim() ?? '');

/** Navigate through the same replacement menu as Properties. */
function openSortSubmenu(getByText: (text: string) => HTMLElement) {
  fireEvent.click(getByText('Sort by'));
}

const sortLabels = () => {
  const row = [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.querySelector('.menu__item-label')?.textContent?.trim() === 'Sort by');
  if (!row) return [];
  fireEvent.click(row);
  const labels = menuLabels();
  fireEvent.click(document.querySelector('button[aria-label="Back to configure"]')!);
  return labels;
};

describe('CollectionViewMenu — keyboard entry', () => {
  it('starts a mixed root at its first action and the sort view at the explicit choice', () => {
    const { getByRole, onSortChange, onLayoutChange } = renderMenu({
      layout: 'table', sort: { property: 'created', direction: 'down' }, keyboard: true,
    });
    const root = getByRole('menu');
    expect(root).toHaveFocus();
    expect(root).toHaveAttribute('aria-activedescendant', getByRole('menuitem', { name: 'List' }).id);
    fireEvent.keyDown(root, { key: 'End' });
    expect(root).toHaveAttribute('aria-activedescendant', getByRole('menuitem', { name: 'Sort by' }).id);
    fireEvent.keyDown(root, { key: 'Enter' });
    const panel = getByRole('menu');
    const created = getByRole('menuitem', { name: /Created/ });
    expect(panel).toHaveFocus();
    expect(panel).toHaveAttribute('aria-activedescendant', created.id);
    expect(created).toHaveAttribute('aria-current', 'true');
    expect(onSortChange).not.toHaveBeenCalled();
    expect(onLayoutChange).not.toHaveBeenCalled();
    fireEvent.keyDown(panel, { key: 'Enter' });
    expect(onSortChange).toHaveBeenCalledExactlyOnceWith({ property: 'created', direction: 'up' });
    expect(panel).toBeInTheDocument();
    fireEvent.keyDown(panel, { key: 'ArrowLeft' });
    const returned = getByRole('menu');
    expect(returned).toHaveFocus();
    expect(returned).toHaveAttribute('aria-activedescendant', getByRole('menuitem', { name: 'Sort by' }).id);
    expect(onLayoutChange).not.toHaveBeenCalled();
  });

  it('uses the first enabled property toggle and preserves neutral pointer reopen', () => {
    const { getByRole, onPropertyChange } = renderMenu({ keyboard: true });
    const root = getByRole('menu');
    const properties = getByRole('menuitem', { name: 'Properties' });
    for (let i = 0; i < 8 && root.getAttribute('aria-activedescendant') !== properties.id; i++) {
      fireEvent.keyDown(root, { key: 'ArrowDown' });
    }
    expect(root).toHaveAttribute('aria-activedescendant', properties.id);
    fireEvent.keyDown(root, { key: 'Enter' });
    const panel = getByRole('menu');
    expect(panel).toHaveFocus();
    expect(getByRole('menuitem', { name: 'Name' })).toHaveAttribute('aria-disabled', 'true');
    expect(panel).toHaveAttribute('aria-activedescendant', getByRole('menuitem', { name: 'Description' }).id);
    expect(onPropertyChange).not.toHaveBeenCalled();
    fireEvent.keyDown(panel, { key: 'Escape' });
    const returned = getByRole('menu');
    expect(returned).toHaveFocus();
    expect(returned).toHaveAttribute('aria-activedescendant', getByRole('menuitem', { name: 'Properties' }).id);
    expect(onPropertyChange).not.toHaveBeenCalled();
    fireEvent.keyDown(returned, { key: 'Escape' });
    const trigger = getByRole('button', { name: 'View options' });
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.pointerDown(trigger);
    fireEvent.click(trigger);
    expect(getByRole('menu')).not.toHaveAttribute('aria-activedescendant');
  });

  it('Escape from Sort by restores that opener and does not alter preferences', () => {
    const { getByRole, onSortChange, onLayoutChange, onPropertyChange } = renderMenu({ keyboard: true });
    fireEvent.click(getByRole('menuitem', { name: 'Sort by' }));
    const panel = getByRole('menu');
    const layer = panel.closest('.overlay');
    fireEvent.keyDown(panel, { key: 'Escape' });
    const root = getByRole('menu');
    expect(root.closest('.overlay')).toBe(layer);
    expect(root).toHaveFocus();
    expect(root).toHaveAttribute('aria-activedescendant', getByRole('menuitem', { name: 'Sort by' }).id);
    expect(onSortChange).not.toHaveBeenCalled();
    expect(onLayoutChange).not.toHaveBeenCalled();
    expect(onPropertyChange).not.toHaveBeenCalled();
  });

  it('falls back to the first sort option when no explicit sort exists', () => {
    const { getByRole, onSortChange } = renderMenu({ keyboard: true });
    const root = getByRole('menu');
    fireEvent.keyDown(root, { key: 'End' });
    fireEvent.keyDown(root, { key: 'Enter' });
    expect(getByRole('menu')).toHaveAttribute('aria-activedescendant', getByRole('menuitem', { name: 'Name' }).id);
    expect(onSortChange).not.toHaveBeenCalled();
  });
});

describe('CollectionViewMenu — root view', () => {
  it('shows Group by and Sort by sections for Tasks, with no Display, Layout or Properties controls', () => {
    const onGroupByChange = vi.fn();
    const { container, getByText, queryByText, queryByRole } = render(<CollectionViewMenu
      view={resolveCollectionView(TASKS_COLLECTION, { layout: 'table', groupBy: 'dueDate' })}
      onLayoutChange={vi.fn()} onPropertyChange={vi.fn()} onSortChange={vi.fn()} onGroupByChange={onGroupByChange}
    />);
    fireEvent.click(container.querySelector('[aria-haspopup="menu"]')!);
    const text = document.querySelector('.menu')!.textContent!;
    expect(text.indexOf('Group by')).toBeLessThan(text.indexOf('Sort by'));
    expect(queryByText('Display')).not.toBeInTheDocument();
    for (const label of ['Layout', 'List', 'Table', 'Card', 'Properties']) expect(queryByText(label)).toBeNull();
    expect(queryByRole('button', { name: 'Back to configure' })).toBeNull();
    expect(getByText('None')).toBeInTheDocument();
    expect(queryByText('Show completed')).not.toBeInTheDocument();
    fireEvent.click(getByText('None'));
    expect(onGroupByChange).toHaveBeenCalledWith('none');
    expect(getByText('Sort by')).toBeInTheDocument();
  });

  it('also removes Layout and Properties for the Tasks Inbox', () => {
    const { queryByText } = renderMenu({ definition: TASK_INBOX_COLLECTION });
    expect(queryByText('Layout')).toBeNull();
    expect(queryByText('Properties')).toBeNull();
  });

  it('offers None and Due date for task collections and emits the grouping choice', () => {
    const onGroupByChange = vi.fn();
    const { container, getByText } = render(<CollectionViewMenu
      view={resolveCollectionView(TASKS_COLLECTION)}
      onLayoutChange={vi.fn()}
      onPropertyChange={vi.fn()}
      onSortChange={vi.fn()}
      onGroupByChange={onGroupByChange}
    />);
    fireEvent.click(container.querySelector('[aria-haspopup="menu"]')!);
    expect(getByText('Group by')).toBeInTheDocument();
    fireEvent.click(getByText('None'));
    expect(onGroupByChange).toHaveBeenLastCalledWith('none');
    const dueDateRows = [...document.querySelectorAll('[role="menuitem"]')].filter((row) => row.querySelector('.menu__item-label')?.textContent === 'Due date');
    fireEvent.click(dueDateRows[0]!);
    expect(onGroupByChange).toHaveBeenLastCalledWith('dueDate');
  });

  it('offers Completed date only as a grouping choice for Completed', () => {
    const onGroupByChange = vi.fn();
    const onSortChange = vi.fn();
    const props = { onLayoutChange: vi.fn(), onPropertyChange: vi.fn(), onSortChange, onGroupByChange };
    const { container, getByText, queryByText, rerender } = render(<CollectionViewMenu
      {...props} view={resolveCollectionView(TASKS_COMPLETED_COLLECTION)}
    />);
    fireEvent.click(container.querySelector('[aria-haspopup="menu"]')!);
    fireEvent.click(getByText('Completed date'));
    expect(onGroupByChange).toHaveBeenCalledWith('completedDate');
    expect(onSortChange).not.toHaveBeenCalled();
    rerender(<CollectionViewMenu {...props} view={resolveCollectionView(TASKS_COLLECTION)} />);
    expect(queryByText('Completed date')).toBeNull();
    rerender(<CollectionViewMenu {...props} view={resolveCollectionView(TASK_INBOX_COLLECTION)} />);
    expect(queryByText('Completed date')).toBeNull();
  });

  it('does not offer grouping to a non-task collection', () => {
    const { queryByText } = renderMenu();
    expect(queryByText('Group by')).toBeNull();
  });

  it('shows Layout, a Properties trigger row (not its options), and Sort by', () => {
    const { getByText, getByRole, queryByRole, queryAllByText } = renderMenu();

    expect(getByText('Layout')).toBeInTheDocument();
    expect(getByText('List')).toBeInTheDocument();
    expect(getByText('Table')).toBeInTheDocument();
    expect(getByText('Card')).toBeInTheDocument();
    expect(getByText('Properties')).toBeInTheDocument();
    expect(getByText('Sort by')).toBeInTheDocument();
    expect(queryByRole('menuitem', { name: 'Name' })).not.toBeInTheDocument();
    const sortRow = getByRole('menuitem', { name: 'Sort by' });
    expect(sortRow.querySelector('.entry__meta .secondary')).toHaveTextContent('Name');
    expect(sortRow).toHaveAccessibleDescription('Current sort: Name');
    expect(queryAllByText('Description')).toHaveLength(0);
    expect(getByText('Sort by').closest('.entry')!.querySelector('.entry__trailing svg')).toBeInTheDocument();
  });

  it('the Properties row has a trailing chevron, matching the fenced-code "Change language" trigger', () => {
    const { getByText } = renderMenu();

    const propertiesRow = getByText('Properties').closest('.entry')!;
    expect(propertiesRow.querySelector('.entry__trailing svg')).toBeInTheDocument();
  });

  it('shows the Properties row in every layout, Card included', () => {
    for (const layout of ['card', 'list', 'table'] as const) {
      expect(renderMenu({ layout }).getByText('Properties')).toBeInTheDocument();
      cleanup();
    }
  });

  it.each(['list', 'table', 'card'] as const)('lists layouts in menu order and marks only the current %s layout with a trailing tick', (layout) => {
    const { getByText } = renderMenu({ layout });

    expect(menuLabels().slice(0, 3)).toEqual(['List', 'Table', 'Card']);
    for (const [mode, label] of [['list', 'List'], ['table', 'Table'], ['card', 'Card']] as const) {
      const row = getByText(label).closest('.entry')!;
      expect(row).not.toHaveClass('entry-selected');
      expect(row.querySelector('.entry__leading svg')).toBeInTheDocument();
      if (mode === layout) {
        expect(row.querySelector('.entry__trailing [data-icon="tick"]')).toBeInTheDocument();
        expect(row).toHaveAttribute('aria-current', 'true');
      } else {
        expect(row.querySelector('[data-icon="tick"]')).toBeNull();
        expect(row).not.toHaveAttribute('aria-current');
      }
    }
  });

  it('selecting Card calls onLayoutChange with "card" and closes the whole menu', () => {
    const { getByText, onLayoutChange, queryByText } = renderMenu();

    fireEvent.click(getByText('Card'));

    expect(onLayoutChange).toHaveBeenCalledWith('card');
    expect(queryByText('Layout')).not.toBeInTheDocument();
  });

  it('selecting Table calls onLayoutChange and closes the whole menu', () => {
    const { getByText, onLayoutChange, queryByText } = renderMenu();

    fireEvent.click(getByText('Table'));

    expect(onLayoutChange).toHaveBeenCalledWith('table');
    expect(queryByText('Layout')).not.toBeInTheDocument();
  });

  it('default alphabetical ordering has no selected row or direction label', () => {
    const { getByText, onSortChange } = renderMenu();
    openSortSubmenu(getByText);
    for (const label of ['Name', 'Description', 'Cover image', 'Created', 'Last edited']) {
      const row = getByText(label).closest('.entry')!;
      expect(row.querySelector('.entry__leading svg')).toBeNull();
      expect(row.querySelector('.entry__meta')).toBeNull();
    }
    fireEvent.click(getByText('Name'));
    expect(onSortChange).toHaveBeenCalledWith({ property: 'name', direction: 'down' });
  });

  it('explicit alphabetical sorting ticks Name and shows A–Z only on that row', () => {
    const { getByText } = renderMenu({ sort: { property: 'name', direction: 'down' } });
    openSortSubmenu(getByText);
    const nameRow = getByText('Name').closest('.entry')!;
    expect(nameRow.querySelector('.entry__leading svg')).toBeInTheDocument();
    expect(nameRow.querySelector('.entry__meta')).toHaveTextContent('A–Z');
    for (const label of ['Description', 'Cover image', 'Created', 'Last edited']) {
      expect(getByText(label).closest('.entry')!.querySelector('.entry__meta')).toBeNull();
    }
  });

  it.each([
    ['created', 'Created', 'up', 'Oldest first'],
    ['size', 'File size', 'down', 'Largest first'],
  ] as const)('the active %s row explains its direction', (property, label, direction, expected) => {
    const { getByText } = renderMenu({ definition: ASSETS_COLLECTION, sort: { property, direction } });
    openSortSubmenu(getByText);
    expect(getByText(label).closest('.entry')!.querySelector('.entry__meta')).toHaveTextContent(expected);
  });

  it('selecting a different sort option activates it with the default (down) direction, and does not close the menu', () => {
    const { getByText, onSortChange } = renderMenu();

    openSortSubmenu(getByText);
    fireEvent.click(getByText('Last edited'));

    expect(onSortChange).toHaveBeenCalledWith({ property: 'updated', direction: 'down' });
    expect(getByText('Sort by')).toBeInTheDocument();
  });

  it('clicking the already-active sort option flips its direction: down to up', () => {
    const { getByText, onSortChange } = renderMenu({ sort: { property: 'created', direction: 'down' } });

    openSortSubmenu(getByText);
    fireEvent.click(getByText('Created'));

    expect(onSortChange).toHaveBeenCalledWith({ property: 'created', direction: 'up' });
  });

  it('clicking the already-active option a second time flips back: up to down', () => {
    const { getByText, onSortChange } = renderMenu({ sort: { property: 'name', direction: 'up' } });

    openSortSubmenu(getByText);
    fireEvent.click(getByText('Name'));

    expect(onSortChange).toHaveBeenCalledWith({ property: 'name', direction: 'down' });
  });
});

describe('CollectionViewMenu — Properties submenu', () => {
  it('clicking the Properties row replaces the menu content with its options and a back button', () => {
    const { getByText, queryByText } = renderMenu();

    openPropertiesSubmenu(getByText);

    // The submenu replaces the root content — Layout/Sort by are gone.
    expect(queryByText('Layout')).not.toBeInTheDocument();
    expect(queryByText('Sort by')).not.toBeInTheDocument();

    expect(getByText('Description')).toBeInTheDocument();
    expect(getByText('Created')).toBeInTheDocument();
    expect(getByText('Last edited')).toBeInTheDocument();
    expect(getByText('Properties')).toBeInTheDocument(); // the submenu's own title
  });

  it('shows a tick icon for a checked property and an empty, same-sized indicator for an unchecked one', () => {
    const { getByText } = renderMenu({ layout: 'table', propertyOverrides: { created: false } });
    openPropertiesSubmenu(getByText);

    const descriptionRow = getByText('Description').closest('.entry')!;
    const createdRow = getByText('Created').closest('.entry')!;

    expect(descriptionRow.querySelector('.entry__leading svg')).toBeInTheDocument();
    expect(createdRow.querySelector('.entry__leading svg')).not.toBeInTheDocument();
    // Both rows still get the same fixed-width leading wrapper, checked or not — this is what keeps the label
    // from shifting on toggle.
    expect(descriptionRow.querySelector('.entry__leading')).toBeInTheDocument();
    expect(createdRow.querySelector('.entry__leading')).toBeInTheDocument();
  });

  it('toggling a property reports that one property and the new visibility, and keeps the submenu open', () => {
    const { getByText, onPropertyChange } = renderMenu({ layout: 'table' });
    openPropertiesSubmenu(getByText);

    fireEvent.click(getByText('Description'));

    expect(onPropertyChange).toHaveBeenCalledTimes(1);
    expect(onPropertyChange).toHaveBeenCalledWith('description', false);
    // Still on the submenu — Properties is a set of independent toggles, not a single mutually-exclusive choice.
    expect(getByText('Description')).toBeInTheDocument();
  });

  it('turning a hidden property back on reports `true`', () => {
    const { getByText, onPropertyChange } = renderMenu({ propertyOverrides: { created: false } });
    openPropertiesSubmenu(getByText);

    fireEvent.click(getByText('Created'));

    expect(onPropertyChange).toHaveBeenCalledWith('created', true);
  });

  it('clicking the back button returns to the root view, unchanged', () => {
    const { getByText, getByRole, queryAllByText } = renderMenu();
    openPropertiesSubmenu(getByText);

    fireEvent.click(getByRole('button', { name: 'Back to configure' }));

    expect(getByText('Layout')).toBeInTheDocument();
    expect(getByText('Sort by')).toBeInTheDocument();
    // Both submenus' rows are hidden on the root view.
    expect(queryAllByText('Description')).toHaveLength(0);
  });

  it('reopening the menu after leaving it on the submenu resets to the root view', () => {
    const { getByText, queryByText, queryAllByText, container } = renderMenu();
    openPropertiesSubmenu(getByText);

    // Close without navigating back, then reopen.
    const trigger = container.querySelector('[aria-haspopup="menu"]')!;
    fireEvent.click(trigger); // closes (root Button toggles `open`)
    fireEvent.click(trigger); // reopens

    expect(getByText('Layout')).toBeInTheDocument();
    expect(queryAllByText('Description')).toHaveLength(0);
    expect(queryByText('Properties')).toBeInTheDocument();
  });
});

describe('CollectionViewMenu — required properties are shown ticked and locked', () => {
  const nameRow = (getByText: (text: string) => HTMLElement) => getByText('Name').closest('[role="menuitem"]')!;

  it('a note collection lists Name first, ticked and disabled, in every layout', () => {
    for (const layout of ['list', 'table', 'card'] as const) {
      const { getByText } = renderMenu({ layout });
      openPropertiesSubmenu(getByText);

      expect(menuLabels()[0], layout).toBe('Name');
      expect(nameRow(getByText).querySelector('.entry__leading svg'), layout).toBeInTheDocument();
      expect(nameRow(getByText), layout).toHaveAttribute('aria-disabled', 'true');
      cleanup();
    }
  });

  it('clicking a locked Name reports nothing — and the other rows stay toggleable', () => {
    const { getByText, onPropertyChange } = renderMenu({ layout: 'table' });
    openPropertiesSubmenu(getByText);

    fireEvent.click(getByText('Name'));
    expect(onPropertyChange).not.toHaveBeenCalled();

    fireEvent.click(getByText('Last edited'));
    expect(onPropertyChange).toHaveBeenCalledWith('updated', false);
    expect(getByText('Last edited').closest('[role="menuitem"]')).not.toHaveAttribute('aria-disabled');
  });

  it('a persisted `name: false` does not un-tick a required Name', () => {
    const { getByText } = renderMenu({ layout: 'table', propertyOverrides: { name: false } });
    openPropertiesSubmenu(getByText);

    expect(nameRow(getByText).querySelector('.entry__leading svg')).toBeInTheDocument();
  });

  it('the Asset card is the exception: Name is a normal, toggleable row there — and locked in List and Table', () => {
    const card = renderMenu({ definition: ASSETS_COLLECTION, layout: 'card' });
    openPropertiesSubmenu(card.getByText);
    expect(nameRow(card.getByText)).not.toHaveAttribute('aria-disabled');
    // The Asset card starts with its name visible, so the first click hides it.
    fireEvent.click(card.getByText('Name'));
    expect(card.onPropertyChange).toHaveBeenCalledWith('name', false);
    cleanup();

    for (const layout of ['list', 'table'] as const) {
      const other = renderMenu({ definition: ASSETS_COLLECTION, layout });
      openPropertiesSubmenu(other.getByText);
      expect(nameRow(other.getByText), layout).toHaveAttribute('aria-disabled', 'true');
      cleanup();
    }
  });

  it('an asset card shows Name ticked by default', () => {
    const { getByText } = renderMenu({ definition: ASSETS_COLLECTION, layout: 'card' });
    openPropertiesSubmenu(getByText);

    expect(nameRow(getByText).querySelector('.entry__leading svg')).toBeInTheDocument();
  });
});

describe('CollectionViewMenu — the archive date, labelled "Archived date" (Archive collection only)', () => {
  it('offers no Archived property or sort option for an ordinary collection', () => {
    const { getByText, queryByText } = renderMenu();

    expect(sortLabels()).not.toContain('Archived date');
    openPropertiesSubmenu(getByText);
    expect(queryByText('Archived date')).not.toBeInTheDocument();
  });

  it('the Archive offers an Archived sort option', () => {
    const { getByText, onSortChange } = renderMenu({ definition: ARCHIVE_COLLECTION });

    openSortSubmenu(getByText);
    fireEvent.click(getByText('Archived date'));

    expect(onSortChange).toHaveBeenCalledWith({ property: 'archived', direction: 'down' });
  });

  it('the Archive offers an Archived property toggle', () => {
    const { getByText, onPropertyChange } = renderMenu({ definition: ARCHIVE_COLLECTION, layout: 'table' });

    openPropertiesSubmenu(getByText);
    fireEvent.click(getByText('Archived date'));

    expect(onPropertyChange).toHaveBeenCalledWith('archived', false);
  });
});

describe('CollectionViewMenu — Cover image property', () => {
  it('is offered by a note collection in every layout (the same list in each — only what is required differs)', () => {
    for (const layout of ['list', 'table', 'card'] as const) {
      const { getByText, queryByText } = renderMenu({ layout });
      openPropertiesSubmenu(getByText);

      expect(getByText('Cover image'), layout).toBeInTheDocument();
      expect(queryByText('Content preview'), layout).not.toBeInTheDocument();
      cleanup();
    }
  });

  it('is not offered by the Archive — its definition does not select it', () => {
    for (const layout of ['list', 'table', 'card'] as const) {
      const archive = renderMenu({ definition: ARCHIVE_COLLECTION, layout });
      openPropertiesSubmenu(archive.getByText);
      expect(archive.queryByText('Cover image'), layout).not.toBeInTheDocument();
      cleanup();
    }
  });

  it('toggling it reports only its own property', () => {
    const { getByText, onPropertyChange } = renderMenu({ layout: 'table' });
    openPropertiesSubmenu(getByText);

    fireEvent.click(getByText('Cover image'));
    expect(onPropertyChange).toHaveBeenLastCalledWith('cover', false);
  });
});

describe('CollectionViewMenu — Properties order is the registry\'s, in every layout', () => {
  it('lists Name, Description, Cover image, Created, Last edited — the same in List, Table and Card', () => {
    for (const layout of ['list', 'table', 'card'] as const) {
      const { getByText } = renderMenu({ layout });
      openPropertiesSubmenu(getByText);

      expect(menuLabels(), layout).toEqual(['Name', 'Description', 'Cover image', 'Created', 'Last edited']);
      cleanup();
    }
  });

  it('follows the registry even when a definition lists its properties in another order', () => {
    const scrambled: CollectionDefinition = {
      ...FOLDER_COLLECTION,
      properties: ['updated', 'cover', 'name', 'created', 'description'],
    };
    const { getByText } = renderMenu({ definition: scrambled });
    openPropertiesSubmenu(getByText);

    expect(menuLabels()).toEqual(['Name', 'Description', 'Cover image', 'Created', 'Last edited']);
  });
});

describe('CollectionViewMenu — Properties and Sort by are ONE list', () => {
  it('Sort by is the sortable subset of the available properties — same labels, same order — for every collection and layout', () => {
    for (const definition of ALL_COLLECTION_DEFINITIONS) {
      for (const layout of ['list', 'table', 'card'] as const) {
        const view = resolveCollectionView(definition, { layout });
        const utils = render(
          <CollectionViewMenu view={view} onLayoutChange={vi.fn()} onPropertyChange={vi.fn()} onSortChange={vi.fn()} />
        );
        fireEvent.click(utils.container.querySelector('[aria-haspopup="menu"]')!);
        const sorts = sortLabels();
        const expectedProperties = view.available.map((id) => propertyLabel(id));
        let properties = expectedProperties;
        if (view.configurableProperties !== false) {
          openPropertiesSubmenu(utils.getByText);
          properties = menuLabels();
        } else {
          expect(utils.queryByText('Properties')).toBeNull();
        }

        const sortable = view.available.filter((id) => isSortableProperty(id)).map((id) => propertyLabel(id));
        expect(properties, `${definition.kind} ${layout}`).toEqual(view.available.map((id) => propertyLabel(id)));
        expect(sorts, `${definition.kind} ${layout}`).toEqual(sortable);
        // …and so a sorted row is always a property row.
        expect(sorts.every((label) => properties.includes(label))).toBe(true);
        utils.unmount();
      }
    }
  });

  it('every row of both lists is a registered property, labelled by the registry', () => {
    const labels = new Set(PROPERTY_IDS.map((id) => propertyLabel(id)));
    const { getByText } = renderMenu();
    const sorts = sortLabels();
    openPropertiesSubmenu(getByText);

    for (const label of [...sorts, ...menuLabels().filter((l) => l !== 'Properties')]) {
      expect(labels.has(label ?? ''), String(label)).toBe(true);
    }
  });

  it('a property that cannot be sorted is in Properties but not in Sort by', () => {
    const unsortable: ResolvedCollectionView = {
      ...resolveCollectionView(FOLDER_COLLECTION),
      sortable: ['name', 'created'] as PropertyId[],
    };
    const { getByText } = renderMenu({ view: unsortable });

    expect(sortLabels()).toEqual(['Name', 'Created']);
    openPropertiesSubmenu(getByText);
    expect(getByText('Description')).toBeInTheDocument();
  });

  it('a collection with nothing sortable shows no Sort by at all', () => {
    const { queryByText } = renderMenu({ view: { ...resolveCollectionView(ASSETS_COLLECTION), sortable: [] } });

    expect(queryByText('Sort by')).not.toBeInTheDocument();
  });
});

describe('CollectionViewMenu — Sort by follows the collection', () => {
  it('notes: Name, Description, Cover image, Created, Last edited — in every layout', () => {
    for (const layout of ['list', 'table', 'card'] as const) {
      renderMenu({ layout });
      expect(sortLabels(), layout).toEqual(['Name', 'Description', 'Cover image', 'Created', 'Last edited']);
      cleanup();
    }
  });

  it('the Archive: Name, Type, Description, Archived — no Cover image, File size, Created or Last edited', () => {
    renderMenu({ definition: ARCHIVE_COLLECTION, layout: 'table' });

    expect(sortLabels()).toEqual(['Name', 'Type', 'Description', 'Archived date']);
  });

  it('assets: Name and their file facts — File size, Created — with the same active-row direction toggle', () => {
    const { getByText, onSortChange } = renderMenu({ definition: ASSETS_COLLECTION, layout: 'card' });

    expect(sortLabels()).toEqual(['Name', 'File size', 'Created']);
    openSortSubmenu(getByText);
    // Nothing note-specific is offered.
    for (const absent of ['Description', 'Cover image', 'Archived date']) {
      expect(menuLabels()).not.toContain(absent);
    }

    fireEvent.click(getByText('File size'));
    expect(onSortChange).toHaveBeenLastCalledWith({ property: 'size', direction: 'down' });
    cleanup();

    const active = renderMenu({ definition: ASSETS_COLLECTION, layout: 'card', sort: { property: 'size', direction: 'down' } });
    openSortSubmenu(active.getByText);
    fireEvent.click(active.getByText('File size'));
    expect(active.onSortChange).toHaveBeenLastCalledWith({ property: 'size', direction: 'up' });
  });

  it('an invalid persisted sort falls back to default ordering without ticking a row', () => {
    const { getByText } = renderMenu({ definition: ASSETS_COLLECTION, sort: { property: 'description', direction: 'up' } });

    openSortSubmenu(getByText);
    expect(getByText('Name').closest('.entry')!.querySelector('.entry__meta')).toBeNull();
    expect(getByText('Name').closest('.entry')!.querySelector('.entry__leading svg')).toBeNull();
  });
});

describe('CollectionViewMenu — assets properties', () => {
  it('Card: Name, File size, Created — in that order, and nothing note-specific', () => {
    const { getByText, queryByText } = renderMenu({ definition: ASSETS_COLLECTION, layout: 'card' });

    openPropertiesSubmenu(getByText);
    expect(menuLabels()).toEqual(['Name', 'File size', 'Created']);
    for (const absent of ['Description', 'Cover image', 'Content preview']) {
      expect(queryByText(absent)).not.toBeInTheDocument();
    }
  });

  it('List and Table: the same three, with Name locked — the card\'s toggles plus the always-there name', () => {
    for (const layout of ['list', 'table'] as const) {
      const { getByText } = renderMenu({ definition: ASSETS_COLLECTION, layout });
      openPropertiesSubmenu(getByText);

      expect(menuLabels(), layout).toEqual(['Name', 'File size', 'Created']);
      cleanup();
    }
  });

  it('toggling each file fact reports only that property; size starts on and Created starts off', () => {
    for (const [label, id] of [
      ['File size', 'size'],
      ['Created', 'created'],
    ] as const) {
      const { getByText, onPropertyChange } = renderMenu({ definition: ASSETS_COLLECTION, layout: 'card' });
      openPropertiesSubmenu(getByText);
      const tick = getByText(label).closest('.entry')!.querySelector('.entry__leading svg');
      expect(Boolean(tick)).toBe(id === 'size');

      fireEvent.click(getByText(label));
      expect(onPropertyChange).toHaveBeenCalledWith(id, id !== 'size');
      cleanup();
    }
  });

  it('notes never offer File size', () => {
    const { getByText, queryByText } = renderMenu({ layout: 'card' });
    openPropertiesSubmenu(getByText);

    expect(queryByText('File size')).not.toBeInTheDocument();
    expect(queryByText('Title')).not.toBeInTheDocument();
  });
});

describe('CollectionViewMenu — Last opened is gone', () => {
  it('is offered neither as a property nor as a Sort by option, in any layout', () => {
    for (const layout of ['list', 'table', 'card'] as const) {
      const { getByText, queryByText } = renderMenu({ layout });

      expect(sortLabels()).not.toContain('Last opened');
      openPropertiesSubmenu(getByText);
      expect(queryByText('Last opened')).not.toBeInTheDocument();
      cleanup();
    }
  });
});

describe('CollectionViewMenu — Reset view', () => {
  it('offers reset as the last root action, calls only its handler and closes the menu', () => {
    const onReset = vi.fn();
    const { getByText, queryByRole, onLayoutChange, onPropertyChange, onSortChange } = renderMenu({
      resetView: { enabled: true, onReset },
    });
    expect(menuLabels().at(-1)).toBe('Reset view');
    expect(getByText('Reset view').closest('[role="menuitem"]')?.querySelector('[data-icon="refresh"] svg')).not.toBeNull();
    fireEvent.click(getByText('Reset view'));
    expect(onReset).toHaveBeenCalledOnce();
    expect(onLayoutChange).not.toHaveBeenCalled();
    expect(onPropertyChange).not.toHaveBeenCalled();
    expect(onSortChange).not.toHaveBeenCalled();
    expect(queryByRole('menu')).toBeNull();
  });

  it('disables reset at defaults and leaves the menu open', () => {
    const onReset = vi.fn();
    const { getByText, getByRole } = renderMenu({ resetView: { enabled: false, onReset } });
    const reset = getByText('Reset view').closest('[role="menuitem"]')!;
    expect(reset).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(reset);
    expect(onReset).not.toHaveBeenCalled();
    expect(getByRole('menu')).toBeInTheDocument();
  });
});


describe('CollectionViewMenu — effective sort summary', () => {
  it.each([
    [ASSETS_COLLECTION, undefined, 'Name'],
    [ASSETS_COLLECTION, { property: 'created', direction: 'up' }, 'Created'],
    [FOLDER_COLLECTION, { property: 'updated', direction: 'down' }, 'Last edited'],
    [ASSETS_COLLECTION, { property: 'size', direction: 'down' }, 'File size'],
    [ASSETS_COLLECTION, { property: 'description', direction: 'up' }, 'Name'],
    [ASSETS_COLLECTION, { property: 'updated', direction: 'down' }, 'Name'],
  ] as const)('summarises the effective order without a direction label (%#)', (definition, sort, expected) => {
    const { getByRole, onSortChange } = renderMenu({ definition, sort });
    const row = getByRole('menuitem', { name: 'Sort by' });
    expect(row.querySelector('.entry__meta')).toHaveTextContent(expected);
    expect(row.querySelector('.entry__meta')?.textContent).toBe(expected);
    expect(row.querySelector('.entry__meta [data-icon="chevronRight"]')).toBeInTheDocument();
    expect(row).toHaveAccessibleDescription('Current sort: ' + expected);
    expect(row.querySelector('[data-icon="tick"]')).toBeNull();
    expect(onSortChange).not.toHaveBeenCalled();
  });

  it('updates the summary after a real selection and returning to the root, including reset', () => {
    const onSortChange = vi.fn();
    const props = { onLayoutChange: vi.fn(), onPropertyChange: vi.fn(), onSortChange };
    const { container, getByRole, getByText, rerender } = render(
      <CollectionViewMenu {...props} view={resolveCollectionView(ASSETS_COLLECTION)} />
    );
    fireEvent.click(container.querySelector('[aria-haspopup="menu"]')!);
    const summary = () => getByRole('menuitem', { name: 'Sort by' }).querySelector('.entry__meta')?.textContent;
    expect(summary()).toBe('Name');
    fireEvent.click(getByText('Sort by'));
    fireEvent.click(getByText('File size'));
    expect(onSortChange).toHaveBeenCalledExactlyOnceWith({ property: 'size', direction: 'down' });
    rerender(<CollectionViewMenu {...props} view={resolveCollectionView(ASSETS_COLLECTION, { sort: { property: 'size', direction: 'down' } })} />);
    expect(getByText('File size').closest('.entry')?.querySelector('.entry__meta')).toHaveTextContent('Largest first');
    fireEvent.click(getByRole('button', { name: 'Back to configure' }));
    expect(summary()).toBe('File size');
    rerender(<CollectionViewMenu {...props} view={resolveCollectionView(ASSETS_COLLECTION)} />);
    expect(summary()).toBe('Name');
    expect(onSortChange).toHaveBeenCalledTimes(1);
  });
});

describe('CollectionViewMenu — Sort by submenu navigation', () => {
  it('replaces the root, returns with the same back control, and reopens at root', () => {
    const { getByText, queryByText, getByRole, container, onSortChange } = renderMenu();
    openSortSubmenu(getByText);
    expect(queryByText('Layout')).not.toBeInTheDocument();
    expect(queryByText('Properties')).not.toBeInTheDocument();
    expect(getByText('Last edited')).toBeInTheDocument();
    fireEvent.click(getByRole('button', { name: 'Back to configure' }));
    expect(getByText('Properties')).toBeInTheDocument();
    expect(queryByText('Last edited')).not.toBeInTheDocument();
    openSortSubmenu(getByText);
    const trigger = container.querySelector('[aria-haspopup="menu"]')!;
    fireEvent.click(trigger);
    fireEvent.click(trigger);
    expect(getByText('Sort by')).toBeInTheDocument();
    expect(queryByText('Last edited')).not.toBeInTheDocument();
    expect(onSortChange).not.toHaveBeenCalled();
  });
});
