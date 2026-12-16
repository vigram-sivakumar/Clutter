import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The page body's sizing contract: `.page__body` contains its content,
 * the editor-to-References gap comes from the body's `gap`, and the shared
 * scroller alone owns trailing clearance. Source-level, like
 * collectionScrollContract.test.ts: jsdom has no layout.
 */
const read = (path: string) =>
  readFileSync(join(__dirname, path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (css: string, selector: string) =>
  css.match(
    new RegExp(`${selector.replace(/[.]/g, '\\.')}\\s*\\{([^}]*)\\}`)
  )?.[1] ?? '';

describe('page body layout', () => {
  const pageCss = read('../Page.css');
  const body = rule(pageCss, '.page__body');

  it('grows to fill the viewport but never shrinks below its content', () => {
    expect(body).toMatch(/flex\s*:\s*1 0 auto/);
    expect(body).not.toMatch(/min-height/);
  });

  it('separates the editor and References with the body gap', () => {
    expect(body).toMatch(/gap\s*:\s*var\(--space-128\)/);
  });

  it('keeps the page-level scroll container unchanged', () => {
    const content = rule(pageCss, '.page__content');
    expect(content).toMatch(/overflow-y\s*:\s*auto/);
    expect(content).toMatch(/min-height\s*:\s*0/);
  });

  it('no longer pads the editor column for trailing space', () => {
    expect(
      rule(
        read('../../../../features/markdown/editor/MarkdownEditor.css'),
        '.markdown__editor'
      )
    ).not.toMatch(/padding-bottom/);
  });

  it('reserves 96px by default and extends note clearance only when content crosses the stop', () => {
    const content = rule(pageCss, '.page__content');
    expect(content).toContain('--page-scroll-threshold: var(--space-96)');
    expect(content).toContain('--page-scroll-clearance: var(--page-scroll-threshold)');
    expect(content).not.toMatch(/padding-bottom/);
    expect(pageCss).toMatch(/\.page__content\[data-page-scrollable\]\s*\{[^}]*--page-scroll-clearance:\s*calc\(25vh\s*\+\s*var\(--space-128\)\)/);
    const tail = rule(pageCss, '.page__content::after');
    expect(tail).toContain('flex: 0 0 max(0px, calc(max(var(--page-scroll-clearance), var(--page-scroll-threshold)) - var(--page-content-gap)))');
    expect(tail).toContain('pointer-events: none');
    expect(body).not.toMatch(/padding-bottom/);
    expect(read('Page.Body.css')).not.toMatch(/markdown__bottom-spacer/);
  });

  it('shares the same fade mask between page and sidebar without sharing their surface', () => {
    const pageFade = pageCss.match(/\.page__document:has\(> \.page__content\[data-page-scrollable\]\)::before\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(rule(pageCss, '.page__document::before')).toBe('');
    expect(pageFade).toContain("content: ''");
    expect(pageFade).toContain('height: var(--page-bottom-fade-height)');
    expect(pageFade).toContain('pointer-events: none');
    const sidebarFade = rule(read('../../sidebar/view/Sidebar.View.css'), '.view::before');
    expect(pageFade).toContain('background: var(--surface-primary)');
    expect(sidebarFade).toContain('background: var(--surface-secondary)');
    for (const fade of [pageFade, sidebarFade]) {
      expect(fade).toContain('-webkit-mask-image: var(--scroll-fade-mask)');
      expect(fade).toContain('mask-image: var(--scroll-fade-mask)');
    }
    expect(read('../../../../design-system/tokens.css')).toContain('--scroll-fade-mask: linear-gradient(');
  });

  it('is separate from the collection spacer', () => {
    expect(read('CollectionBody.css')).not.toMatch(/markdown__bottom-spacer/);
  });

  it('does not render a local spacer in either Markdown page branch', () => {
    const src = readFileSync(join(__dirname, '../PageHost.tsx'), 'utf8');
    expect(src).not.toContain('className="markdown__bottom-spacer"');
    expect(src).toContain('<PageReferences');
  });
});
