import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ICON_STROKE_WIDTH } from './iconDefaults';

// CSS-source only (jsdom computes no layout), the same convention the other CSS tests use.
describe('AppIcon.css — a constant default stroke', () => {
  const css = readFileSync(join(__dirname, 'AppIcon.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('keeps the editor CSS icon token aligned with the shared renderer default', () => {
    const tokens = readFileSync(join(__dirname, '../../design-system/tokens.css'), 'utf8');
    expect(tokens.match(/--icon-stroke:\s*([\d.]+)px\s*;/)?.[1]).toBe(String(DEFAULT_ICON_STROKE_WIDTH));
    expect(DEFAULT_ICON_STROKE_WIDTH).toBe(1.1);
  });

  it('draws every shape of an icon without its own strokeWidth in screen pixels, so the line does not scale with the size', () => {
    expect(css).toMatch(/\.app-icon--fixed-stroke svg \*\s*\{[^}]*vector-effect:\s*non-scaling-stroke/);
  });
});

describe('standard icon wrapper token', () => {
  const src = join(__dirname, '../..');
  const site = join(src, '../../../docs/public-site/assets');
  function* sourceFiles(dir: string): Generator<string> {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) yield* sourceFiles(path);
      else if (/\.(css|ts|tsx|svg)$/.test(entry.name) && !/\.(test|spec)\.[^.]+$/.test(entry.name)) yield path;
    }
  }
  it('defines one 20px wrapper in app and site, without old size aliases', () => {
    for (const path of [join(src, 'design-system/tokens.css'), join(site, 'tokens.css')]) {
      const tokens = readFileSync(path, 'utf8');
      expect(tokens.match(/--icon-wrapper:\s*var\(--space-20\);/g)).toHaveLength(1);
      expect(tokens).toMatch(/--space-20:\s*20px;/);
    }
    const obsolete = [...sourceFiles(src), ...sourceFiles(site)]
      .filter(path => /--icon-wrapper-(?:sm|md)\b/.test(readFileSync(path, 'utf8')));
    expect(obsolete).toEqual([]);
  });
  it('uses the shared wrapper for icons, carets and default thumbnails', () => {
    const read = (path: string) => readFileSync(join(src, path), 'utf8');
    expect(read('shared/icon/AppIcon.css')).toContain('width: var(--icon-wrapper);');
    const caret = read('components/caret/Caret.css');
    expect(caret).toContain('width: var(--icon-wrapper);');
    expect(caret).toContain('height: var(--icon-wrapper);');
    const thumbnail = read('shared/thumbnail/AppThumbnail.css');
    expect(thumbnail).toContain('width: var(--thumbnail-size, var(--icon-wrapper));');
    expect(thumbnail).toContain('height: var(--thumbnail-size, var(--icon-wrapper));');
  });
});
