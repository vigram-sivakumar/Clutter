import { visibleStructuralNodes } from '../visibleStructuralNodes';
import { syntaxTree } from '@codemirror/language';
import { EditorSelection, EditorState, Prec, type Extension, type Range } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type PluginValue,
  type ViewUpdate,
} from '@codemirror/view';

import { isTokenEngaged } from '../semantic-token/tokenEngagement';
import { isTaskMarkerChecked, taskMarkerOfListItem } from './taskEngagement';
import { TaskCheckboxWidget } from './TaskCheckboxWidget';
import { engagementPresentationChanged } from '../sourceMarkerPresentation';
import { refreshInlinePresentation } from '../highlight/refreshEditorPresentation';
import { overdueTaskPresentation, taskOverduePresentationEnabled } from './taskOverduePresentation';

/**
 * Visual rendering for `TaskMarker` — the missing presentation layer the
 * 2026-08-28 list reset deferred (`MarkdownEditor.tsx`'s own comment:
 * "task checklists... still unrendered"; `listMarkerDecoration.ts`'s own
 * `hasTaskChild` check deliberately excludes task items from its bullet-
 * glyph mechanism, unchanged by this file). The Task/TaskMarker editing
 * semantics (`enter/markdownEnterKeymap.ts`) and the click-toggle logic
 * (`taskCheckboxActivation.ts`) were already correct; this is purely the
 * missing visual half.
 *
 * **Why `Decoration.replace`+`WidgetType`+`atomicRanges`, not
 * `listMarkerDecoration.ts`'s glyph-paint trick** (`color: transparent`
 * + `::before`, used for bullet markers): that mechanism keeps the real
 * marker text in the DOM at its own width and paints a substitute glyph
 * over it — correct for a 1-character marker being re-skinned to another
 * 1-character glyph (`*` → `•`), but `TaskMarker` is always exactly 3
 * source characters (`[`, state char, `]`) collapsing to one visual
 * glyph (`☐`/`☑`); there is no established way to make a 3-character-wide
 * transparent run collapse to 1 visual column without introducing new,
 * unproven CSS. `Decoration.replace` exists precisely for a real
 * character-count-changing visual collapse — the same mechanism already
 * proven for WikiLink/Tag/Date's own at-rest widgets
 * (`inlineLivePreviewRegion.ts`/`wikiLinkLivePreview.ts`) — reused here,
 * not reinvented.
 *
 * **Reveal on engagement, the same query Tag/Date/WikiLink use.** Product
 * decision (reverses the earlier "no engaged/reveal state" one): the raw
 * source — `- [ ] ` / `1. [x] ` — shows only while the *selection touches the
 * marker itself* (`isTokenEngaged` over the marker + separator + `TaskMarker`
 * range, boundaries included), never merely because the caret is somewhere on
 * the line: with the caret in the item's text the checkbox stays a widget.
 * Engaged, this adds no widget, no concealment and no atomic range, only a
 * `cm-marker` mark so the revealed syntax is tinted like every other marker;
 * the caret then moves through the raw characters one at a time. No new
 * engagement mechanism: `isTokenEngaged` is the existing generic query (never
 * engaged in a read-only view, so note embeds keep their checkbox).
 *
 * **Also conceals the outer `ListMark` + its own separator**
 * (`- `/`* `/`+ `/`1. `) for a task item — not merely leaving it
 * undecorated, which is what `listMarkerDecoration.ts` already does today
 * (`hasTaskChild` → no decoration, but the dash/number is still real,
 * visible, unstyled text). Required visual contract: `"- [ ] Task"` must
 * render as `"☐ Task"`, never `"- ☐ Task"` — the checkbox stands in for
 * the marker position entirely. Applied uniformly to bullet *and* ordered
 * task items alike (`"1. [ ] Task"` → `"☐ Task"`, number included in the
 * concealed range): the only explicit example given (`- [ ] Task` →
 * `☐ Task`) establishes "the checkbox now does the marker's job," and a
 * different, partial rule for ordered task items (hide only the dash,
 * keep the number) would be *more* special-casing, not less — the
 * project's own standing instruction is the smallest general rule, not a
 * per-shape patch. This does **not** touch `listMarkerDecoration.ts`
 * itself, `orderedListRenumbering.ts`, or any numbering logic — the
 * source digits are untouched, only their *rendered* visibility changes,
 * exactly as concealing a heading's `#` doesn't change what heading level
 * it is.
 *
 * Uses `taskMarkerOfListItem` (`taskEngagement.ts`) — the exact same
 * structural walk `enter/markdownEnterKeymap.ts`'s Enter/Backspace
 * commands already use to find a `ListItem`'s `TaskMarker` — so this
 * decoration and that editing logic can never disagree about which nodes
 * count as a task's checkbox.
 */
function buildDecorations(view: EditorView): { decorations: DecorationSet; atomic: DecorationSet } {
  const ranges: Range<Decoration>[] = [];
  const atomicRanges: Range<Decoration>[] = [];

  for (const node of visibleStructuralNodes(view).ListItem) {
    const taskMarker = taskMarkerOfListItem(node, view.state);
    if (!taskMarker) {
      continue;
    }

    const marker = node.firstChild!; // ListMark — validated by taskMarkerOfListItem
    if (isTokenEngaged(view.state, { from: marker.from, to: taskMarker.to })) {
      // The selection touches the marker: show the raw `- [ ]` (see this file's doc comment).
      ranges.push(Decoration.mark({ class: 'cm-marker' }).range(marker.from, taskMarker.to));
      continue;
    }
    if (taskMarker.from > marker.to) {
      // Conceal the outer marker + its own separator (e.g. "- ",
      // "1. ") — never crosses into a nested-line construct since
      // `taskMarkerOfListItem` only ever returns a same-item, same-
      // physical-line TaskMarker.
      ranges.push(Decoration.replace({}).range(marker.from, taskMarker.from));
    }

    const raw = view.state.sliceDoc(taskMarker.from, taskMarker.to);
    const widget = new TaskCheckboxWidget(
      isTaskMarkerChecked(raw),
      overdueTaskPresentation(view.state, taskMarker) !== null
    );
    const checkboxRange = Decoration.replace({ widget }).range(taskMarker.from, taskMarker.to);
    ranges.push(checkboxRange);
    // One visible checkbox represents the entire concealed list/checkbox prefix.
    // Keep the two visual decorations for widget hit-testing, but never expose their seam as a selection boundary.
    atomicRanges.push(Decoration.mark({}).range(marker.from, taskMarker.to));
  }

  return { decorations: Decoration.set(ranges, true), atomic: Decoration.set(atomicRanges, true) };
}

/**
 * Mouse selection can land on the seam between the invisible ListMark and
 * the visible checkbox even when native atomic cursor movement skips it.
 * Normalize a range crossing a rendered prefix to its outer boundaries.
 * A caret, or a selection within intentionally revealed source, stays editable.
 */
const taskPrefixSelection = EditorState.transactionFilter.of((tr) => {
  if (tr.docChanged || !tr.selection) return tr;
  const state = tr.startState;
  let changed = false;
  const ranges = tr.selection.ranges.map((range) => {
    if (range.empty) return range;
    let { from, to } = range;
    const originalFrom = from;
    const originalTo = to;
    syntaxTree(state).iterate({
      from: Math.max(0, originalFrom - 1),
      to: Math.min(state.doc.length, originalTo + 1),
      enter(node) {
        if (node.name !== 'ListItem') return;
        const task = taskMarkerOfListItem(node.node, state);
        if (!task) return;
        const marker = node.node.firstChild!;
        const prefix = { from: marker.from, to: task.to };
        if (isTokenEngaged(state, prefix)) return;
        // Expand only when the selection crosses the rendered prefix.
        // Text-only selections and selections entirely inside raw syntax are untouched.
        if (originalFrom > prefix.from && originalFrom < prefix.to && originalTo >= prefix.to) {
          from = prefix.from;
        }
        if (originalTo > prefix.from && originalTo < prefix.to && originalFrom <= prefix.from) {
          to = prefix.to;
        }
      },
    });
    if (from === originalFrom && to === originalTo) return range;
    changed = true;
    return range.anchor <= range.head ? EditorSelection.range(from, to) : EditorSelection.range(to, from);
  });
  if (!changed) return tr;
  return [tr, { selection: EditorSelection.create(ranges, tr.selection.mainIndex), sequential: true }];
});

interface TaskCheckboxPlugin extends PluginValue {
  decorations: DecorationSet;
  atomic: DecorationSet;
}

/**
 * `Prec.high`, matching `wikiLinkLivePreview()`'s own reasoning:
 * self-contained regardless of registration order in `MarkdownEditor.tsx`,
 * and consistent with every other Prec.high decoration/keymap extension
 * in this codebase.
 */
export function taskCheckboxDecoration(): Extension {
  const plugin = ViewPlugin.fromClass<TaskCheckboxPlugin>(
    class implements TaskCheckboxPlugin {
      decorations: DecorationSet;
      atomic: DecorationSet;

      constructor(view: EditorView) {
        ({ decorations: this.decorations, atomic: this.atomic } = buildDecorations(view));
      }

      update(update: ViewUpdate) {
        if (
          engagementPresentationChanged(update) ||
          (update.state.facet(taskOverduePresentationEnabled) &&
            update.transactions.some((tr) => tr.effects.some((effect) => effect.is(refreshInlinePresentation))))
        ) {
          ({ decorations: this.decorations, atomic: this.atomic } = buildDecorations(update.view));
        }
      }
    },
    { decorations: (p) => p.decorations }
  );

  const atomic = EditorView.atomicRanges.of((view) => view.plugin(plugin)?.atomic ?? Decoration.none);

  return Prec.high([plugin, atomic, taskPrefixSelection]);
}
