# Inherited regression repair — dependency audit correction

Date: 2026-12-17 (Asia/Kolkata). Branch: `testing/inherited-regression-repair`.
Reviewed base/final-gate candidate: `f4f897a6a45eb35f31a190c9c44f299cc4d37de8`.
Main remains `45a202bef8f23fd35a6a756aba8610c3d6c204c7`, confirmed as an ancestor after deepening the shallow clone. No merge authorised.

The original objective remains repository organisation plus separately approved inherited regression repair. Completed source, approved decisions, alternatives and focused evidence are preserved in [testing records](docs/testing/README.md#repository-organisation-and-inherited-regression-repair--17-december-2026) and the [prior immutable handover](https://github.com/vigram-sivakumar/Clutter/blob/a09909887f746416721bee53b27ac79a6de09946/WORK_IN_PROGRESS.md). Do not repeat those verified investigations or treat them as a full gate pass.

## Newly observed final-gate blocker

Fresh authorised npm audits on f4f897a report critical GHSA-p4f5-76q4-ffq7 in the direct Vite 6.4.5 development dependency of the app and Unsplash Worker. Both audits exit 1; updates Worker remains clean. Earlier audits did not report this advisory. The [reviewed primary advisory](https://github.com/advisories/GHSA-p4f5-76q4-ffq7) identifies 6.4.6 as the patched version for the existing major. This is a required merge-gate correction within the approved blocker repair scope, not permission for broader dependency upgrades.

## Scoped repair and review

In an isolated checkout, npm generated the compatible Vite 6.4.6 package metadata and integrity. Both exact manifests and their lockfiles change only 6.4.5 to 6.4.6 plus the corresponding resolved archive/integrity. Preserved the original unrelated lock entries and manifest ordering; no audit-fix/force, major upgrade, application source/configuration, parser/history, native source, storage or public API changes. Existing build/Worker owners and acceptance assertions stay intact. Diff: four files, ten added/ten removed lines. Same-assistant source/diff review; no independent reviewer.

`npm ci --no-audit --no-fund` succeeded in the isolated root (700 packages) and Unsplash Worker; the existing Markdown fragment patch verified on install. npm emitted existing deprecation and unapproved optional package-install-script warnings (canvas, browser drivers, esbuild); no policy was bypassed. Patched root/Unsplash audits both pass the high threshold: respectively 12 moderate and 1 moderate, no high/critical. Updates audit: zero. Worker Vitest: 2 suites/116 tests passed. App `npm run build --workspace=apps/app` passed with Vite 6.4.6 (existing large-chunk warnings retained).

The full portable gate on clean f4f897a is still running in the original checkout. It passed tooling and architecture stages and entered unfiltered Vitest. It is no longer the final dependency candidate and cannot establish acceptance of this patch. Do not mutate that checkout during its run. Collect the exact outcome, then prepare a clean committed patched candidate with this ledger retired and run the full gate again. All native/macOS, hosted final-candidate and actual Tauri/WebKit interaction evidence remains pending. The browser workflow page is signed out; the connector lacks workflow dispatch. Sign-in or owner dispatch will be necessary after the concrete candidate is ready.

Next: finish and inspect patched build evidence, commit the scoped correction, retire this temporary ledger in a normal candidate commit, then run the exact-candidate full portable gate and audits. Restore the ledger if final verification uncovers more work. No acceptance or merge readiness claimed.
