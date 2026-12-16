import { syntaxTree } from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type PluginValue,
  type ViewUpdate,
} from '@codemirror/view';

import type { TokenNodePredicate } from '../semantic-token/tokenEngagement';
import { isMarkEngaged, type MarkRange, type MarkRangeSelector, type MarkEngagementMode } from './liveMarkEngagement';
import { liveMarkSelectionSnap } from './liveMarkSelectionSnap';
import { engagementPresentationChanged } from '../sourceMarkerPresentation';

/**
 * Shared "ordinary Live-Preview mark" hide-on-rest mechanism, generalized
 * from the heading- and emphasis-specific decorations that each
 * independently (and incorrectly) hid markers via CSS `display: none` on
 * an ordinary `Decoration.mark`. That approach leaves a real, live text
 * node in the DOM with a collapsed `(0,0,0,0)` layout rect — confirmed
 * directly (not assumed) by mounting the production `MarkdownEditor` in a
 * real browser and inspecting `getBoundingClientRect()` on the hidden
 * spans. A `display:none` text node still participates in the browser's
 * native hit-testing and word-selection model even though it renders
 * nothing, which produces exactly the two symptoms this mechanism fixes:
 * a click landing at an ambiguous pixel near the hidden/visible boundary
 * can resolve to either side of the hidden run (cursor lands before the
 * marker instead of inside the revealed text), and double-click word
 * selection walks the real DOM text and sweeps the hidden marker text
 * into the selection along with the word.
 *
 * The fix, per the already-decided direction in
 * docs/decisions/editor-decision-log.md's "Verified against installed
 * APIs" section ("ordinary Live-Preview-hidden inline marks ... Both use
 * `Decoration.replace`/`WidgetType`; only tokens additionally register in
 * `atomicRanges`"): collapse the marker range with `Decoration.replace({})`
 * — no widget, nothing rendered, and critically no DOM text node left
 * behind for the browser to hit-test against — rather than styling it
 * invisible. Deliberately **not** registered in `EditorView.atomicRanges`:
 * that's reserved for at-rest semantic tokens (`semantic-token/tokenDecorations.ts`),
 * where atomic whole-range deletion is the desired behavior; an ordinary
 * hidden formatting marker must stay individually deletable, matching the
 * same validated distinction that document already draws.
 *
 * Engagement (whether a construct's markers should currently render) is
 * the exact same selection-containment query every semantic inline
 * construct already uses (`isTokenEngaged`, `semantic-token/tokenEngagement.ts`)
 * — node granularity, not `.cm-activeLine` line granularity. A single
 * line can hold more than one marked-up span (`*a* and *b*`), so only the
 * one the selection is actually in or adjacent to should reveal.
 *
 * `getMarkRanges` supplies the one per-construct fact this mechanism
 * doesn't know: which character ranges within an unengaged construct
 * node count as "marker" and should collapse. Everything else — the
 * engagement query, the tree walk, sorting collapsed ranges into a valid
 * `DecorationSet` even when constructs nest (`***bold italic***`, where a
 * `StrongEmphasis`'s own marks sit strictly inside its enclosing
 * `Emphasis`'s range, visited out of left-to-right order by `iterate`) —
 * is shared.
 *
 * A range may optionally carry its own `widget`, rendering it in place of
 * the collapsed-to-nothing default (`Decoration.replace({})`) — e.g. a
 * resting bullet glyph standing in for a hidden `-`/`*`/`+` (see
 * `listMarkerDecoration.ts`/`ListBulletWidget.ts`). Every other construct
 * routed through this mechanism (heading, emphasis, blockquote, …) simply
 * never sets it, and keeps collapsing to nothing exactly as before.
 */
function buildDecorations(
  view: EditorView,
  isConstructNode: TokenNodePredicate,
  getMarkRanges: MarkRangeSelector,
  engagementMode: MarkEngagementMode,
  markerClass: string | undefined
): DecorationSet {
  const collapsed: MarkRange[] = [];
  // Engaged counterpart to `collapsed` — only populated when a
  // `markerClass` is supplied (see `liveMarkDecoration`'s own doc comment
  // addition below). Kept as a separate array, merged into the same
  // `Decoration.set` call as `collapsed`, rather than emitting a second
  // decoration source: both are the same shared "which ranges within an
  // unengaged/engaged construct are marker punctuation" fact
  // `getMarkRanges` already supplies, just rendered two different ways
  // depending on engagement.
  const revealed: MarkRange[] = [];

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter: (node) => {
        if (!isConstructNode(node.name)) {
          return;
        }

        for (const mark of getMarkRanges(node, view.state)) {
          if (
            isMarkEngaged(view.state, node, getMarkRanges, engagementMode, mark)
          ) {
            if (markerClass) {
              revealed.push(mark);
            }
            continue;
          }

          collapsed.push(mark);
        }
      },
    });
  }

  // Sorted once via Decoration.set(_, true) rather than inserted in tree
  // visitation order via RangeSetBuilder: a nested construct's outer marks
  // are visited before its inner construct's own (earlier-positioned)
  // marks, which RangeSetBuilder's strictly-ascending insertion rejects.
  const ranges = [
    ...collapsed.map(({ from, to, widget }) =>
      (widget ? Decoration.replace({ widget }) : Decoration.replace({})).range(
        from,
        to
      )
    ),
    ...revealed.map(({ from, to }) =>
      Decoration.mark({ class: `cm-marker ${markerClass}` }).range(from, to)
    ),
  ];
  return Decoration.set(ranges, true);
}

interface LiveMarkPlugin extends PluginValue {
  decorations: DecorationSet;
}

/**
 * `markerClass` (marker-color unification): when supplied, an *engaged*
 * marker range (one `getMarkRanges` returns but `isMarkEngaged` says is
 * currently revealed, not collapsed) is painted `Decoration.mark({class:
 * 'cm-marker <markerClass>'})` instead of receiving no decoration at all —
 * the same `cm-marker` → `--foreground-tertiary` contract every inline
 * marker-hiding participant already uses
 * (`inlineLivePreviewParticipants.ts`'s `revealedMarkerRanges`), just
 * reached from this file's own block/line-scoped mechanism instead. Omitted
 * (`undefined`), a construct's engaged markers render exactly as before
 * this parameter existed: plain, undecorated document text. This is a
 * shared-mechanism change, not heading-specific — any future construct
 * routed through `liveMarkDecoration` gets engaged marker coloring for
 * free by simply passing this argument, the same "one entry, no per-
 * construct plumbing" property `MARKER_CONSTRUCTS` already has.
 */
export function liveMarkDecoration(
  isConstructNode: TokenNodePredicate,
  getMarkRanges: MarkRangeSelector,
  engagementMode: MarkEngagementMode = 'node-range',
  markerClass?: string,
  customEngagementChanged?: (update: ViewUpdate) => boolean
): Extension {
  const decorations = ViewPlugin.fromClass<LiveMarkPlugin>(
    class implements LiveMarkPlugin {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildDecorations(
          view,
          isConstructNode,
          getMarkRanges,
          engagementMode,
          markerClass
        );
      }

      update(update: ViewUpdate) {
        if (
          engagementPresentationChanged(update, engagementMode === 'physical-line' ? 'physical-line' : 'range') ||
          // Custom predicates must declare additional dependencies, or
          // conservatively retain their previous selection invalidation.
          (typeof engagementMode === 'function' &&
            (customEngagementChanged ? customEngagementChanged(update) : update.selectionSet))
        ) {
          this.decorations = buildDecorations(
            update.view,
            isConstructNode,
            getMarkRanges,
            engagementMode,
            markerClass
          );
        }
      }
    },
    {
      decorations: (p) => p.decorations,
    }
  );

  // Every construct routed through this shared mechanism gets the click
  // boundary fix (liveMarkSelectionSnap.ts) for free, from the exact same
  // (isConstructNode, getMarkRanges, engagementMode) it already supplies
  // for hiding the markers in the first place — no construct-specific
  // wiring anywhere.
  return [
    decorations,
    liveMarkSelectionSnap(isConstructNode, getMarkRanges, engagementMode),
  ];
}
