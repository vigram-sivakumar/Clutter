import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Stylesheets are not loaded in jsdom, so the rule is read from source (as Folder.css.test.ts does).
const css = readFileSync(resolve(process.cwd(), 'src/components/drag-ghost/DragGhost.css'), 'utf-8');

describe('DragGhost.css — no borders on the picture', () => {
  it('clears border colours, outlines and shadows on everything inside the ghost, keeping layout', () => {
    const rule = css.match(/\.drag-ghost > \*,\s*\.drag-ghost > \* \* \{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toMatch(/border-color:\s*transparent\s*!important/);
    expect(rule).toMatch(/outline:\s*none\s*!important/);
    expect(rule).toMatch(/box-shadow:\s*none\s*!important/);
    expect(rule).not.toMatch(/border:\s*none/); // transparent, not removed: the clone's size must not change
  });

  it('has one background: the ghost\'s own, with the clone\'s own surface made transparent (no second layer)', () => {
    const clone = css.match(/\.drag-ghost > \* \{([^}]*)\}/)?.[1] ?? '';
    expect(clone).toMatch(/background-color:\s*transparent\s*!important/);
    const own = css.match(/\.drag-ghost \{([^}]*)\}/)?.[1] ?? '';
    expect(own).toMatch(/background:\s*var\(--surface-tertiary\);/); // the one fill that stays
    expect(own).not.toContain('color-mix(');
  });

  it('matches a card ghost to its cached snapshot surface without changing row ghosts', () => {
    const card = css.match(/\.drag-ghost:has\(> \.collection-card\)\s*\{([^}]*)\}/)?.[1] ?? '';
    const own = css.match(/\.drag-ghost \{([^}]*)\}/)?.[1] ?? '';
    const clone = css.match(/\.drag-ghost > \* \{([^}]*)\}/)?.[1] ?? '';
    expect(card).toMatch(/background:\s*var\(--surface-raised\);/);
    expect(own).toMatch(/background:\s*var\(--surface-tertiary\);/);
    expect(clone).toMatch(/background-color:\s*transparent\s*!important/);
    expect(card).not.toMatch(/opacity:|box-shadow:|border:/);
  });

  it('fades the complete single- or multi-item snapshot once, without double opacity on pieces or badge', () => {
    const layer = css.match(/\.drag-snapshot \{([^}]*)\}/)?.[1] ?? '';
    expect(layer).toMatch(/(?:^|\n)\s*opacity:\s*var\(--opacity-medium\);/);
    for (const selector of ['drag-ghost', 'drag-ghost--piece', 'drag-snapshot__count']) {
      const rule = css.match(new RegExp('\\.' + selector + ' \\{([^}]*)\\}'))?.[1] ?? '';
      expect(rule).not.toMatch(/(?:^|\n)\s*opacity:/);
    }
    expect(css).not.toContain('--drag-ghost-background-opacity');
  });

  it('suppresses card hover tint in the drag clone', () => {
    expect(css).toMatch(/\.drag-ghost \.collection-card::after\s*\{[^}]*background:\s*transparent !important;/);
  });

  it('leaves the ghost\'s own elevation on `.drag-ghost` itself', () => {
    const own = css.match(/\.drag-ghost \{([^}]*)\}/)?.[1] ?? '';
    expect(own).toMatch(/box-shadow:\s*var\(--shadow-lg\)/);
    expect(own).not.toContain('var(--shadow-inner)');
  });

  it('hides a table row\'s divider (a pseudo-element background the border rule cannot reach)', () => {
    const rule = css.match(/\.drag-ghost \.collection-table-row::after \{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toMatch(/display:\s*none/);
  });

  it('draws the count badge above the lifted pieces, which are themselves at the overlay layer', () => {
    const piece = css.match(/\.drag-ghost \{([^}]*)\}/)?.[1] ?? '';
    expect(piece).toMatch(/z-index:\s*var\(--z-overlay\)/);
    const badge = css.match(/\.drag-snapshot__count \{([^}]*)\}/)?.[1] ?? '';
    expect(badge).toMatch(/z-index:\s*calc\(var\(--z-overlay\)\s*\+\s*1\)/);
  });
});
