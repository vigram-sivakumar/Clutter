// @vitest-environment jsdom

import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { renderMarkdownBlocks } from './renderMarkdownBlocks';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

function renderBlocks(markdown: string): HTMLElement {
  return render(<div>{renderMarkdownBlocks(markdown, {})}</div>).container.firstElementChild as HTMLElement;
}

describe('read-only rendering — Unicode content', () => {
  it('renders emoji-led text as prose and preserves emoji within native list items', () => {
    const prose = renderBlocks('🚀 Launch plan\n🎨 Design review');
    expect(prose.querySelector('ul')).toBeNull();
    expect(prose.querySelectorAll('p')).toHaveLength(1);
    expect(prose.textContent).toContain('🚀 Launch plan');
    expect(prose.textContent).toContain('🎨 Design review');
    const list = renderBlocks('- 🍎 Apple\n- 🍊 Orange');
    expect([...list.querySelectorAll('li')].map(item => item.textContent)).toEqual(['🍎 Apple', '🍊 Orange']);
  });
});

describe('read-only rendering — Preserve bullet style', () => {
  it('records each unordered item\'s source marker, so CSS can show it (or a dot)', () => {
    const root = renderBlocks('- dash\n\n+ plus\n\n* star');

    expect([...root.querySelectorAll('li')].map((li) => li.getAttribute('data-bullet-marker'))).toEqual(['-', '+', '*']);
  });

  it('numbered and task items use their own marker', () => {
    const root = renderBlocks('1. one\n\n- [ ] task');

    expect(root.querySelector('ol li')?.hasAttribute('data-bullet-marker')).toBe(false);
    // A task item is a bullet item in the tree; NotePageCanvas.css excludes `--task` from the glyph rule.
    expect(root.querySelector('li.markdown-blocks__list-item--task')).not.toBeNull();
  });

  it('never changes the text: the marker is an attribute, not content', () => {
    const root = renderBlocks('- dash');

    expect(root.querySelector('li')?.textContent).toBe('dash');
  });

  describe('CSS contract (NotePageCanvas.css)', () => {
    const css = readFileSync(
      resolve(__dirname, '../../collection/components/note/preview/NotePageCanvas.css'),
      'utf8'
    );

    it('start-aligns the preview quote, bullet and task glyphs while reserving the gutter', () => {
      expect(css).toMatch(/\.markdown-blocks__quote::before \{[^}]*inset-inline-start: 0;/);
      expect(css).toMatch(/\.markdown-blocks__list-item--task\)::before \{[^}]*inset-inline-start: calc\(-1 \* var\(--md-list-marker-width\)\);/);
      expect(css).toMatch(/\.markdown-blocks__list-item--task \{[^}]*margin-inline-start: calc\(-1 \* var\(--md-list-marker-width\)\);/);
      expect(css).toContain('margin-inline-end: calc(var(--md-list-marker-width) - var(--icon-md));');
    });

    it('shows the source marker only while the root is not in dot mode, for - and + only, never tasks', () => {
      expect(css).toContain(":root:not([data-markdown-bullet-style='dot'])");
      expect(css).toContain("[data-bullet-marker='-']::before");
      expect(css).toContain("[data-bullet-marker='+']::before");
      expect(css).not.toContain("[data-bullet-marker='*']");
      expect(css).toContain('content: attr(data-bullet-marker)');
      const block = css.slice(css.indexOf(":root:not([data-markdown-bullet-style='dot'])"));
      expect(block.slice(0, block.indexOf('}'))).toMatch(/:not\(\s*\.markdown-blocks__list-item--task\s*\)/);
    });
  });
});
