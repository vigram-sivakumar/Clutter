import { attachMediaContextMenu } from '../mediaPresentation/mediaContextMenu';
import type { MenuPoint } from '@components/menu/MenuAnchor';
import { createEditorWidgetButton } from '../editorFocus';
import { createTextButton } from '@components/button/createTextButton';
import { createAppThumbnail } from '@shared/thumbnail/createAppThumbnail';
import { markBlockRange } from '../blockRangeSelection';
import { EditorSelection } from '@codemirror/state';
import { EditorView, WidgetType } from '@codemirror/view';
import type { Extension } from '@codemirror/state';

import './NoteEmbedWidget.css';
import { splitTargetFragment } from '../../../../../core/vault/ingest/grammar/targetFragment';
import { createEditorView } from '../createEditorView';
import { resumeNestedPresentation } from '../highlight/refreshEditorPresentation';
import { CARET_DOWN_ICON, CARET_RIGHT_ICON } from '../fold/FoldToggleWidget';
import { setImageUiState, type ImageUiState } from '../image/imageUiState';
import { selectEmbedObject } from './embedObjectSelection';
import { EXPAND_ICON, MORE_ICON } from '../mediaPresentation/embedControlIcons';
import {
  EDIT_ICON,
  TRASH_ICON,
  renderInvalidEmbedCard,
  appendInvalidEmbedMenu,
} from '../mediaPresentation/invalidEmbedCard';
import { removeEmbedAtWidget } from '../mediaPresentation/embedRemovalRange';
import { commitNoteEmbedToWikiLink } from '../mediaPresentation/mediaPresentationCommit';
import { PAGE_IDENTITY_ICON_BY_KIND } from '../mediaPresentation/pageIdentityIcons';
import type { PageEmbedResolution } from '../../../render/blocks/pageEmbedResolution';
import { systemIconSvg } from '@shared/icon/systemIconSvg';
import type { NoteEmbedAncestryCheck } from './noteEmbedAncestry';

type NoteEmbedFailureReason = 'unresolved' | Extract<NoteEmbedAncestryCheck, { ok: false }>['reason'];

/**
 * Strips leading and trailing empty/whitespace-only *lines* from `markdown`
 * — display-only, never touching the real source. A note with, say, 100
 * blank lines before its first real content (or after its last) would
 * otherwise render that same dead space inside the embed; trimming just
 * the two edges (never anything between real content, however many blank
 * lines separate two paragraphs) keeps the embedded excerpt reading like
 * the passage actually starts/ends where its own content does.
 *
 * Applied exactly once, right where `toDOM`'s working-state branch
 * constructs the nested `EditorView`'s own `doc` — the single call site
 * every note embed (top-level or nested) goes through, so this needs no
 * depth-specific logic: a note embedded inside another note's own nested
 * view resolves its *own* `PageEmbedResolution` independently
 * (`embedLivePreview.ts`'s own recursive decoration build), and that
 * fresh resolution's `markdown` flows through this exact same `toDOM`
 * method again, trimmed the same way.
 *
 * **On offsets**: the nested `EditorView` this string becomes `doc` for
 * is an entirely self-contained coordinate space — nothing outside this
 * widget ever maps a position *into* it back onto the original page's own
 * source (Expand navigates by `pageId` alone; Edit source/More actions
 * operate on *this* note's own `pos`/`to`, the outer `![[Note]]`
 * reference, never a position inside the nested doc; a heading-target
 * embed's own `resolution.markdown` is already `resolvePageEmbed.ts`'s
 * own *slice* of the source, itself a derived, differently-offset
 * document the nested view already treats as its whole world). Trimming
 * further here is the same kind of transform, not a new category of one:
 * the nested view's own decorations/positions are computed fresh from
 * *this* string, never carried over from the untrimmed source, so an
 * offset shift here has nothing on the other side of that boundary to
 * disagree with. `eq()` above still compares the untrimmed
 * `resolution.markdown` (the real equality/rebuild signal) — this
 * function runs fresh on every `toDOM`, never stored as widget state.
 */
export function trimEmptyEdgeLines(markdown: string): string {
  const lines = markdown.split('\n');
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start]?.trim() === '') {
    start++;
  }
  while (end > start && lines[end - 1]?.trim() === '') {
    end--;
  }
  return lines.slice(start, end).join('\n');
}

/**
 * The folder part of an embed's target as written (`![[Folder/Sub/Note#Heading]]` -> `Folder/Sub`): the note's
 * own name and any `#Heading` are dropped, because the header's title already says them. Empty when the target
 * has no folder (`![[Note]]`, or an alias), in which case the header shows no path at all.
 */
export function embedFolderPath(target: string): string {
  const withoutHeading = target.split('#')[0] ?? '';
  const lastSlash = withoutHeading.lastIndexOf('/');

  return lastSlash < 0 ? '' : withoutHeading.slice(0, lastSlash).trim();
}

/**
 * Invoked with the embed's own `Embed` node position when the "More
 * actions" control is activated — the app layer (`MarkdownEditor.tsx`)
 * opens `NoteEmbedMoreActions.tsx`, anchored to the given button. Same
 * injected-getter shape as `OnPdfEmbedClick`/`OnOpenPdfMenu`. `to` is
 * included for parity with `OpenPdfMenuParams` even though this widget
 * never needs a *live* `to` reader the way Image/PDF do (no presentation/
 * resize state that can shift it independently of a full rebuild — see
 * this file's own class doc comment).
 */
export interface OpenNoteEmbedMenuParams {
  readonly anchor: HTMLElement;
  readonly pageId: string;
  readonly point?: MenuPoint;
  readonly pos: number;
  readonly to: number;
}

export type OnOpenNoteEmbedMenu = (params: OpenNoteEmbedMenuParams) => void;

/**
 * ADR-033's amendment — the editor layer's own, structural view of
 * `FoldStateStore`'s public surface (`core/application/editor/FoldStateStore.ts`),
 * not an import of that concrete class: `codemirror/embed/`'s own boundary
 * rule (`boundary.test.ts`, "Editor/persistence boundary" —
 * docs/decisions/editor-decision-log.md) forbids reaching into
 * `core/application` at all, the same way every other Vault-backed
 * capability here (resolution, suggestions) is injected as a plain
 * function rather than a concrete class reference. `FoldStateStore`
 * structurally satisfies this interface already — `MarkdownEditor.tsx`
 * (a feature-layer file, not subject to this boundary) passes the real
 * instance straight through with no adapter needed.
 */
export interface FoldStatePersistence {
  get(
    pageId: string
  ): { readonly doc: string; readonly fold: readonly number[] } | undefined;
  set(
    pageId: string,
    entry: { readonly doc: string; readonly fold: readonly number[] }
  ): void;
  /**
   * ADR-033's second amendment — the outer "collapse this whole embedded
   * note card" toggle (this file's own `collapseButton`, below) is a
   * completely different mechanism from CM6 `foldState` (it's
   * `ImageUiState.collapsed`, a plain per-position flag in the *host*
   * document's own `imageUiStateField`), so it is persisted through a
   * second, independent key — `hostPageId` (whichever document's own
   * Markdown contains this `![[...]]` reference) mapped to
   * `embeddedPageId` (`resolution.pageId`) mapped to the flag — never
   * folded into `get`/`set` above, which own only the embedded page's own
   * *internal* CM6 fold ranges.
   */
  getEmbedCollapse(
    hostPageId: string,
    embeddedPageId: string
  ): boolean | undefined;
  setEmbedCollapse(
    hostPageId: string,
    embeddedPageId: string,
    collapsed: boolean
  ): void;
}

/**
 * The nested view each rendered embed owns, by the DOM it was rendered into — not a field on the widget.
 * CodeMirror may call `toDOM` more than once on the same widget instance (an update that re-renders the line
 * without rebuilding decorations, such as the reveal highlight) and then `destroy(dom)` for the DOM it dropped,
 * possibly on an equal instance that never rendered it. A per-instance field would then point at the newest
 * render's view, so `destroy` would close the editor still on screen and leak the one it dropped.
 */
const nestedViews = new WeakMap<HTMLElement, EditorView>();

/**
 * A note embed (`![[Page]]`, `![[Page#Heading]]`) — renders the resolved
 * page's (or page section's) content through a real, nested, permanently
 * read-only CM6 `EditorView`, not a hand-built parallel DOM renderer.
 * This is a deliberate architectural choice, confirmed by direct
 * investigation (docs/decisions/editor-decision-log.md): CM6's own
 * decoration/widget system (headings, emphasis, image sizing/alignment,
 * PDF embeds, task checkboxes) is fundamentally tied to a live
 * `EditorView`/`view.state`/`view.visibleRanges` — there is no headless
 * way to produce "just the decorations." A second, hand-rolled renderer
 * would inevitably drift from the real one; a nested `EditorView`, built
 * from the exact same shared extension list `buildEditorExtensions.ts`
 * gives the top-level `MarkdownEditor` (`embed/embedLivePreview.ts`
 * constructs this widget's `extensions` from that same factory, with
 * `readOnly: true`), cannot drift, by construction.
 *
 * "Permanently read-only" is enforced twice, independently, matching
 * `createEditorView.ts`'s own two-layer contract: `readOnly: true` there
 * sets both `EditorState.readOnly`/`EditorView.editable.of(false)` (the
 * DOM/rendering layer — `contenteditable="false"`, which
 * `MarkdownEditor.css`'s note-embed rules also key their own
 * mutation-control-hiding off) and installs `blockReadOnlyEdits` (the
 * actual enforcement — a `transactionFilter` that drops any
 * doc-changing transaction unconditionally). Neither is this widget's own
 * concern; it only ever constructs the nested view with `readOnly: true`
 * and never toggles it.
 *
 * Follows `PdfEmbedWidget.ts`'s own established structure closely (a top
 * header row — title + Expand/Edit source/More actions, hover/focus-reveal
 * — above the rendered content), with three deliberate differences:
 *
 * 1. **The title is plain, non-interactive text** (`.cm-note-embed__title`,
 *    a `<span>`, never a `<button>`) — an earlier revision made it a
 *    clickable "open source note" affordance; that behavior is now the
 *    dedicated Expand control and card-level double-click instead.
 *    A single click selects the embed; a double-click anywhere on the
 *    resolved card opens its source, except on its own header buttons.
 *    The embedded document remains inert.
 * 2. **The action-button row reuses the truly shared
 *    `.cm-media-control` chrome** (`MediaFloatingControls.css`, the same
 *    button appearance `ImageWidget.ts`'s working-state controls and
 *    every broken/invalid-embed card already use) rather than a third,
 *    parallel button-chrome system the way `PdfEmbedWidget.ts`'s own
 *    self-contained `.cm-pdf-control` is. Only the row's own wrapper
 *    (`.cm-note-embed__controls`) and its read-only mutating-marker class
 *    (`.cm-note-embed-control--mutating`) are note-embed-specific — see
 *    `NoteEmbedWidget.css`'s own doc comment for why the wrapper can't
 *    just be the shared `.cm-media-controls` name (that class is
 *    unconditionally hidden inside a read-only view; Expand must survive
 *    that, matching requirement 6 below).
 * 3. **Expand opens the real source note via `getOnOpenPage`** —
 *    `pageOperations.open(pageId)`, the exact existing navigation
 *    mechanism (not an overlay, not a new preview surface) — rather than
 *    Image/PDF's own overlay-opening `getOnImageClick`/`getOnPdfEmbedClick`.
 *
 * **Edit source** reuses the exact same `imageUiState.ts`
 * (`getImageUiState`/`setImageUiState`) reveal mechanism Image/PDF already
 * establish — `ui.revealed` toggles whether `embedLivePreview.ts` renders
 * this widget as a `Decoration.replace` (collapsed) or a
 * `Decoration.widget` inserted after the still-visible raw `![[Note]]`
 * text (revealed) — never a second, parallel state system. Toggling only
 * ever edits *this* note's own Markdown text (the embed reference); the
 * source note is never touched.
 *
 * **More actions** (`NoteEmbedMoreActions.tsx`) is a note-embed-specific
 * menu — "Turn into WikiLink" (strips the leading `!`, turning
 * `![[Note]]` into `[[Note]]`, purely a text edit in this note) and
 * "Remove" (strips the whole embed via `computeEmbedRemovalRange`, the
 * same shared removal-range primitive Image/PDF already use) — never a
 * source-resource menu, since a note embed has no `VaultResource` behind
 * it at all.
 *
 * **Collapse/expand** (Phase 2, embedded-note collapse — independent of,
 * and never routed through, the outer editor's own CM6 folding
 * (`codemirror/fold/foldToggleDecoration.ts`): this widget's body is not a
 * range of the *outer* document at all, so there is no `foldService`/
 * `foldEffect`/fold state applicable to *this widget's own collapse
 * toggle* here — that claim is unchanged by ADR-033's amendment below).
 * The chevron toggles whether `content` (the nested `EditorView`'s own
 * container) is visible — a different, pre-existing mechanism from the
 * *nested view's own* CM6 fold state (ADR-033's amendment: `toDOM()`'s
 * `createEditorView({ enableFolding: true, ... })` call — since superseded:
 * the embedded document now shows no fold toggles and neither restores nor
 * persists fold state, see `toDOM()`) — collapsing hides the whole rendered
 * embed, and this caret is the only collapse control: the embedded note's
 * own heading/list/fenced-code fold toggles are not shown (`NoteEmbedWidget.css`)
 * — the header itself (icon, title, every button including this one) is never affected.
 *
 * **Positioned like the standalone fold toggle (`FoldToggleWidget.ts`),
 * not in the `controls` row with Expand/Edit source/More actions** — the
 * very first child of `header`, before the icon, sharing that widget's
 * exact `.cm-fold-toggle` class and `CARET_RIGHT_ICON`/
 * `CARET_DOWN_ICON` glyphs (imported from there rather than
 * re-hand-copied) and its `dataset.folded` hook (so the same generic
 * "stay visible while folded" CSS rule applies here for free). This is
 * still a genuinely different *mechanism* from that widget — no
 * `foldEffect`/`unfoldEffect`, no CM6 fold state, just this button's own
 * DOM mutation below — only the visual affordance is shared, because a
 * note embed's collapse reads to the user as the same kind of control as
 * a heading/list/fenced-code fold, not as a fourth peer of Expand/Edit
 * source/More actions.
 *
 * Persisted the same way `revealed` is *within the live session*, via
 * `ImageUiState.collapsed` (`imageUiState.ts`) — and, as of ADR-033's
 * second amendment, also across app restarts, via `getFoldStateStore()`'s
 * `setEmbedCollapse(hostPageId, resolution.pageId, collapsed)`, written
 * directly in the click handler below. But, unlike every other button here, this one
 * mutates the already-rendered DOM directly (`content.hidden`, this
 * button's own icon/label) instead of relying on a `toDOM()` rebuild:
 * `eq()` below deliberately excludes `collapsed`, so a collapse/expand
 * click never destroys and recreates an already-mounted nested view. An
 * initially collapsed card defers its first nested mount until expansion —
 * see `ImageUiState.collapsed`'s own doc comment for the state contract. The
 * dispatched `setImageUiState` effect exists purely so the *next* genuine
 * rebuild (triggered by some other field actually changing) reads the
 * correct `this.ui.collapsed` to set `content.hidden`'s initial value
 * from — not to drive this interaction's own visible feedback, which the
 * direct DOM mutation already provides immediately.
 *
 * Never marked `--mutating`: like Expand, collapsing changes no document
 * text and has nothing to do with the read-only/editable distinction
 * requirement 6 (below) governs — a note embedded inside another note
 * embed's own nested read-only view stays independently collapsible at
 * every depth, the same way Expand stays reachable there.
 *
 * **Read-only nested embeds** (requirement 6): when this widget itself
 * renders inside another permanently read-only note embed's own nested
 * view, Edit source and More actions must hide while Expand stays —
 * exactly Image/PDF's own established mechanism, reused verbatim, not
 * reimplemented: `editButton`/`moreActionsButton` get the
 * `.cm-note-embed-control--mutating` marker class, and
 * `mediaPresentation/embedLayout.css`'s existing
 * `.cm-content[contenteditable='false']` rule (already hiding
 * `.cm-media-controls`/`.cm-pdf-control--mutating`/
 * `.cm-invalid-embed__controls`) hides this marker too — see that CSS
 * rule's own doc comment. `embedLivePreview.ts`'s nested-extension
 * construction also stubs `onOpenNoteEmbedMenu`/leaves Edit source
 * reachable-but-hidden the same way it already stubs `onOpenImageMenu`/
 * `onOpenPdfMenu` for a nested embed — defense in depth, not the only
 * barrier (the CSS is the one requirement 6 actually depends on, same
 * caveat already recorded for Image/PDF's own reveal-toggle in the prior
 * read-only-behavior audit).
 */
export class NoteEmbedWidget extends WidgetType {
  constructor(
    /** `null` for a broken embed — the target never resolved to a real page (or resolved but was rejected for a cycle/depth reason), rendered via `renderBroken` below instead of the resolved-page working state. */
    readonly resolution: Extract<
      PageEmbedResolution,
      { status: 'resolved' }
    > | null,
    /** The raw, unresolved embed target text (`match.path` from `embedLivePreview.ts`'s own scan) — always present: the broken card's own secondary text (`renderBroken` below), and the resolved header's path beside `resolution.title`. */
    readonly path: string,
    readonly extensions: readonly Extension[] | (() => readonly Extension[]),
    readonly ui: ImageUiState,
    readonly pos: number,
    readonly to: number,
    readonly getOnOpenPage: () => ((pageId: string, heading?: string) => void) | undefined,
    readonly getOnOpenNoteEmbedMenu: () => OnOpenNoteEmbedMenu | undefined,
    /**
     * ADR-033's amendment — restores/persists CM6 fold state for this
     * embed's nested view, keyed by the *embedded* page's own `pageId`
     * (`resolution.pageId`, never the host note's). `undefined` for a
     * broken embed (`resolution === null`) — nothing to key by, so
     * `toDOM()`/`destroy()` below simply skip both restore and capture in
     * that case. Same injected-getter/freshness convention as
     * `getOnOpenPage`/`getOnOpenNoteEmbedMenu` above.
     */
    readonly getFoldStateStore: () => FoldStatePersistence | undefined,
    /**
     * ADR-033's second amendment — whichever document's own Markdown
     * contains *this* `![[...]]` reference (never the top-level session
     * root when this embed itself sits inside another embed's own nested
     * view — see `embedLivePreview.ts`'s own doc comment for how this is
     * threaded one level deeper at each recursion, the same way
     * `ancestry` already is). Used only for the collapse-toggle's own
     * `getFoldStateStore().setEmbedCollapse(hostPageId, resolution.pageId,
     * ...)` call below — the embedded page's own saved CM6 fold
     * state (`getFoldStateStore().get`/`set` above) belongs to that page opened as a page and is no longer
     * touched by this widget.
     */
    readonly hostPageId: string,
    /**
     * Whether this embed renders inside another note embed's own view (`embedLivePreview.ts`'s
     * `ancestry.depth > 0`). Drives only the flat nested presentation (`.cm-note-embed--nested`). It is
     * unrelated to whether the editor is editable: an embed at the top of a read-only page (an archived
     * note) is not nested and looks like any other top-level embed.
     */
    readonly isNested: boolean = false,
    readonly failureReason: NoteEmbedFailureReason = 'unresolved',
    readonly missingNote?: { readonly title: string; readonly getCreate?: () => (() => Promise<void>) | undefined },
    /** Host mode affects the card's collapse affordance and visibility, not nested styling. */
    readonly hostEditable?: boolean
  ) {
    super();
  }

  /**
   * Opens the embedded note's source through `getOnOpenPage` — at the embed's heading (`![[Note#Heading]]`),
   * so it scrolls to and highlights it. A whole-note embed or a block reference (`#^id`) makes the same
   * one-argument call as always.
   */
  private openSource(pageId: string): void {
    const open = this.getOnOpenPage();
    const heading = splitTargetFragment(this.path).fragment?.trim();

    if (heading && !heading.startsWith('^')) {
      open?.(pageId, heading);
    } else {
      open?.(pageId);
    }
  }

  override eq(other: NoteEmbedWidget): boolean {
    // Deliberately not comparing `extensions` (a lazy factory in the live
    // projection, evaluated only when mounting a nested editor) or the getter closures (fresh per
    // rebuild too, same freshness pattern every other widget's injected
    // callback already follows).
    //
    // Also deliberately not comparing `ui.collapsed` — see this class's
    // own "Collapse/expand" doc comment and `ImageUiState.collapsed`'s:
    // collapsing never needs a `toDOM()` rebuild (unlike `revealed`, which
    // switches between two structurally different decoration shapes), so
    // including it here would destroy and recreate the nested view on
    // every collapse/expand click for no reason — the collapse button's
    // own click handler updates the already-rendered DOM directly instead.
    if (
      this.path !== other.path ||
      this.pos !== other.pos ||
      this.to !== other.to ||
      this.isNested !== other.isNested ||
      this.hostEditable !== other.hostEditable ||
      this.failureReason !== other.failureReason ||
      this.missingNote?.title !== other.missingNote?.title ||
      !!this.missingNote?.getCreate !== !!other.missingNote?.getCreate ||
      this.ui.revealed !== other.ui.revealed ||
      this.ui.broken !== other.ui.broken
    ) {
      return false;
    }
    if (this.resolution === null || other.resolution === null) {
      return this.resolution === other.resolution;
    }
    return (
      this.resolution.pageId === other.resolution.pageId &&
      this.resolution.title === other.resolution.title &&
      this.resolution.markdown === other.resolution.markdown &&
      this.resolution.icon === other.resolution.icon &&
      this.resolution.emoji === other.resolution.emoji &&
      this.resolution.iconUrl === other.resolution.iconUrl
    );
  }

  override toDOM(view: EditorView): HTMLElement {
    const container = document.createElement('div');
    // `cm-media-block` — see `ImageWidget.ts`'s own `toDOM` doc comment
    // and `mediaPresentation/embedLayout.css`'s own doc comment for the
    // shared global media/embed block-flow contract this class enforces.
    // Deliberately the ONLY class added before branching below —
    // `cm-note-embed` is added only inside the working-state branch,
    // never here: a broken note embed renders through the shared, generic
    // `renderInvalidEmbedCard` component instead (`invalidEmbedCard.ts`),
    // which owns its own `.cm-invalid-embed` identity and must never
    // additionally claim to be a working `.cm-note-embed` it isn't — see
    // that module's own doc comment.
    container.classList.add('cm-media-block');
    markBlockRange(container, view, this.pos, this.to);
    if (!this.ui.revealed) container.dataset.embedFrom = String(this.pos);

    if (this.resolution === null) {
      return this.missingNote ? this.renderMissing(container, view) : this.renderBroken(container, view);
    }
    // Captured as a local — `this.resolution` is `readonly`, but TS can't
    // carry the null-check narrowing above into the click closures below
    // (they run later, on activation, not synchronously here).
    const resolution = this.resolution;

    // The working-state container identity — added only here, never
    // above before branching; see this method's own doc comment for why.
    container.classList.add('cm-note-embed');
    container.classList.toggle('cm-note-embed--nested', this.isNested);
    container.contentEditable = 'false';
    // `[data-menu-open]` — see `ImageWidget.ts`'s own `renderWorking` doc
    // comment and `MarkdownEditor.tsx`'s `setNoteEmbedMenuButtonOpen` for
    // the DOM-mutation mechanism this initializes; `NoteEmbedWidget.css`'s
    // own `[data-menu-open='true']` rule is what actually keeps
    // `.cm-note-embed__controls` visible while More actions is open. Not
    // meaningful for the working state here; the shared invalid card
    // independently uses the same DOM attribute for recovery actions.
    container.dataset.menuOpen = 'false';

    const header = document.createElement('div');
    header.classList.add('cm-note-embed__header');

    // The resolved page's own identity icon — its assigned emoji if it
    // has one, else its type's own canonical default icon (a daily note
    // gets its calendar icon, not the plain note glyph) — exactly
    // `AppIcon.tsx`'s own emoji-or-default rule (`shared/icon/AppIcon.tsx`),
    // reused as plain data (`resolution.icon`/`resolution.emoji`, mirroring
    // that component's own prop pair — see `PageEmbedResolution`'s own doc
    // comment) rather than a second icon system. Never both at once — the
    // emoji replaces the default icon, it doesn't sit beside it.
    const iconWrap = document.createElement('span');
    iconWrap.classList.add('cm-note-embed__icon-wrap');
    if (resolution.iconUrl) {
      iconWrap.append(createAppThumbnail({
        src: resolution.iconUrl,
        showFallbackWhileLoading: true,
        ...(resolution.emoji && { fallbackEmoji: { text: resolution.emoji, className: 'cm-note-embed__icon-wrap--emoji' } }),
        fallback: frame => {
          frame.innerHTML = PAGE_IDENTITY_ICON_BY_KIND[resolution.icon];
          frame.querySelector('svg')?.classList.add('cm-note-embed__icon');
        },
      }));
    } else if (resolution.emoji) {
      iconWrap.classList.add('cm-note-embed__icon-wrap--emoji');
      iconWrap.textContent = resolution.emoji;
    } else {
      iconWrap.innerHTML = PAGE_IDENTITY_ICON_BY_KIND[resolution.icon];
      iconWrap.querySelector('svg')?.classList.add('cm-note-embed__icon');
    }

    const titleSpan = document.createElement('span');
    titleSpan.classList.add('cm-note-embed__title');
    titleSpan.textContent = resolution.title;
    titleSpan.title = resolution.title;

    // Where the note lives: the folder part of the embed's target as written, beside the title in the invalid
    // card's own secondary-text styling (`.cm-invalid-embed__source`, shared in `invalidEmbedCard.css`). The
    // note's own name is left out — the title already shows it — and a target with no folder shows no path.
    const folderPath = embedFolderPath(this.path);

    // Title and path as one unit, like `.cm-invalid-embed__text`, so the controls stay at the row's end.
    const text = document.createElement('div');
    text.classList.add('cm-note-embed__text');
    text.append(titleSpan);

    if (folderPath !== '') {
      const pathSpan = document.createElement('span');
      pathSpan.classList.add('cm-note-embed__path');
      pathSpan.textContent = folderPath;
      pathSpan.title = folderPath;
      text.append(pathSpan);
    }

    const controls = document.createElement('div');
    controls.classList.add('cm-note-embed__controls');
    controls.contentEditable = 'false';

    const expandButton = this.makeButton(EXPAND_ICON, 'Expand', () => {
      this.openSource(resolution.pageId);
    });
    // Temporarily hidden (product decision): still built and appended so it can be shown again by
    // removing these two lines. `display: none` also takes it out of the tab order and a11y tree.
    expandButton.hidden = true;
    expandButton.style.display = 'none';
    const editButton = this.makeButton(
      EDIT_ICON,
      this.ui.revealed ? 'Hide source' : 'Edit source',
      () => {
        if (view.state.readOnly || !view.state.facet(EditorView.editable)) return;
        const revealing = !this.ui.revealed;
        view.dispatch({
          effects: setImageUiState.of({
            pos: this.pos,
            to: this.to,
            state: { ...this.ui, revealed: revealing },
          }),
          selection: revealing ? EditorSelection.cursor(this.to) : undefined,
          scrollIntoView: revealing,
        });
      }
    );
    const openMenu = (point?: MenuPoint) => {
      this.getOnOpenNoteEmbedMenu()?.({
        anchor: moreActionsButton,
        pageId: resolution.pageId,
        pos: this.pos,
        to: this.to,
        point,
      });
    };
    const moreActionsButton = this.makeButton(MORE_ICON, 'More actions', () => openMenu());
    attachMediaContextMenu(container, view, moreActionsButton, () => ({ from: this.pos, to: this.to }),
      () => !!this.getOnOpenNoteEmbedMenu(), openMenu, { kind: 'note', pageId: resolution.pageId }, moreActionsButton);
    // `--mutating` distinguishes the two content-changing controls (Edit
    // source reveals editable raw Markdown; More actions includes Turn
    // into WikiLink/Remove) from Expand (pure navigation, opens the real
    // source note) — see this class's own doc comment, requirement 6.
    editButton.classList.add('cm-note-embed-control--mutating');
    moreActionsButton.classList.add('cm-note-embed-control--menu');

    const content = document.createElement('div');
    content.classList.add('cm-note-embed__content');
    // Behaviour, not presentation: an embed in a non-editable view (inside another embed, or at the top of a
    // read-only page such as an archived note) has no collapse caret and is always expanded; its saved collapse
    // state is left untouched in the store, just not applied here. The flat nested look is a separate signal,
    // `this.isNested` (the `.cm-note-embed--nested` class), so a read-only page's embeds still get the card styling.
    const nested = !(this.hostEditable ?? (!view.state.readOnly && view.state.facet(EditorView.editable)));
    const collapsed = !nested && this.ui.collapsed;
    content.hidden = collapsed;
    container.classList.toggle('cm-note-embed--collapsed', collapsed);

    // The DOM owns one nested view, mounted only when its body is first
    // visible. A later collapse keeps that view for immediate re-expansion.
    // Read-only hosts are always expanded and still mount immediately.
    const ensureNestedView = () => {
      if (nestedViews.has(container)) return;
      const nestedView = createEditorView({
        doc: trimEmptyEdgeLines(resolution.markdown),
        parent: content,
        readOnly: true,
        enableFolding: true,
        extensions: typeof this.extensions === 'function' ? this.extensions() : this.extensions,
      });
      nestedViews.set(container, nestedView);
    };

    // The rendered note body is a single, inert object: links, tags, dates,
    // nested media, code controls and text selection inside it have no
    // independent interaction. A primary click selects the whole embed;
    // a double-click opens the source note. Header controls remain separate.
    const isNoteEmbedContentEvent = (event: PointerEvent | MouseEvent): boolean => {
      const target = event.target;
      return (
        target instanceof Node &&
        content.contains(target) &&
        event.button === 0 &&
        !event.defaultPrevented
      );
    };

    // Use capture-phase handlers on the body so nested CodeMirror widgets
    // and rendered links cannot handle the pointer/click before the embed.
    content.addEventListener(
      'pointerdown',
      (event) => {
        if (!isNoteEmbedContentEvent(event)) return;
        event.preventDefault();
        event.stopPropagation();
        selectEmbedObject(view, this.pos, this.to, event);
      },
      true
    );
    content.addEventListener(
      'mousedown',
      (event) => {
        if (!isNoteEmbedContentEvent(event)) return;
        event.preventDefault();
        event.stopPropagation();
      },
      true
    );
    content.addEventListener(
      'click',
      (event) => {
        if (!isNoteEmbedContentEvent(event)) return;
        event.preventDefault();
        event.stopPropagation();
      },
      true
    );
    // Own double-click navigation once at the card boundary, before any
    // nested editor/widget can consume it. Only this card's own header
    // buttons are exempt; everything inside its content is inert.
    container.addEventListener(
      'dblclick',
      (event) => {
        const target = event.target;
        if (!(target instanceof Element) || event.button !== 0 || event.defaultPrevented) return;
        if (header.contains(target) && target.closest('button')) return;
        event.preventDefault();
        event.stopPropagation();
        this.openSource(resolution.pageId);
      },
      true
    );

    // See this class's own "Collapse/expand" doc comment — direct DOM
    // mutation (`content.hidden`, this button's own icon/label/aria-label/
    // `dataset.folded`) is the actual, immediate effect; `setImageUiState`
    // only persists the fact for whenever this widget genuinely rebuilds
    // next.
    //
    // Built like `FoldToggleWidget.toDOM()`, not `makeButton()` — a plain
    // `.cm-fold-toggle` button, not `.cm-media-control`, and placed as
    // `header`'s own first child (below), not appended to `controls`.
    //
    // Labeled "Collapse/Expand note", not the bare "Collapse"/"Expand"
    // `FoldToggleWidget` itself uses — `expandButton` above already owns
    // the unqualified "Expand" label for a *different* action (navigate to
    // the real source note), and both controls are reachable in the same
    // header at once, so a bare, identical label on two different buttons
    // would be a genuine accessibility ambiguity, not a cosmetic one.
    const collapseButton = createEditorWidgetButton();
    collapseButton.className = 'cm-fold-toggle';
    collapseButton.dataset.folded = String(this.ui.collapsed);
    const setCollapseButtonLabel = (collapsed: boolean) => {
      const label = collapsed ? 'Expand note' : 'Collapse note';
      collapseButton.setAttribute('aria-label', label);
      collapseButton.title = label;
      collapseButton.innerHTML = collapsed ? CARET_RIGHT_ICON : CARET_DOWN_ICON;
    };
    setCollapseButtonLabel(this.ui.collapsed);
    collapseButton.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    collapseButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (view.state.readOnly || !view.state.facet(EditorView.editable)) return;
      const collapsing = !content.hidden;
      content.hidden = collapsing;
      container.classList.toggle('cm-note-embed--collapsed', collapsing);
      collapseButton.dataset.folded = String(collapsing);
      setCollapseButtonLabel(collapsing);
      if (!collapsing) {
        ensureNestedView();
        const nestedView = nestedViews.get(container);
        if (nestedView) {
          resumeNestedPresentation(nestedView);
          nestedView.requestMeasure();
        }
      }
      view.dispatch({
        effects: setImageUiState.of({
          pos: this.pos,
          to: this.to,
          state: { ...this.ui, collapsed: collapsing },
        }),
      });
      // ADR-033's second amendment: written immediately, at the click
      // itself — unlike CM6 fold state (only capturable at `destroy()`),
      // this toggle already has a discrete user-action moment, so there's
      // no need to wait for a rebuild/teardown that may never come before
      // the host note closes (`eq()` deliberately excludes `collapsed`,
      // so this widget instance can live for the rest of the session).
      this.getFoldStateStore()?.setEmbedCollapse(
        this.hostPageId,
        resolution.pageId,
        collapsing
      );
    });

    // Expand, then Edit source, then More actions — unchanged order,
    // matching `PdfEmbedWidget.ts`'s own corrected control order.
    // Collapse/expand is no longer part of this row — see above.
    controls.append(expandButton, editButton, moreActionsButton);

    // The fold toggle is `header`'s own first child — the same
    // "belongs at the very start of the construct it owns" position
    // every other fold toggle in this codebase already uses (before the
    // `#`/marker/opening fence), here meaning before the identity icon.
    header.append(...(nested ? [] : [collapseButton]), iconWrap, text, controls);

    container.append(header, content);

    // `enableFolding: true` alongside `readOnly: true` still installs the fold extensions the shared fenced-code
    // hover handlers (Copy / More actions reveal) ride on, but the embedded document shows no fold toggles
    // (`NoteEmbedWidget.css`): the header caret is the only collapse control, and the source note's saved
    // folds are neither restored here nor overwritten by `destroy()` — they belong to the note opened as a page.
    if (!collapsed) ensureNestedView();

    // The body has its own capture-phase handlers. The card frame and
    // header must select the same object, without intercepting controls.
    container.addEventListener('mousedown', (event) => {
      if (event.target instanceof Element && !event.target.closest('button')) event.preventDefault();
    });
    container.addEventListener('pointerdown', (event) => {
      if (!(event.target instanceof Element) || event.button !== 0 || event.defaultPrevented || event.target.closest('button')) return;
      event.preventDefault();
      event.stopPropagation();
      selectEmbedObject(view, this.pos, this.to, event);
    });

    return container;
  }

  /**
   * The non-renderable note state — missing target, repeated ancestor or
   * nesting-depth exhaustion — rendered via
   * the exact shared `renderInvalidEmbedCard` component (`invalidEmbedCard.ts`)
   * `ImageWidget.ts`/`PdfEmbedWidget.ts`'s own `renderBroken` already use —
   * never a separate, duplicated invalid-card implementation. Only the icon
   * (shared system icon) and reason-specific title (overriding the
   * shared default `"Unable to load"` — see `invalidEmbedCard.ts`'s own
   * `title` option doc comment) are note-specific; `source` is `this.path`,
   * the original reference text itself. Root recovery actions can edit,
   * convert or remove this occurrence; never working media sizing actions.
   */
  /** A well-formed missing note is not an invalid asset. Creation is explicit and editable-host only. */
  private renderMissing(container: HTMLElement, view: EditorView): HTMLElement {
    container.classList.add('cm-note-embed', 'cm-note-embed--missing');
    container.classList.toggle('cm-note-embed--nested', this.isNested);
    container.contentEditable = 'false';
    const header = document.createElement('div');
    header.className = 'cm-note-embed__header';
    const icon = document.createElement('span');
    icon.className = 'cm-note-embed__icon-wrap';
    icon.innerHTML = PAGE_IDENTITY_ICON_BY_KIND.note;
    icon.querySelector('svg')?.classList.add('cm-note-embed__icon');
    const text = document.createElement('div');
    text.className = 'cm-note-embed__text';
    const title = document.createElement('span');
    title.className = 'cm-note-embed__title';
    title.textContent = this.missingNote!.title;
    title.title = this.path;
    text.append(title);
    const folder = embedFolderPath(this.path);
    if (folder) {
      const path = document.createElement('span');
      path.className = 'cm-note-embed__path';
      path.textContent = folder;
      path.title = folder;
      text.append(path);
    }
    header.append(icon, text);
    const editable = !view.state.readOnly && view.state.facet(EditorView.editable) && !this.isNested;
    const body = document.createElement('div');
    body.className = 'cm-note-embed__missing-body';
    const hint = document.createElement('span');
    hint.className = 'cm-note-embed__missing-hint';
    hint.textContent = 'Note doesn’t exist yet';
    body.append(hint);
    let createAction: (() => void) | undefined;
    let canCreate: (() => boolean) | undefined;
    if (editable && this.missingNote?.getCreate) {
      const { button: create, label } = createTextButton('Create', { variant: 'outline', size: 'small', className: 'cm-note-embed__create cm-note-embed-control--mutating' });
      create.tabIndex = -1;
      create.setAttribute('aria-label', 'Create note');
      create.addEventListener('pointerdown', event => event.stopPropagation());
      create.addEventListener('mousedown', event => { event.preventDefault(); event.stopPropagation(); });
      const resolveCreate = () => view.state.readOnly || !view.state.facet(EditorView.editable) ||
        create.disabled || !container.isConnected ? undefined : this.missingNote?.getCreate?.();
      canCreate = () => !!resolveCreate();
      createAction = () => {
        const action = resolveCreate();
        if (!action) return;
        create.disabled = true;
        label.textContent = 'Creating…';
        // The host reports write failures; restore the control for retry if the target has not resolved.
        void action().catch(() => {}).finally(() => {
          create.disabled = false;
          label.textContent = 'Create';
        });
      };
      create.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        createAction?.();
      });
      body.append(create);
    }
    if (editable) {
      const controls = document.createElement('div');
      controls.className = 'cm-note-embed__controls cm-note-embed-control--mutating';
      const onRemove = () => removeEmbedAtWidget(view, container);
      const onEdit = () => this.toggleMissingSource(view);
      const editLabel = this.ui.revealed ? 'Hide source' : 'Edit source';
      controls.append(
        this.makeButton(TRASH_ICON, 'Remove embed', onRemove),
        this.makeButton(EDIT_ICON, editLabel, onEdit),
      );
      appendInvalidEmbedMenu(controls, container, view, {
        editLabel, onEdit, onRemove, onCreate: createAction, canCreate,
        onConvert: () => commitNoteEmbedToWikiLink(view, container),
      });
      header.append(controls);
    }
    container.append(header, body);
    container.addEventListener('mousedown', event => {
      if (event.target instanceof Element && !event.target.closest('button')) event.preventDefault();
    });
    container.addEventListener('pointerdown', event => {
      if (!(event.target instanceof Element) || event.button !== 0 || event.defaultPrevented || event.target.closest('button')) return;
      event.preventDefault();
      event.stopPropagation();
      selectEmbedObject(view, this.pos, this.to, event);
    });
    return container;
  }

  private toggleMissingSource(view: EditorView): void {
    if (view.state.readOnly) return;
    const revealing = !this.ui.revealed;
    view.dispatch({
      effects: setImageUiState.of({ pos: this.pos, to: this.to, state: { ...this.ui, revealed: revealing } }),
      selection: revealing ? EditorSelection.cursor(this.to) : undefined,
      scrollIntoView: revealing,
    });
  }

  private renderBroken(container: HTMLElement, view: EditorView): HTMLElement {
    container.dataset.invalidNoteEmbed = 'true';
    renderInvalidEmbedCard(container, {
      view,
      onConvert: () => commitNoteEmbedToWikiLink(view, container),
      icon: systemIconSvg(this.failureReason === 'cycle' ? 'refresh' : 'note'),
      title: this.failureReason === 'cycle'
        ? 'Circular embed'
        : this.failureReason === 'depth-limit'
          ? 'Embed depth limit reached'
          : 'Note not found',
      source: this.path,
      removeLabel: 'Remove embed',
      onRemove: () => {
        removeEmbedAtWidget(view, container);
      },
      editLabel: this.ui.revealed ? 'Hide source' : 'Edit source',
      onEdit: () => {
        const revealing = !this.ui.revealed;
        view.dispatch({
          effects: setImageUiState.of({
            pos: this.pos,
            to: this.to,
            state: { ...this.ui, revealed: revealing },
          }),
          selection: revealing ? EditorSelection.cursor(this.to) : undefined,
          scrollIntoView: revealing,
        });
      },
    });

    container.addEventListener('mousedown', (event) => {
      if (event.target instanceof Element && event.target.closest('button') === null) {
        event.preventDefault();
      }
    });
    container.addEventListener('pointerdown', (event) => {
      if (!(event.target instanceof Element) || event.button !== 0 || event.defaultPrevented || event.target.closest('button')) return;
      event.preventDefault();
      event.stopPropagation();
      selectEmbedObject(view, this.pos, this.to, event);
    });

    return container;
  }

  override destroy(dom: HTMLElement): void {
    // The view rendered into `dom` — see `nestedViews`. No-op for a broken or never-expanded embed. The
    // embedded document's fold state is deliberately not captured: see `toDOM()`.
    const view = nestedViews.get(dom);
    if (!view) {
      return;
    }
    nestedViews.delete(dom);
    view.destroy();
  }

  override ignoreEvent(): boolean {
    return false;
  }

  /** Builds one floating control button using the shared `.cm-media-control` chrome (`MediaFloatingControls.css`) — the same visual system `ImageWidget.ts`'s own working-state controls use, not a note-embed-specific button style. */
  private makeButton(
    iconHtml: string,
    label: string,
    onActivate: () => void
  ): HTMLButtonElement {
    const button = createEditorWidgetButton();
    button.classList.add('cm-media-control');
    button.setAttribute('aria-label', label);
    button.title = label;
    button.innerHTML = iconHtml;
    button.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      onActivate();
    });
    return button;
  }
}
