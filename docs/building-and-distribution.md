# Building and distributing Clutter

Approved compatibility path for release diagnostics and historical links. Follow the [current build, updates and publication contract](distribution/release.md), including separate prepare and publish gates. The [original runbook](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md) and [byte-identical historical archive](archive/legacy/building-and-distribution.md) retain all original evidence. No release or verification is authorised by this pointer.

## The commands

[Current contract](distribution/release.md#commands-and-gates) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#the-commands).

### Development: `npm run tauri dev` and `npm run dev:sandbox`

[Current contract](distribution/release.md#commands-and-gates) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#development-npm-run-tauri-dev-and-npm-run-devsandbox).

### Local install: `npm run tauri build`

[Current contract](distribution/release.md#commands-and-gates) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#local-install-npm-run-tauri-build).

### Sharing with testers: `npm run build:share`

[Current contract](distribution/release.md#commands-and-gates) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#sharing-with-testers-npm-run-buildshare).

### Mac App Store: `npm run build:appstore`

[Current contract](distribution/release.md#commands-and-gates) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#mac-app-store-npm-run-buildappstore).

### The app icon, and why packaging needs Xcode 26 or later

[Current contract](distribution/release.md#build-and-bundle-checks) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#the-app-icon-and-why-packaging-needs-xcode-26-or-later).

## Atomic saves everywhere

[Current contract](distribution/release.md#filesystem-and-atomic-write-release-gates) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#atomic-saves-everywhere).

## Where atomic saves cannot save (measured)

[Current contract](distribution/release.md#filesystem-and-atomic-write-release-gates) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#where-atomic-saves-cannot-save-measured).

## Versioning policy

[Current contract](distribution/release.md#exact-release-provenance-and-version-contract) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#versioning-policy).

## Checks

[Current contract](distribution/release.md#commands-and-gates) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#checks).

## Release checklist and verification baseline

[Current contract](distribution/release.md#legacy-release-checklist-disposition) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#release-checklist-and-verification-baseline).

### Audit baseline (2026-10-31, HEAD `ca01d9da`, read-only audit before any change)

[Current contract](distribution/release.md#evidence-levels-and-historical-acceptance) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#audit-baseline-2026-10-31-head-ca01d9da-read-only-audit-before-any-change).

### Attended packaged sandbox run (2026-11-01, HEAD `683c8a2e` bundle, fresh identity `com.clutter.sandboxfresh`)

[Current contract](distribution/release.md#evidence-levels-and-historical-acceptance) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#attended-packaged-sandbox-run-2026-11-01-head-683c8a2e-bundle-fresh-identity-comcluttersandboxfresh).

### Sandbox acceptance milestone: closed for the workflows tested (2026-11-01)

[Current contract](distribution/release.md#evidence-levels-and-historical-acceptance) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#sandbox-acceptance-milestone-closed-for-the-workflows-tested-2026-11-01).

### Packaged sandbox run (2026-11-01, HEAD `683c8a2e`): the first level-3 evidence since the 22-check run

[Current contract](distribution/release.md#evidence-levels-and-historical-acceptance) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#packaged-sandbox-run-2026-11-01-head-683c8a2e-the-first-level-3-evidence-since-the-22-check-run).

### After the Phase 1 hardening (2026-10-31, HEAD `45bdae00` plus this document)

[Current contract](distribution/release.md#evidence-levels-and-historical-acceptance) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#after-the-phase-1-hardening-2026-10-31-head-45bdae00-plus-this-document).

### Where each accepted change stands (HEAD `9cf10350`, 2026-11-01)

[Current contract](distribution/release.md#evidence-levels-and-historical-acceptance) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#where-each-accepted-change-stands-head-9cf10350-2026-11-01).

### Baseline (2026-10-29, HEAD `927c0e64`)

[Current contract](distribution/release.md#evidence-levels-and-historical-acceptance) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#baseline-2026-10-29-head-927c0e64).

### Checklist

[Current contract](distribution/release.md#legacy-release-checklist-disposition) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#checklist).

### Still pending, in a real sandboxed app

[Current contract](distribution/release.md#evidence-levels-and-historical-acceptance) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#still-pending-in-a-real-sandboxed-app).

### The 14 known TypeScript failures

[Current contract](distribution/release.md#evidence-levels-and-historical-acceptance) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#the-14-known-typescript-failures).

### Working tree

[Current contract](distribution/release.md#evidence-levels-and-historical-acceptance) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#working-tree).

### Re-running the sandbox suite

[Current contract](distribution/release.md#evidence-levels-and-historical-acceptance) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#re-running-the-sandbox-suite).

## Bundle identifier migration (2026-11-06)

[Current contract](distribution/release.md#signing-and-migration-gates) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#bundle-identifier-migration-2026-11-06).

## Direct Create Space permission flow — 25 November 2026

[Current contract](distribution/release.md#signing-and-migration-gates) · [Original evidence](https://github.com/vigram-sivakumar/Clutter/blob/1ea9c018116b89914b2e265a7377ebe653af3b92/docs/building-and-distribution.md#direct-create-space-permission-flow--25-november-2026).
