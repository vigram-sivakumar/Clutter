import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { Annotation, EditorSelection, type ChangeSet, type EditorState, type Transaction } from '@codemirror/state';
import { sourceBoundaryRoles, type SemanticBlockRange } from '../blockOwnership/sourceBlockPartition';
import { planTerminalEditableLine } from '../blockOwnership/terminalEditableLine';
import { atomicBlockOwnsSource, intersectsSemanticFold, selectedSemanticBlocks } from './semanticBlockRanges';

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
export function selectionAfterOwnedBlockMutation(tr: Transaction): EditorSelection | null | undefined {
  const intents = tr.annotation(ownedBlockMutation);
  if (!intents) return undefined;
  if (!intents.length) return null;
  const old = tr.startState;
  if (!tr.docChanged || !ensureSyntaxTree(old, old.doc.length, 100) ||
      !ensureSyntaxTree(tr.state, tr.newDoc.length, 100)) return null;
  const previous = sourceBoundaryRoles(old), next = sourceBoundaryRoles(tr.state);
  const selected = selectedSemanticBlocks(old);
  if (!previous || !next || !selected) return null;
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
    const target = previous.editable.find(unit => unit.kind === intent.kind &&
      blockOwnsMutationSource(old, unit, intent.before, intent.scope));
    if (!target || targets.has(target) ||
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
    if (!intents.some(intent => from >= intent.before.from && to <= intent.before.to)) outside = true;
  });
  if (outside) return null;
  const mapped = new Map<SemanticBlockRange, SemanticBlockRange>();
  for (let i = 0; i < previous.raw.length; i++) {
    const before = previous.raw[i]!, after = next.raw[i]!;
    const mutation = targets.get(before);
    if ((mutation?.resultKind ?? before.kind) !== after.kind ||
        previous.structural.has(before) !== next.structural.has(after)) return null;
    if (mutation) {
      const { intent } = mutation;
      if (!blockOwnsMutationSource(tr.state, after, intent.after, intent.scope) ||
          after.from !== changes.mapPos(before.from, -1) ||
          after.to !== changes.mapPos(before.to, 1)) return null;
    } else if (after.from !== changes.mapPos(before.from, 1) ||
        after.to !== changes.mapPos(before.to, before.from === before.to ? 1 : -1) ||
        old.sliceDoc(before.from, before.to) !== tr.state.sliceDoc(after.from, after.to)) return null;
    mapped.set(before, after);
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
  const actual = selectedSemanticBlocks(tr.state, selection);
  return actual?.length === selected.length &&
    actual.every((unit, i) => unit === mapped.get(selected[i]!)) ? selection : null;
}
