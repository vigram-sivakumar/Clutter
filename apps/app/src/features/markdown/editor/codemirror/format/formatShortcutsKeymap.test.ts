// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { EditorState } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { ensureSyntaxTree } from '@codemirror/language';
import { history, undoDepth } from '@codemirror/commands';
import { markdownEnterKeymap } from '../enter/markdownEnterKeymap';
import { markdownIndentKeymap } from '../indent/markdownIndentKeymap';

import { markdownLanguageExtension } from '../markdownLanguage';
import { toggleWrap } from './formatShortcutsKeymap';

function mountView(doc: string, anchor: number, head = anchor): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const state = EditorState.create({
    doc,
    selection: { anchor, head },
    extensions: [markdownLanguageExtension()],
  });
  return new EditorView({ state, parent });
}

describe('toggleWrap', () => {
  it('wraps a selection in the marker pair', () => {
    const doc = 'hello world';
    const view = mountView(doc, 0, 5);

    const handled = toggleWrap('**')(view);

    expect(handled).toBe(true);
    expect(view.state.doc.toString()).toBe('**hello** world');
  });

  it('places the selection around the wrapped text, not the markers', () => {
    const doc = 'hello world';
    const view = mountView(doc, 0, 5);

    toggleWrap('**')(view);

    expect(view.state.selection.main.from).toBe(2);
    expect(view.state.selection.main.to).toBe(7);
  });

  it('unwraps a selection already exactly flanked by the marker', () => {
    const doc = '**hello** world';
    const view = mountView(doc, 2, 7);

    const handled = toggleWrap('**')(view);

    expect(handled).toBe(true);
    expect(view.state.doc.toString()).toBe('hello world');
  });

  it('with an empty selection, inserts an empty marker pair and places the cursor between them', () => {
    const doc = 'hello world';
    const view = mountView(doc, 5);

    const handled = toggleWrap('**')(view);

    expect(handled).toBe(true);
    expect(view.state.doc.toString()).toBe('hello**** world');
    expect(view.state.selection.main.head).toBe(7);
  });

  it('supports the italic marker independently of bold', () => {
    const doc = 'hello world';
    const view = mountView(doc, 0, 5);

    toggleWrap('*')(view);

    expect(view.state.doc.toString()).toBe('*hello* world');
  });

  it('supports the inline-code marker', () => {
    const doc = 'hello world';
    const view = mountView(doc, 0, 5);

    toggleWrap('`')(view);

    expect(view.state.doc.toString()).toBe('`hello` world');
  });

  it('retains ordinary formatting beside a parsed concealed completion date', () => {
    const doc = '- [x] Done @completed:2026-08-31';
    const view = mountView(doc, 6, 10);
    expect(ensureSyntaxTree(view.state, view.state.doc.length, 1000)?.toString()).toContain('TaskCompletionMetadata');
    expect(toggleWrap('**')(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('- [x] **Done** @completed:2026-08-31');
    view.destroy();
  });

  it.each(['**', '*', '\u0060'])('refuses to format through concealed metadata (%s)', marker => {
    const doc = '- [x] Done @completed:2026-08-31';
    const from = doc.indexOf('2026');
    const view = mountView(doc, from, from + 4);
    expect(ensureSyntaxTree(view.state, view.state.doc.length, 1000)?.toString()).toContain('TaskCompletionMetadata');
    const before = view.state;
    expect(toggleWrap(marker)(view)).toBe(true);
    expect(view.state).toBe(before);
    view.destroy();
  });

  it('does not mutate a read-only state even through the direct formatter command', () => {
    const view = new EditorView({ parent: document.body, state: EditorState.create({
      doc: 'Text', selection: { anchor: 0, head: 4 },
      extensions: [markdownLanguageExtension(), EditorState.readOnly.of(true), history()],
    }) });
    const before = view.state;
    expect(toggleWrap('**')(view)).toBe(true);
    expect(view.state).toBe(before);
    expect(undoDepth(view.state)).toBe(0);
    view.destroy();
  });

  it('wraps rather than unwraps when only one side matches the marker', () => {
    const doc = '**hello world';
    const view = mountView(doc, 2, 7);

    toggleWrap('**')(view);

    expect(view.state.doc.toString()).toBe('****hello** world');
  });
});

/** Exercise key registration directly: CM6 normally defers composing
 * keydowns before the keymap. No synthetic composition text or new
 * composition state is introduced by the product. */
describe('structural key bindings during native composition', () => {
  it.each([
    ['Enter', false], ['Enter', true], ['Tab', false], ['Tab', true],
    ['Backspace', false], ['Delete', false],
  ] as const)('consumes %s (shift=%s) without structural mutation if delivered', (key, shiftKey) => {
    const doc = '- First\n- Second';
    const view = new EditorView({ parent: document.body, state: EditorState.create({
      doc, selection: { anchor: doc.length },
      extensions: [markdownLanguageExtension(), history(), markdownEnterKeymap(), markdownIndentKeymap()],
    }) });
    const composing = vi.spyOn(view, 'composing', 'get').mockReturnValue(true);
    const before = view.state;
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key, shiftKey, cancelable: true }), 'editor')).toBe(true);
    expect(view.state).toBe(before);
    expect(undoDepth(view.state)).toBe(0);
    composing.mockRestore();
    view.destroy();
  });
});
