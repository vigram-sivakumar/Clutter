// @vitest-environment jsdom
import { undo, redo, undoDepth } from '@codemirror/commands';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorSelection } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildEditorExtensions, buildSwitchableEditorExtensions, type BuildEditorExtensionsOptions } from '../buildEditorExtensions';
import { createEditorView } from '../createEditorView';
import { refreshInlinePresentation } from '../highlight/refreshEditorPresentation';
import { handleTaskCheckboxClick } from './taskCheckboxMouseHandlers';

const options: Omit<BuildEditorExtensionsOptions, 'readOnly'> = {
  hostPageId: 'test-page',
  resolveWikiLink: () => undefined,
  resolveEmbedImage: () => undefined,
  resolveEmbedPdf: () => undefined,
  onImageClick: () => undefined,
  onOpenImageMenu: () => undefined,
  onPdfEmbedClick: () => undefined,
  onOpenPdfMenu: () => undefined,
  resolveImageSrc: () => undefined,
  resolveTag: () => undefined,
  resolveDate: () => undefined,
};

const mounted: EditorView[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 12, 10));
});
afterEach(() => {
  mounted.splice(0).forEach((view) => view.destroy());
  document.body.innerHTML = '';
  vi.useRealTimers();
});

function mount(source: string, root = true, readOnly = false): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const view = createEditorView({
    doc: source,
    parent,
    readOnly,
    extensions: root
      ? buildSwitchableEditorExtensions(options, readOnly)
      : buildEditorExtensions({ ...options, readOnly }),
  });
  mounted.push(view);
  ensureSyntaxTree(view.state, view.state.doc.length, 5000);
  view.dispatch({ selection: EditorSelection.cursor(view.state.doc.length) });
  return view;
}

const overdue = (view: EditorView, selector: string) =>
  [...view.dom.querySelectorAll(selector)].map((element) => element.classList.contains('cm-task-overdue'));

describe('main Markdown editor overdue presentation', () => {
  it('colours only recognised incomplete overdue checkboxes and their exact first date', () => {
    const source = [
      '- [ ] Overdue @2026-12-11 and @2026-12-11',
      '- [ ] Today @2026-12-12',
      '- [ ] Future @2026-12-13',
      '- [x] Completed @2026-12-11',
      '- [ ] Invalid @2026-13-45',
      '- [ ] Undated',
      '- [ ] Legacy @2026-12-11 @due:2026-12-11',
      '1. [ ] Ordered @2026-12-11',
      '',
      'Ordinary @2026-12-11',
      '',
      'Tail.',
    ].join('\n');
    const view = mount(source);
    expect(overdue(view, '.cm-task-checkbox')).toEqual([true, false, false, false, false, false, true, false]);
    expect(overdue(view, '.tok-date')).toEqual([true, false, false, false, false, false, false, false, false]);
    expect(view.state.doc.toString()).toBe(source);
  });

  it('updates both widgets on completion, undo, redo, reopening, rescheduling and date removal', () => {
    const source = '- [ ] Review @2026-12-11\n\nTail.';
    const view = mount(source);
    const assert = (value: boolean) => {
      expect(overdue(view, '.cm-task-checkbox')).toEqual([value]);
      expect(overdue(view, '.tok-date')).toEqual([value]);
    };
    assert(true);
    expect(handleTaskCheckboxClick(view, 3)).toBe(true);
    expect(view.state.doc.toString()).toBe(source.replace('[ ]', '[x]'));
    assert(false);
    expect(undo(view)).toBe(true);
    assert(true);
    expect(redo(view)).toBe(true);
    assert(false);
    expect(handleTaskCheckboxClick(view, 3)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    assert(true);
    const from = source.indexOf('@');
    view.dispatch({ changes: { from, to: from + 11, insert: '@2026-12-13' } });
    assert(false);
    view.dispatch({ changes: { from, to: from + 11 } });
    expect(overdue(view, '.cm-task-checkbox')).toEqual([false]);
    expect(view.dom.querySelector('.tok-date')).toBeNull();
  });

  it('refreshes without adding a document edit or history event, and preserves passive rendering', () => {
    const source = '- [ ] Review @2026-12-12\n\nTail.';
    const root = mount(source);
    const locked = mount(source, true, true);
    const passive = mount(source, false, true);
    const selection = root.state.selection;
    const depth = undoDepth(root.state);
    expect(overdue(root, '.cm-task-checkbox')).toEqual([false]);
    vi.setSystemTime(new Date(2026, 11, 13, 10));
    for (const view of [root, locked, passive]) view.dispatch({ effects: refreshInlinePresentation.of(null) });
    expect(overdue(root, '.cm-task-checkbox')).toEqual([true]);
    expect(overdue(root, '.tok-date')).toEqual([true]);
    expect(overdue(locked, '.cm-task-checkbox')).toEqual([true]);
    expect(overdue(locked, '.tok-date')).toEqual([true]);
    expect(overdue(passive, '.cm-task-checkbox')).toEqual([false]);
    expect(overdue(passive, '.tok-date')).toEqual([false]);
    // The overdue presentation and the root-only application Tab contract
    // meet at the same native checkbox widget, including after refresh.
    for (const view of [root, locked, passive]) {
      expect([...view.dom.querySelectorAll<HTMLButtonElement>('.cm-task-checkbox')].map(button => button.tabIndex)).toEqual([-1]);
    }
    expect(root.state.doc.toString()).toBe(source);
    expect(root.state.selection.eq(selection)).toBe(true);
    expect(undoDepth(root.state)).toBe(depth);
    expect(undo(root)).toBe(false);
  });

  it('preserves the existing raw-source engagement and restores the date presentation on exit', () => {
    const source = '- [ ] Review @2026-12-11\n\nTail.';
    const view = mount(source);
    const from = source.indexOf('@');
    view.dispatch({ selection: EditorSelection.cursor(from + 2) });
    expect(view.dom.querySelector('.tok-date')).toBeNull();
    expect(overdue(view, '.cm-task-checkbox')).toEqual([true]);
    view.dispatch({ selection: EditorSelection.cursor(source.length) });
    expect(overdue(view, '.tok-date')).toEqual([true]);
    expect(view.state.doc.toString()).toBe(source);
  });
});
