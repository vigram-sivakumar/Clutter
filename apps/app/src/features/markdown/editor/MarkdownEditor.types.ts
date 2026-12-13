import type { LockedMediaAccess } from './codemirror/mediaPresentation/mediaContextMenu';
import type { PasteAssets } from './codemirror/paste/assetPaste';
import type { MetadataHistoryChange, MetadataHistoryStep } from './codemirror/metadataHistoryStep';
import type { PickerListItem } from '@components/picker-list/PickerList.types';
import type { ClutterRevealTarget } from '@core/presentation/resourceActions/resourceActionTypes';
import type { LocationPathFormat } from '@core/presentation/getLocationPathRepresentations';
import type { ImageOverlayImage } from './codemirror/image/ImageOverlay';

import type { ResolveDate } from './codemirror/date/dateResolution';
import type { GetEmbedSuggestions } from './codemirror/embed/embedSuggestion';
import type { GetHeadingSuggestions } from './codemirror/completionPopup/headingCompletion';
import type { ResolveEmbedImage } from './codemirror/embed/embedImageResolution';
import type { ResolveEmbedPdf } from './codemirror/pdf/embedPdfResolution';
import type { OnPdfEmbedClick } from './codemirror/pdf/PdfEmbedWidget';
import type { ResolveImageResource } from './codemirror/image/imageResourceResolution';
import type { ResolveImageSrc } from './codemirror/image/imageSrcResolution';
import type { ResolveTag } from './codemirror/tag/tagResolution';
import type { GetTagSuggestions } from './codemirror/tag/tagSuggestion';
import type { ResolveWikiLink } from './codemirror/wikilink/wikiLinkResolution';
import type { GetWikiLinkSuggestions } from './codemirror/wikilink/wikiLinkSuggestion';
import type { ResolvePageEmbed } from '../render/blocks/pageEmbedResolution';
import type { FoldStateStore } from '@core/application/editor/FoldStateStore';

export interface MarkdownEditorProps {
  /**
   * The page/draft id this editor instance is showing — the same value
   * `PageHost.tsx` already passes as React's own `key={activePageId}`
   * (which is *why* a `MarkdownEditor` instance exists for exactly one
   * page at a time; this prop doesn't change that). Used explicitly as
   * the cache key for per-document CM6 undo/redo history preservation
   * (`codemirror/editorHistoryCache.ts`) — read once at mount, not
   * inferred from the React `key` (a private React implementation detail
   * this component shouldn't reach for) or from `markdown` content (which
   * is not a stable identity: two different pages can have identical
   * text, and a page's own text changes on every edit).
   */
  readonly pageId: string;
  readonly markdown: string;
  /**
   * ADR-033: per-`pageId` CM6 fold-range persistence, surviving app
   * restart (unlike `editorHistoryCache.ts`'s session-lifetime cache).
   * Supplied by `PageHost.tsx` as `application.foldStateStore`, per
   * ARCHITECTURE_RULES.md rule 6 — this component never constructs its
   * own. Optional so existing tests that don't exercise fold persistence
   * are unaffected; when omitted, folds simply aren't restored or
   * persisted for that render (the same "no cache" fallback
   * `editorHistoryCache` already has, just via an absent prop instead of
   * an absent map entry).
   */
  readonly foldStateStore?: FoldStateStore;
  /**
   * Whether note-open policy (computed by `PageHost.tsx`, mirroring the
   * same "empty title -> title gets focus, otherwise the body is ready to
   * edit" concept `Page.tsx`'s own `shouldAutoFocusTitle` already applies
   * to the title) wants this editor focused when there's no restorable
   * cached session to make that decision instead. Read once at mount —
   * `false`/omitted for every existing test call site, which don't
   * exercise this policy. See `docs/decisions/editor-decision-log.md`'s
   * "Focus restoration" entry for the full priority rule (a restorable
   * cached session always wins over this flag; this flag only decides
   * when there's no session to restore).
   */
  readonly focusOnOpen?: boolean;
  /**
   * Shows the document without any way to change it (an archived note): the same read-only view a
   * note embed uses — no editing keymaps, autocomplete or table cell editor, `contenteditable` off,
   * and every document change but the host's own `externalSync` refused — with rendering, links,
   * embeds, selection, copy, scrolling and folding intact. Read once at mount, like `pageId`: a
   * caller whose answer can change while the page is open re-keys the editor so it remounts.
   * No caret or focus is taken on open.
   */
  readonly readOnly?: boolean;
  /**
   * A pending navigate-to-content reveal request for *this* mount's own
   * page, if one is waiting — one or more `{ from, to }` ranges (an
   * occurrence's exact `startOffset`/`endOffset`), each resolved to its
   * containing editor line by `editorRevealHighlight.ts`. Today's
   * producers are Tasks sidebar "Show in note" (always exactly one range)
   * and Tag collection "Open note" (every occurrence of the clicked tag in
   * that note, so every matching line highlights at once — see
   * `PendingEditorReveal`'s own doc comment); any future search/backlink/
   * mention navigation is meant to reuse this exact same prop, not a
   * parallel one.
   *
   * `PageHost.tsx` is the only caller: it already filters its own
   * `pendingReveal` state down to `null` unless
   * `pendingReveal.pageId === activePageId`, so by the time this prop is
   * non-null it is always meant for the page this exact instance is
   * showing — there is no separate pageId to check here.
   *
   * Deliberately a prop, not an imperative ref call from the parent's own
   * effect (the prior implementation): a prop is applied by *this*
   * component's own effect, which React guarantees runs only after this
   * same component's mount effect has already constructed `viewRef.current`
   * and finished every synchronous mount-time dispatch (restored
   * scroll/history/fold state) — see the reveal effect's own doc comment
   * next to `useImperativeHandle` below. A parent-side effect calling
   * `editorRef.current?.revealRange(...)` instead has no such guarantee:
   * it only knows the *ref* exists, not that this component's *own*
   * mount-time work has actually settled, which is exactly what let the
   * reveal silently lose to post-mount state in practice.
   */
  readonly pendingReveal?: {
    readonly ranges: readonly { readonly from: number; readonly to: number }[];
    /** Injected source guard, evaluated against the actual root document at application time. */
    readonly validate?: (markdown: string) => boolean;
  } | null;
  /**
   * Fires exactly once, immediately after `pendingReveal` above has been
   * applied — `PageHost.tsx`'s own cue to clear its `pendingReveal` state
   * so the same request never re-applies on a later, unrelated render of
   * this same mounted instance.
   */
  readonly onRevealApplied?: () => void;
  /**
   * Fires on every content change (typing, paste, deletion) — commits into
   * the document session's Committed stage only, no persistence
   * (docs/archive/legacy/autosave-execution-model.md §3.1). Called unconditionally on every
   * document-changing transaction; the session's own no-op guard is what
   * filters out anything that isn't a real change, so this component
   * doesn't need its own diffing.
   */
  readonly onEdit?: (markdown: string) => void;
  /**
   * Asked, live, before every user edit is applied; `false` refuses it. For a host whose own edit path can
   * reject an edit (an archived page) before `readOnly` has caught up — see `CreateEditorViewOptions.canEdit`.
   * Read per edit, so it need not be stable.
   */
  readonly canEdit?: () => boolean;
  /** Narrow live host grant for non-mutating access in a locked active note. */
  readonly canAccessLockedMedia?: LockedMediaAccess;
  /** Host proves that this exact incoming body is still the settled, clean revision.
   * Required for automatic normalization of a live external change; ordinary edits do not use it. */
  readonly canNormalizeIncomingSource?: (markdown: string) => boolean;
  /**
   * Fires when the user undoes or redoes an edit that was applied together with a metadata change
   * (`applyBodyWithMetadata`), with what to write and what those properties must still hold (`MetadataHistoryChange`). The host applies it
   * to the page; the editor only carries it through its history.
   */
  readonly onMetadataHistoryStep?: (change: MetadataHistoryChange) => void;
  /**
   * Fires on blur — a save request, not a payload (docs/archive/legacy/autosave-execution-model.md
   * §0): asks the system to make this session durable if it isn't already,
   * never carries content itself. The content to persist is always
   * whatever the session's own current revision holds by the time this
   * fires, per onEdit's own already-committed calls.
   */
  readonly onFlush?: () => void;
  /**
   * ArrowUp on the document's first visual line (or out of a table that opens the document):
   * hands the caret to whatever editable region sits above the editor, at the closest horizontal
   * position to `clientX`. Returns whether focus moved; `false`/omitted leaves ArrowUp as plain
   * editor movement. Supplied by the page, which knows what (if anything) is above.
   */
  readonly onExitUp?: (clientX: number) => boolean;
  /**
   * Resolves a WikiLink's target path (and optional local alias) into a
   * status, display label, and activation behavior — supplied entirely by
   * the feature/app layer. Accepted here (§5) but not yet consumed
   * anywhere in the component; the decoration layer that calls it is
   * introduced in §6.
   */
  readonly resolveWikiLink?: ResolveWikiLink;
  /**
   * Supplies WikiLink autocomplete candidates for a given in-progress
   * `[[query` — supplied entirely by the feature/app layer, same
   * injected-boundary shape as `resolveWikiLink` above. Accepted here but
   * only consumed once `wikiLinkAutocomplete()` is wired into the
   * extension list.
   */
  readonly getWikiLinkSuggestions?: GetWikiLinkSuggestions;
  /**
   * Supplies Embed autocomplete candidates for a given in-progress
   * `![[query` — supplied entirely by the feature/app layer, same
   * injected-boundary shape as `getWikiLinkSuggestions` above. This
   * milestone (local Resource embed syntax + autocomplete) only wires
   * this through to `embedCompletionSource`; resolving an accepted
   * `![[path]]` into a rendered resource is a later step.
   */
  readonly getEmbedSuggestions?: GetEmbedSuggestions;
  /**
   * Supplies heading-suggestion candidates once a `![[Page#` target
   * contains `#` (ADR-032) — scoped to headings within whatever page
   * `pagePath` resolves to, never a vault-wide heading search. Same
   * injected-boundary shape as `getEmbedSuggestions`, just a second,
   * independent datasource `embedCompletionSource.ts` switches to by
   * content, not a second completion framework.
   */
  readonly getHeadingSuggestions?: GetHeadingSuggestions;
  /**
   * Resolves a completed `![[path]]` Embed's target into an image URL (or
   * an unresolved/non-image outcome) for `embedLivePreview.ts` to render —
   * supplied entirely by the feature/app layer, same injected-boundary
   * shape as `resolveWikiLink` above. Composed from `resolveResourceEmbed()`
   * + `Application.resolveResourceImageUrl()` (see resolveEmbedImage.ts).
   */
  readonly resolveEmbedImage?: ResolveEmbedImage;
  /**
   * Resolves a completed `![[path]]` Embed's target into a PDF URL/title
   * (or an unresolved/non-pdf outcome) for `embedLivePreview.ts` to
   * render — the PDF-scoped counterpart to `resolveEmbedImage` above, same
   * injected-boundary shape, supplied entirely by the feature/app layer.
   * Consulted only when `resolveEmbedImage` says the target is a real
   * `VaultResource` that isn't an image (see `embedPdfResolution.ts`'s own
   * doc comment). Composed from the same `resolveResourceEmbed()` +
   * a resolved file URL (see `resolveEmbedPdf.ts`) — never a second
   * resource lookup.
   */
  readonly resolveEmbedPdf?: ResolveEmbedPdf;
  /**
   * Invoked with a rendered PDF embed's own vault-relative target path
   * when its "Open" control is activated — supplied entirely by the
   * feature/app layer, which re-resolves that path into the real
   * `VaultResource` and opens the existing `PdfOverlay` (the same
   * `ResourceOverlayState` mechanism `Sidebar.tsx`/`PageHost.tsx` already
   * use for a sidebar-click PDF open). This editor never opens `PdfOverlay`
   * itself and never imports `Vault`, per this file's own boundary.
   */
  readonly onPdfEmbedClick?: OnPdfEmbedClick;
  /**
   * Resolves a completed `![[path]]` Embed's target into a note (or an
   * ambiguous/unresolved/unresolved-heading outcome) for
   * `embedLivePreview.ts` to render as a permanently read-only note
   * embed — the note-scoped counterpart to `resolveEmbedImage`/
   * `resolveEmbedPdf` above, consulted only after both of those decline
   * (see `embedLivePreview.ts`'s own doc comment). Composed from
   * `Vault` + `EffectivePageState` (`resolvePageEmbed.ts`, ADR-032/
   * Milestone 3-5 work, reused unchanged).
   */
  readonly resolvePageEmbed?: ResolvePageEmbed;
  /**
   * A note embed's own "open source note" action — the only supported
   * way to edit an embedded note's content, per this milestone's own
   * permanent product rule (there is no edit-in-place, ever). Supplied
   * entirely by the feature/app layer, the same one-line
   * `pageOperations.open(pageId)` pattern `resolveWikiLink.ts`'s own
   * `activate()` already establishes. `heading` is set when the embed names one
   * (`![[Note#Heading]]`): the source note then opens scrolled to and highlighting it.
   */
  readonly onOpenPage?: (pageId: string, heading?: string) => void;
  /**
   * Opens the shared resource overlay (owned by `AppLayout`, per
   * `resourceOverlay.ts`) for an image that doesn't necessarily have a
   * backing `VaultResource` — this editor's own image-click handler
   * already resolves an optional `resourceId` itself (`resolveImageResource`
   * below) and builds the full `ImageOverlayImage` before calling this.
   * Replaces this component's own former local `imageOverlay` state/
   * `<ImageOverlay>` render, consolidating what used to be a third
   * independent overlay owner (alongside Sidebar/PageHost) into the one
   * `AppLayout` owner every entry point now shares.
   */
  readonly onOpenImageOverlay?: (
    image: ImageOverlayImage,
    options?: { readonly onSetCoverImage?: (reference: string) => void }
  ) => void;
  /**
   * Resolves a standard Markdown `![alt](url)` image's own destination
   * into a loadable file URL when it happens to name a local Vault path —
   * supplied entirely by the feature/app layer, same injected-boundary
   * shape as `resolveEmbedImage` above, for `imageLivePreview.ts` to
   * render. Composed from the *same* `resolveResourceEmbed()`
   * `resolveEmbedImage` uses + `Application.resolveResourceImageUrl()`
   * (see resolveImageSrc.ts) — never a second resolution mechanism.
   * `undefined`/omitted, or a destination this resolver can't place in the
   * Vault (an external URL, the overwhelmingly common case), both leave
   * the destination exactly as-is — see `ImageSrcResolution`'s own doc
   * comment.
   */
  readonly resolveImageSrc?: ResolveImageSrc;
  /** Keeps files pasted from the clipboard (images, PDFs) as vault assets and embeds them — see `paste/assetPaste.ts`. Omitted: files are not handled. */
  readonly pasteAssets?: PasteAssets;
  /**
   * Resolves a Tag's identifier into a status and activation behavior —
   * supplied entirely by the feature/app layer, same injected-boundary
   * shape as `resolveWikiLink` above. Unlike `resolveWikiLink`, there is
   * no display label to resolve (a tag's raw and at-rest forms are the
   * same text — see `tagResolution.ts`).
   */
  readonly resolveTag?: ResolveTag;
  /**
   * A stable host revision that changes when external presentation facts
   * (links, tags, embedded bodies) change. Refreshes mounted projections
   * without changing the document, selection or history; the editor never
   * reads the domain owner itself.
   */
  readonly presentationRevision?: unknown;
  /**
   * Supplies Tag autocomplete candidates for a given in-progress
   * `#query` — supplied entirely by the feature/app layer, same
   * injected-boundary shape as `getWikiLinkSuggestions` above. Only
   * consumed once `tagCompletionSource` is included in
   * `semanticCompletion()`'s `override` array.
   */
  readonly getTagSuggestions?: GetTagSuggestions;
  /**
   * Resolves a Date's activation behavior — supplied entirely by the
   * feature/app layer, same injected-boundary shape as `resolveTag`
   * above. Narrower still: a Date's display label needs no injection at
   * all (see `dateResolution.ts`), so this only ever supplies
   * `activate()`.
   */
  readonly resolveDate?: ResolveDate;
  /**
   * "Set as cover image" (2026-09-02 UX baseline, item 9) — invoked with a
   * rendered image's own URL when its options menu's cover item is
   * selected. Capability-gating, same shape as
   * `ResourceTopBarActions.onSetCoverImage?`: this editor never persists
   * anything itself (it never imports `PageOperations`, per this file's own
   * "editor never imports Vault/VaultQuery/EffectivePageState/
   * PageOperations directly" boundary), so the actual
   * `PageOperations.updateMetadata({ cover })` call lives entirely in
   * whichever app-layer caller supplies this prop (`PageHost.tsx`, reusing
   * its existing `onSetCoverImage` closure — the same one already wired to
   * the top bar's own cover picker). Absent omits the image menu's cover
   * item entirely, mirroring `onSetCoverImage`'s own optionality there.
   */
  readonly onSetCoverImage?: (url: string) => void;
  /**
   * Backs both the inline `ImageOptionsMenu`'s and `ImageOverlay`'s own
   * Download item — takes the same `copyUrl ?? url` string
   * `onSetCoverImage` above already takes, for the exact same reason (a
   * local Resource embed's vault-relative `copyUrl` vs. a standard
   * image's raw `url`). The app layer (`PageHost.tsx`) decides whether
   * that string resolves to a local `VaultResource` (`downloadResource.ts`)
   * or a genuinely external URL (`downloadRemoteImage.ts`) — this editor
   * has no opinion on which, same boundary reasoning as every other prop
   * in this group.
   */
  readonly onDownloadImage?: (url: string) => void;
  /** Copy the original raster through the app's shared clipboard owner. The stored reference is not a filesystem path. */
  readonly onCopyImage?: (reference: string) => void;
  /**
   * Backs the inline `ImageOptionsMenu`'s "Save to vault" item, offered only for an image that is a
   * remote URL (an image already in the vault has nothing to save). Takes that URL; the app layer
   * runs the save (and shows its result) — this editor has no opinion on how, same boundary reasoning
   * as `onDownloadImage`. Absent omits the item entirely.
   */
  readonly onSaveImageToVault?: (url: string) => void;
  /**
   * Backs a PDF embed's own "More actions" menu's Download item. Unlike
   * `onDownloadImage` above, a PDF embed's `resourceId` is already
   * resolved (`embedPdfResolution.ts`'s own doc comment: every `'pdf'`
   * outcome came from a real, resolved `VaultResource`) — there is no
   * external-URL case to fall back to, so this takes the id directly
   * rather than a URL string the app layer would have to re-resolve.
   */
  readonly onDownloadPdfResource?: (resourceId: string) => void;
  /**
   * Resolves a clicked image's own path (a Resource embed's vault-relative
   * `copyUrl`, or — for a standard Markdown image — its raw `url`, see
   * `ImageWidget.ts`'s `OnImageClick` doc comment) into a local
   * `VaultResource` id, if one exists — supplied entirely by the feature/
   * app layer, same injected-boundary shape as `resolveWikiLink` above.
   * Absent (or resolving to nothing, e.g. an external URL) omits
   * `ImageOverlay`'s More Actions control entirely — see
   * `imageResourceResolution.ts`'s own doc comment.
   */
  readonly resolveImageResource?: ResolveImageResource;
  /**
   * The five props below back `ImageOverlay`'s More Actions menu — the
   * same actions/dispatch shape `SidebarRowActions`' own resource-scoped
   * members already use (`onArchiveResource`/`onRevealResourceInFinder`/
   * `onCopyResourcePath`/`resourceMoveDestinations`/`onMoveResource`),
   * reused here rather than re-derived: this editor never imports
   * `ResourceOperations`/`Vault` itself, so every one of these is a plain
   * callback the app layer (`PageHost.tsx`) composes from its own already-
   * existing `resourceOperations`/`vault` access — the exact same
   * operations Sidebar's own resource row menu already dispatches through,
   * just a second entry point into them, never a second implementation.
   * All five are omitted together (no image ever resolves a resource) for
   * any embedding context that doesn't wire this up, e.g. every existing
   * test call site.
   */
  readonly onArchiveResource?: (resourceId: string) => void;
  readonly onRevealResourceInFinder?: (resourceId: string) => void;
  readonly onRevealPageInFinder?: (pageId: string) => void;
  readonly canRevealInClutter?: (target: ClutterRevealTarget) => boolean;
  readonly onRevealInClutter?: (target: ClutterRevealTarget) => void;
  readonly onCopyResourcePath?: (
    resourceId: string,
    format: LocationPathFormat
  ) => void;
  readonly resourceMoveDestinations?: PickerListItem[];
  /** Live resource capability, separate from the editor's own editability. */
  readonly canMoveResource?: (resourceId: string) => boolean;
  readonly onMoveResource?: (
    resourceId: string,
    destinationFolderId: string | null
  ) => void;
  /** Present alongside resourceMoveDestinations — see MoveDestinationPicker's matching prop. */
  readonly onCreateFolder?: (name: string) => Promise<string>;
}

/**
 * Imperative handle for callers that need to move focus into an
 * already-mounted editor from outside — e.g. the page title's Enter key
 * advancing focus here. Mirrors EditableTextHandle's shape but is kept as
 * its own, separate type: MarkdownEditor isn't an EditableText, and a
 * one-method interface isn't worth cross-importing for.
 */
export interface MarkdownEditorHandle {
  focus(): void;
  /**
   * Puts `markdown` into the (still blank) document as one undoable edit together with `step`, the metadata
   * change that came with it, so a single undo reverses both and a single redo restores both. Text typed
   * since is never replaced. Reported through `onEdit` like any other edit.
   */
  applyBodyWithMetadata(markdown: string, step?: MetadataHistoryStep): void;
  /**
   * Used when focus arrives from the page title's Enter key: inserts a new
   * blank line at the very top of the body and places the cursor on it,
   * instead of focusing wherever the body's existing selection happens to
   * be (e.g. end of document — see createEditorView's fresh-selection
   * default, which otherwise makes a bare `focus()` land there).
   */
  focusAtNewLineAtStart(): void;
  /**
   * Focuses the editor with the caret at the document position nearest the
   * given viewport point (left/right of a line is its start/end). Below
   * the final block, focus an existing blank last line or append one.
   * Used for a click on
   * the page body's inert space — the gutters beside the editor column and
   * the empty area below the text — which sits outside `.cm-editor`'s own
   * box, so CodeMirror never sees that mousedown itself.
   */
  focusAtPoint(clientX: number, clientY: number): void;
  /**
   * Focuses the editor with the caret on its first visual line, at the position closest to
   * `clientX` — the landing for ArrowDown arriving from the description/title above.
   */
  focusAtTop(clientX: number): void;
  /**
   * Single-target convenience wrapper over `revealRanges([{ from, to }])`
   * — see that method's own doc comment for the full behavior (scroll,
   * highlight, clamping, no-op-when-unmounted). Used by Tasks sidebar
   * "Show in note" navigation (TaskOccurrence.startOffset/endOffset),
   * which always targets exactly one occurrence.
   *
   * Exposed as an imperative method for direct callers/tests; `PageHost.tsx`
   * itself no longer calls this directly — see `pendingReveal`
   * (`MarkdownEditorProps`) for why the real "Show in note" flow goes
   * through a prop instead.
   */
  revealRange(from: number, to: number): void;
  /**
   * Scrolls the line containing the first range's `from` toward the
   * vertical center of the viewport (skipped if it's already on screen),
   * and shows a temporary, self-expiring `.cm-reveal-line` background on
   * *every* range's containing line simultaneously (deduplicated — a line
   * hit by more than one range highlights once) — used by Tag collection
   * "Open note" navigation to reveal every occurrence of the clicked tag
   * in that note at once, landing on the first one rather than visiting
   * each in turn. Never creates an `EditorSelection` and never touches the
   * document's existing selection at all — see `editorRevealHighlight.ts`'s
   * own doc comment for why a selection was the original (Task-only)
   * implementation's actual bug, and for why this is always a whole-line
   * decoration, never a sub-line text-range highlight. Each range's
   * `from`/`to` is clamped to the document's current length, so a stale
   * offset (the document changed after the occurrence was indexed)
   * degrades to a nearby valid position instead of throwing. A no-op if
   * the editor isn't mounted yet, or if `ranges` is empty.
   *
   * Exposed as an imperative method for direct callers/tests; `PageHost.tsx`
   * itself no longer calls this directly — see `pendingReveal`
   * (`MarkdownEditorProps`) for why the real "Open note" flow goes through
   * a prop instead.
   */
  revealRanges(ranges: readonly { readonly from: number; readonly to: number }[]): void;
}
