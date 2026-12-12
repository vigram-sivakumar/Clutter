import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ICON_SIZE } from '@shared/icon/iconDefaults';

describe('Checkbox optical focus geometry', () => {
  const css = readFileSync(join(__dirname, 'Checkbox.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const tokens = readFileSync(join(__dirname, '../../design-system/tokens.css'), 'utf8');
  const base = readFileSync(join(__dirname, '../../design-system/styles/base.css'), 'utf8');

  it('retains a transparent 20px button around the 16px glyph', () => {
    expect(tokens).toMatch(/--height-xs:\s*var\(--space-20\);/);
    expect(tokens).toMatch(/--space-20:\s*20px;/);
    expect(DEFAULT_ICON_SIZE).toBe(16);
    expect(tokens).toMatch(/--radius-md:\s*var\(--space-8\);/);
    expect(tokens).toMatch(/--space-8:\s*8px;/);
    expect(css).toMatch(/\.checkbox\s*\{[^}]*border-radius:\s*var\(--radius-md\);/);
    expect(css).toMatch(/\.checkbox\s*\{[^}]*height:\s*var\(--height-xs\);[^}]*background:\s*transparent;/);
  });

  it('overrides only the offset for both existing focus paths', () => {
    expect(base).toMatch(/button:focus-visible,\s*:where\(html\[data-overlay-input='keyboard'\] \.overlay\) button:focus\s*\{[^}]*outline:\s*2px solid var\(--border-accent\);[^}]*outline-offset:\s*2px;/);
    expect(css).toMatch(/\.checkbox:focus-visible,\s*:where\(html\[data-overlay-input='keyboard'\] \.overlay\) \.checkbox:focus\s*\{\s*outline-offset:\s*0;\s*\}/);
  });
});
