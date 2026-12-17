# Stage 3 implementation plan

17 November 2026, with later implementation notes below. This document owns the
delivery order and acceptance criteria. Use the [resume checkpoint](../START-HERE.md)
and capability records for current status; baseline findings and numbered
continuations below are historical, not instructions to replay completed work.

See [capability60 outcome](title-body-60.md). The following baseline inspection and
plan were recorded at59; they are not claims that the old scalar-title path remains.
Application baseline: delivered57. Documentation58 recorded UX; this59 update adds
the preset-only formatting decision and this plan. No application/schema/native or
dependency changes are made by this delivery.

[Confirmed UX](stage3-ux.md) owns interaction behavior. This plan owns implementation
order, package responsibilities and acceptance. No further required UX questions
before starting. Use consistent editing conventions for small unspecified details;
ask only a genuine material blocker, one at a time. Exact swatches/spacing can be
reviewed with working components. Do not reopen host selection or legacy migration.

## Outcome

Replace the paragraph-only editor with the actual shared structured editor: editable
rich-inline title and body, H1–H6, paragraphs, ordered/unordered lists, separators,
formatting toolbar, custom block selection/dragging, inline tasks/page conversion,
single-file image insertion and preset tables. Preserve stable navigation/windows,
caret/history lifetimes and the single Core authority.

Use the clean application entry, not another permanent experiment or demo. Carry
forward familiar Clutter layout/global-component intent where appropriate, replacing
editor internals/components outright where needed. Do not import the old CM6,
Markdown, vault, PageHost or persistence controllers to make the UI look complete.

Generic PDF/image/URL embeds and YouTube remain deferred. No inactive Embed entry.
Global task-list routing, full property/collection/search features, installed-format/
security/durability/distribution gates and Windows/browser qualification remain their
later stages. There are no existing users/data to migrate.

## Familiar UI integration handoff — 2026-12-17

The shared editor/Core foundation through tasks, images and tables is implemented.
The user reported all six steps of the focused macOS quit adapter check passed.
The user asked to plan reuse of the familiar Clutter UI together before editing UI
source. Use the slices below as planning input. Broader R3 and release work retains
its separate qualification gates.

| Integration slice | Scope and evidence |
| --- | --- |
| Reusable editor host | Extract a clear host/component boundary from the working view/surface lifecycle and mount it in the note panel. Retain PM-owned editable DOM, stable context/view identity, shared history and Core save/protection. Verify mixed-content editing, detach/reattach and peer clients. |
| Familiar surrounding shell | Carry the established sidebar/header/tab/pane design and suitable pure UI primitives onto WindowWorkspace commands. Review old components for retired controller/domain imports before reuse; no legacy PageHost, CM6, Markdown writer or second UI body state. Expose actual implemented operations. |
| Shared editor chrome and styles | Integrate slash menu/toolbar/block chrome/task/image/table presentation with reusable controls and tokens. Deliver required upstream styles/assets in the emitted app and check actual native focus/caret/selection where presentation changes. Selection dots remain deferred. |

These are bounded delivery slices, not time estimates or a promise that every
previous product feature is implemented. Daily notes/templates/folders, task and
property collections, search/history/interchange and unfinished navigation UX
remain their product scopes. Installed format/security/durability/scale and other
platform/distribution checks remain release gates. Follow the existing one-question
UX agreement for genuine new stage decisions; preserve already approved behavior.

## What the code actually supports today

| Area | Current source/finding | Required replacement or extension |
| --- | --- | --- |
| Canonical content | `packages/editor/src/page-codec.mjs` stores title as a scalar and body as a Y fragment. | Structured inline title and body in one canonical editing document. |
| Admitted editor updates | `packages/editor/src/engine.mjs` accepts paragraph/text body content and rejects title/property/link changes from editor updates. | Admit the new content schema deliberately; retain protected-field and asset/ownership guards. Do not simply remove validation. |
| History | `replica.mjs` binds `OriginHistoryContext` to the body fragment. | Title/body share one ordered history; entity/asset actions join the context's guarded history path. |
| Public commands | `packages/core/src/contracts.ts` uses writable plain title plus body; `PageOperations` is the semantic facade. | One structured content write contract; plain title is a derived display/search projection. Add explicit task/asset operations through this facade. |
| Block representation | Current schema is paragraphs; note schema has a fixture-style task slot that the active engine refuses. | Stable block identities, free indentation, explicit hierarchy, typed task/image/table nodes and shared validation. A slot declaration is not implemented task ownership. |
| Ownership/storage | `SpaceStore.commit` already accepts guarded changes to multiple roots; actual page operations primarily use single roots. | Build task placement/lifecycle operations on this atomic port; verify invariants, not just port availability. |
| Media | Runtime has immutable assets and ingress; current qualified feature scope is bounded. | Couple accepted image-block placement and asset association through Core. Existing proof MIME/size limits are not user-approved production choices. |
| View lifecycle | UI has retained contexts and bounded actual surfaces, scoped operations and stable pane hosts. | Extend this lifecycle; do not reintroduce global busy/disabled/read-only cycles or remount the editor to show formatting. |

These are source-inspection findings, not new runtime or performance measurements.

## Implementation decisions

### One editable document and one content owner

Use one canonical structured page document containing a title node and body blocks,
backed by the retained page editing context. The title uses the shared inline schema
with permitted semantic references/dates/URLs and its own input/formatting rules.
Plain title text for sidebar/tab/list/search is a **read-only projection**, not a
second writable title value. There will be no React textarea with another save or
Undo manager alongside the body editor.

Replace the scalar-title/body-only command/codec assumptions together. Version the
new development schema explicitly and reject unsupported roots clearly. Do not
silently reinterpret old bytes or build a compatibility/migration bridge. Previous
synthetic builds/sessions remain available to their own original bundles; changed
schema checks use a fresh synthetic Space.

Core remains portable and owns accepted semantics, grants, revisions, task ownership,
asset associations and guarded commits. The editor package owns schema/codecs and
shared deterministic provisional document transforms. UI renders controls and sends
intent; it does not decide a second accepted save/delete/task cascade. CLI/MCP use
the same command catalogue/validation, not a renderer-specific alternate workflow.

### Free indentation is not stock nested-list behavior

Represent body blocks as an ordered sequence of stable-ID records in the structured
document, with explicit indentation and optional visual parent identity. An indented
root without a parent is valid. List text remains editable structured inline content;
markers/numbering are derived, never inserted as Markdown text.

Validate parent references/cycles and ordering. Keep visual block parentage separate
from semantic task ownership. Internal table rows/cells have their own stable
identities and are not mistaken for independent top-level marquee blocks.

Shared transforms implement the agreed matrix:

- Tab/Shift+Tab and parent drag move the target subtree; following siblings stay put.
- Enter creates the immediate sibling and reparents existing children to that sibling;
  empty-item Enter and Backspace have their separately specified behavior.
- Conversion/outdent/deletion that affects only the current block keeps surviving
  children at their current indentation. Do not demand a parent merely to represent it.
- Marquee selection is a flat explicit ID set. Selecting/deleting a parent does not
  propagate to children. Drag/indent scope is computed separately from selection.

Do not let CSS margins alone become the ownership model, or let the ProseMirror
list default override free indentation and the confirmed child-transfer rules.

### One view-context history, including semantic actions

Title/body text and formatting use the same origin-scoped document history. Structural
commands are logical history actions, not sequences of unrelated DOM edits. Use a
context-level ordered action coordinator so task/asset commands and inline task edits
can join document editing in order without another UI-owned save pipeline.

Semantic inverses are validated/admitted by Core against current heads and identities;
UI history records route to those operations, not raw database writes. Undo must not
delete another view's work, resurrect wrong task placement or drop an asset still
referenced by current/history/recovery state. Refuse an unsafe inverse clearly when
it cannot be applied safely; do not restore a whole stale snapshot. Keep the current
caret/bookmark behavior separate from which history action is being undone.

### Real components with a strict editable-DOM boundary

Use shared block chrome, slash menu, selection overlay, floating toolbar/preset colour
palette, task card, image view and table axis controls. React owns surrounding UI;
PM owns editable title/body/cell content. A NodeView renderer adapter can host React
chrome beside a PM-owned `contentDOM`; both must never reconcile the same children.

Use stable block/context identities. Formatting, selection rectangles and status
updates must not recreate the workspace or unaffected editor surfaces. Selection,
marquee, paste highlight, menu state and transient drag state are view-local, not
persisted in the canonical document. Preset colour values are validated tokens;
block-background colour affects the containing block, while text highlight affects
the selected range. No custom CSS/colour input is introduced.

### Tasks are entities, not duplicated checkbox text

A note task block stores stable task/placement references, not a copied editable task
title/status/body. The task root owns its title, completion, properties, conversion
state and sole owning location (note/slot identity or independent inbox). A note's
slot is the structural reference; any ownership index is derived/checked from the
canonical relation. Core validates and changes both sides in one guarded commit.

Create, move, remove/recover and conversion operations must preserve this invariant
before the task UI is enabled. Empty-title conversion to a paragraph deletes the
placement/entity logically with recovery, rather than leaving an invisible active
task. Parent block deletion must not cascade into unselected child task blocks.

The inline renderer edits the referenced task through its scoped context, never a
second note-body title copy. The context action coordinator keeps those edits and
placement operations ordered with the note-view history. Explicit conversion changes
the same task's page-enabled state, retaining ID/status/properties/body/location.
It is not a copy or a per-window presentation preference. Checkbox completion remains
independent from title navigation; visual task indentation does not create subtasks.

## Capability-sized execution within the parts

User explicitly requested17 November2026: finish and test ONE capability before the
next, without weakening architecture.3A passed its scoped Mac checks.61 implemented paragraph/heading/separator insertion;63 separator correction is now
user PASS.64 implements lists;65 corrects shared text insertion/focus policy. Its scoped Mac
check is next, then continue list checks. Formatting remains
the next separate capability under3B.3C now includes
A01–A05 two-stage Ctrl+A/body-only block selection and title isolation. This sequencing
refines delivery size, not the agreed feature scope or package ownership.

## Delivery order: five working parts

Each part extends the real application, includes appropriate checks and updates the
handoff. Do not present a part as all of stage3. Hide commands whose actual implementation
has not landed; do not create fake controls or start another comparison harness.

| Part | Build | Complete when |
| --- | --- | --- |
| **3A — content, title and history** | Versioned shared content/inline schema; command/codec/client/engine changes; one title+body editor/context/history; derived plain-title projection; title placeholder/focus/boundary keys; multi-line title paste with shared block selection. Define the common block identity/hierarchy and history extension contracts here. | New note starts in `New note` title; title/body edit, Undo/Redo, save/reopen and two-view reconciliation use one path; title paste appends all lines and follows the agreed no-caret and shared block selection behavior. Sidebar/tab title updates do not trigger remounts. |
| **3B — common blocks and formatting** | Shared deterministic block transforms/renderers for paragraphs, H1–H6, ordered/unordered lists and separators; all agreed list keyboard/child-transfer rules; slash menu with query/URL rules; shared note-reference/date/link inline behavior; floating toolbar with eight actions and preset colours only. | Actual commands preserve surrounding text and insertion focus; lists match the UX matrix; title inline capabilities share the same implementation; toolbar preserves selection and applies range highlight versus whole-block background correctly. |
| **3C — block interaction** | Two-step Ctrl+A/body-only block selection and title isolation (A01–A05); own-block handle/geometry registry; text-drag-to-marquee transition; flat explicit block selection; Cmd/Ctrl toggle marquee; group reorder; separate hierarchical move/indent scope and explicit-only deletion; click/Escape/typing mode behavior. | Touch selects and moving off deselects live; parents/children do not auto-select each other; disjoint selections drag in document order; unselected children survive parent deletion with unchanged indentation; no horizontal drag indentation or global UI flicker. |
| **3D — tasks and images** | Core atomic task placement/lifecycle/conversion/history operations; inline task component and same-entity task-page opening; single-image file picker; immutable ingress plus atomic image placement/association; unknown-result retry and recovery. | Inline title editing, Enter/Backspace/Shift+Enter and conversion follow UX; task checkbox/navigation remain distinct; no duplicate/orphan task or semantic subtask; image uses one file and the existing Core asset path; failure/cancel does not discard unrelated content. |
| **3E — tables and integrated UI review** | Table schema/commands/NodeView chrome, slash presets and existing navigation/selection/axis rules; shared styling/familiar editor layout; integrated pointer/caret/history review. | Table contract passes on new components; foreign-view work is protected; all stage3 blocks, toolbar and selection coexist in the real app without remount/ownership regressions. Actual scoped Mac observations complete the interaction evidence. |

The five parts are delivery/verification boundaries within this stage, not five new
architecture-selection phases. No time estimate is implied. Reorder only if a concrete
code dependency requires it, and update the handoff rather than silently changing scope.

## Acceptance and regression strategy

Use the confirmed UX IDs as acceptance anchors, not tests that merely repeat an
implementation helper. Exercise actual production React/PM bundles and real
Core/SQLite paths where authority, context lifetime or atomic writes matter.

| Boundary | Required evidence |
| --- | --- |
| Content/API | Browser/backend codec agreement; schema/identity/parent validation; read-only title projection; rejected forbidden metadata/asset/ownership updates; typed catalogue parity for UI/CLI/MCP. |
| History and multiple views | Interleaved title/body edits; detach/reopen; remote changes; ordered task/asset actions; safe/refused inverses; unchanged independent-view history; no stale whole-root restoration. |
| Lists and selection | Parent with children and siblings, free-indented roots, each key rule, marquee boundary crossing, additive baseline/live deselection, own-row hit-testing, explicit-only delete and repeated ancestor/descendant selection. |
| Task transactions | Crash/failure around atomic placement changes; exact unknown retry; one owning location; stable-ID conversion; no orphan after empty-task exit/delete; protected work in inactive views. |
| Media | Cancelled/failed file selection; admitted bytes/MIME/size; placement/association atomicity; exact retry; current/history/recovery reference retention. Use existing ingress/storage ports. |
| Tables | Preset dimensions plus the existing TB-C matrix, stable active cell on explicit axis addition, same-/different-note views and guarded structural history. |
| Rendering | Retain shell/pane/surface identities; do not toggle unrelated controls/read-only state; menu/toolbar/marquee do not steal the caret or unmount editable DOM. |
| Native | Targeted Mac checks for changed caret, pointer, drag, cell and picker behavior. jsdom tests are not proof of no blank paint, IME or native pointer correctness. Do not replay retired host-ranking/profiler suites. |

Keep type/boundary checks and meaningful existing recovery/transport tests. Update
paragraph-only tests whose admission rules genuinely change; removed tests are not
passing tests. Broaden/repeat checks only for new changes or unresolved failures.

## Next concrete action and handoff

**At59 the next action was3A;60 implements it. Verify its Mac checklist before3B.** Start in the shared content/schema and Core contract/codec
path, then connect the actual title/body view and derived sidebar projection. Include
the block/hierarchy/history extension boundaries so later parts do not add parallel
implementations. Do not start with a React title input calling `page.update` while
leaving the body on a separate history/save path.

Read [UX decisions](stage3-ux.md), [checkpoint](../START-HERE.md),
[architecture](../../architecture.md) and [table contract](../table-interaction-contract.md).
59 itself made no application implementation. No tests/builds were run
for59; source inspection and documentation/package checks are the evidence for59.
User56 flicker PASS and57 scoped navigation/new-window PASS remain recorded; neither
establishes that the stage3 editor or wider native/release gates are complete.

65 implements the user-required configurable insertion policy. Current S04–S06 and
[insertion-policy65](insertion-policy-65.md) supersede earlier retain-focus/splitting
for editable text. One generic transaction, stable conversion ID, shared hierarchy
selectors and dispatcher-owned history remain required; no per-OS insertion logic.

Current66: [text controls](text-controls-66.md) supersedes filled insert-below65 and
list-only Tab scope64. All body text shares indentation; text types convert in place.
After Mac editor/C01 check, dedicated Mac CLI/MCP acceptance precedes formatting.

Current67 [object selection](object-selection-67.md) supersedes separator63. Verify
Mac selection/Enter/delete/caret behavior, then dedicated real Mac CLI/MCP acceptance
before formatting. Text conversion/indentation66 remains current.

User67 requested separator insert/select/Enter/type check PASS. Current68 is
[real client acceptance](client-acceptance-68.md), verification-only, before formatting.
Keep current67 app/session; no rebuild/install. Native observations remain pending.

Current69 implements the agreed floating formatting toolbar on shared editor/schema/
accepted validation. Read [formatting69](formatting-69.md).68 real Mac client milestone
has actual PASS; no replay required. Native formatting check next, then3C Ctrl+A and
marquee. Active-app AI integration remains deferred roadmap, not current scope.

70 [toolbar focus correction](toolbar-focus-70.md) follows actual69 Bold PASS and
reported native colour/link dismissal. Shared interaction ownership, no format/schema
change. Scoped native check required before completing formatting and starting3C.

Formatting69/70 now user Mac COMPLETE: all controls, Undo/Redo and Save/window-reopen
PASS. NEXT3C Ctrl+A/marquee using one flat explicit body-block selection model and
recorded title exclusion/deletion rules. Evidence in toolbar-focus-70.md; no replay
of client milestone68 or formatting required for bookkeeping.

71 delivers3C's first complete keyboard capability: two-stage Cmd/Ctrl+A, title
isolation, explicit body IDs, Escape/no-caret mode, typing guards, explicit-only
deletion/history/peer mapping. [Details](body-selection-71.md). This is not whole3C:
marquee/handles/group reorder next on the same selection model after scoped Mac check.

71 scoped native select-all check works.72 [caret re-entry correction](caret-restore-72.md)
preserves no-caret bulk deletion and fixes first click/selection guard timing. Native
blink retest next; pointer marquee/handles/reorder remain pending on same model.

72 native first-click blink still OPEN after deleting ALL body blocks.73
[opt-in native capture](caret-capture-73.md) is diagnosis only, no rebuild/new Space.
Inspect one metadata trace before next caret change; pointer capability stays pending.

## Current caret checkpoint74

[Trace finding, source correction and native retest](inactive-caret-74.md). The actual73 log
shows pre-click presentation oscillation, no post-click selection-write loop.74 keeps
empty/no-caret body noneditable with existing keyboard commands and preserves that
presentation through the Y guard. Removes transparent-caret CSS. One shared editor/
Core/history/save path; native74 blink confirmation pending before marquee. Build
changed source with `npm run desktop -- --new`; no install or old milestone replay.

## Build 79 — marquee selection

The editor measures each top-level body block independently and writes the hit
IDs into the shared block selection. The selection rectangle is view-local.
Text selection stays native inside the starting block. Once marquee starts,
ProseMirror's public selection hook preserves block selection against delayed
native selection events during the gesture. There is no persistence or command
adapter for marquee. Existing block commands and Core handle its results.

Scoped Mac check: drag inside one line of text, then continue past its block.
Touch an adjacent block and move back off it. Hold Cmd on Mac or Ctrl on
Windows and drag over mixed selected and unselected blocks to toggle them. Press Escape
to clear without a caret, then click to resume text editing. Handles and
group reordering are separate work.

## Build 84 — body block handles

Each body block gets a gutter button keyed by its block ID. The gutter sits
outside editable DOM. Plain handle click selects that block alone, Cmd/Ctrl
toggles it, and hierarchy never expands the clicked selection. Handle clicks
update the existing view-local selection. Real CLI/MCP readback confirms the
accepted page stays the same. Drag reorder will use these handles in a later
build. The next task is the macOS wrapped caret layout issue.

## Build 88 — handle drag reorder

The pointer adapter previews a gap without writing. A pure move planner
expands explicit selection to descendants for this operation and preserves row
identity and order. The drop is one editor transaction in context history.
Moves keep indentation and parent IDs, and reject a gap that would put a child
before its parent. Document changes during a drag cancel the preview.

The existing editor rebase check refuses concurrent page changes when either
branch reorders existing blocks. This prevents a Y XML move from overwriting
a foreign edit to a recreated node. An exact acknowledgement of the editor's
own saved head can reconcile its already accepted move. CLI and MCP read the
same accepted order as the UI. Chromium pointer checks cover the drop preview
and selected group drag. Native macOS verification remains pending.
