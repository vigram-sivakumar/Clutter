import type { BlockMenuAnchor } from '@components/menu/BlockMenuOverlay';
import type { MenuPoint } from '@components/menu/MenuAnchor';
import { invalidEmbedMenuOpener, type InvalidEmbedMenuRequest } from './codemirror/mediaPresentation/invalidEmbedMenu';
import { InvalidEmbedMoreActions } from './codemirror/mediaPresentation/InvalidEmbedMoreActions';
import { inSemanticBlockMode, selectBlockAfterMenuEscape } from './codemirror/semanticBlockSelection/semanticBlockMode';
import { selectedSemanticBlocks } from './codemirror/semanticBlockSelection/semanticBlockRanges';
import { scrollViewportBounds, physicalScrollBounds, centeredRevealDelta, selectedCellRevealDelta } from '@shared/interaction';
import { useDeferredMountFocus } from '@shared/interaction/useDeferredMountFocus';
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { closeCompletion } from '@codemirror/autocomplete';
import { EditorView } from '@codemirror/view';
import { EditorSelection, type Text } from '@codemirror/state';
import { isTauri } from '@tauri-apps/api/core';

import {
  createEditorView,
  docTextMatches,
  hasEstablishedEditingPosition,
  captureEditorHistory,
  serializeFoldState,
  syncMarkdownIntoView,
} from './codemirror/createEditorView';
import { applyBodyWithMetadataStep } from './codemirror/metadataHistoryStep';
import {
  getCachedEditorSession,
  setCachedEditorSession,
} from './codemirror/editorHistoryCache';
import {
  buildSwitchableEditorExtensions,
  switchEditorMode,
  type BuildEditorExtensionsOptions,
} from './codemirror/buildEditorExtensions';
import { findVerticalScrollAncestor as findScrollableAncestor } from './codemirror/selectionDragScroll';
import { caretBottomClearanceExtension } from './codemirror/caretBottomClearance';
import { editorBottomClick, focusEditorAtPoint } from './codemirror/editorBottomClick';
import { focusEditorIfNeeded } from './codemirror/editorFocus';
import { editorExitUp } from './codemirror/editorExitUp';
import { unfoldToReveal } from './codemirror/fold/unfoldToReveal';
import { tableCellEditor } from './codemirror/table-engine/tableCellEditor';
import type { TableCommand } from './codemirror/table-engine/tableCommands';
import { attachTableOutsideClickHandling } from './codemirror/table/tableOutsideClick';
import type { TableColumnAlignment } from './codemirror/table/tableAlignment';
import { TableHandleMenu, type TableHandleMenuAnchor } from './codemirror/table/TableHandleMenu';
import { axisSelectionSpan } from './codemirror/table-engine/tableInteraction';
import { resolveTableHandleMenuAnchor, type OnTableHandleMenuChange, type TableHandleMenuSelection } from './codemirror/table/tableHandleMenuSync';
import { isolateHistory } from '@codemirror/commands';
import { planStructuralNormalization } from './codemirror/blockOwnership/structuralNormalization';
import { removeEmbedAtWidget } from './codemirror/mediaPresentation/embedRemovalRange';
import { getRevealState, setRevealHighlight } from './codemirror/highlight/editorRevealHighlight';
import { revealCellElement } from './codemirror/highlight/revealTableCell';
import { ImageOptionsMenu } from './codemirror/image/ImageOptionsMenu';
import { useBlockResourceMove } from './codemirror/mediaPresentation/useBlockResourceMove';
import { lockedMediaAccess, refreshLockedMediaControls, type LockedMediaTarget } from './codemirror/mediaPresentation/mediaContextMenu';
import type { OnImageClick, OnOpenImageMenu, OpenImageMenuParams } from './codemirror/image/ImageWidget';
import type { OnOpenPdfMenu, OnPdfEmbedClick, OpenPdfMenuParams } from './codemirror/pdf/PdfEmbedWidget';
import { PdfEmbedMoreActions } from './codemirror/pdf/PdfEmbedMoreActions';
import { NoteEmbedMoreActions } from './codemirror/embed/NoteEmbedMoreActions';
import type { OnOpenNoteEmbedMenu, OpenNoteEmbedMenuParams } from './codemirror/embed/NoteEmbedWidget';
import { FencedCodeActionsMenu } from './codemirror/fencedCode/FencedCodeActionsMenu';
import { UrlPasteMenu, type UrlPasteMenuAnchor } from './codemirror/link/urlPaste/UrlPasteMenu';
import { useLinkContextMenu } from './codemirror/link/useLinkContextMenu';
import type { OnOpenUrlPasteMenu } from './codemirror/link/urlPaste/UrlPasteAnchorWidget';
import { clearUrlPasteEntry, findUrlPasteEntryById } from './codemirror/link/urlPaste/urlPasteChoiceState';
import { planUrlPasteImage } from './codemirror/link/urlPaste/urlPasteImage';
import type { OnOpenFencedCodeMenu, OpenFencedCodeMenuParams } from './codemirror/fencedCode/FencedCodeActionsButtonWidget';
import {
  resolveFencedCodeInfoRange,
  resolveFencedCodeText,
  resolveFencedCodeTextRange,
  resolveFencedCodeOpeningLine,
} from './codemirror/fencedCode/fencedCodeInfoRange';
import { resolveFileExtension } from './codemirror/fencedCode/fencedCodeFileExtension';
import { formatCode, resolveFormatterParser } from './codemirror/fencedCode/codeFormatting';
import { getImageUiState, setImageUiState, type ImageDisplayMode } from './codemirror/image/imageUiState';
import { commitMediaPresentation, liveMediaActionSource, commitNoteEmbedToWikiLink, toggleMediaSource } from './codemirror/mediaPresentation/mediaPresentationCommit';
import { commitFencedCodeEdit, liveFencedCodeActionSource, commitFencedCodeRemoval } from './codemirror/fencedCode/fencedCodeActionCommit';
import {
  getImagePresentation,
  computeImagePresentationUpdate,
  getPdfPresentation,
  computePdfPresentationUpdate,
} from './codemirror/mediaPresentation/mediaPresentationUpdate';
import {
  DEFAULT_IMAGE_PRESENTATION,
  resolveFitSizeOnSwitch,
  type ImagePresentation,
  type MediaAlignment,
} from './codemirror/mediaPresentation/mediaPresentationModel';
import { copyWithFeedback } from '@shared/helpers/copyWithFeedback';
import { useToast } from '@components/toast/ToastProvider';
import { downloadTextFile } from '@shared/helpers/downloadTextFile';
import type {
  MarkdownEditorHandle,
  MarkdownEditorProps,
} from './MarkdownEditor.types';

export type {
  MarkdownEditorHandle,
  MarkdownEditorProps,
} from './MarkdownEditor.types';
export type { ResolveDate, DateResolution } from './codemirror/date/dateResolution';
export type { ResolveTag, TagResolution } from './codemirror/tag/tagResolution';
export type { GetTagSuggestions } from './codemirror/tag/tagSuggestion';
export type {
  ResolveWikiLink,
  WikiLinkResolution,
} from './codemirror/wikilink/wikiLinkResolution';
export type {
  GetWikiLinkSuggestions,
  WikiLinkSuggestion,
  WikiLinkPageSuggestion,
  WikiLinkFolderSuggestion,
  WikiLinkAssetSuggestion,
  WikiLinkCreateSuggestion,
} from './codemirror/wikilink/wikiLinkSuggestion';
export type {
  GetEmbedSuggestions,
  EmbedSuggestion,
  EmbedResourceSuggestion,
  EmbedPageSuggestion,
  EmbedTargetSuggestion,
} from './codemirror/embed/embedSuggestion';
export type { GetHeadingSuggestions, HeadingSuggestion } from './codemirror/completionPopup/headingCompletion';
export type {
  ResolveEmbedImage,
  EmbedImageResolution,
} from './codemirror/embed/embedImageResolution';
export type {
  ResolveEmbedPdf,
  EmbedPdfResolution,
} from './codemirror/pdf/embedPdfResolution';
export type { OnPdfEmbedClick } from './codemirror/pdf/PdfEmbedWidget';
export type { ResolveImageResource } from './codemirror/image/imageResourceResolution';
export type { ResolveImageSrc, ImageSrcResolution } from './codemirror/image/imageSrcResolution';
import { refreshEditorPresentation, refreshInlinePresentation } from './codemirror/highlight/refreshEditorPresentation';
import { subscribeDateFormatChoice } from '@shared/helpers/time/dateFormatPreference';
import { subscribeLocalDay } from '@shared/helpers/time/subscribeLocalDay';
import { subscribeEnableEmojiLists } from '@shared/helpers/enableEmojiListsPreference';
import { subscribeShowTagEmojis } from '@shared/helpers/showTagEmojisPreference';
import { subscribeSystemLocale } from '@shared/helpers/time/dateLocale';
import './editorSurfaceStyles';

/** Keep the widget-owned DOM anchor stable while its React menu is open. */
function setMediaMenuButtonOpen(button: HTMLElement, open: boolean, containerSelector?: string): void {
  button.classList.toggle('cm-media-control--active', open);
  button.setAttribute('aria-expanded', String(open));
  if (containerSelector) {
    button.closest(containerSelector)?.setAttribute('data-menu-open', String(open));
  }
}

/**
 * The OS-level "Reduce motion" accessibility setting — read fresh on every
 * call (never cached), since it can change while the app is open. Guarded
 * for `window.matchMedia` not existing at all (older/non-browser test
 * environments) rather than assuming every runtime this component mounts
 * in has it; `false` (motion allowed) is the correct fallback there, the
 * same as a browser that's never set the preference.
 */
function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Feature-level Markdown editing surface, backed by a CodeMirror 6
 * EditorView.
 *
 * Responsibilities:
 * - Present editable Markdown content.
 * - Own future editing interactions.
 * - Raise editing events to the application layer.
 * - Expose a stable editing API to feature components.
 *
 * Plain-text CM6 foundation (§2) + Markdown/GFM/WikiLink parsing (§3–§4) +
 * the injected WikiLink resolution boundary (§5) + at-rest WikiLink
 * rendering and atomic-range wiring (§6) + engagement/selection behavior
 * (§7, this step: mouse handlers, keyboard hop/activation, selection
 * snapping) are in place.
 */
/**
 * Dev-only, Tauri-only escape hatch for a real lifecycle gap: this
 * component's `EditorView` is constructed once per mount
 * (`useEffect(..., [])` below) and, in the Tauri/WKWebView dev runtime,
 * Vite's HMR client does not force a full page reload when a CM6
 * extension/widget module changes — the running `EditorView` survives,
 * so already-rendered widgets (tables, embeds, etc.) keep the DOM built
 * by the *old* module code until something else causes a rebuild
 * (switching notes, which remounts this component and re-runs `create()`
 * fresh, or an ordinary document edit). Investigated directly against
 * this repo's own module graph and Vite/`@codemirror` source before
 * writing this: `WidgetType.eq()` and `StateField.update()` are working
 * exactly as documented — this is a dev-runtime lifecycle gap, not a CM6
 * bug, and is deliberately *not* solved by a render-version `eq()` field
 * or a general decoration-invalidation effect (see the "table rendering
 * lifecycle" investigation — no code artifact, but this is the
 * conclusion it reached).
 *
 * Plain browser dev (`npm run dev`/`dev:web`) is reported to already
 * behave correctly today and must be left untouched — this switch is
 * therefore scoped to fire in Tauri dev only, never in plain browser
 * dev, so it can't interact with (or mask a regression in) whatever
 * already makes the browser path work.
 *
 * `isTauri()` is this codebase's own existing runtime-detection helper
 * (already used in `Application.ts`, `AppShell.tsx`, `main.tsx`, etc.) —
 * reused here rather than inventing a second one. Combined with
 * `import.meta.hot` (only ever defined by Vite's dev server, never in a
 * production build — Vite's own guidance is to guard HMR code with
 * `if (import.meta.hot)` specifically so it tree-shakes out of
 * production entirely), the combined condition below is true in exactly
 * one runtime: Tauri **dev**. Never plain browser dev, never any
 * production build (Tauri or web).
 */
const ENABLE_TAURI_DEV_EDITOR_HMR = true;

export const MarkdownEditor = forwardRef<
  MarkdownEditorHandle,
  MarkdownEditorProps
>(function MarkdownEditor(
  {
    pageId,
    markdown,
    focusOnOpen,
    readOnly = false,
    pendingReveal,
    onRevealApplied,
    foldStateStore,
    onEdit,
    canEdit,
    canAccessLockedMedia,
    canNormalizeIncomingSource,
    onMetadataHistoryStep,
    onFlush,
    onExitUp,
    resolveWikiLink,
    getWikiLinkSuggestions,
    getEmbedSuggestions,
    getHeadingSuggestions,
    resolveEmbedImage,
    resolveEmbedPdf,
    onPdfEmbedClick,
    resolvePageEmbed,
    onOpenPage,
    onOpenImageOverlay,
    resolveImageSrc,
    pasteAssets,
    resolveTag,
    presentationRevision,
    getTagSuggestions,
    resolveDate,
    onSetCoverImage,
    onDownloadImage,
    onCopyImage,
    onSaveImageToVault,
    onDownloadPdfResource,
    resolveImageResource,
    onArchiveResource,
    onRevealResourceInFinder,
    onRevealPageInFinder,
    canRevealInClutter,
    onRevealInClutter,
    onCopyResourcePath,
    resourceMoveDestinations,
    canMoveResource,
    onMoveResource,
    onCreateFolder,
  },
  ref
) {
  const toast = useToast();
  const linkContextMenu = useLinkContextMenu();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const requestMountFocus = useDeferredMountFocus();
  // `@date` labels follow the Date format preference and the system language, which can change while a note is
  // open: have the editor rebuild its inline decorations so the labels follow too.
  useEffect(() => {
    const refresh = (): void => {
      if (viewRef.current) refreshEditorPresentation(viewRef.current);
    };
    const unsubscribeFormat = subscribeDateFormatChoice(refresh);
    const unsubscribeLocale = subscribeSystemLocale(refresh);
    // Overdue status depends on the local day even without document edits.
    const unsubscribeDay = subscribeLocalDay(refresh);
    // A tag's emoji follows the Show tag emojis setting (the tag resolver reads it as each tag is resolved).
    const unsubscribeTagEmojis = subscribeShowTagEmojis(refresh);

    return () => {
      unsubscribeFormat();
      unsubscribeLocale();
      unsubscribeDay();
      unsubscribeTagEmojis();
    };
  }, []);
  // Committed fields, tag facts and referenced bodies can change without
  // this editor's source changing. Refresh existing projections, not the editor.
  const lastPresentationRevisionRef = useRef(presentationRevision);
  useEffect(() => {
    if (Object.is(lastPresentationRevisionRef.current, presentationRevision)) {
      return;
    }
    lastPresentationRevisionRef.current = presentationRevision;
    if (viewRef.current) refreshEditorPresentation(viewRef.current);
  }, [presentationRevision]);
  /**
   * The mount effect's own cleanup, stored so the Tauri-dev-only HMR
   * handler below (`ENABLE_TAURI_DEV_EDITOR_HMR`) can tear down and
   * rebuild the `EditorView` outside of React's normal
   * mount/unmount cycle, without a stale closure: the effect below
   * returns `() => activeEditorCleanupRef.current?.()` (an indirection
   * through this ref), not the specific cleanup closure captured at
   * initial mount time — so a real component unmount always runs
   * whichever cleanup is *currently* live, even after an HMR-triggered
   * rebuild replaced it.
   */
  const activeEditorCleanupRef = useRef<(() => void) | null>(null);
  /**
   * The table active-cell controller (Architecture E, ADR-034 —
   * docs/archive/legacy/table-implementation-plan.md, M5) — one instance per root
   * `EditorView` (§D), constructed alongside `view` in the mount effect
   * below and destroyed alongside it in that same effect's cleanup.
   * `null` before the first mount effect run, exactly like `viewRef`
   * itself.
   */
  // The CURRENT mode, kept in a ref so everything captured at mount (the menu getters) reads the live value,
  // and the options the extension factory was built from, kept so a mode switch can rebuild the mode-dependent
  // groups on the live view.
  const grammarRemountRef = useRef<{ doc: string; anchor: number; head: number } | null>(null);
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  const lockedMediaAccessRef = useRef(canAccessLockedMedia);
  lockedMediaAccessRef.current = canAccessLockedMedia;
  const appliedReadOnlyRef = useRef(readOnly);
  const extensionOptionsRef = useRef<Omit<BuildEditorExtensionsOptions, 'readOnly'> | null>(null);
  // The scroll ancestor's last known scrollTop, tracked continuously via
  // a `scroll` listener (see the mount effect below) rather than read
  // live at unmount. Necessary, not merely defensive — confirmed directly
  // (real-browser debugging): whatever navigation triggers a page switch
  // resets the scroll ancestor's `scrollTop` to `0` *before* this
  // component's own unmount cleanup runs (observed identically via
  // `document.querySelector('.page__content').scrollTop` and this exact
  // element reference — not an identity mismatch), so a live read at
  // unmount always captures the just-reset `0`, never the position the
  // user actually left the page scrolled to. Tracking on every scroll
  // event means the ref already holds the last real, pre-reset value by
  // the time unmount runs, regardless of when that external reset
  // happens relative to React's own commit/cleanup ordering.
  const lastKnownScrollTopRef = useRef<number | undefined>(undefined);
  // Resolved once, right after mount (see the mount effect below), and
  // reused as-is at unmount — deliberately not re-queried via
  // findScrollableAncestor(container) a second time at unmount. Observed
  // directly (real-browser debugging, not theorized): re-querying at
  // unmount intermittently returned null even though the exact same
  // ancestor was found correctly moments earlier at mount and is provably
  // still in the DOM (a manual query from the console at the same moment
  // finds it fine) — consistent with a transient computed-style state
  // during whatever page-switch transition is in flight right as
  // unmount's cleanup runs. Caching the reference sidesteps needing to
  // pin down that transition's exact timing.
  const scrollAncestorRef = useRef<HTMLElement | null>(null);

  // The view's listeners are wired once at mount (below); these refs let
  // them always call whatever onEdit/onFlush is current on a given
  // render, the same freshness React's own onInput/onBlur props gave the
  // previous contentEditable implementation for free.
  const onEditRef = useRef(onEdit);
  onEditRef.current = onEdit;
  const onFlushRef = useRef(onFlush);
  onFlushRef.current = onFlush;
  const canEditRef = useRef(canEdit);
  canEditRef.current = canEdit;
  const canNormalizeIncomingSourceRef = useRef(canNormalizeIncomingSource);
  canNormalizeIncomingSourceRef.current = canNormalizeIncomingSource;
  const onMetadataHistoryStepRef = useRef(onMetadataHistoryStep);
  onMetadataHistoryStepRef.current = onMetadataHistoryStep;
  const onExitUpRef = useRef(onExitUp);
  onExitUpRef.current = onExitUp;

  // Read by the decoration layer's ViewPlugin on every rebuild via the
  // accessor passed below — same freshness pattern as onEdit/onFlush,
  // now with an actual reader.
  const resolveWikiLinkRef = useRef(resolveWikiLink);
  resolveWikiLinkRef.current = resolveWikiLink;

  // Same freshness pattern, for the completion source's accessor below.
  const getWikiLinkSuggestionsRef = useRef(getWikiLinkSuggestions);
  getWikiLinkSuggestionsRef.current = getWikiLinkSuggestions;

  // Same freshness pattern, for Embed's completion source accessor below.
  const getEmbedSuggestionsRef = useRef(getEmbedSuggestions);
  getEmbedSuggestionsRef.current = getEmbedSuggestions;

  // Same freshness pattern, for Embed's heading-suggestion accessor below.
  const getHeadingSuggestionsRef = useRef(getHeadingSuggestions);
  getHeadingSuggestionsRef.current = getHeadingSuggestions;

  // Same freshness pattern, for Embed's live-preview rendering accessor below.
  const resolveEmbedImageRef = useRef(resolveEmbedImage);
  resolveEmbedImageRef.current = resolveEmbedImage;

  // Same freshness pattern, for Embed's PDF-branch live-preview rendering
  // accessor below (Stage 2 — see embedLivePreview.ts's own doc comment).
  const resolveEmbedPdfRef = useRef(resolveEmbedPdf);
  resolveEmbedPdfRef.current = resolveEmbedPdf;
  const onPdfEmbedClickRef = useRef<OnPdfEmbedClick | undefined>(onPdfEmbedClick);
  onPdfEmbedClickRef.current = onPdfEmbedClick;

  // Same freshness pattern, for the note-embed branch's own resolver/
  // open-source-note accessors below (embedLivePreview.ts, via
  // buildEditorExtensions.ts).
  const resolvePageEmbedRef = useRef(resolvePageEmbed);
  resolvePageEmbedRef.current = resolvePageEmbed;
  const onOpenPageRef = useRef(onOpenPage);
  onOpenPageRef.current = onOpenPage;

  // Same freshness pattern — ADR-033's amendment: a resolved note embed's
  // own nested view restores/persists CM6 fold state keyed by the
  // *embedded* page's own pageId, through this same store (never a second
  // mechanism). `foldStateStore` itself doesn't change mid-session, but
  // the ref keeps this consistent with every other injected accessor here.
  const foldStateStoreRef = useRef(foldStateStore);
  foldStateStoreRef.current = foldStateStore;

  // Same freshness pattern, for standard Image's own live-preview local-
  // path resolution accessor below.
  const resolveImageSrcRef = useRef(resolveImageSrc);
  resolveImageSrcRef.current = resolveImageSrc;
  const pasteAssetsRef = useRef(pasteAssets);
  pasteAssetsRef.current = pasteAssets;

  // Same freshness pattern as resolveEmbedImageRef above — this one IS an
  // injected Vault-backed boundary function (unlike opening the overlay
  // itself, which needs none): resolving "does this image have a local
  // VaultResource behind it" is what gates ImageOverlay's own More Actions
  // control (see imageResourceResolution.ts's doc comment).
  const resolveImageResourceRef = useRef(resolveImageResource);
  resolveImageResourceRef.current = resolveImageResource;
  // Opening the overlay itself is no longer local state — it's the shared
  // `AppLayout`-owned resource overlay (see MarkdownEditor.types.ts's
  // `onOpenImageOverlay` doc comment). Same freshness-ref pattern as every
  // other accessor here: the extension is built once at mount and reads
  // this getter fresh per click.
  const onOpenImageOverlayRef = useRef(onOpenImageOverlay);
  onOpenImageOverlayRef.current = onOpenImageOverlay;
  // Same freshness pattern — read fresh per click so the overlay's own
  // "Set as cover image" always calls whatever onSetCoverImage is current,
  // not whatever it was when onImageClickRef's closure was first built.
  const onSetCoverImageRef = useRef(onSetCoverImage);
  onSetCoverImageRef.current = onSetCoverImage;
  const onImageClickRef = useRef<OnImageClick>((url, alt, copyUrl) => {
    const resource = resolveImageResourceRef.current?.(copyUrl ?? url);
    onOpenImageOverlayRef.current?.(
      { url, alt, resourceId: resource?.resourceId, copyUrl },
      onSetCoverImageRef.current ? { onSetCoverImage: (reference) => onSetCoverImageRef.current?.(reference) } : undefined
    );
  });

  // One open block request. The actual trigger stays the live source
  // witness; pointer geometry is presentation only.
  type BlockRequest =
    | ({ kind: 'image' } & Omit<OpenImageMenuParams, 'anchor'> & { anchor: BlockMenuAnchor })
    | ({ kind: 'pdf' } & Omit<OpenPdfMenuParams, 'anchor'> & { anchor: BlockMenuAnchor })
    | ({ kind: 'note' } & Omit<OpenNoteEmbedMenuParams, 'anchor'> & { anchor: BlockMenuAnchor })
    | ({ kind: 'code' } & Omit<OpenFencedCodeMenuParams, 'anchor'> & { anchor: BlockMenuAnchor; currentRawInfo: string })
    | { kind: 'invalid'; anchor: BlockMenuAnchor; request: InvalidEmbedMenuRequest };
  const [blockMenu, setBlockMenu] = useState<BlockRequest | null>(null);
  const blockMenuRef = useRef<BlockRequest | null>(null);
  const imageMenu = blockMenu?.kind === 'image' ? blockMenu : null;
  const pdfMenu = blockMenu?.kind === 'pdf' ? blockMenu : null;
  const noteEmbedMenu = blockMenu?.kind === 'note' ? blockMenu : null;
  const fencedCodeMenu = blockMenu?.kind === 'code' ? blockMenu : null;
  const invalidMenu = blockMenu?.kind === 'invalid' ? blockMenu : null;
  function paintBlockMenu(request: BlockRequest, open: boolean) {
    const view = viewRef.current;
    if (request.kind === 'code') {
      if (view) setFencedCodeMenuButtonOpen(view, request.nodeFrom, open);
    } else {
      setMediaMenuButtonOpen(request.anchor.current, open,
        request.kind === 'image' ? '.cm-image-container' : request.kind === 'pdf' ? '.cm-pdf-embed-container' :
          request.kind === 'invalid' ? '.cm-invalid-embed' : '.cm-note-embed');
    }
  }
  function closeBlockMenu(kind?: BlockRequest['kind']) {
    const current = blockMenuRef.current;
    if (!current || (kind && current.kind !== kind)) return;
    paintBlockMenu(current, false);
    blockMenuRef.current = null;
    setBlockMenu(null);
  }
  function openBlockMenu(request: BlockRequest) {
    const current = blockMenuRef.current;
    const toggle = !request.anchor.point && current?.kind === request.kind &&
      (request.kind === 'code' && current.kind === 'code'
        ? current.nodeFrom === request.nodeFrom : current.anchor.current === request.anchor.current);
    closeBlockMenu();
    if (toggle || !request.anchor.current.isConnected) return;
    const view = viewRef.current;
    if (!view) return;
    const liveSource = () => request.kind === 'code'
      ? liveFencedCodeActionSource(view, request.anchor.current, request.nodeFrom, request.nodeTo)
      : liveMediaActionSource(view, request.anchor.current);
    const before = liveSource();
    const opening: BlockRequest = {
      ...request,
      anchor: {
        ...request.anchor,
        prepareEscapeSelection: () => {
          if (!before || blockMenuRef.current !== opening || viewRef.current !== view || view.composing ||
              !view.dom.isConnected || (request.kind === 'invalid'
                ? readOnlyRef.current || view.state.readOnly || !view.state.facet(EditorView.editable) || !(canEditRef.current?.() ?? true)
                : !mayAccessMedia(request))) return false;
          const live = liveSource();
          if (!live || live.from !== before.from || live.to !== before.to || live.source !== before.source) return false;
          return selectBlockAfterMenuEscape(view, live, request.kind !== 'code');
        },
      },
    };
    paintBlockMenu(opening, true);
    blockMenuRef.current = opening;
    setBlockMenu(opening);
  }
  const blockAnchor = (anchor: HTMLElement, point?: MenuPoint): BlockMenuAnchor =>
    ({ current: anchor, point, returnTarget: viewRef.current?.contentDOM });
  const mayAccessMedia = (target: LockedMediaTarget) => {
    const view = viewRef.current;
    if (!view || view.composing) return false;
    if (!readOnlyRef.current && !view.state.readOnly) return canEditRef.current?.() ?? true;
    return readOnlyRef.current && view.state.readOnly && !!lockedMediaAccessRef.current?.(target);
  };
  const onOpenImageMenuRef = useRef<OnOpenImageMenu>(({ anchor, point, ...params }) => {
    const target = { kind: 'image' as const, ...params };
    if (mayAccessMedia(target)) openBlockMenu({ ...target, anchor: blockAnchor(anchor, point) });
  });
  const onOpenPdfMenuRef = useRef<OnOpenPdfMenu>(({ anchor, point, ...params }) => {
    const target = { kind: 'pdf' as const, ...params };
    if (mayAccessMedia(target)) openBlockMenu({ ...target, anchor: blockAnchor(anchor, point) });
  });
  const onOpenNoteEmbedMenuRef = useRef<OnOpenNoteEmbedMenu>(({ anchor, point, ...params }) => {
    const target = { kind: 'note' as const, ...params };
    if (mayAccessMedia(target)) openBlockMenu({ ...target, anchor: blockAnchor(anchor, point) });
  });
  const onOpenInvalidMenuRef = useRef((request: InvalidEmbedMenuRequest) =>
    openBlockMenu({ kind: 'invalid', request, anchor: blockAnchor(request.anchor, request.point) }));
  const editSourceMenuLabel = (request: typeof imageMenu | typeof pdfMenu | typeof noteEmbedMenu): 'Edit source' | 'Hide source' | undefined => {
    const view = viewRef.current;
    if (!request || !view || readOnlyRef.current || view.state.readOnly || !mayAccessMedia(request)) return undefined;
    const live = liveMediaActionSource(view, request.anchor.current);
    if (!live || live.from !== request.pos || live.to !== request.to) return undefined;
    return getImageUiState(view.state, live.from, live.to).revealed ? 'Hide source' : 'Edit source';
  };
  const handleEditMediaSource = (request: typeof imageMenu | typeof pdfMenu | typeof noteEmbedMenu) => {
    const view = viewRef.current;
    if (!view || !request || blockMenuRef.current !== request || !editSourceMenuLabel(request)) return;
    if (toggleMediaSource(view, request.anchor.current)) focusEditorIfNeeded(view);
  };
  const closeImageMenu = () => closeBlockMenu('image');
  const closePdfMenu = () => closeBlockMenu('pdf');
  const closeNoteEmbedMenu = () => closeBlockMenu('note');

  // "Remove" — only ever edits this note's own Markdown text (never the
  // underlying PDF resource); see embedRemovalRange.ts's own doc comment
  // for the Remove-vs-Archive product rule this enforces. Distinct from
  // the resource-level "Archive" item in the same menu (PdfEmbedMoreActions).
  const handleRemovePdfEmbed = () => {
    const view = viewRef.current;
    if (!pdfMenu || !view) {
      return;
    }
    removeEmbedAtWidget(view, pdfMenu.anchor.current);
  };

  const handleDownloadPdfResource = () => {
    const view = viewRef.current;
    if (!pdfMenu || !view || !mayAccessMedia(pdfMenu)) return;
    const source = liveMediaActionSource(view, pdfMenu.anchor.current);
    if (!source || source.kind !== 'Embed' || !source.widget.matches('.cm-pdf-embed-container') ||
        source.from !== pdfMenu.pos || source.to !== pdfMenu.to) return;
    onDownloadPdfResource?.(pdfMenu.resourceId);
  };

  // "Turn into WikiLink" — strips only the embed's own leading `!`
  // (`![[Note]]` → `[[Note]]`; `scanEmbed.ts`'s own doc comment confirms
  // the Embed node's `from` always points exactly at that `!`), a plain
  // text edit in the current note. The source note is never touched.
  const handleTurnNoteEmbedIntoWikiLink = () => {
    const view = viewRef.current;
    if (!noteEmbedMenu || !view) {
      return;
    }
    commitNoteEmbedToWikiLink(view, noteEmbedMenu.anchor.current);
  };

  // "Remove" — only ever edits this note's own Markdown text (never the
  // underlying source note); see embedRemovalRange.ts's own doc comment
  // for the Remove-vs-source-note product rule this enforces.
  const handleRemoveNoteEmbed = () => {
    const view = viewRef.current;
    if (!noteEmbedMenu || !view) {
      return;
    }
    removeEmbedAtWidget(view, noteEmbedMenu.anchor.current);
  };

  // A row/column handle's own floating menu (Clear contents / Insert /
  // Delete — TableHandleMenu.tsx). Unlike every other menu here, its own
  // open callback (onOpenTableHandleMenuRef) also *closes* it: a
  // TableSelection clearing (a cell click, an outside click) is signaled
  // reactively by tableHandleMenuSync (tableHandleMenuSync.ts), which calls
  // this same ref with `null` — never a discrete close-button click the
  // way every other menu's own trigger works. See that module's own doc
  // comment for why closing needs a different mechanism than opening here
  // (no DOM anchor is ever available from CM6 state alone).
  const [tableHandleMenu, setTableHandleMenu] = useState<{ selection: TableHandleMenuSelection } | null>(null);

  // Stable ref identity with a live getter: CodeMirror may replace the table
  // widget after selection changes, so the overlay resolves the current
  // handle rather than measuring a DOM node captured by the pointer gesture.
  const tableAxisMenuState = tableHandleMenu
    ? viewRef.current?.plugin(tableCellEditor)?.axisMenuState(tableHandleMenu.selection)
    : null;

  const tableHandleMenuAnchorRef = useMemo<TableHandleMenuAnchor>(() => ({
    get current() {
      return resolveTableHandleMenuAnchor(viewRef.current, tableHandleMenu?.selection ?? null);
    },
  }), [tableHandleMenu?.selection]);

  // Lifted out of `TableHandleMenu.tsx` itself (unlike every other menu
  // here, which each own a local `useRef(false)`) specifically so this
  // callback can set it — see the `params === null` branch below.
  // `useOverlayFocus`'s own contract: set `.current = true` *before* the
  // state change that closes the overlay to skip that one focus
  // restoration. Required here, not optional: confirmed live that without
  // it, clicking a table cell to close this menu closed it correctly but
  // then *un*-activated that same cell a moment later — `Overlay`'s own
  // focus-restoration effect (`useOverlayFocus`) ran after the cell's own
  // `mousedown` handler had already moved focus into its nested editor,
  // and called `.focus()` back on this menu's own (by then stale) anchor
  // handle, stealing focus right back off the cell. Explicit dismissal and menu actions likewise suppress
  // generic restoration: the table engine owns the selected cell host,
  // so the overlay must not compete with that ownership.
  const tableHandleMenuSuppressReturnFocusRef = useRef(false);

  const onOpenTableHandleMenuRef = useRef<OnTableHandleMenuChange>((params) => {
    if (params === null) {
      tableHandleMenuSuppressReturnFocusRef.current = true;
    }
    setTableHandleMenu(params);
  });

  const closeTableHandleMenu = () => {
    // The table engine restores its selected cell host. The overlay must
    // not issue a second restoration to the decorative handle.
    if (tableHandleMenu) tableHandleMenuSuppressReturnFocusRef.current = true;
    viewRef.current?.plugin(tableCellEditor)?.dismissHandleMenu();
    setTableHandleMenu(null);
  };

  // One command owner for all table menu edits. A stale command never
  // falls through to an independent source writer.
  const engineMenuAction = (action: (index: number, count: number) => TableCommand | 'clear'): void => {
    const view = viewRef.current;
    const selection = tableHandleMenu?.selection;
    if (!view || !selection) return;
    if (!view.dom.querySelector(`[data-table-engine-cells="true"][data-table-from="${selection.tableFrom}"]`)) return;
    const { start, count } = axisSelectionSpan(selection);
    view.plugin(tableCellEditor)?.axisCommand(selection, action(start, count));
    tableHandleMenuSuppressReturnFocusRef.current = true;
  };

  const handleClearTableSelectionFromMenu = () => engineMenuAction(() => 'clear');
  const handleDuplicateRowFromMenu = () => engineMenuAction((index, count) => ({ kind: 'duplicateRow', index, count }));
  const handleDuplicateColumnFromMenu = () => engineMenuAction((index, count) => ({ kind: 'duplicateColumn', index, count }));
  const handleMoveRowUpFromMenu = () => engineMenuAction((index, count) => ({ kind: 'moveRow', from: index, to: index - 1, count }));
  const handleMoveRowDownFromMenu = () => engineMenuAction((index, count) => ({ kind: 'moveRow', from: index, to: index + 1, count }));
  const handleMoveColumnLeftFromMenu = () => engineMenuAction((index, count) => ({ kind: 'moveColumn', from: index, to: index - 1, count }));
  const handleMoveColumnRightFromMenu = () => engineMenuAction((index, count) => ({ kind: 'moveColumn', from: index, to: index + 1, count }));
  const handleInsertRowAboveFromMenu = () => engineMenuAction((index, count) => ({ kind: 'insertRow', index, count }));
  const handleInsertRowBelowFromMenu = () => engineMenuAction((index, count) => ({ kind: 'insertRow', index: index + count, count }));
  const handleInsertColumnLeftFromMenu = () => engineMenuAction((index, count) => ({ kind: 'insertColumn', index, count }));
  const handleInsertColumnRightFromMenu = () => engineMenuAction((index, count) => ({ kind: 'insertColumn', index: index + count, count }));
  const handleDeleteRowFromMenu = () => engineMenuAction((index, count) => ({ kind: 'deleteRow', index, count }));
  const handleDeleteColumnFromMenu = () => engineMenuAction((index, count) => ({ kind: 'deleteColumn', index, count }));
  const handleSetColumnAlignmentFromMenu = (alignment: TableColumnAlignment) =>
    engineMenuAction((index, count) => ({ kind: 'setAlignment', col: index, alignment: alignment ?? 'none', count }));

  // Re-resolves the opening-fence line and its Actions/Copy buttons fresh
  // from `fencedCodeFrom` (via `resolveFencedCodeOpeningLine`'s
  // `view.domAtPos`) on every call — never a DOM node captured earlier.
  // This is the fix for a real bug (not speculative hardening): the
  // button widgets both render at the same computed position
  // (`CodeInfo.to`), so any edit to the info string — exactly what
  // "Change Language" does — moves that position, and CM6 tears down
  // and rebuilds the widget DOM there rather than migrating it, even
  // when `WidgetType.eq()` says the widget is unchanged. A previous
  // version of this function took the already-clicked button element
  // directly and walked up via `.closest(...)`; confirmed live (via a
  // temporary trace) that the anchor captured when the menu opened had
  // `isConnected: false` immediately after a language change, so that
  // cleanup silently found nothing and Copy stayed stuck visible
  // forever. See `resolveFencedCodeOpeningLine`'s own doc comment for
  // the full trace.
  function setFencedCodeMenuButtonOpen(view: EditorView, fencedCodeFrom: number, open: boolean) {
    const line = resolveFencedCodeOpeningLine(view, fencedCodeFrom);
    const actionsButton = line?.querySelector<HTMLElement>('.cm-code-block-actions');
    if (actionsButton) setMediaMenuButtonOpen(actionsButton, open);
    // Keeps Copy visible too (not just Actions) for the duration the menu
    // is open — Copy/Actions are both hidden by default now (shared-hover
    // reveal, see `MarkdownEditor.css`'s own doc comment), and
    // `FencedCodeActionsMenu`'s `Overlay` is a portal outside this line's
    // own DOM subtree, so neither the hover class nor `:focus-within`
    // survives the pointer/focus moving into it.
    line
      ?.querySelector('.cm-code-block-copy')
      ?.classList.toggle('cm-code-block-copy--menu-open', open);
  }

  const onOpenFencedCodeMenuRef = useRef<OnOpenFencedCodeMenu>(({ anchor, point, ...params }) => {
    const view = viewRef.current;
    if (!view || !mayAccessMedia({ kind: 'code' }) || !liveFencedCodeActionSource(view, anchor, params.nodeFrom, params.nodeTo)) return;
    const info = resolveFencedCodeInfoRange(view.state, params.nodeFrom);
    openBlockMenu({ kind: 'code', ...params, anchor: blockAnchor(anchor, point), currentRawInfo: info?.rawInfo ?? '' });
  });
  const closeFencedCodeMenu = () => closeBlockMenu('code');

  // The transient "Paste as" menu for a just-pasted bare HTTPS URL.
  // `urlPasteMenuReturnFocusRef` is kept in sync with the live view's own
  // `contentDOM` (not the transient anchor widget, which is removed the
  // instant a choice is made) so `Overlay`'s focus-restore returns focus
  // to the editor, not a detached node.
  const [urlPasteMenu, setUrlPasteMenu] = useState<{ anchor: UrlPasteMenuAnchor; id: number; view: EditorView } | null>(null);
  const urlPasteMenuReturnFocusRef = useRef<HTMLElement | null>(null);

  const onOpenUrlPasteMenuRef = useRef<OnOpenUrlPasteMenu>(({ anchor, id, view }) => {
    if (!anchor) {
      setUrlPasteMenu(current => current?.id === id && current.view === view ? null : current);
      if (urlPasteMenuReturnFocusRef.current === view.contentDOM) {
        urlPasteMenuReturnFocusRef.current = viewRef.current?.contentDOM ?? null;
      }
      return;
    }
    urlPasteMenuReturnFocusRef.current = view.contentDOM;
    setUrlPasteMenu({ anchor: { current: anchor }, id, view });
  });

  // "Markdown link" chosen — a single, ordinary, undo-eligible CM6
  // transaction: replace the raw URL with `[](url)` and place the caret
  // between the brackets so the user can type the title immediately.
  // Synchronous, no network, no async state of any kind.
  const handleChooseMarkdownLink = () => {
    const view = urlPasteMenu?.view;
    if (urlPasteMenu && view?.dom.isConnected) {
      const entry = findUrlPasteEntryById(view.state, urlPasteMenu.id);
      if (entry) {
        view.dispatch({
          changes: { from: entry.from, to: entry.to, insert: `[](${entry.url})` },
          selection: { anchor: entry.from + 1 },
          effects: clearUrlPasteEntry.of(entry.id),
        });
      }
    }
    setUrlPasteMenu(null);
  };

  // "URL" explicitly chosen — a single, ordinary, undo-eligible CM6
  // transaction: append exactly one space after the URL and place the
  // caret right after it, so the user can keep typing. Synchronous, no
  // network. Distinct from plain dismissal below: this is a deliberate
  // choice that still edits the document.
  const handleChooseUrl = () => {
    const view = urlPasteMenu?.view;
    if (urlPasteMenu && view?.dom.isConnected) {
      const entry = findUrlPasteEntryById(view.state, urlPasteMenu.id);
      if (entry) {
        view.dispatch({
          changes: { from: entry.to, insert: ' ' },
          selection: { anchor: entry.to + 1 },
          effects: clearUrlPasteEntry.of(entry.id),
        });
      }
    }
    setUrlPasteMenu(null);
  };

  // Root editor only: the shared paste menu also serves nested table cells,
  // where a block insertion would destroy the row's source structure.
  const canEmbedPastedImage = !!urlPasteMenu && !readOnly &&
    urlPasteMenu.view === viewRef.current &&
    !!planUrlPasteImage(urlPasteMenu.view.state, urlPasteMenu.id);

  const handleChooseEmbedImage = () => {
    const view = urlPasteMenu?.view;
    if (urlPasteMenu && view && view === viewRef.current && view.dom.isConnected &&
        !readOnlyRef.current && view.state.facet(EditorView.editable)) {
      const plan = planUrlPasteImage(view.state, urlPasteMenu.id);
      view.dispatch(plan ?? { effects: clearUrlPasteEntry.of(urlPasteMenu.id) });
    }
    setUrlPasteMenu(null);
  };

  // The menu was dismissed without an explicit choice (Escape/
  // click-outside) — the raw URL is left completely unchanged; only the
  // tracking entry is removed so the menu never reappears for this
  // occurrence.
  const handleDismissUrlPaste = () => {
    const view = urlPasteMenu?.view;
    if (urlPasteMenu && view?.dom.isConnected) {
      view.dispatch({ effects: clearUrlPasteEntry.of(urlPasteMenu.id) });
    }
    setUrlPasteMenu(null);
  };

  // "Remove" — deletes the entire fenced code block (opening marker,
  // content, closing marker); see `fencedCodeRemovalRange.ts`'s own doc
  // comment for the exact range/blank-line rule. Plain CM6 undo restores
  // it, same as every other edit.
  const handleRemoveFencedCode = () => {
    const view = viewRef.current;
    if (!fencedCodeMenu || !view) {
      return;
    }
    const source = liveFencedCodeActionSource(view, fencedCodeMenu.anchor.current, fencedCodeMenu.nodeFrom, fencedCodeMenu.nodeTo);
    if (source) commitFencedCodeRemoval(view, source);
  };

  // "Change Language" — rewrites only the info string (`CodeInfo`, e.g.
  // `js` in ` ```js `), never the code content. Re-resolves the exact
  // range fresh from `fencedCodeMenu.nodeFrom` rather than trusting
  // anything captured when the menu opened (the document may well have
  // changed since — same "never trust a captured range" contract every
  // other fenced-code control follows). Writes the lowercase canonical
  // name (`javascript`, not `JavaScript`) — ordinary Markdown fence-info
  // convention, and still an exact match for
  // `fencedCodeLanguageDescriptions` either way
  // (`LanguageDescription.of` lowercases its own alias list internally).
  // The existing `codeLanguages`/highlighting/label machinery picks up
  // the new language automatically on the next parse — nothing else to
  // wire.
  const handleChangeFencedCodeLanguage = (languageName: string) => {
    const view = viewRef.current;
    if (!fencedCodeMenu || !view) {
      return;
    }
    const source = liveFencedCodeActionSource(view, fencedCodeMenu.anchor.current, fencedCodeMenu.nodeFrom, fencedCodeMenu.nodeTo);
    if (!source) return;
    const info = resolveFencedCodeInfoRange(view.state, source.from);
    if (!info) return;
    commitFencedCodeEdit(view, source, { from: info.from, to: info.to, insert: languageName.toLowerCase() });
  };

  // "Download code" — exports only the block's own `CodeText` (never the
  // fences or the info string) via the native Save dialog. The filename
  // suggestion (language → extension, `code.js`/`code.py`/... or `.txt`
  // when unrecognized) is resolved once, synchronously, up front — it's
  // only ever a courtesy default the Save dialog itself lets the user
  // rename, so there's no staleness concern computing it before the
  // dialog opens, unlike the code content itself: `downloadTextFile`'s own
  // `getContent` callback isn't invoked until after the user has actually
  // picked a destination, and re-reads `viewRef.current` fresh at that
  // point too, not just the document position — the same "never trust
  // anything captured before an async gap" contract
  // `resolveFencedCodeBlockWrapper`'s own doc comment established applies
  // to the view instance itself, not only DOM nodes: the dialog can stay
  // open for as long as the user takes to choose a destination, during
  // which the editor could in principle be torn down (e.g. switching
  // notes) and `view` would otherwise be a stale reference.
  const handleDownloadFencedCode = () => {
    const view = viewRef.current;
    if (!fencedCodeMenu || !view || !mayAccessMedia(fencedCodeMenu)) return;
    const { nodeFrom, nodeTo, anchor } = fencedCodeMenu;
    if (!liveFencedCodeActionSource(view, anchor.current, nodeFrom, nodeTo)) return;
    const openedLocked = view.state.readOnly;
    const info = resolveFencedCodeInfoRange(view.state, nodeFrom);
    const extension = resolveFileExtension(info?.rawInfo ?? '');
    void downloadTextFile(() => {
      const currentView = viewRef.current;
      if (currentView !== view || !mayAccessMedia({ kind: 'code' })) return null;
      // Keep the established editable export's late-content read. A
      // locked grant is narrower: require the original occurrence witness.
      if ((openedLocked || view.state.readOnly) &&
          !liveFencedCodeActionSource(view, anchor.current, nodeFrom, nodeTo)) return null;
      return resolveFencedCodeText(currentView.state, nodeFrom);
    }, `code${extension}`).catch((error: unknown) => toast.fail('Couldn’t download the code', error));
  };

  // "Format code" — moved from its own dedicated, persistent button
  // (`FencedCodeFormatButtonWidget`) into this menu as part of the
  // wrapper-removal migration (2026-09-16): with Copy/Actions no longer
  // needing hover to reveal them, a third always-visible control was
  // judged unnecessary chrome; Format is secondary/occasional enough to
  // fit the menu's own existing category (Change Language, Download,
  // Remove). Re-resolves `CodeText` fresh at click time — the same
  // "never trust a captured range" contract every fenced-code control
  // follows — since the menu itself may have stayed open across an edit.
  // A genuine parse/syntax error in the code (invalid/incomplete content
  // for the declared language) leaves the document untouched, same as
  // before — the standalone button's own visible error-icon feedback has
  // no equivalent surface once this is a menu item; disclosed here as a
  // known simplification rather than left silent.
  const handleFormatFencedCode = () => {
    const view = viewRef.current;
    if (!fencedCodeMenu || !view) {
      return;
    }
    const source = liveFencedCodeActionSource(view, fencedCodeMenu.anchor.current, fencedCodeMenu.nodeFrom, fencedCodeMenu.nodeTo);
    if (!source) return;
    const revision = view.state.doc;
    const nodeFrom = source.from;
    const info = resolveFencedCodeInfoRange(view.state, nodeFrom);
    const parserName = resolveFormatterParser(info?.rawInfo ?? '');
    const range = resolveFencedCodeTextRange(view.state, nodeFrom);
    if (!parserName || !range) {
      return;
    }
    const code = view.state.sliceDoc(range.from, range.to);
    formatCode(parserName, code).then(
      (formatted) => {
        const currentView = viewRef.current;
        if (currentView !== view || currentView.state.doc !== revision || formatted === code) {
          return;
        }
        // Re-resolved fresh, not the `range` captured above, in case the
        // document changed during the async format — only replace when
        // the block still holds exactly the text that was sent for
        // formatting, matching the previous button's own staleness guard.
        const currentRange = resolveFencedCodeTextRange(currentView.state, nodeFrom);
        if (!currentRange || currentView.state.sliceDoc(currentRange.from, currentRange.to) !== code) {
          return;
        }
        commitFencedCodeEdit(currentView, source, { from: currentRange.from, to: currentRange.to, insert: formatted });
      },
      () => {
        // Parse/syntax error — document left untouched, matching the
        // previous button's own non-destructive failure behavior. Its
        // visible error-icon feedback has no equivalent surface now that
        // this is a menu item rather than a persistent button — a
        // disclosed simplification, not an oversight.
      }
    );
  };

  const applyImageMenuPresentation = (patch: {
    readonly mode?: ImageDisplayMode;
    readonly alignment?: MediaAlignment;
  }) => {
    const view = viewRef.current;
    if (!imageMenu || !view) {
      return;
    }
    const source = liveMediaActionSource(view, imageMenu.anchor.current);
    if (!source || !source.widget.matches('.cm-image-container')) return;
    const ui = getImageUiState(view.state, source.from, source.to);
    // Persists mode into the Markdown source alongside the ephemeral CM6
    // state, one transaction — closing the gap `imageUiState.ts`'s own
    // `displayMode` doc comment used to describe as "an explicit, separate,
    // not-yet-decided later concern." Without this, a selected mode
    // would render correctly for the rest of this session but silently
    // fall back to Fill the moment the note is reopened (a fresh
    // `EditorState`), and a subsequent resize commit would have no
    // persisted mode of its own to preserve. Everything not in `patch` (width,
    // height, and whichever of mode/alignment isn't being changed) is read fresh
    // and passed through unchanged — this dispatch's only intended effect is
    // the field(s) in `patch`.
    //
    // `presentationOnlyEdit` (flicker fix): this transaction's `changes`
    // rewrite the image's own `|width,alignment,mode` pipe segment, which
    // lives inside the Image node's own range — without this marker,
    // `imageUiState.ts`'s pessimistic `broken`-forcing block would treat
    // it as a genuine content edit and flash the working image through
    // its broken card before a recovery probe resolved it back, which is
    // what actually caused the reported "image disappears and then
    // renders again" flicker. See that effect's own doc comment for the
    // full mechanism.
    const current = getImagePresentation(view.state, source.to);
    let next: ImagePresentation = { ...current, ...patch };
    if (patch.mode === 'fit' && ui.displayMode === 'fill') {
      // Fill -> Fit: the box keeps its height and the width follows from the image's proportions,
      // so it shows whole at the same height (not full width with a new, taller height).
      const container = imageMenu.anchor.current.closest<HTMLElement>('.cm-image-container');
      const image = container?.querySelector('img');
      const box = container?.getBoundingClientRect();
      const size = resolveFitSizeOnSwitch({
        boxWidth: box?.width ?? 0,
        boxHeight: box?.height ?? 0,
        naturalWidth: image?.naturalWidth ?? 0,
        naturalHeight: image?.naturalHeight ?? 0,
        currentWidth: current.width,
      });
      if (size) {
        next = { ...next, width: size.width, height: size.height };
      }
    }
    if (patch.mode === 'fill' && ui.displayMode !== 'fill') {
      // Fit -> Fill: the box takes the full width and keeps the height it has on screen right now,
      // so the height carries across the switch (as it does going the other way). With nothing
      // measurable, nothing is saved and the default Fill height applies.
      const container = imageMenu.anchor.current.closest<HTMLElement>('.cm-image-container');
      const renderedHeight = container ? Math.round(container.getBoundingClientRect().height) : 0;
      next = {
        ...next,
        width: DEFAULT_IMAGE_PRESENTATION.width,
        height: renderedHeight > 0 ? renderedHeight : null,
      };
    }
    const changes = computeImagePresentationUpdate(view.state, source.to, next);
    // `setImageUiState`'s own `pos`/`to` must be given in *this
    // transaction's post-change* coordinate space — `imageUiStateField.
    // update()` inserts an effect's `pos`/`to` directly into `next`
    // (already `value.map(tr.changes)`, i.e. post-change), with no
    // mapping of its own applied (correctly so: every *other* dispatch
    // site fires effect-only, with no `changes` at all, so pre-change and
    // post-change coordinates are identical there and no mapping is ever
    // needed). `imageMenu.pos`/`imageMenu.to` are resolved against
    // `view.state` *before* this dispatch — the pre-change document — so
    // passing them through unmapped was a real, confirmed bug: `changes`
    // rewrites the pipe segment *inside* the node's own range, which
    // almost always changes its length (`fit` vs `fill` alone differ by a
    // character, and adding/removing the segment entirely is a bigger
    // delta), so the stale pre-change `to` silently corrupts the stored
    // RangeSet entry — not throwing immediately, but the *next* transaction
    // to touch the field (`value.map(tr.changes)`, at the top of `update`)
    // calls `mapPos` on that stale position against a changeset whose own
    // recorded pre-change length no longer reaches it, throwing exactly
    // "Position N is out of range for changeset of length M." Mapping both
    // through the same `changes` this transaction is already dispatching
    // (via `EditorState.changes()`, which builds the identical `ChangeSet`
    // CM6 itself will apply) keeps every position in the one coordinate
    // space the field actually expects.
    const mappedChanges = view.state.changes(changes);
    commitMediaPresentation(view, source, changes, [
      setImageUiState.of({
        pos: mappedChanges.mapPos(source.from),
        to: mappedChanges.mapPos(source.to, 1),
        state: { ...ui, displayMode: patch.mode ?? ui.displayMode },
      }),
    ]);
  };

  const handleSelectImageDisplayMode = (mode: ImageDisplayMode) => applyImageMenuPresentation({ mode });
  const handleSelectImageAlignment = (alignment: MediaAlignment) => applyImageMenuPresentation({ alignment });

  // "Position" for a PDF embed — rewrites only this embed's own `|…,alignment` segment (the same
  // presentation-only transaction the PDF resize handle commits), never the PDF file.
  const handleSelectPdfAlignment = (alignment: MediaAlignment) => {
    const view = viewRef.current;
    if (!pdfMenu || !view) {
      return;
    }
    const source = liveMediaActionSource(view, pdfMenu.anchor.current);
    if (!source || source.kind !== 'Embed' || !source.widget.matches('.cm-pdf-embed-container')) return;
    const current = getPdfPresentation(view.state, source.to);
    const changes = computePdfPresentationUpdate(view.state, source.to, { ...current, alignment });
    commitMediaPresentation(view, source, changes);
  };

  const imageMenuResource = imageMenu ? resolveImageResource?.(imageMenu.copyUrl ?? imageMenu.url) : undefined;
  const liveImageMenuSource = () => {
    const view = viewRef.current;
    if (!imageMenu || !view || !mayAccessMedia(imageMenu)) return false;
    const source = liveMediaActionSource(view, imageMenu.anchor.current);
    if (!source || !source.widget.matches('.cm-image-container') ||
        source.from !== imageMenu.pos || source.to !== imageMenu.to) return false;
    return true;
  };
  const liveImageMenuResource = () => {
    if (!imageMenu || !liveImageMenuSource()) return;
    const resource = resolveImageResourceRef.current?.(imageMenu.copyUrl ?? imageMenu.url);
    return resource?.resourceId === imageMenuResource?.resourceId ? resource : undefined;
  };
  const revealImageLocation = (action: (id: string) => void) => {
    const resource = liveImageMenuResource();
    if (resource) action(resource.resourceId);
  };

  const revealNoteLocation = (action: (id: string) => void) => {
    const view = viewRef.current;
    if (!noteEmbedMenu || !view || !mayAccessMedia(noteEmbedMenu)) return;
    const source = liveMediaActionSource(view, noteEmbedMenu.anchor.current);
    if (!source || !source.widget.matches('.cm-note-embed') ||
        source.from !== noteEmbedMenu.pos || source.to !== noteEmbedMenu.to) return;
    action(noteEmbedMenu.pageId);
  };

  const canRevealLocation = (kind: 'page' | 'resource', id: string | undefined) =>
    !!id && !!onRevealInClutter && !!canRevealInClutter?.({ kind, id });
  const isLivePdfMenuResource = (id: string) => {
    const view = viewRef.current;
    if (!pdfMenu || !view || !mayAccessMedia(pdfMenu) || pdfMenu.resourceId !== id) return false;
    const source = liveMediaActionSource(view, pdfMenu.anchor.current);
    return !!source && source.widget.matches('.cm-pdf-embed-container') &&
      source.from === pdfMenu.pos && source.to === pdfMenu.to;
  };
  const revealPdfInClutter = (id: string) => {
    if (isLivePdfMenuResource(id)) onRevealInClutter?.({ kind: 'resource', id });
  };
  const moveResourceId = pdfMenu?.resourceId ?? (imageMenu?.copyUrl !== undefined ? imageMenuResource?.resourceId : undefined) ?? null;
  const blockMove = useBlockResourceMove({
    anchor: pdfMenu?.anchor ?? imageMenu?.anchor ?? null,
    resourceId: moveResourceId,
    destinations: resourceMoveDestinations,
    onMoveResource, onCreateFolder,
    canMoveResource: id => !readOnlyRef.current && !!viewRef.current && !viewRef.current.state.readOnly &&
      !viewRef.current.composing && (canMoveResource?.(id) ?? true),
    canStart: () => blockMenuRef.current === blockMenu && moveResourceId !== null &&
      (pdfMenu ? isLivePdfMenuResource(moveResourceId) : liveImageMenuResource()?.resourceId === moveResourceId),
  });

  const handleCopyImageLink = () => {
    if (!imageMenu || !liveImageMenuSource()) {
      return;
    }
    // `copyUrl`, when present, is what a local Resource embed wants copied
    // instead of `url` (which for an embed is the resolved, loadable file
    // URL, not the vault-relative text the Markdown itself carries) — see
    // OpenImageMenuParams.copyUrl's own doc comment. `undefined` for a
    // standard Markdown image, where `url` already is the right value.
    void copyWithFeedback(imageMenu.copyUrl ?? imageMenu.url,
      imageMenu.copyUrl === undefined ? 'URL copied' : 'Path copied', toast);
  };

  const handleSetCoverImage = () => {
    if (!imageMenu || readOnlyRef.current || !(canEditRef.current?.() ?? true)) {
      return;
    }
    onSetCoverImage?.(imageMenu.copyUrl ?? imageMenu.url);
  };

  // Same copyUrl-vs-url rule as handleSetCoverImage above — reads
  // imageMenu's state (the inline size/options menu). ImageOverlay's own
  // "Set as cover image" is handled by onImageClickRef's own
  // onOpenImageOverlay call instead (ImageOverlay itself is no longer
  // rendered by this component — see MarkdownEditor.types.ts's
  // `onOpenImageOverlay` doc comment).
  const handleDownloadImage = () => {
    if (!imageMenu || !liveImageMenuSource()) {
      return;
    }
    onDownloadImage?.(imageMenu.copyUrl ?? imageMenu.url);
  };

  // "Save to vault" — only for a remote image: an http(s) `url` with no `copyUrl` (a local vault
  // image always has one, its vault-relative reference). Anything else has nothing to save.
  const imageMenuIsRemote =
    imageMenu !== null && imageMenu.copyUrl === undefined && /^https?:\/\//.test(imageMenu.url);
  const imageMenuCanCopy = !!onCopyImage && !!imageMenu &&
    (imageMenuIsRemote || imageMenu.copyUrl !== undefined);
  const handleCopyImage = () => {
    const view = viewRef.current;
    if (!imageMenuCanCopy || !imageMenu || !view || !liveImageMenuSource()) return;
    // The app's existing clipboard owner begins its write synchronously
    // in this user gesture, before awaiting the original image bytes.
    onCopyImage?.(imageMenu.copyUrl ?? imageMenu.url);
  };
  const handleSaveImageToVault = () => {
    if (!imageMenu || !imageMenuIsRemote || readOnlyRef.current || !(canEditRef.current?.() ?? true)) {
      return;
    }
    onSaveImageToVault?.(imageMenu.url);
  };

  // "Remove" — only ever edits this note's own Markdown text (never the
  // underlying resource); see embedRemovalRange.ts's own doc comment for
  // the Remove-vs-Archive product rule this enforces.
  const handleRemoveImage = () => {
    const view = viewRef.current;
    if (!imageMenu || !view) {
      return;
    }
    removeEmbedAtWidget(view, imageMenu.anchor.current);
  };

  // Same freshness pattern as resolveWikiLinkRef above, for Tag's decoration/mouse/keymap accessor.
  const resolveTagRef = useRef(resolveTag);
  resolveTagRef.current = resolveTag;

  // Same freshness pattern, for Tag's completion source accessor below.
  const getTagSuggestionsRef = useRef(getTagSuggestions);
  getTagSuggestionsRef.current = getTagSuggestions;

  // Same freshness pattern, for Date's decoration/mouse/keymap accessor.
  const resolveDateRef = useRef(resolveDate);
  resolveDateRef.current = resolveDate;

  // The one shared implementation behind every "navigate to content in the
  // editor" entry point — the imperative `revealRange`/`revealRanges`
  // handle methods below, and the `pendingReveal`-prop effect further down
  // (`MarkdownEditorProps`'s own doc comment on that prop explains why the
  // real Task/Tag navigation flows go through the prop, not these
  // methods). One business rule, one implementation, per
  // docs/engineering/implementation-workflow.md's "never duplicate a business rule" rule
  // — a future search/backlink/mention navigation gets this same behavior
  // for free by calling `revealRanges`, not by writing a parallel version.
  //
  // Never an EditorSelection — the original (Task-only) implementation
  // selected the target text, which made the selection live editing
  // state: typing immediately after navigation replaced it instead of
  // inserting at the user's actual cursor. This leaves `state.selection`
  // completely untouched (so normal cursor placement/typing continues
  // exactly as before) and shows every target's position with a purely-
  // visual, self-expiring `Decoration.line` instead
  // (`editorRevealHighlight.ts`) — one line per target, deduplicated,
  // never a sub-line text-range highlight (see that module's own doc
  // comment for why this is a permanent Clutter interaction rule, not a
  // per-caller choice).
  //
  // Scrolling is a plain DOM `scrollTo` on the real scrolling ancestor,
  // not CM6's own `EditorView.scrollIntoView` effect — this view's
  // `.cm-scroller` is `overflow: visible` (see `findScrollableAncestor`'s
  // own doc comment above), so CM6's built-in scroll-into-view has no
  // visible effect in this app's actual layout; the ancestor found at
  // mount time is the element that really scrolls. Only ever scrolls to
  // `ranges[0]` — per the product spec's "don't repeatedly scroll through
  // far-apart occurrences," a multi-target reveal (e.g. several tag
  // occurrences) lands on the first one and highlights every target at
  // once, rather than visiting each in turn. Skipped entirely when that
  // first target's line is already on screen.
  function applyEditorReveal(view: EditorView, ranges: readonly { readonly from: number; readonly to: number }[]) {
    if (ranges.length === 0) {
      return;
    }

    const docLength = view.state.doc.length;
    const clampedRanges = ranges.map((range) => {
      const safeFrom = Math.min(Math.max(range.from, 0), docLength);
      const safeTo = Math.min(Math.max(range.to, safeFrom), docLength);
      return { from: safeFrom, to: safeTo };
    });

    // A target inside a folded section has no coordinates and no visible highlight until that section is open.
    unfoldToReveal(
      view,
      clampedRanges.map((range) => range.from)
    );

    view.dispatch({ effects: setRevealHighlight.of(clampedRanges) });
    const reveal = getRevealState(view.state);
    const firstCell = reveal?.firstCell;
    if (reveal && firstCell) {
      // The table is a block replacement: coordsAtPos of a raw row only
      // identifies the widget, not its physical cell. Scroll the real cell
      // within both the horizontal table scrollport and the page.
      const scrollCell = (remaining: number): void => {
        const current = getRevealState(view.state);
        if (viewRef.current !== view || !current?.visible || current.ranges !== reveal.ranges) return;
        const cell = revealCellElement(view, firstCell);
        if (!cell) {
          if (remaining > 0) view.dom.ownerDocument.defaultView?.requestAnimationFrame(() => scrollCell(remaining - 1));
          return;
        }
        const scroll = cell.closest<HTMLElement>('.cm-table-scroll');
        const ancestor = scrollAncestorRef.current;
        const rect = cell.getBoundingClientRect();
        const viewport = ancestor ? scrollViewportBounds(ancestor) : undefined;
        const horizontal = scroll ? physicalScrollBounds(scroll) : undefined;
        const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
        if (scroll && horizontal && (rect.left < horizontal.left || rect.right > horizontal.right)) {
          const left = Math.max(0, scroll.scrollLeft + selectedCellRevealDelta({start:horizontal.left,end:horizontal.right},{start:rect.left,end:rect.right}));
          if (typeof scroll.scrollTo === 'function') scroll.scrollTo({ left, behavior });
          else scroll.scrollLeft = left;
        }
        if (ancestor && viewport && (rect.top < viewport.top || rect.bottom > viewport.bottom)) {
          const top = Math.max(0, ancestor.scrollTop + centeredRevealDelta({start:viewport.top,end:viewport.bottom},{start:rect.top,end:rect.bottom}));
          if (typeof ancestor.scrollTo === 'function') ancestor.scrollTo({ top, behavior });
          else ancestor.scrollTop = top;
        }
      };
      if (!revealCellElement(view, firstCell)) {
        // Materialise the block first when it is outside the CM6 viewport.
        // A bounded retry waits for its real DOM rather than guessing a row
        // height. Subsequent reveals or edits invalidate this request.
        const ancestor = scrollAncestorRef.current;
        if (ancestor) {
          const block = view.lineBlockAt(firstCell.tableFrom);
          const viewport = scrollViewportBounds(ancestor);
          ancestor.scrollTop = Math.max(0, ancestor.scrollTop + view.documentTop + block.top - viewport.top);
        }
      }
      scrollCell(90);
      if (!readOnly) focusEditorIfNeeded(view);
      return;
    }

    const firstLine = view.state.doc.lineAt(clampedRanges[0]!.from);

    const scrollAncestor = scrollAncestorRef.current;
    if (scrollAncestor) {
      const ancestorRect = scrollViewportBounds(scrollAncestor);
      // `coordsAtPos` has no answer for a line CM6 has not rendered — a target far from where an already-open
      // note is scrolled — and skipping the scroll then left the reveal highlighting a line nobody could see.
      // CM6's height map knows every line's position, rendered or not (an estimate until it is measured).
      const lineBlock = view.lineBlockAt(firstLine.from);
      const lineCoords =
        view.coordsAtPos(firstLine.from) ?? { top: view.documentTop + lineBlock.top, bottom: view.documentTop + lineBlock.bottom };
      const alreadyVisible =
        !!lineCoords && lineCoords.top >= ancestorRect.top && lineCoords.bottom <= ancestorRect.bottom;
      if (lineCoords && !alreadyVisible) {
        const targetScrollTop = Math.max(0, scrollAncestor.scrollTop + centeredRevealDelta(
          {start:ancestorRect.top,end:ancestorRect.bottom},{start:lineCoords.top,end:lineCoords.bottom}));
        // The browser's own smooth-scroll animation, not a custom rAF
        // loop — `Element.scrollTo({ behavior: 'smooth' })` is natively
        // supported by every target runtime here and needs no manual
        // easing/cancellation logic. `'auto'` (an immediate jump, same as
        // the plain `scrollTop =` this replaced) under `prefers-reduced-
        // motion: reduce`, per that preference's own purpose — some users
        // get motion-sick or disoriented from animated scrolling and have
        // explicitly opted out of it at the OS level.
        //
        // `scrollTo` is feature-detected, not assumed: `scrollAncestor` is
        // some arbitrary real DOM ancestor this component found via
        // `findScrollableAncestor`, and jsdom's own `Element` (this
        // component's test environment) doesn't implement it at all, only
        // the plain `scrollTop` setter — falling back to that keeps this
        // function correct (just non-animated) in an environment lacking
        // the method, rather than throwing.
        if (typeof scrollAncestor.scrollTo === 'function') {
          scrollAncestor.scrollTo({
            top: targetScrollTop,
            behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          });
        } else {
          scrollAncestor.scrollTop = targetScrollTop;
        }
        // Not updated here with the (pre-animation) current value — an
        // animated `scrollTo` doesn't reach `targetScrollTop` until the
        // animation finishes, well after this synchronous call returns.
        // The existing `scrollPollInterval` below (300ms cadence) already
        // keeps this ref converging on the real position during and after
        // the animation; writing a stale value here would only fight it.
      }
    }

    if (!readOnly) {
      focusEditorIfNeeded(view);
    }
  }

  useImperativeHandle(ref, () => ({
    applyBodyWithMetadata(markdown, step) {
      const view = viewRef.current;

      if (!view || readOnly) {
        return;
      }

      applyBodyWithMetadataStep(view, markdown, step);
    },
    focus() {
      if (readOnly) {
        return;
      }

      if (viewRef.current) focusEditorIfNeeded(viewRef.current);
    },
    focusAtNewLineAtStart() {
      const view = viewRef.current;
      if (!view || readOnly) {
        return;
      }
      view.dispatch({
        changes: { from: 0, insert: '\n' },
        selection: EditorSelection.cursor(0),
        scrollIntoView: true,
      });
      focusEditorIfNeeded(view);
    },
    focusAtPoint(clientX, clientY) {
      const view = viewRef.current;
      if (!view || readOnly) {
        return;
      }
      focusEditorAtPoint(view, clientX, clientY);
    },
    focusAtTop(clientX) {
      const view = viewRef.current;
      if (!view || readOnly) {
        return;
      }
      const first = view.coordsAtPos(0);
      const y = first ? (first.top + first.bottom) / 2 : view.contentDOM.getBoundingClientRect().top + 1;
      const pos = view.posAtCoords({ x: clientX, y }, false);
      view.dispatch({ selection: EditorSelection.cursor(pos), scrollIntoView: true });
      focusEditorIfNeeded(view);
    },
    revealRange(from, to) {
      const view = viewRef.current;
      if (!view) {
        return;
      }
      applyEditorReveal(view, [{ from, to }]);
    },
    revealRanges(ranges) {
      const view = viewRef.current;
      if (!view) {
        return;
      }
      applyEditorReveal(view, ranges);
    },
  }));

  /**
   * The mount effect's body, extracted to a plain callable so the
   * Tauri-dev-only HMR handler below can re-run *exactly* this same
   * construction path (not a second, parallel implementation) when a
   * CM6 rendering module changes underneath an already-mounted editor.
   * Defined fresh per render like any other function in this component
   * body, but only ever invoked from the mount effect (initial render's
   * closure) and from that effect's own HMR registration (same
   * closure) — never across a re-render, so this carries no more
   * staleness risk than the rest of this component's existing
   * mount-is-once-per-pageId design already has.
   */
  function mountEditor(): (() => void) | undefined {
    const container = containerRef.current;

    if (!container) {
      return undefined;
    }

    const cachedSession = getCachedEditorSession(pageId);

    // A remount for the *Enable emoji lists* setting continues from the live view, not from this closure's props
    // (the first render's): the document, mode and selection it had when the setting changed.
    const resume = grammarRemountRef.current;
    grammarRemountRef.current = null;
    const startDoc = resume?.doc ?? markdown;
    const startReadOnly = resume ? readOnlyRef.current : readOnly;

    // The options of the extension factory, built once per mount and reused to switch the editor between
    // editable and read-only on the live view. Every getter reads a ref, and the menu getters read the
    // CURRENT mode (`readOnlyRef`), so a switch needs no rebuild of anything that holds them.
    const extensionOptions = {
      resolveWikiLink: () => resolveWikiLinkRef.current,
      getWikiLinkSuggestions: () => getWikiLinkSuggestionsRef.current,
      getEmbedSuggestions: () => getEmbedSuggestionsRef.current,
      getHeadingSuggestions: () => getHeadingSuggestionsRef.current,
      resolveEmbedImage: () => resolveEmbedImageRef.current,
      resolveEmbedPdf: () => resolveEmbedPdfRef.current,
      resolvePageEmbed: () => resolvePageEmbedRef.current,
      onImageClick: () => onImageClickRef.current,
      // A read-only editor offers no menu that changes the document or the embedded resource — the same
      // stubs a note embed's nested view uses — instead of relying on CSS to hide the buttons that open them.
      onOpenImageMenu: () => (!readOnlyRef.current || lockedMediaAccessRef.current ? onOpenImageMenuRef.current : undefined),
      onPdfEmbedClick: () => onPdfEmbedClickRef.current,
      onOpenPdfMenu: () => (!readOnlyRef.current || lockedMediaAccessRef.current ? onOpenPdfMenuRef.current : undefined),
      onOpenPage: () => onOpenPageRef.current,
      onOpenNoteEmbedMenu: () => (!readOnlyRef.current || lockedMediaAccessRef.current ? onOpenNoteEmbedMenuRef.current : undefined),
      onOpenFencedCodeMenu: () => (!readOnlyRef.current || lockedMediaAccessRef.current?.({ kind: 'code' }) ? onOpenFencedCodeMenuRef.current : undefined),
      onOpenUrlPasteMenu: () => (readOnlyRef.current ? undefined : onOpenUrlPasteMenuRef.current),
      onOpenTableHandleMenu: () => (readOnlyRef.current ? undefined : onOpenTableHandleMenuRef.current),
      resolveImageSrc: () => resolveImageSrcRef.current,
      pasteAssets: () => (readOnlyRef.current ? undefined : pasteAssetsRef.current),
      resolveTag: () => resolveTagRef.current,
      getTagSuggestions: () => getTagSuggestionsRef.current,
      resolveDate: () => resolveDateRef.current,
      onTaskCheckboxToggled: () => onFlushRef.current?.(),
      getFoldStateStore: () => foldStateStoreRef.current,
      hostPageId: pageId,
    };
    extensionOptionsRef.current = extensionOptions;
    appliedReadOnlyRef.current = startReadOnly;

    const view = createEditorView({
      doc: startDoc,
      parent: container,
      // Per-document CM6 undo/redo history + scroll preservation
      // (docs/decisions/editor-decision-log.md's entries of that name):
      // `createEditorView` itself guards both against a stale/mismatched
      // cache entry (its own `restoreHistory`/`restoreScrollEffect`
      // doc comments) — silently falls back to a fresh state (and default
      // scroll) if the cached snapshot's embedded document no longer
      // matches `markdown`, e.g. because something changed this page's
      // content elsewhere while it was closed (`PageOperations.mutateBody()`).
      // This lookup is therefore always safe to pass through
      // unconditionally, cache hit or miss.
      restoreHistory: cachedSession?.history,
      restoreScrollEffect: cachedSession?.scrollEffect,
      // ADR-033: durable, cross-restart fold-range restoration — a
      // separate source (FoldStateStore) from restoreHistory's
      // session-lifetime cachedSession above, independently gated inside
      // createEditorView (see that option's own doc comment for why the
      // two are never merged into one restore-or-not decision).
      restoreFoldJSON: foldStateStore?.get(pageId),
      // Read-only keeps folding: folding never changes the document, and a note's folded sections must
      // stay expandable.
      readOnly: startReadOnly,
      enableFolding: true,
      // The full rendering/interaction extension list is built by the one
      // shared factory (`buildEditorExtensions.ts`) a note embed's own
      // nested, permanently read-only `EditorView` also calls (from
      // `embedLivePreview.ts`, when a `![[Page]]` target resolves) — see
      // that factory's own doc comment for why this extraction exists and
      // exactly which extensions differ (`readOnly: false` here keeps
      // every editing keymap/autocomplete/normalization extension
      // included, unlike a note embed's own build). `readOnly` here must
      // stay in sync with the `readOnly: false` (default) this same
      // `createEditorView()` call above implicitly uses — no explicit
      // `readOnly` option is passed to `createEditorView` for the
      // top-level editor, exactly as before this extraction.
      // Mode-dependent groups live in compartments (buildSwitchableEditorExtensions), so archiving or restoring
      // an open page re-configures THIS view instead of replacing it. Arrowing out of the top of the body into
      // the title is a caret movement: the exit-up keymap exists only while editable.
      extensions: [...buildSwitchableEditorExtensions(extensionOptions, startReadOnly, [
        editorExitUp(() => onExitUpRef.current),
        // Main page editor only (embeds, references and table cells never install it).
        caretBottomClearanceExtension(),
        editorBottomClick,
      ]), invalidEmbedMenuOpener.of(onOpenInvalidMenuRef.current),
        lockedMediaAccess.of(target => lockedMediaAccessRef.current?.(target) ?? false),
        EditorView.updateListener.of(update => {
          const request = blockMenuRef.current;
          if (request?.kind === 'invalid' && !request.anchor.current.isConnected) closeBlockMenu('invalid');
          if (update.startState.readOnly !== update.state.readOnly ||
              (update.state.readOnly && update.transactions.some(tr =>
                tr.effects.some(effect => effect.is(refreshInlinePresentation))))) {
            refreshLockedMediaControls(update.view);
          }
        })],
      onDocChange: (nextMarkdown) => onEditRef.current?.(nextMarkdown),
      canEdit: () => canEditRef.current?.() ?? true,
      onMetadataHistoryStep: (change) => onMetadataHistoryStepRef.current?.(change),
      onBlur: () => onFlushRef.current?.(),
    });
    viewRef.current = view;
    if (resume) {
      const length = view.state.doc.length;
      view.dispatch({
        selection: EditorSelection.single(Math.min(resume.anchor, length), Math.min(resume.head, length)),
      });
    }

    const detachTableOutsideClickHandling = attachTableOutsideClickHandling(view);

    // Applied after mount, not via createEditorView's own `scrollTo`
    // config (which is scoped to CM6's internal `.cm-scroller` — see
    // `findScrollableAncestor`'s doc comment for why that alone doesn't
    // produce a visible effect in this app's real layout): the ancestor
    // that actually scrolls is outside CM6's own DOM, so restoring its
    // `scrollTop` is a plain DOM write, done here once the view's content
    // (and therefore the ancestor's real `scrollHeight`) exists. Gated on
    // the identical doc-match check `createEditorView` already applies to
    // `restoreHistory`/`restoreScrollEffect` — a session's scroll
    // position is exactly as untrustworthy to restore as its history when
    // the underlying document changed externally while this page was
    // closed, and this is a *separate* restore path that needs its own
    // copy of that same guard, not an assumption that createEditorView's
    // internal gate already covered it.
    scrollAncestorRef.current = findScrollableAncestor(container);
    const cachedSessionMatchesDoc =
      cachedSession !== undefined && docTextMatches(cachedSession.history, startDoc);
    if (scrollAncestorRef.current && cachedSession?.domScrollTop !== undefined && cachedSessionMatchesDoc) {
      scrollAncestorRef.current.scrollTop = cachedSession.domScrollTop;
      lastKnownScrollTopRef.current = cachedSession.domScrollTop;
    } else {
      lastKnownScrollTopRef.current = scrollAncestorRef.current?.scrollTop;
    }

    // Restoring the *document*'s previous selection (via `restoreHistory`
    // above) never implies restoring *focus* — `EditorState.fromJSON`
    // carries selection along automatically, but focus is a DOM/EditorView
    // concern EditorState knows nothing about (confirmed by reading CM6's
    // own state/view separation, not assumed). Priority, per
    // docs/decisions/editor-decision-log.md's "Focus restoration" entry:
    // (1) a restorable cached session with real, established prior
    // engagement (`hasEstablishedEditingPosition` — not merely "a cache
    // entry exists": one gets written on *every* unmount unconditionally,
    // including a page that was opened and immediately closed untouched,
    // and React StrictMode's own dev-only mount-unmount-remount cycle,
    // which would otherwise manufacture a trivially-matching "session" out
    // of a brand-new, never-touched page's own component lifecycle —
    // caught directly: a brand-new empty-title draft's second StrictMode
    // mount found a cache entry from its own first mount's cleanup, and
    // very nearly stole focus from the title as a result) always focuses
    // the editor — the user is returning to an established editing
    // position and should be able to keep typing immediately, regardless
    // of whether that session happened to be focused when it was last
    // closed; (2) otherwise, `focusOnOpen` (computed by `PageHost.tsx`,
    // mirroring `Page.tsx`'s own "empty title -> focus title" policy: the
    // editor is the open-time focus target only when the title is *not*
    // empty) decides instead — a brand-new, empty-title page leaves the
    // title as the first editing target, exactly as before. Called after
    // the scroll restore immediately above so a focused caret settles into
    // its already-correctly-scrolled position, and only once `view` is
    // fully constructed and attached (`createEditorView`'s `new
    // EditorView({..., parent})` already attaches synchronously —
    // `view.focus()` here is not called before that has happened).
    // A read-only editor never takes focus: there is no caret to place, and nothing to type.
    if (!readOnly && ((cachedSessionMatchesDoc && hasEstablishedEditingPosition(view)) || focusOnOpen)) {
      requestMountFocus(() => {
        // Only the original live, editable view may take focus on reveal.
        if (viewRef.current === view && !readOnlyRef.current) focusEditorIfNeeded(view);
      });
    }

    // Sampled on a short interval, not a `scroll` event listener — a
    // deliberate choice, not the first one tried. A `scroll`-event
    // listener is the more obvious design and was implemented first, but
    // it shares a real failure mode with a live unmount-time read: the
    // browser's own scroll-position clamping (a page switch replaces this
    // page's tall content with the next page's much shorter content, and
    // `.page__content`'s `scrollTop` is clamped to fit the new,
    // now-current `scrollHeight` — confirmed directly: switching from a
    // 40-line, scrolled-to-400px page to a near-empty one left `scrollTop`
    // at `0`) *also* fires a `scroll` event, and does so as part of the
    // very same DOM mutation React's commit phase performs *before*
    // running this component's own unmount cleanup — so a listener-based
    // "last known" value is just as vulnerable to being overwritten by
    // the clamp's own event as a live read is. Polling sidesteps this
    // categorically: the interval is cleared (below) as the very first
    // step of cleanup, before anything else runs, so no poll can ever
    // observe a post-mutation, already-clamped value — the last sample
    // is always from while this page's own content (and therefore its
    // real, correct scrollHeight) was still the one in the DOM. 300ms is
    // an approximate-restoration tolerance, not a precision guarantee —
    // scroll position restoration doesn't need pixel accuracy.
    const scrollPollInterval = window.setInterval(() => {
      lastKnownScrollTopRef.current = scrollAncestorRef.current?.scrollTop;
    }, 300);

    return () => {
      // Cleared FIRST, before anything else in this cleanup — the
      // ordering is load-bearing (see scrollPollInterval's own doc
      // comment): stops any further sampling before React's own DOM
      // mutation for this switch has a chance to change what
      // scrollAncestorRef.current.scrollTop reads as.
      window.clearInterval(scrollPollInterval);

      // Captured before destroy() (which invalidates the view) — this is
      // the write side of the session cache read via
      // restoreHistory/restoreScrollEffect/domScrollTop above. Runs on
      // every unmount, including a real page switch (the common, intended
      // case) and this component's own StrictMode double-invoke in dev
      // (harmless: the second mount's own read overwrites this with the
      // same content moments later). `scrollSnapshot()` is CM6's own
      // documented capture — safe to call even if the view never
      // scrolled (captures the default/top position in that case).
      // `lastKnownScrollTopRef` (not a live read of
      // `scrollAncestorRef.current.scrollTop`) is the plain-DOM
      // counterpart that actually matters in this app's layout — see its
      // own doc comment for why a live read here is already too late.
      setCachedEditorSession(pageId, {
        history: captureEditorHistory(view),
        scrollEffect: view.scrollSnapshot(),
        domScrollTop: lastKnownScrollTopRef.current,
      });
      // ADR-033: captured at the same unmount moment as the session
      // cache above, but written to the independent, durable
      // FoldStateStore instead — survives an app restart, not just this
      // note-switch. Optional-chained: a test call site that omits
      // foldStateStore simply doesn't persist folds, matching the
      // pre-ADR-033 baseline exactly.
      foldStateStore?.set(pageId, serializeFoldState(view));
      detachTableOutsideClickHandling();
      view.destroy();
      viewRef.current = null;
    };
  }

  useEffect(() => {
    activeEditorCleanupRef.current = mountEditor() ?? null;

    // Tauri-dev-only EditorView HMR remount — see `ENABLE_TAURI_DEV_EDITOR_HMR`'s
    // own doc comment above for the full rationale. `import.meta.hot` is
    // `undefined` outside a Vite dev server (never true in any production
    // build), and `isTauri()` is this codebase's existing runtime check
    // (`Application.ts`, `AppShell.tsx`, `main.tsx`) — the combination is
    // true only in the one runtime this is meant for. `accept()` is
    // registered once here, at real-mount time, matching this effect's own
    // existing "mounted once per pageId" contract; it re-runs `mountEditor()`
    // through the exact same construction path (including the
    // `getCachedEditorSession`/`restoreHistory`/`restoreScrollEffect`
    // read and the cleanup's own `setCachedEditorSession` write), so
    // document, undo/redo history, and scroll position survive the rebuild
    // exactly as they already do for an ordinary page-switch remount.
    // Active table-cell/nested-editor state is not preserved across this
    // rebuild — unchanged from today's existing behavior for any other
    // remount of this component.
    if (import.meta.hot && ENABLE_TAURI_DEV_EDITOR_HMR && isTauri()) {
      import.meta.hot.accept(() => {
        activeEditorCleanupRef.current?.();
        activeEditorCleanupRef.current = mountEditor() ?? null;
      });
    }

    // Mounted once per pageId (React's key={activePageId} on this
    // component, in PageHost.tsx, already forces a full remount on every
    // page switch — this effect doesn't need pageId in its own deps to
    // "notice" that, matching the existing markdown-is-mount-only comment
    // below). The markdown prop's initial value seeds the view here,
    // later changes are handled by the sync effect below — matches the
    // previous implementation, where the DOM node was likewise created
    // once by JSX and only ever updated via a separate effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => activeEditorCleanupRef.current?.();
  }, []);

  // The *Enable emoji lists* setting changes what the parser produces, and most decorations rebuild only when the
  // document changes, so the open editor is rebuilt through the same path as the HMR remount above: the document,
  // undo history, folds, scroll and selection carry over, and nothing is written to the note.
  useEffect(() => {
    return subscribeEnableEmojiLists(() => {
      const view = viewRef.current;
      if (!view) {
        return;
      }
      const { anchor, head } = view.state.selection.main;
      grammarRemountRef.current = { doc: view.state.doc.toString(), anchor, head };
      activeEditorCleanupRef.current?.();
      activeEditorCleanupRef.current = mountEditor() ?? null;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Archiving or restoring an open page flips `readOnly` WITHOUT remounting: the live view is re-configured
  // in place (`switchEditorMode`), so its document, history, selection, scroll, folds and every rendered
  // widget carry on — images and PDFs do not reload. No focus is taken in either direction.
  useEffect(() => {
    const view = viewRef.current;
    const options = extensionOptionsRef.current;

    if (!view || !options || appliedReadOnlyRef.current === readOnly) {
      return;
    }

    appliedReadOnlyRef.current = readOnly;

    if (readOnly) {
      // Editing UI that lives outside the document goes first: the active table cell's nested editor, and
      // every menu that changes the document or an embedded resource. (Autocomplete and its popup go with
      // the extensions that own them.)
      view.plugin(tableCellEditor)?.close();
      // Closed explicitly, BEFORE its extension goes: it cancels the popup's pending timers, which would
      // otherwise fire later against a state that no longer has the completion field.
      closeCompletion(view);
      closeImageMenu();
      closePdfMenu();
      closeNoteEmbedMenu();
      closeBlockMenu('invalid');
      closeTableHandleMenu();
      closeFencedCodeMenu();
      handleDismissUrlPaste();
    }

    switchEditorMode(view, options, readOnly, [
      editorExitUp(() => onExitUpRef.current),
      caretBottomClearanceExtension(),
      editorBottomClick,
    ]);

    if (readOnly && view.hasFocus) {
      // A read-only editor holds no focus.
      view.contentDOM.blur();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnly]);

  // Applies a pending navigate-to-content reveal (Tasks sidebar "Open in
  // note", Tag collection "Open note", any future consumer of this same
  // prop) exactly once, after the mount effect above has fully
  // constructed `viewRef.current` and finished every synchronous
  // mount-time dispatch (restored scroll/history/fold state). A
  // *separate* effect from the mount effect above (not inlined into it)
  // specifically so React's own guarantee that one component instance's
  // effects run in declaration order does the sequencing for us: this
  // effect cannot observe `viewRef.current` before the mount effect has
  // already finished setting it up, in the very same commit — whether
  // this is this component's first mount (a cross-page navigation) or an
  // already-mounted instance simply receiving a fresh `pendingReveal` prop
  // (a navigation to content inside the already-open note, no remount
  // involved at all).
  //
  // This replaces an earlier implementation where `PageHost.tsx`'s own
  // effect called `editorRef.current?.revealRange(...)` imperatively —
  // that only guaranteed the *ref* existed, not that *this* component's
  // own mount-time work had actually settled, which is exactly the gap
  // that let the reveal apply (scroll included) while the temporary
  // highlight silently failed to paint until some later, unrelated
  // interaction forced CodeMirror to re-render. Consuming the request as a
  // prop, inside this component's own post-mount effect, removes that gap
  // entirely rather than papering over it with a delay.
  //
  // Keyed only on `pendingReveal` (not `onRevealApplied`, a fresh closure
  // every `PageHost` render) — applying once per distinct non-null value,
  // then relying on the callback to flip the prop back to `null`, is what
  // makes this "apply exactly once": the effect never reruns for the
  // *same* request, since `pendingReveal`'s own reference only changes
  // when `PageHost` hands this instance a genuinely new one.
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !pendingReveal) {
      return;
    }
    if (!pendingReveal.validate || pendingReveal.validate(view.state.doc.toString())) {
      applyEditorReveal(view, pendingReveal.ranges);
    }
    onRevealApplied?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingReveal]);

  // Both opening and accepted external revisions use the same ordinary
  // undoable edit. External reconciliation itself remains non-editing.
  // Recheck the live host and source immediately before dispatch.
  function normalizeIncomingSource(view: EditorView, expected: Text, requireHostAdmission: boolean): void {
    if (viewRef.current !== view || view.state.doc !== expected || view.composing ||
        view.state.readOnly || !onEditRef.current || !(canEditRef.current?.() ?? true)) return;
    const admit = canNormalizeIncomingSourceRef.current;
    if ((!admit && requireHostAdmission) || (admit && !admit(expected.toString()))) return;
    const changes = planStructuralNormalization(view.state, null);
    if (!changes.empty) view.dispatch({ changes, annotations: isolateHistory.of('full'), userEvent: 'input.normalize.structure' });
  }

  // Opening: run after restoring reveal, cancel synthetic StrictMode
  // mounts and note switches. No rewrite of a newer/unsaved host revision.
  useEffect(() => {
    const view = viewRef.current;
    if (!view || view.state.readOnly || !onEditRef.current) return;
    const opened = view.state.doc;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) normalizeIncomingSource(view, opened, false);
    });
    return () => { cancelled = true; };
    // Same actual note-open lifecycle as the editor mount, not a prop-sync normalizer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-aligns the view with the `markdown` prop when it differs from the view's own document — an external
  // change (a template applied, a task toggled elsewhere, a tag rename), whether or not the editor has focus.
  //
  // Safe without a focus check because of three facts, each in code, not in React's guarantees alone:
  //  1. The prop is the session's *live* text: PageHost reads `session.currentRevision.markdown` at render
  //     (toResourcePageModel), never a stored copy, so any render carries the latest committed revision.
  //  2. Every edit this editor makes reaches that session before anything can render it: the update listener
  //     calls onDocChange -> onEdit -> commitEdit -> session.commit synchronously, inside the dispatch.
  //  3. The session reaches React through `useDocumentSession`, which is a `useSyncExternalStore`: a session
  //     change from any task (a promise continuation, a timer) is rendered, and this effect run, in a microtask,
  //     before the next input event can run. There is no Suspense/lazy/transition above the editor that could
  //     commit an older render later.
  // So the view and the prop differ only within a single synchronous run, and an edit made from the view
  // always starts from the text the session holds. An editor-only re-render reuses the previous props, whose
  // `markdown` is unchanged, so this effect does not run at all.
  // Known edge: an edit the session refused (commitEdit throws for an archived page) leaves the view ahead of
  // the session until the next prop change realigns it.
  // The dispatch is a minimal diff, so CodeMirror maps the selection through it and keeps the history
  // intact; it is tagged `externalSync` and `addToHistory: false` (see syncMarkdownIntoView).
  useLayoutEffect(() => {
    const view = viewRef.current;

    if (!view) {
      return;
    }

    const incomingChanged = view.state.doc.toString() !== markdown;
    syncMarkdownIntoView(view, markdown);
    // An editor edit round-trips with equal source and must not trigger
    // normalization again (including undo). Only a host-admitted clean
    // incoming revision may cause a new edit after the ordinary sync.
    if (!incomingChanged || !canNormalizeIncomingSourceRef.current ||
        view.state.doc.toString() !== markdown) return;
    const incoming = view.state.doc;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) normalizeIncomingSource(view, incoming, true);
    });
    return () => { cancelled = true; };
    // The callback reads current refs; this lifecycle is source-driven.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markdown]);

  // A lost lock grant must close the existing request, not merely hide
  // individual rows. Dispatch also rechecks the live authority.
  useLayoutEffect(() => {
    const view = viewRef.current;
    if (view?.state.readOnly) refreshLockedMediaControls(view);
    const request = blockMenuRef.current;
    if (request && request.kind !== 'invalid' && !mayAccessMedia(request)) closeBlockMenu(request.kind);
  }, [blockMenu, readOnly, canAccessLockedMedia, presentationRevision]);
  const imageMenuCurrentMode = imageMenu && viewRef.current
    ? getImageUiState(viewRef.current.state, imageMenu.pos).displayMode
    : 'fill';

  const imageMenuCurrentAlignment: MediaAlignment =
    imageMenu && viewRef.current ? getImagePresentation(viewRef.current.state, imageMenu.to).alignment : 'left';
  const pdfMenuCurrentAlignment: MediaAlignment =
    pdfMenu && viewRef.current ? getPdfPresentation(viewRef.current.state, pdfMenu.to).alignment : 'left';

  return (
    <>
      <div ref={containerRef} onContextMenu={event => {
        if (event.defaultPrevented) return;
        const view = viewRef.current;
        const target = event.target;
        if (view && mayAccessMedia({ kind: 'code' }) && target instanceof Element &&
            target.closest('.cm-editor') === view.dom && inSemanticBlockMode(view.state)) {
          const line = target.closest('.cm-code-block-line');
          if (line) {
            const pos = view.posAtDOM(line);
            const block = selectedSemanticBlocks(view.state)?.find(unit =>
              unit.kind === 'FencedCode' && unit.from <= pos && pos <= unit.to);
            const anchor = block && resolveFencedCodeOpeningLine(view, block.from)?.querySelector<HTMLElement>('.cm-code-block-actions');
            if (block && anchor && liveFencedCodeActionSource(view, anchor, block.from, block.to)) {
              event.preventDefault();
              event.stopPropagation();
              onOpenFencedCodeMenuRef.current({ anchor, nodeFrom: block.from, nodeTo: block.to,
                point: { x: event.clientX, y: event.clientY } });
              return;
            }
          }
        }
        linkContextMenu.onContextMenu(event);
      }} />
      {linkContextMenu.overlay}
      <InvalidEmbedMoreActions anchor={invalidMenu?.anchor ?? null} request={invalidMenu?.request ?? null}
        onClose={() => closeBlockMenu('invalid')} />
      <ImageOptionsMenu
        anchor={imageMenu && mayAccessMedia(imageMenu) ? imageMenu.anchor : null}
        currentMode={imageMenuCurrentMode}
        currentAlignment={imageMenuCurrentAlignment}
        onClose={closeImageMenu}
        editSourceLabel={editSourceMenuLabel(imageMenu)}
        onEditSource={editSourceMenuLabel(imageMenu) ? () => handleEditMediaSource(imageMenu) : undefined}
        onSelectMode={readOnly ? undefined : handleSelectImageDisplayMode}
        onSelectAlignment={readOnly ? undefined : handleSelectImageAlignment}
        isRemoteReference={imageMenu?.copyUrl === undefined}
        onCopyLink={handleCopyImageLink}
        onMove={imageMenu ? blockMove.onMove : undefined}
        moveSuppressReturnFocusRef={blockMove.suppressReturnFocusRef}
        onRevealInFinder={imageMenuResource && onRevealResourceInFinder ? () => revealImageLocation(onRevealResourceInFinder) : undefined}
        onRevealInClutter={canRevealLocation('resource', imageMenuResource?.resourceId)
          ? () => revealImageLocation(id => onRevealInClutter?.({ kind: 'resource', id })) : undefined}
        onCopyImage={imageMenuCanCopy ? handleCopyImage : undefined}
        onSetCoverImage={!readOnly && onSetCoverImage ? handleSetCoverImage : undefined}
        onSaveToVault={!readOnly && onSaveImageToVault && imageMenuIsRemote ? handleSaveImageToVault : undefined}
        onDownload={!readOnly || onDownloadImage ? handleDownloadImage : undefined}
        onRemove={readOnly ? undefined : handleRemoveImage}
      />
      <PdfEmbedMoreActions
        anchor={pdfMenu && mayAccessMedia(pdfMenu) ? pdfMenu.anchor : null}
        resourceId={pdfMenu?.resourceId ?? null}
        onClose={closePdfMenu}
        editSourceLabel={editSourceMenuLabel(pdfMenu)}
        onEditSource={editSourceMenuLabel(pdfMenu) ? () => handleEditMediaSource(pdfMenu) : undefined}
        onRemoveEmbed={readOnly ? undefined : handleRemovePdfEmbed}
        currentAlignment={pdfMenuCurrentAlignment}
        onSelectAlignment={readOnly ? undefined : handleSelectPdfAlignment}
        onDownloadResource={onDownloadPdfResource ? handleDownloadPdfResource : undefined}
        onArchiveResource={!readOnly && onArchiveResource ? id => { if (!readOnlyRef.current && (canEditRef.current?.() ?? true)) onArchiveResource(id); } : undefined}
        onRevealResourceInFinder={onRevealResourceInFinder ? id => { if (isLivePdfMenuResource(id)) onRevealResourceInFinder(id); } : undefined}
        onRevealResourceInClutter={canRevealLocation('resource', pdfMenu?.resourceId) ? revealPdfInClutter : undefined}
        onCopyResourcePath={onCopyResourcePath ? (id, format) => { if (isLivePdfMenuResource(id)) onCopyResourcePath(id, format); } : undefined}
        onMove={pdfMenu ? blockMove.onMove : undefined}
        moveSuppressReturnFocusRef={blockMove.suppressReturnFocusRef}
      />
      {blockMove.picker}
      <NoteEmbedMoreActions
        anchor={noteEmbedMenu && mayAccessMedia(noteEmbedMenu) ? noteEmbedMenu.anchor : null}
        onClose={closeNoteEmbedMenu}
        editSourceLabel={editSourceMenuLabel(noteEmbedMenu)}
        onEditSource={editSourceMenuLabel(noteEmbedMenu) ? () => handleEditMediaSource(noteEmbedMenu) : undefined}
        onRevealInFinder={onRevealPageInFinder ? () => revealNoteLocation(onRevealPageInFinder) : undefined}
        onRevealInClutter={canRevealLocation('page', noteEmbedMenu?.pageId)
          ? () => revealNoteLocation(id => onRevealInClutter?.({ kind: 'page', id })) : undefined}
        onTurnIntoWikiLink={readOnly ? undefined : handleTurnNoteEmbedIntoWikiLink}
        onRemove={readOnly ? undefined : handleRemoveNoteEmbed}
      />
      <TableHandleMenu
        anchor={tableHandleMenu ? tableHandleMenuAnchorRef : null}
        selection={tableHandleMenu?.selection ?? null}
        onClose={closeTableHandleMenu}
        onClearContents={handleClearTableSelectionFromMenu}
        onDuplicateRow={handleDuplicateRowFromMenu}
        onDuplicateColumn={handleDuplicateColumnFromMenu}
        onMoveRowUp={handleMoveRowUpFromMenu}
        onMoveRowDown={handleMoveRowDownFromMenu}
        onMoveColumnLeft={handleMoveColumnLeftFromMenu}
        onMoveColumnRight={handleMoveColumnRightFromMenu}
        rowMoveAvailability={tableAxisMenuState?.rowMoveAvailability ?? null}
        columnMoveAvailability={tableAxisMenuState?.columnMoveAvailability ?? null}
        onInsertRowAbove={handleInsertRowAboveFromMenu}
        onInsertRowBelow={handleInsertRowBelowFromMenu}
        onInsertColumnLeft={handleInsertColumnLeftFromMenu}
        onInsertColumnRight={handleInsertColumnRightFromMenu}
        onSetColumnAlignment={handleSetColumnAlignmentFromMenu}
        columnAlignment={tableAxisMenuState?.columnAlignment ?? null}
        onDeleteRow={handleDeleteRowFromMenu}
        onDeleteColumn={handleDeleteColumnFromMenu}
        deletesTable={tableAxisMenuState?.deletesTable ?? false}
        suppressReturnFocusRef={tableHandleMenuSuppressReturnFocusRef}
      />
      <FencedCodeActionsMenu
        anchor={fencedCodeMenu && mayAccessMedia(fencedCodeMenu) ? fencedCodeMenu.anchor : null}
        onClose={closeFencedCodeMenu}
        currentRawInfo={fencedCodeMenu?.currentRawInfo}
        onChangeLanguage={readOnly ? undefined : handleChangeFencedCodeLanguage}
        onFormat={
          !readOnly && fencedCodeMenu && resolveFormatterParser(fencedCodeMenu.currentRawInfo)
            ? handleFormatFencedCode
            : undefined
        }
        onDownload={handleDownloadFencedCode}
        onRemove={readOnly ? undefined : handleRemoveFencedCode}
      />
      <UrlPasteMenu
        anchor={urlPasteMenu?.anchor ?? null}
        onChooseMarkdownLink={handleChooseMarkdownLink}
        onChooseUrl={handleChooseUrl}
        onChooseEmbedImage={canEmbedPastedImage ? handleChooseEmbedImage : undefined}
        onDismiss={handleDismissUrlPaste}
        returnFocusRef={urlPasteMenuReturnFocusRef as RefObject<HTMLElement>}
      />
    </>
  );
});
