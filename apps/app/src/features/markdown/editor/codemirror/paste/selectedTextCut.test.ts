// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { history, undo, undoDepth } from '@codemirror/commands';
import { clearClipboardTextEvidence, matchingClipboardTextKind, recordClipboardText } from '@shared/clipboard/clipboardProvenance';
import { selectedTextCut } from './selectedTextCut';

const views: EditorView[] = [];
afterEach(() => { for (const view of views.splice(0)) view.destroy(); clearClipboardTextEvidence(); });
function mount(admit = true) {
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc: 'A\n\nB', extensions: [history(), selectedTextCut(text => text)] }),
    dispatchTransactions(trs, current) { if (admit || !trs.some(tr => tr.docChanged)) current.update(trs); },
  });
  views.push(view);
  view.focus();
  view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
  return view;
}
function cut(view: EditorView, setData: (type: string, value: string) => void) {
  const event = new Event('cut', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: { setData, clearData() {} } });
  view.contentDOM.dispatchEvent(event);
  return event;
}
describe('selected text cut write-first admission', () => {
  it('does not mutate the editor until the primary clipboard write succeeds', () => {
    const view = mount();
    const event = cut(view, (type, value) => {
      expect(type).toBe('text/plain');
      expect(value).toBe('A\n\nB');
      expect(view.state.doc.toString()).toBe(value);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(view.state.doc.toString()).toBe('');
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('A\n\nB');
  });
  it('retains source, selection, history and prior evidence on a thrown write', () => {
    const view = mount();
    const before = view.state;
    recordClipboardText('previous', 'source');
    const event = cut(view, () => { throw new Error('denied'); });
    expect(event.defaultPrevented).toBe(true);
    expect(view.state).toBe(before);
    expect(undoDepth(view.state)).toBe(0);
    expect(matchingClipboardTextKind('previous')).toBe('source');
  });
  it('leaves the source selected when the host denies the cut', () => {
    const view = mount(false);
    const before = view.state;
    const event = cut(view, () => undefined);
    expect(event.defaultPrevented).toBe(true);
    expect(view.state).toBe(before);
    expect(undoDepth(view.state)).toBe(0);
    // A successful write followed by refused deletion is a safe copy.
    expect(matchingClipboardTextKind('A\n\nB')).toBe('source');
  });
});
