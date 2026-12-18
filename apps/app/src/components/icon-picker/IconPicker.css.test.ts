import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('IconPicker presentation', () => {
  const css = readFileSync(join(__dirname, 'IconPicker.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('insets the tab bar evenly and nests the control corners inside the picker', () => {
    expect(css).toMatch(/\.icon-picker\s*\{[^}]*--icon-picker-radius:\s*var\(--radius-xl\);[^}]*border-radius:\s*var\(--icon-picker-radius\);/);
    expect(css).not.toMatch(/\.icon-picker\s*\{[^}]*padding-top\s*:/);
    expect(css).toMatch(/\.icon-picker__tabs\s*\{[^}]*--icon-picker-tab-inset:\s*var\(--space-6\);[^}]*;\s*padding:\s*var\(--icon-picker-tab-inset\);/);
    expect(css).toMatch(/\.icon-picker__tabs \.tab,\s*\.icon-picker__tabs\s*>\s*\.button\s*\{[^}]*border-radius:\s*calc\(var\(--icon-picker-radius\)\s*-\s*var\(--icon-picker-tab-inset\)\);/);
    expect(css).toMatch(/\.icon-picker__tabs \.tabs--flat \.tab--active::before\s*\{[^}]*bottom:\s*calc\(-1\s*\*\s*\(var\(--icon-picker-tab-inset\)\s*\+\s*1\.5px\)\);/);
  });

  it('scopes compact label typography to the footer buttons', () => {
    expect(css).toMatch(/\.icon-picker__footer\s*>\s*\.button\s*\{[^}]*font-size:\s*var\(--text-ui-caption\);[^}]*line-height:\s*var\(--lh-ui-caption\);/);
  });
});
