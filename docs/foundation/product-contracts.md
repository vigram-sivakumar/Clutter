# Product contracts

Status: product direction confirmed in the 2026-11-14 discussion, with P-36 access
UX confirmed2026-11-16; technical
mechanisms are selected in [current architecture](../architecture.md), while implementation and qualification limits remain explicit. See the scope and behaviour details
in [product behaviour](product-behaviour.md) and [sync and portability](sync-and-portability.md).
These contracts describe the target, not today's application.

The latest stage3 interaction decisions are consolidated in
[Stage3 UX](rebuild/stage3-ux.md). They include final corrections and deferred scope;
use the [checkpoint](START-HERE.md) and [verification record](NATIVE-TEST-PROGRESS.md)
for implementation and test status.

## Product principles and release boundary

Clutter is a local-first notes app. App, CLI and MCP are core interfaces over one
shared Space command API. macOS ships first with shared code and platform
boundaries ready for Windows. There is no Clutter-hosted service initially.

Local editing, tasks, history, multiple views and image/PDF embeds belong in the
initial architecture. Opt-in iCloud/Google Drive sync is desired, subject to
qualification per provider. Live multi-person editing and sharing roles are future
cloud-service capabilities, not initial qualification gates. Automatic backups
and encrypted Spaces are not initial features. Math, diagrams and drawings are
outside the planned content scope.

One source of truth means one owner per fact/rule, not a ban on historical versions,
recovery records or revision-tagged projections. Migration/implementation effort
is visible for planning with zero influence on architectural selection.

## Requirements

| ID   | Contract                                                                                                                                                                                                                                         |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P-01 | Stable entity/view identities survive rename/move. Copy creates new identities; reference and restore policies are explicit.                                                                                                                     |
| P-02 | App, CLI and MCP use one shared capability API, validation and access boundary. Headless use works without a window.                                                                                                                             |
| P-03 | Keyboard, selection, Enter/Shift+Enter, Tab/Shift+Tab, deletion, clipboard and undo/redo are reliable on actual macOS/WKWebView.                                                                                                                 |
| P-04 | Tabs, panes and windows are views of the same accepted document state with local cursor, selection, scroll and focus.                                                                                                                            |
| P-05 | Interactive undo is document/context scoped, survives tab switches and cannot silently undo independent local-context changes. Remote snapshot replacement has an explicit history-rebase/reset contract.                                        |
| P-06 | Pending, accepted, recovery-protected and durable work are distinguishable. Failed/uncertain writes never become an unqualified saved indicator. Local durability and provider sync status are separate; local saves do not wait for networking. |
| P-07 | Closing views, removing Spaces or losing access cannot discard unprotected pending work.                                                                                                                                                         |
| P-08 | Missed/duplicate/out-of-order notifications trigger revision reconciliation, not silent divergence.                                                                                                                                              |
| P-09 | External AI uses CLI/MCP for documents, tasks and metadata with guarded writes, including headless use.                                                                                                                                          |
| P-10 | Documented native interchange preserves supported semantics/IDs/assets; Markdown conversion reports losses.                                                                                                                                      |
| P-11 | Search, backlinks, collection/task views are derived, revision-tagged and rebuildable.                                                                                                                                                           |
| P-12 | Current, historical, pinned, trashed and recovery-held asset references govern retention and collection.                                                                                                                                         |
| P-13 | Logical removal to Trash, restoration and permanent deletion propagate to affected views and owned tasks when placement is implemented. Folders have one recoverable Trash state; logical removal and irreversible purge are distinct. Already-open notes remain in their tabs/panes in read mode with a Trash page banner, including inherited Trash. See [Open notes in Trash](rebuild/stage3-ux.md#open-notes-in-trash--20-december-2026) for the approved UX; presentation remains deferred. |
| P-14 | Tabs have independent navigation; focused UI context determines command targets; headless commands name targets explicitly.                                                                                                                      |
| P-15 | Layout/preferences persist separately and never hold the only pending content.                                                                                                                                                                   |
| P-16 | Same-device app/CLI/MCP processes coordinate through one local Space authority. No independent competing window writers.                                                                                                                         |
| P-17 | App/CLI/MCP support retained version inspection, comparison, pinning, export and guarded restore as a new revision.                                                                                                                              |
| P-18 | Undo, version history, recovery and backup are separate. Pins survive automatic cleanup; automatic backups are deferred with a consistent snapshot boundary reserved.                                                                            |
| P-19 | Future cloud service supports live multi-person editing; initial sync uses whole-document winner selection with retained overwritten versions, not automatic merging.                                                                            |
| P-20 | Future individual-page sharing supports viewer/commenter/editor without sharing the whole Space. Public publishing is deferred; current local/tool authorization still applies.                                                                  |
| P-21 | Local/offline work survives restart. Qualified provider sync converges deterministically, preserving received overwritten states in history. Pending transfers survive restart and replay is idempotent.                                         |
| P-22 | Versioned schemas/protocols support validation, migration and safe refusal of unsupported content.                                                                                                                                               |
| P-23 | Keyboard-only accessibility, visible focus, screen-reader semantics and native input/IME are first-class requirements.                                                                                                                           |
| P-24 | AI/network/tool access is explicit. Provider sync is opt-in in settings; no implicit Clutter-hosted backend.                                                                                                                                     |
| P-25 | Notes/tasks own arbitrary typed custom properties. Collections expose predefined fields, not columns inferred from custom labels/types.                                                                                                          |
| P-26 | Tasks are identity-bearing entities with page content, standard fields and exactly one location: a note or independent inbox.                                                                                                                    |
| P-27 | Task move/copy/delete/archive rules preserve single location and identity correctly; indentation never creates subtasks.                                                                                                                         |
| P-28 | Repeating tasks retain the same task/page identity, body, details and link; completion advances the due date and leaves/reopens the task as incomplete (26 December 2026, Superlist model). Completing only advances the due date; no repeat-specific Undo or completion-history feature (27 December 2026). Existing root revisions/receipts remain. |
| P-29 | Templates are copied on application; no continuing link or update propagation. Ordinary note creation in a Notes folder uses its active default template; Empty note and explicitly supplied content/properties bypass that default. The Notes creation dropdown offers Empty note, New folder, From template, then Default template. Notes folder menus offer Empty note, New subfolder, From template. In Templates (root or folder), Empty template and From template create template-role pages in the selected location, with no default template group or default-template setting. Applying a template never changes its source or a folder's default.                                                                                                                                                                   |
| P-30 | Selected text/blocks can become pages with reference links left behind. Live page embeds are read-only and open the original for edits.                                                                                                          |
| P-31 | Date mentions store fixed dates with relative labels. The current Tasks milestone has one optional due date with optional time; separate scheduled/start dates and task notifications are deferred (26 December 2026). General block reminders remain future scope. |
| P-32 | Note archive suppresses its tasks/reminders; restoration resumes future reminders without replaying missed ones.                                                                                                                                 |
| P-33 | Deleting a commented block removes its discussion from current content; undo/version restore recovers both. Comments must never silently reanchor to unrelated text.                                                                             |
| P-34 | Initial media scope includes images and PDFs. Math, diagrams and drawings are outside planned scope.                                                                                                                                             |
| P-35 | Domain, persistence, provider sync and API policy remain independent of macOS-specific integrations so Windows does not require a structural rewrite.                                                                                            |
| P-36 | Connect an integration once per local user/device with access to all current and future local Spaces by default. No separate Space codes or repeated Space prompts; optional restrictions are advanced settings. Command capabilities remain those authorized for that integration. |
| P-37 | Greenfield rebuild: no existing users/data need migration. No legacy format/API compatibility, converters, staged rollout or dual-write cutover required. Initial schema quality, future versioning, backup/recovery and portability remain requirements. |
| P-38 | One shared web UI/editor and product interaction implementation across Mac, Windows and future browser host; no duplicated per-OS native feature UI. Core/command ownership stays single for UI/CLI/MCP. |
| P-39 | Mac first with shared modules free of OS/framework assumptions from the start. Windows/browser add explicit adapters and platform testing rather than repo restructuring or feature rewrites. Separate wrapper families require a demonstrated benefit to justify extra maintenance. |

| P-40 | Windows contain tabs; each tab owns its split layout of note panes. Ordinary note opening navigates the active pane within the current tab and records Back/Forward history; it does not implicitly create or switch top-level tabs. Explicit menu actions open a note in a new tab, or in a split pane within the currently active tab. Split panes may show different notes or independent views of the same note. Switching tabs retains each tab's own layout/navigation state. Shared content uses one Space authority; caret/selection/scroll/history contexts remain view-local. |

| P-41 | Routine note switching should feel natural, without blanking, flicker or a loading message. Reuse retained note contexts and preserve unaffected split panes; make destination content ready before replacing the current view. This is a UX requirement, not a measured performance result. |

| P-42 | Open in split is disabled by default when the requested note is currently displayed in any pane of the current tab. History/retained contexts and other tabs/windows do not block it. A shared allowDuplicateNoteInTab option can enable same-note splits; the coordinator enforces admission as well as the menu. New tab explicitly creates a tab. New window opens the note in another Clutter window sharing the Space authority, with independent navigation/editing contexts. It does not require an independent application process or data owner. Normal opening/Back/Forward continue P-40; no new implicit existing-pane routing is introduced. |

## Specification completion

The product-behaviour document owns the detailed rules behind P-25 through P-33.
The sync document owns cross-device scope and the distinction from local API
concurrency. Do not infer a full Notion-style database product from typed properties.

For each new capability, cover the relevant editor matrix across text/blocks, positions, nesting,
forward/backward selections, modifiers, widgets/tables, composition and focus.
Engine defaults and older Markdown indentation rules are evidence, not automatic
new-product decisions.

The user has settled the listed product directions, not every UX detail or storage
mechanism. Retention budgets, field vocabulary/default visibility, task-aware
cross-device consistency, provider winner ordering, comment delivery phase and
performance budgets remain explicit design work for the relevant feature.

## Editing-model clarification — 2026-11-14

The user clarified that the earlier Markdown app was a reference for UX rather
than a complete interaction template for the structured editor. The
[initial interaction catalogue](editor-interaction-spec.md) distinguishes shared
reliability and Clutter semantics from model-specific proposals.
Model-specific Enter/Tab/Backspace/selection rules are evaluated for UX rather
than required to reproduce current Markdown mechanics. This clarification does
not waive reliable selection, identity, undo, accessibility or preservation.

P-36 remains the product access requirement. Its implementation boundary is
recorded in [architecture](../architecture.md); installed security qualification
remains open.

P-37 defines the greenfield scope. The [working rules](AGENTS.md) apply it to
implementation and handover.

P-38/P-39 ownership, browser limits and conformance requirements: [shared platform contract](shared-platform-contract.md).
