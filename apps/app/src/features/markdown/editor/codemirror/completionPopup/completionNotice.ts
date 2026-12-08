import { closeCompletion, completionStatus, currentCompletions, type Completion } from '@codemirror/autocomplete';
import { ViewPlugin, type EditorView } from '@codemirror/view';
import { completionPopupDOM } from './completionTooltipSpace';

export interface NoticedCompletion extends Completion {
  readonly notice?: string;
  readonly noticeOnly?: boolean;
}

/** Notice belongs to the popup, never to an actionable row. CM6 needs an
 * option to keep an empty-results tooltip open; the inert transport option
 * renders directly as a non-interactive message and acceptance only dismisses it. */
export function hasCompletionNotice(options: readonly Completion[]): boolean {
  return options.some(option => !!(option as NoticedCompletion).notice);
}

export function renderNoticeOnly(completion: Completion): HTMLElement | null {
  const option = completion as NoticedCompletion;
  if (!option.noticeOnly) return null;
  const row = document.createElement('div');
  row.className = 'completion-row completion-row--muted completion-notice-only';
  row.setAttribute('role', 'status');
  row.textContent = option.notice ?? option.label;
  return row;
}

export function withCompletionNotice(notice: string | undefined, options: readonly Completion[]): readonly Completion[] {
  if (!notice) return options;
  if (options.length) return options.map(option => ({ ...option, notice }));
  const placeholder: NoticedCompletion = { label: notice, notice, noticeOnly: true, apply: view => closeCompletion(view) };
  return [placeholder];
}

export function completionNotice() {
  return ViewPlugin.fromClass(class {
    constructor(private readonly view: EditorView) {}
    update(): void {
      this.view.requestMeasure({
        read: () => {
          const popup = completionPopupDOM(this.view);
          if (!popup || completionStatus(this.view.state) === 'pending') return null;
          const options = currentCompletions(this.view.state) as readonly NoticedCompletion[];
          return { popup, notice: options.find(option => option.notice)?.notice, only: options.length === 1 && options[0]?.noticeOnly === true };
        },
        write: result => {
          if (!result) return;
          const { popup, notice, only } = result;
          let footer = popup.querySelector<HTMLElement>(':scope > .completion-notice');
          if (!notice || only) { footer?.remove(); return; }
          if (!footer) {
            footer = document.createElement('div');
            footer.className = 'completion-notice';
            footer.setAttribute('role', 'status');
            popup.append(footer);
          }
          if (footer.textContent !== notice) footer.textContent = notice;
        },
      });
    }
  });
}
