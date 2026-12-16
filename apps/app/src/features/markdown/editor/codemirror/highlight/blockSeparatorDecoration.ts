import { syntaxTree } from '@codemirror/language';
import { StateField, type EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, WidgetType } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';

import { isBlockSpacingParticipant } from './blockSpacingParticipants';
import { publishedSyntaxTreeChanged } from '../sourceMarkerPresentation';
import { lineProbePos, resolveBoundaryHeight, SEPARATOR, type SeparatorHeight } from './separatorScope';
import { nestedStructuralSeparators, sourceBoundaryRoles } from '../block-ownership/sourceBlockPartition';
import { quoteBarIndent, quoteBarOffsetPx, quoteBarOwner, sameQuoteBarOwner, type QuoteBarIndent } from './quotePresentation';

/**
 * One shared, empty, fixed-height block widget for every separator this
 * file emits — genuinely CM6-measured geometry (per `@codemirror/view`'s
 * own `WidgetDecorationSpec.block` doc comment: block-level decorations
 * participate in the editor's own height/position model), unlike
 * `margin` or CSS padding, neither of which this file uses. A widget was
 * specifically chosen over per-line CSS padding (an earlier version of
 * this system used `Decoration.line` classes for the physical-line case)
 * because a widget never touches any `.cm-line`'s own CSS properties —
 * confirmed by direct live-rendering comparison that a padding class
 * competing with `FencedCode`'s own `--first`/`--last` card-inset
 * padding on the same longhand property silently loses the cascade,
 * while a widget's own height is entirely unaffected by whatever
 * padding a neighboring line carries. That's what let `FencedCode` join
 * `separatorScope.ts`'s atomic set with no special-casing at all.
 */
class SeparatorWidget extends WidgetType {
  constructor(readonly height: SeparatorHeight, readonly structural = false,
    readonly quoteBridge: QuoteBarIndent | null = null) {
    super();
  }

  override eq(other: SeparatorWidget): boolean {
    const a = this.quoteBridge, b = other.quoteBridge;
    return other.height === this.height && other.structural === this.structural &&
      (a === b || !!a && !!b && a.leading === b.leading &&
        (a.list === b.list || !!a.list && !!b.list && a.list.leading === b.list.leading &&
          a.list.kind === b.list.kind && a.list.text === b.list.text));
  }

  override toDOM(view: EditorView): HTMLElement {
    const dom = document.createElement('div');
    dom.className = 'cm-block-separator';
    if (this.structural) dom.dataset.structuralSeparator = '';
    dom.style.height = `${this.height}px`;
    if (this.quoteBridge) {
      dom.dataset.quoteBridge = '';
      dom.style.setProperty('--quote-bar-offset', `${quoteBarOffsetPx(view, this.quoteBridge)}px`);
    }
    // All separators are non-editable spacing. The editable root's
    // document-capture gesture may claim a drag; otherwise suppress
    // native caret/focus placement on this layout widget.
    dom.addEventListener('mousedown', event => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
    });
    return dom;
  }

  override get estimatedHeight(): number {
    return this.height;
  }
}

function separatorRange(height: SeparatorHeight, pos: number, side: -1 | 1,
  quoteBridge: QuoteBarIndent | null = null): Range<Decoration> | null {
  if (height === SEPARATOR.none) {
    return null;
  }
  return Decoration.widget({ widget: new SeparatorWidget(height, false, quoteBridge), block: true, side }).range(pos);
}

function firstNonWhitespaceOffset(text: string): number {
  return text.length - text.trimStart().length;
}

function nearestParticipant(state: EditorState, probePos: number): SyntaxNode | null {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(probePos, 1);
  for (; node; node = node.parent) {
    if (isBlockSpacingParticipant(state, node)) {
      return node;
    }
  }
  return null;
}

/**
 * Every physical-line boundary in the document — the general case,
 * covering ordinary independent prose, protected multiline text, blank
 * lines and structural entry/exit uniformly, via one comparison per
 * adjacent line pair. The shared ownership and presentation resolver
 * decides the height; a plain blank line filled with ordinary text
 * keeps the same spacing unless its syntax changes ownership.
 *
 * Runs over the whole document on every edit, not just the visible
 * viewport — a `StateField` has no `view.visibleRanges` to scope
 * against (only a `ViewPlugin` does, and block decorations can't come
 * from one), so this is a real, unmeasured cost for very long documents
 * that a future pass may want to address (e.g. incremental re-resolution
 * around the changed range instead of a full rebuild) rather than
 * something already solved here.
 *
 * **A `FencedCode` node's own opening line needed no special-casing here
 * even before the 2026-09-16 wrapper-removal migration finished — the
 * remaining special-casing (a distinct zero-width-widget decoration shape
 * for exactly that line) existed solely to dodge `fencedCodeBlockWrapper.ts`'s
 * `EditorView.blockWrappers` absorbing a `side: -1` widget landing on its
 * own inclusive `.from` boundary. With that wrapper deleted entirely,
 * there is no such boundary to collide with — every line boundary in the
 * document, fenced-code entry included, uses this function's one ordinary
 * `separatorRange(height, line.from, -1)` path uniformly, with zero
 * per-construct branching.** See `docs/decisions/editor-decision-log.md`'s
 * wrapper-removal entry for the fuller before/after account.
 */
function buildLineBoundarySeparators(state: EditorState): Range<Decoration>[] {
  const ranges: Range<Decoration>[] = [];

  // Consume the canonical role set. When the partition is unavailable,
  // retain physical-line presentation until the published tree catches up.
  const roles = sourceBoundaryRoles(state);
  const reserved = new Map<number, { from: number; to: number }>();
  for (const unit of roles?.structural ?? []) {
    reserved.set(state.doc.lineAt(unit.from).number, unit);
  }
  // The same derived role already governs nested source sequences.
  // Preserve every extra editable or literal blank; no geometry-based
  // inference and no second separator renderer.
  if (roles?.raw.some(unit => unit.kind === 'ListItem')) {
    for (const unit of nestedStructuralSeparators(state)?.values() ?? []) {
      reserved.set(state.doc.lineAt(unit.from).number, unit);
    }
  }

  // No synthetic leading spacing. Resolve each physical quote owner
  // once, and retain only the previous owner for the next boundary.
  let previousQuote = quoteBarOwner(state, state.doc.line(1));
  for (let n = 2; n <= state.doc.lines; n++) {
    const line = state.doc.line(n);
    const beforeQuote = previousQuote;
    const afterQuote = quoteBarOwner(state, line);
    previousQuote = afterQuote;
    const structural = reserved.get(n);
    if (structural) {
      // Inclusive block replacement covers even a zero-length line in
      // CM6's height map. Replace just the blank, not either newline or
      // adjacent block. The existing resolver supplies the logical gap.
      const height = resolveBoundaryHeight(state, lineProbePos(state, n - 1),
        lineProbePos(state, n + 1));
      ranges.push(Decoration.replace({
        widget: new SeparatorWidget(height, true),
        block: true,
        inclusive: true,
      }).range(structural.from, structural.to));
      continue;
    }
    // The replacement already accounts for both sides of this gap.
    if (reserved.has(n - 1)) continue;
    const prevProbe = lineProbePos(state, n - 1);
    const probe = lineProbePos(state, n);
    const height = resolveBoundaryHeight(state, prevProbe, probe);
    const bridge = beforeQuote && sameQuoteBarOwner(beforeQuote, afterQuote)
      ? quoteBarIndent(state, beforeQuote) : null;
    const separator = separatorRange(height, line.from, -1, bridge);
    if (separator) {
      ranges.push(separator);
    }
  }

  return ranges;
}

/**
 * Same-physical-line boundaries around an `Image`/`Embed` that shares
 * its line with real text (`before ![img](url) after`) — invisible to
 * {@link buildLineBoundarySeparators}, which only ever compares whole
 * lines to each other, never positions within one line. Uses the same
 * {@link resolveBoundaryHeight} rule (so an inline embed nested inside a
 * list/blockquote correctly gets 6px here too, not a hardcoded 12), and
 * the same widget/emission mechanism — this is the "one shared boundary
 * resolver, one shared emission mechanism" the physical-line and
 * same-line cases both go through, not two parallel implementations.
 */
function buildInlineParticipantSeparators(state: EditorState): Range<Decoration>[] {
  const ranges: Range<Decoration>[] = [];

  syntaxTree(state).iterate({
    enter: (node) => {
      if (!isBlockSpacingParticipant(state, node)) {
        return;
      }

      const line = state.doc.lineAt(node.from);

      const before = state.sliceDoc(line.from, node.from);
      if (before.trim().length > 0) {
        const height = resolveBoundaryHeight(state, line.from, node.from);
        const separator = separatorRange(height, node.from, -1);
        if (separator) {
          ranges.push(separator);
        }
      }

      const after = node.to <= line.to ? state.sliceDoc(node.to, line.to) : '';
      if (after.trim().length > 0) {
        const probePos = node.to + firstNonWhitespaceOffset(after);
        const following = nearestParticipant(state, probePos);
        const deferredToNextParticipant = following !== null && following.from === probePos;
        if (!deferredToNextParticipant) {
          const height = resolveBoundaryHeight(state, node.to, probePos);
          const separator = separatorRange(height, node.to, 1);
          if (separator) {
            ranges.push(separator);
          }
        }
      }
    },
  });

  return ranges;
}

function buildSeparators(state: EditorState): Range<Decoration>[] {
  return [...buildLineBoundarySeparators(state), ...buildInlineParticipantSeparators(state)];
}

/**
 * A `StateField`, not a `ViewPlugin` and not a view-dependent decorations
 * function — CM6 throws `RangeError: Block decorations may not be
 * specified via plugins` for either of those (confirmed directly against
 * the installed `@codemirror/view`). Block-level decorations must be
 * transaction-synchronized, unlike `EditorView.blockWrappers` (confirmed
 * against the installed `@codemirror/view` source: its facet input does
 * accept a view function) — the two mechanisms are not interchangeable in
 * what's allowed to produce them.
 */
const blockSeparatorField = StateField.define<DecorationSet>({
  create(state) {
    return Decoration.set(buildSeparators(state), true);
  },
  update(value, tr) {
    if (tr.docChanged || publishedSyntaxTreeChanged(tr.startState, tr.state) || tr.startState.readOnly !== tr.state.readOnly) {
      return Decoration.set(buildSeparators(tr.state), true);
    }
    return value;
  },
  provide: field => [
    EditorView.decorations.from(field),
    // Strict interior positions of nonempty replacements are atomic.
    // Zero-width gaps and exact endpoints use root selection admission.
    EditorView.atomicRanges.of(view => view.state.field(field)),
  ],
});

/**
 * The single, unified spacing system for the editor: resolves every
 * boundary — between physical lines, and between a same-line `Image`/
 * `Embed` and its flanking text — to a configured height (see
 * `separatorScope.ts`), and emits a `Decoration.widget` when
 * that height is non-zero, or a measured replacement for a reserved blank. Replaces the previous global
 * `.cm-line { padding-block: 3px }` rule entirely (see
 * `MarkdownEditor.css`'s `.cm-line` rule, now `padding-block: 0`) — there
 * is no second, padding-based spacing mechanism anywhere in the editor.
 */
export function blockSeparatorDecoration(): Extension {
  return blockSeparatorField;
}
