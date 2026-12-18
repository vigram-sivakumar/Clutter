# Editor interaction requirements

This is the retained initial interaction catalogue from the architecture review.
It supplies reliability cases and model-specific proposals. Current approved
interactions are in [Stage 3 UX](rebuild/stage3-ux.md) and the
[table contract](table-interaction-contract.md), which supersede conflicting
proposals here. Use [the checkpoint](START-HERE.md) for implementation status.

## Purpose and authority

Specify the intended Clutter experience, then qualify complete candidates against
it. The retired editor was Markdown-oriented evidence, not a target implementation
or a universal behaviour oracle. R01's inventory (retired to Git history)
C17–C25 identifies complexity worth testing, not mechanics every candidate must copy.

Three distinct layers prevent the comparison from favouring today's code:

| Layer                 | Meaning                                                                                                                | How to evaluate                                                                                                 |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Shared reliability    | Correct input/selection/focus/history, identity, recoverability and accessibility                                      | Required of every candidate that offers the relevant product capability                                         |
| Clutter semantics     | Task pages/single location, cut moves/copy duplicates, conversion, read-only embeds and date/reminder rules            | Same product result across candidates, independent of syntax/storage                                            |
| Editing-model profile | Source newline versus paragraph split, marker deletion versus node join, Tab policy, cell Enter and Markdown shortcuts | Declare exact behaviour and evaluate UX deliberately; do not demand identical document internals or key results |

The [case catalogue](editor-interaction-cases.json) records the original set of
initial fixtures/actions/expected results for this revision: **72 cases**, including
**60 shared required contracts, 10 model-specific proposals and two confirmed table-profile contracts**. It is a test
specification, not an executable harness or a pass report. The required label
means product-derived/common correctness obligation; it does not claim the user
personally approved each keyboard default. Open choices are in Q-01 through Q-09.

The case catalogue is a seed specification. Its proposed key behavior is not
authority to replace a later approved interaction.

## Fixture vocabulary and test record

JSON fixtures describe semantic content and user-visible entity identity. They are
not a canonical file format, database design, PM node schema or CM6 offset model.
Each adapter maps them to its representation and records a reproducible mapping.
Source candidates may use blank lines/dialect syntax; structured candidates may
use nodes. Neither is required to adopt the other's representation.

- ASCII offsets such as `p1@5` are zero-based text boundaries within the named
  fixture block, not engine positions. Unicode cases use named grapheme boundaries.
- A text range records anchor and head, including backward direction. Text, whole
  block, table cell and cell-range selections are different kinds, never inferred
  only from a highlighted rectangle.
- Explicit action groups define undo boundaries in grouped fixtures. Record actual
  timing/configuration separately; do not assume a universal library debounce time.
- Reset content/history between independent variants. Sequential cases name their
  prerequisite. Fixtures with clocks, injected failures or second views must record
  those controls. Real native input must not be replaced by transaction injection.
- Wrapped-line movement uses premeasured layout with pinned width/font/zoom and
  preferred horizontal position. A different visual wrap is not automatically a
  content/navigation bug; an unrelated document jump is.

Each run must record case/profile, package/schema versions, exact composition,
source revision, runtime/OS, physical events and modifiers, initial document/view
state, immediate and settled selection, resulting semantic/source state, undo/redo,
focus target, error/outcome and artifacts. Candidate mappings cannot make a
missing required product feature disappear by naming it not applicable.

## Interaction invariants

| ID     | Required invariant                                                                                                                                                                                                                                                                                 |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| INV-01 | One user input is applied once at its intended logical selection; typing immediately after navigation/pointer selection must not replace a stale range.                                                                                                                                            |
| INV-02 | The active native input range and logical primary selection remain coordinated; custom selection drawing is allowed. Transient differences cannot redirect immediate input. Do not require the browser to render every model range or excuse wrong replacement merely because later state settles. |
| INV-03 | Selection direction/type and mapped anchors remain valid through local edits, updates, media layout and focus changes. No offset points inside an invalid Unicode cluster or unrelated entity.                                                                                                     |
| INV-04 | Ordinary text editing does not silently delete a task body/properties, purge an asset, rewrite an embed target or flatten unsupported content. Explicit block deletion has separate lifecycle semantics.                                                                                           |
| INV-05 | Each semantic operation uses the shared mutation boundary and one coherent document history authority. Nested table/code editors are permissible only if selection/focus/history reconciliation passes the same contracts. A single DOM editor is not itself the acceptance criterion.             |
| INV-06 | Views keep independent cursor/scroll/focus. Another view/tool updates content without taking focus, sharing selection or accidentally entering local undo history.                                                                                                                                 |
| INV-07 | Typing, commands, task toggles, toolbar and native menu routes have equivalent domain meaning; adapters do not duplicate mutation policy.                                                                                                                                                          |
| INV-08 | Failure leaves work protected and errors honest. Rejected intents do not become successful undo groups. Current state/history/asset roots remain consistent.                                                                                                                                       |
| INV-09 | Platform input/IME, keyboard-only navigation and assistive technology are part of editing correctness. Controls and nested editors have an accessible, finite focus escape path.                                                                                                                   |
| INV-10 | Presentation changes alone do not dirty content/create versions or reset selection/history. Saving does not recreate editor state as an update strategy.                                                                                                                                           |

These invariants constrain implementations; they do not choose the number of DOM
roots, native versus web editor technology, source versus structured storage or a
specific library. An experimental selection repair is a distinct candidate with
maintenance/regression evidence, not an assumed production fix.

## Editing-model profiles

### Source-oriented profile

Declare source paragraph/soft-break rules, which markers are visible/editable,
selection movement around concealed syntax, list indentation units, marker
Backspace/Enter semantics, code treatment and table source/projection mode.
Preserve intentional source edits and document losses in interchange. Do not
inherit old fixed-width indentation decisions without a product rationale.

A source newline inside a paragraph and a semantic new paragraph are different
operations. EI-061 records the former for comparison; it is not the desired result
for every editor. Source-only marker/caret tests are additional tests for that
profile, not failures assigned to a candidate with no editable marker text.

### Structured profile

Declare paragraphs versus soft line breaks, block splitting/joining, text versus
node selection, list/task title boundaries, schema constraints and embedded-widget
behaviour. Preserve semantic identity through those operations. EI-062–EI-070 and
EI-072 provide explicit proposed outcomes; accepting the profile is still a review
step, not a consequence of picking PM/Tiptap.

Typing Markdown-looking characters may be literal text or an input shortcut.
That is a product input policy, not proof that the document must be Markdown.
EI-071/Q-09 keeps it distinct from the canonical representation.

### Candidate descriptor required before comparison

Record editing model(s), representation mapping, visible syntax, supported content,
selection kinds, exact key bindings, grouping/history ownership, nested controls,
unsupported content policy and profile choices. A hybrid is allowed but must
explain mode changes, selection mapping, identity, undo and fidelity on each switch.
Do not introduce a second writable document authority to implement two modes.

Compare shared correctness first, then the usability of the declared profiles.
A structured candidate does not fail because Enter differs from CM6, and a source
candidate does not pass merely because it matches current Markdown tests. Neither
may omit required task/media/page behaviours. UX/maintainability determine trade-offs;
migration effort has zero decision weight. Profile-specific checks are reported
separately instead of producing a misleading combined engine pass percentage.

## Case groups and ownership

| Cases         | Scope                                                                                                       | Primary owner / acceptance link                                                          |
| ------------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| EI-001–EI-013 | Plain text, graphemes/bidi, arrows/selection, wrapped lines, near-focus input and copy                      | Editor selection/input adapter; T-01/T-03/T-09                                           |
| EI-014–EI-022 | IME, toolbar/dialog/date-picker focus, accessible controls                                                  | Input/focus adapter plus domain commands; T-01/T-08/T-18/T-19                            |
| EI-023–EI-033 | Grouped undo, multiple contexts/views, CLI updates, catch-up, remote replacement and close                  | Context history, Space authority and recovery; T-02/T-03/T-04/T-05/T-12                  |
| EI-034–EI-044 | Task pages/inbox, move/copy/delete/indent, task state and page conversion                                   | Task/placement/conversion commands plus editor intent; T-18/T-19/T-20                    |
| EI-045–EI-050 | Read-only embeds, open original, media boundaries, asset retention and delayed layout                       | Reference/media view plus lifecycle commands; T-01/T-08/T-11/T-20                        |
| EI-051–EI-060 | Table selection/history, rich/file paste, opaque blocks, comments and chained sequences                     | Table/clipboard adapters and shared mutation/history; T-01/T-03/T-06/T-09/T-14/T-18/T-20 |
| EI-061–EI-072 | Declared source/structured proposals for Enter/join/list exit/code/Tab/table/task shortcuts and replacement | Product profile review, then editor adapter; conditional expectations until approved     |

Per-case initial state, action, document result, selection/focus and undo expectation
are in the JSON catalogue. Do not create a parallel prose table of different expected
results. UI/sidebar/CLI representations share entity state; they need not use the
same editable surface, and a view is never a second location for a task.

### Deletion and task boundary distinction

Deleting selected task title text is different from deleting its whole placement.
The latter deletes that task under P-27; it is not a shortcut to convert it into
an independent inbox task. The former must protect body/properties. Q-02 decides
empty-title/Backspace/Enter behaviour and hidden-content safety before implementation.
Indentation is visual nesting only, never parent-task status/dates or subtasks.

Cut/paste across notes is one domain move with stable identity/content/history;
copy/paste creates independent entity IDs and content. Existing source-line clipboard
text is not evidence of this semantic guarantee. A failed paste, external clipboard
or cancelled cut requires Q-05; plain-text interchange must not accidentally alias
another task. A task cannot become a reference reused in multiple notes.

### Tables, read-only content and media

Keep text-range selection distinct from cell/row/column/block selection. A nested
cell editor must reconcile root history and selection rather than expose two undo
stacks. The [table contract](table-interaction-contract.md) now confirms navigation, hard
breaks, final boundaries, explicit addition controls and two view-local modes.
Escape removes the caret while retaining the highlighted cell; selection-mode
Tab/Shift+Tab move the highlight and Enter returns to editing. Triple-click in a
cell selects all of its text as a text range, not the cell structure. Cell schema/complex selection
details remain scoped independently; do not restore the withdrawn Enter/Tab defaults.

Read-only page embeds may allow text copy/selection and opening the original;
inner typing/formatting cannot mutate original or silently act on another view.
Deleting a selected embed placement affects its source reference only. Removing
an image/PDF placement must not purge bytes reachable from history/recovery.
Loading previews is presentation, not content typing.

### Focus, IME and platform commands

A macOS profile records actual physical bindings for character/word/visual-line/
document movement, extension, forward delete, selection-all, undo/redo and focus
escape. Primary modifier is Command on macOS; future Windows bindings are tested
separately. Do not equate Home/End with caret movement on every platform. Record
Fn/Delete variants and browser/OS handling rather than overriding them globally.

EI-010 reproduces the near-focus _class_ of problem using the declared line-start
binding. Also test physical Home/End against their declared native convention;
if they scroll without moving the caret, that is not a selection failure. Test
immediate typing and delayed updates; a screenshot after a wait cannot establish
input correctness. Composition, dead keys, accents and candidate acceptance must
use real input paths during native qualification.

Toolbars, menus, dialogs, table controls and PDF/image overlays need visible focus,
correct accessibility roles/names, and defined dismissal/return. Escape goes to
the active nested control first; it must not globally discard text. Focus restore
must be cancelled if another view/window became the intentional focus owner.

## Required variation coverage before qualification

The 72 catalogue rows are seed contracts, not a claim of full combinatorial coverage.
Expand relevant rows into explicit instances before execution. Never multiply
unexecuted variants into a reported pass count.

| Dimension            | Required instances / boundary                                                                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Position and content | Start/middle/end, empty/nonempty, adjacent boundaries, first/last item, supported nesting; task title versus task page body; no task-parent semantics                 |
| Selection            | Collapsed/forward/backward, one/multiple blocks, text/block/cell/range, all-content selection, inline formatting and Unicode boundaries                               |
| Block model          | Paragraph/heading/list/task/code/table/reference/read-only embed/image/PDF; unsupported schema content is preserved/refused, not silently converted                   |
| Interaction route    | Physical keys/modifiers, native menus, pointer drag/click/double/triple click, toolbar and accessibility activation; commands/injected transactions are supplementary |
| Timing and focus     | Immediate input, settled input, near-focus delays, toolbar/dialog cancellation, async media/parse refresh, view/window switch during pending actions                  |
| Sequence             | Enter/Backspace/Tab/Shift+Tab/Delete combinations, format/typing grouping, paste/undo/redo, task move/copy/undo, focus/navigation/typing                              |
| Platform text input  | Latin, accents/dead keys, CJK IME, emoji modifiers/ZWJ/flags/combining marks and bidirectional text; spellcheck/autocorrect/dictation where supported                 |
| Lifecycle            | Open/change/close last view, failed save/import, restart recovery, lost notifications, local external command and provider whole-state replacement                    |
| Scale                | Agreed small/typical/large text/media/table fixtures and zoom/width; D-11 still needs numeric latency/memory budgets                                                  |

A candidate feature outside supported schema may be explicitly not applicable only
when product scope allows it. For example, drawings are outside scope; image/PDF,
task page, backward selection and table interactions cannot be hidden as optional
because a candidate lacks an extension. Comment UI tests depend on comment delivery
phase; its identity/history fixture obligation remains in schema qualification.

## Policy decisions and remaining questions

Later approved behavior replaces the original research questions as follows.

| Original question | Current authority or remaining scope |
| --- | --- |
| Q-01, text and list editing | [Stage 3 UX](rebuild/stage3-ux.md) defines the approved title, body, list and block behavior. |
| Q-02, task title editing | [Inline tasks](rebuild/inline-task-placement.md) records Enter, empty-title conversion and Backspace. Task-page body preservation remains required. |
| Q-03, indentation | [Text controls](rebuild/text-controls-66.md) defines shared body indentation. The earlier plain-paragraph focus-navigation proposal is superseded. |
| Q-04, table interaction | [Table contract](table-interaction-contract.md) owns navigation and library cell-selection/clearing. Merged cells, resizing and additional menus remain outside this implementation. |
| Q-05, cross-document cut | Clipboard lifetime, move context/inverse ownership and cross-Space/device behavior still need a scoped design. Preserve identity until a move succeeds. |
| Q-06, recurrence undo | Define the inverse when a generated occurrence has independent edits. Never delete those edits to undo completion. |
| Q-07, remote winning snapshots | Local peer editing/history has implemented checks. Provider snapshot replacement still needs its own preservation and rebase qualification. |
| Q-08, failed-save close | The current [lifecycle guard](rebuild/view-lifecycle-review.md) waits for save or protection and refuses unsafe close. No inherited close-and-lose exception is approved. |
| Q-09, input shortcuts | Any additional Markdown-looking triggers, literal escape and reversible grouping need an agreed UI slice. The selected app is a structured editor. |

## Execution and evidence

Use Core semantic and inverse tests, actual editor/DOM integration and relevant
macOS observations for input, focus, IME, menus, clipboard and media controls.
Source-only tests cannot establish native presentation. Record pass, fail,
blocked or not applicable with a reason at the exact tested scope.

The initial catalogue is not a pass report. Preserve its reliability cases when
adding capabilities, and resolve any remaining proposed behavior with the user
before treating it as product acceptance. Host selection is complete and is not
an outstanding research prerequisite.
