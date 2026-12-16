import type { EditorState } from '@codemirror/state';
import { isStandaloneEmbed } from '../block-ownership/standaloneMediaSource';

/** Editable mixed-line embeds remain source; read-only views retain legacy
 * block presentation. Actual projection still requires resolver/source proof.
 * References independently choose embed-as-WikiLink instead of media. */
export function allowsEmbedBlockPresentation(state: EditorState, node: { readonly from: number; readonly to: number }): boolean {
  return state.readOnly || isStandaloneEmbed(state, node);
}
