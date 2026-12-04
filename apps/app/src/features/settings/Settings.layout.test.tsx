// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Settings } from './Settings';

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Settings → Editor → Layout', () => {
  it('holds Header separator, and Preferences does not', () => {
    render(<Settings />);
    expect(screen.queryByText('Header separator')).toBeNull();

    fireEvent.click(screen.getByText('Layout'));

    expect(screen.getByText('Header separator')).toBeInTheDocument();
  });

  it('puts Header separator style directly below Header separator', () => {
    render(<Settings />);
    fireEvent.click(screen.getByText('Layout'));

    const group = screen.getByText('Header separator', { selector: '.settings-entry__title' }).closest('.settings-group')!;
    const titles = Array.from(group.querySelectorAll('.settings-entry__title')).map((el) => el.textContent);
    expect(titles).toEqual(['Header separator', 'Header separator style']);
  });
});


describe('Settings → Clutter → Contact Us', () => {
  it('shows Discord and email support actions', () => {
    render(<Settings />);
    fireEvent.click(screen.getByText('Contact Us'));
    expect(screen.getByRole('heading', { name: 'Contact Us' })).toBeInTheDocument();
    expect(screen.getByText('Discord community')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Join Discord' })).toBeInTheDocument();
    expect(screen.getByText('Email us')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send email' })).toBeInTheDocument();
  });
});

describe('Settings → Clutter → Support Clutter', () => {
  it('shows the support page from the settings sidebar without opening payment services', () => {
    render(<Settings />);
    expect(screen.queryByRole('heading', { name: 'Support Clutter' })).toBeNull();

    fireEvent.click(screen.getByText('Support Clutter'));

    expect(screen.getByRole('heading', { name: 'Support Clutter' })).toBeInTheDocument();
    expect(screen.getByText('Free for everyone, always.')).toBeInTheDocument();
    expect(screen.getByText('$5')).toBeInTheDocument();
    expect(screen.getByText('$15')).toBeInTheDocument();
    expect(screen.getByText('$30')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Support' })).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: 'Support' }).every((button) => (button as HTMLButtonElement).disabled)).toBe(true);
    
    
    expect(screen.getByRole('button', { name: 'Set an amount' })).toBeDisabled();
    expect(screen.getByText('Free for everyone, always.')).toBeInTheDocument();
    expect(document.querySelectorAll('.support-page a')).toHaveLength(0);
  });
});

describe('Settings → Clutter → About Clutter', () => {
  it('opens the exact local software licence, closes it, then opens the third-party notices without leaving Settings', async () => {
    render(<Settings />);
    fireEvent.click(screen.getByText('About Clutter'));
    expect(screen.getByRole('heading', { name: 'About Clutter' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View policy' })).toBeInTheDocument();

    const software = screen.getByRole('button', { name: 'View software licence' });
    fireEvent.click(software);
    const dialog = screen.getByRole('dialog', { name: 'Software Licence' });
    const field = await within(dialog).findByRole('textbox', { name: 'Software Licence text' });
    expect(field).toHaveAttribute('readonly');
    const { default: exactLicence } = await import('../../../../../LICENSE?raw');
    expect(field).toHaveValue(exactLicence);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('heading', { name: 'About Clutter' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'View third-party licences' }));
    const noticesDialog = screen.getByRole('dialog', { name: 'Third-party Licences' });
    const noticesField = await within(noticesDialog).findByRole('textbox', { name: 'Third-party Licences text' });
    const { default: exactNotices } = await import('../../../src-tauri/THIRD-PARTY-NOTICES.txt?raw');
    expect(noticesField).toHaveAttribute('readonly');
    const expectedNotices = __SPARKLE_LICENSE__
      ? exactNotices + '\n\nSparkle\n\n' + __SPARKLE_LICENSE__
      : exactNotices;
    // The imported notice text retains upstream line endings. The HTML textarea
    // value API normalises CRLF and bare CR to LF, without changing any other text.
    const { default: bundledNotices } = await import('./about-page/thirdPartyNotices');
    expect(bundledNotices).toBe(expectedNotices);
    expect(noticesField).toHaveValue(expectedNotices.replace(/\r\n?/g, '\n'));
    fireEvent.click(within(noticesDialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('heading', { name: 'About Clutter' })).toBeInTheDocument();
  });
});
