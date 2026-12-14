// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { EditorState, StateEffect, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { history, undo, undoDepth } from '@codemirror/commands';
import { markdownLanguageExtension } from '../markdownLanguage';
import { planRootPaste, insertRichMarkdown, planEmptyFormattedPaste } from './rootPasteTransaction';
import { dispatchClipboardTransaction } from './clipboardTransaction';
import { pasteRouting } from './pasteRouting';
import { externalPasteNormalization } from './externalPaste';
import { structuralBlockNormalization } from '../blockOwnership/structuralNormalization';
import { orderedListStructuralNormalization } from '../list/orderedListStructuralNormalization';
import { ensureSyntaxTree } from '@codemirror/language';

const views: EditorView[] = [];
afterEach(() => { for (const view of views.splice(0)) view.destroy(); });
function mount(admit = true) {
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc: 'Before after', selection: { anchor: 0, head: 6 },
      extensions: [markdownLanguageExtension(), history()] }),
    dispatchTransactions(trs, current) { if (admit || !trs.some(tr => tr.docChanged)) current.update(trs); },
  });
  views.push(view);
  return view;
}

describe('root clipboard transaction admission', () => {
  it('replaces exactly the selected text through one filtered history event', () => {
    const view = mount();
    expect(insertRichMarkdown(view, [{ kind: 'markdown', text: '**New**' }])).toBe(true);
    expect(view.state.doc.toString()).toBe('**New** after');
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('Before after');
  });
  it('returns refusal without changing source, selection or history when the host denies the edit', () => {
    const view = mount(false);
    const before = view.state;
    expect(insertRichMarkdown(view, [{ kind: 'markdown', text: '**New**' }])).toBe(false);
    expect(view.state).toBe(before);
    expect(undoDepth(view.state)).toBe(0);
  });
  it('does not dispatch stale plans or plans stripped of history intent', () => {
    const view = mount();
    const tr = planRootPaste(view.state, { at: { from: 0, to: 6 }, insert: 'New', block: false })!;
    view.dispatch({ selection: { anchor: 1 } });
    expect(dispatchClipboardTransaction(view, tr)).toBe(false);
    const state = EditorState.create({ doc: 'Before', extensions: [
      EditorState.transactionFilter.of(tr => tr.docChanged ? [tr, { annotations: Transaction.addToHistory.of(false), sequential: true }] : tr),
    ] });
    expect(planRootPaste(state, { at: { from: 0, to: 6 }, insert: 'New', block: false })).toBeNull();
  });
});

describe('empty formatted root paste', () => {
  function state(doc: string, at = doc.length) {
    const initial = EditorState.create({ doc, selection: { anchor: at },
      extensions: [markdownLanguageExtension(), history(), orderedListStructuralNormalization(),
        structuralBlockNormalization()] });
    expect(ensureSyntaxTree(initial, initial.doc.length, 1000)).not.toBeNull();
    return initial;
  }
  it.each([
    ['- ', '- Apple', '- Apple'],
    ['1. ', '1. Apple', '1. Apple'],
    ['- [ ] ', '- [x] Task', '- [x] Task'],
    ['> ', '> Quote', '> Quote'],
    ['## ', '## Heading', '## Heading'],
    ['- ', '## Heading', '## Heading'],
    ['- ', '- Apple\n- Orange', '- Apple\n- Orange'],
  ])('replaces only the empty parsed owner: %s', (doc, payload, expected) => {
    const old = state(doc);
    const tr = planEmptyFormattedPaste(old, old.selection.main, payload);
    expect(tr?.newDoc.toString()).toBe(expected);
    expect(undoDepth(tr!.state)).toBe(1);
  });
  it('keeps independently owned neighbours in place', () => {
    const doc = '# Before\n- \n# After';
    const old = state(doc, doc.indexOf('- ') + 2);
    const tr = planEmptyFormattedPaste(old, old.selection.main, '- Apple');
    expect(tr?.newDoc.toString()).toBe('# Before\n- Apple\n# After');
  });
  it.each(['- Existing', '- \n    - Child', '    - Literal', '>> '])(
    'does not treat nonempty, inherited, literal or multiply marked source as an empty root: %s', doc => {
      const old = state(doc, doc.indexOf('\n') >= 0 ? doc.indexOf('\n') : doc.length);
      expect(planEmptyFormattedPaste(old, old.selection.main, '- Apple')).toBeUndefined();
    });
  it('keeps inline text with the native paste owner', () => {
    const old = state('- ');
    expect(planEmptyFormattedPaste(old, old.selection.main, 'Apple')).toBeUndefined();
  });
  it('uses the installed plain-text route and restores the empty marker through one undo', () => {
    const initial = state('- ');
    const view = new EditorView({ parent: document.body, state: initial });
    views.push(view);
    view.dispatch({ effects: StateEffect.appendConfig.of([pasteRouting(() => undefined), externalPasteNormalization()]) });
    view.focus();
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: {
      types: ['text/plain'], files: [], items: [],
      getData: (type: string) => type === 'text/plain' ? '- Apple' : '',
    } });
    view.contentDOM.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(view.state.doc.toString()).toBe('- Apple');
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('- ');
  });
});
