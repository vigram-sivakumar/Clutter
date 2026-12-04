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
  it('shows only the approved legal entries with sentence-case copy and opens the exact local software license', async () => {
    render(<Settings />);
    fireEvent.click(screen.getByText('About Clutter'));
    expect(screen.getByRole('heading', { name: 'About Clutter' })).toBeInTheDocument();
    const titles = Array.from(document.querySelectorAll('.settings-entry__title')).map((el) => el.textContent);
    expect(titles).toEqual(['Privacy policy', 'Software license']);
    expect(screen.getByText('How Clutter handles your information')).toBeInTheDocument();
    expect(screen.getByText('Free for personal and business use')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View privacy policy' })).toBeInTheDocument();

    const software = screen.getByRole('button', { name: 'View software license' });
    fireEvent.click(software);
    const dialog = screen.getByRole('dialog', { name: 'Software license' });
    expect(dialog).toHaveClass('confirmation');
    const field = within(dialog).getByRole('textbox', { name: 'Software license text' });
    expect(field).toHaveAttribute('readonly');
    const { default: exactLicense } = await import('../../../../../LICENSE?raw');
    expect(field).toHaveValue(exactLicense.replace(/\r\n?/g, '\n'));
    const close = within(dialog).getByRole('button', { name: 'Close' });
    expect(close).toHaveClass('round-icon-button');
    expect(close.closest('.license-reader__header')).not.toBeNull();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('heading', { name: 'About Clutter' })).toBeInTheDocument();

    fireEvent.click(software);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Software license' })).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('heading', { name: 'About Clutter' })).toBeInTheDocument();
  });
});
