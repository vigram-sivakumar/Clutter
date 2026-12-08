# Toast usage

Toast is a non-modal floating feedback surface. Prefer a contextual Banner or an inline notice for structural states, and a dialog for consequential decisions. Do not duplicate the same failure across surfaces.

## Semantic types

- `neutral` (default): success, information, expected validation restrictions and recoverable availability problems.
- `danger`: an operation failed or work is at risk. Use `toast.fail(message, error)` for failure reporting; it logs diagnostics and shows danger. Wording must convey the problem without relying on red. Both types share the surface and elevation; only the message colour and announcement semantics differ.

## Actions

Use shared small Buttons (24px) in the `actions` slot, not link styling. A single optional reversal (Undo) is ghost; a routine next step (Open, Review, Retry) is outline. For two alternatives, put the quieter action first and the recommended one last: ghost + outline, or outline + primary for an important affirmative decision. Use at most one strongly emphasized action. Primary is exceptional, not the default.

Destructive intent is independent of emphasis: danger is filled, outline-danger is outlined, ghost-danger is low-emphasis red text. Reserve them for genuinely destructive consequences, not ordinary cover metadata removal. Permanent deletion belongs in a confirmation dialog. Ghost-danger is available but intentionally not assigned to existing actions.

Use `toastButtonAction` for a common action that dismisses a dismissable toast; it defaults to outline. A render callback receives a dismiss function scoped to the current toast. For unresolved conditions use `isDismissable: false` and dismiss by handle only when the condition is resolved. Keep actions functional even if the Toast changes.

## Geometry

Horizontal Toast: 6px block padding, 12px inline padding, 6px inline-end padding when actions exist, 12px message-to-actions gap, 4px between controls. Minimum height is the small Button height plus twice the block inset (36px), including message-only Toasts. Height grows for longer content. Outer radius uses radius-xl (12px); nested button radius is max(0px, outer radius minus 6px inset), yielding 6px. Shadows are paint-only and add no inset. Use existing theme tokens; no new colour or radius primitives. Wrap messages rather than clipping essential copy; truncate only explicitly shortened names. Keep action controls usable in narrow windows.

## Lifecycle and accessibility

Ordinary messages last five seconds; those with actions last eight seconds. Hover and focus pause the timer. A danger Toast is announced as an alert; neutral is a status. Do not steal editor focus. Respect reduced motion. Essential recovery remains available without a timer. Existing single-host priority and contextual ownership remain unchanged in this phase; independent placement lifecycles must be implemented before the recovery banners are migrated. Do not use a permanent Toast without a clear owner and resolution path.

This phase preserves the existing title/text API, horizontal layout, and recovery banners. Rich content and independent placement lifecycles are separate follow-up work.
