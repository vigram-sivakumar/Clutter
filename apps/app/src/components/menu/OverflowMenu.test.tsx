// @vitest-environment jsdom

import { useRef, useState } from 'react';
import { useRovingNavigation } from '@shared/interaction/useRovingNavigation';
import { NavigationRows } from '@shared/interaction/rowNavigation';
import { Button } from '@components/button/Button';
import { Entry } from '@components/entry/Entry';
import { useConfirmationSurface } from '@components/confirmation/useConfirmationSurface';
import { Confirmation } from '@components/confirmation/Confirmation';
import { Overlay } from '@components/overlay/Overlay';
import { hasModalOverlay } from '@components/overlay/hooks/useEscape';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { AppIcon } from '@shared/icon';

import { Dialog } from '../dialog/Dialog';
import { OverflowMenu, OverflowMenuBody } from './OverflowMenu';
import type { OverflowMenuItemConfig } from './OverflowMenu';

// Overlay's positioning logic observes anchor/surface size via
// ResizeObserver, which jsdom doesn't implement — stubbed the same way
// Overlay's own test suite already does.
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

const items: OverflowMenuItemConfig[] = [
  { id: 'rename', label: 'Rename', icon: 'notePencil' },
  { id: 'delete', label: 'Delete', icon: 'trash' },
];

function Harness({
  onSelect,
  itemsOverride,
}: {
  onSelect: (id: string) => void;
  itemsOverride?: OverflowMenuItemConfig[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <OverflowMenu
      items={itemsOverride ?? items}
      open={open}
      onOpenChange={setOpen}
      onSelect={onSelect}
    />
  );
}

describe('OverflowMenu', () => {
  it('is closed until the trigger is clicked', () => {
    render(<Harness onSelect={vi.fn()} />);

    expect(screen.queryByText('Rename')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button'));

    expect(screen.getByText('Rename')).toBeInTheDocument();
  });

  it('the trigger exposes aria-haspopup/aria-expanded — a stable selector independent of a row\'s other buttons', () => {
    render(<Harness onSelect={vi.fn()} />);
    const trigger = screen.getByRole('button');

    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
  });

  it('renders nothing at all for an empty item list (no trigger button)', () => {
    render(<Harness onSelect={vi.fn()} itemsOverride={[]} />);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('anchors the menu to the trigger button', () => {
    render(<Harness onSelect={vi.fn()} />);
    const trigger = screen.getByRole('button');

    fireEvent.click(trigger);

    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('closing via outside click hides the menu', () => {
    render(
      <div>
        <Harness onSelect={vi.fn()} />
        <div data-testid="outside" />
      </div>
    );

    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('Rename')).toBeInTheDocument();

    const backdrop = document.querySelector('.overlay__backdrop');
    if (!backdrop) {
      throw new Error('expected a backdrop element for outside-click handling');
    }
    fireEvent.click(backdrop);

    expect(screen.queryByText('Rename')).not.toBeInTheDocument();
  });

  it('Escape closes the menu', () => {
    render(<Harness onSelect={vi.fn()} />);

    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('Rename')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByText('Rename')).not.toBeInTheDocument();
  });

  it('selecting an item calls onSelect with its id and closes the menu', () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);

    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByText('Rename'));

    expect(onSelect).toHaveBeenCalledWith('rename');
    expect(screen.queryByText('Rename')).not.toBeInTheDocument();
  });

  it('ArrowDown then Enter selects the first item after neutral pointer entry', () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);

    fireEvent.pointerDown(screen.getByRole('button'));
    fireEvent.click(screen.getByRole('button'));
    const menu = screen.getByRole('menu');

    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    fireEvent.keyDown(menu, { key: 'Enter' });

    expect(onSelect).toHaveBeenCalledWith('rename');
  });

  it('keyboard entry starts at the first enabled action, not an unrelated selected row', () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} itemsOverride={[
      { id: 'disabled', label: 'Unavailable', disabled: true },
      { id: 'first', label: 'First action' },
      { id: 'choice', label: 'Current choice', selected: true },
    ]} />);
    const trigger = screen.getByRole('button');
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
    const menu = screen.getByRole('menu');
    expect(menu).toHaveFocus();
    expect(menu).toHaveAttribute('aria-activedescendant', screen.getByRole('menuitem', { name: 'First action' }).id);
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.keyDown(menu, { key: 'Enter', repeat: true });
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('first');
    expect(trigger).toHaveFocus();
  });

  it('a disabled item never invokes onSelect', () => {
    const onSelect = vi.fn();
    render(
      <Harness
        onSelect={onSelect}
        itemsOverride={[{ id: 'delete', label: 'Delete', icon: 'trash', disabled: true }]}
      />
    );

    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByText('Delete'));

    expect(onSelect).not.toHaveBeenCalled();
  });

  it('clicking the trigger does not bubble to an ancestor click handler', () => {
    const onRowClick = vi.fn();
    render(
      <div onClick={onRowClick}>
        <Harness onSelect={vi.fn()} />
      </div>
    );

    fireEvent.click(screen.getByRole('button'));

    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('selecting a menu item does not bubble to an ancestor click handler, even though the menu renders through a DOM portal', () => {
    // Overlay renders the menu via createPortal(document.body) — not a
    // descendant in the DOM, but still one in the React tree, so React
    // still bubbles a click on a menu item up through this wrapping div
    // unless the item itself stops propagation. Regression test for
    // exactly that: a sidebar row's own click handler (Entry) was
    // incorrectly firing whenever any overflow-menu item was selected,
    // since Entry's nested-interactive-element guard walks the real DOM
    // and can never see a portaled element as its own descendant.
    const onRowClick = vi.fn();
    const onSelect = vi.fn();
    render(
      <div onClick={onRowClick}>
        <Harness onSelect={onSelect} />
      </div>
    );

    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByText('Rename'));

    expect(onSelect).toHaveBeenCalledWith('rename');
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('focuses the menu container when the menu opens', () => {
    render(<Harness onSelect={vi.fn()} />);

    fireEvent.click(screen.getByRole('button'));

    expect(document.activeElement).toBe(screen.getByRole('menu'));
  });

  describe('focus after closing', () => {
    it('selecting an ordinary item (no opensInlineEdit) restores focus to the trigger — unchanged default behavior', async () => {
      render(<Harness onSelect={vi.fn()} />);
      const trigger = screen.getByRole('button');

      fireEvent.click(trigger);
      fireEvent.click(screen.getByText('Delete'));

      await waitFor(() => {
        expect(document.activeElement).toBe(trigger);
      });
    });

    it('Escape still restores focus to the trigger — unaffected by opensInlineEdit items existing in the menu', async () => {
      render(<Harness onSelect={vi.fn()} />);
      const trigger = screen.getByRole('button');

      fireEvent.click(trigger);
      fireEvent.keyDown(document, { key: 'Escape' });

      await waitFor(() => {
        expect(document.activeElement).toBe(trigger);
      });
    });

    it('an outside click still restores focus to the trigger', async () => {
      render(
        <div>
          <Harness onSelect={vi.fn()} />
        </div>
      );
      const trigger = screen.getByRole('button');

      fireEvent.click(trigger);
      const backdrop = document.querySelector('.overlay__backdrop');
      if (!backdrop) {
        throw new Error('expected a backdrop element for outside-click handling');
      }
      fireEvent.click(backdrop);

      await waitFor(() => {
        expect(document.activeElement).toBe(trigger);
      });
    });

    it('selecting an opensInlineEdit item does NOT restore focus to the trigger — the caller\'s own element keeps it', () => {
      // No EditableText involved here — this isolates OverflowMenu's own
      // contract (does it skip the restore?) from the full Note/Folder/Tag
      // row behavior, which has its own dedicated tests
      // (Sidebar.Notes.test.tsx, Sidebar.Tags.test.tsx).
      const onSelect = vi.fn();
      render(
        <Harness
          onSelect={onSelect}
          itemsOverride={[{ id: 'rename', label: 'Rename', icon: 'notePencil', opensInlineEdit: true }]}
        />
      );
      const trigger = screen.getByRole('button');

      fireEvent.click(trigger);
      fireEvent.click(screen.getByText('Rename'));

      // Focus moved off the (now-removed) menu and did NOT return to the
      // trigger — the suppression held. Exactly where it lands next is the
      // caller's own concern (e.g. EditableText's autoFocus).
      expect(document.activeElement).not.toBe(trigger);
    });
  });

  it('hands neutral focus to a dialog opened by the menu, then returns to the trigger on dismissal', () => {
    const confirmAction = vi.fn();
    function Example() {
      const [menuOpen, setMenuOpen] = useState(false);
      const [dialogOpen, setDialogOpen] = useState(false);
      const triggerRef = useRef<HTMLButtonElement>(null);
      return <><OverflowMenu items={[{ id: 'confirm', label: 'Confirm action' }]}
        open={menuOpen} onOpenChange={setMenuOpen} onSelect={() => setDialogOpen(true)} triggerRef={triggerRef} />
        <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} returnFocusRef={triggerRef}>
          <button data-overlay-default-action="" onClick={confirmAction}>Confirm</button>
        </Dialog></>;
    }
    render(<Example />);
    const trigger = screen.getByRole('button');
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
    const menu = screen.getByRole('menu');
    expect(menu).toHaveAttribute('aria-activedescendant', screen.getByRole('menuitem', { name: 'Confirm action' }).id);
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(screen.queryByRole('menu')).toBeNull();
    const surface = screen.getByRole('dialog');
    const confirm = screen.getByRole('button', { name: 'Confirm' });
    expect(surface).toHaveFocus();
    expect(confirm).not.toHaveFocus();
    expect(trigger).not.toHaveFocus();
    expect(confirmAction).not.toHaveBeenCalled(); // the opening Enter must not replay
    fireEvent.keyDown(surface, { key: 'Tab' });
    expect(confirm).toHaveFocus();
    fireEvent.keyDown(confirm, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger).toHaveFocus();
    expect(confirmAction).not.toHaveBeenCalled();

    // The declared default is an action, not an initial focus target.
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Enter' });
    const reopened = screen.getByRole('dialog');
    expect(reopened).toHaveFocus();
    expect(confirmAction).not.toHaveBeenCalled();
    fireEvent.keyDown(reopened, { key: 'Enter' });
    expect(confirmAction).toHaveBeenCalledTimes(1);
    expect(reopened).toHaveFocus();
    fireEvent.keyDown(reopened, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger).toHaveFocus();
    expect(confirmAction).toHaveBeenCalledTimes(1);
  });

  it('respects an intentionally cleared explicit return ref even in a roving scope', async () => {
    function ExplicitReturn() {
      const [open, setOpen] = useState(false);
      const [present, setPresent] = useState(true);
      const anchor = useRef<HTMLButtonElement>(null);
      const target = useRef<HTMLElement | null>(null);
      const nav = useRovingNavigation(present ? ['a', 'b'] : ['b'], 'a');
      return <div {...nav.groupProps}>
        {present && <button ref={anchor} {...nav.itemProps('a')} onClick={() => {
          target.current = anchor.current;
          setOpen(true);
        }}>First</button>}
        <button {...nav.itemProps('b')}>Second</button>
        <Overlay open={open} anchorRef={anchor} returnFocusRef={target} onClose={() => setOpen(false)}>
          <button autoFocus onClick={() => {
            target.current = null;
            setPresent(false);
            setOpen(false);
          }}>Finish</button>
        </Overlay>
      </div>;
    }
    render(<ExplicitReturn />);
    const first = screen.getByText('First');
    first.focus();
    fireEvent.keyDown(first, { key: 'Enter' });
    fireEvent.click(first);
    fireEvent.click(screen.getByText('Finish'));
    await waitFor(() => expect(screen.queryByText('First')).toBeNull());
    expect(document.body).toHaveFocus();
  });

  describe('return focus when the original control disappears', () => {
    function RecoveringRows({ mode }: { mode: 'remove' | 'hide-control' | 'confirm' | 'confirm-submenu' | 'handoff' | 'suppress' }) {
      const [ids, setIds] = useState(['A', 'B', 'C']);
      const [hiddenControl, setHiddenControl] = useState<string>();
      const [open, setOpen] = useState<string | null>(null);
      const [handoff, setHandoff] = useState(false);
      const confirmation = useConfirmationSurface();
      const navigation = useRovingNavigation(ids, 'A', 'vertical', {
        rowControls: true, recoverFocus: { enabled: () => !hasModalOverlay() },
      });
      const remove = (id: string) => setIds(previous => previous.filter(item => item !== id));
      return <>
        <div {...navigation.groupProps} aria-label="Rows">
          <NavigationRows value={navigation.rowProps}>
          {ids.map(id => <Entry key={id} navigationId={id}
            forceHover={open === id}
            onClick={() => {}} actions={hiddenControl !== id && <OverflowMenu
              items={mode === 'confirm-submenu'
                ? [{ id: 'options', label: 'Options', submenu: [{ id: 'remove', label: 'Remove row' }] }]
                : [{ id: 'remove', label: 'Remove row', opensInlineEdit: mode === 'suppress' }]}
              open={open === id} onOpenChange={value => setOpen(value ? id : null)}
              buttonProps={{ 'aria-label': 'More ' + id }}
              onSelect={() => {
                if (mode === 'confirm' || mode === 'confirm-submenu') {
                  confirmation.request({ title: 'Confirm removal', confirmLabel: 'Remove', onConfirm: () => remove(id) });
                } else if (mode === 'hide-control') setHiddenControl(id);
                else {
                  if (mode === 'handoff') setHandoff(true);
                  remove(id);
                }
              }}
            />}>{id}</Entry>)}
          </NavigationRows>
        </div>
        {handoff && <input autoFocus aria-label="New owner" />}
        <Dialog open={confirmation.pending !== null} onClose={confirmation.cancel}
          returnFocusRef={confirmation.returnFocusRef}>
          {confirmation.pending && <Confirmation title={confirmation.pending.title}
            confirmLabel={confirmation.pending.confirmLabel} onConfirm={confirmation.confirm}
            onCancel={confirmation.cancel} />}
        </Dialog>
      </>;
    }

    function openRow(id: string) {
      const row = screen.getByText(id).closest<HTMLElement>('.entry')!;
      const trigger = row.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
      act(() => row.focus());
      act(() => trigger.focus());
      fireEvent.keyDown(trigger, { key: 'Enter' });
      fireEvent.click(trigger);
      const menu = screen.getByRole('menu');
      expect(menu).toHaveFocus();
      return menu;
    }

    it('uses next, then previous, then the existing container when rows unmount with their menus', async () => {
      render(<RecoveringRows mode="remove" />);
      fireEvent.keyDown(openRow('B'), { key: 'Enter' });
      await waitFor(() => expect(screen.getByText('C').closest('.entry')).toHaveFocus());
      fireEvent.keyDown(openRow('C'), { key: 'Enter' });
      await waitFor(() => expect(screen.getByText('A').closest('.entry')).toHaveFocus());
      fireEvent.keyDown(openRow('A'), { key: 'Enter' });
      await waitFor(() => expect(document.activeElement).toHaveAttribute('aria-label', 'Rows'));
    });

    it('returns to the surviving row when only the trigger disappears', async () => {
      render(<RecoveringRows mode="hide-control" />);
      fireEvent.keyDown(openRow('B'), { key: 'Enter' });
      await waitFor(() => expect(screen.getByText('B').closest('.entry')).toHaveFocus());
    });

    it('retains the origin through a confirmation and recovers if the confirmed operation removes it', async () => {
      render(<RecoveringRows mode="confirm" />);
      fireEvent.keyDown(openRow('B'), { key: 'Enter' });
      await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus());
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      await waitFor(() => expect(screen.getByRole('button', { name: 'More B' })).toHaveFocus());
      fireEvent.keyDown(openRow('B'), { key: 'Enter' });
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' });
      await waitFor(() => expect(screen.getByText('C').closest('.entry')).toHaveFocus());
    });

    it('retains the root trigger through a submenu confirmation', async () => {
      render(<RecoveringRows mode="confirm-submenu" />);
      const menu = openRow('B');
      fireEvent.keyDown(menu, { key: 'ArrowRight' });
      const menus = screen.getAllByRole('menu');
      expect(menus).toHaveLength(2);
      const child = menus.find(item => item !== menu)!;
      fireEvent.keyDown(child, { key: 'Enter' });
      await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus());
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      await waitFor(() => expect(screen.getByRole('button', { name: 'More B' })).toHaveFocus());
    });

    it('does not recover a removed pointer-only opener', async () => {
      render(<RecoveringRows mode="remove" />);
      const trigger = screen.getByRole('button', { name: 'More A' });
      fireEvent.pointerDown(trigger);
      fireEvent.click(trigger);
      const action = screen.getByRole('menuitem', { name: 'Remove row' });
      fireEvent.pointerDown(action);
      fireEvent.click(action);
      await waitFor(() => expect(screen.queryByText('A')).toBeNull());
      await act(async () => { await Promise.resolve(); });
      expect(document.body).toHaveFocus();
    });

    it('never takes focus from an intentional successor or suppressed return', async () => {
      const view = render(<RecoveringRows mode="handoff" />);
      fireEvent.keyDown(openRow('B'), { key: 'Enter' });
      await waitFor(() => expect(screen.getByRole('textbox', { name: 'New owner' })).toHaveFocus());
      view.unmount();
      render(<RecoveringRows mode="suppress" />);
      fireEvent.keyDown(openRow('B'), { key: 'Enter' });
      await waitFor(() => expect(screen.queryByText('B')).toBeNull());
      await waitFor(() => expect(document.body).toHaveFocus());
    });
  });

  describe('submenu', () => {
    const itemsWithSubmenu: OverflowMenuItemConfig[] = [
      { id: 'rename', label: 'Rename', icon: 'notePencil' },
      {
        id: 'copy-path',
        label: 'Copy path',
        icon: 'copy',
        submenu: [
          { id: 'at-vault', label: 'From vault' },
          { id: 'full-path', label: 'Full path' },
        ],
      },
      { id: 'archive', label: 'Archive', icon: 'archive' },
    ];

    it('opens on hover, without needing a click', () => {
      render(<Harness onSelect={vi.fn()} itemsOverride={itemsWithSubmenu} />);

      fireEvent.click(screen.getByRole('button'));
      expect(screen.queryByText('From vault')).not.toBeInTheDocument();

      fireEvent.mouseEnter(screen.getByText('Copy path'));

      expect(screen.getByText('From vault')).toBeInTheDocument();
      expect(screen.getByText('Full path')).toBeInTheDocument();
    });

    it('also opens on click, for a mouse user who clicks without hovering first', () => {
      render(<Harness onSelect={vi.fn()} itemsOverride={itemsWithSubmenu} />);

      fireEvent.click(screen.getByRole('button'));
      fireEvent.click(screen.getByText('Copy path'));

      expect(screen.getByText('From vault')).toBeInTheDocument();
    });

    it('the parent menu stays open and visible while the submenu is open', () => {
      render(<Harness onSelect={vi.fn()} itemsOverride={itemsWithSubmenu} />);

      fireEvent.click(screen.getByRole('button'));
      fireEvent.mouseEnter(screen.getByText('Copy path'));

      expect(screen.getByText('Rename')).toBeInTheDocument();
      expect(screen.getByText('Archive')).toBeInTheDocument();
      expect(screen.getByText('Copy path')).toBeInTheDocument();
    });

    it('hovering a different top-level item closes the open submenu', () => {
      render(<Harness onSelect={vi.fn()} itemsOverride={itemsWithSubmenu} />);

      fireEvent.click(screen.getByRole('button'));
      fireEvent.mouseEnter(screen.getByText('Copy path'));
      expect(screen.getByText('From vault')).toBeInTheDocument();

      fireEvent.mouseEnter(screen.getByText('Archive'));

      expect(screen.queryByText('From vault')).not.toBeInTheDocument();
    });

    it('selecting a submenu leaf calls onSelect with the leaf id and closes the whole menu', () => {
      const onSelect = vi.fn();
      render(<Harness onSelect={onSelect} itemsOverride={itemsWithSubmenu} />);

      fireEvent.click(screen.getByRole('button'));
      fireEvent.mouseEnter(screen.getByText('Copy path'));
      fireEvent.click(screen.getByText('From vault'));

      expect(onSelect).toHaveBeenCalledWith('at-vault');
      expect(screen.queryByText('Rename')).not.toBeInTheDocument();
    });

    it('closing the parent menu closes any open submenu — it does not stay open the next time the menu opens', () => {
      render(
        <div>
          <Harness onSelect={vi.fn()} itemsOverride={itemsWithSubmenu} />
        </div>
      );

      const trigger = screen.getByRole('button');
      fireEvent.click(trigger);
      fireEvent.mouseEnter(screen.getByText('Copy path'));
      expect(screen.getByText('From vault')).toBeInTheDocument();

      // An outside click closes everything in one shot (the parent's own
      // backdrop covers this submenu too), just as Escape dismisses a hover preview.
      const backdrop = document.querySelector('.overlay__backdrop');
      if (!backdrop) {
        throw new Error('expected a backdrop element for outside-click handling');
      }
      fireEvent.click(backdrop);
      expect(screen.queryByText('Rename')).not.toBeInTheDocument();

      fireEvent.click(trigger);

      expect(screen.getByText('Rename')).toBeInTheDocument();
      expect(screen.queryByText('From vault')).not.toBeInTheDocument();
    });

    it('Escape closes a hover-only submenu and its parent together', () => {
      const onSelect = vi.fn();
      render(<Harness onSelect={onSelect} itemsOverride={itemsWithSubmenu} />);
      const trigger = screen.getByRole('button');
      fireEvent.pointerDown(trigger);
      fireEvent.click(trigger);
      fireEvent.mouseEnter(screen.getByText('Copy path'));
      expect(screen.getByText('From vault')).toBeInTheDocument();
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      expect(screen.queryByRole('menu')).toBeNull();
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(onSelect).not.toHaveBeenCalled();
    });

    it.each(['click', 'hover then click', 'keyboard'] as const)('Escape returns to the opener of an explicit %s submenu, then closes', entry => {
      const onSelect = vi.fn();
      render(<Harness onSelect={onSelect} itemsOverride={itemsWithSubmenu} />);
      const trigger = screen.getByRole('button');
      trigger.focus();
      if (entry === 'keyboard') fireEvent.keyDown(trigger, { key: 'Enter' });
      else fireEvent.pointerDown(trigger);
      fireEvent.click(trigger);
      const parent = screen.getByRole('menu');
      const opener = screen.getByRole('menuitem', { name: 'Copy path' });
      if (entry === 'keyboard') {
        fireEvent.keyDown(parent, { key: 'ArrowDown' });
        fireEvent.keyDown(parent, { key: 'ArrowRight' });
      } else {
        if (entry === 'hover then click') fireEvent.mouseEnter(opener);
        fireEvent.pointerDown(opener);
        fireEvent.click(opener);
      }
      const child = screen.getAllByRole('menu').find(menu => menu !== parent)!;
      expect(child).toHaveFocus();
      fireEvent.keyDown(child, { key: 'Escape' });
      expect(screen.queryByText('From vault')).toBeNull();
      expect(parent).toHaveFocus();
      expect(parent).toHaveAttribute('aria-activedescendant', opener.id);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      fireEvent.keyDown(parent, { key: 'Escape' });
      expect(screen.queryByRole('menu')).toBeNull();
      if (entry === 'keyboard') expect(trigger).toHaveFocus();
      expect(onSelect).not.toHaveBeenCalled();
    });

    it('hover dismissal uses the owning menu Escape cleanup without closing its modal ancestor', () => {
      const cleanupRoot = vi.fn();
      const select = vi.fn();
      function Example() {
        const [open, setOpen] = useState(false);
        const anchor = useRef<HTMLButtonElement>(null);
        const suppress = useRef(false);
        return <Dialog open onClose={() => {}} aria-label="Viewer">
          <button ref={anchor} onClick={() => setOpen(true)}>Actions</button>
          <Overlay open={open} anchorRef={anchor} onClose={() => setOpen(false)}
            onEscape={() => { cleanupRoot(); setOpen(false); }}>
            <OverflowMenuBody items={itemsWithSubmenu} onSelect={select}
              onOpenChange={setOpen} suppressReturnFocusRef={suppress} />
          </Overlay>
        </Dialog>;
      }
      render(<Example />);
      fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
      fireEvent.mouseEnter(screen.getByRole('menuitem', { name: 'Copy path' }));
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      expect(cleanupRoot).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('menu')).toBeNull();
      expect(screen.getByRole('dialog', { name: 'Viewer' })).toBeInTheDocument();
      expect(select).not.toHaveBeenCalled();
    });

    it('Tab exits the entire menu chain and advances from the trigger', () => {
      render(<><Harness onSelect={vi.fn()} itemsOverride={itemsWithSubmenu} /><button>Next control</button></>);
      const trigger = screen.getAllByRole('button')[0]!;
      fireEvent.keyDown(trigger, { key: 'Enter' });
      fireEvent.click(trigger);
      fireEvent.mouseEnter(screen.getByText('Copy path'));
      const submenu = screen.getByText('From vault').closest('[role="menu"]')!;
      fireEvent.keyDown(submenu, { key: 'Tab' });
      expect(screen.queryByRole('menu')).toBeNull();
      expect(document.activeElement).toBe(screen.getByText('Next control'));
    });

    it('opening the submenu does not move keyboard ownership to whatever is behind the menu — focus stays inside the menu system', () => {
      render(<Harness onSelect={vi.fn()} itemsOverride={itemsWithSubmenu} />);

      fireEvent.click(screen.getByRole('button'));
      const parentMenu = screen.getByRole('menu');

      fireEvent.mouseEnter(screen.getByText('Copy path'));

      const menus = screen.getAllByRole('menu');
      expect(menus).toHaveLength(2);
      expect(document.activeElement).not.toBe(document.body);
      expect(menus).toContain(document.activeElement);
      expect(document.activeElement).not.toBe(parentMenu);
    });

    it('ArrowDown while the submenu is focused navigates only the submenu — it does not also move the parent menu\'s own active item', () => {
      render(<Harness onSelect={vi.fn()} itemsOverride={itemsWithSubmenu} />);

      fireEvent.click(screen.getByRole('button'));
      const parentMenu = screen.getByRole('menu');
      fireEvent.mouseEnter(screen.getByText('Copy path'));

      const parentActiveBefore = parentMenu.getAttribute('aria-activedescendant');

      const submenu = screen
        .getAllByRole('menu')
        .find((menu) => menu !== parentMenu)!;
      fireEvent.keyDown(submenu, { key: 'ArrowDown' });

      expect(submenu.getAttribute('aria-activedescendant')).not.toBeNull();
      // The parent's own active item (still "Copy path", from the hover)
      // must be untouched by a keystroke the submenu already owns and
      // handled — this is the regression test for the bug where a single
      // ArrowDown, while the submenu had focus, silently also advanced the
      // parent's own activeId via React's fiber-tree event bubbling.
      expect(parentMenu.getAttribute('aria-activedescendant')).toBe(
        parentActiveBefore
      );
    });

    it('Right Arrow on a submenu-trigger item opens and focuses its submenu', () => {
      render(<Harness onSelect={vi.fn()} itemsOverride={itemsWithSubmenu} />);

      const trigger = screen.getByRole('button');
      trigger.focus();
      fireEvent.keyDown(trigger, { key: 'Enter' });
      fireEvent.click(trigger);
      const parentMenu = screen.getByRole('menu');

      expect(parentMenu).toHaveAttribute('aria-activedescendant', screen.getByRole('menuitem', { name: 'Rename' }).id);
      fireEvent.keyDown(parentMenu, { key: 'ArrowDown' }); // Copy path
      expect(screen.queryByText('From vault')).not.toBeInTheDocument();

      fireEvent.keyDown(parentMenu, { key: 'ArrowRight' });

      expect(screen.getByText('From vault')).toBeInTheDocument();
      const submenu = screen
        .getAllByRole('menu')
        .find((menu) => menu !== parentMenu)!;
      expect(document.activeElement).toBe(submenu);
      expect(submenu).toHaveAttribute('aria-activedescendant', screen.getByRole('menuitem', { name: 'From vault' }).id);
    });

    it('keyboard submenu entry prefers its selected leaf, hover stays neutral', () => {
      const onSelect = vi.fn();
      render(<Harness onSelect={onSelect} itemsOverride={[
        { id: 'choice', label: 'Alignment', submenu: [
          { id: 'left', label: 'Left' },
          { id: 'center', label: 'Centre', selected: true },
        ] },
      ]} />);
      const trigger = screen.getByRole('button');
      trigger.focus();
      fireEvent.keyDown(trigger, { key: 'Enter' });
      fireEvent.click(trigger);
      const parent = screen.getByRole('menu');
      fireEvent.keyDown(parent, { key: 'ArrowRight' });
      const child = screen.getAllByRole('menu').find(menu => menu !== parent)!;
      expect(child).toHaveFocus();
      expect(child).toHaveAttribute('aria-activedescendant', screen.getByRole('menuitem', { name: 'Centre' }).id);
      expect(onSelect).not.toHaveBeenCalled();
      fireEvent.keyDown(child, { key: 'ArrowLeft' });
      expect(parent).toHaveFocus();
      expect(parent).toHaveAttribute('aria-activedescendant', screen.getByRole('menuitem', { name: 'Alignment' }).id);
      fireEvent.mouseEnter(screen.getByRole('menuitem', { name: 'Alignment' }));
      const hoverChild = screen.getAllByRole('menu').find(menu => menu !== parent)!;
      expect(hoverChild).not.toHaveAttribute('aria-activedescendant');
      fireEvent.keyDown(hoverChild, { key: 'ArrowDown' });
      expect(hoverChild).toHaveAttribute('aria-activedescendant', screen.getByRole('menuitem', { name: 'Left' }).id);
      fireEvent.keyDown(hoverChild, { key: 'Enter' });
      expect(onSelect).toHaveBeenCalledExactlyOnceWith('left');
    });

    it('Left Arrow in the submenu closes it and returns focus to the parent menu', () => {
      render(<Harness onSelect={vi.fn()} itemsOverride={itemsWithSubmenu} />);

      fireEvent.click(screen.getByRole('button'));
      const parentMenu = screen.getByRole('menu');
      fireEvent.mouseEnter(screen.getByText('Copy path'));

      const submenu = screen
        .getAllByRole('menu')
        .find((menu) => menu !== parentMenu)!;
      fireEvent.keyDown(submenu, { key: 'ArrowLeft' });

      expect(screen.queryByText('From vault')).not.toBeInTheDocument();
      expect(document.activeElement).toBe(parentMenu);
    });

    it('Enter selects the currently focused submenu item', () => {
      const onSelect = vi.fn();
      render(<Harness onSelect={onSelect} itemsOverride={itemsWithSubmenu} />);

      fireEvent.click(screen.getByRole('button'));
      const parentMenu = screen.getByRole('menu');
      fireEvent.mouseEnter(screen.getByText('Copy path'));

      const submenu = screen
        .getAllByRole('menu')
        .find((menu) => menu !== parentMenu)!;
      fireEvent.keyDown(submenu, { key: 'ArrowDown' });
      fireEvent.keyDown(submenu, { key: 'Enter' });

      expect(onSelect).toHaveBeenCalledWith('at-vault');
      expect(screen.queryByText('Rename')).not.toBeInTheDocument();
    });

    it('existing non-submenu menus are unaffected — ArrowLeft/ArrowRight do nothing without a submenu present', () => {
      const onSelect = vi.fn();
      render(<Harness onSelect={onSelect} />);

      fireEvent.pointerDown(screen.getByRole('button'));
      fireEvent.click(screen.getByRole('button'));
      const menu = screen.getByRole('menu');

      fireEvent.keyDown(menu, { key: 'ArrowDown' });
      fireEvent.keyDown(menu, { key: 'ArrowRight' });
      fireEvent.keyDown(menu, { key: 'ArrowLeft' });
      fireEvent.keyDown(menu, { key: 'Enter' });

      expect(onSelect).toHaveBeenCalledWith('rename');
    });
  });
});

describe('OverflowMenu — trigger icon', () => {
  const iconMarkup = (container: HTMLElement) => container.querySelector('button svg')?.outerHTML;

  it('defaults to the vertical dots, and an `icon` prop replaces them', () => {
    const vertical = render(
      <OverflowMenu items={items} open={false} onOpenChange={vi.fn()} onSelect={vi.fn()} />
    );
    const verticalMarkup = iconMarkup(vertical.container);
    cleanup();

    const reference = render(<AppIcon icon="moreVertical" />);
    expect(verticalMarkup).toBe(reference.container.querySelector('svg')?.outerHTML);
    cleanup();

    const horizontal = render(
      <OverflowMenu items={items} icon="moreHorizontal" open={false} onOpenChange={vi.fn()} onSelect={vi.fn()} />
    );
    const horizontalMarkup = iconMarkup(horizontal.container);
    cleanup();

    const horizontalReference = render(<AppIcon icon="moreHorizontal" />);
    expect(horizontalMarkup).toBe(horizontalReference.container.querySelector('svg')?.outerHTML);
    expect(horizontalMarkup).not.toBe(verticalMarkup);
  });
});

describe('OverflowMenu — groupTitle and selected', () => {
  const grouped: OverflowMenuItemConfig[] = [
    { id: 'left', label: 'Left', icon: 'positionLeft', groupTitle: 'Position', selected: true },
    { id: 'center', label: 'Center', icon: 'positionCenter' },
    { id: 'download', label: 'Download', icon: 'download', separatorBefore: true },
  ];

  it('draws a section title above the item that carries it, after nothing else', () => {
    render(<Harness onSelect={vi.fn()} itemsOverride={grouped} />);
    fireEvent.click(screen.getByRole('button'));

    const menu = document.querySelector('.menu')!;
    const rows = Array.from(menu.children).map((el) =>
      el.getAttribute('role') === 'separator' ? '---' : (el.textContent ?? '')
    );
    expect(rows).toEqual(['Position', 'Left', 'Center', '---', 'Download']);
    expect(menu.querySelector('.menu__group-title')?.textContent).toBe('Position');
  });

  it('puts the section title after the item\'s own divider', () => {
    render(
      <Harness
        onSelect={vi.fn()}
        itemsOverride={[
          { id: 'a', label: 'A', icon: 'trash' },
          { id: 'left', label: 'Left', icon: 'positionLeft', separatorBefore: true, groupTitle: 'Position' },
        ]}
      />
    );
    fireEvent.click(screen.getByRole('button'));

    const rows = Array.from(document.querySelector('.menu')!.children).map((el) =>
      el.getAttribute('role') === 'separator' ? '---' : (el.textContent ?? '')
    );
    expect(rows).toEqual(['A', '---', 'Position', 'Left']);
  });

  it('highlights only the selected item, and selecting still goes through onSelect', () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} itemsOverride={grouped} />);
    fireEvent.click(screen.getByRole('button'));

    expect(screen.getByText('Left').closest('.entry')).toHaveClass('entry-selected');
    expect(screen.getByText('Center').closest('.entry')).not.toHaveClass('entry-selected');

    fireEvent.click(screen.getByText('Center'));
    expect(onSelect).toHaveBeenCalledWith('center');
  });

  it('an ordinary menu has no section titles and nothing selected', () => {
    render(<Harness onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole('button'));

    expect(document.querySelector('.menu__group-title')).toBeNull();
    expect(document.querySelector('.entry-selected')).toBeNull();
  });
});


describe('OverflowMenu — a row with a panel replaces the menu', () => {
  const withPanel: OverflowMenuItemConfig[] = [
    { id: 'rename', label: 'Rename', icon: 'notePencil' },
    {
      id: 'sort-by',
      label: 'Sort by',
      icon: 'arrowDown',
      panel: { title: 'Sort by', items: [{ id: 'sort:name', label: 'Name' }, { id: 'sort:kind', label: 'Kind' }] },
    },
  ];

  it('clicking the row swaps the menu for the panel, without closing or selecting', () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} itemsOverride={withPanel} />);

    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByText('Sort by'));

    expect(screen.queryByText('Rename')).not.toBeInTheDocument();
    expect(screen.getByText('Kind')).toBeInTheDocument();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('keyboard panel entry and return start in the correct view without selecting', () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} itemsOverride={withPanel} />);
    const trigger = screen.getByRole('button');
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
    const root = screen.getByRole('menu');
    fireEvent.keyDown(root, { key: 'End' });
    fireEvent.keyDown(root, { key: 'Enter' });
    const panel = screen.getByRole('menu');
    expect(panel).toHaveFocus();
    expect(panel).toHaveAttribute('aria-activedescendant', screen.getByRole('menuitem', { name: 'Name' }).id);
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.keyDown(panel, { key: 'ArrowLeft' });
    const returned = screen.getByRole('menu');
    expect(returned).toHaveFocus();
    expect(returned).toHaveAttribute('aria-activedescendant', screen.getByRole('menuitem', { name: 'Sort by' }).id);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it.each(['menu', 'back button'] as const)('Escape from the replacement panel %s goes back before closing', target => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} itemsOverride={withPanel} />);
    const trigger = screen.getByRole('button');
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sort by' }));
    const panel = screen.getByRole('menu');
    const layer = panel.closest('.overlay');
    const focused = target === 'back button' ? screen.getByRole('button', { name: 'Back' }) : panel;
    focused.focus();
    fireEvent.keyDown(focused, { key: 'Escape' });
    const root = screen.getByRole('menu');
    expect(root.closest('.overlay')).toBe(layer);
    expect(root).toHaveFocus();
    expect(root).toHaveAttribute('aria-activedescendant', screen.getByRole('menuitem', { name: 'Sort by' }).id);
    expect(screen.queryByText('Kind')).toBeNull();
    fireEvent.keyDown(root, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('a hover preview inside a replacement panel dismisses the entire menu, not just the panel', () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} itemsOverride={[{
      id: 'file', label: 'File', panel: { title: 'File', items: [
        { id: 'path', label: 'Copy path', submenu: [{ id: 'full', label: 'Full path' }] },
      ] },
    }]} />);
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'File' }));
    fireEvent.mouseEnter(screen.getByRole('menuitem', { name: 'Copy path' }));
    expect(screen.getAllByRole('menu')).toHaveLength(2);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('explicit floating navigation inside a replacement panel returns one level at a time', () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} itemsOverride={[{
      id: 'file', label: 'File', panel: { title: 'File', items: [
        { id: 'path', label: 'Copy path', submenu: [{ id: 'full', label: 'Full path' }] },
      ] },
    }]} />);
    const trigger = screen.getByRole('button');
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Enter' });
    const panel = screen.getByRole('menu');
    const opener = screen.getByRole('menuitem', { name: 'Copy path' });
    fireEvent.keyDown(panel, { key: 'ArrowRight' });
    const child = screen.getAllByRole('menu').find(menu => menu !== panel)!;
    fireEvent.keyDown(child, { key: 'Escape' });
    expect(panel).toHaveFocus();
    expect(panel).toHaveAttribute('aria-activedescendant', opener.id);
    expect(screen.queryByText('Full path')).toBeNull();
    fireEvent.keyDown(panel, { key: 'Escape' });
    const root = screen.getByRole('menu');
    expect(root).toHaveAttribute('aria-activedescendant', screen.getByRole('menuitem', { name: 'File' }).id);
    expect(root).toHaveFocus();
    fireEvent.keyDown(root, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('outside click still closes the whole replacement menu without selecting', () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} itemsOverride={withPanel} />);
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sort by' }));
    fireEvent.click(document.querySelector('.overlay__backdrop')!);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('picking a panel item calls onSelect and leaves the menu open', () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} itemsOverride={withPanel} />);

    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByText('Sort by'));
    fireEvent.click(screen.getByText('Kind'));

    expect(onSelect).toHaveBeenCalledWith('sort:kind');
    expect(screen.getByText('Name')).toBeInTheDocument();
  });

  it('one-shot panels reuse root action selection, dividers and copy-path submenus', () => {
    const onSelect = vi.fn();
    const items: OverflowMenuItemConfig[] = [{
      id: 'file', label: 'File', panel: { title: 'File', closeOnSelect: true, items: [
        { id: 'move', label: 'Move to…' },
        { id: 'path', label: 'Copy path', separatorBefore: true, submenu: [{ id: 'full', label: 'Full path' }] },
        { id: 'download', label: 'Download' },
      ] },
    }];
    render(<Harness onSelect={onSelect} itemsOverride={items} />);
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'File' }));
    expect(screen.getAllByRole('separator')).toHaveLength(2);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Download' }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('download');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'File' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy path' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Full path' }));
    expect(onSelect.mock.calls).toEqual([['download'], ['full']]);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('the back button returns to the main menu', () => {
    render(<Harness onSelect={vi.fn()} itemsOverride={withPanel} />);

    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByText('Sort by'));
    fireEvent.click(screen.getByLabelText('Back'));

    expect(screen.getByText('Rename')).toBeInTheDocument();
  });

  it('passes a configured variant through to the rendered item, and only to that item', () => {
    render(
      <Harness
        onSelect={vi.fn()}
        itemsOverride={[
          { id: 'rename', label: 'Rename', icon: 'notePencil' },
          { id: 'delete', label: 'Delete', icon: 'trash', variant: 'danger' },
        ]}
      />
    );
    fireEvent.click(screen.getByRole('button'));

    expect(screen.getByText('Delete').closest('[role="menuitem"]')).toHaveClass('menu__item--danger');
    expect(screen.getByText('Rename').closest('[role="menuitem"]')).not.toHaveClass('menu__item--danger');
  });
});

describe('row navigation stops at an actual overlay boundary', () => {
  it('a dialog portaled from an inactive row has its own native controls', () => {
    render(
      <NavigationRows value={id => ({ id, tabIndex: -1 })}>
        <Entry navigationId="row" onClick={() => {}}
          actions={<><Button>Row action</Button>
            <Dialog open onClose={() => {}} aria-label="Independent dialog">
              <Button>Dialog action</Button>
              <Entry navigationId="not-a-row" onClick={() => {}}>Dialog entry</Entry>
            </Dialog></>}>
          Row
        </Entry>
      </NavigationRows>
    );
    const row = document.querySelector<HTMLElement>('[data-roving-navigation-item="row"]')!;
    expect(row.querySelector('button')).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('button', { name: 'Dialog action' })).not.toHaveAttribute('tabindex');
    const dialogEntry = screen.getByRole('button', { name: 'Dialog entry' });
    expect(dialogEntry).toHaveAttribute('tabindex', '0');
    expect(dialogEntry).not.toHaveAttribute('data-roving-navigation-item');
  });
});
