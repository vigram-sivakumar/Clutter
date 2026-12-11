import { describe, expect, it, vi } from 'vitest';
import { EditorState } from '@codemirror/state';
import { TaskExtractor } from '@core/vault/ingest/extractors/TaskExtractor';
import { isQuoteNodeName } from '@core/vault/ingest/grammar/quoteNodes';
import type { SyntaxNode } from '@lezer/common';
import * as languageSupport from '@codemirror/language';
import { markdownLanguageExtension } from '../markdownLanguage';
import { structuralBlockNormalization, normalizeStructuralInsertion, planStructuralNormalization } from '../blockOwnership/structuralNormalization';

// ESM namespace properties are immutable. Preserve the real language
// module and intercept only the budgeted query in the controlled test.
vi.mock('@codemirror/language', async importOriginal => {
  const actual = await importOriginal<typeof import('@codemirror/language')>();
  return { ...actual, ensureSyntaxTree: vi.fn(actual.ensureSyntaxTree) };
});

function state(doc = '') {
  return EditorState.create({ doc, extensions: [markdownLanguageExtension(), structuralBlockNormalization()] });
}

describe('standalone embed boundaries', () => {
  it.each([
  [
    "[[text]] ![[Note]]",
    "[[text]]\n![[Note]]"
  ],
  [
    "[[Backlog/Bugs#Heading 3]] ![[Backlog/Bugs#Heading 3]] This is here",
    "[[Backlog/Bugs#Heading 3]]\n![[Backlog/Bugs#Heading 3]]\nThis is here"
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
    "![alt](https://example.com/image.png)\ntext"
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
  "**Bold ![[Note]] text**",
  "`![[Note]]`",
  "```\n![[Note]]\n```",
  "| Col |\n| --- |\n| text ![[Note]] |",
  "literal ![[]] text"
])('preserves protected or incomplete syntax: %s', input => {
    expect(state().update({ changes: { from: 0, insert: input }, userEvent: 'input.paste' }).newDoc.toString()).toBe(input);
  });

  it.each([
    '- [x] Completed task',
    '- [ ] Open task',
    '- Bullet',
    '12. Ordered item',
    '- Outer\n  - Inner',
    'Paragraph\n- [x] Previous task',
  ])('normalizes flush-left lazy continuation after %s without adding blank lines', prefix => {
    const wiki = '[[Backlog/Bugs#Heading 3]]';
    for (const embed of ['![[Backlog/Bugs]]', '![[Backlog/Bugs#Heading 3]]', '![[photo.png]]', '![[file.pdf]]']) {
      const source = prefix + '\n' + wiki + ' ' + embed + ' More text';
      const expected = prefix + '\n' + wiki + '\n' + embed + '\nMore text';
      for (const userEvent of ['input.type', 'input.paste']) {
        expect(state().update({ changes: { from: 0, insert: source }, userEvent }).newDoc.toString()).toBe(expected);
      }
      // The reported native sequence also includes editing an already
      // complete mixed reference by adding a trailing separator.
      const at = source.indexOf(embed) + embed.length;
      expect(state(source).update({ changes: { from: at, insert: ' ' }, userEvent: 'input.type' }).newDoc.toString()).toBe(expected);
      expect(state(source).doc.toString()).toBe(source);
      expect(state(source).update({ selection: { anchor: at } }).newDoc.toString()).toBe(source);
    }
  });

  it.each([
    '- Item\n [[Link]] ![[Note]] text',
    '- [ ] Task\n**[[Link]] ![[Note]] text**',
    '- [ ] Task\n`![[Note]]` text',
  ])('preserves ambiguous indentation and protected inline context: %s', input => {
    for (const userEvent of ['input.type', 'input.paste']) {
      expect(state().update({ changes: { from: 0, insert: input }, userEvent }).newDoc.toString()).toBe(input);
    }
  });

  it.each([
    ['- [ ] Review ![[Note]] @2026-12-05', '- [ ] Review @2026-12-05\n![[Note]]'],
    ['- [x] Review ![[Note]] @completed:2026-12-02', '- [x] Review @completed:2026-12-02\n![[Note]]'],
    ['- [ ] ![[Note]]', '- [ ] Note\n![[Note]]'],
    ['- [ ] ![[Assets/photo.png]]', '- [ ] Assets/photo.png\n![[Assets/photo.png]]'],
    ['- Item ![[Note]] text', '- Item text\n![[Note]]'],
    ['12. Item ![[Note]] text', '12. Item text\n![[Note]]'],
    ['- Outer\n  - Inner ![[Note]] text', '- Outer\n  - Inner text\n  ![[Note]]'],
    ['- [x] Task\n  [[Link]] ![[Note]] text', '- [x] Task\n  [[Link]] text\n![[Note]]'],
    ['- [ ] Task\n    [[Link]] ![[Note]] text', '- [ ] Task\n    [[Link]] text\n![[Note]]'],
    ['12. Item\n    [[Link]] ![[Note]] text', '12. Item\n    [[Link]] text\n![[Note]]'],
    ['- Outer\n  - Inner\n  [[Link]] ![[Note]] text', '- Outer\n  - Inner\n  [[Link]] text\n![[Note]]'],
    ['# Heading ![[Note]] text', '# Heading text\n![[Note]]'],
    ['# ![[Note]] #', '# Note #\n![[Note]]'],
    ['- [ ] Task\n# Heading ![[Note]]', '- [ ] Task\n# Heading\n![[Note]]'],
    ['> Quote ![[Note]] text', '> Quote\n\n![[Note]]\n\n> text'],
    ['" Quote ![[Note]] text', '" Quote\n\n![[Note]]\n" text'],
    ['>> Quote ![[Note]] text', '>> Quote\n\n![[Note]]\n\n>> text'],
    ['> Quote\nLazy ![[Note]] text', '> Quote\n> Lazy\n\n![[Note]]\n\n> text'],
    ['> Quote ![[Note]]\nLazy', '> Quote\n\n![[Note]]\n\n> Lazy'],
    ['> - [ ] Task\n[[Link]] ![[Note]] text', '> - [ ] Task\n> [[Link]]\n\n![[Note]]\n\n> text'],
    ['- [ ] Review ![[One]] and ![[Two]] @2026-12-05', '- [ ] Review and @2026-12-05\n![[One]]\n![[Two]]'],
    ['- [ ] ![[One]] ![[Two]]', '- [ ] One, Two\n![[One]]\n![[Two]]'],
  ] as const)('normalises a structural line through the shared policy: %s', (input, expected) => {
    for (const userEvent of ['input.type', 'input.paste', 'input.drop']) {
      const tr = state().update({ changes: { from: 0, insert: input }, userEvent });
      expect(tr.newDoc.toString()).toBe(expected);
    }
    const s = state();
    const result = normalizeStructuralInsertion(s, s.changes({ from: 0, insert: input }));
    expect(result.changes.apply(s.doc).toString()).toBe(expected);
    const source = result.provisional.doc.toString();
    for (const raw of source.matchAll(/!\[\[[^\n]*?\]\]/g)) {
      const from = raw.index!;
      const mappedFrom = result.boundaries.mapPos(from, 1);
      const mappedTo = result.boundaries.mapPos(from + raw[0].length, -1);
      expect(expected.slice(mappedFrom, mappedTo)).toBe(raw[0]);
    }
  });

  it('uses the configured emoji list grammar and preserves its marker', () => {
    const s = EditorState.create({ doc: '', extensions: [markdownLanguageExtension({ emojiLists: true }), structuralBlockNormalization()] });
    expect(s.update({ changes: { from: 0, insert: '🍎 Item ![[Note]] text' }, userEvent: 'input.type' }).newDoc.toString())
      .toBe('🍎 Item text\n![[Note]]');
  });

  it('retains indexed task completion metadata and due time', () => {
    const source = '- [x] Review ![[Note]] @2026-12-05T14:30 @completed:2026-12-02';
    const after = state().update({ changes: { from: 0, insert: source }, userEvent: 'input.paste' }).newDoc.toString();
    expect(after).toBe('- [x] Review @2026-12-05T14:30 @completed:2026-12-02\n![[Note]]');
    const tasks = new TaskExtractor().extract(after);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ completed: true, dueDate: '2026-12-05', dueTime: '14:30', completedAt: '2026-12-02' });
    expect(new TaskExtractor().extract('- [ ] Note\n![[Note]]')[0]).toMatchObject({ text: 'Note', completed: false });
  });

  it('refuses to detach due metadata captured inside an embed reference', () => {
    const input = '- [ ] Review ![[Meeting @2026-12-05]]';
    expect(new TaskExtractor().extract(input)[0]?.dueDate).toBe('2026-12-05');
    expect(state().update({ changes: { from: 0, insert: input }, userEvent: 'input.paste' }).newDoc.toString()).toBe(input);
  });

  it('places the standard quote embed outside its parser-owned quote and retains quoted prose', () => {
    const tr = state().update({ changes: { from: 0, insert: '> Quote ![[Note]] text' }, userEvent: 'input.paste' });
    const tree = languageSupport.ensureSyntaxTree(tr.state, tr.newDoc.length, 100)!;
    for (const text of ['Quote', '![[Note]]', 'text']) {
      const from = tr.newDoc.toString().indexOf(text);
      let quoted = false;
      for (let node: SyntaxNode | null = tree.resolveInner(from + 1, 1); node; node = node.parent) {
        quoted ||= isQuoteNodeName(node.name);
      }
      expect(quoted).toBe(text !== '![[Note]]');
    }
  });

  it('keeps a Setext heading underline and a compound quoted list with later descendants protected', () => {
    for (const input of ['Heading ![[Note]]\n===', '> - Item ![[Note]]\n>   - Child', '- > Quote ![[Note]]\n  - Child']) {
      expect(state().update({ changes: { from: 0, insert: input }, userEvent: 'input.paste' }).newDoc.toString()).toBe(input);
    }
  });

  it('repairs a mixed heading embed when Space edits its trailing separator', () => {
    const wiki = '[[Backlog/Bugs#Heading 3]]';
    const embed = '![[Backlog/Bugs#Heading 3]]';
    const source = wiki + ' ' + embed + ' This is here';
    const at = wiki.length + 1 + embed.length;
    const tr = state(source).update({ changes: { from: at, insert: ' ' }, selection: { anchor: at + 1 }, userEvent: 'input.type' });
    expect(tr.newDoc.toString()).toBe(wiki + '\n' + embed + '\nThis is here');
  });

  it('does not abandon eligible boundaries when the incremental parser reaches its time budget', () => {
    const wiki = '[[Backlog/Bugs#Heading 3]]';
    const embed = '![[Backlog/Bugs#Heading 3]]';
    const input = wiki + ' ' + embed + ' This is here';
    const timeout = vi.mocked(languageSupport.ensureSyntaxTree);
    timeout.mockClear();
    timeout.mockReturnValue(null);
    try {
      expect(state().update({ changes: { from: 0, insert: input }, userEvent: 'input.type' }).newDoc.toString())
        .toBe(wiki + '\n' + embed + '\nThis is here');
      // Preserve full-document ancestry even on the fallback path.
      for (const protectedInput of ['- Item\n ' + input, '```\n' + input + '\n```', '**' + input + '**']) {
        expect(state().update({ changes: { from: 0, insert: protectedInput }, userEvent: 'input.paste' }).newDoc.toString()).toBe(protectedInput);
      }
      expect(timeout).toHaveBeenCalled();
    } finally {
      timeout.mockReset();
    }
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
    const result = normalizeStructuralInsertion(s, s.changes({ from: 7, insert }));
    expect(result.changes.apply(s.doc).toString()).toBe('before\n![[Note]]\nafter');
    expect(result.boundaries.mapPos(7, 1)).toBe(7);
    expect(result.boundaries.mapPos(7 + insert.length, -1)).toBe(7 + insert.length);
  });
});

describe('shared media source boundaries', () => {
  const media = ['![[Note]]', '![[photo.png]]', '![[file.pdf]]', '![[missing]]', '![alt](https://example.com/a.png)', '![](Assets/a.png)'];
  it.each(media)('moves a typed space after %s to a new source line', raw => {
    const before = state(raw).update({ selection: { anchor: raw.length } }).state;
    const tr = before.update({ changes: { from: raw.length, insert: ' ' },
      selection: { anchor: raw.length + 1 }, userEvent: 'input.type' });
    expect(tr.newDoc.toString()).toBe(raw + '\n');
    expect(tr.newSelection.main.head).toBe(raw.length + 1);
  });
  it.each(media)('separates prose on both sides of %s', raw => {
    const input = 'Before ' + raw + ' After';
    for (const event of ['input.type', 'input.paste', 'input.drop']) {
      expect(state().update({ changes: { from: 0, insert: input }, userEvent: event }).newDoc.toString())
        .toBe('Before\n' + raw + '\nAfter');
    }
  });
  it('separates adjacent mixed media without altering their source bytes', () => {
    const input = '![[Note]] ![alt](https://example.com/a.png) ![[file.pdf]]';
    expect(state().update({ changes: { from: 0, insert: input }, userEvent: 'input.paste' }).newDoc.toString())
      .toBe('![[Note]]\n![alt](https://example.com/a.png)\n![[file.pdf]]');
  });
  it.each(['![]()', '![alt]()', '`![alt](url)`', '**![alt](url)**', '| A |\n| --- |\n| ![alt](url) |', '```\n![alt](url)\n```'])(
    'preserves incomplete or protected image source: %s', raw => {
      const before = state(raw).update({ selection: { anchor: raw.length } }).state;
      expect(before.update({ changes: { from: raw.length, insert: ' ' },
        selection: { anchor: raw.length + 1 }, userEvent: 'input.type' }).newDoc.toString()).toBe(raw + ' ');
    });
});


describe('editable note import and formatting activation', () => {
  it('normalises all eligible mixed lines once and preserves literal code', () => {
    const source = 'Before ![[One]] After\n\n`![[Literal]]`\n\nMore ![[Two]] text';
    const before = state(source);
    const changes = planStructuralNormalization(before, null);
    const after = before.update({ changes, filter: false }).state;
    expect(after.doc.toString()).toBe('Before\n![[One]]\nAfter\n\n`![[Literal]]`\n\nMore\n![[Two]]\ntext');
    expect(planStructuralNormalization(after, null).empty).toBe(true);
  });

  it('does not normalise a read-only note', () => {
    const before = EditorState.create({ doc: 'Before ![[Note]] After', extensions: [markdownLanguageExtension(), EditorState.readOnly.of(true)] });
    expect(planStructuralNormalization(before, null).empty).toBe(true);
  });

  it('isolates a newly active embed when the literal delimiters are removed', () => {
    const source = 'Before `![[Note]]` After';
    const before = state(source);
    const opening = source.indexOf('`'), closing = source.lastIndexOf('`');
    const tr = before.update({ changes: [{ from: opening, to: opening + 1 }, { from: closing, to: closing + 1 }], userEvent: 'input.format' });
    expect(tr.newDoc.toString()).toBe('Before\n![[Note]]\nAfter');
  });
});
