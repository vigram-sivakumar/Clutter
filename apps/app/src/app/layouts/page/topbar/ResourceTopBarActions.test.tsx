// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { ResourceTopBarActions } from './ResourceTopBarActions';
import type { TopBarMenuItemConfig } from './ResourceTopBarActions';

vi.mock('@tauri-apps/plugin-dialog', () => ({
  open: vi.fn().mockResolvedValue('/tmp/photo.png'),
}));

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
  localStorage.removeItem('clutter-cover-picker-source');
  cleanup();
});

const menu: TopBarMenuItemConfig[] = [
  { id: 'archive', label: 'Move to archive', icon: 'archive' },
  { id: 'add-a-description', label: 'Add a description', icon: 'description' },
];

const menuWithDelete: TopBarMenuItemConfig[] = [
  ...menu,
  { id: 'delete', label: 'Delete', icon: 'trash' },
];

const DELETE_MESSAGE = 'Delete this folder and everything inside it?';
const ARCHIVE_MESSAGE = 'Archive this folder and everything inside it?';

function openMenu() {
  // The overflow trigger, found by its stable aria-haspopup attribute
  // rather than a positional index — the favorite button before it only
  // renders when onToggleFavorite is passed, so its presence shifts
  // button order across tests.
  const trigger = document.querySelector('button[aria-haspopup="menu"]');
  fireEvent.click(trigger!);
}

function openDeleteConfirmation(onDelete?: () => void) {
  render(
    <ResourceTopBarActions
      menu={menuWithDelete}
      handlers={{ delete: onDelete }}
      deleteConfirmationMessage={DELETE_MESSAGE}
    />
  );
  openMenu();
  fireEvent.click(screen.getByText('Delete'));
}

describe('ResourceTopBarActions', () => {
  it('renders every configured menu item', () => {
    render(<ResourceTopBarActions menu={menu} />);
    openMenu();

    expect(screen.getByText('Move to archive')).toBeDefined();
    expect(screen.getByText('Add a description')).toBeDefined();
  });

  it('calls the handler matching the clicked item id', () => {
    const onArchive = vi.fn();
    render(
      <ResourceTopBarActions menu={menu} handlers={{ archive: onArchive }} />
    );
    openMenu();

    fireEvent.click(screen.getByText('Move to archive'));

    expect(onArchive).toHaveBeenCalledTimes(1);
  });

  it('does nothing but close the menu for an item with no matching handler', () => {
    const onArchive = vi.fn();
    render(
      <ResourceTopBarActions menu={menu} handlers={{ archive: onArchive }} />
    );
    openMenu();

    fireEvent.click(screen.getByText('Add a description'));

    expect(onArchive).not.toHaveBeenCalled();
  });

  it('renders with no handlers at all without throwing', () => {
    render(<ResourceTopBarActions menu={menu} />);
    openMenu();

    expect(() =>
      fireEvent.click(screen.getByText('Move to archive'))
    ).not.toThrow();
  });

  it('renders a disabled item but never invokes its handler on click', () => {
    const onArchive = vi.fn();
    const disabledMenu: TopBarMenuItemConfig[] = [
      {
        id: 'archive',
        label: 'Move to archive',
        icon: 'archive',
        disabled: true,
      },
    ];
    render(
      <ResourceTopBarActions
        menu={disabledMenu}
        handlers={{ archive: onArchive }}
      />
    );
    openMenu();

    expect(screen.getByText('Move to archive')).toBeDefined();
    fireEvent.click(screen.getByText('Move to archive'));

    expect(onArchive).not.toHaveBeenCalled();
  });

  // ADR-024's resolved product decision #1: Page.delete() is
  // confirmation-free — no deleteConfirmationMessage means 'delete' (and
  // 'archive') fire directly, exactly like every other menu item. This is
  // the note case, and the empty-folder case.
  describe('delete/archive with no confirmation message (notes; an empty folder)', () => {
    it('delete fires directly with no confirmation dialog when deleteConfirmationMessage is absent', () => {
      const onDelete = vi.fn();
      render(
        <ResourceTopBarActions
          menu={menuWithDelete}
          handlers={{ delete: onDelete }}
        />
      );
      openMenu();

      fireEvent.click(screen.getByText('Delete'));

      expect(onDelete).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('archive fires directly with no confirmation dialog when archiveConfirmationMessage is absent', () => {
      const onArchive = vi.fn();
      render(
        <ResourceTopBarActions menu={menu} handlers={{ archive: onArchive }} />
      );
      openMenu();

      fireEvent.click(screen.getByText('Move to archive'));

      expect(onArchive).toHaveBeenCalledTimes(1);
    });
  });

  // The non-empty-folder case: both delete and archive are gated behind
  // the same Confirmation/Dialog surface, with the same
  // request→confirm/cancel shape.
  describe('delete with a confirmation message (a non-empty folder)', () => {
    it('selecting Delete closes the menu and opens a confirmation dialog instead of firing immediately', () => {
      const onDelete = vi.fn();
      render(
        <ResourceTopBarActions
          menu={menuWithDelete}
          handlers={{ delete: onDelete }}
          deleteConfirmationMessage={DELETE_MESSAGE}
        />
      );
      openMenu();

      expect(screen.getByText('Delete')).toBeDefined();
      fireEvent.click(screen.getByText('Delete'));

      expect(screen.queryByRole('menu')).toBeNull();
      expect(screen.getByText('Delete permanently?')).toBeDefined();
      expect(screen.getByText(DELETE_MESSAGE)).toBeDefined();
      expect(onDelete).not.toHaveBeenCalled();
    });

    it('Cancel closes the confirmation dialog without invoking delete', () => {
      const onDelete = vi.fn();
      openDeleteConfirmation(onDelete);

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(screen.queryByText('Delete permanently?')).toBeNull();
      expect(onDelete).not.toHaveBeenCalled();
    });

    it('Confirm invokes the real delete handler and closes the dialog (fixes the previous stub)', () => {
      const onDelete = vi.fn();
      openDeleteConfirmation(onDelete);

      const confirmButtons = screen.getAllByRole('button', { name: 'Delete' });
      fireEvent.click(confirmButtons[confirmButtons.length - 1]!);

      expect(onDelete).toHaveBeenCalledTimes(1);
      expect(screen.queryByText('Delete permanently?')).toBeNull();
    });

    it('does not open confirmation for Delete when the item is disabled', () => {
      const disabledDeleteMenu: TopBarMenuItemConfig[] = [
        { id: 'delete', label: 'Delete', icon: 'trash', disabled: true },
      ];
      render(
        <ResourceTopBarActions
          menu={disabledDeleteMenu}
          deleteConfirmationMessage={DELETE_MESSAGE}
        />
      );
      openMenu();

      fireEvent.click(screen.getByText('Delete'));

      expect(screen.queryByText('Delete permanently?')).toBeNull();
    });

    it('opens deliberate confirmations neutrally from the keyboard, declares Delete, and never deletes on the opening key', () => {
      const onDelete = vi.fn();
      render(
        <ResourceTopBarActions
          menu={menuWithDelete}
          handlers={{ delete: onDelete }}
          deleteConfirmationMessage={DELETE_MESSAGE}
        />
      );
      const trigger = document.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
      expect(trigger).not.toBeNull();
      trigger.focus();
      fireEvent.keyDown(trigger, { key: 'Enter' });
      // jsdom does not synthesize a native button click from keydown.
      fireEvent.click(trigger);
      const menu = screen.getByRole('menu');
      fireEvent.keyDown(menu, { key: 'End' });
      fireEvent.keyDown(menu, { key: 'Enter' });
      expect(screen.queryByRole('menu')).toBeNull();
      const confirm = screen.getByRole('button', { name: 'Delete' });
      const surface = screen.getByRole('dialog');
      expect(document.activeElement).toBe(surface);
      expect(confirm).toHaveAttribute('data-overlay-default-action', '');
      expect(onDelete).not.toHaveBeenCalled();
      fireEvent.keyDown(surface, { key: 'Tab' });
      expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
      fireEvent.keyDown(screen.getByRole('button', { name: 'Cancel' }), { key: 'Escape' });
      expect(screen.queryByText('Delete permanently?')).toBeNull();
      expect(onDelete).not.toHaveBeenCalled();
    });

    it('Escape closes the confirmation dialog', () => {
      openDeleteConfirmation();

      fireEvent.keyDown(document, { key: 'Escape' });

      expect(screen.queryByText('Delete permanently?')).toBeNull();
    });

    it('outside click closes the confirmation dialog', () => {
      openDeleteConfirmation();

      const backdrop = document.querySelector('.overlay__backdrop');
      if (!backdrop) {
        throw new Error(
          'expected a backdrop element for outside-click handling'
        );
      }
      fireEvent.click(backdrop);

      expect(screen.queryByText('Delete permanently?')).toBeNull();
    });
  });

  describe('archive with a confirmation message (a non-empty folder)', () => {
    it('selecting Archive opens a confirmation dialog instead of firing immediately, and Confirm invokes it', () => {
      const onArchive = vi.fn();
      render(
        <ResourceTopBarActions
          menu={menu}
          handlers={{ archive: onArchive }}
          archiveConfirmationMessage={ARCHIVE_MESSAGE}
        />
      );
      openMenu();
      fireEvent.click(screen.getByText('Move to archive'));

      expect(onArchive).not.toHaveBeenCalled();
      expect(screen.getByText('Move this folder to archive?')).toBeDefined();
      expect(screen.getByText(ARCHIVE_MESSAGE)).toBeDefined();

      const confirmButtons = screen.getAllByRole('button', {
        name: 'Move to archive',
      });
      fireEvent.click(confirmButtons[confirmButtons.length - 1]!);

      expect(onArchive).toHaveBeenCalledTimes(1);
      expect(screen.queryByText('Move this folder to archive?')).toBeNull();
    });

    it('Cancel closes the confirmation dialog without invoking archive', () => {
      const onArchive = vi.fn();
      render(
        <ResourceTopBarActions
          menu={menu}
          handlers={{ archive: onArchive }}
          archiveConfirmationMessage={ARCHIVE_MESSAGE}
        />
      );
      openMenu();
      fireEvent.click(screen.getByText('Move to archive'));

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(onArchive).not.toHaveBeenCalled();
      expect(screen.queryByText('Move this folder to archive?')).toBeNull();
    });
  });

  // Delete and archive each get their own pending confirmation
  // independently — selecting one, cancelling, then selecting the other
  // must show the right copy, not stale state from the first.
  it('switching from a cancelled Delete confirmation to Archive shows the correct copy', () => {
    const onArchive = vi.fn();
    const onDelete = vi.fn();
    render(
      <ResourceTopBarActions
        menu={menuWithDelete}
        handlers={{ archive: onArchive, delete: onDelete }}
        archiveConfirmationMessage={ARCHIVE_MESSAGE}
        deleteConfirmationMessage={DELETE_MESSAGE}
      />
    );
    openMenu();
    fireEvent.click(screen.getByText('Delete'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    openMenu();
    fireEvent.click(screen.getByText('Move to archive'));

    expect(screen.getByText('Move this folder to archive?')).toBeDefined();
    expect(screen.queryByText('Delete permanently?')).toBeNull();
  });

  describe('favorite toggle', () => {
    it('renders "Add to favorites" and calls onToggleFavorite when isFavorite is false', () => {
      const onToggleFavorite = vi.fn();
      render(
        <ResourceTopBarActions
          menu={menu}
          isFavorite={false}
          onToggleFavorite={onToggleFavorite}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'Add to favorites' }));

      expect(onToggleFavorite).toHaveBeenCalledTimes(1);
    });

    it('renders "Remove from favorites" and calls onToggleFavorite when isFavorite is true', () => {
      const onToggleFavorite = vi.fn();
      render(
        <ResourceTopBarActions
          menu={menu}
          isFavorite={true}
          onToggleFavorite={onToggleFavorite}
        />
      );

      fireEvent.click(
        screen.getByRole('button', { name: 'Remove from favorites' })
      );

      expect(onToggleFavorite).toHaveBeenCalledTimes(1);
    });

    it('omits the favorite button entirely when onToggleFavorite is absent (e.g. a Daily Note, a draft)', () => {
      render(<ResourceTopBarActions menu={menu} />);

      expect(
        screen.queryByRole('button', { name: 'Add to favorites' })
      ).toBeNull();
      expect(
        screen.queryByRole('button', { name: 'Remove from favorites' })
      ).toBeNull();
    });

    it("selecting the overflow menu's toggle-favorite item calls the same onToggleFavorite handler", () => {
      const onToggleFavorite = vi.fn();
      const menuWithFavorite: TopBarMenuItemConfig[] = [
        ...menu,
        {
          id: 'toggle-favorite',
          label: 'Add to favorites',
          icon: 'favouriteOutline',
        },
      ];
      render(
        <ResourceTopBarActions
          menu={menuWithFavorite}
          handlers={{ 'toggle-favorite': onToggleFavorite }}
        />
      );
      openMenu();

      fireEvent.click(screen.getByText('Add to favorites'));

      expect(onToggleFavorite).toHaveBeenCalledTimes(1);
    });
  });

  describe('move-to', () => {
    const menuWithMove: TopBarMenuItemConfig[] = [
      ...menu,
      { id: 'move-to', label: 'Move to…', icon: 'arrowDownRight' },
    ];

    it('selecting Move to… opens the destination picker instead of invoking a handler', () => {
      const onMove = vi.fn();
      render(
        <ResourceTopBarActions
          menu={menuWithMove}
          moveDestinations={[
            { id: 'folder-1', title: 'Projects', level: 0, parentId: null },
          ]}
          onMove={onMove}
        />
      );
      openMenu();

      fireEvent.click(screen.getByText('Move to…'));

      expect(screen.queryByRole('menu')).toBeNull();
      expect(screen.getByText('Projects')).toBeDefined();
      expect(onMove).not.toHaveBeenCalled();
    });

    it('selecting a destination folder invokes onMove with its id and closes the picker', () => {
      const onMove = vi.fn();
      render(
        <ResourceTopBarActions
          menu={menuWithMove}
          moveDestinations={[
            { id: 'folder-1', title: 'Projects', level: 0, parentId: null },
          ]}
          onMove={onMove}
        />
      );
      openMenu();
      fireEvent.click(screen.getByText('Move to…'));

      fireEvent.click(screen.getByText('Projects'));

      expect(onMove).toHaveBeenCalledWith('folder-1');
      expect(screen.queryByText('Projects')).toBeNull();
    });

    it('renders no root affordance of any kind — only real folders', () => {
      const onMove = vi.fn();
      render(
        <ResourceTopBarActions
          menu={menuWithMove}
          moveDestinations={[
            { id: 'folder-1', title: 'Projects', level: 0, parentId: null },
          ]}
          onMove={onMove}
        />
      );
      openMenu();
      fireEvent.click(screen.getByText('Move to…'));

      expect(screen.queryByText('Vault root')).toBeNull();
      expect(screen.queryByText('Move to vault root')).toBeNull();
      expect(screen.queryByText('Root')).toBeNull();
      expect(screen.getByText('Projects')).toBeDefined();
    });

    it('renders no picker at all when moveDestinations is absent — falls through to a plain handler', () => {
      const onMoveHandler = vi.fn();
      render(
        <ResourceTopBarActions
          menu={menuWithMove}
          handlers={{ 'move-to': onMoveHandler }}
        />
      );
      openMenu();

      fireEvent.click(screen.getByText('Move to…'));

      expect(onMoveHandler).toHaveBeenCalledTimes(1);
    });

    it('does not open the picker for a disabled Move to… item', () => {
      const disabledMoveMenu: TopBarMenuItemConfig[] = [
        {
          id: 'move-to',
          label: 'Move to…',
          icon: 'arrowDownRight',
          disabled: true,
        },
      ];
      render(
        <ResourceTopBarActions
          menu={disabledMoveMenu}
          moveDestinations={[
            { id: 'folder-1', title: 'Projects', level: 0, parentId: null },
          ]}
        />
      );
      openMenu();

      fireEvent.click(screen.getByText('Move to…'));

      expect(screen.queryByText('Projects')).toBeNull();
    });
  });
});

describe('ResourceTopBarActions: the More actions trigger while its menu is open', () => {
  const trigger = () => document.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement;

  it('is not highlighted at rest', () => {
    render(<ResourceTopBarActions menu={menu} />);

    expect(trigger()).not.toHaveClass('button--active');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps the active (forced-hover) state while open — even as the pointer leaves it and moves onto the menu', () => {
    render(<ResourceTopBarActions menu={menu} />);

    fireEvent.click(trigger());
    expect(trigger()).toHaveClass('button--active');
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');

    fireEvent.mouseLeave(trigger());
    fireEvent.pointerLeave(trigger());
    fireEvent.mouseEnter(screen.getByText('Move to archive'));
    fireEvent.pointerEnter(screen.getByText('Add a description'));

    expect(trigger()).toHaveClass('button--active');
  });

  it('returns to the normal (hover-driven) state once the menu closes', () => {
    render(<ResourceTopBarActions menu={menu} />);
    fireEvent.click(trigger());
    expect(trigger()).toHaveClass('button--active');

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(trigger()).not.toHaveClass('button--active');
  });
});


describe('static note lock indicator', () => {
  it('appears only when locked, unlocks on click, and disappears immediately when unlocked', () => {
    const onToggleLock = vi.fn();
    const { rerender } = render(<ResourceTopBarActions menu={[]} isLocked={false} onToggleLock={onToggleLock} />);
    expect(screen.queryByRole('button', { name: 'Locked — unlock note' })).not.toBeInTheDocument();
    rerender(<ResourceTopBarActions menu={[]} isLocked onToggleLock={onToggleLock} />);
    const lockedButton = screen.getByRole('button', { name: 'Locked — unlock note' });
    expect(lockedButton).toHaveTextContent('Locked');
    expect(lockedButton).toHaveClass('button--filled', 'button--small', 'button--has-leading');
    expect(lockedButton).not.toHaveClass('button--icon');
    expect(lockedButton.tabIndex).toBe(0);
    expect(lockedButton).toHaveAttribute('title', 'Unlock note');
    expect(lockedButton.querySelector('svg')).not.toBeNull();
    fireEvent.click(lockedButton);
    expect(onToggleLock).toHaveBeenCalledTimes(1);
    rerender(<ResourceTopBarActions menu={[]} isLocked={false} onToggleLock={onToggleLock} />);
    expect(screen.queryByRole('button', { name: 'Locked — unlock note' })).not.toBeInTheDocument();
  });
});
