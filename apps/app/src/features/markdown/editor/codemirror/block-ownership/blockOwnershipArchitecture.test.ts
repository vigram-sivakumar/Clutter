import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function code(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('document block ownership layering', () => {
  it('keeps source partition and boundary facts independent of selection, rendering and mutation', () => {
    for (const name of ['structuralBlockPolicy', 'structuralGapReconciliation', 'sourceBlockPartition', 'sourceLineBoundaries', 'listMarkerSource', 'standaloneMediaSource', 'logicalBlockSequence', 'blockInsertionBoundaries']) {
      expect(code('./' + name + '.ts')).not.toMatch(/@codemirror\/view|EditorSelection|StateField|StateEffect|semanticBlockSelection|semantic-block-selection|listMarkerDecoration|embedBlockBoundaries|\.dispatch\(/);
    }
    expect(code('../list/listLineOwnership.ts')).toContain('block-ownership/listMarkerSource');
    expect(code('../list/listLineOwnership.ts')).not.toContain('listMarkerDecoration');
  });

  it('keeps one partition and shared geometry for selection and spacing', () => {
    expect(code('../semantic-block-selection/semanticBlockRanges.ts')).toContain('block-ownership/sourceBlockPartition');
    expect(code('../semantic-block-selection/semanticBlockRanges.ts')).toContain('completeSourceMembers(state, blocks, range.from, range.to)');
    expect(code('../semantic-block-selection/semanticBlockRanges.ts')).toContain('sourceUnitsAdjacent(state, roots[end - 1]!, roots[end]!)');
    expect(code('./sourceBlockPartition.ts')).toContain('sourceUnitsAdjacent(state, unit, next)');
    expect(code('./sourceBlockPartition.ts')).toContain('classifyStructuralGaps(state, raw, true)');
    expect(code('./logicalBlockSequence.ts')).toContain('nestedStructuralSeparatorAt(state,');
    expect(code('./sourceBlockPartition.ts')).toContain('ownedListSourceRange(state, child)');
    expect(code('./sourceBlockPartition.ts')).toContain('textSourceUnits(state, first, last, facts)');
    // The bounded ordinary delete/duplicate path remains below; the
    // former local movement-only region call was retired at 4G.
    expect(code('../semantic-block-selection/semanticBlockOperations.ts')).not.toContain('body + gap + adjacent');
    expect(code('../semantic-block-selection/semanticBlockOperations.ts')).toContain('planLogicalBlockSequence(state, desired, units)');
    expect(code('../semantic-block-selection/semanticBlockOperations.ts')).not.toContain('separator(range) + state.sliceDoc');
    expect(code('../highlight/separatorScope.ts')).toContain('block-ownership/sourceBlockPartition');
    expect(code('../highlight/separatorScope.ts')).not.toMatch(/semanticBlockSelection|semantic-block-selection/);
    expect(code('../semantic-block-selection/semanticBlockRanges.ts')).not.toContain('function buildSemanticBlocks');
    // Paint groups complete admitted surfaces; marquee hit testing
    // resolves independently owned physical lines. Both must delegate
    // to the same measured geometry, not measure their own ranges.
    const geometry = code('../semantic-block-selection/semanticBlockGeometry.ts');
    const paint = code('../semantic-block-selection/semanticBlockPaint.ts');
    const pointer = code('../semantic-block-selection/semanticBlockMouseSelection.ts');
    expect(paint).toContain('semanticPaintSurfaces(view.state)');
    expect(paint).toContain('semanticSurfaceBounds(view, surface)');
    expect(pointer).toContain('semanticHitTargets(view, Math.min(origin, current), Math.max(origin, current))');
    expect(pointer).toContain('semanticHitTargets(view, y, y)');
    expect(geometry).toContain('semanticBlockBounds(view, surface.first)');
    expect(geometry).toContain('semanticBlockBounds(view, unit)');
    expect(geometry).toContain('semanticSurfaceBounds(view, surface)');
    expect(geometry).toContain('sourceScopeAt(state, line.from)');
    expect(pointer).not.toMatch(/\.lineBlockAt(?:Height)?\(/);
  });

  it('shares list and divider node facts and embed presentation eligibility', () => {
    for (const path of ['./sourceBlockPartition.ts', './sourceLineBoundaries.ts',
      '../highlight/separatorScope.ts', '../embed/embedBlockBoundaries.ts']) {
      expect(code(path)).toContain('isListContainerNode(');
    }
    expect(code('./structuralBlockPolicy.ts')).toContain('...ordinaryRoots(DIVIDER_NODE_NAMES, { ...flushRoot, terminalWritingLine: true,');
    expect(code('./structuralBlockPolicy.ts')).not.toContain('beforeSource');
    expect(code('./structuralBlockPolicy.ts')).not.toContain('isContiguousDashRule');
    expect(code('../highlight/separatorScope.ts')).toContain('isDividerNode(node.name)');
    expect(code('../hr/horizontalRuleDecoration.ts')).toContain('dividerLabelForNode(');
    expect(code('../highlight/blockSpacingParticipants.ts')).toContain('allowsEmbedBlockPresentation(state, node)');
    expect(code('../embed/embedLivePreview.ts')).toContain('allowsEmbedBlockPresentation(view.state, node)');
    expect(code('../embed/embedLivePreview.ts')).toContain('allowsEmbedBlockPresentation(state, node)');
    expect(code('../media-presentation/embedBlockPresentation.ts')).toContain('block-ownership/standaloneMediaSource');
    expect(code('../highlight/blockSpacingParticipants.ts')).toContain('state.facet(embedAsWikiLinkPresentation)');
  });

  it('shares exact heading identity and levels without sharing surface-specific policies', () => {
    for (const path of ['./structuralBlockPolicy.ts', '../highlight/headingMarkerDecoration.ts',
      '../highlight/inlineLivePreviewRegion.ts', '../highlight/separatorScope.ts',
      '../fold/foldSemantics.ts', '../indent/markdownIndentContext.ts']) {
      expect(code(path)).toContain('grammar/headingNodes');
      expect(code(path)).not.toContain("'ATXHeading1'");
      expect(code(path)).not.toContain("'SetextHeading1'");
    }
    expect(code('../highlight/headingMarkerDecoration.ts')).toContain('isSetextHeadingNode(node.name)');
    expect(code('../highlight/separatorScope.ts')).toContain('isAtxHeadingNode(node.name)');
  });

  it('keeps one stable document rendering list across explicit interaction modes', () => {
    const build = code('../buildEditorExtensions.ts');
    const render = code('../buildDocumentRenderingExtensions.ts');
    const options = code('../editorExtensionOptions.ts');
    expect(build).toContain("type DocumentInteractionMode = 'editable-root' | 'readonly-root' | 'passive-document'");
    expect(build).toContain("options.readOnly ? 'passive-document' : 'editable-root'");
    expect(build).toContain("return readOnly ? 'readonly-root' : 'editable-root'");
    expect(build).toContain('return [...before, ...rendering, ...table, ...after]');
    expect(build).toContain('editingBeforeCompartment.of(parts.before)');
    expect(build).toContain('...rendering,');
    expect(build).toContain('tableModeCompartment.of(parts.table)');
    expect(build).toContain('after.push(structuralExitLineAdmission)');
    expect(build).not.toContain('imageLivePreview(');
    expect(render).toContain('imageLivePreview(');
    expect(render).toContain('embedLivePreview(');
    expect(render).toContain("import type { EmbedLivePreviewOptions } from './embed/embedLivePreview'");
    expect(render).not.toContain("import { embedLivePreview } from './embed/embedLivePreview'");
    expect(build).toContain("import { embedLivePreview } from './embed/embedLivePreview'");
    expect(build.split('buildRenderingExtensions(options, embedLivePreview)').length).toBe(3);
    expect(render).toContain('embedAsWikiLinkPresentation.of(true)');
    expect(render).not.toMatch(/Compartment|semanticBlockSelection|semantic-block-selection|tableCellEditor|markdownEnterKeymap/);
    expect(options.split('\n').filter(line => line.startsWith('import ')).every(line => line.startsWith('import type '))).toBe(true);
  });

  it('keeps extracted keyboard and source responsibilities at their actual owners', () => {
    const keymap = code('../enter/markdownEnterKeymap.ts');
    const listMarker = code('../list/listMarkerDecoration.ts');
    expect(keymap).not.toMatch(/^export \{[^\n]+\} from /m);
    expect(listMarker).not.toMatch(/^export \{[^\n]+\} from /m);
    expect(keymap).toContain("from './markdownListDeletionCommands'");
    expect(listMarker).toContain('block-ownership/listMarkerSource');
  });

  it('does not route standalone source or neutral geometry through retired compatibility exports', () => {
    for (const path of ['../caretNavigation.ts', '../embed/insertedEmbedEffects.ts',
      '../embed/embedObjectSelection.ts', '../embed/embedCompletionSource.ts']) {
      expect(code(path)).toContain('block-ownership/standaloneMediaSource');
    }
    expect(code('../embed/embedBlockBoundaries.ts')).not.toContain('export { isStandaloneEmbed }');
    expect(code('../fenced-code/fencedCodeBlockGeometry.ts')).not.toContain('export { textBlock, docRelativeBase }');
  });

  it('keeps neutral editor geometry independent of individual renderers', () => {
    const geometry = code('../editorGeometry.ts');
    expect(geometry).toContain('export function textBlock(');
    expect(geometry).toContain('export function docRelativeBase(');
    expect(geometry).not.toMatch(/fencedCode|fenced-code|semanticBlockSelection|semantic-block-selection|Decoration|\.dispatch\(/);
    for (const path of ['../semantic-block-selection/semanticBlockGeometry.ts',
      '../semantic-block-selection/semanticBlockPaint.ts', '../highlight/revealSurfaceGeometry.ts']) {
      expect(code(path)).toContain('../editorGeometry');
      expect(code(path)).not.toContain('fencedCodeBlockGeometry');
    }
    for (const path of ['../fenced-code/fencedCodeBlockGeometry.ts',
      '../fenced-code/fencedCodeHoverMouseHandlers.ts', '../highlight/fencedCodeBackgroundLayer.ts']) {
      expect(code(path)).toContain('../editorGeometry');
    }
  });

  it('shares widget DOM range reads and root ownership without bypassing source proof', () => {
    const owner = code('../blockRangeSelection.ts');
    const paint = code('../semantic-block-selection/semanticBlockPaint.ts');
    const pointer = code('../semantic-block-selection/semanticBlockMouseSelection.ts');
    const presentation = code('../media-presentation/mediaPresentationCommit.ts');
    const removal = code('../media-presentation/embedRemovalRange.ts');
    expect(owner).toContain('function rootBlockRangeElements(');
    expect(owner).toContain('function attachedBlockRangeElement(');
    expect(owner).toContain('function boundedBlockRange(');
    expect(owner).toContain('for (const element of rootBlockRangeElements(view))');
    expect(paint).toContain('rootBlockRangeElements(view)');
    expect(paint).toContain('readBlockRange(element)');
    expect(pointer).toContain('MEDIA_BLOCK_RANGE_SELECTOR');
    expect(pointer).toContain('concealedMediaSource(view, media)');
    expect(presentation).toContain('attachedBlockRangeElement(view, anchor)');
    expect(presentation).toContain('boundedBlockRange(view.state, widget)');
    expect(presentation).toContain('findMediaNodeEndingAt(view.state, to)');
    expect(removal).toContain('attachedBlockRangeElement(view, anchor)');
    expect(removal).toContain('removeEmbed(view, readBlockRange(widget))');
    expect(removal).toContain('isExactMediaSourceRange(state, source)');
    for (const consumer of [paint, pointer, presentation, removal]) {
      expect(consumer).not.toContain('[data-block-range-from][data-block-range-to]');
      expect(consumer).not.toContain('dataset.blockRangeFrom');
    }
  });

  it('shares strict fold containment and media pointer source resolution', () => {
    expect(code('../fold/foldSemantics.ts')).toContain('export function enclosingFold(');
    for (const path of ['../fold/foldAwareArrowKeymap.ts', '../caretNavigation.ts',
      '../semantic-block-selection/rootCaretAdmission.ts']) {
      expect(code(path)).toContain('enclosingFold(state,');
    }
    expect(code('../semantic-block-selection/semanticBlockRanges.ts')).toContain('foldFrom <= to && foldTo > from');
    const pointer = code('../semantic-block-selection/semanticBlockMouseSelection.ts');
    expect(pointer.split('concealedMediaSource(view, media)').length).toBe(2);
    expect(pointer.split('mediaBlockForElement(view, media)').length).toBe(3);
    expect(pointer).toContain('atomicBlockForSource(view.state, source)');
  });

  it('uses one replacement-kind fact for geometry, paint and pointer admission', () => {
    for (const name of ['semanticBlockGeometry', 'semanticBlockPaint', 'semanticBlockMouseSelection']) {
      const source = code('../semantic-block-selection/' + name + '.ts');
      expect(source).toContain('block-ownership/sourceBlockPartition');
      expect(source).toContain('isReplacementBlockKind(');
      expect(source).not.toMatch(/new Set\(\s*\[\s*['"]Table['"]\s*,\s*['"]Embed['"]\s*,\s*['"]Image['"]/);
    }
  });

  it('shares exact source atom eligibility across source and boundary admission', () => {
    for (const name of ['semanticBlockRanges', 'semanticBlockSelection', 'semanticBlockOperations']) {
      const source = code('../semantic-block-selection/' + name + '.ts');
      expect(source).toContain('block-ownership/sourceBlockPartition');
      expect(source).toContain('isAtomicSourceBlockKind(');
      expect(source).not.toMatch(/\[\s*['"]Embed['"]\s*,\s*['"]Image['"]\s*,\s*['"]Table['"]\s*,\s*['"]FencedCode['"]\s*\]\.includes\(/);
    }
  });

  it('shares structural separator policy across source, insertion, paste and operations', () => {
    for (const path of ['./blockInsertionBoundaries.ts', '../paste/pasteTableBoundaries.ts', '../semantic-block-selection/semanticBlockOperations.ts']) {
      expect(code(path)).toContain('requiresStructuralSeparator(');
    }
    expect(code('./logicalBlockSequence.ts')).toContain('structuralSeparatorSide(');
    expect(code('./sourceBlockPartition.ts')).toContain('BLOCK_DEFINITIONS');
    expect(code('./structuralBlockPolicy.ts')).toContain('export const BLOCK_DEFINITIONS');
    expect(code('./sourceBlockPartition.ts')).not.toMatch(/const (?:ROOT_KINDS|TERMINAL_WRITING_LINE_KINDS|STRUCTURAL_SEPARATOR_REQUIREMENTS)\b/);
    expect(code('./nativeTerminalLineAdmission.ts')).toContain('requiresTerminalEditableLine(node.name)');
    expect(code('./structuralBlockPolicy.ts')).not.toMatch(/EditorState|EditorView|StateEffect|Facet\.define|registerBlock/);
    for (const path of ['./blockInsertionBoundaries.ts', '../paste/pasteTableBoundaries.ts']) {
      expect(code(path)).toContain('planStructuralGapEdit(');
    }
    expect(code('./logicalBlockSequence.ts')).toContain('reconcileStructuralGap(');
    const boundaries = code('./blockInsertionBoundaries.ts');
    expect(boundaries.split('function retainedBoundaryReadback(')).toHaveLength(2);
    expect(boundaries).toContain('retainedBoundaryReadback(old, checked, composed, previous, final, ancestors)');
    expect(boundaries).toContain('retainedBoundaryReadback(next, checked, repair, proposed, final)');
    expect(boundaries).toContain('retainedBoundaryReadback(state, checked, repair, roles, final, ancestors)');
  });

  it('shares canonical blank-run traversal and a single local exit-line planner', () => {
    expect(code('./sourceBlockPartition.ts')).toContain('i = blankRunEnd(raw, i)');
    expect(code('./logicalBlockSequence.ts')).toContain('blankRunEnd(desired, i)');
    expect(code('./blockInsertionBoundaries.ts')).toContain('blankRunStart(roles.raw, index)');
    expect(code('./blockInsertionBoundaries.ts')).toContain('blankRunEnd(roles.raw, index)');
    expect(code('../paste/pasteTableBoundaries.ts')).toContain('blankRunEnd(proposed.raw, i)');
    const admission = code('./tableExitLineAdmission.ts');
    expect(admission).toContain('planStructuralExitLineEdit(old, tr.changes, tr.newDoc)');
    expect(admission).not.toContain('iterChanges(');
    expect(admission).toContain('deletesProtectedHeadingNewline(old, tr.changes, tr.newDoc)');
    expect(admission).toContain('deletesProtectedFenceBodyNewline(old, tr.changes, tr.newDoc)');
    expect(admission).toContain('deletesProtectedCompletionMetadata(old, tr.changes, tr.state)');
    expect(admission).toContain('leadingWhitespaceReductions(old, tr.changes, tr.newDoc)');
    const boundaries = code('./sourceLineBoundaries.ts');
    expect(boundaries).toContain('export function deletesProtectedHeadingNewline(');
    expect(boundaries).toContain('hasAtxClosingDelimiter(a, left.text)');
    expect(code('./blockInsertionBoundaries.ts')).toContain('hasAtxClosingDelimiter(node,');
    expect(code('../indent/markdownIndentAdmission.ts')).toContain('export function leadingWhitespaceReductions(');
  });

  it('shares terminal-owner mutation admission without coupling safe deletion to EOF requirements', () => {
    for (const path of ['./nativeTerminalLineAdmission.ts', '../paste/pasteTerminalLineAdmission.ts']) {
      const source = code(path);
      expect(source).toContain('affectsTerminalOwner(');
      expect(source).toContain('planTerminalEditableLine(');
      expect(source).not.toContain('sourceBoundaryRoles(');
    }
    expect(code('./sourceBlockPartition.ts')).toContain('blankRunStart(raw, raw.length)');
    const deletion = code('../semantic-block-selection/semanticDeletionLanding.ts');
    expect(deletion).toContain('isAtomicSourceBlockKind(unit.kind)');
    expect(deletion).toContain('retainDividerSource || !isDividerNode(unit.kind)');
    expect(code('./nativeTerminalLineAdmission.ts')).toContain('deletesSuffixAfterTerminalOwner(old, tr.state, tr.changes)');
    expect(deletion).not.toContain('requiresTerminalEditableLine');
  });

  it('keeps table bookmark intent independent of history execution and semantic admission', () => {
    const intent = code('../table/engine/tableSelectionIntent.ts');
    const history = code('../table/engine/tableSelectionHistory.ts');
    expect(intent).toContain('export const tableSelectionTransition = StateEffect.define<SelectionTransition>');
    expect(intent).not.toMatch(/semanticBlockMode|tableSelectionHistory|invertedEffects|StateField|transactionFilter|\.dispatch\(/);
    expect(history).toContain("from './tableSelectionIntent'");
    expect(history).not.toContain('StateEffect.define<SelectionTransition>');
    for (const path of ['./structuralNormalization.ts', './tableExitLineAdmission.ts',
      './nativeTerminalLineAdmission.ts', '../paste/pasteTerminalLineAdmission.ts',
      '../paste/pasteTableBoundaries.ts', '../semantic-block-selection/semanticBlockHistory.ts']) {
      const source = code(path);
      expect(source).toContain('table/engine/tableSelectionIntent');
      expect(source).not.toContain('table/engine/tableSelectionHistory');
    }
    expect(code('../indent/nativeReductionCommit.ts')).toContain('block-ownership/structuralNormalization');
    expect(code('../table/integration/tableRootSelectionSnap.ts')).toContain('indent/nativeReductionCommit');
  });

  it('proves the actual structural merge owner even when the destination has no text node', () => {
    const boundaries = code('./blockInsertionBoundaries.ts');
    const merge = boundaries.slice(boundaries.indexOf('export function planStructuralBoundaryMerge('),
      boundaries.indexOf('function preservesTaskMergeMetadata('));
    expect(merge).toContain('const mergeEndpoint = ');
    expect(merge).toContain('merged.owner.from !== changes.mapPos(destination.owner.from, -1)');
    expect(merge).toContain('merged.textFrom !== changes.mapPos(destination.textFrom, -1)');
    expect(merge).not.toContain('emptyMarker');
    expect(merge).not.toContain('destination.node.parent');
  });

  it('keeps one boundary blank removal owner with root and nested proof paths', () => {
    const operations = code('../semantic-block-selection/semanticBlockOperations.ts');
    // Both physical root and independently owned child blank removals
    // share the same entry point and event contract. The nested branch
    // uses the existing bounded hierarchy plan rather than inventing
    // a parallel sequence or temporarily publishing block selection.
    const boundary = operations.slice(operations.indexOf('export function planBoundaryBlankRemoval('),
      operations.indexOf('export function planBoundaryMerge('));
    expect(operations.match(/export function planBoundaryBlankRemoval\(/g)).toHaveLength(1);
    expect(boundary).toContain("planSelectedHierarchyEdit(state, 'delete', EditorSelection.single(blank.from, blank.to))");
    expect(boundary).toContain('planLogicalBlockSequence(state, expected)');
    expect(boundary).toContain('actual[0] === finalScope?.range');
    expect(boundary).toContain('matchesNativeFolds(tr.state, plan.expectedFolds)');
    expect(boundary.split("userEvent: selectTarget ? 'delete.semanticBlock.boundary' : 'delete.boundary.blank'")).toHaveLength(3);
    expect(operations).toContain('const selectTarget = isAtomicSourceBlockKind(block.kind) || isRenderedDivider(state, block.kind, block.from)');
    expect(operations.split('matchesBlockSequence(')).toHaveLength(5);
    expect(operations).toContain('matchesBlockSequence(state, expected, preview, units)');
    expect(operations).toContain('matchesBlockSequence(state, expected, tr.state, next.editable)');
    expect(operations.split('matchesBlockSequence(state, expected, tr.state, next)').length).toBe(3);
    const sequence = code('./logicalBlockSequence.ts');
    expect(sequence).toContain('export function matchesBlockSequence(');
    expect(operations).not.toContain('function blockIdentity(');
    expect(code('../semantic-block-selection/targetedBlockRemoval.ts')).toContain('matchesLogicalBlockPlacement(state, tr.state, place, unit)');
    expect(sequence).toContain('provesNestedLogicalSequence(state, next, siblings, plan)');
    expect(sequence).toContain('planStructuralOrderedListNormalization(state, changes, provisional)');
    expect(sequence).toContain('provesBoundedLogicalSequences(state, next, [{ siblings, plan }], stage)');
    expect(sequence).toContain('const changes = state.changes(regions.map(region => region.change))');
    expect(sequence).not.toContain('function planLogicalSequenceNumbering(');
    expect(code('../list/orderedListStructuralNormalization.ts')).toContain('planStructuralOrderedListNormalization(state, source)');
    expect(code('../list/orderedListStructuralNormalization.ts')).toContain('preservesNumberingStructure(provisional, final, digits, edits)');
    expect(code('../list/orderedListStructuralNormalization.ts')).toContain('planStructuralOrderedListNormalization(tr.startState, tr.changes, tr.state)');
    expect(operations).not.toContain('rootSequenceNumberingAnnotations(');
    expect(sequence).toContain("provesNestedLogicalSequence(state, numbered, siblings, plan, 'numbered')");
  });

  it('keeps affected-root prefix eligibility and source repair in the existing structural owner', () => {
    const policy = code('./structuralBlockPolicy.ts');
    const normalization = code('./structuralNormalization.ts');
    expect(normalization).not.toContain('planListProseExits');
    expect(code('./blockInsertionBoundaries.ts')).not.toContain('planListProseExits');
    expect(code('./blockInsertionBoundaries.ts')).not.toContain('planListProseIndentTransition');
    expect(code('./structuralBlockPolicy.ts')).not.toMatch(/afterTo|afterTargetSource/);
    expect(code('./sourceBlockPartition.ts')).not.toMatch(/afterTo|afterTargetSource/);
    expect(policy).toContain("rootPrefix?: 'block' | 'outer-pipe'");
    expect(normalization).toContain('blockDefinition(unit.kind)?.rootPrefix');
    expect(normalization).toContain('planAffectedRootPrefixes(afterMedia, changed.compose(media))');
    expect(normalization).toContain('planRemovedParentPromotion(tr, affectedRootPrefixes) ??');
    expect(normalization).toContain('preservesIndentedSubtrees(old, checked, planned, roots)');
    expect(normalization).toContain('createMarkdownProofState(state, cleanup)');
    expect(normalization).toContain('changed && options.affectedRootPrefixes');
    expect(normalization.split('EditorState.transactionFilter.of(')).toHaveLength(2);
  });

  it('has one explicit Markdown indentation keymap and no root auto-reindent adapter', () => {
    expect(code('../indent/markdownIndentKeymap.ts')).not.toMatch(/markdownReindentSelection|indentSelection\b|\.reindent/);
    expect(code('../indent/markdownIndentAdmission.ts')).not.toContain('automatic =');
    const indent = code('../indent/markdownIndentKeymap.ts');
    expect(indent).not.toContain('createSelectedTextBlockTransaction');
    expect(code('./structuralBlockPolicy.ts')).toContain("directIndent?: 'line' | 'fence-body'");
    expect(code('../indent/markdownIndentAdmission.ts')).toContain('blockDefinition(owner?.kind)?.directIndent');
    // Carried descendants share the opening's destination admission;
    // independent physical targets still require direct eligibility.
    expect(indent).toContain('direction === -1 || allowsIndentationDestination(state, opening, scope.range.kind)');
    expect(indent).toContain('range.empty && state.doc.lineAt(range.from).from === from');
    expect(indent).toContain('if (item && !semantic && !caretAddressesParent && !seenLines.has(child.from)) break;');
    expect(indent).toContain('item && !lineOwnsListIndent(state, item, child)');
    expect(indent).toContain('carriedLines.set(member, eligible)');
    expect(indent).toContain('carriedLines.get(from) === false');
    expect(indent).toMatch(/if \(!carriedLines\.has\(from\)\) \{\s*if \(!allowsDirectIndentation\(state, target\)\) continue;/);
    expect(indent).toContain('!allowsIndentationDestination(state, line, kind)) continue;');
    expect(code('../indent/markdownIndentAdmission.ts')).toContain('blockDefinition(previous.range.kind)?.indentDestination');
    expect(indent).toContain("blockDefinition(unit.kind)?.directIndent !== 'line'");
    expect(indent).not.toContain('INDENT_SEMANTIC_KINDS');
    expect(indent).toContain('selectionAfterIndentation(state, tr.state, tr.changes)');
    const admission = code('../indent/markdownIndentAdmission.ts');
    expect(indent.split('admitsIndentationRevision(')).toHaveLength(3);
    expect(indent).not.toContain('preservesAffectedSource(');
    expect(indent).not.toContain('preservesDedentExits(');
    expect(admission).toContain('admitsIndentationRevision(old, checked, mapping,');
    expect(admission).toContain('exit.targets.length === targets.length');
    expect(admission).toContain('preservesAffectedSource(state, next, mapping, planned, targets, direction, lineLocalLists)');
    expect(admission).toContain('preservesDedentExits(state, next, mapping, exits)');
    expect(indent).toContain('planIndentationStructuralRepair(state, changeSet)');
    expect(code('./structuralNormalization.ts')).toContain('planIndentationStructuralRepair(old, planned)');
    expect(code('../createEditorView.ts')).toContain('...editorRootDefaultKeymap');
    expect(code('../editorDefaultKeymap.ts')).toContain('binding.run !== indentSelection');
  });

  it('replaces modifier-click selection through native pointer admission, without block toggles', () => {
    expect(code('../createEditorView.ts')).toContain('EditorView.clickAddsSelectionRange.of(() => false)');
    for (const name of ['semanticBlockMouseSelection', 'semanticBlockMode', 'semanticBlockRanges']) {
      expect(code('../semantic-block-selection/' + name + '.ts')).not.toMatch(/toggleSemantic(?:Block|Selection)/);
    }
    expect(code('../semantic-block-selection/semanticBlockMouseSelection.ts')).not.toMatch(/event\.(metaKey|ctrlKey)/);
  });

  it('shares contiguous membership traversal without a block-reordering command', () => {
    const operations = code('../semantic-block-selection/semanticBlockOperations.ts');
    expect(operations).toContain('contiguousMemberRuns(records,');
    expect(operations).toContain('planSelectedBlockSequence(state, operation, selected)');
    expect(operations).toContain('planLogicalBlockSequence(state, desired.map(record => record.unit), region)');
    expect(operations).toContain('planSelectedRegion(state, operation, units, members, units)');
    expect(operations).toContain('planBoundedLogicalSequences(state, sequences)');
    expect(code('../list/orderedListStructuralNormalization.ts')).toContain('JSON.stringify(bounded.changes.toJSON())');
    expect(operations).toContain('boundedSequenceNumberingAnnotations(state, changes)');
    expect(operations).toContain('planSelectedHierarchyTransaction(state, operation)');
    expect(code('../semantic-block-selection/semanticHistoryIntent.ts')).toContain('selectedSemanticBlocks(state, selection, projection, wholeFolds)');
    const reconciliation = code('../semantic-block-selection/semanticSelectionReconciliation.ts');
    expect(reconciliation).toContain('sourceUnitsAdjacent(tr.state, last, survivors[i]!.next)');
    expect(reconciliation).toContain('selectedSemanticBlocks(tr.state, selection, projection, wholeFolds)');
    expect(operations).toContain('contiguousMemberRuns(desired,');
    expect(operations).not.toMatch(/swapAdjacentRun|planNativeTableBoundaryMove|moveUp|moveDown/);
    expect(code('../createEditorView.ts')).not.toContain('foldAwareMoveLineKeymap');
    expect(code('../semantic-block-selection/semanticBlockSelection.ts')).not.toMatch(/moveUp|moveDown/);
    const ranges = code('../semantic-block-selection/semanticBlockRanges.ts');
    expect(ranges).toContain('sourceUnitsAdjacent(state, roots[end - 1]!, roots[end]!)');
    expect(ranges).toContain('selectedSemanticBlocks(state, selection, projection, wholeFolds)');
    expect(code('../semantic-block-selection/targetedBlockRemoval.ts')).toContain('contiguousMemberRuns(desired,');
  });

  it('keeps continuation commands separate from keyboard registration and preserves command order', () => {
    const keymap = code('../enter/markdownEnterKeymap.ts');
    const continuation = code('../enter/markdownContinuationCommands.ts');
    expect(keymap).toContain("from './markdownContinuationCommands'");
    for (const command of ['exitEmptyBlockquoteContinuation', 'continueHeadingText', 'exitEmptyIndentContinuation']) {
      expect(continuation).toContain('export const ' + command);
      expect(keymap).not.toContain('const ' + command + ':');
    }
    const enter = keymap.slice(keymap.indexOf('export const markdownEnterCommand:'), keymap.indexOf('export function markdownEnterKeymap('));
    const chain = ['insertEditableStructuralBoundaryLine', 'exitEmptyBlockquoteContinuation',
      'continueHeadingText', 'preserveListMarkerOnContentStartSplit',
      'preserveTaskContentOnContentStartSplit', 'continueFirstSameLineListLevel',
      'continueMarkupPreservingStructure', 'exitEmptyIndentContinuation'];
    expect(chain.map(name => enter.indexOf(name + '(target)'))).toEqual(
      chain.map(name => enter.indexOf(name + '(target)')).filter(index => index >= 0).sort((a, b) => a - b));
    const backspace = keymap.slice(keymap.indexOf("key: 'Backspace'"), keymap.indexOf("key: 'Delete'"));
    const deletion = ['deleteCharInSameLineChain', 'deleteBulletMarkerSeparator',
      'deleteCompleteListItemSelection', 'deleteMarkupBackwardOnMarkerLines'];
    expect(deletion.map(name => backspace.indexOf(name + '(target)'))).toEqual(
      deletion.map(name => backspace.indexOf(name + '(target)')).filter(index => index >= 0).sort((a, b) => a - b));
    expect(continuation).not.toMatch(/keymap\.of|Prec\./);
  });

  it('keeps list continuation and deletion behind the single root keyboard controller', () => {
    const keymap = code('../enter/markdownEnterKeymap.ts');
    const continuation = code('../enter/markdownListContinuationCommands.ts');
    const deletion = code('../enter/markdownListDeletionCommands.ts');
    expect(keymap).toContain("from './markdownListContinuationCommands'");
    expect(keymap).toContain("from './markdownListDeletionCommands'");
    expect(deletion).toContain('block-ownership/listMarkerSource');
    expect(deletion).not.toContain('markdownListContinuationCommands');
    expect(continuation).not.toContain('markdownListDeletionCommands');
    for (const command of ['preserveListMarkerOnContentStartSplit',
      'preserveTaskContentOnContentStartSplit', 'continueFirstSameLineListLevel', 'continueMarkupPreservingStructure']) {
      expect(continuation).toContain('export const ' + command);
      expect(keymap).not.toContain('const ' + command + ':');
    }
    for (const command of ['deleteCharInSameLineChain', 'deleteBulletMarkerSeparator',
      'deleteCompleteListItemSelection', 'deleteMarkupBackwardOnMarkerLines']) {
      expect(deletion).toContain('export const ' + command);
      expect(keymap).not.toContain('const ' + command + ':');
    }
    expect(continuation + deletion).not.toMatch(/keymap\.of|Prec\./);
  });

  it('keeps marker and editing context facts in the existing source owner', () => {
    const source = code('./listMarkerSource.ts');
    for (const name of ['getListMarkRange', 'firstSameLineListMark', 'listMarkAt',
      'taskContentBoundaryAfter', 'isListContinuationLine']) {
      expect(source).toContain('function ' + name + '(');
    }
    for (const path of ['../enter/markdownListContinuationCommands.ts', '../enter/markdownListDeletionCommands.ts',
      '../indent/markdownIndentContext.ts', '../list/listItemDescendantRange.ts',
      '../embed/embedBlockBoundaries.ts', '../list/listLineDecoration.ts']) {
      expect(code(path)).toContain('block-ownership/listMarkerSource');
      expect(code(path)).not.toContain('listMarkerDecoration');
    }
    expect(code('../list/listMarkerDecoration.ts')).toContain('getListMarkRange(');
  });

  it('does not retain retired document line-break implementations or registrations', () => {
    for (const path of ['../enter/hardBreakEditingContext.ts', '../enter/hardBreakEditingCommands.ts',
      '../highlight/hardBreakMarkerDecoration.ts', './parsedHardBreak.ts']) {
      expect(existsSync(new URL(path, import.meta.url))).toBe(false);
    }
    for (const path of ['../enter/markdownEnterKeymap.ts', '../buildDocumentRenderingExtensions.ts',
      '../highlight/separatorScope.ts', '../highlight/blockSeparatorDecoration.ts',
      '../list/listLineDecoration.ts', './sourceLineBoundaries.ts', '../../../render/inlineSpan.ts']) {
      expect(code(path)).not.toMatch(/hardBreakEditingContext|hardBreakEditingCommands|hardBreakMarkerDecoration|parsedHardBreak|isPendingBreak|pendingBreakLineNumber|continueHardBreak|deleteAroundHardBreak|keepBackslashLast/);
    }
    expect(code('../list/orderedListRenumbering.ts')).not.toMatch(/nextOrderedMarker|renumberSequentialTail|isRiskyRenumberRewrite/);
    expect(existsSync(new URL('../list/orderedListTabNormalization.ts', import.meta.url))).toBe(false);
    expect(existsSync(new URL('../list/orderedListMarkerCreation.ts', import.meta.url))).toBe(false);
    expect(code('../enter/markdownListContinuationCommands.ts')).not.toContain('function nextOrderedMarker(');
  });

  it('uses shared protected list endpoints and existing clipboard owner', () => {
    for (const path of ['../enter/markdownListDeletionCommands.ts', '../paste/pasteContext.ts', '../highlight/separatorScope.ts']) {
      expect(code(path)).toContain('ownedListEndLine');
    }
    expect(code('../list/listItemDescendantRange.ts')).toContain('ownedListSourceRange');
    expect(code('./sourceBlockPartition.ts')).toContain('ownedListSourceRange');
    expect(code('./sourceLineBoundaries.ts')).toContain('ownedListEndLine(state, item, facts)');
    expect(code('../list/listLineDecoration.ts')).toContain('genuineListOwner(state, line, node)');
    expect(code('./sourceLineBoundaries.ts')).toContain('genuineListOwner(state, line, owner)');
    expect(code('./sourceLineBoundaries.ts')).toContain('line.number > ownedListEndLine(state, node)');
    expect(code('../list/listLineOwnership.ts')).not.toContain('lastOwnedListLine');
    expect(code('./sourceLineBoundaries.ts')).not.toContain('lastOwnedListLine');
    expect(code('../indent/markdownIndentAdmission.ts')).toContain('genuineListParent');
    expect(code('../indent/markdownIndentAdmission.ts')).not.toMatch(/function (genuineListParent|listItemAtMarker)\(/);
    expect(code('../list/listItemDescendantRange.ts')).not.toContain('function enclosingListItem(');
    expect(code('../paste/externalPaste.ts')).toContain('selectedTextCut(');
    expect(code('../paste/externalPaste.ts')).toContain('planSemanticBlockOperation');
    const clipboard = code('../paste/externalPaste.ts');
    expect(clipboard).toContain('serializeSemanticClipboardText(state)');
    expect(clipboard).toContain('createMarkdownProofState(state, state.changes(');
    expect(clipboard).toContain('lineOwnsListIndent(state, item, line)');
    expect(code('../paste/selectedTextCut.ts')).toContain('if (!tr?.docChanged || !text)');
  });
});
