import type { BuildEditorExtensionsOptions } from './editorExtensionOptions';
import { type Extension } from '@codemirror/state';
import { blockquoteLineDecoration } from './highlight/blockquoteLineDecoration';
import { blockquoteMarkerDecoration } from './highlight/blockquoteMarkerDecoration';
import { blockSeparatorDecoration } from './highlight/blockSeparatorDecoration';
import { fencedCodeBackgroundLayer } from './highlight/fencedCodeBackgroundLayer';
import { fencedCodeBlockLineDecoration } from './highlight/fencedCodeBlockLineDecoration';
import { indentedCodeLineDecoration } from './highlight/indentedCodeLineDecoration';
import { fencedCodeCopyButtonDecoration } from './highlight/fencedCodeCopyButtonDecoration';
import { fencedCodeLanguageLabelDecoration } from './highlight/fencedCodeLanguageLabelDecoration';
import { fencedCodeMarkerDecoration } from './highlight/fencedCodeMarkerDecoration';
import { headingMarkerDecoration } from './highlight/headingMarkerDecoration';
import { inlinePreviewExtensions, inlineTokenMouseExtensions } from './highlight/inlineLivePreviewRegion';
import { leadingIndentDecoration } from './highlight/leadingIndentDecoration';
import { listMarkerCaretAssoc, listMarkerDecoration } from './list/listMarkerDecoration';
import { listLineDecoration } from './list/listLineDecoration';
import { taskCheckboxDecoration } from './task/taskCheckboxDecoration';
import { taskCompletedContentDecoration } from './task/taskCompletedContentDecoration';
import { taskCompletionMetadataDecoration } from './task/taskCompletionMetadataDecoration';
import { hardBreakMarkerDecoration } from './highlight/hardBreakMarkerDecoration';
import { horizontalRuleDecoration } from './hr/horizontalRuleDecoration';
import { imageLivePreview } from './image/imageLivePreview';
import type { EmbedLivePreviewOptions } from './embed/embedLivePreview';
import { embedAsWikiLinkPresentation } from './wikilink/wikiLinkDecorations';
import { fencedCodeHighlighting } from './fencedCode/fencedCodeHighlighting';
import { markdownLanguageExtension } from './markdownLanguage';
import { blockRangeSelection } from './blockRangeSelection';

/** Construct stable rendering only when building a new view. The recursive
 * embed constructor is supplied by document composition, keeping its existing
 * two-module cycle out of this otherwise independent rendering factory. */
export function buildRenderingExtensions(
  options: Omit<BuildEditorExtensionsOptions, 'readOnly'>,
  embedLivePreview: (options: EmbedLivePreviewOptions) => Extension,
): Extension[] {
  const {
    resolveWikiLink,
    resolveEmbedImage,
    resolveEmbedPdf,
    resolvePageEmbed,
    onImageClick,
    onOpenImageMenu,
    onPdfEmbedClick,
    onOpenPdfMenu,
    onOpenPage,
    onOpenNoteEmbedMenu,
    resolveImageSrc,
    resolveTag,
    resolveDate,
    ancestry,
    maxEmbedDepth,
    getFoldStateStore,
    hostPageId,
  } = options;

  return [
    markdownLanguageExtension(),
    blockRangeSelection(),
    ...fencedCodeHighlighting(),
    inlinePreviewExtensions({ resolveWikiLink, resolveTag, resolveDate }),
    imageLivePreview(onImageClick, onOpenImageMenu, resolveImageSrc),
    options.embedAsWikiLink ? embedAsWikiLinkPresentation.of(true) : embedLivePreview({
      resolveEmbedImage,
      onImageClick,
      onOpenImageMenu,
      resolveEmbedPdf,
      onPdfEmbedClick,
      onOpenPdfMenu,
      resolvePageEmbed,
      onOpenPage,
      onOpenNoteEmbedMenu,
      resolveWikiLink,
      resolveTag,
      resolveDate,
      resolveImageSrc,
      ancestry,
      maxEmbedDepth,
      getFoldStateStore,
      hostPageId,
    }),
    listMarkerDecoration(),
    listMarkerCaretAssoc(),
    listLineDecoration(),
    taskCheckboxDecoration(),
    taskCompletedContentDecoration(),
    taskCompletionMetadataDecoration(),
    blockquoteMarkerDecoration(),
    hardBreakMarkerDecoration(),
    blockquoteLineDecoration(),
    headingMarkerDecoration(),
    fencedCodeBackgroundLayer(),
    fencedCodeBlockLineDecoration(),
    indentedCodeLineDecoration(),
    fencedCodeMarkerDecoration(),
    fencedCodeLanguageLabelDecoration(),
    fencedCodeCopyButtonDecoration(),
    horizontalRuleDecoration(),
    blockSeparatorDecoration(),
    leadingIndentDecoration(),
    inlineTokenMouseExtensions({ resolveWikiLink, resolveTag, resolveDate }),
  ];
}
