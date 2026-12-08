// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { limitCompletionSections } from './completionSectionLimit';
import { withCompletionNotice, renderNoticeOnly } from './completionNotice';

describe('completion notices', () => {
  const notice = 'Notes cannot be created in Assets';
  it('renders a notice-only result at ordinary row geometry without a late DOM hide', () => {
    const option = withCompletionNotice(notice, [])[0]!;
    const row = renderNoticeOnly(option)!;
    expect(row.classList.contains('completion-row')).toBe(true);
    expect(row.textContent).toBe(notice);
    expect(row.getAttribute('role')).toBe('status');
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
