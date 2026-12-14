import { syntaxTree } from '@codemirror/language';
import { structuralMarkerPresentationChanged } from '../sourceMarkerPresentation';
import { RangeSetBuilder, type EditorState, type Extension, type Line } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type PluginValue,
  type ViewUpdate,
} from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';

import { getLeadingWhitespaceWidthPx } from '../../../../../design-system/markdownIndent';
import { isPendingBreak, pendingBreakLineNumber } from '../enter/hardBreakEditingContext';
import { taskMarkerOfListItem } from '../task/taskEngagement';
import { firstNonWhitespaceOffset, lineOwnsListIndent } from './listLineOwnership';
import { blockIndexAt, semanticBlocks } from '../blockOwnership/sourceBlockPartition';
import {
  classifyMarkerNode,
  isListItemNode,
  listItemMarker,
  separatorRangeAfter,
} from '../blockOwnership/listMarkerSource';
import {
  getFixedListMarkerWidthPx,
  getOrderedMarkerFootprintPx,
  getTaskMarkerFootprintPx,
} from './listMarkerWidth';

/**
 * Hanging indent for list items — the wrapped-line counterpart to
 * `listMarkerDecoration.ts`'s marker rendering, modeled directly on
 * `blockquoteLineDecoration.ts`'s own line-ownership algorithm (per-line
 * probe at the first non-whitespace character, walk to the nearest owning
 * ancestor). Purely presentational: adds a `Decoration.line` class with a
 * per-line custom property, never touches `state.doc`, never depends on
 * selection/engagement.
 *
 * **Root cause this fixes**: a `Decoration.mark`'s box only affects
 * layout on the physical line it's actually on — it contributes nothing
 * to a browser-soft-wrapped continuation row of that same `.cm-line`.
 * `listMarkerDecoration.ts` only ever wraps the marker+separator
 * characters in an inline mark, so without this file, a wrapped list-item
 * row falls back to the line's own left edge instead of the content
 * column. `blockquoteLineDecoration.ts` already solves the identical
 * problem for blockquote via `padding-left`/negative `text-indent` on a
 * `Decoration.line` class; this is the list-side equivalent, reinstating
 * what `listLineDecoration.ts` did before it was deleted 2026-08-28
 * alongside the old widget-based marker architecture (git history:
 * `84ae8dbb`) and never given back a replacement once marker rendering
 * was rebuilt (`b485cb3e` onward) on today's real-text `Decoration.mark`
 * architecture.
 *
 * **Why this needs per-item pixel geometry, not a depth multiplier**
 * (unlike blockquote's `--quote-depth * var(--md-marker-width)`):
 * blockquote's formula is exact because a quote marker's box is
 * CSS-forced to a *constant* width regardless of nesting depth, so N
 * levels really is N copies of one fixed box. A list item's own marker
 * is not always that fixed — bullets and task checkboxes are (`--md-marker-width`),
 * but ordered markers grow past that floor for 2+ digit numbers, and by
 * an amount that isn't predictable from digit count alone (see
 * `listMarkerWidth.ts`'s own doc comment for the live measurement that
 * ruled out a `ch`-based formula). So this file computes one real pixel
 * value per governing list item — leading-whitespace width plus that
 * item's own marker footprint — rather than a structural depth count.
 *
 * **Why nesting needs no summing, unlike blockquote's own depth walk**:
 * nested `>>` quote markers physically repeat on the *same* line
 * (`">> nested"`), so blockquote must sum every ancestor level's own
 * marker box. Nested list markers never repeat this way — a nested
 * item's own marker appears once, on its own line, preceded by literal
 * source indentation (leading spaces/tabs) that
 * `leadingIndentDecoration.ts` already renders independently, per
 * character, with no awareness of this file. So the indent this file
 * reserves for *any* physical line is always exactly one thing: the
 * *nearest* owning `ListItem`'s own leading-whitespace width plus its own
 * marker footprint — never a sum across ancestors, and never a second,
 * competing rendering of the leading whitespace itself (this file adds
 * no decoration over the leading-whitespace character range; it only
 * reads that line's raw text to size the reserved gutter).
 *
 * **Why every physical line belonging to an item — not just the item's
 * own marker line — reuses that *same* one number**: the value is always
 * derived from the owning item's own marker line (`state.doc.lineAt(marker.from)`),
 * never from the *currently probed* physical line's own leading
 * whitespace. This is deliberate, and matches the original
 * `listLineDecoration.ts`'s own stated purpose ("full physical-line
 * coverage... fixes lazy continuation, second paragraphs... being
 * skipped when they weren't the ListItem's own starting line," commit
 * `655dfb86`): a lazy-continuation or blank-separated second-paragraph
 * line legitimately has less (or no) leading whitespace of its own in
 * `state.doc`, yet must still align to the *item's* content column, not
 * to whatever whitespace happens to precede it on its own line.
 */

function nearestListItem(state: EditorState, probePos: number): SyntaxNode | null {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(probePos, 1);
  for (; node; node = node.parent) {
    if (isListItemNode(node.name)) {
      return node;
    }
  }
  return null;
}

/**
 * The real, unconcealed separator run between a `TaskMarker`'s own `]`
 * and the item's real content — deliberately **not** a reuse of
 * `listMarkerDecoration.ts`'s `separatorRangeAfter` (which bounds the gap
 * against `marker.nextSibling.from`). Confirmed directly against the
 * installed parser (`@lezer/markdown` + this codebase's own `TaskList`
 * extension) that `TaskMarker` has **no sibling at all** within its
 * `Task` node — `"- [ ]   task item"` parses as `Task[TaskMarker]` only,
 * the remaining `"   task item"` is not a tree node here. Reusing
 * `separatorRangeAfter` against a marker with no sibling silently falls
 * into its `marker.nextSibling ? ... : from + 1` fallback, which
 * always reports exactly one character of gap — correct only for the
 * single-space case, quietly wrong (under-measuring) for the multi-space
 * one. This walks the raw characters directly instead, bounded only by
 * the physical line's own end (mirroring how `leadingIndentDecoration.ts`
 * already treats raw whitespace runs — counted from `state.doc`, not
 * inferred from tree structure).
 */
function taskSeparatorRangeAfter(
  state: EditorState,
  taskMarker: SyntaxNode
): { from: number; to: number } | null {
  const from = taskMarker.to;
  const lineEnd = state.doc.lineAt(from).to;

  let to = from;
  while (to < lineEnd && /[ \t]/.test(state.sliceDoc(to, to + 1))) {
    to++;
  }

  return to > from ? { from, to } : null;
}

/**
 * The owning item's own hanging-indent pixel value, or `0` if this item's
 * marker isn't actually renderable yet (a bare marker with no real
 * separator — the same gate `listMarkerDecoration.ts`'s own
 * `getListMarkRange` uses, so an item with nothing reserved for it yet
 * gets nothing reserved here either).
 *
 * Task items are handled uniformly with bullet/ordered ones, not
 * excluded the way `listMarkerDecoration.ts`'s own `getListMarkRange` is:
 * `taskCheckboxDecoration.ts` conceals the marker + its own separator +
 * `[ ]` run (own doc comment: "`1. [ ] Task` -> `☐ Task`, number included
 * in the concealed range") and replaces it with one fixed-width checkbox
 * widget — so a task item's *own* footprint is always
 * `getTaskMarkerFootprintPx()`, regardless of the hidden marker kind.
 * The shared geometry owner accounts for the retained source separator and
 * its compensated CSS gap without measuring DOM margins.
 */
function ownListItemIndentPx(
  view: EditorView,
  item: SyntaxNode,
  state: EditorState
): number {
  const marker = listItemMarker(item);
  if (!marker) {
    return 0;
  }

  const kind = classifyMarkerNode(marker, state);
  if (!kind) {
    return 0;
  }

  const separator = separatorRangeAfter(state, marker);
  if (!separator) {
    return 0;
  }

  const markerLine = state.doc.lineAt(marker.from);
  const leadingPx = getLeadingWhitespaceWidthPx(markerLine.text);

  const taskMarker = taskMarkerOfListItem(item, state);
  if (taskMarker) {
    // The real, unconcealed separator between TaskMarker's own "]" and
    // the item's real content (`taskCheckboxDecoration.ts` conceals only
    // up to `taskMarker.to`, never past it). Absent (e.g. no space typed
    // yet after "]") means nothing extra to reserve. See
    // `taskSeparatorRangeAfter`'s own doc comment for why this can't
    // reuse `separatorRangeAfter` as-is.
    const taskSeparator = taskSeparatorRangeAfter(state, taskMarker);
    const separatorText = taskSeparator
      ? state.sliceDoc(taskSeparator.from, taskSeparator.to)
      : '';
    return leadingPx + getTaskMarkerFootprintPx(view, separatorText);
  }

  const markerText = state.sliceDoc(marker.from, separator.to);
  const markerFootprintPx =
    kind === 'ordered'
      ? getOrderedMarkerFootprintPx(view, markerText)
      : getFixedListMarkerWidthPx();

  return leadingPx + markerFootprintPx;
}

/**
 * `consumedPx` is set only on a later document line of an item (never its marker line): the width of that line's
 * own leading whitespace. Those spaces are drawn as real indent tokens on top of the reserved gutter, so the first
 * row's negative `text-indent` must cancel exactly them (not the whole gutter) for its text to start at the item's
 * content column, where wrapped rows start.
 */
function listLineMark(indentPx: number, consumedPx?: number): Decoration {
  const style =
    consumedPx === undefined
      ? `--list-indent-px: ${indentPx}px`
      : `--list-indent-px: ${indentPx}px; --list-line-consumed-px: ${consumedPx}px`;
  return Decoration.line({ attributes: { class: 'cm-list-line', style } });
}

/**
 * The width of a continuation line's whole leading whitespace, or undefined for the marker line itself. Every one of
 * those spaces is drawn as an indent token, so the first row's text-indent must cancel all of them for its text to
 * start at the item's content column, where the wrapped rows start. Capping it at the marker column left any extra
 * indentation (Tab writes four spaces, a bullet marker column is two) visible as a first-row-only offset.
 */
function continuationConsumedPx(state: EditorState, item: SyntaxNode, line: Line): number | undefined {
  const marker = listItemMarker(item);
  if (!marker) {
    return undefined;
  }
  const markerLine = state.doc.lineAt(marker.from);
  if (line.from === markerLine.from) {
    return undefined;
  }
  return getLeadingWhitespaceWidthPx(line.text);
}

/** Ordinary prose uses the same line-level gutter as list text, but
 * reserves only its own leading source whitespace. List-owned text,
 * protected constructs and unknown partitions keep their existing layout. */
function buildListLineDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const seenLines = new Set<number>();
  let units: ReturnType<typeof semanticBlocks> | undefined;

  for (const { from, to } of view.visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = view.state.doc.lineAt(pos);
      if (!seenLines.has(line.from)) {
        seenLines.add(line.from);

        const probePos = line.from + firstNonWhitespaceOffset(line.text);
        let item = nearestListItem(view.state, probePos);
        if (!item && line.number > 1) {
          // Right after Shift+Enter the new line is empty, so the parser has already ended the item at the
          // backslash; it still belongs to the item above (the break is hidden, the caret is on this line).
          const prev = view.state.doc.line(line.number - 1);
          if (isPendingBreak(view.state, prev.from, prev.to)) {
            item = nearestListItem(view.state, prev.from + firstNonWhitespaceOffset(prev.text));
          }
        }
        if (item && lineOwnsListIndent(view.state, item, line)) {
          const indentPx = ownListItemIndentPx(view, item, view.state);
          if (indentPx > 0) {
            builder.add(line.from, line.from, listLineMark(indentPx, continuationConsumedPx(view.state, item, line)));
          }
        } else if (line.text.trim() && probePos > line.from) {
          // Use the canonical physical prose unit, not raw lazy list
          // ancestry. The existing whitespace widgets still represent
          // each source character; pull their width back on the first
          // row and reserve it for all wrapped rows.
          if (units === undefined) units = semanticBlocks(view.state);
          if (units?.[blockIndexAt(units, line.from)]?.kind === 'Paragraph') {
            const indentPx = getLeadingWhitespaceWidthPx(line.text);
            builder.add(line.from, line.from, Decoration.line({
              attributes: {
                class: 'cm-paragraph-indent-line',
                style: `--paragraph-indent-px: ${indentPx}px`,
              },
            }));
          }
        }
      }

      pos = line.to + 1;
    }
  }

  return builder.finish();
}

interface ListLineDecorationPlugin extends PluginValue {
  decorations: DecorationSet;
}

export function listLineDecoration(): Extension {
  return ViewPlugin.fromClass<ListLineDecorationPlugin>(
    class implements ListLineDecorationPlugin {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildListLineDecorations(view);
      }

      update(update: ViewUpdate) {
        // The line after a pending hard break is decorated only while the caret is on it.
        const pendingChanged =
          update.selectionSet && pendingBreakLineNumber(update.startState) !== pendingBreakLineNumber(update.state);
        // The parser can publish a newer tree without a document edit (for example,
        // after background parsing). The gutter is derived from that tree too.
        if (structuralMarkerPresentationChanged(update) || pendingChanged) {
          this.decorations = buildListLineDecorations(update.view);
        }
      }
    },
    {
      decorations: (p) => p.decorations,
    }
  );
}
