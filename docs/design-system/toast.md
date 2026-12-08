# Toast usage

Toast is a non-modal floating feedback surface. Prefer a contextual Banner or an inline notice for structural states, and a dialog for consequential decisions. Do not duplicate the same failure across surfaces.

## Semantic types

- `neutral` (default): success, information, expected validation restrictions and recoverable availability problems.
- `danger`: an operation failed or work is at risk. Use `toast.fail(message, error)` for failure reporting; it logs diagnostics and shows danger. Wording must convey the problem without relying on red. Both types share the surface and elevation; only the message colour and announcement semantics differ.

## Actions

Use shared Buttons in the `actions` slot, not link styling. **Horizontal: Small (24px). Vertical: Medium (28px). Never use Small for a vertical footer.** A single optional reversal (Undo) is ghost; a routine next step (Open, Review, Retry) is outline. For two alternatives, put the quieter action first and the recommended one last: ghost + outline, or outline + primary for an important affirmative decision. Use at most one strongly emphasized action. Primary is exceptional, not the default.

Destructive intent is independent of emphasis: danger is filled, outline-danger is outlined, ghost-danger is low-emphasis red text. Reserve them for genuinely destructive consequences, not ordinary cover metadata removal. Permanent deletion belongs in a confirmation dialog. Ghost-danger is available but intentionally not assigned to existing actions.

Use `toastButtonAction` for a common action that dismisses a dismissable toast; it defaults to outline. A render callback receives a dismiss function scoped to the current toast and the required Button `size` as its second argument; forward that size to each Button. `toastButtonAction` does this automatically. A static ReactNode slot must specify the correct size explicitly. For unresolved conditions use `isDismissable: false` and dismiss by handle only when the condition is resolved. Keep actions functional even if the Toast changes.

## Geometry

Horizontal Toast: 6px block padding, 12px inline padding, 6px inline-end padding when actions exist, 8px message-to-actions gap, 4px between controls. Minimum height is the small Button height plus twice the block inset (36px), including message-only Toasts. Height grows for longer content. Outer radius uses radius-xl (12px); nested button radius is max(0px, outer radius minus 6px inset), yielding 6px. Shadows are paint-only and add no inset. Use existing theme tokens; no new colour or radius primitives. Wrap messages rather than clipping essential copy; truncate only explicitly shortened names. Keep action controls usable in narrow windows.

## Lifecycle and accessibility

Ordinary messages last five seconds; those with actions last eight seconds. Hover and focus pause the timer. A danger Toast is announced as an alert; neutral is a status. Do not steal editor focus. Respect reduced motion. Essential recovery remains available without a timer. Each position has independent priority, dismissal and timers; one Toast per position, no queue. Bottom-right placement is inset 24px from the right and bottom window edges. The shared host preserves these insets and stacks the centre above the right Toast when the maximum footprints could overlap. Do not use a permanent Toast without a clear owner and resolution path.

## Content and layout

Use `title` for the concise message and optional `children` for supporting content; the caller owns internal child spacing. Horizontal remains the default. Vertical uses a 320px bounded width, 12px padding on all four sides, 12px layout gap, 4px title-to-children gap and 6px between Medium Buttons. The outer radius is derived from the Medium Button radius (8px) plus the uniform inset (12px), giving 20px. The nested radius resolves to 8px using the shared outer-minus-inset rule; do not introduce a new radius token. `hasFooterDivider` defaults to false; in vertical layout with actions it inserts a real 1px rounded span before the footer, using the normal 12px layout gap on both sides. No border or pseudo-element. Omit the divider if no footer is present. Archived-page banners remain structural. For misplaced notes or assets in the open folder, use the horizontal bottom-right Toast with one Small Primary Move to action and the existing Move icon. Show immediately using the shared Toast entrance animation, with isDismissable: false. Clicking Move to dismisses the Toast and opens the shared searchable MoveDestinationPicker in its centred overlay mode. Only valid destinations appear; Inbox and Assets are available even before their folders exist. Selecting a destination immediately starts the existing recovery operation. Cancelling without selecting, or completing a move with remaining misplaced items, restores the Toast only if the current folder still needs recovery. Dismiss on navigation or resolution. Automatic recovery retains the same default destinations. No inline picker field, Later action, or reminder state.
