// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Controls } from './Controls';

// Overlay positioning observes elements via ResizeObserver, which jsdom lacks.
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

function renderControls() {
  const handlers = {
    onOpenSearch: vi.fn(),
    onNewNote: vi.fn(),
    onOpenDailyNote: vi.fn(),
    onNewTask: vi.fn(),
    onNewFolder: vi.fn(),
    onNewTag: vi.fn(),
    onNewTemplate: vi.fn(),
    onUpload: vi.fn(),
  };
  const view = render(<Controls {...handlers} />);

  return { ...view, ...handlers };
}

describe('Controls no longer renders navigation history (relocated to PageTopBar)', () => {
  it('renders no history-controls group — the arrows live in the topbar now', () => {
    const { container } = renderControls();

    expect(container.querySelector('.history-controls')).toBeNull();
  });

  it('leaves the Create button enabled, no longer gated on navigation history', () => {
    renderControls();
    expect(screen.getByRole('button', { name: 'Create' })).toBeEnabled();
  });
});

describe('Controls no longer renders the sidebar-toggle button (moved to SidebarToggle)', () => {
  it('renders no .sidebar-toggle — that control lives in AppLayout now', () => {
    const { container } = renderControls();

    expect(container.querySelector('.sidebar-toggle')).toBeNull();
  });
});

describe('Controls Search launcher', () => {
  it('renders Search before the single Create button and dispatches only Search', () => {
    const handlers = renderControls();
    const buttons = [...handlers.container.querySelectorAll('.controls button')];
    expect(buttons.map(button => button.getAttribute('aria-label'))).toEqual(['Search', 'Create']);
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(handlers.onOpenSearch).toHaveBeenCalledTimes(1);
    for (const handler of [handlers.onNewNote, handlers.onOpenDailyNote, handlers.onNewTask, handlers.onNewFolder, handlers.onNewTag, handlers.onNewTemplate, handlers.onUpload]) {
      expect(handler).not.toHaveBeenCalled();
    }
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});

describe('Controls creation launcher', () => {
  it('starts keyboard entry at Note and dispatches only the explicitly activated action', () => {
    const handlers = renderControls();
    const trigger = screen.getByRole('button', { name: 'Create' });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
    const menu = screen.getByRole('menu');
    expect(menu).toHaveFocus();
    expect(menu).toHaveAttribute('aria-activedescendant', screen.getByRole('menuitem', { name: 'Note' }).id);
    expect(handlers.onNewNote).not.toHaveBeenCalled();
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(handlers.onNewNote).toHaveBeenCalledTimes(1);
    expect(handlers.onNewFolder).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('uses the existing notePencil icon and no separate immediate-create button', () => {
    renderControls();
    const create = screen.getByRole('button', { name: 'Create' });
    expect(create.querySelector('[data-icon="notePencil"]')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'New note' })).toBeNull();
    expect(create).toHaveAttribute('title', 'Create');
    expect(create).toHaveAttribute('aria-expanded', 'false');
  });

  it('the Create button opens the menu without creating anything', () => {
    const handlers = renderControls();

    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create' })).toHaveClass('button--active');
    expect(screen.getByRole('button', { name: 'Create' })).toHaveAttribute('aria-expanded', 'true');
    for (const handler of [
      handlers.onNewNote,
      handlers.onOpenDailyNote,
      handlers.onNewTask,
      handlers.onNewFolder,
      handlers.onNewTag,
      handlers.onNewTemplate,
      handlers.onUpload,
    ]) {
      expect(handler).not.toHaveBeenCalled();
    }
  });

  it('lists the creation types in order under a Create new title, template after a divider', () => {
    renderControls();
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    expect(screen.getByText('Create new')).toBeInTheDocument();

    const items = screen
      .getAllByRole('menuitem')
      // The calendar-today icon draws the current day number as text — not part of the label.
      .map((item) => item.textContent?.replace(/^\d+/, ''));
    expect(items).toEqual(['Note', 'Today’s daily note', 'Task', 'Folder', 'Tag', 'Template', 'Upload']);
    expect(screen.getByRole('separator')).toBeInTheDocument();
  });

  it.each([
    ['Note', 'onNewNote'],
    ['Today’s daily note', 'onOpenDailyNote'],
    ['Task', 'onNewTask'],
    ['Folder', 'onNewFolder'],
    ['Tag', 'onNewTag'],
    ['Template', 'onNewTemplate'],
    ['Upload', 'onUpload'],
  ] as const)('choosing "%s" calls %s once and closes the menu', (label, handlerName) => {
    const handlers = renderControls();
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    fireEvent.click(screen.getByRole('menuitem', { name: new RegExp(`^${label}`) }));

    expect(handlers[handlerName]).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
