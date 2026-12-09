// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { EditorView } from '@codemirror/view';
import { history, undo, redo } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';

import { computeEmbedRemovalRange, exactMediaDeletionRanges, removeEmbed, removeEmbedAtWidget } from './embedRemovalRange';
import { markdownLanguageExtension } from '../markdownLanguage';
import { markBlockRange } from '../blockRangeSelection';

const IMAGE_MD = '![Mountain view](https://example.com/mountain.jpg)';

describe('computeEmbedRemovalRange', () => {
  it('deletes the embed plus one adjacent blank line, leaving a single blank line between the surrounding paragraphs', () => {
    const doc = `Some text\n\n${IMAGE_MD}\n\nMore text`;
    const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
    const nodeFrom = doc.indexOf(IMAGE_MD);

    const { from, to } = computeEmbedRemovalRange(state, { from: nodeFrom, to: nodeFrom + IMAGE_MD.length })!;
    const result = state.doc.toString().slice(0, from) + state.doc.toString().slice(to);

    expect(result).toBe('Some text\n\nMore text');
  });

  it('preserves surrounding content exactly (only the embed paragraph is removed)', () => {
    const doc = `Line one\nLine two\n\n${IMAGE_MD}\n\nLine three\nLine four`;
    const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
    const nodeFrom = doc.indexOf(IMAGE_MD);

    const { from, to } = computeEmbedRemovalRange(state, { from: nodeFrom, to: nodeFrom + IMAGE_MD.length })!;
    const result = state.doc.toString().slice(0, from) + state.doc.toString().slice(to);

    expect(result).toBe('Line one\nLine two\n\nLine three\nLine four');
  });

  it('falls back to the following blank line when there is no preceding one', () => {
    const doc = `${IMAGE_MD}\n\nMore text`;
    const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });

    const { from, to } = computeEmbedRemovalRange(state, { from: 0, to: IMAGE_MD.length })!;
    const result = state.doc.toString().slice(0, from) + state.doc.toString().slice(to);

    expect(result).toBe('More text');
  });

  it('deletes just its own line (plus trailing newline) when adjacent to real content on both sides', () => {
    const doc = `Before\n${IMAGE_MD}\nAfter`;
    const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
    const nodeFrom = doc.indexOf(IMAGE_MD);

    const { from, to } = computeEmbedRemovalRange(state, { from: nodeFrom, to: nodeFrom + IMAGE_MD.length })!;
    const result = state.doc.toString().slice(0, from) + state.doc.toString().slice(to);

    expect(result).toBe('Before\nAfter');
  });

  it('deletes everything when the embed is the only content in the document', () => {
    const state = EditorState.create({ doc: IMAGE_MD, extensions: [markdownLanguageExtension()] });

    const { from, to } = computeEmbedRemovalRange(state, { from: 0, to: IMAGE_MD.length })!;
    const result = state.doc.toString().slice(0, from) + state.doc.toString().slice(to);

    expect(result).toBe('');
  });

  it('handles the embed as the very first line with a following blank line and trailing content', () => {
    const doc = `${IMAGE_MD}\n\nAfter`;
    const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });

    const { from, to } = computeEmbedRemovalRange(state, { from: 0, to: IMAGE_MD.length })!;
    expect(from).toBe(0);
    const result = state.doc.toString().slice(0, from) + state.doc.toString().slice(to);
    expect(result).toBe('After');
  });

  it('handles the embed as the very last line with a preceding blank line', () => {
    const doc = `Before\n\n${IMAGE_MD}`;
    const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
    const nodeFrom = doc.indexOf(IMAGE_MD);

    const { from, to } = computeEmbedRemovalRange(state, { from: nodeFrom, to: nodeFrom + IMAGE_MD.length })!;
    expect(to).toBe(doc.length);
    const result = state.doc.toString().slice(0, from) + state.doc.toString().slice(to);
    expect(result).toBe('Before');
  });
});

describe('removeEmbed — shared document action', () => {
  it.each([IMAGE_MD, '![[photo.png]]', '![[document.pdf]]', '![[Note]]', '![[unknown.zip]]'])(
    'removes %s in one undoable edit without changing neighbouring paragraphs',
    (source) => {
      const doc = `Before\n\n${source}\n\nAfter`;
      const view = new EditorView({ state: EditorState.create({ doc, extensions: [history(), markdownLanguageExtension()] }) });
      try {
        removeEmbed(view, { from: doc.indexOf(source), to: doc.indexOf(source) + source.length });
        expect(view.state.doc.toString()).toBe('Before\n\nAfter');
        expect(undo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
      } finally {
        view.destroy();
      }
    }
  );
});

describe('non-destructive removal invariant', () => {
  it.each([IMAGE_MD, '![[Note]]', '![[photo.png]]', '![[document.pdf]]', '![[unknown.zip]]'])(
    'removes only %s from mixed source, preserving every neighbouring character, with undo/redo',
    source => {
      for (const [before, after] of [
        ['Leading text ', ' trailing text'],
        ['[[Link]] ', ' [[Other]]'],
        ['- [ ] Task ', ' more'],
        ['Before\nLeading ', ' trailing\nAfter'],
        ['', ' trailing'],
        ['Leading ', ''],
        ['**', '**'],
      ] as const) {
        const doc = before + source + after;
        const view = new EditorView({ state: EditorState.create({ doc, extensions: [history(), markdownLanguageExtension()] }) });
        try {
          removeEmbed(view, { from: before.length, to: before.length + source.length });
          expect(view.state.doc.toString()).toBe(before + after);
          expect(undo(view)).toBe(true);
          expect(view.state.doc.toString()).toBe(doc);
          expect(redo(view)).toBe(true);
          expect(view.state.doc.toString()).toBe(before + after);
        } finally { view.destroy(); }
      }
    },
  );

  it.each([
    { doc: 'Plain text', from: 0, to: 5 },
    { doc: '![[Note]] and prose', from: 0, to: 10 },
    { doc: '![[Note]]', from: 1, to: 9 },
    { doc: '`![[Note]]`', from: 1, to: 10 },
    { doc: '![[Note]]', from: -1, to: 9 },
    { doc: '![[Note]]', from: 0, to: 99 },
  ])('refuses invalid or stale source spans: %j', ({ doc, from, to }) => {
    const view = new EditorView({ state: EditorState.create({ doc, extensions: [history(), markdownLanguageExtension()] }) });
    try {
      expect(computeEmbedRemovalRange(view.state, { from, to })).toBeNull();
      removeEmbed(view, { from, to });
      expect(view.state.doc.toString()).toBe(doc);
      expect(undo(view)).toBe(false);
    } finally { view.destroy(); }
  });

  it('refuses removal from a read-only editor', () => {
    const doc = '![[Note]]';
    const view = new EditorView({ state: EditorState.create({ doc, extensions: [markdownLanguageExtension(), EditorState.readOnly.of(true)] }) });
    try {
      removeEmbed(view, { from: 0, to: doc.length });
      expect(view.state.doc.toString()).toBe(doc);
    } finally { view.destroy(); }
  });

  it('uses the live marked widget range, not a detached or foreign anchor', () => {
    const doc = 'Before ' + IMAGE_MD + ' After';
    const view = new EditorView({ state: EditorState.create({ doc, extensions: [markdownLanguageExtension()] }) });
    const widget = document.createElement('div');
    const button = document.createElement('button');
    widget.appendChild(button);
    markBlockRange(widget, view, 7, 7 + IMAGE_MD.length);
    try {
      removeEmbedAtWidget(view, button);
      expect(view.state.doc.toString()).toBe(doc);
      view.contentDOM.appendChild(widget);
      removeEmbedAtWidget(view, button);
      expect(view.state.doc.toString()).toBe('Before  After');
    } finally { view.destroy(); }
  });
});

describe('exact media selection deletion planning', () => {
  it.each(['\n\n', '\nkeep this\n'])('preserves the existing gap policy for %j', gap => {
    const first = '![[first]]', second = '![[second]]';
    const doc = first + gap + second;
    const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
    const members = [{ from: 0, to: first.length }, { from: first.length + gap.length, to: doc.length }];
    const ranges = exactMediaDeletionRanges(state, { from: 0, to: doc.length, members });
    expect(ranges).toEqual(gap.includes('keep') ? members : [{ from: 0, to: doc.length }]);
  });

  it('rejects empty, partial, overlapping and inconsistent selections', () => {
    const doc = '![[first]]';
    const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
    const whole = { from: 0, to: doc.length };
    expect(exactMediaDeletionRanges(state, { ...whole, members: [] })).toBeNull();
    expect(exactMediaDeletionRanges(state, { from: 1, to: doc.length })).toBeNull();
    expect(exactMediaDeletionRanges(state, { ...whole, members: [whole, whole] })).toBeNull();
    expect(exactMediaDeletionRanges(state, { ...whole, to: doc.length - 1, members: [whole] })).toBeNull();
  });

  it('returns only the exact media span within mixed Markdown', () => {
    const source = '![[first]]';
    const doc = 'Before ' + source + ' after';
    const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
    const range = { from: 7, to: 7 + source.length };
    expect(exactMediaDeletionRanges(state, range)).toEqual([range]);
  });
});
