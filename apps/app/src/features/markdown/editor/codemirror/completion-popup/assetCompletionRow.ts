import type { CompletionSection } from '@codemirror/autocomplete';
import { COMPLETION_ICONS } from './completionIcons';
import type { CompletionRowSpec } from './completionRow';
import { COMPLETION_SECTIONS } from './completionSections';
import type { WikiLinkAssetSuggestion } from '../wikilink/wikiLinkSuggestion';

/** One asset row for both triggers: image in the standard icon slot, PDF icon,
 * extension-free title and the existing breadcrumb. No PDF rendering work. */
export function assetCompletionRow(
  input: Pick<WikiLinkAssetSuggestion, 'assetKind' | 'title' | 'breadcrumb' | 'previewUrl'>
): { readonly row: CompletionRowSpec; readonly section: CompletionSection } {
  const isPdf = input.assetKind === 'pdf';
  return {
    row: {
      iconSvg: isPdf ? COMPLETION_ICONS.pdf : COMPLETION_ICONS.image,
      thumbnail: isPdf ? undefined : input.previewUrl,
      title: input.title,
      path: input.breadcrumb,
    },
    section: COMPLETION_SECTIONS.assets,
  };
}
