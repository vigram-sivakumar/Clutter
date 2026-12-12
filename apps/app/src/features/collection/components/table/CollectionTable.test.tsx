// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CollectionTable } from './CollectionTable';
import { buildCollectionTableGridTemplateColumns, type CollectionTableColumn } from './collectionTableColumns';

afterEach(cleanup);

const columns: CollectionTableColumn[] = [
  { id: 'name', label: 'Name', width: 'minmax(400px, 1fr)' },
  { id: 'type', label: 'Type', width: '140px', className: 'type-header' },
];

describe('collectionTableColumns', () => {
  it('builds one grid-template-columns value from the columns, in order', () => {
    expect(buildCollectionTableGridTemplateColumns(columns)).toBe('minmax(400px, 1fr) 140px');
    expect(buildCollectionTableGridTemplateColumns([])).toBe('');
  });
});

describe('CollectionTable', () => {
  it('draws a header cell per column, in order, with the column hook class', () => {
    const { container } = render(<CollectionTable columns={columns} />);

    const cells = [...container.querySelectorAll('.collection-table__header-cell')];
    expect(cells.map((cell) => cell.textContent)).toEqual(['Name', 'Type']);
    expect(cells[1]).toHaveClass('type-header');
  });

  it('owns the columns on its one grid; the header (and the rows) are subgrids of it', () => {
    const { container } = render(<CollectionTable columns={columns} />);

    expect((container.firstElementChild as HTMLElement).style.gridTemplateColumns).toBe('minmax(400px, 1fr) 140px');
    expect((container.querySelector('.collection-table__header') as HTMLElement).style.gridTemplateColumns).toBe('');
  });

  it('renders its rows, then the footer, inside the body', () => {
    const { container } = render(
      <CollectionTable columns={columns} footer={<div data-testid="footer" />}>
        <div data-testid="row1" />
        <div data-testid="row2" />
      </CollectionTable>
    );

    const body = container.querySelector('.collection-table__body')!;
    expect([...body.children].map((c) => c.getAttribute('data-testid'))).toEqual(['row1', 'row2', 'footer']);
    expect(screen.queryByTestId('footer')).toBeInTheDocument();
  });

  it('passes className and attributes to the container', () => {
    const { container } = render(<CollectionTable columns={columns} className="mine" data-x="1" />);

    expect(container.firstElementChild).toHaveClass('collection-table', 'mine');
    expect(container.firstElementChild).toHaveAttribute('data-x', '1');
  });
});

describe('CollectionTable — horizontal scrolling only when the columns overflow', () => {
  const sizes = (scrollWidth: number, clientWidth: number) => {
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get: () => scrollWidth });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => clientWidth });
  };
  afterEach(() => {
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth;
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
  });

  it('is not a scroller when the content fits, or is over by a sub-pixel amount', () => {
    sizes(800, 800);
    expect(render(<CollectionTable columns={columns} />).container.firstElementChild).not.toHaveClass('collection-table--scrolls');
    cleanup();
    sizes(801, 800);
    expect(render(<CollectionTable columns={columns} />).container.firstElementChild).not.toHaveClass('collection-table--scrolls');
  });

  it('becomes a scroller when the content is genuinely wider than it', () => {
    sizes(1200, 800);
    expect(render(<CollectionTable columns={columns} />).container.firstElementChild).toHaveClass('collection-table--scrolls');
  });

  it('keeps the scroll room and the scrolling together in the stylesheet', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync(`${__dirname}/CollectionTable.css`, 'utf8');
    expect(css).toMatch(/\.collection-table\s*\{[^}]*overflow-y:\s*hidden;[^}]*padding-block-end:\s*var\(--space-2\);/);
    expect(css).toMatch(/\.collection-table--scrolls\s*{[^}]*overflow-x:\s*auto;[^}]*padding-block-end:\s*var\(--space-8\);/);
  });
});


describe('CollectionTable — read-only sort indicator', () => {
  it('shows only the supplied sort, updates direction, and clears it without making headers interactive', () => {
    const sorted = (direction: 'up' | 'down') => columns.map((column) => column.id === 'name'
      ? { ...column, sortIndicator: { direction, label: direction === 'down' ? 'A–Z' : 'Z–A' } }
      : column);
    const { container, rerender } = render(<CollectionTable columns={sorted('down')} />);
    const header = () => container.querySelector('.collection-table__header-cell--sorted');
    expect(header()?.textContent).toBe('Name');
    expect(header()?.querySelector('[data-icon="arrowDown"]')).toBeInTheDocument();
    expect(header()?.querySelector('[aria-label="A–Z"]')).toBeInTheDocument();
    expect(header()?.querySelector('button, [tabindex], [role="button"]')).toBeNull();
    expect(header()).not.toHaveAttribute('tabindex');
    fireEvent.click(header()!);
    expect(header()?.querySelector('[data-icon="arrowDown"]')).toBeInTheDocument();
    rerender(<CollectionTable columns={sorted('up')} />);
    expect(header()?.querySelector('[data-icon="arrowUp"]')).toBeInTheDocument();
    rerender(<CollectionTable columns={columns} />);
    expect(header()).toBeNull();
    expect(container.querySelector('[data-icon="arrowUp"], [data-icon="arrowDown"]')).toBeNull();
  });
});


describe('CollectionTable — optional header sort trigger', () => {
  it('uses the compact radius and shared outward focus geometry', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync(__dirname + '/CollectionTable.css', 'utf8');
    expect(css).toMatch(/\.collection-table__sort-trigger\s*\{[^}]*border-radius:\s*var\(--radius-xs\);/);
    expect(css).toMatch(/\.collection-table__sort-trigger:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--border-accent\);[^}]*outline-offset:\s*2px;/);
  });

  it('only activates the title and visible sort icon, never the cell padding or unsupported column', () => {
    const onSort = vi.fn();
    const { container, rerender } = render(<CollectionTable columns={[{ ...columns[0]!, onSort }, columns[1]!]} />);
    const cell = container.querySelector('.collection-table__header-cell')!;
    fireEvent.click(cell);
    fireEvent.click(screen.getByText('Type'));
    expect(onSort).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Name' }));
    expect(onSort).toHaveBeenCalledTimes(1);
    rerender(<CollectionTable columns={[{ ...columns[0]!, onSort, sortIndicator: { direction: 'up', label: 'Z–A' } }, columns[1]!]} />);
    fireEvent.click(screen.getByRole('img', { name: 'Z–A' }));
    expect(onSort).toHaveBeenCalledTimes(2);
    fireEvent.click(cell);
    expect(onSort).toHaveBeenCalledTimes(2);
  });
});
