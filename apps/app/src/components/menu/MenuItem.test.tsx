// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { trackInputModality } from '@shared/interaction/inputModality';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Menu } from './Menu';
import { useMenuContext } from './Menu.context';
import { MenuItem } from './MenuItem';

afterEach(cleanup);

describe('MenuItem label', () => {
  it('wraps a plain-text label in .menu__item-label inside the row content', () => {
    const { getByRole } = render(
      <Menu>
        <MenuItem trailing={<span>Default</span>}>A very long template name</MenuItem>
      </Menu>
    );

    const label = getByRole('menuitem').querySelector('.entry__content > .menu__item-label');
    expect(label?.textContent).toBe('A very long template name');
    // The trailing metadata is a sibling slot, not part of the label.
    expect(getByRole('menuitem').querySelector('.entry__meta')?.textContent).toBe('Default');
  });

  it('renders custom element content as given, inside the one label wrapper every MenuItem has', () => {
    const { getByRole } = render(
      <Menu>
        <MenuItem>
          <span className="custom-suggestion">
            #tag <span className="detail">detail</span>
          </span>
        </MenuItem>
      </Menu>
    );

    const content = getByRole('menuitem').querySelector('.entry__content')!;
    const label = content.querySelector('.menu__item-label')!;
    expect(content.children).toHaveLength(1);
    expect(label.parentElement).toBe(content);
    // The custom content itself is untouched: one element, with its own children, inside the label.
    expect(label.children).toHaveLength(1);
    expect(label.firstElementChild).toHaveClass('custom-suggestion');
    expect(label.querySelector('.detail')?.textContent).toBe('detail');
  });

  it('truncation lives in MenuItem.css, scoped to the menu label', () => {
    const css = readFileSync(join(__dirname, 'MenuItem.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = css.match(/\.menu__item-label\s*\{([^}]*)\}/)?.[1] ?? '';

    expect(rule).toMatch(/min-width:\s*0/);
    expect(rule).toMatch(/overflow:\s*hidden/);
    expect(rule).toMatch(/white-space:\s*nowrap/);
    expect(rule).toMatch(/text-overflow:\s*ellipsis/);
  });
});

describe('MenuItem danger variant', () => {
  it('renders menu__item--danger, and the default variant does not', () => {
    const { getAllByRole } = render(
      <Menu>
        <MenuItem variant="danger">Remove</MenuItem>
        <MenuItem>Rename</MenuItem>
      </Menu>
    );

    const [danger, plain] = getAllByRole('menuitem');
    expect(danger).toHaveClass('menu__item--danger');
    expect(plain).not.toHaveClass('menu__item--danger');
  });

  it('colors the row with --foreground-danger in MenuItem.css', () => {
    const css = readFileSync(join(__dirname, 'MenuItem.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = css.match(/\.menu__item--danger\s*\{([^}]*)\}/)?.[1] ?? '';

    expect(rule).toMatch(/color:\s*var\(--foreground-danger\)/);
  });
});


describe('Menu semantic defaults', () => {
  function enterByKeyboard() {
    trackInputModality();
    fireEvent.keyDown(document, { key: 'Enter' });
  }

  it('starts ordinary menus at the first actionable row and exposes just the container as a Tab stop', () => {
    enterByKeyboard();
    const first = vi.fn();
    const second = vi.fn();
    render(<Menu>
      <MenuItem aria-current="true">Current information</MenuItem>
      <MenuItem disabled onClick={vi.fn()}>Unavailable</MenuItem>
      <MenuItem onClick={first}>First action</MenuItem>
      <MenuItem onClick={second} selected>Other choice</MenuItem>
    </Menu>);
    const menu = screen.getByRole('menu');
    const rows = screen.getAllByRole('menuitem');
    expect(menu).toHaveFocus();
    expect(menu.tabIndex).toBe(0);
    expect(rows.map(row => row.tabIndex)).toEqual([-1, -1, -1, -1]);
    expect(rows[0]).toHaveAttribute('aria-disabled', 'true');
    expect(rows[0]).not.toHaveClass('entry-disabled');
    expect(menu).toHaveAttribute('aria-activedescendant', rows[2]!.id);
    expect(first).not.toHaveBeenCalled();
    fireEvent.mouseEnter(rows[0]!);
    fireEvent.mouseEnter(rows[1]!);
    expect(menu).toHaveAttribute('aria-activedescendant', rows[2]!.id);
    fireEvent.keyDown(menu, { key: 'Enter', metaKey: true });
    expect(first).not.toHaveBeenCalled();
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(first).toHaveBeenCalledOnce();
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(menu).toHaveAttribute('aria-activedescendant', rows[3]!.id);
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(second).toHaveBeenCalledOnce();
  });

  it('preserves a surviving active action on reorder, then recovers next, previous and empty without activating', () => {
    enterByKeyboard();
    const activate = vi.fn();
    function Actions({ ids, disabled = [] }: { ids: string[]; disabled?: string[] }) {
      return <Menu>{ids.map(id => <MenuItem id={id} key={id}
        disabled={disabled.includes(id)} onClick={() => activate(id)}>{id}</MenuItem>)}</Menu>;
    }
    const view = render(<Actions ids={['a', 'b', 'c', 'd']} />);
    const menu = screen.getByRole('menu');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(menu).toHaveAttribute('aria-activedescendant', 'b');
    view.rerender(<Actions ids={['d', 'b', 'c', 'a']} />);
    expect(menu).toHaveAttribute('aria-activedescendant', 'b');
    view.rerender(<Actions ids={['d', 'c', 'a']} />);
    expect(menu).toHaveAttribute('aria-activedescendant', 'c');
    view.rerender(<Actions ids={['d', 'c', 'a']} disabled={['c', 'a']} />);
    expect(menu).toHaveAttribute('aria-activedescendant', 'd');
    view.rerender(<Actions ids={[]} />);
    expect(menu).not.toHaveAttribute('aria-activedescendant');
    expect(menu).toHaveFocus();
    expect(activate).not.toHaveBeenCalled();
    view.rerender(<Actions ids={['new']} />);
    expect(menu).toHaveAttribute('aria-activedescendant', 'new');
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(activate).toHaveBeenCalledExactlyOnceWith('new');
  });

  it('never traverses hidden, inert or independently owned descendant rows', () => {
    enterByKeyboard();
    const activate = vi.fn();
    render(<Menu>
      <MenuItem id="first" onClick={activate}>First</MenuItem>
      <div hidden><MenuItem id="hidden" onClick={activate}>Hidden</MenuItem></div>
      <div style={{ display: 'none' }}><MenuItem id="css" onClick={activate}>CSS hidden</MenuItem></div>
      <div ref={node => { node?.setAttribute('inert', ''); }}><MenuItem id="inert" onClick={activate}>Inert</MenuItem></div>
      <div data-active-navigation="" role="menu">
        <MenuItem id="nested" onClick={activate}>Nested</MenuItem>
      </div>
      <MenuItem id="last" onClick={activate}>Last</MenuItem>
    </Menu>);
    const menu = screen.getAllByRole('menu')[0]!;
    expect(menu).toHaveAttribute('aria-activedescendant', 'first');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(menu).toHaveAttribute('aria-activedescendant', 'last');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(menu).toHaveAttribute('aria-activedescendant', 'first');
    expect(activate).not.toHaveBeenCalled();
    fireEvent.keyDown(menu, { key: 'End' });
    expect(menu).toHaveAttribute('aria-activedescendant', 'last');
    fireEvent.mouseEnter(screen.getByRole('menuitem', { name: 'Nested' }));
    expect(menu).toHaveAttribute('aria-activedescendant', 'last');
  });

  it('recovers an independently hidden active row without a keypress or parent render', async () => {
    enterByKeyboard();
    const activate = vi.fn();
    let hide: (() => void) | undefined;
    function IndependentAction() {
      const [hidden, setHidden] = useState(false);
      hide = () => setHidden(true);
      return <div hidden={hidden}><MenuItem id="independent" onClick={activate}>Independent</MenuItem></div>;
    }
    render(<Menu>
      <MenuItem id="first" onClick={activate}>First</MenuItem>
      <IndependentAction />
      <MenuItem id="last" onClick={activate}>Last</MenuItem>
    </Menu>);
    const menu = screen.getByRole('menu');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(menu).toHaveAttribute('aria-activedescendant', 'independent');
    act(() => hide?.());
    await waitFor(() => expect(menu).toHaveAttribute('aria-activedescendant', 'last'));
    expect(menu).toHaveFocus();
    expect(activate).not.toHaveBeenCalled();
  });

  it('retains pointer-neutral and deliberately neutral automatic entry', () => {
    trackInputModality();
    fireEvent.pointerDown(document.body);
    const view = render(<Menu><MenuItem onClick={vi.fn()}>Action</MenuItem></Menu>);
    expect(screen.getByRole('menu')).not.toHaveAttribute('aria-activedescendant');
    view.unmount();
    enterByKeyboard();
    const choose = vi.fn();
    render(<Menu initialActive="neutral"><MenuItem onClick={choose}>Action</MenuItem></Menu>);
    const menu = screen.getByRole('menu');
    expect(menu).not.toHaveAttribute('aria-activedescendant');
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(choose).not.toHaveBeenCalled();
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(choose).toHaveBeenCalledOnce();
  });

  it('keeps pointer selection in the active-descendant focus owner and lets nested buttons focus independently', () => {
    enterByKeyboard();
    const choose = vi.fn();
    render(<Menu><MenuItem onClick={choose} trailing={<button>Nested</button>}>Action</MenuItem></Menu>);
    const row = screen.getByRole('menuitem');
    const menu = screen.getByRole('menu');
    expect(fireEvent.mouseDown(row, { button: 0 })).toBe(false);
    fireEvent.click(row);
    expect(choose).toHaveBeenCalledOnce();
    expect(menu).toHaveFocus();
    expect(fireEvent.mouseDown(screen.getByRole('button', { name: 'Nested' }), { button: 0 })).toBe(true);
  });

  it('preserves the live input-driven choice rather than focusing the menu', () => {
    enterByKeyboard();
    const chooseFirst = vi.fn();
    function SearchField() {
      const { activeId } = useMenuContext();
      return <input autoFocus aria-label="Search" aria-activedescendant={activeId} />;
    }
    render(<Menu autoFocus={false} preferredActiveId="current">
      <SearchField />
      <MenuItem id="first" onClick={chooseFirst}>First</MenuItem>
      <MenuItem id="current" onClick={vi.fn()}>Current</MenuItem>
    </Menu>);
    const input = screen.getByRole('textbox', { name: 'Search' });
    const menu = screen.getByRole('menu');
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute('aria-activedescendant', 'current');
    expect(menu).not.toHaveAttribute('aria-activedescendant');
    expect(menu).toHaveAttribute('tabindex', '-1');
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(input).toHaveAttribute('aria-activedescendant', 'first');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(chooseFirst).toHaveBeenCalledOnce();
    expect(input).toHaveFocus();
  });
});
