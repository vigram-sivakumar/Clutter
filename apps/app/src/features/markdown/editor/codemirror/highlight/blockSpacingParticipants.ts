import type { EditorState } from '@codemirror/state';
import { allowsEmbedBlockPresentation } from '../media-presentation/embedBlockPresentation';
import { embedAsWikiLinkPresentation } from '../wikilink/wikiLinkDecorations';

/**
 * The single opt-in registry for `blockSeparatorDecoration.ts`: which
 * syntax node names can sit *mid-line*, sharing a physical line with
 * other inline content, while still rendering as their own visual block
 * (`.cm-media-block`'s CSS block-in-inline split). `blockSeparatorDecoration.ts`
 * only ever handles *same-physical-line* spacing around a node in this
 * set — every *cross-line* boundary (including this node's own, when it
 * sits alone on its own line) belongs to `lineSeparatorDecoration.ts`'s
 * physical-line system instead. A future URL embed opts in by adding its
 * own node name here. In editable notes, mixed-line Embed source remains
 * inline text until separated; only read-only projections retain legacy
 * mixed-line block presentation.
 *
 * `FencedCode` is deliberately absent — it never shares a physical line
 * with other content (a fence marker line's content is always the whole
 * line), so it never needed this mechanism; it opts out of the line
 * system too, on its own terms — see `lineSeparatorDecoration.ts`'s doc
 * comment.
 */
const BLOCK_SPACING_PARTICIPANTS: ReadonlySet<string> = new Set(['Image', 'Embed']);

/** Only constructs actually presented as blocks participate in same-line spacing. */
export function isBlockSpacingParticipant(state: EditorState, node: { readonly name: string; readonly from: number; readonly to: number }): boolean {
  return BLOCK_SPACING_PARTICIPANTS.has(node.name) &&
    !(node.name === 'Embed' && (state.facet(embedAsWikiLinkPresentation) ||
      !allowsEmbedBlockPresentation(state, node)));
}
