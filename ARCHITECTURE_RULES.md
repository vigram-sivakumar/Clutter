# Clutter implementation boundaries

This replaces governance for the retired CM6/Markdown application. The user explicitly
authorized a clean rebuild, including old persistence, UI controllers, tests and docs.
Read [architecture](docs/architecture.md) and [current checkpoint](docs/foundation/START-HERE.md).

- One SpaceService owns page/task/media semantics and accepted revision decisions.
  UI, CLI and MCP are peer command clients; none owns another save implementation.
- Core depends only on portable contracts/ports. Node/SQLite/filesystem, React and
  native framework imports do not belong in Core.
- Editor owns PM/Y bindings, schema, history and codecs. React owns surrounding UI.
  They do not reconcile the same editable subtree or keep duplicate body state.
- View, editing context, page and window lifetimes differ. Navigation can detach/cache or evict a
  view resource; it does not discard the context or bypass protection of an inactive page.
- Desktop runtime owns storage/assets/transport/discovery mechanisms. Native Rust
  only composes OS/window mechanisms. There is no second native semantic Core.
- New product code imports neither research/docs nor retired implementations.
  No compatibility façades, parallel old/new writers or migration bridge.
- Renderer dependencies include required styles/assets and their build/export
  paths. Verify their delivery in the emitted app under the existing
  [integration evidence review](docs/foundation/AGENTS.md#integration-evidence-required-for-completion).
- Use exact checked-in external dependency graphs. No generated bundles, caches,
  private sessions, credentials or real notes enter source control.
- Tests/native evidence apply only to their actual scope. Disposable development
  storage is not installed durability/security/scale/distribution qualification.

`npm run check:boundaries` checks source dependency directions and retired graph
absence. Behavioral tests validate actual Core, storage, views and peer clients.

- Routine UI operations are scoped to their request/destination. Do not introduce
  a normal window-wide busy/disabled/read-only cycle. Keep stable pane hosts and
  prepare actual editor surfaces before revealing layout/content. Preserve durable
  recovery registration, current intent/focus and all-operation close barriers.

## Branch-local task recovery and merge gate

The root `WORK_IN_PROGRESS.md` ledger is a temporary coordination artifact, not
a product, architecture or persistence authority. The full mandatory
[lifecycle in the implementation rulebook](docs/foundation/AGENTS.md#task-ledger-and-ai-handover)
governs creation before substantial work, automatic updates, evidence-based
recovery and inclusion in related authorized commits. Apply it alongside the
one-Core architecture and completion review. It does not grant write,
commit, push or merge permission. Transfer enduring facts to their existing
permanent owners, resolve or explicitly exclude outstanding work, delete the
ledger in a normal commit and verify the exact merge candidate. Never merge
the ledger into main, rewrite history to hide it or merge without user approval.
