// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { renderCompletionRow } from './completionRow';
import { limitCompletionSections } from './completionSectionLimit';
import { withCompletionNotice, syncCompletionNotice, isNoticeOnly } from './completionNotice';

describe('completion notices', () => {
  const notice = 'Notes cannot be created in Assets';
  it('keeps the same static item and parent through mixed, empty and mixed results', () => {
    const view = new EditorView({ state: EditorState.create() });
    const popup = document.createElement('div');
    const list = document.createElement('ul');
    popup.append(list);
    const only = withCompletionNotice(notice, []);
    const mixed = withCompletionNotice(notice, [{ label: 'Images' }]);
    expect(isNoticeOnly(only)).toBe(true);
    // The transport option has no visual row and cannot mutate the editor.
    expect(renderCompletionRow(only[0]!, view.state, view)).toBeNull();
    const state = view.state;
    const option = only[0]!;
    if (typeof option.apply === 'function') option.apply(view, option, 0, 0);
    expect(view.state).toBe(state);

    syncCompletionNotice(popup, mixed, view);
    const container = popup.querySelector(':scope > .completion-notice')!;
    const row = container.querySelector('.completion-row--static')!;
    expect(row.querySelector('.completion-row__title')?.textContent).toBe(notice);
    expect(row.getAttribute('role')).toBe('status');
    expect(popup.firstElementChild).toBe(container);
    expect(container.nextElementSibling).toBe(list);
    const dispatch = vi.spyOn(view, 'dispatch');
    row.dispatchEvent(new MouseEvent('mouseenter'));
    expect(dispatch).not.toHaveBeenCalled();
    dispatch.mockRestore();

    syncCompletionNotice(popup, only, view);
    expect(popup.hasAttribute('data-notice-only')).toBe(true);
    expect(popup.firstElementChild).toBe(container);
    expect(container.firstElementChild).toBe(row);
    syncCompletionNotice(popup, mixed, view);
    expect(popup.hasAttribute('data-notice-only')).toBe(false);
    expect(popup.firstElementChild).toBe(container);
    expect(container.firstElementChild).toBe(row);
    syncCompletionNotice(popup, [{ label: 'Ordinary note' }], view);
    expect(popup.firstElementChild).toBe(list);
    expect(popup.children.length).toBe(1);
    view.destroy();
  });

  it('refreshes restricted results synchronously and keeps the notice as matches change', () => {
    const source = limitCompletionSections(context => {
      const query = context.state.doc.toString();
      if (!query.startsWith('Assets/')) return null;
      return { from: 0, to: context.pos, filter: false,
        options: withCompletionNotice(notice, query === 'Assets/' ? [{ label: 'Images' }] : []) };
    });
    const context = (doc: string) => new CompletionContext(EditorState.create({ doc }), doc.length, false);
    const initial = source(context('Assets/')) as CompletionResult;
    const next = initial.update!(initial, 0, 9, context('Assets/No'))!;
    expect(next.options[0]).toMatchObject({ notice, noticeOnly: true });
    const nextAgain = next.update!(next, 0, 10, context('Assets/Not'))!;
    expect(nextAgain.options[0]).toMatchObject({ notice, noticeOnly: true });
    expect(nextAgain.update!(nextAgain, 0, 4, context('Work'))).toBeNull();
  });
});
