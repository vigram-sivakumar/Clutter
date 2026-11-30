# Composition root and application lifecycle

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not change runtime behaviour to resolve a discrepancy in this draft.

## Contract summary

Application wires concrete services and shared collaborators, attaches them only when prerequisites exist and coordinates Space startup, quiescing, draining and sealing. Do not reintroduce policy duplicated in composition. The shared InFlightPaths instance serves Gate, Sync and admitted ingress. Application owns lifecycle admission and active-work tracking; existing facades own domain operations. See [platform](platform.md), [application](application.md), [persistence](persistence.md) and [spaces and workspace](spaces-and-workspace.md).

## Reconciliation before cutover

[Application](../../apps/app/src/core/application/Application.ts) constructs one InFlightPaths, EffectivePageState, TagOperations and MediaImports. `open(options: { startup?: StartupBehavior } = {})` accepts `last-opened-note` or `todays-note`; the original future-strategy wording is stale, but do not invent the proposed empty-workspace option. Source admission states are `open`, `quiescing`, `sealed`; preserve revalidation and refusal for queued work, root loss, registered continuations and final drain. Tag/Archive cleanup and media ownership were clarified in M5; reconcile the full accepted ledger and actual consumers before replacing the original wiring contract. Do not turn the composition root into a second facade.

## Existing specification extraction

The following preserves the original section of the [frozen specification](../architecture-specification.md), including historical wording and examples, with relative decision links adjusted for this location. These are temporary working blocks; reconcile every API and clause before replacing the original.

## 11. Composition Root

### Responsibilities
Construct every subsystem in the correct order and wire dependencies. Own nothing else.

### Public API

```ts
+ class Application {
    static async bootstrap(rootPath: string): Promise<Application>;
    attachVault(vault: Vault): void;
    async open(): Promise<void>;
    close(): void;

    readonly vault: Vault;
    readonly workspace: Workspace;
    readonly pageOperations: PageOperations;
    readonly folderOperations: FolderOperations;
    readonly navigation: NavigationRouter;
  }
```

Field names `pageOperations`/`folderOperations` (not `pages`/`folders`) — matches the implementation, which used these names throughout and predates this spec's `pages`/`folders` wording. Corrected here rather than renaming shipped, working code with no functional reason to change (see the Architecture v1.0 audit).

### Lifecycle
`bootstrap(rootPath)` — constructs Platform + Vault Ingest; runs the initial scan and build; calls `attachVault(vault)` internally, now that a real `Vault` exists. It performs no Daily-Notes-specific work at all ([ADR-019](../adr/019-retire-boot-time-daily-note-scaffolding.md) retires the boot-time directory scaffolding ADR-014/ADR-017 disclosed as temporary — Daily Note folder materialization now happens entirely at persist time, see §6's `PageOperations.persistDraft`/`DailyNoteService.ensureFolderChain`); `attachVault()` still runs inside `bootstrap()` regardless, since `open()` needs `pageOperations` constructed before its resolve-or-draft call can run. `attachVault(vault)` — constructs `PageOperations`, `FolderOperations`, `NavigationRouter`, `Sync`, and `WelcomeContentService` ([ADR-067](../adr/067-first-run-welcome-content-is-installed-once-into-the-first-space.md), §6a). Kept as its own callable method (matching a named, testable construction seam) even though `bootstrap()` is its only caller today. `open()` starts the watcher and resolves today's note — the real page if the scan found one, otherwise an unpersisted draft at its deterministic path, computed at call time rather than read from a bootstrap-time field ([ADR-019](../adr/019-retire-boot-time-daily-note-scaffolding.md)). `close()` stops the watcher and tears down subscriptions.

### Invariants
- This is the only file in the codebase that imports `LocalFileSystem`/`LocalFileSystemWatcher` concretely — everything else imports the interface types.
- No conditional business logic — the only branch allowed here is `open()`'s "does the vault already have today's note, real page or draft," which is a resolve-or-draft ordering question ([ADR-017](../adr/017-draft-page-lifecycle.md)), not a product rule. This is also the one documented seam for a future startup-strategy branch ([ADR-019](../adr/019-retire-boot-time-daily-note-scaffolding.md)) — not yet implemented.
- No object is constructed more than once for the same purpose (the two-phase split exists precisely so the pre-Vault and post-Vault construction needs are each satisfied by exactly one instance, not two overlapping ones).

### Concurrency model
N/A — construction is sequential and awaited; no concurrent construction paths exist.

### Ownership
Owns wiring. Explicitly must never own a capability's implementation.

### Extension points
Swapping Platform implementations, or adding a new top-level subsystem, both happen here and only here.

### Testing strategy
An integration test that calls `bootstrap()` + `attachVault()` + `open()` against the in-memory Platform doubles and asserts every expected object is constructed exactly once (this test is what makes the "no duplicate construction" invariant enforceable, not just documented).

