import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('AppThumbnail presentation contract', () => {
  const css = readFileSync(join(__dirname, 'AppThumbnail.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('leaves native image hit testing to its enclosing control and hides an image during loading', () => {
    expect(css).toMatch(/\.app-thumbnail__image\s*\{[^}]*pointer-events:\s*none/);
    expect(css).toMatch(/\.app-thumbnail\[data-thumbnail-state='loading'\]\s*>\s*\.app-thumbnail__image:not\(\[data-thumbnail-retained\]\)\s*\{[^}]*visibility:\s*hidden/);
  });

  it('keeps all thumbnails free of decorative edges and shape filters', () => {
    expect(css).not.toMatch(/box-shadow\s*:|border\s*:|::after/);
    expect(css).not.toMatch(/drop-shadow\(|shape-outline/);
  });
});
