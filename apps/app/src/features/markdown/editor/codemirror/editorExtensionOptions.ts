import type { ResolveDate } from './date/dateResolution';
import type { OnOpenFencedCodeMenu } from './fencedCode/FencedCodeActionsButtonWidget';
import type { OnOpenUrlPasteMenu } from './link/urlPaste/UrlPasteAnchorWidget';
import type { OnImageClick, OnOpenImageMenu } from './image/ImageWidget';
import type { OnOpenPdfMenu, OnPdfEmbedClick } from './pdf/PdfEmbedWidget';
import type { ResolveImageSrc } from './image/imageSrcResolution';
import type { ResolveTag } from './tag/tagResolution';
import type { GetTagSuggestions } from './tag/tagSuggestion';
import type { ResolveWikiLink } from './wikilink/wikiLinkResolution';
import type { GetWikiLinkSuggestions } from './wikilink/wikiLinkSuggestion';
import type { ResolveEmbedImage } from './embed/embedImageResolution';
import type { ResolveEmbedPdf } from './pdf/embedPdfResolution';
import type { ResolvePageEmbed } from '../../render/blocks/pageEmbedResolution';
import type { GetEmbedSuggestions } from './embed/embedSuggestion';
import type { GetHeadingSuggestions } from './completionPopup/headingCompletion';
import type { NoteEmbedAncestry } from './embed/noteEmbedAncestry';
import type { OnOpenNoteEmbedMenu, FoldStatePersistence } from './embed/NoteEmbedWidget';
import type { OnTableHandleMenuChange } from './table/tableHandleMenuSync';
import type { PasteAssets } from './paste/assetPaste';

/** Live resolver getters and document rendering/interaction configuration.
 * Getters remain fresh at rebuild/click time; nested notes, references and
 * raster snapshots reuse the same document rendering factory. */
export interface BuildEditorExtensionsOptions {
  /** References-only immutable presentation policy. */
  readonly embedAsWikiLink?: boolean;
  readonly resolveWikiLink: () => ResolveWikiLink | undefined;
  readonly getWikiLinkSuggestions?: () => GetWikiLinkSuggestions | undefined;
  readonly getEmbedSuggestions?: () => GetEmbedSuggestions | undefined;
  readonly getHeadingSuggestions?: () => GetHeadingSuggestions | undefined;
  readonly resolveEmbedImage: () => ResolveEmbedImage | undefined;
  readonly resolveEmbedPdf: () => ResolveEmbedPdf | undefined;
  /**
   * Resolves an `Embed`'s target into a note (vs. image/PDF) — consulted
   * by `embedLivePreview()` only after both resolvers above decline (see
   * that file's own doc comment for exactly where). Omitted entirely (as
   * every pre-note-embed call site already did) simply means `![[Page]]`
   * never resolves to a note embed, falling through to the same
   * already-existing "missing resource" rendering `![[missing.png]]` gets
   * today — never a crash, never a second error path to maintain.
   */
  readonly resolvePageEmbed?: () => ResolvePageEmbed | undefined;
  readonly onImageClick: () => OnImageClick | undefined;
  readonly onOpenImageMenu: () => OnOpenImageMenu | undefined;
  readonly onPdfEmbedClick: () => OnPdfEmbedClick | undefined;
  readonly onOpenPdfMenu: () => OnOpenPdfMenu | undefined;
  /**
   * A note embed's own Expand action (`NoteEmbedWidget.ts`'s header
   * button) — opens the real source note via the existing page-navigation
   * mechanism, the only supported way to edit an embedded note's content,
   * per this milestone's own permanent product rule. Unused when
   * `resolvePageEmbed` is omitted.
   */
  readonly onOpenPage?: () => ((pageId: string, heading?: string) => void) | undefined;
  /** A note embed's own "More actions" trigger (Turn into WikiLink/Remove) — see `NoteEmbedMoreActions.tsx`'s doc comment. Unused when `resolvePageEmbed` is omitted. */
  readonly onOpenNoteEmbedMenu?: () => OnOpenNoteEmbedMenu | undefined;
  /** A fenced code block's own "More actions" trigger (Format code, Change Language, Download, Remove) — see `FencedCodeActionsMenu.tsx`'s doc comment. Omitted (never wired) for a read-only nested view — every one of those actions mutates the document, none has meaning once editing is blocked. */
  readonly onOpenFencedCodeMenu?: () => OnOpenFencedCodeMenu | undefined;
  /** Opens the "Paste as" menu for a just-pasted plain HTTPS URL (Markdown link / URL) — see `UrlPasteMenu.tsx`'s doc comment. Omitted for a read-only nested view — pasting has no meaning once editing is blocked. */
  readonly onOpenUrlPasteMenu?: () => OnOpenUrlPasteMenu | undefined;
  /**
   * A row/column handle's own floating menu (Clear contents / Insert /
   * Delete) — see `TableHandleMenu.tsx`'s doc comment. Unlike every other
   * `onOpenXMenu` above, the same callback also *closes* the menu (called
   * with `null`) — see `OnTableHandleMenuChange`'s own doc comment
   * (`tableHandleMenuSync.ts`). Omitted for a read-only nested view — a note
   * embed's table never gets a handle overlay to open one from in the
   * first place (`tableWidget.ts`'s own `if (this.controller)` gate).
   */
  readonly onOpenTableHandleMenu?: () => OnTableHandleMenuChange | undefined;
  readonly resolveImageSrc: () => ResolveImageSrc | undefined;
  /** Stores pasted images/PDFs as assets. Omitted for a read-only nested view — nothing is pasted there. */
  readonly pasteAssets?: () => PasteAssets | undefined;
  readonly resolveTag: () => ResolveTag | undefined;
  readonly getTagSuggestions?: () => GetTagSuggestions | undefined;
  readonly resolveDate: () => ResolveDate | undefined;
  /**
   * Fires after a task checkbox toggle actually dispatches — unused (and
   * never wired to a mouse handler at all) when `readOnly` is `true`,
   * since a note embed's checkbox can never be toggled in the first
   * place. The top-level editor passes its own `onFlush` here, matching
   * the pre-extraction inline call.
   */
  readonly onTaskCheckboxToggled?: () => void;
  /** Flat read-only document views are passive. The switchable root builder
   * separately retains selectable read-only root interaction. The caller
   * still sets the corresponding createEditorView readOnly policy. */
  readonly readOnly: boolean;
  /**
   * Cycle/depth-protection state for recursive note embeds
   * (`noteEmbedAncestry.ts`) — the renderer seeds the host page id by
   * default for the top-level editor. A note embed's own nested extensions (built inside
   * `NoteEmbedWidget.ts`) pass the already-extended ancestry
   * `checkNoteEmbedAncestry` returned when this embed itself was
   * constructed, so a cycle or depth-limit anywhere in the chain is
   * caught the same way, one level at a time, regardless of how deep the
   * recursion already is.
   */
  readonly ancestry?: NoteEmbedAncestry;
  readonly maxEmbedDepth?: number;
  /**
   * ADR-033's amendment — forwarded to `embedLivePreview()` so a resolved
   * note embed's own nested view can restore/persist CM6 fold state keyed
   * by the *embedded* page's own `pageId`. See `EmbedLivePreviewOptions`'s
   * own doc comment for the full threading chain (`MarkdownEditor.tsx` →
   * here → `embedLivePreview.ts` → `NoteEmbedWidget`, one level deeper at
   * each further-nested embed).
   */
  readonly getFoldStateStore?: () => FoldStatePersistence | undefined;
  /**
   * ADR-033's second amendment — required, forwarded straight to
   * `embedLivePreview()`; see that file's own `EmbedLivePreviewOptions.
   * hostPageId` doc comment for why there is no safe default.
   */
  readonly hostPageId: string;

}
