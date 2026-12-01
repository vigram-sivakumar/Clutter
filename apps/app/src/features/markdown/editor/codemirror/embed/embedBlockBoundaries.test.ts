import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { markdownLanguageExtension } from '../markdownLanguage';
import { embedBlockBoundaryNormalization, normalizeEmbedInsertion } from './embedBlockBoundaries';

function state(doc = '') {
  return EditorState.create({ doc, extensions: [markdownLanguageExtension(), embedBlockBoundaryNormalization()] });
}

describe('standalone embed boundaries', () => {
  it.each([
  [
    "[[text]] ![[Note]]",
    "[[text]]\n![[Note]]"
  ],
  [
    "Review ![[Roadmap]] before Monday.",
    "Review\n![[Roadmap]]\nbefore Monday."
  ],
  [
    "![[One]] ![[Two]]",
    "![[One]]\n![[Two]]"
  ],
  [
    "![[One]]![[Two]]",
    "![[One]]\n![[Two]]"
  ],
  [
    "a ![[One]] b ![[Two]] c",
    "a\n![[One]]\nb\n![[Two]]\nc"
  ],
  [
    "[[One]] and [[Two]]",
    "[[One]] and [[Two]]"
  ],
  [
    "![alt](https://example.com/image.png) text",
    "![alt](https://example.com/image.png) text"
  ],
  [
    "![[Note]]\n![[Other]]",
    "![[Note]]\n![[Other]]"
  ]
])('separates ordinary prose: %s', (input, expected) => {
    for (const userEvent of ['input.type', 'input.paste']) {
      const tr = state().update({ changes: { from: 0, insert: input }, userEvent });
      expect(tr.newDoc.toString()).toBe(expected);
    }
  });

  it.each([
  "- Item ![[Note]]",
  "> Quote ![[Note]]",
  "# Heading ![[Note]]",
  "**Bold ![[Note]] text**",
  "`![[Note]]`",
  "```\n![[Note]]\n```",
  "| Col |\n| --- |\n| text ![[Note]] |",
  "literal ![[]] text"
])('preserves protected or incomplete syntax: %s', input => {
    expect(state().update({ changes: { from: 0, insert: input }, userEvent: 'input.paste' }).newDoc.toString()).toBe(input);
  });

  it('does not rewrite legacy documents on load, cursor movement or external updates', () => {
    const input = '[[text]] ![[Note]]';
    expect(state(input).doc.toString()).toBe(input);
    expect(state(input).update({ selection: { anchor: 8 } }).newDoc.toString()).toBe(input);
    expect(state().update({ changes: { from: 0, insert: input } }).newDoc.toString()).toBe(input);
  });

  it('normalizes only the mixed line actually edited', () => {
    const tr = state('old ![[A]]\n\n[[text]] ![[B]]').update({
      changes: { from: 11, to: 11, insert: '' },
    });
    const doc = tr.newDoc.toString();
    const from = doc.indexOf('[[text]]') + 8;
    expect(tr.state.update({ changes: { from, insert: ' more' }, userEvent: 'input.type' }).newDoc.toString())
      .toBe('old ![[A]]\n\n[[text]] more\n![[B]]');
  });

  it('keeps the boundary when a text deletion tries to join an embed to prose', () => {
    const doc = '[[text]]\n![[Note]]';
    const tr = state(doc).update({ changes: { from: 8, to: 9 }, userEvent: 'delete.backward' });
    expect(tr.newDoc.toString()).toBe(doc);
  });

  it('keeps insertion and both boundary edits in one change set', () => {
    const s = state('before after');
    const insert = '![[Note]]';
    const result = normalizeEmbedInsertion(s, s.changes({ from: 7, insert }));
    expect(result.changes.apply(s.doc).toString()).toBe('before\n![[Note]]\nafter');
    expect(result.boundaries.mapPos(7, 1)).toBe(7);
    expect(result.boundaries.mapPos(7 + insert.length, -1)).toBe(7 + insert.length);
  });
});
