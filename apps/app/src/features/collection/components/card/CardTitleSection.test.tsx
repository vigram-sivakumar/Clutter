// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { CardTitleSection } from './CardTitleSection';

afterEach(cleanup);

const root = (container: HTMLElement) => container.firstElementChild as HTMLElement;

describe('CardTitleSection', () => {
  it('renders a bare title as just the title row', () => {
    const { container } = render(<CardTitleSection title="Plan" />);

    expect(screen.getByText('Plan')).toHaveClass('card-title-section__title');
    expect(container.querySelector('.card-title-section__leading')).toBeNull();
    expect(container.querySelector('.card-title-section__description')).toBeNull();
    expect(container.querySelector('.card-title-section__metadata')).toBeNull();
  });

  it('renders nothing for a part that is not supplied', () => {
    const { container } = render(<CardTitleSection />);

    expect(root(container)).toBeEmptyDOMElement();
  });

  it('draws the icon through AppIcon, in the leading box', () => {
    const { container } = render(<CardTitleSection icon="note" title="Plan" />);

    const leading = container.querySelector('.card-title-section__leading')!;
    expect(leading.querySelector('.app-icon svg')).not.toBeNull();
    expect(leading.querySelector('.emoji-icon')).toBeNull();
  });

  it('draws the emoji instead of the icon when both are given', () => {
    const { container } = render(<CardTitleSection icon="note" emoji="🌊" title="Plan" />);

    const leading = container.querySelector('.card-title-section__leading')!;
    expect(leading.querySelector('.emoji-icon')).toHaveTextContent('🌊');
    expect(leading.querySelector('svg')).toBeNull();
  });

  it('titleContent replaces the plain title inside the same title row', () => {
    render(<CardTitleSection title="Plan" titleContent={<input aria-label="Rename" />} />);

    const field = screen.getByLabelText('Rename');
    expect(field.parentElement).toHaveClass('card-title-section__title');
    expect(screen.queryByText('Plan')).toBeNull();
  });

  it('shows the description on its own line', () => {
    render(<CardTitleSection title="Plan" description="Q4 goals" />);

    expect(screen.getByText('Q4 goals')).toHaveClass('card-title-section__description');
  });

  it('renders grouped description values with the shared caption style and no leading inset without an icon', () => {
    const { container, rerender } = render(<CardTitleSection title="Plan" description={['PNG', '68 KB']} metadata={['Created today']} />);
    const description = container.querySelector('.card-title-section__description')!;
    expect(description).toHaveClass('card-title-section__description--parts');
    expect([...description.querySelectorAll('.card-title-section__description-part')].map(part => part.textContent)).toEqual(['PNG', '68 KB']);
    expect(root(container)).not.toHaveClass('card-title-section--with-leading');
    const css = readFileSync(join(__dirname, 'CardTitleSection.css'), 'utf8');
    expect(css).toMatch(/\.card-title-section__description--parts\s*\{[^}]*gap:\s*var\(--space-8\);/);
    expect(css).toMatch(/\.card-title-section__description-part\s*\{[^}]*text-overflow:\s*ellipsis;/);
    rerender(<CardTitleSection title="Plan" icon="note" description="Q4 goals" />);
    expect(root(container)).toHaveClass('card-title-section--with-leading');
    expect(container.querySelector('.card-title-section__description')).toHaveTextContent('Q4 goals');
  });

  it('renders each metadata entry as its own item, one plain string each', () => {
    const { container } = render(<CardTitleSection title="Plan" metadata={['Edited today', 'Created 2 Sept']} />);

    const items = container.querySelectorAll('.card-title-section__metadata-item');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Edited today');
    expect(items[1]).toHaveTextContent('Created 2 Sept');
    expect([...items].every((item) => item.children.length === 0)).toBe(true);
  });

  it('uses a single vertical metadata layout with no reserved empty rows', () => {
    const css = readFileSync(join(__dirname, 'CardTitleSection.css'), 'utf8');
    expect(css).toMatch(/\.card-title-section__metadata\s*\{[^}]*flex-direction:\s*column/);
    const { container, rerender } = render(<CardTitleSection title="Plan" metadata={['a', 'b']} />);
    expect(container.querySelectorAll('.card-title-section__metadata-item')).toHaveLength(2);
    rerender(<CardTitleSection title="Plan" metadata={[]} />);
    expect(container.querySelector('.card-title-section__metadata')).toBeNull();
  });

  it('gives each metadata line a bounded block formatting context for ellipsis', () => {
    const css = readFileSync(join(__dirname, 'CardTitleSection.css'), 'utf8');
    expect(css).toMatch(/\.card-title-section__metadata\s*\{[^}]*align-items:\s*stretch;/);
    const rule = css.match(/\.card-title-section__metadata-item\s*\{([^}]+)\}/)?.[1] ?? '';
    expect(rule).toMatch(/display:\s*block;/);
    expect(rule).toMatch(/max-width:\s*100%;/);
    expect(rule).toMatch(/min-width:\s*0;/);
    expect(rule).toMatch(/overflow:\s*hidden;/);
    expect(rule).toMatch(/text-overflow:\s*ellipsis;/);
    expect(rule).toMatch(/white-space:\s*nowrap;/);
    const metadata = ['Created 7 December 2026, 14:47', 'Edited 7 December 2026, 15:00'];
    const { container } = render(<CardTitleSection title="Plan" metadata={metadata} />);
    expect([...container.querySelectorAll('.card-title-section__metadata-item')].map(item => item.textContent)).toEqual(metadata);
  });

  it('adds a className to the root', () => {
    const { container } = render(<CardTitleSection title="Plan" className="mine" />);

    expect(root(container)).toHaveClass('card-title-section', 'mine');
  });
});
