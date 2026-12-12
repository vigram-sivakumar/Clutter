// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsChoice } from './SettingsChoice';

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const options = [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }, { value: 'c', label: 'Gamma' }];
const trigger = () => screen.getByRole('button', { name: /^Example:/ });
function keyboardOpen() {
  trigger().focus();
  fireEvent.keyDown(trigger(), { key: 'Enter' });
  fireEvent.click(trigger());
  return screen.getByRole('menu');
}

describe('SettingsChoice keyboard entry', () => {
  it('prefers the current item on keyboard entry and changes the choice only on activation', () => {
    const change = vi.fn();
    render(<SettingsChoice title="Example" description="Example choice" choice="b" options={options} onChange={change} />);
    const menu = keyboardOpen();
    const beta = screen.getByRole('menuitem', { name: 'Beta' });
    const gamma = screen.getByRole('menuitem', { name: 'Gamma' });
    expect(menu).toHaveFocus();
    expect(menu).toHaveAttribute('aria-activedescendant', beta.id);
    expect(change).not.toHaveBeenCalled();
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(menu).toHaveAttribute('aria-activedescendant', gamma.id);
    expect(beta).toHaveAttribute('aria-current', 'true');
    expect(change).not.toHaveBeenCalled();
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(change).toHaveBeenCalledExactlyOnceWith('c');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  it('falls back to the first valid choice but does not select it on entry', () => {
    const change = vi.fn();
    render(<SettingsChoice title="Example" description="Example choice" choice="missing" options={options} onChange={change} />);
    const menu = keyboardOpen();
    expect(menu).toHaveAttribute('aria-activedescendant', screen.getByRole('menuitem', { name: 'Alpha' }).id);
    expect(change).not.toHaveBeenCalled();
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(change).not.toHaveBeenCalled();
    expect(trigger()).toHaveFocus();
  });

  it('leaves pointer entry neutral and retains the first-arrow behaviour', () => {
    const change = vi.fn();
    render(<SettingsChoice title="Example" description="Example choice" choice="b" options={options} onChange={change} />);
    fireEvent.pointerDown(trigger());
    fireEvent.click(trigger());
    const menu = screen.getByRole('menu');
    expect(menu).not.toHaveAttribute('aria-activedescendant');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(menu).toHaveAttribute('aria-activedescendant', screen.getByRole('menuitem', { name: 'Alpha' }).id);
    expect(change).not.toHaveBeenCalled();
  });
});
