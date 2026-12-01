# UI and feature boundaries

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not change runtime behaviour to resolve a discrepancy in this draft.

## Contract summary

UI composes presentation and interaction using existing facades, read models and injected capabilities. It does not own canonical Markdown persistence, construct application services or rederive domain membership. Editor state, document history and native input are distinct from durable source; presentation and CSS are not logical selection owners. See [application](application.md), [read models](read-models.md), and [navigation](navigation.md).

## Reconciliation before cutover

Reconcile feature entrypoints against [AppShell](../../apps/app/src/app/AppShell.tsx), [PageHost](../../apps/app/src/app/layouts/page/PageHost.tsx), and existing editor/table contracts. The permanent collection scrolling, CM6 layout and strikethrough rules remain in [CLAUDE.md](../../CLAUDE.md) until the coordinated governance migration. Product/editor/design-system specifications remain pending; preserve distinctions between source selection, single-string compact display, rich card rendering and read-only reference editor. Do not introduce a second parser, renderer or event owner. No new UX is authorised.

## Existing specification extraction

The following preserves the original section of the [frozen specification](../architecture-specification.md), including historical wording and examples, with relative decision links adjusted for this location. These are temporary working blocks; reconcile every API and clause before replacing the original.

## 12. UI / Features

### Responsibilities
Render the product; dispatch user actions to `PageOperations`/`FolderOperations`/`NavigationRouter` via props.

### Public API
N/A in the subsystem-contract sense — this is the consumer, not a service with a contract other code depends on. The contract runs the other direction: every feature component's props are typed against the facade interfaces above.

### Internal collaborators
Shared `components/` primitives; `VaultQuery` (constructed once, passed down — never `new VaultQuery(vault)` inside a component body).

### Lifecycle
Standard React component lifecycle; no special rules beyond receiving facades as props/context rather than importing `Application` directly.

### Invariants
No feature component imports a concrete application-layer class; all receive typed facade references from `PageHost`/composition.

### Concurrency model
N/A (React's own scheduling).

### Ownership
Owns presentation only.

### Extension points
New features are new folders under `features/`, following the existing callback-prop pattern.

### Testing strategy
Component tests with mock facades (`PageOperations`/`FolderOperations` test doubles implementing the same interface) — never a real `Application` instance in a UI unit test.



## Accepted shell integration and presentation boundaries

The [combined shell acceptance](../archive/legacy/sidebar-final-integration-progress.md) supersedes individually pending sidebar-sort, native-menu and worker-tuning candidates. Preserve existing startup session ownership and remove the obsolete fixed sidebar startup preference. Tasks selected tab is store-controlled with no AppLayout mirror (see [Tasks](../product/tasks.md)); Search is an overlay launcher before Create, not a persisted sidebar tab. Global/native Create entrypoints share workflows, not duplicate services. Existing sort observation invalidates the relevant membership presentation without parallel local-version state. Native Settings menu subscribes once per mount, uses current availability/callback and cleans late registration (see [Settings](../product/settings.md)). Historical shell branches are evidence, not active work to restart.

The accepted architecture simplification keeps a single capability owner and coherent read surface across UI. The earlier frozen UI test strategy's "never a real Application instance" wording needs qualification: real application integration tests and native/package checks are required where lifecycle/authority is the invariant; isolated component tests still use suitable doubles. Do not weaken integration coverage to match an old unit-test example.

[PDF runtime](../../apps/app/src/features/pdf/pdfRuntime.ts) is loaded on demand through [pdfWorker.ts](../../apps/app/src/features/pdf/pdfWorker.ts). One shared module promise, not shared documents; configure worker before opening, cold cancellation prevents task creation, warm opens start synchronously, destroy cancels the actual task and rejected module load can retry. Preserve shared rendering and editor cache lifetime, not static PDF import on Markdown startup. See [M4b PDF acceptance evidence](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L1016-L1029); exact thumbnail/cache/renderer consumers still need their full source/test crosswalk.
