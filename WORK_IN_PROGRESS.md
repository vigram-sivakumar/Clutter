# Work in progress — Space foundation checkpoint

Temporary branch handover. Follow [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).
Permanent authorities remain the architecture, contracts and scoped records.

## Objective and current phase

The user authorized creation timestamps to be stored and accessible through
Core, CLI and MCP, hidden in graphical UI, followed by a branch push.
The implementation is complete, source-reviewed, verified and published.
Desired behavior is approved; final user acceptance and the qualifications
listed below remain distinct from automated verification.

The checkpoint also publishes the earlier implemented Space workflows,
settings, ID/copy toast, stylesheet organization and installed CLI/MCP work on
which this slice depends. No folder implementation or main merge was requested.

## Git and publication

- Branch is `work/structured-ui-shell`.
- Original task baseline is `8a786051f9fd59d7bfed46e68156393f0f3d4427`.
- Previous published checkpoint was `3d8d58a784b170162352f46ed0ea520f68bdcebb`.
- Reviewed and published implementation is
  `8e308d4bb99fcf990c883e5aaf0e77f107e445b3`, containing the 91-file checkpoint.
  The normal push to `origin/work/structured-ui-shell` succeeded.
- Main at the independent Markdown checkout was read-only, clean and unchanged
  at `06007769a6b6ce950bf464fcd2807b384b9ec8a2`.
- This documentation-only follow-up records the published result and replaces
  completed task detail with links. Full prior handover detail is retained in
  the published implementation commit. No tested source changes follow it.
- Keep this ledger on the task branch. Before any approved main merge, transfer
  enduring evidence, remove the ledger in a normal commit and verify the exact
  clean candidate as required by the lifecycle. No merge permission is implied.

## Approved decisions and implementation

- One app-managed SQLite content database per local profile contains multiple
  logical Spaces, immutable media references, saved content and receipts. Cache
  is rebuildable; navigation and Space history belong to each window.
- UI, CLI and MCP share the Core catalogue and one runtime writer. Installed
  connection discovery, private credentials, read-only access and revocation
  use the same profile. Terminal context remains separate from window selection.
- Profile Core assigns canonical UTC ISO `createdAt` when creating a Space.
  Schema 10 persists it in both the Space and creation receipt. Retries, rename,
  avatar changes and reopening retain that original value. Request schemas do
  not accept client-supplied creation dates or date edits.
- Historical dates are unknown and return null. The migration never substitutes
  upgrade time for the original creation time, and extends old metadata receipts
  transactionally. Direct storage fixtures may also represent unknown dates;
  product creation uses Core's clock.
- CLI readable output includes creation time; JSON and named MCP return the
  same field. The graphical UI does not display the date.
- Settings shows the selected Space ID beneath its name, using main's Location
  row layout. The ghost copy button stays a copy icon. Main's imported Toast
  and provider show `Space ID copied to clipboard` at bottom-center only after
  clipboard success. Main CSS is preserved; React imports and central stylesheet
  registration adapt to Structured. Overlay owns the toast host's modal admission.
- Permanent deletion requires the exact current name and removes scoped data
  and unshared files. Matching windows close. If all windows showed the deleted
  Space, keep the initiating UI window, or first connected window for CLI/MCP;
  use its own MRU available Space, then first listed Space, then Welcome.

## Owners and enduring evidence

| Concern | Owner and record |
| --- | --- |
| Rules and result validation | `packages/core/src/contracts.ts`, `profile-spaces.ts`; [architecture](docs/architecture.md) |
| SQLite, migration, receipt preservation | `packages/desktop-runtime/src/sqlite-schema.ts`, `sqlite-store.ts`; [storage record](docs/foundation/rebuild/space-storage-research.md) |
| Human CLI and MCP | runtime `cli.mjs`, `stdio.ts`, official SDK adapter; [usage](docs/development.md#cli-and-mcp-space-commands), [interface record](docs/foundation/rebuild/cli-mcp-interface-research.md) |
| Window identity, MRU and deletion | existing runtime lifecycle/state owners and shared UI guards; [architecture](docs/architecture.md#window-disposition-after-space-deletion) |
| UI, styles and current capability scope | shared Settings/Toast components, App.css/base.css/Editor.css; [checkpoint](docs/foundation/START-HERE.md) |

## Verification

Verification ran on the worktree committed as the implementation revision above.
The follow-up changes only this ledger.

- Pinned Node 24.22.1 through `tools/test.mjs` passed **306 tests**, with zero
  failures, cancellations or skips. The local-only final log is
  `clutter-created-at-verified-oi2n5yrr.log` in the system temporary directory.
- `npm run typecheck`, `npm run check:boundaries` (356 shared source files),
  unstaged/staged whitespace checks and signed macOS build verification passed.
  No existing dependency versions changed.
- Tests cover assigned dates, retries after the clock changes, immutable metadata
  through rename/avatar/reopen, rejected date inputs, legacy schema upgrades,
  and full rollback when an old metadata receipt is invalid.
- Actual CLI and named MCP processes expose identical timestamps and replay
  creation exactly. A signed-bundle smoke check independently confirmed the
  UTC timestamp, same-operation replay and cross-client result.
- The corrected welcome regression captures the actual first-run response and
  verifies its timestamp in subsequent CLI/MCP lists. Settings asserts that the
  timestamp is absent from visible text. Existing multi-window data deletion,
  UI save/protection and editor regressions remain green in the full run.
- Earlier scoped Chromium checks at 1100/640 widths verified ID typography,
  truncation, copy placement, unchanged icon and main's bottom-center toast.
  Clipboard was controlled in those browser checks. Native OS clipboard
  presentation was not observed. Prior native startup executed the real frontend
  against an isolated profile; physical multi-window deletion remains unobserved.
- Tests and bundle checks used synthetic temporary profiles. The user's existing
  profile and running app were preserved. Rebuild/restart the dev session normally
  to load a changed Core/runtime; do not stop it through an unsafe process kill.

## Remaining scope and next action

- User review of this published checkpoint, then folder workflow design and
  implementation through the same Core/CLI/MCP path. Reuse main's real UI
  components and agree new folder UX before coding that stage.
- Explicitly targeted visible-window switching commands, graphical CLI
  installation, individual integration identities/restrictions, export/restore,
  cross-Space transfer and cloud sync remain future capabilities.
- Windows installed support, release notarization, broader security/durability
  qualification and the outstanding native acceptance scopes remain open.
  See [native progress](docs/foundation/NATIVE-TEST-PROGRESS.md) and the existing
  [stage plan](docs/foundation/rebuild/stage3-implementation-plan.md).
