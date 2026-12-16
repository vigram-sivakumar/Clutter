import { Compartment, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { readOnlyModeEffect } from './createEditorView';
import { semanticCompletionExtensions } from './completion';
import { emptyLeadingLineDeletion } from './emptyLeadingLineDeletion';
import { markdownEnterKeymap } from './enter/markdownEnterKeymap';
import { markdownIndentKeymap } from './indent/markdownIndentKeymap';
import { orderedListStructuralNormalization } from './list/orderedListStructuralNormalization';
import { formatShortcutsKeymap } from './format/formatShortcutsKeymap';
import { fencedCodeActionsButtonDecoration } from './highlight/fencedCodeActionsButtonDecoration';
import { editorRevealHighlight } from './highlight/editorRevealHighlight';
import { urlPasteChoiceField } from './link/url-paste/urlPasteChoiceState';
import { urlPasteAnchorDecoration } from './link/url-paste/urlPasteAnchorDecoration';
import { taskCheckboxMouseHandlers } from './task/taskCheckboxMouseHandlers';
import { taskOverduePresentationEnabled } from './task/taskOverduePresentation';
import { structuralBlockNormalization } from './block-ownership/structuralNormalization';
import { fencedCodeFenceAutoClose } from './fenced-code/fencedCodeFenceAutoClose';
import { tableBoundaryNavigation } from './table/integration/tableBoundaryNavigation';
import { caretNavigation, fencedCodeCaretNavigation, mediaCaretNavigation, dividerCaretNavigation } from './caretNavigation';
import { tableDeletionSelectionField, tableWholeDeletionKeymap } from './table/integration/tableDeletionSelection';
import { externalPasteNormalization } from './paste/externalPaste';
import { pasteRouting } from './paste/pasteRouting';
import { tableRootSelectionSnap } from './table/integration/tableRootSelectionSnap';
import { structuralExitLineAdmission } from './block-ownership/tableExitLineAdmission';
import { tableCellEditor, tableEngineIntegration } from './table/engine/tableCellEditor';
import { selectNewMarkdownTable, tableSelectionHistory } from './table/engine/tableSelectionHistory';
import { tableWidgetDecoration } from './table/integration/tableWidgetField';
import { semanticBlockSelection } from './semantic-block-selection/semanticBlockSelection';
import { buildRenderingExtensions } from './buildDocumentRenderingExtensions';
import { embedLivePreview } from './embed/embedLivePreview';
import type { BuildEditorExtensionsOptions } from './editorExtensionOptions';

export type { BuildEditorExtensionsOptions } from './editorExtensionOptions';

/**
 * The extension list in the four groups whose position matters, so a top-level editor can swap the
 * mode-dependent ones in place (`buildSwitchableEditorExtensions`) while a note embed — built once,
 * read-only forever — keeps the flat list `buildEditorExtensions` composes from the same groups:
 *
 *  - `before`    editing-only extensions that come ahead of the rendering ones (editable only);
 *  - `rendering` the stable document rendering extensions — identical in all three interaction modes;
 *  - `table`     the table widget and its controller-dependent extensions (static when read-only);
 *  - `after`     what follows: the editing-only completions and handlers, or — read-only — just the
 *                root-selection snap, which sits after the rendering there and before it when editable.
 *
 * `before + rendering + table + after` is exactly the list this file has always returned.
 */
type DocumentInteractionMode = 'editable-root' | 'readonly-root' | 'passive-document';

function rootInteractionMode(readOnly: boolean): DocumentInteractionMode {
  return readOnly ? 'readonly-root' : 'editable-root';
}

interface EditorModeParts {
  readonly before: Extension[];
  readonly table: Extension[];
  readonly after: Extension[];
}

/** Only these groups are reconfigured when a live editor changes mode. */
function buildModeExtensions(options: Omit<BuildEditorExtensionsOptions, 'readOnly'>, mode: DocumentInteractionMode): EditorModeParts {
  const readOnly = mode !== 'editable-root';
  const {
    resolveWikiLink,
    getWikiLinkSuggestions,
    getEmbedSuggestions,
    getHeadingSuggestions,
    onOpenFencedCodeMenu,
    onOpenUrlPasteMenu,
    onOpenTableHandleMenu,
    pasteAssets: getPasteAssets,
    resolveTag,
    getTagSuggestions,
    resolveDate,
    onTaskCheckboxToggled,
  } = options;

  const table: Extension[] = [
    // Static cells in both modes use the same live resolver getters as prose.
    tableEngineIntegration.of({ getPasteAssets, getTagSuggestions, getWikiLinkSuggestions, getHeadingSuggestions, getOnOpenUrlPasteMenu: onOpenUrlPasteMenu, resolvers: { resolveWikiLink, resolveTag, resolveDate } }),
    ...(!readOnly ? [
      tableCellEditor,
      tableSelectionHistory,
      selectNewMarkdownTable,
      EditorView.updateListener.of(update => {
        // A previous listener may have synchronously restored root intent.
        // Its newer update owns any pending grid/focus work.
        if (update.view.state !== update.state) return;
        const controller = update.view.plugin(tableCellEditor);
        controller?.restoreHistory();
        if (update.selectionSet || update.docChanged || update.focusChanged) controller?.repairRootFocus();
      }),
      tableBoundaryNavigation(),
    ] : []),
    tableWidgetDecoration(!readOnly, () => onOpenTableHandleMenu?.()),
    tableDeletionSelectionField,
  ];

  const rootPaste = pasteRouting(getPasteAssets ?? (() => undefined));
  if (readOnly) return mode === 'readonly-root'
    ? { before: [tableRootSelectionSnap(), semanticBlockSelection(false), rootPaste, EditorView.contentAttributes.of({ tabindex: '0' })], table,
        after: [fencedCodeActionsButtonDecoration(() => onOpenFencedCodeMenu?.())] }
    : { before: [EditorView.contentAttributes.of({ tabindex: '-1' })], table, after: [tableRootSelectionSnap()] };

  const before: Extension[] = [
    // Only the actual document root participates in application Tab order.
    EditorView.contentAttributes.of({ tabindex: '0' }),
    tableRootSelectionSnap(),
    // Root selection and editable clipboard guards run after structural
    // normalization and before the existing final table endpoint filter.
    semanticBlockSelection(),
    caretNavigation,
    fencedCodeCaretNavigation,
    mediaCaretNavigation,
    dividerCaretNavigation,
    markdownEnterKeymap(),
    markdownIndentKeymap(),
    orderedListStructuralNormalization(),
    structuralBlockNormalization(),
    rootPaste,
    externalPasteNormalization(),
    // Canonical semantic boundary selection runs first. The leading-line
    // fallback still precedes the isolated/legacy whole-table arming path.
    emptyLeadingLineDeletion(),
    tableWholeDeletionKeymap(),
    fencedCodeFenceAutoClose(),
    // Editable-only: `MarkdownEditor.tsx`'s `revealRange`/`revealRanges`
    // (Tasks sidebar's "Show in note", Tag collection's "Open note") are
    // only ever called against the top-level editable view, never a note
    // embed's read-only nested one.
    editorRevealHighlight(),
  ];

  const after: Extension[] = [
    // The trigger is root interaction chrome, not a passive rendering
    // decoration. The selectable read-only root uses the same decoration
    // with the host's safe access grant; passive documents exclude it.
    fencedCodeActionsButtonDecoration(() => onOpenFencedCodeMenu?.()),
    // "Paste as" menu for a bare pasted HTTPS URL: paste detection/
    // tracking (the state field) and the transient menu anchor. Editable-
    // only, same reasoning as fencedCodeActionsButtonDecoration above —
    // pasting has no meaning in a permanently read-only nested note-embed
    // view.
    urlPasteChoiceField,
    urlPasteAnchorDecoration(() => onOpenUrlPasteMenu?.()),
    formatShortcutsKeymap(),
    taskCheckboxMouseHandlers(() => onTaskCheckboxToggled?.()),
    semanticCompletionExtensions({
      getWikiLinkSuggestions, getTagSuggestions, getEmbedSuggestions, getHeadingSuggestions, resolveTag,
      // Only Embed excludes its own host; WikiLink may link to the same page.
      // Resolve the durable identity through the existing live resolver, not the display title.
      canEmbedPage: (path) => {
        const resolved = options.resolvePageEmbed?.()?.(path);
        return !resolved || !('pageId' in resolved) || resolved.pageId !== options.hostPageId;
      },
    }),
  ];

  // CM6 transaction filters execute in reverse registration order.
  // Reserve the source boundary before any consumer reads a new table parse.
  after.push(structuralExitLineAdmission);
  return { before, table, after };
}

/** The flat list — a note embed's nested view (read-only, never switched) and any caller that does not switch modes. */
export function buildEditorExtensions(options: BuildEditorExtensionsOptions): Extension[] {
  const rendering = buildRenderingExtensions(options, embedLivePreview);
  const { before, table, after } = buildModeExtensions(options, options.readOnly ? 'passive-document' : 'editable-root');

  return [...before, ...rendering, ...table, ...after];
}

/**
 * The compartments a top-level editor's mode-dependent groups live in. One set is enough for every view:
 * a compartment is only an identity, and each state tracks its own contents.
 */
const editingBeforeCompartment = new Compartment();
const tableModeCompartment = new Compartment();
const editingAfterCompartment = new Compartment();

/**
 * The same list as `buildEditorExtensions`, in the same order, but with the three mode-dependent groups in
 * compartments so `switchEditorMode` can swap them on a live view. `trailingWhenEditable` is appended to
 * the editing-only tail (the exit-up keymap, which follows everything else when editable and is absent
 * when read-only). The stable rendering extensions stay outside, so their state survives a switch.
 */
export function buildSwitchableEditorExtensions(
  options: Omit<BuildEditorExtensionsOptions, 'readOnly'>,
  readOnly: boolean,
  trailingWhenEditable: readonly Extension[] = []
): Extension[] {
  const rendering = buildRenderingExtensions(options, embedLivePreview);
  const parts = buildModeExtensions(options, rootInteractionMode(readOnly));

  return [
    // Main note body only, including its locked mode. The flat renderer
    // also serves collection snapshots, references and note embeds.
    taskOverduePresentationEnabled.of(true),
    editingBeforeCompartment.of(parts.before),
    ...rendering,
    tableModeCompartment.of(parts.table),
    editingAfterCompartment.of(readOnly ? parts.after : [...parts.after, ...trailingWhenEditable]),
  ];
}

/**
 * Switches a live view between editable and read-only without rebuilding it: the read-only/editable facets,
 * the editing-only groups and the table group are reconfigured in ONE transaction. Everything outside those
 * compartments — history, folds, selection, scroll, the rendering extensions and their state — is untouched.
 * Takes no focus. (A switch into read-only also needs the host to dismiss editing UI that lives outside
 * CodeMirror.)
 */
export function switchEditorMode(
  view: EditorView,
  options: Omit<BuildEditorExtensionsOptions, 'readOnly'>,
  readOnly: boolean,
  trailingWhenEditable: readonly Extension[] = []
): void {
  const parts = buildModeExtensions(options, rootInteractionMode(readOnly));

  view.dispatch({
    effects: [
      readOnlyModeEffect(readOnly),
      editingBeforeCompartment.reconfigure(parts.before),
      tableModeCompartment.reconfigure(parts.table),
      editingAfterCompartment.reconfigure(readOnly ? parts.after : [...parts.after, ...trailingWhenEditable]),
    ],
  });
}
