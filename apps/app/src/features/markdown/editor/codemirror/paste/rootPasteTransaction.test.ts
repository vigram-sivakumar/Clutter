// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { EditorState, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { history, undo, undoDepth } from '@codemirror/commands';
import { markdownLanguageExtension } from '../markdownLanguage';
import { planRootPaste, insertRichMarkdown } from './rootPasteTransaction';
import { dispatchClipboardTransaction } from './clipboardTransaction';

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
