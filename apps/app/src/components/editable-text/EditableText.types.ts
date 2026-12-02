export interface EditableTextProps {
  /**
   * Current committed value.
   */
  value: string;

  /**
   * Placeholder shown when the value is empty.
   */
  placeholder?: string;

  /**
   * Extra class name(s) appended to the root element, alongside the base
   * `editable-text` class (and `editable-text--shake` while rejecting a
   * submit). EditableText itself stays wrap-capable by default; a
   * consumer that instead wants the single-line, truncate-at-rest
   * behavior (e.g. a sidebar row title) opts in explicitly via
   * `className="editable-text--nowrap"` rather than that being the
   * component's own default — see EditableText.css.
   */
  className?: string;

  /**
   * Prevents the component from entering edit mode.
   */
  isDisabled?: boolean;

  /**
   * Focuses the element as soon as it mounts, for a row that renders
   * already in edit mode (e.g. a newly created, not-yet-named item) rather
   * than one the user clicks into.
   */
  autoFocus?: boolean;

  /**
   * Called when the current draft is committed to a new value.
   *
   * Only Enter, an opted-in forward Tab submit, or a blur with changed text trigger this — Escape never
   * does, regardless of what was typed (see onEditingEnd).
   *
   * Returning `false` explicitly rejects the value as invalid — the
   * smallest possible way to represent "invalid" without a second,
   * parallel validation system: reuses this same commit call rather than
   * adding a separate `validate()` prop. Any other return value (`true`,
   * `undefined`/no return — every existing consumer's shape, unaffected)
   * is treated as accepted, exactly as before. On rejection:
   * - An Enter/submit attempt keeps the session open — the typed (still
   *   invalid) text is left as-is, the field is refocused with the caret
   *   at the end (no selection), and a brief shake plays. None of
   *   onFlush/onEditingEnd/onSubmit fire — this is not a session end.
   * - An ordinary blur (focus genuinely moved away) while still invalid
   *   instead reverts to `value` and ends the session, via onCancel/
   *   onEditingEnd — the same outcome as Escape, since the session can't
   *   be forced to stay open once focus has left.
   *
   * No error message/tooltip is shown by EditableText itself — that's a
   * deliberately separate, not-yet-built concern; this only decides
   * commit/reject/stay-open, never how a reason is communicated.
   */
  onCommit(value: string): void | boolean;

  /**
   * Called on every input event with the live, uncommitted draft text —
   * the same continuous-commit shape MarkdownEditor's onEdit already gives
   * the body (docs/archive/legacy/autosave-execution-model.md §3.1). Optional: a consumer that
   * only wants the final, blur/Enter-committed value omits this and uses
   * onCommit alone, same as before this prop existed. A consumer that
   * wants continuous, debounced persistence while typing (a persisted
   * page's title, a folder's name) supplies this instead of relying on
   * onCommit to drive persistence at all.
   *
   * Note for a continuous-commit consumer: Escape reverts the visible text
   * and fires onCancel (not onFlush — see below), but that only tells the
   * consumer to revert its own pending value; it cannot undo a debounce
   * that already fired and persisted *before* Escape was pressed. That
   * narrower residual gap is a real, disclosed trade-off of continuous
   * autosave (no rollback/undo model exists in this architecture, per
   * docs/architecture/durability-contract.md's explicit scope) — but an ordinary Escape, pressed
   * before any debounce/ceiling has fired, is now fully cancelled: nothing
   * is persisted for that session at all.
   */
  onEdit?(value: string): void;

  /**
   * Called on every *non-escaped* blur, unconditionally — even when the
   * text didn't change (unlike onCommit, which only fires on a real
   * change). The continuous-commit counterpart to onCommit's "final say"
   * role for a discrete-commit consumer: mirrors MarkdownEditor's onFlush
   * ("blur means flush now, regardless of debounce state"). Does NOT fire
   * when the session was escaped — see onCancel, which fires instead in
   * that case. Optional — a discrete-commit consumer that doesn't use
   * onEdit has no use for a separate flush signal, since onCommit already
   * tells it everything it needs.
   */
  onFlush?(): void;

  /**
   * Called specifically when Escape ends the session — never for a
   * committed blur or Enter. The continuous-commit counterpart to
   * onCommit's escape-awareness: a consumer using onEdit has been
   * advancing its own pending, not-yet-persisted value on every keystroke,
   * with no way to know a session was cancelled unless told explicitly —
   * this is that signal, so it can revert its pending value back to
   * whatever was last actually persisted (and cancel any timer it armed),
   * rather than have the cancelled text quietly persist on its own
   * schedule regardless of the user's Escape. A discrete-commit consumer
   * (onCommit alone) has no use for this — Escape already produces no
   * onCommit call for it, which is the entire signal it needs.
   */
  onCancel?(): void;

  /**
   * Called when an editing session ends, whether or not it committed.
   *
   * This is the general "editing lifecycle" signal EditableText owns:
   * started (focus) -> optionally committed -> finished. A consumer that
   * needs to know "did this session end without a commit" (e.g. to remove
   * an ephemeral not-yet-named row) checks its own commit-tracking state
   * from within this callback rather than EditableText exposing a
   * cancel-specific outcome it would otherwise have no reason to know
   * about.
   */
  onEditingEnd?(): void;

  /**
   * Called specifically when Enter (or an opted-in forward Tab) ended the session — never for Escape,
   * never for a plain blur. Distinct from onCommit (which only fires on a
   * changed value) and onEditingEnd (which fires for every outcome): a
   * consumer that wants to advance focus to the next field on Enter, but
   * not on Escape or an incidental blur, has no other way to tell which
   * key ended the session. Fires after onCommit/onEditingEnd, once both
   * have already run for this session.
   */
  onSubmit?(): void;

  /** Opt in to treating an unmodified forward Tab as Enter. The caller owns the next focus destination. */
  submitOnTab?: boolean;

  /**
   * Called when ArrowUp/ArrowDown is pressed with the caret already on the field's first/last
   * visual line (a plain, collapsed-selection press — never with a modifier, mid-composition, or
   * from a line that still has another row to move to). `clientX` is the caret's viewport x, so
   * the destination can keep the horizontal position. Return `true` if focus moved elsewhere —
   * the key's default is then cancelled; return `false` (nothing there to go to) and the browser
   * moves the caret as it always did.
   */
  onNavigate?(direction: 'up' | 'down', clientX: number): boolean;
}

/**
 * Imperative handle for callers that need to move focus into an
 * already-mounted EditableText — e.g. advancing focus to it from a
 * sibling field's onSubmit. Kept minimal: focus is the only thing a
 * caller should ever need to do to this element from outside.
 */
export interface EditableTextHandle {
  focus(): void;
  /**
   * Focuses with the caret on the first (`'top'`) or last (`'bottom'`) visual line, at the
   * position closest to `clientX` — how focus arrives from a vertically adjacent field.
   */
  focusAtEdge(edge: 'top' | 'bottom', clientX: number): void;
}
