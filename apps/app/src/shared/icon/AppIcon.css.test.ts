import { readFileSync } from 'node:fs';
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
