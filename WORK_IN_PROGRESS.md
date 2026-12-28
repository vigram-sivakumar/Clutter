# Work in progress — Editor block design and retained task work

Temporary branch-local handover under [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).
Permanent authorities remain the existing architecture, product and UX documents.

## Current objective, Git and authority — 28 December 2026 (IST)

- Active checkout: `/workspace/scratch/848cb15164d7/Clutter-tasks`.
  Branch: `work/structured-ui-shell`. Leave the older `Clutter` recovery checkout
  untouched; do not reset, rewrite history, switch main or merge.
- Starting HEAD and fetched origin: `828b1416edc4b389d2c2dafbb6e677b64845bc21`,
  tree `9a351c29e0f137c5ddef75f6d987f553e5912b7b`; worktree clean before this edit.
- Current user scope: agree the editor block structure, record that decision,
  remove redundant/superseded ledger material, and commit/push this ledger only.
  No editor implementation, dependency, native change or merge is authorised by
  this documentation request. Standing no-tests/builds instruction remains.
- Phase: **editor block/handle structure approved; implementation not started**.
  Existing editor functionality remains implemented at its previously recorded
  scope; this decision is not a fresh runtime or native acceptance.
- This compact handover replaces repeated plans, stale HEAD/next-action claims
  and obsolete per-note task disclosure rules. Exact earlier decisions, source
  reviews, commands, failures and publication evidence remain in the
  [pre-compaction ledger at 828b1416](https://github.com/vigram-sivakumar/Clutter/blob/828b1416edc4b389d2c2dafbb6e677b64845bc21/WORK_IN_PROGRESS.md).
  Historical results below qualify only their recorded revisions and scopes.

## Approved editor block and handle direction

User accepted the researched recommendation on 28 December 2026, then requested
this ledger update/cleanup and publication. Treat the following as the current
approved direction, replacing the earlier in-chat universal-wrapper proposals.

- Define one shared block-control contract across body block types, retaining
  semantic content markup and existing richer NodeViews. Consistency does not
  require identical inner DOM or a new wrapper around every editable node.
- Retain the existing shared external gutter/handle layer, a sibling of the
  ProseMirror document within the editor surface. Do not relocate a handle into
  every block solely to make the DOM self-contained.
- Each body block supplies its canonical `blockId` and rendered bounds to the
  shared handle system. One owner targets/selects/drags blocks and will host
  block actions. Handles are logically associated controls, not saved content.
- Keep bullets, derived list numbers and task checkboxes with their block
  content; they are distinct from the gutter handle. Preserve the existing
  flat block graph: `parentId` and indentation own visual relationships.
- Text remains ProseMirror-owned. React owns surrounding controls; no mirrored
  document, extra history, new persistence path or semantic wrapper node.
- Handle visibility must survive traversal into its controls and remain while
  its menu is open or dragging is active. This is the agreed target, not a
  claim that every menu/visibility behaviour is already implemented.
- Keep page title behaviour separate from body-block indentation/handles;
  title and body retain the same semantic inline capabilities and ordered history.
- Reuse current block definitions, insertion/conversion, selection, retained
  EditorSession and Core ownership. Read component source plus live usage before
  composition, and inspect pinned library public APIs before interaction changes.

### Actual owners and current editor state

| Owner | Source-reviewed current state |
| --- | --- |
| `packages/editor/src/schema.mjs` | Paragraph, H1–H6, list item, task, image, table and separator nodes; inline note reference/date atoms and link marks. Plain text blocks use schema rendering. |
| `packages/editor/src/block-definitions.mjs` | Shared declarative insertion/conversion registry and per-type placement/focus policies. |
| `packages/editor/src/replica.mjs` | Live PM/Y composition; table, task, image and date NodeViews. |
| `packages/editor/src/block-handles.mjs` | External layer inserted with `view.dom.after(layer)`, canonical-ID association, shared selection/drag and geometry observation. Clicking currently selects; do not claim a block-actions menu is wired. |
| `packages/editor/src/block-handle-drag.mjs` and `block-structure.mjs` | Existing drag integration and flat canonical block graph; preserve current operation/history owners. |
| `packages/ui/src/editor-workspace.mjs` | Retained sessions, UI adapters, task/media callbacks and shared date presentation injection. |
| `packages/editor/src/readonly-body.mjs` | Non-editable preview using the real schema and applicable NodeViews, not a second renderer/content store. |

Paragraphs, headings, bullet/numbered lists, inline tasks, images, preset tables
and separators already have implementation foundations. Selection, indentation,
conversion, formatting and block dragging already exist. A dedicated editor
component catalogue in Storybook does not yet exist; slash/formatting chrome
still needs review against the current shared component system. Do not rebuild
these capabilities from scratch or claim new visual qualification.

### Mentions and research limits

- Stage 3 T03 already approves note/date/URL references in title and body;
  P-31 keeps date mentions fixed while their display labels can change.
- `note_reference` stores page identity/label and renders inline. `date` stores
  a fixed date; the injected date NodeView supplies relative presentation.
  Link formatting exists. A unified typed-`@` discovery/insertion picker is not
  wired. Stored mention support is not proof of working search/navigation UX.
- Quotes, code blocks and embeds are absent from the current schema. Embeds
  remain deferred; do not silently add new block types or alter approved scope.
- Official Notion docs confirm hover-revealed left-margin drag/action handles;
  Superlist docs confirm block/format controls and task dragging; Craft docs
  confirm block movement and whole-table handle selection. Their live editor
  DOM was not inspected. No claim about their internal DOM/framework is made.
- ProseMirror's NodeView `dom`/`contentDOM` supports controls beside editable
  content; Tiptap documents a floating handle. These establish supported options,
  not evidence that a competitor uses either. No new dependency was selected.
- Research sources:
  - https://www.notion.com/help/writing-and-editing-basics
  - https://help.superlist.com/en/articles/22661-create-and-organize-lists
  - https://help.superlist.com/en/articles/23853-create-tasks-and-subtasks
  - https://support.craft.do/en/introduction/documents
  - https://support.craft.do/en/write-and-edit/tables
  - https://github.com/ProseMirror/website/blob/master/markdown/guide/view.md
  - https://tiptap.dev/docs/editor/extensions/functionality/drag-handle

## Retained task decisions and current UI

Durable behaviour and owner/gap detail live in
[Stage 3 UX](docs/foundation/rebuild/stage3-ux.md),
[product contracts](docs/foundation/product-contracts.md),
[architecture](docs/architecture.md) and the
[implementation plan](docs/foundation/rebuild/stage3-implementation-plan.md).

- Navigation: New task, Inbox, Today, Week, Tasks. New task is the deferred
  creation form; Inbox is standalone placement, not an undated filter. Today,
  Week and Tasks view-page layouts remain deferred to their own UX discussion.
- Focus shows incomplete due-today/overdue tasks, overdue first using Core facts.
  Notes follows and lists current-Space notes with open tasks, independent of
  the active page. Inbox and completed-only notes are excluded. Completing the
  final open task removes its group. Templates are excluded from global task
  discovery; their tasks remain authorable and ordinary/Daily Note copies eligible.
- Notes rows use SidebarNoteEntry, open directly and have persistent trailing
  shared Progress showing completed/total. No per-note disclosure or inline task
  children. Section collapse and capped lists remain. Counts read all accepted
  completion states through paginated Core task.list, not body scans or storage.
- Progress is reusable value/max/label: filled sector, 14px circle, 12px caption,
  16px line and 4px gap using Clutter tokens. Count current task state, not past
  recurring occurrences. Focus task rows use one Entry with leading Checkbox.
- Period controls: each chevron has its own raised ButtonGroup; the centre
  reset/calendar button is standalone ghost. Preserve existing sizing/callbacks.
- One task identity and location: Inbox or one note. A task can open its own
  page without another body owner. Moves preserve identity/body/history/media.
  Existing task pages reject task blocks; visual indentation is not subtasks.
- Creation foundation supports atomic task plus selected-note placement; planned
  form defaults to Inbox, offers due/time and opens the created task page.
  Invalid/trashed destinations refuse, without an Inbox fallback.
- Due is optional: undated is never overdue; date-only overdue starts next local
  day. Timed due preserves its original UTC instant and original zone for travel.
  Separate scheduled/start dates, notifications and general reminders are deferred.
- Recurrence advances/reopens the same task with body/details retained. No repeat
  Undo, completion log or separate occurrence page. Monthly original-day anchor,
  previous-valid-day for short months and skip-missed policy are approved.
- Open UI questions: recurrence controls and other frequency edges, ambiguous
  wall-time input/yearly leap-day choices, Today overdue/completed presentation,
  and task-page body restrictions. Do not reopen resolved decisions.

## Published checkpoints and evidence retained

Detailed commands, trees, parent checks and limits are archived in the
pre-compaction ledger linked above; durable records remain authoritative.

| Slice / source | Recorded evidence and limits |
| --- | --- |
| Earlier runtime `508c869c` | Historical Node24.24.0/Linux 551/551, typecheck/boundaries at that revision; not qualification of later work. See docs/development.md and run 51957195633. |
| Plan/audit `2390df20`, `4b5d18c9` | Owner/gap audit and contracts published before Core implementation. |
| Inbox `6b17a50b` | Foundation published; earlier full run 554/556 was not a clean final-tree pass. Socket helper passed separately; icon expectation aligned to approved 1.2. Socket flakiness unproven. |
| Note creation `67e8f2e3` | 96 distinct affected cases, typecheck and 465-source boundaries at its scope; no full-suite/native claim. |
| Task movement `078aa4da` | 267 distinct affected cases across scoped runs; atomic cross-Space moves, retained contexts and exact receipts. No whole-repo/native qualification. |
| Due `92f80301` | 61 distinct affected cases, typecheck and 467-source boundaries; actual packaged app/CLI/MCP and codecs included. |
| Recurrence engine `9900e2c7` | 19 distinct scoped cases, typecheck and 468-source boundaries; public library adapter and emitted delivery checked. |
| Task repeat `c4dcccec` | 32 distinct scoped cases, typecheck and 469-source boundaries; no UI/native acceptance. |
| Queries `e7e0f185` | 18 distinct scoped cases, typecheck and 470-source boundaries; first installed-query concurrent timeout retained, isolated rerun passed. No live-view/scale claim. |
| Sidebar `a5e91f88` | 24 distinct scoped cases, Storybook build, typecheck, 471-source boundaries and hook lint passed. Two packaged CLI/MCP rechecks timed out on SIGKILL including isolated retry. Browser/axe blocked then by unavailable binary/HTTP403 and fallback; no native/full-suite pass. |
| Chrome `c9c71d62`, Notes `b4d3eb50`, template exclusion `fc589178` | Published and source-reviewed; tests/builds unrun by user instruction. Earlier Notes disclosure is replaced by 37af20b7. |
| Floating sidebar merge `01368b6a` | Typecheck, 474-source boundaries, lint, Storybook build and 16 scoped integration cases at that merge; no browser/native/full-suite acceptance. |
| Caret/title `d64e3c06`, white cover button `8f366141` | Published/source-reviewed; runtime/browser/native checks and added stories/contracts unrun. Specific macOS flicker not reproduced here. |
| Daily heading/period `9c9f10bd`, separate controls/task Entry `4aab9dc9` | Published/source-reviewed; tests/builds and updated stories/contracts unrun. Later caret complaint retracted; TreeEntryLeading crossfade retained. |
| Filled Progress/Notes `37af20b7`, handoff `445b80f8` | Published/source-reviewed; all updated stories/contracts unrun. Preserve newer user chrome/cover/breadcrumb commits in ancestry. |
| Native traffic-light motion `0757ef6b`, handoff `828b1416` | Exact source/tree/expected-head publication and clean local fast-forward recorded. Source-reviewed only; no native compile or runtime checks. |

The traffic-light fix uses actual CSS transition timing/geometry for one sequenced
native motion plan, not per-frame IPC. A single panel transform and AppKit button
writer replace competing position paths. Original system buttons remain; spacing
is retained and native focus/resize reapplies the same plan. Native module/build
fingerprint and bounded bridge contracts were updated. A full native rebuild with
`npm run desktop -- --new` is required before observation. Compilation, reveal/pin
onset and velocity, fast reversal, resize stability, reduced motion, scale,
fullscreen, hover and tiling remain unverified. Do not report the fix as accepted.

## Remaining scope and exact continuation

- After this ledger publication, continue the editor block UX/component planning
  with the agreed shared handle contract. No editor code or universal-wrapper
  migration has been authorised by this ledger-only request. Discuss the next
  concrete block/control slice before coding under the Stage 3 workflow.
- Preserve the deferred task form/view-page designs and all existing pending
  peer/browser/native qualification. Standing no-tests/builds instruction means
  do not rerun those checks without new authority.
- Tags, standalone Trash UI, folder-open activity, copy-link semantics, retained
  version UX, sync/interchange and release/security/durability/scale/platform
  qualification remain separate work. Do not change sidebar naming or tokens.
- Before any eventual main merge, transfer lasting facts to existing durable
  authorities and delete this temporary ledger by normal commit; obtain explicit
  merge approval. This push is not a merge gate or release qualification.

## This documentation checkpoint

- Changed only WORK_IN_PROGRESS.md: compacted obsolete transcript/repeated status,
  reconciled Notes/progress and publication state, and recorded accepted editor
  direction plus source/research limits. Production files are untouched.
- Source review: root/foundation rules, live schema/registry/replica, shared
  handles/table NodeView, workspace date composition and relevant architecture
  contracts were inspected during this discussion. No shared component changed.
- Verification: source/diff review only; `git diff --check` passes for this candidate.
  No tests, builds, typecheck, lint, boundary, Storybook/browser or native commands.
- Publication: user explicitly authorised commit/push. Publish this one-path
  reviewed tree from the fetched expected head with [skip ci], without force.
  Record the resulting commit/reference in the user handoff; no second ledger-only
  commit is needed just to embed this checkpoint's own hash.
