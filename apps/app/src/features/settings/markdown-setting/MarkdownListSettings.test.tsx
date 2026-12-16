// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { readPreserveBulletStyle } from '@shared/preferences/preserveBulletStylePreference';
import { PreserveBulletStyleSetting } from './PreserveBulletStyleSetting';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('PreserveBulletStyleSetting', () => {
  const toggle = () => screen.getByRole('switch', { name: 'Preserve bullet style' });

  it('is labelled and described as specified, and on by default', () => {
    render(<PreserveBulletStyleSetting />);

    expect(screen.getByText('Preserve bullet style', { selector: '.settings-entry__title' })).toBeInTheDocument();
    expect(
      screen.getByText('Show the original Markdown bullet marker. Turn off to always display dots.')
    ).toBeInTheDocument();
    expect(toggle()).toBeChecked();
  });

  it('turning it off saves it; turning it on clears it', () => {
    render(<PreserveBulletStyleSetting />);

    fireEvent.click(toggle());
    expect(readPreserveBulletStyle()).toBe(false);
    expect(toggle()).not.toBeChecked();

    fireEvent.click(toggle());
    expect(readPreserveBulletStyle()).toBe(true);
    expect(localStorage.length).toBe(0);
  });
});
