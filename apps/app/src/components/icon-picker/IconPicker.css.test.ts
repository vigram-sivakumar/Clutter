import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('IconPicker footer presentation', () => {
  const css = readFileSync(join(__dirname, 'IconPicker.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('scopes compact label typography to the footer buttons', () => {
    expect(css).toMatch(/\.icon-picker__footer\s*>\s*\.button\s*\{[^}]*font-size:\s*var\(--text-ui-caption\);[^}]*line-height:\s*var\(--lh-ui-caption\);/);
  });
});
