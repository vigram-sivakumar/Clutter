import { fencedCodeRanges, isInsideAnyRange } from './markdownCodeRanges';

import { scanTaskLine, type TaskLineMatch } from '../grammar/taskLineScanner';

// Preserve existing public imports while the grammar-only consumers use
// their canonical owner directly. No second recogniser or extraction path.
export {
  BARE_DATE_PATTERN,
  METADATA_TOKEN_PATTERN,
  RECOGNIZED_METADATA_KEYS,
  TASK_LINE_PATTERN,
  splitDueDate,
  type RecognizedMetadataKey,
} from '../grammar/taskLineScanner';

export interface ScannedTask extends TaskLineMatch {
  // The exact, unmodified source line this task was extracted from —
  // fulfils Occurrence.rawText's long-reserved "populate during analysis"
  // contract. TaskOperations (the mutation facade) checks it against the
  // text at startOffset/endOffset (the occurrence's positional identity,
  // below) before rewriting that line.
  readonly rawText: string;
  // The task line's exact character range within the original document
  // (the same `content` string passed to `extract()` — never a trimmed or
  // otherwise transformed copy), fulfilling Occurrence.startOffset/
  // endOffset's long-reserved "populate during analysis" contract.
  // `startOffset` is the index of the line's first character (including
  // leading indentation); `endOffset` is exclusive and excludes the
  // trailing newline. Computed positionally from the running per-line
  // offset `extract()` already tracks — this is what makes two
  // textually-identical task lines distinguishable: their `rawText` is
  // equal, but their offsets never are.
  readonly startOffset: number;
  readonly endOffset: number;
}

export class TaskExtractor {
  extract(content: string): readonly ScannedTask[] {
    const tasks: ScannedTask[] = [];
    const codeRanges = fencedCodeRanges(content);

    let offset = 0;
    for (const line of content.split('\n')) {
      if (!isInsideAnyRange(offset, codeRanges)) {
        const task = scanTaskLine(line);

        if (task) {
          tasks.push({ ...task, rawText: line, startOffset: offset, endOffset: offset + line.length });
        }
      }

      offset += line.length + 1;
    }

    return tasks;
  }
}
