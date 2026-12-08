import { closeCompletion, completionStatus, currentCompletions, type Completion } from '@codemirror/autocomplete';
import { Prec } from '@codemirror/state';
import { keymap, ViewPlugin, type EditorView } from '@codemirror/view';
import { completionPopupDOM } from './completionTooltipSpace';
import { buildCompletionRow, type CompletionRowSpec } from './completionRow';

export interface NoticedCompletion extends Completion {
  readonly notice?: string;
  readonly noticeOnly?: boolean;
}

export function hasCompletionNotice(options: readonly Completion[]): boolean {
  return options.some(option => !!(option as NoticedCompletion).notice);
}

export function isNoticeOnly(options: readonly Completion[]): boolean {
  return options.length === 1 && (options[0] as NoticedCompletion).noticeOnly === true;
}

/** One shared item specification in both states. An optional icon can use
 * the ordinary completion item's icon slot without changing geometry. */
export function noticeRowSpec(notice: string): CompletionRowSpec {
  return { title: notice, muted: true, interactive: false };
}

/** CM6 needs an option to keep an empty-results tooltip open. The transport
 * option is static: its apply callback never inserts, closes or writes. */
export function withCompletionNotice(notice: string | undefined, options: readonly Completion[]): readonly Completion[] {
  if (!notice) return options;
  if (options.length) return options.map(option => ({ ...option, notice }));
  const placeholder: NoticedCompletion = {
    label: notice, notice, noticeOnly: true, apply: () => {},
  };
  return [placeholder];
}

/** One persistent static item, in one padded container, regardless of whether
 * CM6 has selectable results. The empty-result transport option is never
 * rendered as a second notice. Only the result list's visibility changes. */
export function syncCompletionNotice(popup: HTMLElement, options: readonly Completion[], view: EditorView): void {
  const notice = (options as readonly NoticedCompletion[]).find(option => option.notice)?.notice;
  const container = popup.querySelector<HTMLElement>(':scope > .completion-notice');
  popup.toggleAttribute('data-notice-only', !!notice && isNoticeOnly(options));
  if (!notice) {
    container?.remove();
    return;
  }
  if (container?.textContent === notice) return;
  const next = document.createElement('div');
  next.className = 'completion-notice';
  next.append(buildCompletionRow(noticeRowSpec(notice), view));
  if (container) container.replaceWith(next);
  else popup.prepend(next);
}

/** No keyboard acceptance or list navigation when the only option is
 * informational. Dismiss the popup and let normal editor keys operate.
 * Escape retains CM6's normal dismissal behavior. */
function releaseNoticeOnly(view: EditorView): boolean {
  if (isNoticeOnly(currentCompletions(view.state))) closeCompletion(view);
  return false;
}

export function completionNotice() {
  const staticNoticeKeys = Prec.highest(keymap.of(
    ['Enter', 'Tab', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].map(key => ({ key, run: releaseNoticeOnly }))
  ));
  return [
    staticNoticeKeys,
    ViewPlugin.fromClass(class {
      constructor(private readonly view: EditorView) {}
      update(): void {
        this.view.requestMeasure({
          read: () => {
            const popup = completionPopupDOM(this.view);
            if (!popup || completionStatus(this.view.state) === 'pending') return null;
            return { popup, options: currentCompletions(this.view.state) };
          },
          write: result => {
            if (result) syncCompletionNotice(result.popup, result.options, this.view);
          },
        });
      }
    }),
  ];
}
