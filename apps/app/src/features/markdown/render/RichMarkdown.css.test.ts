import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../collection/components/note/preview/NotePageCanvas.css', import.meta.url), 'utf8');
const editorCss = readFileSync(new URL('../editor/MarkdownEditor.css', import.meta.url), 'utf8');
describe('rich preview style ownership', () => {
  it('keeps inline styles scoped to the card canvas and preserves shared tokens', () => {
    for (const [selector, token] of [
      ['rich-markdown-link', '--foreground-accent'],
      ['rich-markdown-link-title', '--underline-accent'],
      ['rich-markdown-wikilink', '--foreground-primary'],
      ['rich-markdown-tag', '--surface-accent-subtle'],
      ['rich-markdown-tag', '--foreground-accent'],
      ['rich-markdown-code', '--surface-layer'],
      ['rich-markdown-date', '--foreground-tertiary'],
    ]) {
      const rule = css.match(new RegExp('\\.note-page-canvas \\.' + selector + '\\s*\\{([^}]+)\\}'));
      expect(rule?.[1]).toContain(token);
    }
    const editorTag = editorCss.match(/\.cm-editor \.tok-tag\s*\{([^}]+)\}/)?.[1];
    expect(editorTag).toContain('background: var(--surface-accent-subtle);');
    expect(editorTag).toContain('color: var(--foreground-accent);');
    expect(css).not.toMatch(/(^|\n)s\s*\{/);
    expect(css).not.toContain('compact-markdown');
    expect(editorCss).not.toContain('compact-markdown');
  });
});
