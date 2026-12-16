import { ensureSyntaxTree } from '@codemirror/language';
import { invertedEffects } from '@codemirror/commands';
import { findEmbedAt } from './embedEngagement';
import type { EditorState, StateEffect } from '@codemirror/state';
import { DEFAULT_IMAGE_UI_STATE, setImageUiState, getImageUiState, embedCompletionPresentation, validEmbedCompletionPresentation } from '../image/imageUiState';
import { embedObjectSelectionField } from './embedObjectSelection';
import { selectInsertedEmbeds, type EmbedObjectRange } from './embedSelectionIntent';
import { inSemanticBlockMode } from '../semantic-block-selection/semanticBlockMode';
import { selectedSemanticBlocks } from '../semantic-block-selection/semanticBlockRanges';
import { isStandaloneEmbed } from '../block-ownership/standaloneMediaSource';
import { scanImage } from '../image/imageScanner';
import { scanEmbed } from '@core/vault/ingest/grammar/embedScanner';
import { getImagePresentation } from '../media-presentation/mediaPresentationUpdate';

/** One insertion policy for autocomplete and completed media producers. Only complete parsed media qualify;
 * literal syntax in code or other non-embed contexts must not acquire an invisible selection.
 * The state and ranges are post-change; the returned effects belong in the original transaction.
 */
export function insertedEmbedEffects(
  state: EditorState,
  from: number,
  to: number,
  matches: (raw: string) => boolean = () => true,
  select = true
): StateEffect<unknown>[] {
  const ranges: EmbedObjectRange[] = [];
  ensureSyntaxTree(state, to, 100)?.iterate({
    from, to,
    enter(node) {
      if ((node.name === 'Embed' || node.name === 'Image') && node.from >= from && node.to <= to && isStandaloneEmbed(state, node)) {
        const raw = state.sliceDoc(node.from, node.to);
        const complete = node.name === 'Image' ? !!scanImage(raw) : !!scanEmbed(raw, 0)?.path.trim();
        if (complete && matches(raw)) ranges.push({ from: node.from, to: node.to });
        return false;
      }
    },
  });
  if (!ranges.length) return [];
  return [
    ...ranges.map((range) => setImageUiState.of({ pos: range.from, to: range.to, state: { ...DEFAULT_IMAGE_UI_STATE, displayMode: getImagePresentation(state, range.to).mode } })),
    ...(select ? [selectInsertedEmbeds(ranges)] : []),
  ];
}

/** Keep progressive completion's existing source-edit/selection presentation in
 * the root CM6 history. Inversion reads the actual source and UI on the old
 * side of each transaction; ordinary edits/paste/media presentation do not
 * record this effect. No additional undo stack or document is maintained.
 */
export const embedCompletionHistory = invertedEffects.of(tr => {
  const effect = tr.effects.find(e => e.is(embedCompletionPresentation));
  if (!effect || !effect.is(embedCompletionPresentation) ||
      !validEmbedCompletionPresentation(tr.state, effect.value)) return [];
  const from = tr.changes.invertedDesc.mapPos(effect.value.from, -1);
  const node = findEmbedAt(tr.startState, from);
  if (!node || node.from !== from || !isStandaloneEmbed(tr.startState, node)) {
    return [embedCompletionPresentation.of({ from, to: from, mode: 'none' })];
  }
  const ui = getImageUiState(tr.startState, node.from, node.to);
  const selected = tr.startState.field(embedObjectSelectionField, false);
  const nativeSelected = inSemanticBlockMode(tr.startState) && selectedSemanticBlocks(tr.startState)?.some(unit =>
    unit.kind === 'Embed' && unit.from <= node.from && unit.to >= node.to);
  const mode = nativeSelected || (selected?.from === node.from && selected.to === node.to)
    ? 'selected' : ui.revealed ? 'revealed' : ui.pendingFirstLeave ? 'raw' : 'rest';
  return [embedCompletionPresentation.of({ from: node.from, to: node.to, mode, source: tr.startState.sliceDoc(node.from, node.to) })];
});
