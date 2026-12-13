import { attachMediaContextMenu } from '../mediaPresentation/mediaContextMenu';
import type { MenuPoint } from '@components/menu/MenuAnchor';
import { createEditorWidgetButton } from '../editorFocus';
import { createBlockControlButton } from '../mediaPresentation/createBlockControlButton';
import { MORE_ICON } from '../mediaPresentation/embedControlIcons';
import { mediaResourceRequestUrl } from '@shared/helpers/mediaResourceRequestUrl';
import { loadImageElement } from '@shared/image/loadImageElement';
import { imageQualityRegistry } from '@shared/image/imageQualityRegistry';
import { unsplashInitialDisplayUrl, unsplashDisplayMaxWidth, unsplashDisplayUpgradeUrl } from '@core/integrations/unsplash/unsplashAttribution';
import { markBlockRange } from '../blockRangeSelection';
import { EditorSelection, type EditorState } from '@codemirror/state';
import { WidgetType, EditorView } from '@codemirror/view';

import './ImageWidget.css';
import { removeEmbedAtWidget } from '../mediaPresentation/embedRemovalRange';
import { EDIT_ICON, renderInvalidEmbedCard } from '../mediaPresentation/invalidEmbedCard';
import {
  findEnclosingImageNode,
  getImageUiState,
  setImageUiState,
  type ImageUiState,
} from './imageUiState';
import { scanImage } from './imageScanner';
import {
  applyMediaAlignment,
  applyMediaHeight,
  applyMediaWidth,
  disconnectMediaWidthObserver,
  flipDimensionTransition,
  hasPendingDimensionTransitions,
  measureBox,
  type ResizeObserverHolder,
} from '../mediaPresentation/mediaLayoutStyle';
import type { ImagePresentation } from '../mediaPresentation/mediaPresentationModel';
import { attachImageResizeHandle } from './imageResizeHandle';
import { cancelMediaResize, isMediaResizeActive } from '../mediaPresentation/mediaResizeGesture';
import { selectAtomicBlock, semanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { atomicBlockForSource } from '../semanticBlockSelection/semanticBlockRanges';
import { selectEmbedObject } from '../embed/embedObjectSelection';
import { completeMediaViewingGesture, trackMediaViewingClick } from '../mediaPresentation/mediaViewingSelection';

// Temporary icons only (per this change's own scope) — plain inline SVG
// following TaskCheckboxWidget.ts's exact established convention for
// hand-built icons inside a CodeMirror widget's raw DOM (no React tree
// available here): 16x16 viewBox, `fill="none"`, `stroke="currentColor"`,
// round caps/joins. Not the app's real icon system
// (`shared/icon/iconRegistry.ts`) — that system emits React components,
// which cannot be mounted inside a `WidgetType`'s plain DOM (unlike
// ImageOptionsMenu.tsx's own menu items, which are real React and do use
// AppIcon). The More actions glyph is shared through embedControlIcons.ts.

// TRASH_ICON/EDIT_ICON now live
// in `invalidEmbedCard.ts` — TRASH_ICON shared with `PdfEmbedWidget.ts`'s
// own Delete button (deleting is never media-specific); EDIT_ICON shared
// with this file's own working-state Edit source button (`makeEditButton`,
// below) and `PdfEmbedWidget.ts`'s equivalent — same glyph either way.

const IMAGE_ICON =
  '<svg viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M14 9.5V11C14 12.6569 12.6569 14 11 14H5M14 9.5V5C14 3.34315 12.6569 2 11 2H5C3.34315 2 2 3.34315 2 5V11C2 12.6569 3.34315 14 5 14M14 9.5C11.8277 7.87077 8.73272 8.40092 7.2265 10.6603L5 14" stroke="currentColor" stroke-linecap="round"/><path d="M5.66666 6.66675C6.21895 6.66675 6.66666 6.21903 6.66666 5.66675C6.66666 5.11446 6.21895 4.66675 5.66666 4.66675C5.11438 4.66675 4.66666 5.11446 4.66666 5.66675C4.66666 6.21903 5.11438 6.66675 5.66666 6.66675Z" fill="currentColor" stroke-linecap="round"/></svg>';

/**
 * `copyUrl` mirrors `OpenImageMenuParams.copyUrl` below — present (and a
 * vault-relative path) only for a local Resource embed, `undefined` for a
 * standard Markdown image (whose `url` already *is* the value to resolve
 * against). This is the one piece of information `ImageOverlay` needs to
 * ask "does this image have a `VaultResource` behind it" without this
 * widget/the editor layer ever resolving that question itself — see
 * `MarkdownEditor.tsx`'s own `onImageClickRef` for where `copyUrl ?? url`
 * gets handed to the injected `resolveImageResource`.
 */
export type OnImageClick = (
  url: string,
  alt: string,
  copyUrl?: string
) => void;

export interface OpenImageMenuParams {
  readonly anchor: HTMLElement;
  readonly point?: MenuPoint;
  /** The Image node's own `[from, to)` — `imageDeletion.ts`/the Delete action need both. */
  readonly pos: number;
  readonly to: number;
  /** Already-resolved alt/url — Copy link/Set as cover image use these directly, no re-parsing of the raw source needed. */
  readonly alt: string;
  readonly url: string;
  /**
   * What Copy link/Set as cover image should actually use, when it differs
   * from `url` — added for local Resource embeds (embed/embedLivePreview.ts),
   * whose `url` is a resolved, loadable file URL (what `<img src>` needs)
   * but whose Copy link/Set-as-cover value must stay the vault-relative
   * embed path (`Assets/hero.png`, the same text written between the
   * embed's own `![[...]]` brackets) — never the resolved absolute
   * filesystem URL. `undefined` for a standard Markdown image, where `url`
   * already *is* the vault-relative-or-external value the Markdown itself
   * carries, so there is nothing to distinguish.
   */
  readonly copyUrl?: string;
}
export type OnOpenImageMenu = (params: OpenImageMenuParams) => void;

/**
 * What a probe (`ImageWidget.probeForRecovery`) should treat as "the
 * currently-valid image source at this position," or `null` if none
 * exists any more. Injected via `getCurrentSource` below rather than
 * hardcoded, so `ImageWidget` itself never needs to know whether it's
 * rendering a standard Markdown `![alt](url)` image or a local Resource
 * `![[path]]` embed — `currentImageSource` (below) is the standard-Markdown-
 * Image implementation every existing call site (`imageLivePreview.ts`)
 * already passes; `embedLivePreview.ts` injects a different one that
 * re-resolves through `resolveResourceEmbed()`/an `Embed` node instead,
 * without duplicating any lookup logic here.
 */
export interface CurrentImageSource {
  readonly url: string;
  readonly resourceKey?: string;
  /** The node's own current `to`, re-resolved fresh — see probeForRecovery's own doc comment for why this must never be the widget's stale, construction-time `to`. */
  readonly to: number;
}

export type GetCurrentImageSource = (state: EditorState, pos: number) => CurrentImageSource | null;

// The mounted DOM, not a disposable WidgetType value, owns async listeners.
// CM6 may reuse the same DOM across equal widgets and updateDOM patches.
const imageLoadLifetimes = new WeakMap<HTMLElement, AbortController>();

// A successful recovery may hand its already-loaded element to the exact
// replacement widget during the synchronous broken-state dispatch. This is
// not a URL cache: unconsumed handoffs expire when that dispatch returns.
interface RecoveredImageHandoff {
  readonly doc: EditorState['doc'];
  readonly pos: number;
  readonly to: number;
  readonly url: string;
  readonly resourceKey?: string;
  readonly isEmbed: boolean;
  readonly image: HTMLImageElement;
}
const recoveredImageHandoffs = new WeakMap<EditorView, RecoveredImageHandoff>();

/**
 * The default `GetCurrentImageSource` for a standard Markdown `![alt](url)`
 * image — extracted verbatim from what `probeForRecovery` used to inline
 * directly, so this is the exact same re-verification logic, now shared
 * behind one small seam instead of assumed inside the widget itself.
 */
export function currentImageSource(state: EditorState, pos: number): CurrentImageSource | null {
  const node = findEnclosingImageNode(state, pos);
  if (!node || node.from !== pos) {
    return null;
  }
  const raw = state.sliceDoc(node.from, node.to);
  const match = scanImage(raw);
  return match ? { url: match.url, to: node.to } : null;
}

/**
 * The rendered form of a native Markdown `![alt](url)` image. Always
 * renders the image (and its controls) regardless of selection — see
 * `imageLivePreview.ts`'s own doc comment for why Image is a deliberate
 * exception to the shared reveal-on-engagement contract, and
 * `imageUiState.ts` for where `revealed`/`displayMode`/`broken` actually
 * live (the options menu's own open/closed state deliberately does *not*
 * live there — see that file's doc comment for why, and `toDOM`'s own
 * `menuOpen`-related comments below for the DOM-mutation mechanism that
 * replaces it).
 *
 * This one widget class serves both of `imageLivePreview.ts`'s decoration
 * shapes: the at-rest `Decoration.replace` (source hidden, this is the
 * only rendered form) and the revealed `Decoration.widget` inserted after
 * the raw source (source visible above, this renders below) — the widget
 * itself doesn't know or care which; both need the exact same rendered
 * content (working *or* broken), which is why there is still only one
 * widget class here, not two.
 *
 * **Edit source (2026-09-02 UX baseline, items 3–4)**: revealing the
 * source also places a plain caret — never a range selection — at the
 * Image node's own `to` (the end of its raw Markdown), via the same
 * `dispatch` call that flips `revealed` on, so the two never visibly
 * happen out of order. Auto-hide when the caret later leaves the image's
 * own line is `imageUiStateField.update`'s own responsibility
 * (`imageUiState.ts`), not this widget's — this file only ever turns
 * `revealed` on/off in direct response to the edit button's own click.
 * The working state's own floating control is `makeEditButton` (below);
 * the broken card builds the same toggle inline via `invalidEmbedCard.ts`'s
 * plain `onEdit` callback (`renderBroken`'s own call site) — two small,
 * identical dispatch bodies rather than one shared private method, since
 * the shared card component takes plain callbacks, not this widget's own
 * button-building internals.
 *
 * **Broken/invalid image (2026-09-02 UX baseline, "Broken / Invalid Image
 * UX")**: `toDOM` renders one of two entirely different subtrees depending
 * on `this.ui.broken` (`imageUiState.ts`'s own doc comment covers exactly
 * when/how that flips, and why it's safe to store in CM6 state unlike
 * `menuOpen`). Broken:
 * - Shows a dedicated `.cm-invalid-embed` representation (broken-image icon
 *   + a static "Unable to load" label + the exact invalid reference — the
 *   vault-relative path or URL that failed) instead of an `<img>` — never
 *   the *native* (browser-drawn) broken-image icon, never the plain
 *   `tok-link`-styled fallback an earlier revision of this file used
 *   (superseded: that version lost the controls entirely, which this UX
 *   explicitly still wants, just
 *   trimmed down).
 * - Controls contain Edit source + Delete, plus root recovery More actions — no size button, so no
 *   `OnOpenImageMenu` call is ever wired up for a broken image, and no
 *   size/options menu can ever open for one.
 * - Nothing in the broken representation opens `ImageOverlay` — there is
 *   no `imageButton`/`getOnImageClick()` wiring in this branch at all, not
 *   a guard that happens to suppress it.
 * - Remove is a real, direct action here (unlike the working state, where
 *   Remove only ever lives inside `ImageOptionsMenu`) — computed via the
 *   exact same `computeEmbedRemovalRange` helper `MarkdownEditor.tsx`'s
 *   own `handleRemoveImage` calls for the working state, dispatched
 *   directly against `view` from this widget. One implementation, two
 *   entry points — never a second removal-range algorithm. Only ever
 *   edits this note's own Markdown text, never the underlying resource
 *   (see `embedRemovalRange.ts`'s own doc comment for the Remove-vs-Archive
 *   product rule).
 */
export class ImageWidget extends WidgetType {
  constructor(
    readonly alt: string,
    readonly url: string,
    readonly ui: ImageUiState,
    /** The Image node's own `from` — the stable key `imageUiState.ts` uses to address this occurrence, and half of the range `imageDeletion.ts`'s Delete action needs. */
    readonly pos: number,
    /** The Image node's own `to` — the other half of the range Delete needs; also what the revealed-state block widget is anchored after (`imageLivePreview.ts`), and where the caret lands on reveal. */
    readonly to: number,
    /**
     * Stable getters (mirror `ResolveWikiLink`'s own injected-getter
     * shape) — read fresh inside each button's own click listener, never
     * resolved once and baked into this widget. Deliberately excluded
     * from `eq()`, same as `WikiLinkWidget`/`TagWidget` exclude their own
     * injected resolvers — each getter's identity is constant for the
     * extension's whole lifetime (closed over once in
     * `imageLivePreview()`), never a signal that the widget's own
     * rendered content changed.
     */
    readonly getOnImageClick: () => OnImageClick | undefined,
    readonly getOnOpenImageMenu: () => OnOpenImageMenu | undefined,
    /**
     * See `CurrentImageSource`'s own doc comment. Defaults to
     * `currentImageSource` (standard Markdown Image re-verification) so
     * every pre-existing construction site keeps compiling and behaving
     * identically unchanged.
     */
    readonly getCurrentSource: GetCurrentImageSource = currentImageSource,
    /** See `OpenImageMenuParams.copyUrl`'s own doc comment. */
    readonly copyUrl?: string,
    /**
     * Persisted width/alignment (resize milestone) — `mode` is
     * deliberately never read off this for rendering; `this.ui.displayMode`
     * stays the single source of truth for which mode is showing (see
     * `imageUiState.ts`'s own `getImageUiState` doc comment for how that
     * field now seeds itself from this same presentation's `mode` when no
     * ephemeral entry exists yet — this widget never needs to reconcile
     * two different "current mode" values because only one is ever read).
     * Defaulted so every pre-existing construction site (tests included)
     * keeps compiling unchanged.
     */
    readonly presentation: ImagePresentation = { width: 11, height: null, alignment: 'left', mode: 'fill' },
    /** True only for ![[...]] resource embeds; standard Markdown images remain unchanged. */
    readonly isEmbed: boolean = false,
    /** Snapshot-only neutral reference: no image request, probe or recovery. */
    readonly referenceOnly: boolean = false,
    /** Opaque local resource observation identity; never written into Markdown or copied references. */
    readonly resourceKey?: string
  ) {
    super();
  }

  /**
   * Owns the live pixel-width `ResizeObserver` `applyMediaWidth` creates
   * for a non-default numeric width (`mediaPresentationModel.ts`'s
   * `width` encoding: 1–10 proportional, 11 = default/full, 12+ pixel) —
   * see that function's own doc comment. Applied to the *container*, for
   * both Fill and Fit alike (the custom-width feature is mode-agnostic —
   * only the container's own height/crop behavior differs by mode, per
   * `.cm-image-container--fill`/`--fit` in MarkdownEditor.css). Never a
   * drag/pointer interaction — purely a static value read from the
   * persisted Markdown; the observer here only ever reacts to the
   * *editor's* own column resizing, not a user resize gesture. Disconnected
   * in `destroy()`; a fresh one is created per `toDOM()` call, never
   * shared across widget instances.
   */
  private readonly widthObserver: ResizeObserverHolder = { current: null };

  override eq(other: ImageWidget): boolean {
    return (
      this.alt === other.alt &&
      this.url === other.url &&
      this.resourceKey === other.resourceKey &&
      this.copyUrl === other.copyUrl &&
      this.pos === other.pos &&
      this.to === other.to &&
      this.isEmbed === other.isEmbed &&
      this.referenceOnly === other.referenceOnly &&
      this.ui.revealed === other.ui.revealed &&
      this.ui.displayMode === other.ui.displayMode &&
      this.ui.broken === other.ui.broken &&
      this.presentation.width === other.presentation.width &&
      this.presentation.height === other.presentation.height &&
      this.presentation.alignment === other.presentation.alignment
    );
  }

  /**
   * The CM6 "lightweight DOM update" pattern (`WidgetType.updateDOM`,
   * called on the *new* widget instance with the *old* DOM and the *old*
   * widget instance as `from`) — this is what actually fixes the
   * Fill↔Fit/width/alignment flicker, not `eq()`. `eq()` still correctly
   * returns `false` whenever presentation changes (the render genuinely
   * needs to differ), which is what makes CM6 consider replacing the
   * widget at all; without overriding `updateDOM`, `WidgetType`'s own
   * default (`return false`) would force CM6 straight to
   * `destroy(oldDom)` + a fresh `toDOM()` for every single presentation
   * change — a real DOM teardown/rebuild (a new container, a new
   * `<img>`, a fresh probe-then-mount cycle), which is the actual
   * mechanism behind "the image disappears and then renders again."
   *
   * Handles only the narrow case that's actually safe to patch in place:
   * a working→working update (never a broken transition either
   * direction — `renderBroken`'s own probe/DOM shape is different enough
   * not to worth special-casing) where alt/url/copyUrl/pos/`revealed`
   * are all unchanged (the source end may shift) — i.e. *only* `presentation`/`ui.displayMode`
   * differ. Anything else returns `false`, falling back to the normal,
   * fully-safe rebuild path (still correct, just not fast) — content
   * edits, reveal toggling, and broken/recovery all keep behaving
   * exactly as before this method existed.
   */
  override updateDOM(dom: HTMLElement, view: EditorView, from: ImageWidget): boolean {

    // Deliberately does NOT compare `this.to`/`from.to` — the node's own
    // `to` legitimately shifts on a pure presentation update (`{6}` vs
    // `{620}` vs no pipe segment at all are different text lengths), so
    // requiring equality here would make this method never fire for the
    // exact case it exists to handle. `pos` (`from`, in Lezer's sense —
    // unfortunately named the same as this parameter) never moves for a
    // presentation-only edit, so it stays a safe same-node-identity check
    // on its own. See `makeEditButton`'s own doc comment for how every
    // *other* piece of this DOM that still needs an accurate `to` reads
    // it live off `container.dataset.nodeTo` instead of a captured field,
    // precisely because this method reuses `dom`/`this` are the ones the
    // page keeps, not `from`.
    if (
      this.referenceOnly ||
      from.referenceOnly ||
      this.ui.broken ||
      from.ui.broken ||
      this.alt !== from.alt ||
      this.url !== from.url ||
      this.resourceKey !== from.resourceKey ||
      this.copyUrl !== from.copyUrl ||
      this.isEmbed !== from.isEmbed ||
      this.pos !== from.pos ||
      this.ui.revealed !== from.ui.revealed
    ) {
      return false;
    }

    const container = dom;
    cancelMediaResize(container);
    const img = container.querySelector<HTMLImageElement>('img.tok-image');
    // A pending probe belongs to this same DOM lifetime. There is no
    // mounted image to animate yet, but its container can be patched.
    if (!img && (!container.querySelector('.cm-image-button') ||
        imageLoadLifetimes.get(container)?.signal.aborted !== false)) {
      return false;
    }

    // Keeps every existing control's own live `to` reader
    // (`container.dataset.nodeTo`, set up in `renderWorking`) current —
    // without this, Edit-source/the size button would keep dispatching
    // against the *old*, now-shifted position.
    container.dataset.nodeTo = String(this.to);
    markBlockRange(container, view, this.pos, this.to);

    // `from`'s own live-width `ResizeObserver` (if any — only a 12+ pixel
    // width ever creates one) would otherwise leak: `this` is a brand-new
    // instance with its own, currently-empty `widthObserver`, so nothing
    // would ever disconnect `from`'s the way `destroy()` normally would
    // — except `destroy()` is never called here (the DOM, and therefore
    // ownership, transfers to `this` without a teardown).
    disconnectMediaWidthObserver(from.widthObserver);

    if (!img) {
      // No loaded image geometry to interpolate. Keep the detached probe
      // and its listeners alive, and apply the latest persisted layout.
      this.applyWorkingLayout(container, view);
      return true;
    }

    // Self-heals a stale inline `height` pin from a *previous* FLIP cycle
    // before measuring anything (2026-09, real bug — confirmed live in
    // WebKit/Tauri's own webview, not reproducible in Chromium or jsdom).
    // `flipDimensionTransition`'s own cleanup (`mediaLayoutStyle.ts`) only
    // ever runs in response to a `transitionend`/`transitioncancel` event
    // — but WebKit does not reliably fire *either* event for this
    // container's own `height` transition specifically (confirmed by
    // directly instrumenting all four transition events live: `<img>`'s
    // own height transition settles and cleans up every time; the
    // *container's* does not, non-deterministically, with no interruption
    // or rapid toggling involved). `width` never showed this symptom only
    // because `applyMediaWidth` (below) unconditionally re-asserts the
    // correct width on every single call regardless of FLIP's own pin
    // state — width is self-healing every call; height had no equivalent,
    // so a single missed cleanup event left it stuck forever.
    //
    // Reapplying `from`'s own authoritative height (`applyMediaHeight`,
    // resize milestone — this used to be a blind
    // `container.style.removeProperty('height')`) gives the same
    // self-heal — any stale FLIP pin is unconditionally overwritten
    // either way — while also correctly seeding the `startContainer`
    // measurement below from the *actual* previous persisted Fill height
    // rather than always the CSS default (400px): a blind clear would
    // have measured "start" as 400px even when the image's real,
    // just-rendered height was a different persisted value, corrupting
    // the FLIP `from` for the `<img>`'s own real CSS `transition` (which,
    // unlike the container, still animates — see `.tok-image`'s own
    // `transition` rule, MarkdownEditor.css). Never removes a *width* pin
    // (custom pixel widths are meant to stay inline permanently, not just
    // during a transition — clearing it here would be wrong, not merely
    // unnecessary), and never touches the `<img>`'s own height (already
    // confirmed reliable — see above).
    applyMediaHeight(container, from.ui.displayMode, from.presentation.height);

    // FLIP measurement — capture the *rendered* box before touching any
    // class/style, since that's the only reliable "from" a CSS transition
    // can interpolate against (see `flipDimensionTransition`'s own doc
    // comment for why the raw `auto`/`fit-content`/`100%` keywords
    // involved here never animate on their own).
    const startContainer = measureBox(container);
    const startImg = measureBox(img);

    // The target layout must be MEASURED with this widget's CSS transitions off. With them on, the
    // first style recalculation after the width changes only starts the width transition, so the
    // box is read at its OLD width — and an image whose height follows its width (Fit's automatic
    // height) is then measured at that old width too: going Fill -> Fit with a narrower result, the
    // animation aimed for the old-width height (459px) and snapped back to the real one (400px)
    // when it finished. Switched back on right after measuring, before the animation is set up.
    container.style.setProperty('transition', 'none');
    img.style.setProperty('transition', 'none');

    img.className = `tok-image tok-image--${this.ui.displayMode}`;
    this.applyWorkingLayout(container, view);

    const endContainer = measureBox(container);
    const endImg = measureBox(img);
    container.style.removeProperty('transition');
    img.style.removeProperty('transition');

    // Container `height` is FLIP-animated too (2026-09, fixing a real
    // Fit→Fill asymmetry) — see `.cm-image-container`'s own CSS doc
    // comment (MarkdownEditor.css) for the full mechanism: without this,
    // `.cm-image-container--fill`'s `height: 400px` + `overflow: hidden`
    // took effect the instant the class swapped, clipping a taller
    // Fit-mode image to exactly 400px before its own height transition
    // had moved at all — a real snap, not merely fast. Pinning the
    // container's height the same way its width already is gives
    // `overflow: hidden` a correctly-animating boundary to clip against
    // in both directions, not one that already jumped to its final size.
    flipDimensionTransition([
      { el: container, property: 'width', from: startContainer.width, to: endContainer.width },
      { el: container, property: 'height', from: startContainer.height, to: endContainer.height },
      { el: img, property: 'width', from: startImg.width, to: endImg.width },
      { el: img, property: 'height', from: startImg.height, to: endImg.height },
    ]);

    return true;
  }

  override toDOM(view: EditorView): HTMLElement {
    const container = document.createElement('div');
    // `cm-media-block` — the shared global media/embed block-flow
    // contract (`mediaPresentation/embedLayout.css`) every media widget
    // opts into: this element must always occupy its own block position
    // in the document flow, regardless of its own width or a broken/
    // working state, never sharing a line with surrounding Markdown text.
    // See that class's own doc comment for the full rationale/mechanism.
    // Deliberately the ONLY class added before branching below —
    // `cm-image-container` is added only inside `renderWorking`, never
    // here: a broken image renders through the shared, generic
    // `renderInvalidEmbedCard` component instead (`invalidEmbedCard.ts`),
    // which owns its own `.cm-invalid-embed` identity and must never
    // additionally claim to be a working `.cm-image-container` it isn't —
    // see that module's own doc comment.
    container.classList.add('cm-media-block');
    markBlockRange(container, view, this.pos, this.to);
    if (this.isEmbed && !this.ui.revealed) container.dataset.embedFrom = String(this.pos);
    container.dataset.imageSourceRevealed = String(this.ui.revealed);
    // Starts closed unconditionally — a freshly-rendered widget is never
    // mid-open (there is no CM6-tracked "menu is open" state for this to
    // read; see imageUiState.ts's own doc comment for exactly why not).
    // `MarkdownEditor.tsx`'s onOpenImageMenuRef/closeImageMenu set/clear
    // this dataset attribute and the size button's own active state via
    // direct DOM mutation instead, specifically so opening/closing the
    // menu never goes through eq()/toDOM() and therefore never risks
    // recreating (and thereby detaching) the very button Overlay is
    // anchored to. A broken image uses this attribute for its recovery-only menu.
    container.dataset.menuOpen = 'false';

    if (this.referenceOnly) {
      // Use the shared media card geometry, without an error claim or
      // active controls. The original destination is text, never src.
      renderInvalidEmbedCard(container, {
        icon: IMAGE_ICON,
        title: 'Image',
        source: this.alt.trim() || this.url,
        removeLabel: 'Remove image',
        onRemove: () => {},
        editLabel: 'Edit source',
        onEdit: () => {},
      });
      container.querySelector('.cm-invalid-embed__controls')?.remove();
      container.dataset.imageReference = 'true';
      return container;
    }

    const lifetime = new AbortController();
    imageLoadLifetimes.set(container, lifetime);
    if (this.ui.broken) {
      return this.renderBroken(container, view, lifetime.signal);
    }

    return this.renderWorking(container, view, lifetime.signal);
  }

  /** The same persisted layout owner for initial, pending and loaded DOM. */
  private applyWorkingLayout(container: HTMLElement, view: EditorView): void {
    container.classList.toggle('cm-image-container--fill', this.ui.displayMode === 'fill');
    container.classList.toggle('cm-image-container--fit', this.ui.displayMode === 'fit');
    applyMediaAlignment(container, this.presentation.alignment);
    applyMediaWidth(container, null, this.presentation.width, view, this.widthObserver);
    applyMediaHeight(container, this.ui.displayMode, this.presentation.height);
  }

  private renderWorking(container: HTMLElement, view: EditorView, signal: AbortSignal): HTMLElement {
    // The working-state container identity — added only here, never in
    // `toDOM` before branching; see that method's own doc comment for why.
    container.classList.add('cm-image-container');
    // Both modes are a full-width-by-default box (`.cm-image-container
    // --fill`/`--fit`, `image/ImageWidget.css`) — they differ only in height:
    // Fill is a fixed 400px cover-cropped box, Fit's height is `auto`,
    // derived by the browser from the `<img>`'s own intrinsic aspect
    // ratio. Neither height is ever computed here — pure CSS. A
    // non-default persisted width (below) narrows the container itself;
    // neither mode's own `<img>` ever receives a width of its own.
    this.applyWorkingLayout(container, view);

    // Live source of truth for this node's own `to`, read by every
    // control whose closure outlives a single `updateDOM` patch — see
    // `makeEditButton`'s own doc comment for exactly why `this.to` alone
    // isn't safe to close over here. Kept in sync by `updateDOM` on every
    // presentation-only patch.
    container.dataset.nodeTo = String(this.to);
    const getCurrentTo = () => Number(container.dataset.nodeTo);

    const controls = document.createElement('div');
    controls.classList.add('cm-media-controls');
    controls.contentEditable = 'false';

    const openMenu = (point?: MenuPoint) => {
      this.getOnOpenImageMenu()?.({
        anchor: sizeButton,
        pos: this.pos,
        to: getCurrentTo(),
        alt: this.alt,
        url: this.url,
        copyUrl: this.copyUrl,
        point,
      });
    };
    const sizeButton = createBlockControlButton(MORE_ICON, 'Image size options', () => openMenu());
    attachMediaContextMenu(container, view, sizeButton, () => ({ from: this.pos, to: getCurrentTo() }),
      () => !!this.getOnOpenImageMenu(), openMenu, { kind: 'image', url: this.url, copyUrl: this.copyUrl }, controls);
    sizeButton.setAttribute('aria-expanded', 'false');
    // Edit source, then the size/options menu (this construct's own
    // "More actions" equivalent) last — matching PdfEmbedWidget.ts's
    // Expand / Edit source / More actions order (image has no separate
    // Expand button of its own: the image itself, appended after
    // `controls` below, already is that affordance).
    const editButton = this.makeEditButton(view, getCurrentTo);
    editButton.classList.add('cm-media-control--mutating');
    controls.append(editButton, sizeButton);

    // The image itself is a clickable UI affordance (opens ImageOverlay),
    // not editable text. A real <button> wrapping the <img> — not
    // role="button"+tabindex+manual keydown on the <img> itself (an
    // earlier, since-corrected version of this file did that) — matching
    // TaskCheckboxWidget.ts's own established pattern for exactly this
    // shape of control (a clickable icon-like element inside a CM6
    // widget), not WikiLinkWidget's/TagWidget's (those are mouse-only —
    // role="link"/"button" + aria-label, no tabIndex, no keyboard
    // handling at all; confirmed by direct inspection, not assumed —
    // keyboard-only activation for THAT family was explicitly left an
    // open question and never built, per docs/editor-architecture-
    // decisions.md's "Keyboard-only activation gap" entry). A native
    // <button> retains native activation when explicitly focused, but is
    // deliberately excluded from application Tab traversal. No custom
    // keydown code, and critically,
    // exactly one `click` event per activation regardless of whether it
    // was triggered by a mouse click or a keyboard Enter/Space (native
    // guarantee, not something this file has to coordinate itself), which
    // is what rules out double-firing between a manual keydown handler
    // and a separate click handler.
    //
    // No `<img>` is created here — see `probeThenMount`'s own doc comment
    // (2026-09, "native broken-image icon" fix) for why the real `<img>`
    // is only ever created once a detached probe has already confirmed
    // `this.url` loads.
    const imageButton = createEditorWidgetButton();
    imageButton.classList.add('cm-image-button');
    imageButton.setAttribute(
      'aria-label',
      `Open image: ${this.alt || this.url}`
    );

    // Same pattern as makeButton's own listeners: preventDefault on
    // mousedown stops CM6's own click-to-position default outright (this
    // no longer depends on ignoreEvent() alone — see the class doc
    // comment — but keeping it is still correct defense-in-depth, same as
    // every control button already does). Native keyboard activation
    // (Enter/Space) never dispatches a `mousedown` at all, so this never
    // interferes with it. stopPropagation on `click` keeps the event from
    // reaching any other ancestor handler, mouse- or keyboard-triggered
    // alike.
    imageButton.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    imageButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      // Keyboard activation, passive read-only previews and unsupported mixed
      // Markdown images retain their direct open action. Canonical selectable
      // root image blocks use the same click-to-select/double-click-to-open
      // contract as wiki-style asset embeds.
      if (event.detail === 0 || (view.state.readOnly && view.state.field(semanticBlockMode, false) === undefined && !this.isEmbed)) {
        this.getOnImageClick()?.(this.url, this.alt, this.copyUrl);
        return;
      }
      if (this.isEmbed) {
        trackMediaViewingClick(view, this.pos, getCurrentTo(), event,
          () => selectEmbedObject(view, this.pos, getCurrentTo(), event));
      } else if (this.ui.revealed || !trackMediaViewingClick(view, this.pos, getCurrentTo(), event,
          () => selectAtomicBlock(view, this.pos, getCurrentTo(), event))) {
        this.getOnImageClick()?.(this.url, this.alt, this.copyUrl);
      }
    });
    imageButton.addEventListener('dblclick', (event) => {
      event.preventDefault();
      event.stopPropagation();
      // Wiki images retain double-click opening in Read Mode. For
      // ordinary Markdown, only the canonical concealed editable block
      // defers opening. Checking ownership must not dispatch selection a
      // second time, or undo a modifier selection on double-click.
      if (this.isEmbed || (!this.ui.revealed &&
          view.state.field(semanticBlockMode, false) !== undefined &&
          atomicBlockForSource(view.state, { from: this.pos, to: getCurrentTo() }))) {
        const open = this.getOnImageClick();
        if (open) {
          completeMediaViewingGesture(view, this.pos, getCurrentTo(), event);
          open(this.url, this.alt, this.copyUrl);
        }
      }
    });

    container.append(controls, imageButton);
    this.attachResizeHandles(container, view, getCurrentTo);

    this.probeThenMount(container, imageButton, view, signal);

    return container;
  }

  /**
   * Custom drag-to-resize (resize milestone) — replaces the browser's
   * native CSS `resize: both`/`resize: horizontal` (`MarkdownEditor.css`'s
   * own doc comment on `.cm-media-resize-handle` has the full account of
   * why). Uses the generic `.cm-media-resize-handle`/`--corner-left`/
   * `--corner-right` classes (MarkdownEditor.css) — the same shared
   * handle primitive `pdf/pdfResizeHandle.ts`'s own handles use; any
   * visual difference for Image specifically would be scoped via
   * `.cm-image-container .cm-media-resize-handle`, never a second handle
   * class. Both bottom-corner handles are always appended, identically
   * for either mode (2026-09 UX correction — same visual affordance in
   * Fill and Fit, only the drag *behavior* differs, decided live by
   * `imageResizeHandle.ts` itself from the container's current
   * `--fill`/`--fit` class) — a mode switch needs no rebuild here at all.
   * `getCurrentTo` is the same live `container.dataset.nodeTo` reader
   * every other control in this file already uses — see
   * `makeEditButton`'s own doc comment for why a value captured once at
   * construction time isn't safe here.
   */
  private attachResizeHandles(container: HTMLElement, view: EditorView, getCurrentTo: () => number): void {
    const leftHandle = document.createElement('div');
    leftHandle.classList.add('cm-media-resize-handle', 'cm-media-resize-handle--corner-left');
    leftHandle.setAttribute('aria-hidden', 'true');
    attachImageResizeHandle(leftHandle, container, 'left', view, getCurrentTo);

    const rightHandle = document.createElement('div');
    rightHandle.classList.add('cm-media-resize-handle', 'cm-media-resize-handle--corner-right');
    rightHandle.setAttribute('aria-hidden', 'true');
    attachImageResizeHandle(rightHandle, container, 'right', view, getCurrentTo);

    container.append(leftHandle, rightHandle);
  }

  override destroy(dom: HTMLElement): void {
    cancelMediaResize(dom);
    imageLoadLifetimes.get(dom)?.abort();
    imageLoadLifetimes.delete(dom);
    disconnectMediaWidthObserver(this.widthObserver);
  }

  /** Revalidate the exact live occurrence before any asynchronous result
   * can mount content or change the existing UI field. DOM-owned lifetime
   * survives a presentation-only updateDOM, so read the current end and
   * current UI rather than the old widget's captured values. */
  private liveLoadTarget(container: HTMLElement, view: EditorView, signal: AbortSignal) {
    if (signal.aborted || !view.contentDOM.contains(container)) return null;
    const pos = this.pos;
    if (container.dataset.blockRangeFrom !== String(pos)) return null;
    const current = this.getCurrentSource(view.state, pos);
    if (!current || current.url !== this.url || current.resourceKey !== this.resourceKey ||
        container.dataset.blockRangeTo !== String(current.to)) return null;
    return { pos, to: current.to, ui: getImageUiState(view.state, pos, current.to) };
  }

  /**
   * Load a detached image, then mount that same element only after its
   * load event and the live-occurrence check succeed. Do not assign src
   * again or construct a second image: this preserves the loaded resource
   * and avoids the previous second load initiation on successful probes.
   * The image remains invisible during loading and initial failure.
   *
   * Promotion is a widget-local DOM mutation, not a CM6 transaction.
   * Retire the initial error listener before attaching the mounted error
   * listener. A later error on the mounted image still enters the existing
   * broken-state path, and both stages belong to the same DOM lifetime.
   * A successful recovery can also supply the loaded element directly
   * during its synchronous state transition.
   */
  private probeThenMount(container: HTMLElement, imageButton: HTMLElement, view: EditorView, signal: AbortSignal): void {
    const dispatchBroken = () => {
      const current = this.liveLoadTarget(container, view, signal);
      if (!current || current.ui.broken) return;
      view.dispatch({
        effects: setImageUiState.of({ pos: current.pos, to: current.to, state: { ...current.ui, broken: true } }),
      });
    };

    const source = mediaResourceRequestUrl(this.url, this.resourceKey);
    const initialSrc = this.resourceKey !== undefined ? source : unsplashInitialDisplayUrl(source);
    const progressive = initialSrc !== source;
    const tried = new Set<string>();
    const prepareImage = (image: HTMLImageElement, ui: ImageUiState) => {
      image.classList.add('tok-image', `tok-image--${ui.displayMode}`);
      image.alt = this.alt;
      image.addEventListener('error', () => {
        if (image.parentElement === imageButton) {
          if (progressive) imageQualityRegistry.forget(source, image.src);
          dispatchBroken();
        }
      }, { once: true, signal });
    };

    const mountLoaded = (image: HTMLImageElement, ui: ImageUiState) => {
      prepareImage(image, ui);
      imageButton.append(image);
      if (progressive && image.naturalWidth > 0 && image.naturalHeight > 0) {
        imageQualityRegistry.remember(source, image.src, image.naturalWidth);
        if (image.src !== source) {
          this.observeQuality(container, imageButton, view, signal, image, source, prepareImage, tried);
        }
      }
    };

    // toDOM can run before the replacement container is attached. Only
    // consume a synchronously verified, exact-occurrence handoff here;
    // subsequent callbacks still require live DOM containment.
    const recovered = recoveredImageHandoffs.get(view);
    if (recovered && recovered.doc === view.state.doc &&
        recovered.pos === this.pos && recovered.to === this.to &&
        recovered.url === this.url && recovered.resourceKey === this.resourceKey && recovered.isEmbed === this.isEmbed &&
        !getImageUiState(view.state, this.pos, this.to).broken) {
      const current = this.getCurrentSource(view.state, this.pos);
      if (current?.url === this.url && current.resourceKey === this.resourceKey && current.to === this.to) {
        recoveredImageHandoffs.delete(view);
        mountLoaded(recovered.image, getImageUiState(view.state, this.pos, this.to));
        return;
      }
    }

    const onReady = (image: HTMLImageElement) => {
      const current = this.liveLoadTarget(container, view, signal);
      if (!current || current.ui.broken) return;
      mountLoaded(image, current.ui);
    };
    const loadInitial = (url: string) => {
      tried.add(url);
      loadImageElement(new Image(), url, {
        signal, onReady,
        onFailure: () => {
          if (progressive) imageQualityRegistry.forget(source, url);
          if (!this.liveLoadTarget(container, view, signal)) return;
          // A remembered candidate may have been evicted; a derived URL
          // must not make an otherwise usable canonical source broken.
          const fallback = [initialSrc, source].find(candidate => !tried.has(candidate));
          if (fallback) loadInitial(fallback);
          else dispatchBroken();
        },
      });
    };
    loadInitial(progressive ? imageQualityRegistry.preferred(source, initialSrc) : initialSrc);
  }

  /** Same detached loader and DOM lifetime as initial loading. The one
   * mounted image continues to own geometry, selection and pixels until
   * a sharper decoded candidate can replace it in a stable layout. */
  private observeQuality(container: HTMLElement, imageButton: HTMLElement, view: EditorView,
    signal: AbortSignal, initial: HTMLImageElement, source: string,
    prepareImage: (image: HTMLImageElement, ui: ImageUiState) => void,
    attempted: Set<string>): void {
    let visible = initial;
    const ratio = String(initial.naturalWidth / initial.naturalHeight);
    const preserveRatio = (image: HTMLImageElement) => {
      image.style.aspectRatio = ratio;
      image.dataset.qualityVariant = 'true';
    };
    preserveRatio(visible);
    let retired = false;
    let loading = false;
    let ready: HTMLImageElement | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => consider());
    const retire = () => {
      if (retired) return;
      retired = true;
      clearTimeout(timer);
      timer = undefined;
      observer?.disconnect();
      signal.removeEventListener('abort', retire);
      container.ownerDocument.defaultView?.removeEventListener('resize', consider);
      ready = undefined;
    };
    function defer() {
      if (timer !== undefined) return;
      timer = setTimeout(() => { timer = undefined; consider(); }, 100);
    }
    const consider = () => {
      if (retired) return;
      const current = this.liveLoadTarget(container, view, signal);
      if (!current || current.ui.broken || visible.parentElement !== imageButton) {
        retire();
        return;
      }
      // Do not interfere with either existing geometry owner. A single
      // deferred check also handles a cancelled drag or a stalled FLIP.
      if (isMediaResizeActive(container) || hasPendingDimensionTransitions(container) ||
          hasPendingDimensionTransitions(visible)) {
        defer();
        return;
      }
      if (ready) {
        const next = ready;
        ready = undefined;
        if (next.naturalWidth <= visible.naturalWidth || next.naturalHeight <= 0) return;
        prepareImage(next, current.ui);
        preserveRatio(next);
        visible.replaceWith(next);
        visible = next;
        imageQualityRegistry.remember(source, next.src, next.naturalWidth);
      }
      if (loading) return;
      const { width, height } = visible.getBoundingClientRect();
      const proposed = unsplashDisplayUpgradeUrl(source, visible.src, {
        naturalWidth: visible.naturalWidth, naturalHeight: visible.naturalHeight,
        width, height, pixelRatio: container.ownerDocument.defaultView?.devicePixelRatio || 1,
      });
      if (!proposed) return;
      const upgrade = imageQualityRegistry.preferred(source, proposed, unsplashDisplayMaxWidth(proposed) ?? Infinity);
      if (upgrade === visible.src || attempted.has(upgrade)) return;
      attempted.add(upgrade);
      loading = true;
      loadImageElement(new Image(), upgrade, {
        signal,
        onReady: image => {
          if (retired) return;
          loading = false;
          ready = image;
          consider();
        },
        // Upgrade failure never enters the document's broken-image state.
        onFailure: () => {
          loading = false;
          imageQualityRegistry.forget(source, upgrade);
        },
      });
    };
    signal.addEventListener('abort', retire, { once: true });
    observer?.observe(imageButton);
    container.ownerDocument.defaultView?.addEventListener('resize', consider);
    consider();
  }

  private renderBroken(container: HTMLElement, view: EditorView, signal: AbortSignal): HTMLElement {
    // No size button here at all — this UX's explicit requirement is that
    // a broken image never offers Large/Fill/Fit/Copy link/Set as cover
    // image/etc., not merely that those items are hidden/disabled once a
    // menu is somehow open. See `invalidEmbedCard.ts`'s own doc comment for
    // the shared shape/controls this and `PdfEmbedWidget.renderBroken`
    // both use.
    let cancelRecovery: (() => void) | undefined;
    const retry = () => {
      cancelRecovery?.();
      cancelRecovery = this.probeForRecovery(container, view, signal);
    };
    renderInvalidEmbedCard(container, {
      view,
      onRetry: this.url ? retry : undefined,
      icon: IMAGE_ICON,
      source: this.copyUrl ?? this.url,
      removeLabel: 'Remove image',
      onRemove: () => {
        removeEmbedAtWidget(view, container);
      },
      editLabel: this.ui.revealed ? 'Hide source' : 'Edit source',
      onEdit: () => {
        const revealing = !this.ui.revealed;
        const to = this.to;
        view.dispatch({
          effects: setImageUiState.of({ pos: this.pos, to, state: { ...this.ui, revealed: revealing } }),
          selection: revealing ? EditorSelection.cursor(to) : undefined,
          scrollIntoView: revealing,
        });
      },
    });

    retry();

    {
      container.addEventListener('mousedown', (event) => {
        if (event.target instanceof Element && event.target.closest('button') === null) {
          event.preventDefault();
        }
      });
      container.addEventListener('click', (event) => {
        if (!(event.target instanceof Element) || event.defaultPrevented || event.target.closest('button')) return;
        event.preventDefault();
        event.stopPropagation();
        if (this.isEmbed) selectEmbedObject(view, this.pos, this.to, event);
        else selectAtomicBlock(view, this.pos, this.to, event);
      });
    }

    return container;
  }

  /**
   * Invisible retry — never a visible, real `<img>` (2026-09-02, "the
   * browser's native broken-image rendering must NEVER be visible"). A
   * `new Image()` that is never inserted into the DOM still fires real
   * `load`/`error` events for whatever `src` it's given, which is exactly
   * what's needed here: attempt `this.url` in the background, and only
   * once its own `load` event *confirms* success does this dispatch
   * `broken: false`. During that dispatch the replacement working widget
   * may consume the exact loaded element once, with its own lifetime.
   * If it does not mount synchronously, the handoff expires and normal
   * detached loading remains the fallback. `imageUiState.ts`'s own doc comment has the full account
   * of why this replaced the earlier "just reset `broken` optimistically
   * and let the visible `<img>` sort it out" design — that design was
   * exactly what let the browser's native glyph flash during rapid
   * character-by-character URL editing.
   *
   * Retry only resolved/loadable source candidates. A missing wiki resource
   * has no URL and waits for the existing external presentation refresh.
   * A retired DOM's listeners are removed by destroy; the underlying browser
   * request may still finish. A live result must also match the exact current
   * resolved occurrence, since resource resolution may change before refresh.
   */
  private probeForRecovery(container: HTMLElement, view: EditorView, signal: AbortSignal): (() => void) | undefined {
    if (!this.url) return;
    const loaded = (image: HTMLImageElement) => {
      const current = this.liveLoadTarget(container, view, signal);
      if (!current || !current.ui.broken) return;
      const handoff: RecoveredImageHandoff = {
        doc: view.state.doc,
        pos: current.pos,
        to: current.to,
        url: this.url,
        resourceKey: this.resourceKey,
        isEmbed: this.isEmbed,
        image,
      };
      recoveredImageHandoffs.set(view, handoff);
      try {
        view.dispatch({ effects: setImageUiState.of({
          pos: current.pos, to: current.to, state: { ...current.ui, broken: false },
        }) });
      } finally {
        if (recoveredImageHandoffs.get(view) === handoff) {
          recoveredImageHandoffs.delete(view);
        }
      }
    };
    return loadImageElement(new Image(), mediaResourceRequestUrl(this.url, this.resourceKey), {
      signal,
      onReady: loaded,
      onFailure: () => {},
    });
  }

  /**
   * The working-state floating Edit source control (the broken card
   * builds its own inline, via `invalidEmbedCard.ts`'s plain `onEdit`
   * callback — see `renderBroken`'s own call site).
   *
   * `getTo` is always `renderWorking`'s own live reader off the
   * container's own `data-node-to` attribute, never a captured `this.to`
   * — the button element itself (and its closure, permanently bound to
   * whichever widget instance created it) survives a presentation-only
   * `updateDOM` patch, but the *node's* own `to` genuinely shifts
   * whenever the pipe segment's own text length changes (`{6}` vs `{620}`
   * vs no segment at all are different lengths), so a closure that
   * captured `this.to` once at construction time would silently dispatch
   * against a stale position after such a patch.
   */
  private makeEditButton(view: EditorView, getTo: () => number): HTMLButtonElement {
    return createBlockControlButton(
      EDIT_ICON,
      this.ui.revealed ? 'Hide source' : 'Edit source',
      () => {
        if (view.state.readOnly || !view.state.facet(EditorView.editable)) return;
        const to = getTo();
        const ui = getImageUiState(view.state, this.pos, to);
        const revealing = !ui.revealed;
        view.dispatch({
          effects: setImageUiState.of({
            pos: this.pos,
            to,
            state: { ...ui, revealed: revealing },
          }),
          // Cursor at the end of the raw Markdown, never a range
          // selection — the 2026-09-02 UX baseline's explicit "cursor
          // placed at the end of the Markdown" / "must not be selected
          // automatically" requirements (items 3). Only set when
          // revealing: hiding via this same button never needs to move
          // the caret anywhere.
          selection: revealing ? EditorSelection.cursor(to) : undefined,
          scrollIntoView: revealing,
        });
      }
    );
  }

}
