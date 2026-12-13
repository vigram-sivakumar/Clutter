// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { IdentityImageContext } from '@shared/icon/IdentityImageContext';
import { Page } from './Page';

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}
beforeAll(() => { vi.stubGlobal('ResizeObserver', ResizeObserverMock); });
afterAll(() => { vi.unstubAllGlobals(); });
afterEach(cleanup);

const resolve = (reference: string) => reference === 'missing.png' ? null : 'asset://' + reference;
const image = () => document.querySelector<HTMLImageElement>('.page-header-controls__emoji .app-thumbnail__image');
const host = () => document.querySelector<HTMLElement>('.page-header-controls__emoji');
const cover = () => document.querySelector('.page__cover');
const headerMore = () => screen.queryAllByRole('button', { name: 'More actions' }).find((button) => button.classList.contains('page-header-controls__menu')) ?? null;
const openMore = () => {
  const button = headerMore();
  expect(button).not.toBeNull();
  fireEvent.click(button!);
};

function renderPage(overrides: Partial<Parameters<typeof Page>[0]> = {}) {
  const props = {
    title: 'Note', body: <div />, iconImage: 'first.png',
    onSelectEmoji: vi.fn(), onUploadIcon: vi.fn(), onRemoveEmoji: vi.fn(),
    ...overrides,
  };
  const content = (next: Partial<Parameters<typeof Page>[0]>) => (
    <IdentityImageContext.Provider value={resolve}><Page {...props} {...next} /></IdentityImageContext.Provider>
  );
  const result = render(content({}));
  return { ...result, props, update: (next: Partial<Parameters<typeof Page>[0]>) => result.rerender(content(next)) };
}

describe('page image identity — actual thumbnail readiness', () => {
  it('does not render a fallback or visible/focusable icon slot until the actual image loads', () => {
    renderPage({ coverImage: 'cover.png', coverLayout: 'above' });
    const pending = image()!;
    expect(pending).toHaveAttribute('src', 'asset://first.png');
    expect(pending).toHaveStyle({ visibility: 'hidden' });
    expect(host()).toHaveAttribute('hidden');
    expect(host()).not.toBeVisible();
    expect(host()?.querySelector('svg, .emoji-icon')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Change icon' })).toBeNull();
    expect(cover()).not.toHaveAttribute('data-emoji-overlap');

    fireEvent.load(pending);
    expect(image()).toBe(pending);
    expect(host()).not.toHaveAttribute('hidden');
    expect(screen.getByRole('button', { name: 'Change icon' })).toBeVisible();
    expect(cover()).toHaveAttribute('data-emoji-overlap', 'true');
    expect(cover()?.querySelector('.page__cover__menu')).not.toBeNull();
    expect(host()?.querySelector('svg, .emoji-icon')).toBeNull();
    expect(headerMore()).toBeNull();
  });

  it('collapses a failed image, preserves its metadata until explicit removal, and offers the recovery picker', () => {
    const { props } = renderPage({ coverImage: 'cover.png', coverLayout: 'above' });
    fireEvent.error(image()!);
    expect(host()).toBeNull();
    expect(image()).toBeNull();
    expect(cover()).not.toHaveAttribute('data-emoji-overlap');
    expect(props.onRemoveEmoji).not.toHaveBeenCalled();
    expect(props.onUploadIcon).not.toHaveBeenCalled();
    openMore();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Change icon' }));
    const remove = screen.getByRole('button', { name: 'Remove icon' });
    expect(remove).toBeEnabled();
    fireEvent.click(remove);
    expect(props.onRemoveEmoji).toHaveBeenCalledTimes(1);
  });

  it('handles missing references, retains a loaded icon during replacement and discards stale loads', () => {
    const { update } = renderPage({ iconImage: 'missing.png' });
    expect(host()).toBeNull();
    openMore();
    expect(screen.getByRole('menuitem', { name: 'Change icon' })).toBeInTheDocument();
    openMore();

    update({ iconImage: 'first.png' });
    const first = image()!;
    fireEvent.load(first);
    expect(host()).not.toHaveAttribute('hidden');

    update({ iconImage: 'second.png' });
    const second = host()!.querySelector<HTMLImageElement>('img[data-thumbnail-pending]')!;
    expect(host()).not.toHaveAttribute('hidden');
    expect(host()!.querySelector('img[data-thumbnail-retained]')).toBe(first);
    expect(second).not.toBe(first);
    fireEvent.load(first);
    expect(host()!.querySelector('img[data-thumbnail-pending]')).toBe(second);
    fireEvent.error(second);
    expect(image()).toBe(first);
    expect(host()).not.toHaveAttribute('hidden');

    update({ iconImage: 'missing.png' });
    expect(image()).toBe(first);
    update({ iconImage: undefined });
    expect(host()).toBeNull();
    update({ iconImage: 'first.png' });
    expect(host()).toHaveAttribute('hidden');
    fireEvent.load(image()!);
    expect(host()).not.toHaveAttribute('hidden');

    update({ iconImage: undefined, emoji: '🚀' });
    expect(host()).toHaveTextContent('🚀');
    expect(image()).toBeNull();
    update({ iconImage: undefined, emoji: undefined });
    expect(host()).toBeNull();
  });

  it('keeps the recovery picker usable if the image finishes loading while More actions is open', () => {
    const { props } = renderPage();
    openMore();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Change icon' }));
    fireEvent.load(image()!);
    const remove = screen.getByRole('button', { name: 'Remove icon' });
    expect(remove).toBeEnabled();
    fireEvent.click(remove);
    expect(props.onRemoveEmoji).toHaveBeenCalledTimes(1);
  });

  it('allows replacement through the existing picker when the reference cannot resolve', () => {
    const { props } = renderPage({ iconImage: 'missing.png', emoji: '🚀' });
    expect(host()).toBeNull();
    openMore();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Change icon' }));
    const firstEmoji = document.querySelector<HTMLButtonElement>('.emoji-tray__item')!;
    fireEvent.click(firstEmoji);
    expect(props.onSelectEmoji).toHaveBeenCalledTimes(1);
    expect(props.onRemoveEmoji).not.toHaveBeenCalled();
  });

  it('shows no fallback or editing affordance for an unavailable read-only image', () => {
    const { update } = renderPage({ onSelectEmoji: undefined, onUploadIcon: undefined, onRemoveEmoji: undefined });
    expect(host()).toHaveAttribute('hidden');
    fireEvent.error(image()!);
    expect(host()).toBeNull();
    expect(headerMore()).toBeNull();
    update({ iconImage: 'second.png' });
    fireEvent.load(image()!);
    expect(host()).toHaveClass('page-header-controls__emoji--static');
    expect(host()).not.toHaveAttribute('hidden');
    expect(screen.queryByRole('button', { name: 'Change icon' })).toBeNull();
  });
});
