// @vitest-environment jsdom

import { useRef } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => false }));

import { ShortcutsProvider } from '@app/shortcuts/ShortcutsProvider';
import { useLayoutShortcuts } from './useLayoutShortcuts';

function Layout(props: Omit<Parameters<typeof useLayoutShortcuts>[0], 'regions'>) {
  const sidebar = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const { onRegionFocusCapture } = useLayoutShortcuts({ ...props, regions: { sidebar, page, pageIdentity: null } });
  return <div onFocusCapture={onRegionFocusCapture}>
    <div ref={sidebar}><button>Sidebar first</button><button>Sidebar last</button></div>
    <div ref={page}><button>Page chrome</button><div data-region-entry=""><button>Content first</button><input aria-label="Content field" /></div></div>
  </div>;
}

function setup(isSidebarVisible = true) {
  const navigation = { back: vi.fn(), forward: vi.fn() };
  const workspace = { setActiveSidebarTab: vi.fn() };
  const toggleSidebar = vi.fn();
  const openSearch = vi.fn();
  render(
    <ShortcutsProvider>
      <Layout navigation={navigation} workspace={workspace} isSidebarVisible={isSidebarVisible}
        toggleSidebar={toggleSidebar}
        openSearch={openSearch}
      />
    </ShortcutsProvider>
  );
  return { navigation, workspace, toggleSidebar, openSearch };
}

const press = (init: KeyboardEventInit & { code: string }) =>
  window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, metaKey: true, ...init }));

beforeEach(() => void vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel'));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('useLayoutShortcuts', () => {
  it('jumps straight to content and back to each region’s last valid focus without activation', () => {
    setup();
    const last = screen.getByRole('button', { name: 'Sidebar last' });
    const first = screen.getByRole('button', { name: 'Content first' });
    const field = screen.getByRole('textbox', { name: 'Content field' });
    act(() => last.focus());
    expect(fireEvent.keyDown(last, { code: 'F6', key: 'F6' })).toBe(false);
    expect(document.activeElement).toBe(first);
    act(() => field.focus());
    fireEvent.keyDown(field, { code: 'F6', key: 'F6', shiftKey: true });
    expect(document.activeElement).toBe(last);
    fireEvent.keyDown(last, { code: 'F6', key: 'F6' });
    expect(document.activeElement).toBe(field);
    (last as HTMLButtonElement).disabled = true;
    fireEvent.keyDown(field, { code: 'F6', key: 'F6' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Sidebar first' }));
  });

  it('skips a collapsed sidebar without moving within the only remaining region', () => {
    setup(false);
    const field = screen.getByRole('textbox', { name: 'Content field' });
    act(() => field.focus());
    fireEvent.keyDown(field, { code: 'F6', key: 'F6' });
    expect(document.activeElement).toBe(field);
  });

  it('⌘[ and ⌘] go back and forward through the navigation history, not the editor’s undo', () => {
    const { navigation } = setup();
    press({ code: 'BracketLeft' });
    expect(navigation.back).toHaveBeenCalledOnce();
    expect(navigation.forward).not.toHaveBeenCalled();
    press({ code: 'BracketRight' });
    expect(navigation.forward).toHaveBeenCalledOnce();
  });

  it('⌘\\ toggles the sidebar', () => {
    const { toggleSidebar } = setup();
    press({ code: 'Backslash' });
    expect(toggleSidebar).toHaveBeenCalledOnce();
  });

  it('⌘1–⌘4 switch the sidebar tab and leave a visible sidebar alone', () => {
    const { workspace, toggleSidebar } = setup(true);
    press({ code: 'Digit1' });
    press({ code: 'Digit2' });
    press({ code: 'Digit3' });
    press({ code: 'Digit4' });
    expect(workspace.setActiveSidebarTab.mock.calls.map(([tab]) => tab)).toEqual([
      'notes',
      'daily-notes',
      'tasks',
      'tags',
    ]);
    expect(toggleSidebar).not.toHaveBeenCalled();
  });

  it('⌘K opens the Search overlay without switching tabs or showing the sidebar', () => {
    const { workspace, toggleSidebar, openSearch } = setup(false);
    press({ code: 'KeyK' });
    expect(openSearch).toHaveBeenCalledOnce();
    expect(workspace.setActiveSidebarTab).not.toHaveBeenCalled();
    expect(toggleSidebar).not.toHaveBeenCalled();
  });

  it('Ctrl+K opens the Search overlay on Windows and Linux', () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('Win32');
    const { openSearch } = setup();
    press({ code: 'KeyK', metaKey: false, ctrlKey: true });
    expect(openSearch).toHaveBeenCalledOnce();
  });

  it('shows a collapsed sidebar when a tab shortcut needs it', () => {
    const { workspace, toggleSidebar } = setup(false);
    press({ code: 'Digit3' });
    expect(workspace.setActiveSidebarTab).toHaveBeenCalledWith('tasks');
    expect(toggleSidebar).toHaveBeenCalledOnce();
  });
});
