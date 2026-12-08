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
  it('uses the same static item in mixed and notice-only results', () => {
    const view = new EditorView({ state: EditorState.create() });
    const popup = document.createElement('div');
    const only = withCompletionNotice(notice, []);
    const row = renderCompletionRow(only[0]!, view.state, view)!;
    expect(isNoticeOnly(only)).toBe(true);
    const state = view.state;
    const option = only[0]!;
    if (typeof option.apply === 'function') option.apply(view, option, 0, 0);
    expect(view.state).toBe(state);
    const dispatch = vi.spyOn(view, 'dispatch');
    row.dispatchEvent(new MouseEvent('mouseenter'));
    expect(dispatch).not.toHaveBeenCalled();
    dispatch.mockRestore();
    expect(row.classList.contains('completion-row--static')).toBe(true);
    expect(row.querySelector('.completion-row__title')?.textContent).toBe(notice);
    expect(row.getAttribute('role')).toBe('status');
    const mixed = withCompletionNotice(notice, [{ label: 'Images' }]);
    syncCompletionNotice(popup, mixed, view);
    const item = popup.firstElementChild!;
    expect(item.innerHTML).toBe(row.innerHTML);
    expect(item.classList.contains('completion-row--static')).toBe(true);
    syncCompletionNotice(popup, mixed, view);
    expect(popup.firstElementChild).toBe(item);
    syncCompletionNotice(popup, only, view);
    expect(popup.children.length).toBe(0);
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
