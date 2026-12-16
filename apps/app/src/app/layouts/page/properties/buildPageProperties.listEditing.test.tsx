// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { PropertyList } from '@components/property-list/PropertyList';
import type { Page } from '@core/vault/models/Page';
import { buildPageProperties as buildPagePropertiesForHost } from './buildPageProperties';

/**
 * Archived state is LOCATION, and the host (PageHost) derives it and passes `isEffectivelyArchived`. These
 * fixtures describe an archived page by its `status`, so this adapter plays the host: it passes that fact on.
 */
const buildPageProperties = (
  page: Parameters<typeof buildPagePropertiesForHost>[0],
  actions: NonNullable<Parameters<typeof buildPagePropertiesForHost>[1]> = {}
) => buildPagePropertiesForHost(page, { isEffectivelyArchived: page.metadata.status === 'archived', ...actions });

// Overlay positions itself with a ResizeObserver, which jsdom lacks.
beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    }
  );
});

afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(() => cleanup());

function pageWith(status: 'active' | 'archived', unownedFrontmatter = ['people:', '  - Ana', '  - Bo']): Page {
  return {
    id: 'p1',
    type: 'note',
    name: 'x',
    path: '/v/x.md',
    parentId: null,
    metadata: {
      status,
      tags: [],
      aliases: [],
      frontmatterEntryOrder: ['tags', 'aliases', 'created', 'modified'],
      unownedFrontmatter,
    },
  } as unknown as Page;
}

const pills = () =>
  Array.from(document.querySelectorAll('.pill')).map((pill) => pill.textContent);

/** The real PropertyList over the real adapter, as PageHost composes them. */
function renderPeople(status: 'active' | 'archived', onCommitListValue = vi.fn()) {
  render(<PropertyList items={buildPageProperties(pageWith(status), { onCommitListValue })} />);
  return onCommitListValue;
}

describe('custom list property editing through buildPageProperties', () => {
  it('adding a value commits the complete list', () => {
    const onCommitListValue = renderPeople('active');

    const input = screen.getByRole('textbox', { name: 'people' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Cy' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onCommitListValue).toHaveBeenCalledExactlyOnceWith('people', ['Ana', 'Bo', 'Cy']);
  });

  it('editing a value commits the complete list, in order', () => {
    const onCommitListValue = renderPeople('active');

    expect(pills()).toEqual(['Ana', 'Bo']);
    expect(document.querySelector('.pill--small')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Ana' }));
    const edit = screen.getByRole('textbox', { name: 'Edit Ana' });
    expect(edit.closest('.pill--editing')).not.toBeNull();
    expect(document.querySelector('.pill--small')).toBeNull();
    fireEvent.change(edit, { target: { value: 'Anna' } });
    fireEvent.keyDown(edit, { key: 'Enter' });

    expect(onCommitListValue).toHaveBeenCalledExactlyOnceWith('people', ['Anna', 'Bo']);
  });

  it('removing a value commits the complete list', () => {
    const onCommitListValue = renderPeople('active');

    fireEvent.click(screen.getByRole('button', { name: 'Remove Ana' }));

    expect(onCommitListValue).toHaveBeenCalledExactlyOnceWith('people', ['Bo']);
  });

  it('an emptied list stays visible and editable, and accepts a new value', () => {
    const onCommitListValue = vi.fn();
    render(
      <PropertyList
        items={buildPageProperties(pageWith('active', ['people: []']), { onCommitListValue })}
      />
    );

    expect(pills()).toEqual([]);
    const input = screen.getByRole('textbox', { name: 'people' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Cy' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onCommitListValue).toHaveBeenCalledExactlyOnceWith('people', ['Cy']);
  });

  it('removing the last pill commits an empty list', () => {
    const onCommitListValue = renderPeople('active');

    fireEvent.click(screen.getByRole('button', { name: 'Remove Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Bo' }));

    expect(onCommitListValue).toHaveBeenLastCalledWith('people', ['Ana']);
  });

  it('an archived page shows the pills with no editor and no commit', () => {
    const onCommitListValue = renderPeople('archived');

    expect(pills()).toEqual(['Ana', 'Bo']);
    expect(document.querySelector('.pill--small')).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'people' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit Ana' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove Ana' })).toBeNull();
    expect(onCommitListValue).not.toHaveBeenCalled();
  });
});
