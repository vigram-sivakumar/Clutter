import { describe, expect, it } from 'vitest';

import { iconRegistry } from './iconRegistry';
import { systemIconSvg } from './systemIconSvg';

describe('systemIconSvg', () => {
  it('draws the registry icon as svg markup, at AppIcon’s default size and stroke', () => {
    const markup = systemIconSvg('tray');

    expect(markup.startsWith('<svg')).toBe(true);
    expect(markup).toContain('width="16"');
    expect(markup).toContain('height="16"');
    expect(markup).toContain('stroke-width="1.1"');
    expect(markup).toContain('currentColor');
  });

  it('gives each icon its own markup, and the same markup every time', () => {
    expect(systemIconSvg('tray')).not.toBe(systemIconSvg('archive'));
    expect(systemIconSvg('folder')).toBe(systemIconSvg('folder'));
  });

  it('draws the shared refresh glyph using theme colour', () => {
    const markup = systemIconSvg('refresh');
    expect(markup).toContain('currentColor');
    expect(markup).toContain('stroke-linejoin="round"');
    expect(markup).not.toContain('#787878');
    expect(markup).not.toBe(systemIconSvg('restore'));
  });

  it('can draw every icon in the registry', () => {
    for (const icon of Object.keys(iconRegistry) as (keyof typeof iconRegistry)[]) {
      const markup = systemIconSvg(icon);
      expect(markup).toContain('<svg');
      expect(markup).toMatch(/^<svg\b[^>]*\bstroke-width="1\.1"/);
    }
  });
});
