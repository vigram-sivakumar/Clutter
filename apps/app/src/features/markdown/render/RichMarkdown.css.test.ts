import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../collection/components/note/preview/NotePageCanvas.css', import.meta.url), 'utf8');
const editorCss = readFileSync(new URL('../editor/MarkdownEditor.css', import.meta.url), 'utf8');
describe('rich preview style ownership', () => {
  it('keeps inline styles scoped to the card canvas and preserves shared tokens', () => {
    for (const [selector, token] of [
      ['rich-markdown-link', '--md-link-foreground'],
      ['rich-markdown-link-title', '--md-link-underline'],
      ['rich-markdown-wikilink', '--md-wiki-foreground'],
      ['rich-markdown-tag', '--md-tag-surface'],
      ['rich-markdown-code', '--md-inline-code-surface'],
      ['rich-markdown-date', '--md-date-foreground'],
    ]) {
      const rule = css.match(new RegExp('\\.note-page-canvas \\.' + selector + '\\s*\\{([^}]+)\\}'));
      expect(rule?.[1]).toContain(token);
    }
    expect(css).not.toMatch(/(^|\n)s\s*\{/);
    expect(css).not.toContain('compact-markdown');
    expect(editorCss).not.toContain('compact-markdown');
  });
});
