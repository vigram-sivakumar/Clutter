// @vitest-environment jsdom

// CodeMirror reads the platform once, at load, to decide what `Mod` is.
vi.hoisted(() => {
  Object.defineProperty(window.navigator, 'platform', { value: 'MacIntel', configurable: true });
});

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ensureSyntaxTree } from '@codemirror/language';
import type { EditorView } from '@codemirror/view';

import { buildEditorExtensions, type BuildEditorExtensionsOptions } from '../buildEditorExtensions';
import { createEditorView } from '../createEditorView';

/**
 * The quote's vertical bar is painted in the line background (no generated layout box). Between two paragraphs of one quote
 * `blockSeparatorDecoration.ts` puts a block widget (`.cm-block-separator`) between the two `.cm-line` elements, so
 * the bar has to continue through it — and must not through anything else. CSS cannot be laid out in jsdom, so these
 * pin the two things the fix rests on: the DOM sequence the real editor produces, and the rules that read it. (The
 * rendered result was checked in headless Chrome against the real rules; see the entry in
 * `docs/decisions/editor-decision-log.md`.)
 */
const REQUIRED: Omit<BuildEditorExtensionsOptions, 'readOnly' | 'hostPageId'> = {
  resolveWikiLink: () => undefined,
  resolveEmbedImage: () => undefined,
  resolveEmbedPdf: () => undefined,
  onImageClick: () => undefined,
  onOpenImageMenu: () => undefined,
  onPdfEmbedClick: () => undefined,
  onOpenPdfMenu: () => undefined,
  resolveImageSrc: () => undefined,
  resolveTag: () => undefined,
  resolveDate: () => undefined,
};

const mounted: EditorView[] = [];
afterEach(() => {
  mounted.splice(0).forEach((view) => view.destroy());
  document.body.innerHTML = '';
});

/** `.cm-content`'s children as a string: Q = quote line, L = other line, S = separator widget. */
function sequence(doc: string): string {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const view = createEditorView({
    doc,
    parent,
    extensions: buildEditorExtensions({ ...REQUIRED, readOnly: false, hostPageId: 'test-page' }),
  });
  mounted.push(view);
  ensureSyntaxTree(view.state, doc.length, 5000);
  view.dispatch({});
  return [...view.contentDOM.children]
    .map((child) => (child.classList.contains('cm-block-separator') ? 'S' : child.classList.contains('cm-quote-line') ? 'Q' : 'L'))
    .join('');
}

describe('quote bar: the DOM sequence the rules read', () => {
  it('lines of one paragraph have a bridge separator, just like empty quote lines', () => {
    expect(sequence('> This is here\n> This is another line')).toBe('QSQ');
  });

  it('a new empty quoted line after text sits behind a separator, between two quote lines', () => {
    expect(sequence('> This is here\n> This is another line\n> ')).toBe('QSQSQ');
  });

  it('paragraphs of one quote, nested quotes and quoted lists all keep quote lines on both sides of a separator', () => {
    expect(sequence('> a\n>\n> b')).toBe('QSQSQ');
    expect(sequence('>> a\n>> b\n>> ')).toBe('QSQSQ');
    expect(sequence('> a\n> - x\n> ')).toBe('QSQSQ');
  });

  it('separate quotes have a single structural separator, not a visible blank line', () => {
    expect(sequence('> a\n\n> b')).toBe('QSQ');
    expect(sequence('" a\n\n" b')).toBe('QSQ');
  });

  it('after exiting a quote the blank line carries no quote class', () => {
    expect(sequence('> a\n\n')).toBe('QSL');
  });
});

describe('quote bar: the CSS (MarkdownEditor.css)', () => {
  const css = readFileSync(resolve(__dirname, '../../MarkdownEditor.css'), 'utf8');
  const SPACER = '.cm-editor .cm-quote-line + .cm-block-separator:not([data-structural-separator]):has(+ .cm-quote-line)';

  it('paints quote lines and only quote-owned separators without a generated child box', () => {
    const start = css.indexOf(`.cm-editor .cm-quote-line,\n${SPACER} {`);
    expect(start).toBeGreaterThanOrEqual(0);
    const rule = css.slice(start, css.indexOf('}', start));
    expect(rule).toContain('--quote-bar-width: var(--space-4);');
    expect(rule).not.toContain('--quote-bar-offset:');
    expect(rule).toContain('background-position: var(--quote-bar-side) top;');
    expect(rule).toContain('background-size: var(--quote-bar-width) 100%;');
    expect(rule).toContain('--quote-bar-cap: min(var(--radius-sm), calc(var(--quote-bar-width) / 2));');
    expect(rule).toContain('background-image:');
    expect(rule.match(/radial-gradient\(/g)).toHaveLength(2);
    // Preserve the paint contract regardless of formatter line breaks inside gradients.
    expect(rule).toMatch(/linear-gradient\(\s*to bottom,/);
    expect(rule).toMatch(/var\(--foreground-primary\)\s+var\(--quote-bar-top-cap\)\s+calc\(100% - var\(--quote-bar-bottom-cap\)\)/);
    expect(rule).toMatch(/circle calc\(var\(--quote-bar-width\) \/ 2\) at 50%\s+var\(--quote-bar-top-cap\)/);
    expect(rule).toMatch(/circle calc\(var\(--quote-bar-width\) \/ 2\) at 50%\s+calc\(100% - var\(--quote-bar-bottom-cap\)\)/);
    expect(rule).toContain('background-repeat: no-repeat');
    expect(rule).not.toMatch(/^\s*(?:position|padding|margin|content):/m);
    // Native first-letter regression: the quote line must not generate an
    // absolutely positioned child, even for joined or nested quote lines.
    expect(css).not.toMatch(/\.cm-quote-line(?:\[[^\]]*\])?::(?:before|after)/);
    expect(css).not.toMatch(/\.cm-block-separator(?:[^\n,{]*)::(?:before|after)/);
  });

  it('keeps the base line unrounded so its start-edge bar is not clipped on every physical row', () => {
    const line = /\.markdown__editor \.cm-line \{([^}]+)\}/.exec(css)?.[1];
    expect(line).toBeDefined();
    expect(line).toContain('padding-block: 0');
    expect(line).toContain('padding-inline: 0');
    expect(line).not.toMatch(/border-radius|border-(?:start|end|top|bottom)-[a-z-]*radius/);
    const code = /\.cm-editor \.cm-code-block-line \{([^}]+)\}/.exec(css)?.[1];
    expect(code).toBeDefined();
    expect(code).not.toMatch(/border-radius|border-(?:start|end|top|bottom)-[a-z-]*radius/);
    // The measured block painter owns the radius, not each code line.
    const fence = /\.cm-editor \.cm-fenced-code-bg::before \{([^}]+)\}/.exec(css)?.[1];
    expect(fence).toContain('border-radius: var(--md-block-radius)');
    const reveal = /\.cm-editor \.cm-reveal-line:not\(\.cm-quote-line\) \{([^}]+)\}/.exec(css)?.[1];
    expect(reveal).toContain('border-radius: var(--md-block-radius)');
  });

  it('squares the joined ends so the bar reads as one straight piece', () => {
    expect(css).toContain(`${SPACER} {\n  --quote-bar-top-cap: 0px;\n  --quote-bar-bottom-cap: 0px;\n}`);
    expect(css).toContain(
      ".cm-editor .cm-quote-line[data-quote-join~='prev'] {\n  --quote-bar-top-cap: 0px;\n}"
    );
    expect(css).toContain(
      ".cm-editor .cm-quote-line[data-quote-join~='next'] {\n  --quote-bar-bottom-cap: 0px;\n}"
    );
  });

  it('squares a line\'s own ends from its own attribute, never from a sibling selector (WebKit restyles a line only when it changes itself)', () => {
    expect(css).not.toContain('.cm-quote-line:has(+');
    expect(css).not.toMatch(/\.cm-quote-line \+ \.cm-quote-line\s*\{/);
    expect(css).not.toMatch(/\.cm-quote-line \+ \.cm-block-separator \+ \.cm-quote-line\s*\{/);
  });
});
