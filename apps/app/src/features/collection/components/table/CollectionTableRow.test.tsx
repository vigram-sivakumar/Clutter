// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CollectionTableRow } from './CollectionTableRow';

afterEach(cleanup);

const row = (container: HTMLElement) => container.firstElementChild as HTMLElement;

describe('CollectionTableRow', () => {
  it('draws its cells inside the row shell (the table\'s columns reach it as a subgrid)', () => {
    const { container } = render(
      <CollectionTableRow>
        <span>a</span>
        <span>b</span>
      </CollectionTableRow>
    );

    expect(row(container)).toHaveClass('collection-table-row');
    expect(row(container)).toHaveTextContent('ab');
  });

  it('keeps a caller style', () => {
    const { container } = render(
      <CollectionTableRow style={{ opacity: 0.5 }}>
        x
      </CollectionTableRow>
    );

    expect(row(container).style.opacity).toBe('0.5');
  });

  it('marks a selected row', () => {
    const { container, rerender } = render(<CollectionTableRow>x</CollectionTableRow>);
    expect(row(container)).not.toHaveClass('collection-table-row--selected');

    rerender(
      <CollectionTableRow isSelected>
        x
      </CollectionTableRow>
    );
    expect(row(container)).toHaveClass('collection-table-row--selected');
  });

  it('is inert without onClick', () => {
    const { container } = render(<CollectionTableRow>x</CollectionTableRow>);

    expect(row(container)).not.toHaveAttribute('role');
    expect(row(container)).not.toHaveAttribute('tabindex');
  });

  it('with onClick it is one focusable button that opens on click, Enter and Space', () => {
    const onClick = vi.fn();
    const { container } = render(
      <CollectionTableRow onClick={onClick}>
        x
      </CollectionTableRow>
    );

    expect(row(container)).toHaveAttribute('role', 'button');
    expect(row(container)).toHaveAttribute('tabindex', '0');
    fireEvent.click(row(container));
    fireEvent.keyDown(row(container), { key: 'Enter' });
    fireEvent.keyDown(row(container), { key: ' ' });
    expect(onClick).toHaveBeenCalledTimes(3);
  });

  it('does not open for a key pressed in a cell, nor for a click on a nested control', () => {
    const onClick = vi.fn();
    const onNested = vi.fn();
    render(
      <CollectionTableRow onClick={onClick}>
        <span data-testid="cell">a</span>
        <button type="button" onClick={onNested}>
          Change
        </button>
      </CollectionTableRow>
    );

    fireEvent.keyDown(screen.getByTestId('cell'), { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(onClick).not.toHaveBeenCalled();
    expect(onNested).toHaveBeenCalledTimes(1);
  });
});

describe('CollectionTableRow focus separators', () => {
  const css = readFileSync(join(__dirname, 'CollectionTableRow.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('keeps the resting 1px separator and centres two 2px accent lines on the row boundaries', () => {
    expect(css).toMatch(/\.collection-table-row::after\s*\{[^}]*top:\s*0;[^}]*height:\s*1px;[^}]*background:\s*var\(--border-subtle\);/);
    expect(css).toMatch(/\.collection-table-row:focus-visible,\s*:where\(html\[data-overlay-input='keyboard'\]\) \.collection-table-row\[data-collection-navigation-row\]:focus\s*\{\s*outline:\s*none;\s*\}/);
    expect(css).toMatch(/\.collection-table-row:is\(:focus-visible, :where\(html\[data-overlay-input='keyboard'\]\) :where\(\[data-collection-navigation-row\]\):focus\)::after\s*\{[^}]*top:\s*-0\.5px;[^}]*height:\s*2px;[^}]*background:\s*var\(--border-accent\);[^}]*z-index:\s*1;/);
    expect(css).toMatch(/\.collection-table-row:is\(:focus-visible, :where\(html\[data-overlay-input='keyboard'\]\) :where\(\[data-collection-navigation-row\]\):focus\)::before\s*\{[^}]*inset-inline:\s*0;[^}]*bottom:\s*-1\.5px;[^}]*height:\s*2px;[^}]*background:\s*var\(--border-accent\);[^}]*pointer-events:\s*none;[^}]*z-index:\s*1;/);
  });
});
