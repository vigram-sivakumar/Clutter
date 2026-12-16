import { mediaResizeLifetime } from '../media-presentation/mediaResizeGesture';
import { syntaxTree } from '@codemirror/language';
import { Prec, type EditorState, type Extension, type Range } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type PluginValue,
  type ViewUpdate,
} from '@codemirror/view';

import { concealedMediaProjection, pendingMediaSource } from '../blockRangeSelection';
import { mediaDecorationInvalidation } from '../media-presentation/mediaDecorationInvalidation';
import {
  ImageWidget,
  type CurrentImageSource,
  type GetCurrentImageSource,
  type OnImageClick,
  type OnOpenImageMenu,
} from './ImageWidget';
import { getImageMarkerRanges, scanImage } from './imageScanner';
import { findEnclosingImageNode, getImageUiState, imageUiStateField } from './imageUiState';
import { resolveImagePresentation } from '../media-presentation/mediaPresentationModel';
import type { ResolveImageSrc } from './imageSrcResolution';

/**
 * Standard Markdown Image's own `GetCurrentImageSource` — the counterpart
 * to `embedLivePreview.ts`'s `currentEmbedImageSource`, and to
 * `ImageWidget.ts`'s own `currentImageSource` default (which this
 * *replaces* at every call site below, never supplements — see this file's
 * `buildDecorations`). Re-resolves through the exact same injected
 * `ResolveImageSrc` function `buildDecorations` already uses, so the
 * broken-image recovery probe's "is this still the current URL" staleness
 * check (`ImageWidget.probeForRecovery`) compares against the same resolved
 * URL a rebuild would produce — necessary once a local Vault path's
 * `ImageWidget.url` is a resolved file URL rather than the raw Markdown
 * destination text `currentImageSource` alone would re-derive.
 */
function currentImageSrcSource(
  getResolveImageSrc: () => ResolveImageSrc | undefined
): GetCurrentImageSource {
  return (state: EditorState, pos: number): CurrentImageSource | null => {
    const node = findEnclosingImageNode(state, pos);
    if (!node || node.from !== pos) {
      return null;
    }
    const raw = state.sliceDoc(node.from, node.to);
    const match = scanImage(raw);
    if (!match) {
      return null;
    }
    const resolution = getResolveImageSrc()?.(match.url);
    if (resolution?.status === 'reference-only') return null;
    const url = resolution?.status === 'resolved' ? resolution.url : match.url;
    return { url, to: node.to, resourceKey: resolution?.status === 'resolved' ? resolution.resourceKey : undefined };
  };
}

/**
 * Image's own standalone visibility mechanism — deliberately outside
 * `inlineLivePreviewRegion.ts`, the same reason and the same shape as
 * WikiLink's own extraction (`wikilink/wikiLinkLivePreview.ts`). Image
 * still doesn't implement the shared mechanism's bare reveal-on-engagement
 * contract for an *already at-rest* image (a plain `isTokenEngaged` check
 * would un-render it the instant the caret merely arrow-keys or clicks
 * past it — confirmed directly against CM6's own atomic-range navigation,
 * which lands the caret exactly at a node's boundary, satisfying
 * `isTokenEngaged`'s inclusive containment identically to genuine
 * editing): only an explicit user action (the widget's own edit/source
 * button) reveals the source for an already-rendered image, and when it
 * does, the raw Markdown appears as ordinary editable text *and* the
 * rendered image remains, immediately below it.
 *
 * **Phase 2 (2026-09 rendering-lifecycle unification) addition**: a
 * *freshly created* image — one that has never yet completed a full
 * "type/paste, then the caret leaves" cycle — stays raw instead of
 * rendering immediately, per `imageUiState.ts`'s own `pendingFirstLeave`
 * field (see its doc comment for the full mechanism and why it isn't
 * simply `isTokenEngaged`). This is "while actively editing, show raw
 * Markdown; render once you leave" for a construct with no autocomplete
 * of its own to key an explicit "completion accepted" moment off.
 *
 * Decoration shapes, chosen per node from `imageUiState.ts`'s per-position
 * UI state plus (for the pending-first-leave case only) `isTokenEngaged`:
 *
 * - **Hidden source** (default): `Decoration.replace({widget})` over the
 *   whole node, exactly Phase 1's shape — the widget is the only rendered
 *   form, atomic, same as WikiLink/Tag/Date's own at-rest widgets.
 * - **Revealed source**: no replace decoration over the node at all — its
 *   raw Markdown stays real, ordinary, directly editable document text,
 *   automatically inheriting every default CM6 behavior (typing, arrow
 *   keys, selection, IME) with zero special-cased code, the same "derive
 *   nothing, override nothing" property `isTokenEngaged`'s selection-driven
 *   reveal gives every other construct. A `Decoration.widget({block: true})`
 *   is additionally inserted immediately after the node's own end, so the
 *   rendered image appears as its own block directly below the editable
 *   source — both representations exist simultaneously, per the explicit
 *   product requirement. Not atomic while revealed: the source is meant to
 *   be edited character-by-character like any other raw Markdown.
 *
 * `ImageWidget.eq()` (alt/url/pos/ui) is what makes "the rendered image
 * only updates when the underlying value changes" fall out for free: CM6
 * can reuse equivalent widgets on legitimate projection rebuilds. Ordinary
 * selection changes now keep the existing decoration set: selection tint
 * is separate, and only pending-source engagement may invalidate media
 * without a real document, viewport, parse, mode, UI or refresh change.
 * Equality remains necessary, but is not a reason to rebuild unnecessarily.
 */
function imageSourceMatch(state: EditorState, node: { name: string; from: number; to: number }) {
  return node.name === 'Image' && node.to <= state.doc.lineAt(node.from).to
    ? scanImage(state.sliceDoc(node.from, node.to)) : null;
}

function buildDecorations(
  view: EditorView,
  getOnImageClick: () => OnImageClick | undefined,
  getOnOpenImageMenu: () => OnOpenImageMenu | undefined,
  getResolveImageSrc: () => ResolveImageSrc | undefined
): { decorations: DecorationSet; atomic: DecorationSet } {
  const ranges: Range<Decoration>[] = [];
  const atomicRanges: Range<Decoration>[] = [];
  const getCurrentSource = currentImageSrcSource(getResolveImageSrc);

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter: (node) => {
        const match = imageSourceMatch(view.state, node);
        if (!match) return;
        const raw = view.state.sliceDoc(node.from, node.to);

        const ui = getImageUiState(view.state, node.from, node.to);

        if (pendingMediaSource(view.state, node, ui)) {
          // Still being typed/pasted for the first time — no widget at
          // all yet, plain editable raw text. See this function's own doc
          // comment. `pendingFirstLeave` (not a bare `isTokenEngaged`
          // check) is what keeps this from also firing for an
          // already-at-rest image the caret merely arrow-keyed/clicked
          // past. The presentation metadata (`|6,center,fit`) lives
          // *inside* the alt-text bracket now (Obsidian-style pipe
          // syntax, `mediaPresentationModel.ts`), so it's already part of
          // this same Image node's own `[from, to)` — no separate
          // construct-span extension is needed for it to stay raw while
          // being typed; it's just more characters of the one node
          // that's already engaged.
          //
          // Marker-color unification: raw source visible here too, so its
          // `![`/`]`/`(`/`)` punctuation is colored the same as the
          // `ui.revealed` branch below.
          for (const { from, to } of getImageMarkerRanges(raw)) {
            ranges.push(
              Decoration.mark({ class: 'cm-marker cm-image-marker' }).range(node.from + from, node.from + to)
            );
          }
          return;
        }

        // Local Vault path resolution (Assets/image.jpg -> a loadable file
        // URL) — the standard-Markdown-image counterpart to
        // embedLivePreview.ts's own `resolveEmbedImage(match.path, ...)`
        // call, reusing the same resolver contract shape. `undefined`
        // (never wired) or `'unresolved'` (external URL, missing local
        // path, non-image resource) both fall through to exactly today's
        // behavior: `match.url` passed straight through, no `copyUrl` —
        // see ImageSrcResolution's own doc comment for why a failed local
        // lookup is never itself evidence of a broken image.
        const resolution = getResolveImageSrc()?.(match.url);
        const url = resolution?.status === 'resolved' ? resolution.url : match.url;
        const copyUrl = resolution?.status === 'resolved' ? resolution.copyUrl : undefined;
        const referenceOnly = resolution?.status === 'reference-only';

        const presentation = resolveImagePresentation(match.presentationTokens);
        const widget = new ImageWidget(
          match.alt,
          url,
          ui,
          node.from,
          node.to,
          getOnImageClick,
          getOnOpenImageMenu,
          getCurrentSource,
          copyUrl,
          presentation,
          false,
          referenceOnly,
          resolution?.status === 'resolved' ? resolution.resourceKey : undefined
        );

        if (ui.revealed) {
          // Marker-color unification: the raw `![alt](url)` source shown
          // below the rendered image (see the block-widget push right
          // below) keeps its `![`/`]`/`(`/`)` punctuation styled via the
          // shared `cm-marker` contract, same treatment WikiLink/Embed's
          // own revealed-source branches now get — additive only, no
          // change to which text is editable.
          for (const { from, to } of getImageMarkerRanges(raw)) {
            ranges.push(
              Decoration.mark({ class: 'cm-marker cm-image-marker' }).range(node.from + from, node.from + to)
            );
          }
          // Deliberately NOT `block: true` — CM6 forbids block decorations
          // from a ViewPlugin source ("Block decorations may not be
          // specified via plugins," only a StateField-provided decoration
          // set may set that flag). An ordinary inline widget, styled
          // `display: block` in CSS (`.cm-image-container`, already
          // `display: block`), achieves the identical visual result — the
          // browser breaks the surrounding inline flow around a block-level
          // child regardless of how the decoration itself was declared —
          // without moving this construct's decoration source into a
          // StateField (which would trade the ViewPlugin's per-viewport
          // scoping away for whole-document scanning; not warranted here).
          ranges.push(Decoration.widget({ widget, side: 1 }).range(node.to));
        } else {
          const range = Decoration.replace({ widget }).range(node.from, node.to);
          ranges.push(range);
          atomicRanges.push(range);
        }
      },
    });
  }

  return { decorations: Decoration.set(ranges, true), atomic: Decoration.set(atomicRanges, true) };
}

interface ImageLivePreviewPlugin extends PluginValue {
  decorations: DecorationSet;
  atomic: DecorationSet;
}

/**
 * `getOnImageClick` mirrors `wikiLinkLivePreview`'s own injected-getter
 * shape (`getResolver: () => ResolveWikiLink | undefined`) — a stable
 * closure supplied once at extension-construction time
 * (`MarkdownEditor.tsx`), read fresh by each widget at click time rather
 * than resolved into the widget upfront, so the actual callback can change
 * (e.g. a future re-render) without ever rebuilding this extension.
 * Presentational only: opening an image overlay needs no `Vault`/
 * `PageOperations` access, so — unlike WikiLink/Tag/Date — this callback's
 * implementation lives entirely inside `MarkdownEditor.tsx` itself, not
 * composed in the app layer.
 */
export function imageLivePreview(
  getOnImageClick: () => OnImageClick | undefined,
  getOnOpenImageMenu: () => OnOpenImageMenu | undefined,
  // Optional, same shape/default-absent pattern as getOnImageClick/
  // getOnOpenImageMenu — an existing call site that never passes this
  // (e.g. a test harness) keeps compiling and behaving identically
  // unchanged: `buildDecorations` treats a `getResolveImageSrc` that
  // returns `undefined` the exact same as an `ResolveImageSrc` call
  // returning `'unresolved'`.
  getResolveImageSrc: () => ResolveImageSrc | undefined = () => undefined
): Extension {
  const plugin = ViewPlugin.fromClass<ImageLivePreviewPlugin>(
    class implements ImageLivePreviewPlugin {
      decorations: DecorationSet;
      atomic: DecorationSet;

      constructor(view: EditorView) {
        ({ decorations: this.decorations, atomic: this.atomic } = buildDecorations(
          view,
          getOnImageClick,
          getOnOpenImageMenu,
          getResolveImageSrc
        ));
      }

      update(update: ViewUpdate) {
        if (mediaDecorationInvalidation(update)) {
          ({ decorations: this.decorations, atomic: this.atomic } = buildDecorations(
            update.view,
            getOnImageClick,
            getOnOpenImageMenu,
            getResolveImageSrc
          ));
        }
      }
    },
    { decorations: (p) => p.decorations }
  );

  const atomic = EditorView.atomicRanges.of((view) => view.plugin(plugin)?.atomic ?? Decoration.none);

  // Prec.high for the same reason wikiLinkLivePreview.ts documents on
  // itself: CM6 nests mark/widget decorations by facet precedence, not by
  // range containment alone, so an enclosing shared-traversal mark (e.g.
  // Image nested inside **bold**) must not out-rank this widget.
  return Prec.high([imageUiStateField, mediaResizeLifetime, plugin, atomic,
    concealedMediaProjection.of((state, node) => {
      if (!imageSourceMatch(state, node)) return false;
      const ui = getImageUiState(state, node.from, node.to);
      return !ui.revealed && !pendingMediaSource(state, node, ui);
    }),
  ]);
}
