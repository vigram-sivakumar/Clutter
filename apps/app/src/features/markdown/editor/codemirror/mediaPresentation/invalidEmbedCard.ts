import { createBlockControlButton, createEmbedControls } from './createBlockControlButton';
import type { EditorView } from '@codemirror/view';
import { formatReferenceTarget } from '@core/presentation/referenceLabels';
import { MORE_ICON } from './embedControlIcons';
import { bindInvalidEmbedMenu, invalidEmbedMenuOpener, type InvalidEmbedActions } from './invalidEmbedMenu';
/** Shared unresolved/failed/reference-only media card. The interactive root
 * supplies the existing recovery menu; passive projections have no actions. */
const INVALID_CONTROL_OPTIONS = { classNames: ['cm-invalid-embed__control'], menu: true } as const;

export interface InvalidEmbedCardOptions {
  /** The media-specific broken icon — a broken-image glyph, a PDF/document glyph, or (Note) a note glyph. The one meaningful difference between most callers. */
  readonly icon: string;
  /** Written target, or literal type label for a neutral snapshot reference.
   * The shared renderer owns reference formatting and the full-label tooltip. */
  readonly title: string;
  readonly titleKind: 'note' | 'file' | 'literal';
  /** Supporting availability status (or neutral snapshot reference text). */
  readonly detail: string;
  /** An admitted primary recovery action (Create note). It replaces the
   * overflow menu and remains visible; the caller owns its activation. */
  readonly primaryAction?: HTMLButtonElement;
  /** Removes this embed's Markdown from the current note only — never the underlying resource. See `embedRemovalRange.ts`'s own doc comment for the Remove-vs-Archive product rule. */
  readonly onRemove: () => void;
  readonly editLabel: 'Edit source' | 'Hide source';
  readonly onEdit: () => void;
  readonly view?: EditorView;
  readonly onRetry?: () => void;
  readonly onConvert?: () => void;
}

/** The recovery trigger is internal to the shared card. */
function appendInvalidEmbedMenu(controls: HTMLElement, container: HTMLElement, view: EditorView, actions: InvalidEmbedActions): void {
  if (!view.state.facet(invalidEmbedMenuOpener).length) return;
  const button = createBlockControlButton(MORE_ICON, 'More actions', () => open(), INVALID_CONTROL_OPTIONS);
  const open = bindInvalidEmbedMenu(view, container, button, actions);
  controls.append(button);
}

/**
 * Appends one `.cm-invalid-embed__row` onto `container` — content (icon +
 * title/detail) on the left, the admitted recovery action on the right,
 * both flex children of the same single row — and adds the one class
 * (`.cm-invalid-embed`) its own styling/hover-reveal depend on. Never a
 * type-specific container class (`.cm-image-container`/`.cm-pdf-embed`/
 * `.cm-note-embed`) — see this module's own doc comment. Controls are no
 * longer a separate row/container ahead of the content (an earlier
 * revision built them as two independent children of `container`);
 * `content` carries `flex: 1 1 auto; min-width: 0` so a long title/source
 * truncates via its own existing ellipsis handling instead of pushing
 * `controls` off the row or overflowing it.
 */
export function renderInvalidEmbedCard(container: HTMLElement, options: InvalidEmbedCardOptions): void {
  container.classList.add('cm-invalid-embed');

  const row = document.createElement('div');
  row.classList.add('cm-invalid-embed__row');

  const content = document.createElement('div');
  content.classList.add('cm-invalid-embed__content');

  const iconWrap = document.createElement('span');
  iconWrap.classList.add('cm-invalid-embed__icon-wrap');
  iconWrap.innerHTML = options.icon;
  iconWrap.querySelector('svg')?.classList.add('cm-invalid-embed__icon');
  content.append(iconWrap);

  const text = document.createElement('div');
  text.classList.add('cm-invalid-embed__text');

  const title = document.createElement('span');
  title.classList.add('cm-invalid-embed__title');
  const label = options.titleKind === 'literal'
    ? options.title
    : formatReferenceTarget(options.title, options.titleKind);
  title.textContent = label;
  if (options.titleKind !== 'literal') title.title = label;
  text.append(title);

  const detail = document.createElement('span');
  detail.classList.add('cm-invalid-embed__source');
  detail.textContent = options.detail;
  text.append(detail);

  content.append(text);

  const controls = createEmbedControls(['cm-invalid-embed__controls'], !!options.primaryAction);
  if (options.primaryAction) controls.append(options.primaryAction);
  else if (options.view) appendInvalidEmbedMenu(controls, container, options.view, options);

  row.append(content);
  if (controls.childElementCount) row.append(controls);
  container.append(row);
}
