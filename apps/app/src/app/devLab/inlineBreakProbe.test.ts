// @vitest-environment jsdom
import { EditorState } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { history, undo, redo } from '@codemirror/commands';
import { describe, expect, it } from 'vitest';
import { markdownLanguageExtension } from '@features/markdown/editor/codemirror/markdownLanguage';
import { inlineBreakProbe, probeBreakRanges } from './inlineBreakProbe';

describe('development inline break probe (policy only, not native layout)', () => {
  it('recognises existing attribute-free inline tags without admitting protected syntax', () => {
    const doc = '- [ ] A<br>B<BR />C\n\nText <br/> end `<br>` <br class="x">\n\n# Heading<br>text';
    const state = EditorState.create({ doc, extensions: [markdownLanguageExtension(), inlineBreakProbe] });
    expect(probeBreakRanges(state).map(r => doc.slice(r.from, r.to))).toEqual(['<br>', '<BR />', '<br/>']);
  });

  it('keeps a single task source line and one CM6 history for an admitted break', () => {
    const doc = '- [ ] FirstSecond';
    const view = new EditorView({ parent: document.body, state: EditorState.create({
      doc, selection: { anchor: '- [ ] First'.length },
      extensions: [markdownLanguageExtension(), history(), inlineBreakProbe],
    }) });
    try {
      expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true }), 'editor')).toBe(true);
      expect(view.state.doc.toString()).toBe('- [ ] First<br>Second');
      expect(view.state.doc.lines).toBe(1);
      expect(probeBreakRanges(view.state)).toHaveLength(1);
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(redo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('- [ ] First<br>Second');
    } finally { view.destroy(); }
  });
});
