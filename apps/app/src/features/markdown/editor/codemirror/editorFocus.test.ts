// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorView } from '@codemirror/view';
import { focusEditorIfNeeded } from './editorFocus';

const views: EditorView[] = [];
const elements: HTMLElement[] = [];
function mount(parent: HTMLElement = document.body): EditorView {
  const view = new EditorView({ doc: 'Text', parent });
  views.push(view);
  return view;
}
afterEach(() => {
  for (const view of views.splice(0).reverse()) view.destroy();
  for (const element of elements.splice(0)) element.remove();
  vi.restoreAllMocks();
});

describe('shared CodeMirror focus admission', () => {
  it('does not refocus the current owner or dispatch selection changes', () => {
    const view = mount();
    view.focus();
    const focus = vi.spyOn(view, 'focus');
    const state = view.state;
    focusEditorIfNeeded(view);
    expect(focus).not.toHaveBeenCalled();
    expect(view.state).toBe(state);
    expect(view.root.activeElement).toBe(view.contentDOM);
  });

  it('transfers ownership from a control to the requested editor', () => {
    const view = mount();
    const button = document.createElement('button');
    document.body.append(button);
    elements.push(button);
    button.focus();
    const focus = vi.spyOn(view, 'focus');
    focusEditorIfNeeded(view);
    focusEditorIfNeeded(view);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(view.root.activeElement).toBe(view.contentDOM);
  });

  it('distinguishes nested CodeMirror focus from the root content owner', () => {
    const root = mount();
    const host = document.createElement('div');
    root.dom.append(host);
    const nested = mount(host);
    nested.focus();
    const focus = vi.spyOn(root, 'focus');
    focusEditorIfNeeded(root);
    focusEditorIfNeeded(root);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(root.root.activeElement).toBe(root.contentDOM);
  });
});
