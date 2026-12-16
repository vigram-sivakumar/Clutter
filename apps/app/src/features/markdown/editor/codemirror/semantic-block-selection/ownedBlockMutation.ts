import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { Annotation, EditorSelection, type ChangeSet, type EditorState, type Transaction } from '@codemirror/state';
import { nestedStructuralSeparators, sourceBlockScopes, sourceBoundaryRoles, sourceScopeAt, type SemanticBlockRange } from '../block-ownership/sourceBlockPartition';
import { planTerminalEditableLine } from '../block-ownership/terminalEditableLine';
import { atomicBlockOwnsSource, intersectsSemanticFold, logicalSemanticBlocks, selectedSemanticBlocks, type SelectionProjection } from './semanticBlockRanges';

export interface OwnedBlockSource {
  readonly from: number;
  readonly to: number;
  readonly source: string;
}
export type OwnedBlockScope = 'atomic' | 'canonical';
export type OwnedBlockTargetPolicy = 'selected-only' | 'preserve-other-selection';
export interface OwnedBlockMutationIntent {
  readonly kind: string;
  readonly scope: OwnedBlockScope;
  readonly targetPolicy: OwnedBlockTargetPolicy;
  readonly before: OwnedBlockSource;
  readonly after: OwnedBlockSource;
  readonly transition?: 'embed-to-wikilink';
}
/** Provenance from an existing validated model command. Not an exemption
 * from admission: validate the final composed source and selection. */
export const ownedBlockMutation = Annotation.define<readonly OwnedBlockMutationIntent[]>();
/** Original domain edit, before the independently proven EOF append. */
export const ownedMutationTerminalBase = Annotation.define<ChangeSet>();

export function blockOwnsMutationSource(state: EditorState, block: SemanticBlockRange,
  source: OwnedBlockSource, scope: OwnedBlockScope): boolean {
  if (!Number.isInteger(source.from) || !Number.isInteger(source.to) ||
      source.from < 0 || source.to <= source.from || source.to > state.doc.length ||
      state.sliceDoc(source.from, source.to) !== source.source) return false;
  return scope === 'atomic' ? atomicBlockOwnsSource(state, block, source) :
    scope === 'canonical' && block.kind !== 'BlankLine' && block.from === source.from && block.to === source.to;
}

/** Undefined: unrelated transaction. Null: refuse unsafe proposal. */
export function selectionAfterOwnedBlockMutation(tr: Transaction,
  projection: SelectionProjection = 'hierarchical'): EditorSelection | null | undefined {
  const intents = tr.annotation(ownedBlockMutation);
  if (!intents) return undefined;
  if (!intents.length) return null;
  const old = tr.startState;
  if (!tr.docChanged || !ensureSyntaxTree(old, old.doc.length, 100) ||
      !ensureSyntaxTree(tr.state, tr.newDoc.length, 100)) return null;
  const previous = sourceBoundaryRoles(old), next = sourceBoundaryRoles(tr.state);
  const selected = selectedSemanticBlocks(old, old.selection, projection, false);
  const targetUnits = logicalSemanticBlocks(old, projection);
  if (!previous || !next || !selected || !targetUnits) return null;
  const base = tr.annotation(ownedMutationTerminalBase);
  const changes = base ?? tr.changes;
  if (base) {
    if (base.length !== old.doc.length) return null;
    const terminal = planTerminalEditableLine(old, base);
    const blank = next.raw[next.raw.length - 1];
    if (!terminal?.addedTrailingLine || !terminal.preview.doc.eq(tr.newDoc) ||
        JSON.stringify(terminal.changes.toJSON()) !== JSON.stringify(tr.changes.toJSON()) ||
        blank?.kind !== 'BlankLine' || blank.from !== tr.newDoc.length || blank.to !== blank.from ||
        next.structural.has(blank)) return null;
  }
  if (previous.raw.length + Number(!!base) !== next.raw.length) return null;
  const targets = new Map<SemanticBlockRange, { intent: OwnedBlockMutationIntent; resultKind: string }>();
  for (const intent of intents) {
    const target = targetUnits.find(unit => unit.kind === intent.kind &&
      blockOwnsMutationSource(old, unit, intent.before, intent.scope));
    if (!target || targets.has(target) ||
        [...targets.keys()].some(unit => unit.from <= target.to && target.from <= unit.to) ||
        (intent.targetPolicy !== 'preserve-other-selection' && !selected.includes(target)) ||
        intersectsSemanticFold(old, target.from, target.to) ||
        intent.after.from !== changes.mapPos(intent.before.from, -1) ||
        intent.after.to !== changes.mapPos(intent.before.to, 1) ||
        tr.state.sliceDoc(intent.after.from, intent.after.to) !== intent.after.source) return null;
    // A kind transition is never a blanket permission to replace a
    // selected block. The sole admitted conversion removes exactly the
    // Embed's leading ! and must parse as one complete WikiLink.
    let resultKind = intent.kind;
    if (intent.transition !== undefined) {
      if (intent.transition !== 'embed-to-wikilink' || intent.kind !== 'Embed' ||
          intent.scope !== 'canonical' || !/^[ \t]*!\[\[/.test(intent.before.source) ||
          intent.after.source !== intent.before.source.replace(/^([ \t]*)!/, '$1')) return null;
      const from = intent.after.from + (intent.after.source.match(/^[ \t]*/)?.[0].length ?? 0);
      const to = intent.after.to - (intent.after.source.match(/[ \t]*$/)?.[0].length ?? 0);
      let exactWikiLink = false;
      syntaxTree(tr.state).iterate({ from, to, enter(node) {
        if (node.name === 'WikiLink' && node.from === from && node.to === to) exactWikiLink = true;
      } });
      if (!exactWikiLink) return null;
      resultKind = 'Paragraph';
    }
    targets.set(target, { intent, resultKind });
  }
  let outside = false;
  changes.iterChangedRanges((from, to) => {
    if (!intents.some(intent => from >= intent.before.from && to <= intent.before.to)) {
      outside = true;
      return;
    }
    if (projection !== 'hierarchical') return;
    // A parent's complete source snapshot includes independent child
    // bytes. It is not provenance for an edit in that child. Resolve the
    // actual owner of the change, including zero-width insertion, and
    // forbid a range that crosses another independent scope's start.
    const owner = sourceScopeAt(old, from)?.range;
    const target = owner && targets.get(owner);
    if (!owner || !target || from < target.intent.before.from || to > target.intent.before.to ||
        targetUnits.some(unit => unit.from > from && unit.from < to && unit.to <= owner.to)) outside = true;
  });
  if (outside) return null;
  const mapped = new Map<SemanticBlockRange, SemanticBlockRange>();
  // An edited child changes its ancestor's bytes without replacing
  // that ancestor. Only an actual target or its containing ancestors
  // may change source. Other scopes, including descendants of a
  // parent-targeted edit, must retain exact bytes and mapped extent.
  // This does not authorize a new child, reparenting or gap change.
  const proveMember = (before: SemanticBlockRange, after: SemanticBlockRange): boolean => {
    const mutation = targets.get(before);
    if ((mutation?.resultKind ?? before.kind) !== after.kind) return false;
    if (mutation) {
      const { intent } = mutation;
      return blockOwnsMutationSource(tr.state, after, intent.after, intent.scope) &&
        after.from === changes.mapPos(before.from, -1) &&
        after.to === changes.mapPos(before.to, 1);
    }
    const affected = projection === 'hierarchical' && changes.touchesRange(before.from, before.to) &&
      [...targets.keys()].some(unit => before.from <= unit.from && before.to >= unit.to);
    return affected
      ? after.from === changes.mapPos(before.from, -1) && after.to === changes.mapPos(before.to, 1)
      : after.from === changes.mapPos(before.from, 1) &&
        after.to === changes.mapPos(before.to, before.from === before.to ? 1 : -1) &&
        old.sliceDoc(before.from, before.to) === tr.state.sliceDoc(after.from, after.to);
  };
  for (let i = 0; i < previous.raw.length; i++) {
    const before = previous.raw[i]!, after = next.raw[i]!;
    if (previous.structural.has(before) !== next.structural.has(after) ||
        !proveMember(before, after)) return null;
    mapped.set(before, after);
  }
  if (projection === 'hierarchical') {
    const beforeScopes = sourceBlockScopes(old), afterScopes = sourceBlockScopes(tr.state);
    const beforeGaps = nestedStructuralSeparators(old), afterGaps = nestedStructuralSeparators(tr.state);
    if (!beforeScopes || !afterScopes || beforeScopes.length !== afterScopes.length ||
        !beforeGaps || !afterGaps || beforeGaps.size !== afterGaps.size) return null;
    // Canonical preorder puts the actual parent before its children.
    // Equal source bytes/offsets alone cannot prove a surviving parent.
    for (let i = 0; i < beforeScopes.length; i++) {
      const before = beforeScopes[i]!, after = afterScopes[i]!;
      if (!proveMember(before.range, after.range) ||
          (before.parent ? mapped.get(before.parent.range) : null) !== (after.parent?.range ?? null)) return null;
      mapped.set(before.range, after.range);
    }
    // In-place edits are not structural-gap repair. Retain the exact
    // existing nested separator, even inside a targeted parent.
    for (const gap of beforeGaps.values()) {
      const from = changes.mapPos(gap.from, 1);
      const after = afterGaps.get(from);
      if (!after || after.to !== changes.mapPos(gap.to, gap.from === gap.to ? 1 : -1) ||
          old.sliceDoc(gap.from, gap.to) !== tr.state.sliceDoc(after.from, after.to)) return null;
    }
  }
  // Canonical endpoints survive replacement of the entire selected
  // source. Keep direction, disjoint members and the original main range.
  const ranges = old.selection.ranges.map(range => {
    const first = selected.find(unit => unit.from === range.from);
    const last = selected.find(unit => unit.to === range.to);
    const from = first && mapped.get(first)?.from;
    const to = last && mapped.get(last)?.to;
    return from === undefined || to === undefined ? null :
      range.anchor <= range.head ? EditorSelection.range(from, to) : EditorSelection.range(to, from);
  });
  if (ranges.some(range => range === null)) return null;
  const selection = EditorSelection.create(ranges.map(range => range!), old.selection.mainIndex);
  const actual = selectedSemanticBlocks(tr.state, selection, projection, false);
  return actual?.length === selected.length &&
    actual.every((unit, i) => unit === mapped.get(selected[i]!)) ? selection : null;
}
