// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, render, fireEvent, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Breadcrumbs, type Breadcrumb } from './Breadcrumbs';
import { BreadcrumbItem } from './BreadcrumbItem';

afterEach(() => {
  cleanup();
});

describe('BreadcrumbItem — an ancestor crumb (interactive)', () => {
  it('renders as a button and calls onClick when clicked', () => {
    const onClick = vi.fn();
    const { container } = render(
      <BreadcrumbItem id="folder-1" title="Projects" onClick={onClick} />
    );

    const button = container.querySelector('button.breadcrumb-item');
    expect(button).not.toBeNull();

    fireEvent.click(button!);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('BreadcrumbItem — the current-page crumb (isCurrentPage)', () => {
  it('renders as a non-button label, not a clickable button', () => {
    const { container } = render(
      <BreadcrumbItem id="page-1" title="My Note" isCurrentPage />
    );

    expect(container.querySelector('button.breadcrumb-item')).toBeNull();
    const label = container.querySelector('span.breadcrumb-item');
    expect(label).not.toBeNull();
  });

  it('marks itself aria-current="page" for assistive tech', () => {
    const { container } = render(
      <BreadcrumbItem id="page-1" title="My Note" isCurrentPage />
    );

    expect(
      container.querySelector('.breadcrumb-item')!.getAttribute('aria-current')
    ).toBe('page');
  });

  it('does not invoke onClick even if one is supplied, since there is nothing to click', () => {
    const onClick = vi.fn();
    const { container } = render(
      <BreadcrumbItem id="page-1" title="My Note" onClick={onClick} isCurrentPage />
    );

    fireEvent.click(container.querySelector('.breadcrumb-item')!);
    expect(onClick).not.toHaveBeenCalled();
  });
});

// Use the real Overlay/Menu and the same ResizeObserver stub as OverflowMenu.test.tsx.
beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

function trail() {
  return [
    { id: 'projects', title: 'Projects', icon: 'folder', onClick: vi.fn() },
    { id: 'backlog', title: 'Backlog', icon: 'folder', onClick: vi.fn() },
    { id: 'bugs', title: 'Bugs', icon: 'note', emoji: '🐞', onClick: vi.fn() },
  ] satisfies Breadcrumb[];
}

describe('Breadcrumbs — title-anchored location menu', () => {
  it('renders nothing for no items', () => {
    const { container } = render(<Breadcrumbs items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('keeps the root title static without a caret, hover trigger or menu', () => {
    const current = trail()[2]!;
    const { container } = render(<Breadcrumbs items={[current]} />);
    const label = screen.getByText('Bugs').closest('.breadcrumb-item')!;
    expect(label.tagName).toBe('SPAN');
    expect(label).toHaveAttribute('aria-current', 'page');
    expect(label).not.toHaveAttribute('aria-expanded');
    expect(container.querySelector('[data-icon="caretDown"]')).toBeNull();
    fireEvent.click(label);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(current.onClick).not.toHaveBeenCalled();
  });

  it('opens the existing menu from the current title, with flat ordered rows and a non-navigable current page', () => {
    const items = trail();
    const { container } = render(<Breadcrumbs items={items} />);
    const trigger = screen.getByRole('button', { name: /Bugs/ });
    expect(container.querySelectorAll('button')).toHaveLength(1);
    expect(container.querySelector('.breadcrumb__slash')).toBeNull();
    expect(container.querySelector('[data-icon="moreHorizontal"]')).toBeNull();
    expect(trigger.querySelector('[data-icon="caretDown"]')).not.toBeNull();
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const rows = screen.getAllByRole('menuitem');
    expect(rows.map(row => row.querySelector('.menu__item-label')?.textContent)).toEqual(['Projects', 'Backlog', 'Bugs']);
    expect(rows.map(row => row.style.getPropertyValue('--tree-level'))).toEqual(['0', '0', '0']);
    expect(rows[2]).toHaveAttribute('aria-current', 'page');
    expect(rows[2]).toHaveAttribute('aria-disabled', 'true');
    expect(rows[2]!.querySelector('[data-icon="tick"]')).not.toBeNull();
    expect(rows[2]!.querySelector('.emoji-icon')).toHaveTextContent('🐞');
    fireEvent.click(rows[2]!);
    expect(items[2]!.onClick).not.toHaveBeenCalled();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    fireEvent.mouseLeave(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(rows[1]!);
    expect(items[1]!.onClick).toHaveBeenCalledTimes(1);
    expect(items[0]!.onClick).not.toHaveBeenCalled();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('skips the current page in keyboard navigation and clears the active trigger on Escape or outside click', () => {
    const items = trail();
    render(<Breadcrumbs items={items} />);
    const trigger = screen.getByRole('button', { name: /Bugs/ });
    fireEvent.click(trigger);
    const menu = screen.getByRole('menu');
    fireEvent.keyDown(menu, { key: 'End' });
    const rows = screen.getAllByRole('menuitem');
    expect(menu).toHaveAttribute('aria-activedescendant', rows[1]!.id);
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(items[1]!.onClick).toHaveBeenCalledTimes(1);
    expect(items[2]!.onClick).not.toHaveBeenCalled();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);
    fireEvent.click(document.querySelector('.overlay__backdrop')!);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('keeps the same hover paint while expanded and retains the 160px maximum', () => {
    const css = readFileSync(join(__dirname, 'Breadcrumb.css'), 'utf8');
    expect(css).toMatch(/max-width:\s*160px;/);
    expect(css).toMatch(/\.breadcrumb-item:not\(\.breadcrumb-item--current\):is\(:hover, :focus-visible, :where\(html\[data-overlay-input='keyboard'\] \.overlay\) :focus\),\s*\.breadcrumb-item\[aria-expanded='true'\]\s*\{\s*background:\s*var\(--surface-hover\);\s*color:\s*var\(--foreground-primary\);/);
    expect(css).not.toContain('.breadcrumb-item--icon');
  });
});
