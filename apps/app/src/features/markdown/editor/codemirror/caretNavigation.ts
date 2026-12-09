import { completionStatus } from '@codemirror/autocomplete';
import { foldedRanges } from '@codemirror/language';
import { EditorSelection, Facet, Prec, type Line } from '@codemirror/state';
import { keymap, type Command, type EditorView } from '@codemirror/view';
import { concealedMediaSources } from './blockRangeSelection';
import { isStandaloneEmbed } from './embed/embedBlockBoundaries';
import { embedObjectSelectionField } from './embed/embedObjectSelection';
import { inSemanticBlockMode } from './semanticBlockSelection/semanticBlockMode';

export type CaretDirection = 'left' | 'right' | 'up' | 'down';
export type BlockNavigationPolicy =
  | { readonly kind: 'skip' }
  | { readonly kind: 'enter'; readonly enter: (view: EditorView) => boolean };
type NavigationQuery = (view: EditorView, line: Line, direction: CaretDirection) => BlockNavigationPolicy | null;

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

function policyAt(view: EditorView, line: Line, direction: CaretDirection): BlockNavigationPolicy | null {
  for (const query of view.state.facet(caretBlockNavigation)) {
    const policy = query(view, line, direction);
    if (policy) return policy;
  }
  return null;
}

function isInsideFold(view: EditorView, pos: number): boolean {
  let hidden = false;
  foldedRanges(view.state).between(pos, pos, (from, to) => { if (from < pos && pos < to) hidden = true; });
  return hidden;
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

export function navigateCaret(direction: CaretDirection): Command {
  return view => {
    const state = view.state;
    const main = state.selection.main;
    if (state.readOnly || view.composing || completionStatus(state) === 'active' ||
        inSemanticBlockMode(state) || state.field(embedObjectSelectionField, false) ||
        state.selection.ranges.length !== 1 || !main.empty) return false;

    const forward = direction === 'right' || direction === 'down';
    const vertical = direction === 'up' || direction === 'down';
    const step = forward ? 1 : -1;
    const line = state.doc.lineAt(main.head);
    const originSkipped = policyAt(view, line, direction)?.kind === 'skip';
    if (!originSkipped && !vertical && main.head !== (forward ? line.to : line.from)) return false;
    let skipped = originSkipped;
    for (let n = line.number + step; n >= 1 && n <= state.doc.lines; n += step) {
      const next = state.doc.line(n);
      // A hidden line reached after a media run is not an editable
      // destination, and must not activate a nested editor in a fold.
      if (skipped && isInsideFold(view, forward ? next.from : next.to)) continue;
      const policy = policyAt(view, next, direction);
      if (policy?.kind === 'skip') {
        // Don't jump out of the middle of a wrapped editable line. CM6
        // owns movement within that line, including the visual column.
        if (!skipped && vertical && view.lineWrapping &&
            view.moveToLineBoundary(main, forward, true).head !== (forward ? line.to : line.from)) return false;
        skipped = true;
        continue;
      }
      if (policy?.kind === 'enter') return policy.enter(view) || skipped;
      if (!skipped) return false; // native text/fence navigation
      const selection = vertical
        ? verticalLanding(view, next, forward)
        : EditorSelection.cursor(forward ? next.from : next.to);
      // Never place a programmatic caret inside a protected fold.
      if (isInsideFold(view, selection.head)) continue;
      view.dispatch({ selection, scrollIntoView: true, userEvent: 'select.keyboard' });
      return true;
    }
    // A run ending at BOF/EOF must not create a line or park on a widget.
    return skipped;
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
