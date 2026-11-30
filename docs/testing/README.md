# Testing and verification

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. The existing rulebook, decisions and review gates remain binding. No new approval or release is inferred.

## Test boundaries

| Layer | Owner / evidence |
| --- | --- |
| App unit, integration and full-stack suites | [Vite/Vitest configuration](../../apps/app/vite.config.ts), colocated test/spec files |
| Native Rust and permission checks | Native Cargo workspace; focused release checks below |
| Real Tauri/WebKit UI and filesystem | Separate [automation workspace](../../packages/automation/AUTOMATION.md), packaged/manual acceptance |
| Architecture | [Engineering](../engineering/README.md) static policy plus semantic integration review |

The older [apps/app testing guide](../../apps/app/TESTING.md) describes app tests as unit-only and includes a workspace-level test:run command. This is incomplete: current source includes integration/full-stack tests, and test:run is defined in the root [package.json](../../package.json), not [apps/app/package.json](../../apps/app/package.json). Keep the existing automation boundary, selectors and native acceptance contract; reconcile the stale guide before retirement.

## Root commands

```bash
npm ci
npm run build --workspace=apps/app
npm run test:run
npm exec --workspace=apps/app -- vitest run <affected-paths>
```

The root postinstall applies the guarded parser correction; an install with scripts disabled requires explicit correction before build/test. Vitest uses forks with eight workers because timezone tests modify process.env.TZ; it retains the existing environment, setup and inclusion patterns. See [test tuning evidence](../test-performance-progress.md). Do not convert to threads, change timeouts, skip tests or assume count equality proves runtime equivalence.

## Required acceptance

Follow [rulebook §7](../implementation-rules.md#7-mandatory-architecture-and-regression-gate-all-contributors-and-ai-agents). Record exact SHA, commands, outcomes, warnings, failures and missing checks. The native table/editor regression contract is mandatory for applicable runtime changes. Source review, DOM simulation and static policy cannot certify native caret, selection, focus, clipboard, IME, geometry or filesystem behaviour. Architecture/release gates are distinct from this app suite. [Asset drag/drop test evidence](asset-drag-drop.md) stays intact. Final verification of the documentation migration has not been executed.
