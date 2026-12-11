import { isListContainerNode } from '@core/vault/ingest/grammar/listNodes';
import { ensureSyntaxTree, language } from '@codemirror/language';
import { EditorState, type ChangeSet, type Extension, type Line } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';

import { scanEmbed } from '../../../../../core/vault/ingest/grammar/embedScanner';
import type { EmbedObjectRange } from './embedObjectSelection';
import { scanImage } from '../image/imageScanner';
import { lineOwnsListIndent, firstNonWhitespaceOffset } from '../list/listLineOwnership';
import { listItemMarker, isListItemNode } from '../blockOwnership/listMarkerSource';
import { isQuoteNodeName, quotePrefixOf } from '@core/vault/ingest/grammar/quoteNodes';
import { scanTaskLine } from '@core/vault/ingest/grammar/taskLineScanner';

import { externalSync } from '../externalMarkdownSync';
import { isStandaloneEmbed } from '../blockOwnership/standaloneMediaSource';

type LinePolicy =
  | { kind: 'prose' }
  | { kind: 'structured'; markerEnd: number | null; closingMark: number | null; embedIndent: string; standardQuote: boolean; task: boolean }
  | { kind: 'quote'; prefix: string; explicitEnd: number; standard: boolean };

interface BoundaryEdit {
  from: number;
  to: number;
  insert: string;
}


/** Resolve the one physical-line policy from actual block/container ancestry.
 * List ancestry alone does not imply visual ownership. Inline formatting,
 * links, code, tables, Setext underline headings and unknown containers
 * remain protected; they cannot be treated as ordinary prose gaps. */
function linePolicy(state: EditorState, node: SyntaxNode, line: Line): LinePolicy | null {
  const block = node.parent;
  if (!block) return null;
  const heading = /^ATXHeading[1-6]$/.test(block.name);
  if (!heading && block.name !== 'Paragraph' && block.name !== 'Task') return null;

  let markerEnd: number | null = null;
  let closingMark: number | null = null;
  let task = false;
  let ownedList = false;
  let enclosingListEnd = line.to;
  let embedIndent = '';
  let quoteCount = 0;
  let standardQuote = false;
  let outerQuote: SyntaxNode | null = null;
  if (heading) {
    const mark = block.firstChild;
    if (mark?.name !== 'HeaderMark' || mark.from < line.from || mark.to > node.from) return null;
    markerEnd = mark.to;
    const last = block.lastChild;
    if (last?.name === 'HeaderMark' && last.from > mark.to) closingMark = last.from;
  }
  const taskMarker = block.name === 'Task' ? block.getChild('TaskMarker') : null;
  if (taskMarker && state.doc.lineAt(taskMarker.from).number === line.number) {
    markerEnd = taskMarker.to;
    task = true;
  }
  let ancestor = block.parent;
  while (ancestor && ancestor.name !== 'Document') {
    if (isListItemNode(ancestor.name)) {
      const marker = listItemMarker(ancestor);
      const container = ancestor.parent;
      if (!marker || !container || !isListContainerNode(container.name)) return null;
      const markerLine = state.doc.lineAt(marker.from);
      enclosingListEnd = Math.max(enclosingListEnd, ancestor.to);
      if (lineOwnsListIndent(state, ancestor, line)) {
        if (!ownedList) embedIndent = markerLine.text.slice(0, firstNonWhitespaceOffset(markerLine.text));
        ownedList = true;
      }
      if (markerLine.number === line.number) markerEnd = Math.max(markerEnd ?? marker.to, marker.to);
      ancestor = container.parent;
      continue;
    }
    if (!isQuoteNodeName(ancestor.name)) return null;
    quoteCount++;
    standardQuote ||= ancestor.name === 'Blockquote';
    outerQuote = ancestor;
    ancestor = ancestor.parent;
  }
  if (ancestor?.name !== 'Document') return null;

  if (heading || ownedList) {
    // Exiting a quote enclosing a still-open list can detach its later
    // descendants. Until that compound structural case has a safe
    // representation, do not rewrite it. Simple quoted marker lines and
    // headings use the same title policy as their unquoted counterparts.
    if (quoteCount && ownedList && outerQuote && (outerQuote.to > line.to || enclosingListEnd > line.to)) return null;
    return { kind: 'structured', markerEnd, closingMark, task, standardQuote, embedIndent: quoteCount ? '' : embedIndent };
  }
  if (quoteCount && outerQuote) {
    const current = quotePrefixOf(line.text);
    if (current.tokens.length === quoteCount) {
      return { kind: 'quote', prefix: line.text.slice(0, current.end), explicitEnd: current.end, standard: standardQuote };
    }
    // Lazy continuation: recover the real earlier marker chain, not a
    // guessed quote prefix. A partially marked nested continuation is
    // ambiguous and cannot safely be rewritten as a new quote.
    if (current.tokens.length !== 0 || !standardQuote) return null;
    for (let n = line.number - 1; n >= state.doc.lineAt(outerQuote.from).number; n--) {
      const previous = state.doc.line(n);
      const prefix = quotePrefixOf(previous.text);
      if (prefix.tokens.length === quoteCount) {
        return { kind: 'quote', prefix: previous.text.slice(0, prefix.end), explicitEnd: 0, standard: true };
      }
    }
    return null;
  }
  if (block.parent?.name !== 'Document' && firstNonWhitespaceOffset(line.text) !== 0) return null;
  return { kind: 'prose' };
}

function trimHorizontal(text: string): string {
  return text.replace(/^[ \t]+|[ \t]+$/g, '');
}

/** Preserve existing source prefixes when rewriting gaps: positions in the
 * unchanged title/marker remain stable. Never replace the actual Embed
 * bytes, so every existing consumer can map its occurrence through the
 * same ChangeSet. */
function gapEdit(state: EditorState, from: number, to: number, insert: string): BoundaryEdit {
  const previous = state.sliceDoc(from, to);
  let common = 0;
  while (common < previous.length && common < insert.length && previous[common] === insert[common]) common++;
  return { from: from + common, to, insert: insert.slice(common) };
}

function planStructuredLine(state: EditorState, line: Line, nodes: readonly EmbedObjectRange[], policy: Extract<LinePolicy, { kind: 'structured' }>): BoundaryEdit[] {
  const first = nodes[0]!;
  const last = nodes[nodes.length - 1]!;
  const before = state.sliceDoc(line.from, first.from);
  const contentEnd = policy.closingMark ?? line.to;
  const suffixes = nodes.map((node, index) =>
    trimHorizontal(state.sliceDoc(node.to, Math.min(nodes[index + 1]?.from ?? line.to, contentEnd)))
  ).filter(Boolean);
  let title = before.replace(/[ \t]+$/, '');
  if (suffixes.length) title = title
    ? title + ' ' + suffixes.join(' ')
    : before + suffixes.join(' ');
  // If the embed was the entire title, preserve the target as plain
  // title text. Empty tasks are not indexed and asset WikiLinks are not
  // supported. Preserve multiple targets in their original order.
  const markerOnly = policy.markerEnd !== null &&
    trimHorizontal(state.sliceDoc(policy.markerEnd, first.from)) === '' &&
    suffixes.length === 0;
  if (markerOnly) {
    const targets = nodes.map(node => {
      const raw = state.sliceDoc(node.from, node.to);
      const image = scanImage(raw);
      return raw.startsWith('![[') ? scanEmbed(raw, 0)?.path.trim() ?? '' : image?.alt.trim() || image?.url || '';
    });
    if (targets.some(target => !target)) return [];
    title += ' ' + targets.join(', ');
  }
  if (policy.closingMark !== null) title += ' ' + state.sliceDoc(policy.closingMark, line.to);
  if (policy.task) {
    // Use the existing task owner to refuse metadata loss, including
    // unusual reference names interpreted by its physical-line scanner.
    const prior = scanTaskLine(line.text);
    const next = scanTaskLine(title);
    if (prior && (!next || prior.completed !== next.completed || prior.dueDate !== next.dueDate ||
        prior.dueTime !== next.dueTime || prior.completedAt !== next.completedAt)) return [];
  }
  const beforeEmbed = (policy.standardQuote ? '\n\n' : '\n') + policy.embedIndent;
  return [
    gapEdit(state, line.from, first.from, title + beforeEmbed),
    ...nodes.slice(0, -1).map((node, index) => ({ from: node.to, to: nodes[index + 1]!.from, insert: '\n' + policy.embedIndent })),
    { from: last.to, to: line.to, insert: '' },
  ];
}

function planQuoteLine(state: EditorState, line: Line, nodes: readonly EmbedObjectRange[], policy: Extract<LinePolicy, { kind: 'quote' }>, followingQuote: boolean): BoundaryEdit[] {
  const first = nodes[0]!;
  const leading = state.sliceDoc(line.from + policy.explicitEnd, first.from).replace(/[ \t]+$/, '');
  const boundary = policy.standard ? '\n\n' : '\n';
  const edits: BoundaryEdit[] = [
    gapEdit(state, line.from, first.from, policy.prefix + leading + boundary),
  ];
  nodes.forEach((node, index) => {
    const next = nodes[index + 1];
    const end = next?.from ?? line.to;
    const prose = trimHorizontal(state.sliceDoc(node.to, end));
    const insert = prose
      ? boundary + policy.prefix + prose + (next ? boundary : '')
      : next ? '\n' : followingQuote ? '\n' : '';
    edits.push({ from: node.to, to: end, insert });
  });
  return edits;
}

/** Plan eligible physical lines on the actual syntax tree. Ordinary edits
 * supply their changed ranges; the explicit editable-note opening pass
 * supplies null to inspect the document once. Protected syntax keeps its
 * existing grammar and command owners. */
export function planEmbedBlockBoundaries(state: EditorState, changed: ChangeSet | null, spaceExit?: number): ChangeSet {
  const lines = new Set<number>();
  const considerLines = (first: number, last: number) => {
    for (let n = first; n <= last; n++) {
      const line = state.doc.line(n);
      // This is only an inexpensive prefilter. A non-empty, complete
      // mixed occurrence is a possible boundary edit; the actual grammar
      // tree below alone admits it. Incomplete typing and already isolated
      // embeds must not trigger synchronous parser fallback.
      // Native Image syntax shares this owner. The prefilter is only
      // an inexpensive candidate check; the full grammar and scanner
      // below determine completeness and protected ancestry.
      if (line.text.includes('![') && line.text.includes('](') && line.text.includes(')')) {
        lines.add(n);
      }
      if (spaceExit !== undefined && spaceExit > line.from && spaceExit <= line.to &&
          line.text.includes('![')) lines.add(n);
      for (let from = line.text.indexOf('![['); from >= 0; from = line.text.indexOf('![[', from + 3)) {
        const match = scanEmbed(line.text, from);
        if (match?.path.trim() &&
            (/\S/.test(line.text.slice(0, from)) || /\S/.test(line.text.slice(match.end)))) {
          lines.add(n);
          break;
        }
      }
    }
  };
  if (changed) {
    changed.iterChangedRanges((_fromA, _toA, fromB, toB) => {
      considerLines(state.doc.lineAt(fromB).number, state.doc.lineAt(toB).number);
    });
  } else {
    considerLines(1, state.doc.lines);
  }
  if (!lines.size) return state.changes([]);
  let end = 0;
  for (const n of lines) end = Math.max(end, state.doc.line(n).to);
  // CM6's time-budgeted incremental parse can decline before reaching the
  // edited line (for example in a long note). A timeout is not evidence
  // that the candidate is protected syntax. Finish with the *same active
  // language parser* when necessary, never a line-only parser or a regex
  // that would mistake list continuations/code/formatting for prose.
  const parser = state.facet(language)?.parser;
  // Structured placement may need to inspect descendants after the changed
  // line. A partial tree ending there is not proof that a container ends
  // there. Finish the same grammar before using ancestry to make a split.
  let tree = ensureSyntaxTree(state, end, 100) ?? parser?.parse(state.doc.toString());
  if (tree && tree.length < state.doc.length) {
    tree = ensureSyntaxTree(state, state.doc.length, 100) ?? parser?.parse(state.doc.toString());
  }
  if (!tree) return state.changes([]);

  const edits = new Map<string, BoundaryEdit>();
  const quoteContinuations = new Map<number, string>();
  const planned = new Set<number>();
  const add = (edit: BoundaryEdit) => {
    if (state.sliceDoc(edit.from, edit.to) === edit.insert) return;
    edits.set(edit.from + ':' + edit.to, edit);
  };
  const split = (from: number, to: number) => add({ from, to, insert: '\n' });
  for (const n of lines) {
    const line = state.doc.line(n);
    const nodes: EmbedObjectRange[] = [];
    let policy: LinePolicy | null = null;
    let compatible = true;
    let paragraphEnd = line.to;
    tree.iterate({
      from: line.from, to: line.to,
      enter(node) {
        if ((node.name !== 'Embed' && node.name !== 'Image') || node.from < line.from || node.to > line.to) return;
        const raw = state.sliceDoc(node.from, node.to);
        const complete = node.name === 'Embed' ? !!scanEmbed(raw, 0)?.path.trim() : !!scanImage(raw);
        if (!complete) return false;
        const context = linePolicy(state, node.node, line);
        if (!context) return false;
        if (isStandaloneEmbed(state, node)) {
          // A single typed Space immediately after complete, isolated
          // media is a request to continue below, not trailing whitespace.
          // Existing files, paste, and protected constructs are untouched.
          if (context.kind === 'prose' && spaceExit === node.to + 1 &&
              /^[ \t]+$/.test(state.sliceDoc(node.to, line.to))) split(node.to, line.to);
          return false;
        }
        // Different structural owners cannot share one title/prefix
        // rewrite on the same physical line.
        if (policy && JSON.stringify(policy) !== JSON.stringify(context)) {
          compatible = false;
          return false;
        }
        policy = context;
        paragraphEnd = Math.max(paragraphEnd, node.node.parent?.to ?? line.to);
        nodes.push({ from: node.from, to: node.to });
        return false;
      },
    });
    const selectedPolicy = policy as LinePolicy | null;
    if (!compatible || !selectedPolicy || nodes.length === 0) continue;
    if (selectedPolicy.kind === 'structured') {
      const lineEdits = planStructuredLine(state, line, nodes, selectedPolicy);
      if (lineEdits.length) planned.add(n);
      lineEdits.forEach(add);
    } else if (selectedPolicy.kind === 'quote') {
      const last = nodes[nodes.length - 1]!;
      const followingQuote = selectedPolicy.standard && !/\S/.test(state.sliceDoc(last.to, line.to)) &&
        line.number < state.doc.lines && paragraphEnd > line.to;
      planQuoteLine(state, line, nodes, selectedPolicy, followingQuote).forEach(add);
      planned.add(n);
      // Reapply the prefix on the directly following lazy continuation
      // when the newly independent embed would otherwise detach it.
      if (followingQuote) {
        const next = state.doc.line(line.number + 1);
        if (next.from < paragraphEnd && quotePrefixOf(next.text).tokens.length === 0) {
          quoteContinuations.set(next.number, selectedPolicy.prefix);
        }
      }
    } else {
      for (const node of nodes) {
        const before = state.sliceDoc(line.from, node.from);
        const after = state.sliceDoc(node.to, line.to);
        if (/\S/.test(before)) split(node.from - (before.match(/[ \t]*$/)?.[0].length ?? 0), node.from);
        if (/\S/.test(after)) split(node.to, node.to + (after.match(/^[ \t]*/)?.[0].length ?? 0));
      }
    }
  }
  for (const [number, insert] of quoteContinuations) {
    if (!planned.has(number)) {
      const from = state.doc.line(number).from;
      add({ from, to: from, insert });
    }
  }
  return state.changes([...edits.values()].sort((a, b) => a.from - b.from || a.to - b.to));
}

/** An explicit opening edit uses precisely the existing media planner.
 * Passive views and external reconciliation never invoke this entry. */
export function planImportedEmbedBoundaries(state: EditorState): ChangeSet {
  return state.readOnly ? state.changes([]) : planEmbedBlockBoundaries(state, null);
}

/** Completion/import producers need the final positions before constructing
 * their existing occurrence-selection effects. Compose the same boundary
 * plan into their original change set; never dispatch a scratch state. */
export function normalizeEmbedInsertion(state: EditorState, changes: ChangeSet) {
  const provisional = state.update({ changes, filter: false }).state;
  const boundaries = planEmbedBlockBoundaries(provisional, changes);
  return { provisional, boundaries, changes: changes.compose(boundaries) };
}

/** Native typing, text paste, formatting and deletion use the same plan in one root CM6
 * transaction. Initial state construction stays pure; no filter for external sync, undo/redo or
 * in-progress IME composition. Explicit insertion producers already plan
 * their boundaries before creating post-change effects. */
export function embedBlockBoundaryNormalization(): Extension {
  return EditorState.transactionFilter.of(tr => {
    if (!tr.docChanged || tr.startState.readOnly || tr.annotation(externalSync) === true ||
        tr.isUserEvent('input.type.compose') ||
        !(tr.isUserEvent('input') || tr.isUserEvent('delete'))) return tr;
    let spaceExit: number | undefined;
    if (tr.isUserEvent('input.type') && tr.startState.selection.ranges.length === 1 &&
        tr.startState.selection.main.empty && tr.newSelection.main.empty) {
      let count = 0;
      tr.changes.iterChanges((fromA, toA, _fromB, toB, inserted) => {
        count++;
        if (fromA === toA && fromA === tr.startState.selection.main.head &&
            inserted.toString() === ' ' && tr.newSelection.main.head === toB) spaceExit = toB;
      });
      if (count !== 1) spaceExit = undefined;
    }
    const changes = planEmbedBlockBoundaries(tr.state, tr.changes, spaceExit);
    return changes.empty ? tr : [tr, { changes, sequential: true }];
  });
}
