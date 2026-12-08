import { selectedCompletionIndex, setSelectedCompletion } from '@codemirror/autocomplete';
import type { Completion, CompletionSection } from '@codemirror/autocomplete';
import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

import { createAppThumbnail } from '@shared/thumbnail/createAppThumbnail';
import './completionRow.css';

/**
 * What every completion popup row shows, whatever kind of suggestion it is. A kind only maps its
 * own data to this shape; it never builds row DOM or styles of its own — so the rows of `[[`,
 * `![[`, `#`, `@` and `![[Page#` all look, space and select the same way as `PickerList`'s rows.
 */
export interface CompletionRowSpec {
  /** Raw `<svg>` markup, drawn in `currentColor`. `Completion.render` is synchronous DOM, outside React. */
  readonly iconSvg?: string;
  /** A note's own emoji, shown in place of the icon. */
  readonly emoji?: string | null;
  /** An image URL in the standard icon slot; the icon is the load-error fallback. */
  readonly thumbnail?: string;
  readonly identityThumbnail?: boolean;
  readonly title: string;
  /** Secondary text right after the title (a page's matched alias). */
  readonly titleSuffix?: string;
  /** The row's location (`Projects / Work`), on its own line below the title. */
  readonly path?: string | null;
  /** Muted text pinned to the row's right edge. */
  readonly trailing?: string;
  /**
   * A short, single-line row (a tag's name): a popup made only of these is the small dialog width
   * (`completionPopupTheme`) instead of the note picker's.
   */
  readonly compact?: boolean;
  /** A secondary row (the Show more / Show less toggle): tertiary foreground for its text and icon. */
  readonly muted?: boolean;
  /** Static informational item: use the same row geometry and optional icon, without selection. */
  readonly interactive?: boolean;
}

/**
 * The shared popup row: plain DOM carrying `PickerList`'s row layout (`.picker-list__item` +
 * `Entry`) — see `completionRow.css`. Not the React `Entry`: CM6 owns this popup's click, keyboard
 * and selection entirely, and a second owner of those would conflict.
 *
 * Hover moves CM6's own selection (the same `activeId` rule `PickerList` follows) instead of
 * adding a CSS-only highlight that could disagree with the keyboard's. The `<li>` id is
 * `<tooltipId>-<index>`, the convention CM6's own click handler parses.
 */
export function buildCompletionRow(spec: CompletionRowSpec, view: EditorView): HTMLElement {
  const row = document.createElement('div');
  row.className = 'completion-row';
  if (spec.compact) {
    row.classList.add('completion-row--compact');
  }
  if (spec.muted) {
    row.classList.add('completion-row--muted');
  }
  if (spec.interactive === false) {
    row.classList.add('completion-row--static');
    row.setAttribute('role', 'status');
  } else row.addEventListener('mouseenter', () => {
    const index = Number(row.parentElement?.id.split('-').pop());
    if (Number.isNaN(index) || selectedCompletionIndex(view.state) === index) {
      return;
    }
    view.dispatch({ effects: setSelectedCompletion(index) });
  });

  if (spec.thumbnail || spec.emoji || spec.iconSvg) {
    const slot = document.createElement('span');
    slot.className = 'completion-row__icon';
    if (spec.thumbnail) {
      slot.append(createAppThumbnail({
        src: spec.thumbnail,
        ...(spec.identityThumbnail && { border: false, showFallbackWhileLoading: true }),
        ...(spec.identityThumbnail && spec.emoji && { fallbackEmoji: { text: spec.emoji, className: 'completion-row__emoji' } }),
        fallback: (frame) => { frame.innerHTML = spec.iconSvg ?? ''; },
      }));
    } else if (spec.emoji) {
      slot.classList.add('completion-row__emoji');
      slot.textContent = spec.emoji;
    } else if (spec.iconSvg) {
      slot.innerHTML = spec.iconSvg;
    }
    row.appendChild(slot);
  }

  const content = document.createElement('div');
  content.className = 'completion-row__content';

  const titleRow = document.createElement('div');
  titleRow.className = 'completion-row__title-row';
  const title = document.createElement('span');
  title.className = 'completion-row__title';
  title.textContent = spec.title;
  titleRow.appendChild(title);
  if (spec.titleSuffix) {
    const suffix = document.createElement('span');
    suffix.className = 'completion-row__suffix';
    suffix.textContent = spec.titleSuffix;
    titleRow.appendChild(suffix);
  }
  content.appendChild(titleRow);

  // Like PickerList: the trailing text and a path line are alternatives, never both.
  if (spec.path && !spec.trailing) {
    const path = document.createElement('span');
    path.className = 'completion-row__path';
    path.textContent = spec.path.split('/').join(' / ');
    content.appendChild(path);
  }
  row.appendChild(content);

  if (spec.trailing) {
    const trailing = document.createElement('span');
    trailing.className = 'completion-row__trailing';
    trailing.textContent = spec.trailing;
    row.appendChild(trailing);
  }

  return row;
}

/** Reference paths are visible for a query or duplicate titles, even on the
 * empty list. The existing breadcrumb owner still decides what path to show. */
export function referencePathVisibility(
  items: readonly ({ readonly title: string } | { readonly kind: 'create' })[],
  query: string
): readonly boolean[] {
  const key = (title: string) => title.normalize('NFC').toLowerCase();
  const counts = new Map<string, number>();
  for (const item of items) {
    if ('title' in item) counts.set(key(item.title), (counts.get(key(item.title)) ?? 0) + 1);
  }
  return items.map((item) => !!query.trim() || ('title' in item && (counts.get(key(item.title)) ?? 0) > 1));
}

export function withReferencePath<T extends { readonly row: CompletionRowSpec; readonly section?: CompletionSection }>(
  entry: T,
  showPath: boolean
): T {
  return showPath ? entry : { ...entry, row: { ...entry.row, path: null } };
}

/**
 * A completion that carries its popup row. Every kind's source builds one of these (mapping its
 * own suggestion to a `CompletionRowSpec`); the single `renderCompletionRow` draws them all.
 */
export interface RowCompletion extends Completion {
  readonly row: CompletionRowSpec;
  /** The titled section the row is listed under, when its popup is sectioned. */
  readonly section?: CompletionSection;
}

/**
 * `autocompletion()`'s `addToOptions[].render` hook — the only one. CM6 has no per-completion
 * render field in this version, only this config-level callback, run for every visible option;
 * a completion with no `row` (none in this editor) is left to CM6's own label.
 */
export function renderCompletionRow(completion: Completion, _state: EditorState, view: EditorView): HTMLElement | null {
  return 'row' in completion ? buildCompletionRow((completion as RowCompletion).row, view) : null;
}

/**
 * A section title row (`MenuGroupTitle`'s look) for `Completion.section.header`, with a divider
 * above it. The divider is hidden for the first section by CSS (`completionRow.css`) — CM6 gives
 * a header no way to know whether it leads the list.
 */
export function buildCompletionSectionHeader(name: string): HTMLElement {
  const header = document.createElement('div');
  header.className = 'completion-section';
  const divider = document.createElement('div');
  divider.className = 'completion-section__divider';
  divider.setAttribute('role', 'separator');
  const title = document.createElement('div');
  title.className = 'completion-section__title';
  title.textContent = name;
  header.append(divider, title);
  return header;
}
