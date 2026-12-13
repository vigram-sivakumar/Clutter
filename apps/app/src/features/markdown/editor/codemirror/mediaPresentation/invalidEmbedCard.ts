import { createBlockControlButton, createEmbedControls } from './createBlockControlButton';
import type { EditorView } from '@codemirror/view';
import { MORE_ICON } from './embedControlIcons';
import { bindInvalidEmbedMenu, invalidEmbedMenuOpener, type InvalidEmbedActions } from './invalidEmbedMenu';
/** Shared unresolved/failed/reference-only media card. The interactive root
 * supplies the existing recovery menu; passive projections have no actions. */
const INVALID_CONTROL_OPTIONS = { classNames: ['cm-invalid-embed__control'] } as const;

export interface InvalidEmbedCardOptions {
  /** The media-specific broken icon — a broken-image glyph, a PDF/document glyph, or (Note) a note glyph. The one meaningful difference between most callers. */
  readonly icon: string;
  /** Primary status text. Defaults to `"Unable to load"` — Image/PDF's own wording for a genuine load failure; `NoteEmbedWidget.ts`'s own broken state (the referenced page doesn't exist, was never a load attempt) overrides it to `"Note not found"`. */
  readonly title?: string;
  readonly titleTooltip?: string;
  /** Secondary inline source or status text. */
  readonly source: string;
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
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  const open = bindInvalidEmbedMenu(view, container, button, actions);
  controls.append(button);
}

/**
 * Appends one `.cm-invalid-embed__row` onto `container` — content (icon +
 * title/source) on the left, the admitted recovery action on the right,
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
  title.textContent = options.title ?? 'Unable to load';
  if (options.titleTooltip) title.title = options.titleTooltip;
  text.append(title);

  const source = document.createElement('span');
  source.classList.add('cm-invalid-embed__source');
  source.textContent = options.source;
  text.append(source);

  content.append(text);

  const controls = createEmbedControls(['cm-invalid-embed__controls'], !!options.primaryAction);
  if (options.primaryAction) controls.append(options.primaryAction);
  else if (options.view) appendInvalidEmbedMenu(controls, container, options.view, options);

  row.append(content);
  if (controls.childElementCount) row.append(controls);
  container.append(row);
}
