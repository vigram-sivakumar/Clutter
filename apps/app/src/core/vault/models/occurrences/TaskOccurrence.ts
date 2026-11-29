import type { Occurrence } from './Occurrence';

// A task extracted from a page.
//
// TaskOccurrence is the runtime representation of a Markdown task. It is
// independent of the parser implementation and carries only domain data.
//
// Positional identity: `startOffset`/`endOffset` (inherited from
// Occurrence, always populated by TaskExtractor for this occurrence kind)
// are the task's exact character range in the Markdown analysed at extraction,
// not a stable occurrence identity across edits. ADR-081: presentation/action
// rows carry the immutable originating body snapshot separately (SourcedTask
// in the Application layer). TaskOperations validates the original recognized
// occurrence and permits positional selection only for the same source or a
// proven unchanged initial opening. A stale row can relocate only a uniquely
// recognized matching task in both sources. Domain analysis remains free of
// session identity; no persistent task id is introduced.
export interface TaskOccurrence extends Occurrence {
  readonly text: string;
  readonly completed: boolean;

  // Inline @key:value occurrence metadata (see TaskExtractor). Only
  // currently-recognized keys get a field; an unrecognized key is left
  // untouched inside `text` instead.
  //
  // The task's explicit due date only — an inline `@YYYY-MM-DD` mention
  // (or legacy `@due:`) in its own line. Absent means "no due date": the
  // page a task lives in, including a Daily Note, never supplies one
  // (ADR-044).
  readonly dueDate?: string;
  // The optional `THH:MM` time of day carried by the same due-date token
  // (`@YYYY-MM-DDTHH:MM`, or legacy `@due:YYYY-MM-DDTHH:MM`) — see
  // TaskExtractor.splitDueDate. Never present without dueDate.
  readonly dueTime?: string;
  readonly completedAt?: string;

  // TODO: @priority, @repeat, @estimate, @reminder — add a field here (and
  // a case in TaskExtractor's recognized-key map) when each is supported.
}
