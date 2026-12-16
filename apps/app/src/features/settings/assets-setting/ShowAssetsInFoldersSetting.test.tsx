// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readShowAssetsInFolders, writeShowAssetsInFolders } from '@shared/preferences/showAssetsInFoldersPreference';
import { Settings } from '../Settings';
import { SettingsSidebar } from '../settings-sidebar/SettingsSidebar';
import { ShowAssetsInFoldersSetting } from './ShowAssetsInFoldersSetting';

const KEY = 'clutter-show-assets-in-folders';
const toggle = () => screen.getByRole('switch', { name: 'Show assets in folders' });

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ShowAssetsInFoldersSetting', () => {
  it('shows the entry copy and a switch that is on by default, with nothing saved', () => {
    render(<ShowAssetsInFoldersSetting />);
    expect(screen.getByText('Show assets in folders', { selector: '.settings-entry__title' })).toBeInTheDocument();
    expect(screen.getByText('Show asset files alongside notes in regular folders in the sidebar')).toBeInTheDocument();
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(readShowAssetsInFolders()).toBe(true);
  });

  it('turning it off saves the choice; turning it on again clears the saved value', () => {
    render(<ShowAssetsInFoldersSetting />);
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute('aria-checked', 'false');
    expect(localStorage.getItem(KEY)).toBe('false');
    expect(readShowAssetsInFolders()).toBe(false);

    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('shows the saved choice on the next start, and follows a change made elsewhere', () => {
    writeShowAssetsInFolders(false);
    render(<ShowAssetsInFoldersSetting />);
    expect(toggle()).toHaveAttribute('aria-checked', 'false');
    act(() => writeShowAssetsInFolders(true));
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
  });

  it.each(['', 'true', 'off', '0', 'FALSE'])('treats an unrecognised saved value (%j) as the default, on', (value) => {
    localStorage.setItem(KEY, value);
    expect(readShowAssetsInFolders()).toBe(true);
  });

  it('is app-wide: it lives in the browser store, never in a Space or a note', () => {
    writeShowAssetsInFolders(false);
    expect(Object.keys(localStorage)).toEqual([KEY]);
  });
});

describe('Settings — Assets page', () => {
  it('is listed under Features after Daily notes, Tags and Tasks, with its own icon', () => {
    render(<SettingsSidebar selectedId="preferences" onSelect={() => {}} />);
    const order = Array.from(document.querySelectorAll('.entry')).map(
      (el) => el.querySelector('.entry__content')?.textContent ?? el.textContent
    );
    // Preserve the navigation order, including standalone Support Clutter and About.
    expect(order).toEqual(['General', 'Preferences', 'Features', 'Notes', 'Daily notes', 'Tags', 'Tasks', 'Assets', 'Templates', 'Editor', 'Layout', 'Markdown', 'Application', 'Support Clutter', 'About']);
    const row = screen.getByText('Assets').closest('.entry')!;
    expect(row.querySelector('.entry__leading svg')).not.toBeNull();
  });

  it('opens its own page with the sidebar preference and automatic recovery groups', () => {
    render(<Settings />);
    fireEvent.click(screen.getByText('Assets'));

    expect(screen.getByRole('heading', { name: 'Assets' })).toBeInTheDocument();
    const groups = document.querySelectorAll<HTMLElement>('.settings-group');
    expect(groups).toHaveLength(2);
    expect(groups[0]!.querySelector('.settings-group__title')).toBeNull();
    expect(groups[0]!.querySelector('.settings-group__header')).toBeNull();
    expect(groups[0]!.querySelectorAll('.settings-group__divider')).toHaveLength(0);
    expect(groups[0]!.querySelector('.settings-group__entries')?.children).toHaveLength(1);
    expect(within(groups[0]!).getByRole('switch', { name: 'Show assets in folders' })).toBeInTheDocument();
    expect(within(groups[1]!).getByText('Automatic recovery')).toBeInTheDocument();
    expect(groups[1]!.querySelectorAll('.settings-group__divider')).toHaveLength(1);
    expect(within(groups[1]!).getAllByRole('switch')).toEqual([
      within(groups[1]!).getByRole('switch', { name: 'Move assets found in regular folders to Assets' }),
      within(groups[1]!).getByRole('switch', { name: 'Move notes found in Assets to Inbox' }),
    ]);
  });

  it('is not on the other pages', () => {
    render(<Settings />);
    for (const page of ['Notes', 'Daily notes']) {
      fireEvent.click(screen.getByText(page));
      expect(screen.queryByRole('switch', { name: 'Show assets in folders' })).toBeNull();
    }
  });
});
