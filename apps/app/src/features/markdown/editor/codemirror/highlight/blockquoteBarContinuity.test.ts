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
function mount(doc: string): EditorView {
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
  return view;
}

function sequence(doc: string): string {
  return [...mount(doc).contentDOM.children]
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
  });

  it('keeps both intentional EOF blank lines free of quote classes', () => {
    expect(sequence('> a\n\n')).toBe('QSLSL');
    expect(sequence('> a\n')).toBe('QSL');
  });
});

describe('quote bar: source-backed indentation', () => {
  const offsets = (view: EditorView) => [...view.contentDOM.querySelectorAll<HTMLElement>('.cm-quote-line, [data-quote-bridge]')]
    .map(el => el.style.getPropertyValue('--quote-bar-offset'));
  it.each(['- Parent', '7. Parent', '123. Parent', '- [ ] Parent'])('aligns both quote lines and their bridge with the existing list gutter: %s', parent => {
    const prefix = parent.startsWith('123.') ? '        ' : '    ';
    const view = mount(parent + '\n' + prefix + '> first\n' + prefix + '> second');
    const rows = [...view.contentDOM.querySelectorAll<HTMLElement>('.cm-quote-line')];
    expect(rows).toHaveLength(2);
    const expected = rows[0]!.style.getPropertyValue('--list-indent-px');
    expect(parseFloat(expected)).toBeGreaterThan(0);
    expect(offsets(view)).toEqual([expected, expected, expected]);
    expect(view.contentDOM.querySelectorAll('[data-quote-bridge]')).toHaveLength(1);
    expect(view.state.doc.toString()).toBe(parent + '\n' + prefix + '> first\n' + prefix + '> second');
  });

  it('moves and restores the bar and measured bridge through source changes without changing separator height', () => {
    const doc = '7. Parent\n> first\n> second';
    const view = mount(doc);
    expect(offsets(view)).toEqual(['0px', '0px', '0px']);
    const before = view.contentDOM.querySelector<HTMLElement>('[data-quote-bridge]')!.style.height;
    const edits = [2, 3].map(n => ({ from: view.state.doc.line(n).from, insert: '    ' }));
    view.dispatch({ changes: edits });
    ensureSyntaxTree(view.state, view.state.doc.length, 5000);
    view.dispatch({});
    const expected = view.contentDOM.querySelector<HTMLElement>('.cm-quote-line')!.style.getPropertyValue('--list-indent-px');
    expect(parseFloat(expected)).toBeGreaterThan(0);
    expect(offsets(view)).toEqual([expected, expected, expected]);
    expect(view.contentDOM.querySelector<HTMLElement>('[data-quote-bridge]')!.style.height).toBe(before);
    view.dispatch({ changes: [2, 3].map(n => ({ from: view.state.doc.line(n).from, to: view.state.doc.line(n).from + 4 })) });
    ensureSyntaxTree(view.state, view.state.doc.length, 5000);
    view.dispatch({});
    expect(offsets(view)).toEqual(['0px', '0px', '0px']);
    expect(view.state.doc.toString()).toBe(doc.replace(/^7\./, '1.'));
  });

  it('anchors a root indented quote and its lazy continuation to one source-backed bar column', () => {
    const view = mount('  > first\nlazy continuation');
    const measured = offsets(view);
    expect(measured).toHaveLength(3);
    expect(parseFloat(measured[0]!)).toBeGreaterThan(0);
    expect(measured).toEqual(Array(3).fill(measured[0]));
    const rows = [...view.contentDOM.querySelectorAll<HTMLElement>('.cm-quote-line')];
    expect(rows[1]!.getAttribute('data-quote-lazy')).toBe('true');
    expect(rows[1]!.style.getPropertyValue('--quote-lazy-consumed-px')).toBe('0px');
  });

  it.each(['- Parent', '7. Parent', '123. Parent', '- [ ] Parent'])('aligns an unmarked continuation to the parsed nested quote opening: %s', parent => {
    const prefix = parent.startsWith('123.') ? '        ' : '    ';
    const doc = parent + '\n' + prefix + '> first\nSecond line';
    const view = mount(doc);
    const rows = [...view.contentDOM.querySelectorAll<HTMLElement>('.cm-quote-line')];
    expect(rows).toHaveLength(2);
    const gutter = rows[0]!.style.getPropertyValue('--list-indent-px');
    expect(parseFloat(gutter)).toBeGreaterThan(0);
    expect(offsets(view)).toEqual([gutter, gutter, gutter]);
    expect(rows[0]!.hasAttribute('data-quote-lazy')).toBe(false);
    expect(rows[1]!.getAttribute('data-quote-lazy')).toBe('true');
    expect(rows[1]!.style.getPropertyValue('--quote-lazy-consumed-px')).toBe('0px');
    expect(rows[1]!.style.getPropertyValue('--quote-depth')).toBe('1');
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('does not reclassify ordinary unmarked list prose as quote continuation', () => {
    const view = mount('7. Parent\nordinary lazy prose');
    expect(view.contentDOM.querySelectorAll('[data-quote-lazy]')).toHaveLength(0);
    expect(view.contentDOM.querySelectorAll('.cm-quote-line')).toHaveLength(0);
  });

  it('does not bridge independent quotes across their reserved separator', () => {
    const view = mount('> first\n\n> second');
    expect(view.contentDOM.querySelectorAll('[data-quote-bridge]')).toHaveLength(0);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
  });
});

describe('quote bar: the CSS (MarkdownEditor.css)', () => {
  const css = readFileSync(resolve(__dirname, '../../MarkdownEditor.css'), 'utf8');
  const SPACER = '.cm-editor .cm-quote-line + .cm-block-separator[data-quote-bridge]:has(+ .cm-quote-line)';

  it('uses the opening-column gutter and marker slots on unmarked quote text', () => {
    const start = css.indexOf('.cm-editor .cm-quote-line[data-quote-lazy] {');
    expect(start).toBeGreaterThanOrEqual(0);
    const rule = css.slice(start, css.indexOf('}', start));
    expect(rule).toContain('var(--quote-bar-offset, 0px)');
    expect(rule).toContain('var(--quote-depth, 0)');
    expect(rule).toContain('var(--quote-lazy-consumed-px, 0px)');
    expect(rule).not.toContain('margin');
  });

  it('paints quote lines and only quote-owned separators without a generated child box', () => {
    const start = css.indexOf(`.cm-editor .cm-quote-line,\n${SPACER} {`);
    expect(start).toBeGreaterThanOrEqual(0);
    const rule = css.slice(start, css.indexOf('}', start));
    expect(rule).toContain('--quote-bar-width: var(--space-4);');
    expect(rule).toContain('background-position: var(--quote-bar-side) var(--quote-bar-offset, 0px) top 0;');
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
