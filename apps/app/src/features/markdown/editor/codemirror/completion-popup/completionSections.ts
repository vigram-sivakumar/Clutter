import type { CompletionSection } from '@codemirror/autocomplete';
import { buildCompletionSectionHeader } from './completionRow';

function section(name: string, rank: number): CompletionSection {
  return { name, rank, header: () => buildCompletionSectionHeader(name) };
}

/** One fixed section order for reference completion, independent of trigger or query. */
export const COMPLETION_SECTIONS = {
  notes: section('Notes', 0),
  dailyNotes: section('Daily notes', 1),
  folders: section('Folders', 2),
  assets: section('Assets', 3),
  tags: section('Tags', 0),
} as const;
