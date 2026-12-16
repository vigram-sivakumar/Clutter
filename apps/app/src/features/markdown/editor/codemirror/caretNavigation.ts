import { completionStatus } from '@codemirror/autocomplete';
import { enclosingFold } from './fold/foldSemantics';
import { EditorSelection, Facet, Prec, type Line, type SelectionRange } from '@codemirror/state';
import { keymap, type Command, type EditorView } from '@codemirror/view';
import { concealedMediaSources } from './blockRangeSelection';
import { isStructuralSeparatorAt, sourceScopeAt } from './block-ownership/sourceBlockPartition';
import { isStandaloneEmbed } from './block-ownership/standaloneMediaSource';
import { embedObjectSelectionField } from './embed/embedObjectSelection';
import { inSemanticBlockMode } from './semantic-block-selection/semanticBlockMode';
import { isRenderedDivider } from './hr/horizontalRuleDecoration';

import { atVisualLineEdge, captureCaretHandoff, landCaretHandoff, type CaretDirection, type CaretHandoff } from './caretHandoff';
export type { CaretDirection } from './caretHandoff';
export type BlockNavigationPolicy =
  | { readonly kind: 'skip' }
  | { readonly kind: 'enter'; readonly enter: (view: EditorView, handoff: CaretHandoff) => boolean };
type NavigationQuery = (view: EditorView, line: Line, direction: CaretDirection, origin: number) => BlockNavigationPolicy | null;

/** Renderer-owned policy contributions. No registration means native CM6
 * movement. This facet owns neither selection nor source ranges. */
export const caretBlockNavigation = Facet.define<NavigationQuery>();

/** All media renderers already contribute their concealed-source admission
 * to the shared projection facet. Only a whole source line is skippable;
 * inline prose and explicitly revealed source retain native navigation. */
export const mediaCaretNavigation = caretBlockNavigation.of((view, line) =>
  concealedMediaSources(view.state, line.from, line.to).some(source =>
    source.from >= line.from && source.to <= line.to && isStandaloneEmbed(view.state, source))
    ? { kind: 'skip' } : null);

/** Standalone fenced code is a skippable navigation destination, not
 * an atomic text editor. Use the same source partition as block selection.
 * A caret already inside this exact fence retains native CM6 movement
 * (including its opening/closing lines and blank code lines).
 * Unsupported or incomplete partitions retain native navigation.
 */
function skipsFenceAt(view: EditorView, line: Line, origin: number): boolean {
  const target = sourceScopeAt(view.state, line.from)?.range;
  return target?.kind === 'FencedCode' && (origin < target.from || origin > target.to);
}

export const fencedCodeCaretNavigation = caretBlockNavigation.of((view, line, _direction, origin) =>
  skipsFenceAt(view, line, origin) ? { kind: 'skip' } : null);

/** Skip a rendered divider, not the raw line currently being edited.
 * The canonical scope also distinguishes nested independent rules from
 * a list marker's own line and from genuine Setext headings. */
export const dividerCaretNavigation = caretBlockNavigation.of((view, line) => {
  const block = sourceScopeAt(view.state, line.from)?.range;
  return block && block.from === line.from && block.to === line.to &&
    isRenderedDivider(view.state, block.kind, block.from) ? { kind: 'skip' } : null;
});

function policyAt(view: EditorView, line: Line, direction: CaretDirection, origin: number): BlockNavigationPolicy | null {
  // Source-only separators have no caret destination. This applies
  // to the same directional walk for both the root and nested cells.
  // Leading/trailing or extra intentional blanks retain native entry.
  if (isStructuralSeparatorAt(view.state, line.from)) return { kind: 'skip' };
  for (const query of view.state.facet(caretBlockNavigation)) {
    const policy = query(view, line, direction, origin);
    if (policy) return policy;
  }
  return null;
}

/** Use the existing CM6 vertical motion implementation with a larger
 * distance across skipped visual blocks, preserving its goal column.
 * The physical line is a guard against overshooting a short or
 * unmeasured destination. The fallback never enters hidden media. */
function verticalLanding(view: EditorView, line: Line, forward: boolean) {
  const main = view.state.selection.main;
  const origin = view.lineBlockAt(main.head);
  const destination = view.lineBlockAt(line.from);
  const caret = view.coordsAtPos(main.head);
  const height = view.defaultLineHeight;
  const sourceY = caret ? (caret.top + caret.bottom) / 2 - view.documentTop : origin.top + height / 2;
  const targetY = forward ? destination.top + height / 2 : destination.bottom - height / 2;
  const moved = view.moveVertically(main, forward, Math.max(height, Math.abs(targetY - sourceY)));
  if (moved.head >= line.from && moved.head <= line.to) return moved;
  const column = main.head - view.state.doc.lineAt(main.head).from;
  return EditorSelection.cursor(line.from + Math.min(column, line.length), 0, undefined, moved.goalColumn);
}

/** One directional boundary walk for both the root caret and an explicit
 * exit from a nested editor. A table's parked root caret is not its
 * navigation origin. Its controller supplies the actual source boundary
 * and transfers focus only when the walker finds an editable destination.
 */
function navigateBoundary(view: EditorView, origin: number, direction: CaretDirection,
  leaveToText?: (selection: SelectionRange) => void, handoff?: CaretHandoff): boolean {
  const state = view.state;
  const forward = direction === 'right' || direction === 'down';
  const vertical = direction === 'up' || direction === 'down';
  const step = forward ? 1 : -1;
  const line = state.doc.lineAt(origin);
  // An explicit block exit has already crossed the source boundary. It
  // must never fall back to ordinary root motion from a parked caret.
  let skipped = !!leaveToText || policyAt(view, line, direction, origin)?.kind === 'skip';
  if (!skipped && !vertical && origin !== (forward ? line.to : line.from)) return false;
  for (let n = line.number + step; n >= 1 && n <= state.doc.lines; n += step) {
    const next = state.doc.line(n);
    // A hidden physical line cannot contribute a table entry, media,
    // fence or divider policy. When this walk has not claimed a
    // boundary, native fold-aware candidate motion retains the goal
    // column, bidi behaviour and exact visible fold-edge stops.
    if (enclosingFold(state, next.from) ||
        (skipped && enclosingFold(state, forward ? next.from : next.to))) {
      if (!skipped) {
        // Backward motion reaches a collapsed fence's hidden last
        // physical row before its visible opening. Recognise that
        // exact same fence policy, not any hidden widget's entry
        // policy. A hidden heading section still delegates to native
        // fold-aware movement unless another boundary was claimed.
        if (!skipsFenceAt(view, next, origin) ||
            (vertical && !atVisualLineEdge(view, direction, line))) return false;
        skipped = true;
      }
      continue;
    }
    const policy = policyAt(view, next, direction, origin);
    if (policy?.kind === 'skip') {
      // Do not jump out of the middle of a wrapped editable line.
      if (!skipped && vertical && !atVisualLineEdge(view, direction, line)) return false;
      skipped = true;
      continue;
    }
    if (policy?.kind === 'enter') {
      if (!skipped && vertical && !atVisualLineEdge(view, direction, line)) return false;
      return policy.enter(view, handoff ?? captureCaretHandoff(view, direction)) || skipped;
    }
    if (!skipped) return false; // native text and engaged fence navigation
    // A nested exit carries its own goal, not the root's parked caret.
    const selection = leaveToText && handoff
      ? landCaretHandoff(view, next, handoff, forward ? next.from : next.to)
      : vertical && !leaveToText
        ? verticalLanding(view, next, forward)
        : EditorSelection.cursor(forward ? next.from : next.to);
    if (enclosingFold(state, selection.head)) continue;
    if (leaveToText) leaveToText(selection);
    else view.dispatch({ selection: EditorSelection.create([selection]), scrollIntoView: true, userEvent: 'select.keyboard' });
    return true;
  }
  // If a skipped run reaches an edge, leave the existing owner and
  // caret intact rather than entering hidden source or inventing a line.
  return skipped;
}

/** Called only by a live nested editor at an actual outer block edge.
 * Its owner decides how to close the nested editor and focus root text.
 * The shared walker decides which source position/other table is eligible.
 */
export function navigateCaretFromBlock(view: EditorView, block: { from: number; to: number },
  direction: CaretDirection, leaveToText: (selection: SelectionRange) => void, handoff?: CaretHandoff): boolean {
  if (view.state.readOnly || view.composing) return true;
  const forward = direction === 'right' || direction === 'down';
  return navigateBoundary(view, forward ? block.to : block.from, direction, leaveToText, handoff);
}

export function navigateCaret(direction: CaretDirection): Command {
  return view => {
    const state = view.state;
    const main = state.selection.main;
    if (state.readOnly || view.composing || completionStatus(state) === 'active' ||
        inSemanticBlockMode(state) || state.field(embedObjectSelectionField, false) ||
        state.selection.ranges.length !== 1 || !main.empty) return false;
    return navigateBoundary(view, main.head, direction);
  };
}

/** One ordinary caret arrow owner. Semantic block navigation and explicit
 * object commands are independent, and native movement remains the default. */
export const caretNavigation = Prec.highest(keymap.of([
  { key: 'ArrowLeft', run: navigateCaret('left') },
  { key: 'ArrowRight', run: navigateCaret('right') },
  { key: 'ArrowUp', run: navigateCaret('up') },
  { key: 'ArrowDown', run: navigateCaret('down') },
]));
