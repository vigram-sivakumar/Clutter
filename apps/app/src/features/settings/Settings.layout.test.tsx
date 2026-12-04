// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Settings } from './Settings';
import { LEGAL_LINKS } from '@core/legalLinks';
import { version } from '../../../package.json';
import { ToastProvider } from '@components/toast/ToastProvider';

const openExternalUrl = vi.hoisted(() => vi.fn<(url: string) => Promise<void>>());
vi.mock('@shared/helpers/openExternalUrl', () => ({ openExternalUrl: (url: string) => openExternalUrl(url) }));

beforeEach(() => {
  localStorage.clear();
  openExternalUrl.mockReset().mockResolvedValue(undefined);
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


describe('Settings → About → Contact', () => {
  it('reuses the existing contact entries, descriptions and actions', () => {
    render(<Settings />);
    expect(screen.queryByText('Contact Us')).toBeNull();
    fireEvent.click(screen.getByText('About'));
    expect(screen.getByRole('heading', { name: 'About' })).toBeInTheDocument();
    const group = screen.getByText('Contact', { selector: '.settings-group__title' }).closest('.settings-group')!;
    const entries = within(group as HTMLElement);
    expect(entries.getByText('Discord community')).toBeInTheDocument();
    expect(entries.getByText('Join the Clutter community to ask questions, share feedback and follow announcements')).toBeInTheDocument();
    expect(entries.getByText('Email us')).toBeInTheDocument();
    expect(entries.getByText('For private questions, bug reports or help with installation')).toBeInTheDocument();
    expect(group.querySelectorAll('.settings-group__divider')).toHaveLength(1);
    for (const name of ['Join Discord', 'Send email']) {
      const button = entries.getByRole('button', { name });
      expect(button).toHaveClass('button--outline', 'button--large');
      expect(button).not.toHaveAttribute('style');
    }
    expect(entries.getByRole('button', { name: 'Join Discord' }).querySelector('[data-icon="discord"]')).not.toBeNull();
    fireEvent.click(entries.getByRole('button', { name: 'Join Discord' }));
    expect(openExternalUrl).toHaveBeenCalledWith('https://discord.gg/kbPgnmAet5');
    fireEvent.click(entries.getByRole('button', { name: 'Send email' }));
    expect(openExternalUrl).toHaveBeenCalledWith('https://mail.google.com/mail/?view=cm&fs=1&to=support.clutter%40gmail.com&su=Clutter%20Support');
    expect(screen.getByRole('heading', { name: 'About' })).toBeInTheDocument();
  });
});

describe('Settings → Support Clutter', () => {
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
    expect(screen.getByRole('button', { name: 'Set an amount' })).toHaveClass('button--outline', 'button--large');
    expect(screen.getAllByRole('button', { name: 'Support' }).every(button => button.classList.contains('button--large'))).toBe(true);
    expect(screen.getByText('Free for everyone, always.')).toBeInTheDocument();
    expect(document.querySelectorAll('.support-page a')).toHaveLength(0);
  });
});

describe('Settings → About', () => {
  it('shows the manifest version and all three public legal documents as hyperlinks', () => {
    render(<Settings />);
    fireEvent.click(screen.getByText('About'));
    expect(screen.getByRole('heading', { name: 'About' })).toBeInTheDocument();
    expect(screen.getByText(`Version ${version}`)).toBeInTheDocument();
    const identity = screen.getByText('Clutter', { selector: '.settings-entry__title' }).closest('.settings-entry')!;
    const logo = identity.querySelector('.settings-entry__leading .about-page__icon svg');
    expect(logo).toHaveAttribute('viewBox', '102 256 820 448');
    expect(logo?.querySelector('path')).not.toBeNull();
    expect(identity.querySelector('.settings-entry__description')).toHaveTextContent(`Version ${version}`);
    expect(document.querySelector('.about-page__identity')).toBeNull();
    expect(screen.queryByText('© 2026 Vigram Sivakumar')).toBeNull();
    const separator = document.querySelector('.about-page__divider')!;
    const legal = screen.getByText('Legal', { selector: '.settings-group__title' }).closest('.settings-group')!;
    const contact = screen.getByText('Contact', { selector: '.settings-group__title' }).closest('.settings-group')!;
    expect(separator.previousElementSibling).toBe(legal);
    expect(separator.nextElementSibling).toBe(contact);
    expect(document.querySelectorAll('.about-page__divider')).toHaveLength(1);
    const group = screen.getByText('Legal', { selector: '.settings-group__title' }).closest('.settings-group')!;
    const links = within(group as HTMLElement).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Software license', 'Privacy policy', 'Third-party licenses']);
    expect(links.map((link) => link.getAttribute('href'))).toEqual([LEGAL_LINKS.softwareLicense, LEGAL_LINKS.privacyPolicy, LEGAL_LINKS.thirdPartyLicenses]);
    expect(openExternalUrl).not.toHaveBeenCalled();
    links.forEach((link) => fireEvent.click(link));
    expect(openExternalUrl.mock.calls).toEqual([[LEGAL_LINKS.softwareLicense], [LEGAL_LINKS.privacyPolicy], [LEGAL_LINKS.thirdPartyLicenses]]);
    expect(screen.queryByRole('dialog', { name: 'Software license' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'About' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Check for updates' })).toBeNull();
  });

  it('offers the existing update callback only when the shell supplies it', () => {
    const check = vi.fn();
    const view = render(<Settings onCheckForUpdates={check} />);
    fireEvent.click(screen.getByText('About'));
    expect(check).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Check for updates' })).toHaveClass('button--outline', 'button--large');
    fireEvent.click(screen.getByRole('button', { name: 'Check for updates' }));
    expect(check).toHaveBeenCalledOnce();
    view.rerender(<Settings />);
    expect(screen.queryByRole('button', { name: 'Check for updates' })).toBeNull();
  });

  it('reports an external-link failure without leaving About', async () => {
    openExternalUrl.mockRejectedValueOnce(new Error('Could not open browser'));
    render(<ToastProvider><Settings /></ToastProvider>);
    fireEvent.click(screen.getByText('About'));
    fireEvent.click(screen.getByRole('link', { name: 'Software license' }));
    expect(await screen.findByText('Couldn’t open the link')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'About' })).toBeInTheDocument();
  });
});
