# Testing and verification

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. The existing rulebook, decisions and review gates remain binding. No new approval or release is inferred.

## Test boundaries

| Layer | Owner / evidence |
| --- | --- |
| App unit, integration and full-stack suites | [Vite/Vitest configuration](../../apps/app/vite.config.ts), colocated test/spec files |
| Native Rust and permission checks | Native Cargo workspace; focused release checks below |
| Real Tauri/WebKit UI and filesystem | Separate [automation workspace](../../packages/automation/AUTOMATION.md), packaged/manual acceptance |
| Architecture | [Engineering](../engineering/README.md) static policy plus semantic integration review |

The app package runs colocated unit, integration and full-stack tests with Vitest; real Tauri automation belongs to the separate automation workspace. The [root package.json](../../package.json) defines `test:run`, while [apps/app/package.json](../../apps/app/package.json) defines `test` (Vitest). The [app testing entrypoint](../../apps/app/TESTING.md) delegates to this guide. The [original package guide](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/apps/app/TESTING.md) remains historical evidence, not a second current test contract.

## Root commands

```bash
npm ci
npm run build --workspace=apps/app
npm run test:run
npm exec --workspace=apps/app -- vitest run <affected-paths>
```

The root postinstall applies the guarded parser correction; an install with scripts disabled requires explicit correction before build/test. Vitest uses forks with eight workers because timezone tests modify process.env.TZ; it retains the existing environment, setup and inclusion patterns. See [test tuning evidence](../archive/legacy/test-performance-progress.md). Do not convert to threads, change timeouts, skip tests or assume count equality proves runtime equivalence.

## Portable and native verification

The binding authoring policy lives in the [implementation rulebook §7](../engineering/implementation-workflow.md#portable-first-test-authoring-and-execution). The following commands are orchestration entry points; they do not change the existing test inventory or acceptance criteria.

From a clean, committed checkout on Linux or macOS, install locked dependencies using the repository's supported Node version, npm, Git, Bash and Python 3:

```bash
npm ci
npm --prefix workers/unsplash-proxy ci
npm --prefix workers/updates ci
npm run verify:portable
```

The portable command runs all Vitest tests, the existing atomic-write/version/privacy/legal checks, Node architecture and automation-evidence tests, all four static architecture gates (with JSONL evidence in a temporary directory), the portable subset of release checks (shell/Python syntax, bundle comparison, provenance, direct frontend build and updates Worker), Unsplash Worker typecheck/tests, and the ordinary production frontend build. No native executable, Apple tools, CI service, publishing or account secrets are required. Dependency installation may need registry access; installed-dependency verification is local. Current architecture audit requires a clean tracked checkout. New runner unit tests are included. The final ordinary frontend build avoids leaving direct-updater frontend configuration active. The existing eight-fork Vitest configuration remains unchanged.

On macOS with the repository's Rust/Xcode prerequisites installed, separately run:

```bash
npm run verify:native
```

This runs the entire default locked Cargo test suite, including its focused permission/IPC and updater response regressions. It refuses non-macOS hosts instead of silently skipping. Real-app automation remains an explicit additional gate: see [atomic filesystem and writer matrix harness](../../packages/automation/atomic-test/README.md) and [automation workspace](../../packages/automation/AUTOMATION.md), including required disposable fixtures, attended sandbox scenarios, and native editor smoke checks. Packaged, updater-installation, manual UX and release-specific checks remain governed by [release](../distribution/release.md) and the rulebook. Neither command publishes or certifies a release. The existing `npm run test:run` and default `npm run check:release` remain available unchanged in coverage; the latter also accepts an explicit portable-only mode at the app workspace.

Dependency vulnerability checks that need an advisory database/network are separate from deterministic regression tests; record those release/security results separately. The portable candidate inventory was source-reviewed, not executed on Linux at the time of introducing these commands. Record actual per-platform results before claiming equivalence.

## Native automation and development tooling

End-to-end/UI automation against the real Tauri application lives in [packages/automation](../../packages/automation/AUTOMATION.md), a separate workspace that consumes the compiled binary over WebDriver. The app package deliberately has neither WebdriverIO nor Playwright as a dependency; plain browser tests are not a substitute for the actual native webview and filesystem. Follow the automation workspace's own execution guide.

Stable `data-testid` selectors consumed by automation are owned by the application in [selectors.ts](../../apps/app/src/shared/testing/selectors.ts), not by development tooling. Add and apply the shared selector before writing an automation scenario that targets a new UI element.

[devtools/](../../apps/app/devtools/index.ts) is optional, development-only interactive debugging/inspection tooling, exposed as `window.__clutter_devtools` under the `import.meta.env.DEV` and `VITE_DEVTOOLS=true` gates. It is not automation infrastructure and must not enter production builds.

## Required acceptance

Follow [rulebook §7](../engineering/implementation-workflow.md#7-mandatory-architecture-and-regression-gate-all-contributors-and-ai-agents). Record exact SHA, commands, outcomes, warnings, failures and missing checks. The native table/editor regression contract is mandatory for applicable runtime changes. Source review, DOM simulation and static policy cannot certify native caret, selection, focus, clipboard, IME, geometry or filesystem behaviour. Architecture/release gates are distinct from this app suite. [Asset drag/drop test evidence](asset-drag-drop.md) stays intact. Final verification of the documentation migration has not been executed.


## Prior acceptance evidence — do not relabel as a new run

| Checkpoint | Recorded evidence and qualification |
| --- | --- |
| Phase 1 combined shell | 18,002/18,002, 967 files, 214.83 s; owner-confirmed build/native |
| Phase 5 Tasks | 18,072/18,072, 967 files, 218.67 s; owner native acceptance |
| M3 compact/references | 18,346/18,346, 971 files, 229.84 s; owner native acceptance |
| M4a enforcement | 18,361/18,361, 972 files, 201.41 s; four static gates, native permissions |
| M5.6 architecture | 18,371/18,371, 975 files, 201.94 s; owner verified exact 61f76a5c runtime, local packaged/native acceptance |
| Subsequent Lezer correction | Owner reports 18,000+ passed, around 280 s; exact full count/duration/log and local SHA not independently captured; clean install and broader manual acceptance owner-confirmed; 89/89 targeted earlier at 0062109a; comparative parser benchmark recorded |

The [architecture M5.6 record](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L1090-L1097) records default Rust 292 passed/3 ignored, permissions 8/8, HTTP integration 1/1, release provenance 9, bundle comparison 6, direct updater response 3 and Worker 10 tests. Intentional crash worker exit was accepted only by structured evidence: all 12 specs/18 tests, crash recovery/cleanup chain passed, expected kill and subsequent DELETE session ECONNREFUSED; not a generic ignored failure. Writer-present/absent matrix 1/1 each. Raw JSONL retained by owner, not independently retrieved. Eleven packaged manual checks owner-confirmed. No notarisation, App Store/Intel runtime, separate disposable-volume smoke/full or actual updater full/delta install claim. Ad-hoc local signature only. Preserve exact artifact and acceptance references in the original ledger.

The [Lezer correction record](../lezer-markdown-fragment-boundary.md) is a separate later acceptance chain. Verified ancestor comparison from 61f76a5c to pinned main 3768345a shows 19 commits, no divergence, and changed runtime/test/package files. Do not cite the measured 18,371 as the exact test count of the current pinned main. These are historical results, no execution in the documentation pass. Before final promotion, follow programme-specific verification gate and distinguish exact runtime equality from later changed source. No release is authorized.

## Historical performance observations

M4b measured entry-static JS 3,498,420 to 2,526,428 bytes (27.78% reduction), gzip 944,747 to 754,865 bytes (20.10%); separate PDF runtime and emoji projection explain the measured static-entry change. Later reported emitted main and separate PDF sizes differ slightly. Search nearest-occurrence comparison recorded single-run warm partial phrase medians (1k/10k/50k): 15.3/132/642 ms before, 14.4/122.0/592.7 ms after. Longest cold slice was 67.7 vs 52.0 ms, cause unestablished; no statistical, universal or native startup latency claim. Preserve [M4b ledger](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L1001-L1050). The worker tuning selection of eight forks retained timezone isolation and machine headroom; twelve was faster in one run, threads failed; no retuning authorized.

## Native WebKit evidence

[WebKit caret and geometry investigation](native-webkit.md) preserves the full empirical record, reproduction corpus, direction-dependent thresholds, trusted-input methodology and independent navigation checks. These are historical measured outcomes, not proof of the current exact candidate. Later accepted editor decisions supersede obsolete CSS/decoration recipes. Keep real native verification distinct from jsdom and Chromium.

## Documentation restructuring regression evidence

Owner-supplied Vitest output at 166c67ac6a2c973042db57855a1e93740aba3568: 18,413/18,413 tests across 976/976 files passed in 229.40 s. See [acceptance evidence](../engineering/documentation-acceptance.md#documentation-candidate-regression-evidence) for scope and limitations. No release or new native acceptance is implied; follow-up documentation-only commits may reuse this result only when the tested non-documentation tree remains unchanged.


## Portable verification candidate — 4 December 2026

Candidate source: `13c76d888a88e388e3b3272e6b0f5fbf293e9dce`, based on main `d40f09d79ade234161b8ca8c1aa6a53354d7ba80`. Linux, Node 22.16.0, Python 3.13.5. Standalone files were copied from GitHub into an isolated temporary directory and their Git blob hashes verified against the candidate. No full checkout or installed application dependencies were available.

| Executed check | Observed outcome |
| --- | --- |
| `node --test scripts/verify.test.mjs` | 3 passed, 0 failed |
| `python3 -I apps/app/scripts/test-compare-bundles.py` | 6 passed, 0 failed |
| `python3 -I apps/app/scripts/test-release-provenance.py` | 9 passed, 0 failed |
| `node --test packages/automation/atomic-test/evidence.test.mjs` | 3 passed, 0 failed; filename-only fixture mirrors the tracked native spec inventory, not native execution |
| `node scripts/verify.mjs native` on Linux | Expected refusal, exit 1 |
| `bash -n apps/app/scripts/check-release.sh` | Passed for this script |
| `bash apps/app/scripts/check-release.sh --invalid` | Expected usage refusal, exit 2 |

Total: 21 standalone regression cases passed. The runner tests validate the plan and fail-closed routing using an injected executor, not execution of all downstream commands. Bundle comparison and provenance tests use temporary fixtures; no production package was verified. No release is approved.

**Blocked:** Git clone/remote access failed in the execution container (GitHub DNS unavailable), npm dependencies are not cached, and the GitHub connector provides source/log access rather than a terminal. The full Vitest inventory, TypeScript builds, architecture gate, Worker tests, native Cargo, native UI/atomic harnesses, security advisory checks, and packaged/update verification remain unexecuted for this candidate. Public appcast/privacy/support URLs could not be independently retrieved in this session. Do not interpret this partial result as a full portable or native pass. No paid/cloud runner, production signing credentials, notarisation, or publication was requested or configured. The owner-directed distribution choice is ad-hoc direct distribution, subject to existing release integrity gates and a verified first-launch experience on another Mac.

## Free hosted verification

[Clutter verification](../../.github/workflows/verification.yml) is the hosted counterpart of the existing commands, not a replacement test owner. It is manually dispatched via `workflow_dispatch` on the final candidate before merge; pushes and pull requests do not automatically start full verification. This applies on branches containing the updated workflow; older branches must be synchronised. Jobs use public-repository standard runners only. Apple Silicon macOS 15 is the primary verification host for the entire portable suite, architecture checks, frontend build and npm advisories. Both macOS 15 arm64 and Intel run locked default Cargo tests; the native jobs prepare the frontend assets needed for native compilation. Intel does not duplicate the full Vitest inventory. Linux is an optional cross-platform diagnostic: manually dispatch the workflow with `linux_diagnostic: true` after it is on the default branch, or use the unchanged `npm run verify:portable` command on Linux. Manual dispatch defaults to macOS; Linux is opt-in. An explicitly requested diagnostic reports its real outcome; it is not a substitute for macOS verification. The portable-first authoring contract and all test assertions remain binding. The npm audit job reports all advisory severities and fails at high or critical severity (lower severities still need release review); Rust advisory scanning is a separate outstanding security gate.

Jobs refuse private-repository events to avoid paid compute, use read-only repository permissions, disable persisted checkout credentials and caching, and do not upload artifacts, deploy, publish or access signing keys. Toolchain/image versions and actual job outcomes are evidence, not assumptions. A new manually dispatched run cancels an obsolete run for the same ref; ordinary pushes do not start a replacement run. A missing, skipped, cancelled or failed job is not acceptance. Keep real-app automation, minimum-OS testing, exact direct DMG/Sparkle installation, security review and manual acceptance separate. No promotion or release until required evidence and owner approval. Historical hosted runs: [round 1](https://github.com/vigram-sivakumar/Clutter/actions/runs/47183687964) and [round 2](https://github.com/vigram-sivakumar/Clutter/actions/runs/47258292570) each passed 301 Cargo tests on both architectures (3 existing ignored per host). Round 2 Linux Vitest passed 18,703 of 18,705 cases; all 70 original failures passed, but trailing-space completion acceptance and multi-table detection failed. All four automated architecture gates passed. The subsequent primary-host change retains the full portable inventory and fixes two fixture-readiness assumptions without changing production code, assertions or test timeouts. The new exact candidate must be independently verified. [Round 3](https://github.com/vigram-sivakumar/Clutter/actions/runs/47260054724) passed both native Cargo jobs and all four architecture checks, but the primary hosted Apple Silicon Vitest run passed only 18,554 of 18,705 cases (151 failures across 21 files; 756.98 s). Timeouts and incomplete parse trees under eight forks make resource contention a leading hypothesis, not a confirmed root cause. Hosted CI now caps the same fork pool at two workers (one if only one CPU is available); local execution keeps eight. Record runner resources and compare complete unfiltered suites; no timeout or assertion changes. If failures persist, diagnose them rather than declaring an infrastructure waiver. Dependency security remains open: the isolated [patch probe](https://github.com/vigram-sivakumar/Clutter/actions/runs/47258555693) reported zero advisories but its root lockfile diff removed required package entries instead of demonstrating installed patched replacements. Do not accept it as root remediation without checking the installed dependency graph.

The [third security probe](https://github.com/vigram-sivakumar/Clutter/actions/runs/47262359745) passed all three npm audits with zero reported vulnerabilities, clean installation, six installed-and-locked dependency-edge checks, both Worker compatibility checks and dry-run builds. Its exact lockfile diffs are applied to this separate consolidated candidate, preserving the previous verification scripts and the full package inventory. The earlier incomplete root probe remains rejected. The consolidated tree needs a fresh full regression and audit; Rust advisory review and packaged acceptance remain separate outstanding gates.


## Extended release evidence — exact green baseline

[Round 5](https://github.com/vigram-sivakumar/Clutter/actions/runs/47263684905), source `d21b6c75a6e4e44156190f695eb4e09f8741499a`: 18,705/18,705 Vitest tests (986 files, 666.26 s); 301 native Cargo tests per architecture (3 existing ignored per host); all architecture gates, portable release checks, frontend builds and all three npm audits passed. Round 4 independently passed the full application suite with two forks (728.66 s). Hosted arm64 reported 3 CPUs and 7 GiB RAM. No release acceptance is implied.

The isolated [extended workflow](../../.github/workflows/release-readiness-extended.yml) checks out this exact source for every job; no runtime changes, duplicate baseline regression, signing secrets, publishing, or paid runners. RustSec 0.23.0 audits the locked graph without ignoring findings. Existing native smoke and disk-full tests run only after proving a small dedicated APFS disk image is mounted (never the host disk); the descriptor probe remains exercised by its parent test. Existing synthetic benchmarks measure core and search at 1k/10k/50k notes and persistence at 1k/10k. These are diagnostic measurements, not native startup/UI or latency acceptance. A separate macOS 26 loopback Sparkle integration package uses ad-hoc signing and an isolated test key; it is not the exact production direct package and does not install or launch Clutter. Styled DMG creation requires an interactive Finder session and the production updater key remains on the release Mac. Actual native app interaction, full/delta install, exact direct package, minimum OS and attended release acceptance remain separate. All new results are pending execution; inspect logs and record limitations before acceptance.

### Extended evidence follow-up

[Extended run](https://github.com/vigram-sivakumar/Clutter/actions/runs/47265883722) against `d21b6c75a6e4e44156190f695eb4e09f8741499a`: RustSec scanned 572 locked crates without vulnerability errors, with 15 allowed warnings (11 unmaintained, one unsound glib, three yanked). Treat these as unresolved until the target-specific production/build dependency paths and upstream options have been reviewed; not a clean Rust security certification. Core, search and persistence diagnostics all completed. On the hosted 3-CPU/7-GiB runner, core generation/parse at 1k/10k/50k notes was 200/1294/3819 ms; median pre-parsed builder 9.7/79.6/524.9 ms; median single-page metadata update 0.048/0.048/0.052 ms. Warm partial-phrase search median 22.4/191.5/976.4 ms, longest cold slice 8.5/21.6/36.9 ms; 50k all-parsed search retained approximately 24.17 KiB/note (heap + buffers). At 10k the synthetic folder watcher relocation median was 3100.5 ms; media name allocation 314.8 ms. Review larger-space responsiveness; these measurements are not native app latency or release thresholds. Both APFS jobs failed before any test ran because hdiutil -format requires -srcfolder or -srcdevice. Retry the same bounded-volume checks without that invalid option, keeping all mount/device/capacity preconditions and test assertions. The original packaging job is independent and remains unmodified. No runtime changes, production credentials, publishing or approval.

[Storage retry and warning paths](https://github.com/vigram-sivakumar/Clutter/actions/runs/47266854710): both macOS architectures passed APFS smoke, including creation, replacement and conditional replacement. Both full-volume tests reported Committed when NotCommitted was expected. Neither established that the filler failed with ENOSPC/EDQUOT; the old fixture also removed the partially allocated filler before attempting a smaller replacement. The test-only follow-up retains partial allocations, flushes fillers, requires a verified space error, bounds allocation and uses a replacement larger than the filler allocation unit. It preserves InsufficientSpace, complete old content and no-temp-file assertions. Results pending; do not dismiss either previous failure or claim runtime defect until the strengthened fixture is executed. Production source outside the test module remains unchanged.

Target-specific Cargo tree review found seven warnings absent from both macOS normal/build graphs (chrono, proc-macro-error, zbus_names, zvariant, zvariant_derive, glib, async-executor). Six unmaintained transitive dependencies present in both graphs (bincode via tauri-plugin-persisted-scope; five unic crates via urlpattern/tauri-utils) have no fixed upgrade in the audit report; replacing these owners requires separate compatibility review. Two yanked dependencies present (pin-project-lite and yoke-derive); probe compatible resolution of these and the non-macOS async-executor in a disposable checkout, without altering manifest constraints. No lock patch is accepted without actual audit and compile evidence. No release approval.

### Targeted remaining verification

[Full-volume run](https://github.com/vigram-sivakumar/Clutter/actions/runs/47268472895): Intel passed the APFS smoke test and the strengthened disk-full test. The filler reached ENOSPC after 244 complete allocations, the attempted 2,359,296-byte replacement returned NotCommitted/InsufficientSpace, and the preserved original content and zero temporary-file assertions passed. The job failed only during image detachment after both tests completed; do not equate this teardown failure with an atomic writer defect. Apple Silicon and the yanked-crate probe were cancelled, so rerun only those outstanding checks. Owner explicitly prioritises product evidence over disposable CI cleanup optimisation. Existing isolation and cleanup remain unchanged. No release acceptance or production changes implied.

### Consolidated release candidate: verified Rust lock changes and storage evidence

[Targeted successful run](https://github.com/vigram-sivakumar/Clutter/actions/runs/47272862882): Apple Silicon volume smoke and real ENOSPC test both passed (244 complete filler allocations, 2,359,296-byte attempted replacement, NotCommitted/InsufficientSpace, complete original, no temporary leftovers); Intel equivalent test assertions passed in the prior run. The targeted Rust lock probe updated only async-executor 1.14.0 -> 1.14.1, pin-project-lite 0.2.17 -> 0.2.19 and yoke-derive 0.8.3 -> 0.8.4 with registry checksums; 301 native tests passed and arm64 cargo check succeeded. RustSec scanned 572 dependencies, no vulnerability errors, 12 warnings (six unmaintained macOS dependencies without a fixed upgrade and six outside the normal/build macOS graphs). Carry these as explicit upstream risks; do not silently waive them. Exact lock blob from the probe and exact strengthened test from the successful source are consolidated; fresh full regression on both native targets required. Earlier diagnostic workflows are retained on their separate branches; no duplicate diagnostic jobs on this candidate.

[Packaging run](https://github.com/vigram-sivakumar/Clutter/actions/runs/47265883722), source d21b6c75a6e4e44156190f695eb4e09f8741499a: universal Sparkle integration bundle built and verifier returned RESULT: pass, including six universal Mach-O files, exact integration entitlements, no automation plugin, atomic commands, icon renditions, privacy manifest and code signature. Subsequent sign_update process did not finish and job was cancelled. Archive signature/feed and actual update installation remain unverified. This is not a direct production DMG or approval to publish. Support guidance reconciled with established contact page, APFS refusal, recovery limits and macOS Trash. Public policy unchanged. No license decision inferred.

### Distribution and launch evidence, 4 December 2026

[Round 6](https://github.com/vigram-sivakumar/Clutter/actions/runs/47283181820) passed all four jobs on `83159340152326a8584868ff01790d72406935a4`. [Integration archive](https://github.com/vigram-sivakumar/Clutter/actions/runs/47287204974) passed independent Ed25519 verification, tamper rejection, metadata and extracted-bundle byte comparison. [Licence evidence](https://github.com/vigram-sivakumar/Clutter/actions/runs/47289268338) verified exact Rust/npm graphs and notice archive integrity; integrate two updated Rust entries and one npm peer without changing shared licence text bodies. Public privacy/contact/feed returned HTTP 200; live version 0.0.17/build 18. See [direct acceptance](../distribution/direct-release-acceptance.md). Final packaged notice comparison, release version, production signing, real app/channel acceptance and explicit approval remain pending. No runtime changes or release authorisation.

### Release version preparation

Prepare app version 0.0.18 (direct Sparkle build 19) after confirming the current public appcast reports 0.0.17/build 18. Only the app package version, workspace lock app entry and Cargo package version/lock app entry change. Root workspace version and App Store build number remain separate. Refresh inventory lock hashes; dependency components and bundled notice bodies remain unchanged. Existing Terminal installer is byte-identical to main and dynamically selects the live feed. Preserve the HTTPS bootstrap trust boundary and fresh-install-only behaviour. Exact-source verification, owner licence decision, production signing, direct DMG, fresh-install/update acceptance and publication approval remain required.

### Dependency security remediation — 2026-12-06

Updated cross-spawn to 7.1.1, readdir-glob's minimatch
to 11.0.10, and Mocha's glob resolution to 14.0.6.

Verified locally:
- Clean npm installation.
- All three npm audits: zero vulnerabilities.
- Five installed dependency-edge checks passed.
- Mocha glob-based test discovery passed.
- Lockfile diff reviewed; no unrelated upgrades.
- Desktop production build passed (1,482 modules).

Scoped verification exception: full regression and native
tests were not repeated because the changes are confined to
development dependencies. The preceding main baseline passed
both suites. No application runtime source changes.


## CSS and UX refinements — final verification preparation (13 December 2026)

Runtime baseline: main `e721cc88050d96971828efee0a34e40819c19fc6`; final implementation parent `2116d79c9e2894589f193a1ff957a65b062a5f76` on `testing/css-ux-refinements` (67 commits ahead, 0 behind at preparation). This documentation-only checkpoint retires the temporary WORK_IN_PROGRESS.md; its complete history remains at the implementation parent. No runtime/test/verification-script edits in this checkpoint. The candidate is **not accepted or verified**.

Approved final decisions remain in [design system](../design-system/README.md), [media](../product/media.md), [embed boundaries](../decisions/embed-block-boundaries.md), [asset catalog](../adr/039-asset-catalog.md), [Move zones](../adr/049-move-zones.md), [cover presentation](../adr/054-cover-credit-for-unsplash-covers.md), [Space lifecycle](../adr/056-spaces-are-application-level-and-switching-reopens-the-application.md), [Tasks](../adr/078-tasks-page-uses-four-action-oriented-tabs.md), and [collection previews](../editor/collection-card-preview-investigation.md). Later approved clauses supersede earlier trial/compact-menu/checkbox/thumbnail choices; preserve their historical records. Implementation scope reconciliation: startup spinner and covered mount; collection/checkbox/Tasks visual and navigation refinements; stable image identity, cover admission and session quality reuse; complete-media paste; shared inline and viewer menus, lock permissions, reveal, focus/selection, unavailable cards and reference-safe Move. Owner-approved exclusions: URL-based library assets, viewer occurrence Remove, PDF toolbar redesign, snapshot transport changes and new legacy-rich-preview quality engine. No further feature implementation is authorised by acceptance preparation.

Source evidence: checkpoint self-reviews and targeted integration inspection of the final implementation parent, including startup modal and deferred focus, paste root transaction/inserted occurrence admission, task/location reveal, admitted resource movement, progressive image promotion, menu/selection and action guards. The recent corrections are `96617c85` (lazy Assets destination parity), `6d4def4d` (actual-pixel admission), and `2116d79c` (live action admission). Regression cases are present in source; no red/green run, build, architecture run, native pass or independent reviewer result is claimed. Full exact-candidate diff and test-integrity review is still outstanding; the targeted self-review is not its substitute. Restore the temporary ledger if that review or execution identifies new work.

| Required evidence | Status at preparation |
| --- | --- |
| Complete exact-candidate architecture/dependency/test-integrity review, independent reviewer if available | Pending; checkpoint and targeted self-review only |
| Clean checkout, locked installs, `npm run verify:portable` (including full unfiltered Vitest, builds and static architecture gates) | Not executed; container GitHub DNS failed and no checkout was available |
| Manual hosted verification at the exact clean candidate SHA | Not dispatched; repository public, workflow available, connector has no dispatch action |
| `npm run verify:native` and applicable real-app automation/attended macOS WebKit cases | Not executed |
| npm/Rust dependency advisories and release-specific checks as applicable | Not executed |
| Explicit owner approval and fast-forward promotion | Pending; main untouched |

Native acceptance must exercise actual startup/focus and interruption; both themes and collection/checkbox geometry; avatar/icon/cover replacement, rapid supersession, high-quality reuse and resize without blink/shift; paste/undo/redo including native clipboard; embed menu button/context/keyboard/Escape, selection and scroll, locked/nested/archive admission, missing-note Create, expanded viewer controls; task/resource reveal; reference-safe attachment/library moves, refusal and failure recovery. Include the existing mandatory table/editor and durability contracts where affected; use the existing automation and disposable fixtures, not the owner's live Space. Record observed outcomes against the exact candidate, not the runtime parent. The source-only preparation does not certify native behaviour. Run the manual public-repository workflow and local real-app checks; no merge, release or skipped gate until all required evidence passes and the owner approves.


Follow-up read-only audit of `da00af5e4302d7662a7f9e56a8728fcb0f0133c2` found a new path-ownership violation and a pre-existing shared Move picker continuation gap affecting the batch. Owner authorised correction and restoration of the temporary ledger; this preparation checkpoint is superseded and must not be used for acceptance. Full review and verification remain pending.

### Subsequent audit and Escape amendment (13 December 2026)

Current runtime review target: `4d6077cb44bb3466ab901f8da848c509c71e32d5`, compared with unchanged main `e721cc88050d96971828efee0a34e40819c19fc6`. The four follow-up correction checkpoints above the superseded preparation are `80745fbc` (VaultPath ownership and Move picker lifetime), `8f06b9c2` (local media capability admission), `f8ee4066` (contradicted quality hints) and `4d6077cb` (Escape dismissal). The [latest owner-approved embed decision](../decisions/embed-block-boundaries.md) replaces earlier automatic block selection on Escape from menu or explicit source editing. The owner deferred manual interaction verification, not its requirement. Include partially clipped embeds and fenced code, real viewport preservation on menu dismissal, source concealment without root focus/selection, keyboard return to invoking control, edited/incomplete source, and unchanged ordinary block-selection/navigation and non-Escape action behaviour in the existing native matrix. Additional source-only audit checkpoints do not certify full compliance. Local checkout DNS remains blocked; complete aggregate diff review, full portable/native/advisory execution and owner approval are outstanding. Temporary handover ledger remains active until source-review completion and implementation findings are resolved; retire it before the single final gate. No acceptance or release claim.

### Final candidate preparation after aggregate review (13 December 2026)

The aggregate comparison of main `e721cc88050d96971828efee0a34e40819c19fc6` to `75d0a246e776c932895f351e22ba98d5e8f58564` returned 228 changed paths, with every unified patch present and added/deleted line counts matching GitHub's per-file counts. Source self-review examined cumulative dependency/import direction, write and path ownership, new lifecycle mechanisms, retired interfaces, editor CSS and changed test assertions (67 test/spec paths; no added skip/only/todo calls found). This was a structural aggregate review with targeted source inspection, not a separate independent review or a local static analysis run. It identified one remaining Rule 10 violation in PageHost's local Copy image adapter. Owner authorised replacing manual path slicing with the existing VaultPath.relativeTo helper; the current candidate changes that one runtime line and preserves the existing nested-path, original-byte clipboard integration tests and VaultPath relativeTo unit tests. No test or verification configuration changes are made here.

This checkpoint retires only temporary WORK_IN_PROGRESS.md after the correction. Complete ledger history is recoverable at `75d0a246e776c932895f351e22ba98d5e8f58564`; final decisions are in the existing domain contracts, including the latest Escape amendment and clipboard path ownership clarification in embed-block-boundaries.md. Earlier preparation entries are historical, not acceptance evidence. Scope exclusions and all native acceptance requirements above remain in force. The owner deferred attended Escape verification; no waiver or pass is implied. No full regression, build, architecture gate, advisory check, hosted workflow or native run has been executed by the reviewing session. Local GitHub DNS prevented checkout; the aggregate patch was retrieved through the GitHub connector instead. Independent review was not available. Verify the exact ledger-free candidate after publication: use the existing manual workflow and complementary real-app checks; record exact revision, platform, outcomes, warnings and skipped checks. No merge or release until all required evidence is accepted and the owner explicitly approves. Restore the temporary ledger if verification reveals new work.

### Hosted verification failure — 13 December 2026

Candidate `c0ce02a138d8f393ed80994d5d5dc0f13b939ff4`: [manual run 49123595135](https://github.com/vigram-sivakumar/Clutter/actions/runs/49123595135) completed with failure. Portable job 151110217539: tooling tests 15 passed, 0 failed/skipped; architecture audit stopped at one shared-to-ui boundary violation in AppThumbnail's Spinner import. No parse/read/config/unresolved import, core/UI, native owner, unexpected cycle or source owner violations; Vitest and remaining portable checks not reached. Native arm64 job 151110217587 and Intel job 151110217289 both failed frontend preparation with TS18048 (clipboard blob), TS2532/TS2345/TS18048 (PDF card indexing) and TS2304 (Settings helper scope). Locked installs succeeded; Rust tests skipped on both. npm advisory job 151110217702 succeeded. No attended native interaction results. Owner authorised narrow correction. Move the existing Spinner primitive and its test into shared/spinner, migrate all five imports, retain CSS and ARIA exactly. Correct test fixture narrowing and share the existing Settings helper across suites without weakening assertions. Temporary ledger restored during correction; new ledger-free candidate required for re-verification. No changes to audit policy, compiler config or workflow. No acceptance claim.

Correction checkpoint `aa8e73e6f5759488393cafec69866794bff912ff`: all five Spinner imports migrated; relocated implementation, stylesheet and regression test are byte-for-byte identical to `c0ce02a138d8f393ed80994d5d5dc0f13b939ff4` (Git blob equality). No remaining old Spinner imports in the aggregate changed source. TypeScript fixes retain the original clipboard bytes/path/history, PDF selection and move interactions, and both Settings avatar replacement cases. Source delta self-reviewed; no executed build or static architecture result yet. This documentation-only cleanup retires the temporary ledger again (recoverable at `aa8e73e6f5759488393cafec69866794bff912ff`); the failed run is preserved above. Dispatch the full existing workflow on the new exact ledger-free candidate, not a rerun of the failed SHA; all manual native acceptance requirements and owner approval remain binding. No merge or release.

### Native manual finding after verification correction — 13 December 2026

Owner reported first Edit source after note reopen jumps the viewport; `b02202c6051960393780264ae2a8e53b1b7662ba` was the current branch revision when investigated (running binary revision not independently confirmed). No hosted run for that revision at investigation. Source inspection found unconditional native scrollIntoView on source reveal and caret association at the preview boundary. Correction uses shared measured root caret reveal, text-side affinity, existing focus ownership and shared viewport clearance; no scroll reset. Add first-open/reopen integration and root measurement cases. Correct one stale invalid-menu Escape expectation to match the earlier owner-approved dismissal amendment; retain right-click selection and Retry assertions. Native reproduction and verification pending; no claims of executed tests. Restore temporary ledger during correction; next final candidate must be verified anew.

### Owner local regression and follow-up correction (13 December 2026)

Owner supplied portable log: 1,053/1,068 files; 20,763/20,791 tests passed; 28 failed, duration 288.75s. Native verification reported passed separately; exact platform and SHA not independently printed in the supplied tail. Attributed to `9fdd234e` by immediately preceding instructions and failed source-entry cases. Owner requested correcting failures before a single retry and deferred the still-reproducible first Edit source scroll jump; authorised reverting the attempt. Reverted the unsuccessful entry measurement and five corresponding tests, retained approved Escape dismissal and rebuilt conceal transaction from current post-blur state; preserve source/history/no scroll. Collection architecture: shared image display adapter with domain-free collection dependency and shared reveal marker (no CSS class targeting another component). Other failing expectations reconciled with actual accepted contracts: shared ButtonGroup ring and ImagePickerThumbnail fallback radius; retained header identity and compact URL/neutral wrapper; canonical menu ordering and embed viewer Archive exclusion; corrected real Attachments parent fixture; forwarded optional cover credit; resolved note id/circular label; canonical selected-target removal preserves blanks while nonsemantic cleanup remains unchanged. Existing source/undo, native permissions, selection, download, move, visibility, stale-load and keyboard assertions retained. No audit bypass, skipped tests or new state owner. Source review only; no new execution, full unfiltered portable verification on next candidate required. Earlier native pass is historical, not evidence for new revision. Main untouched.

Follow-up source review of `171008f1beb81874c588b1b62ede57d109fcf641`: CM6 activates reference completion on typing and the root Escape command yields to active/pending completion. Edited-source regression now asserts first Escape dismisses completion without changing source/history, then source concealment with an actual blur-triggered state update. The previous failure log alone cannot distinguish completion ownership from pre-blur transaction invalidation; preserve both contracts explicitly. Preserve selector specificity during marker migration. Five new tests from the unsuccessful source-entry experiment are retired with that implementation, not disabled; all remaining 23 failing cases retain or migrate substantive assertions. No execution claim. This correction batch addresses the owner's reported portable failures; the first-open Edit source jump is explicitly deferred, not a verified pass.

The reported-failure correction checkpoints are `e34a3732` (revert unsuccessful source-entry experiment; Escape and canonical removal), `e04de39a` (collection ownership), `171008f1` (remaining fixtures/expectations), and `10491b9f3fbd35431b06ae89d8022387bc6b1b23` (completion priority and marker specificity). Actual cumulative correction diff reviewed against `9fdd234e21fe05bfa995fabbfec8b6a6258d8862`; source-entry runtime files and caretReveal tests restored byte-for-byte to `b02202c6051960393780264ae2a8e53b1b7662ba`. Retire the temporary ledger again, recoverable at `10491b9f3fbd35431b06ae89d8022387bc6b1b23`. Owner explicitly deferred the Edit source first-open jump; it is an unresolved issue, not a passing verification claim. Re-run unfiltered portable verification from the exact clean ledger-free revision, then applicable native/manual gates on that revision before owner-approved promotion. No independent execution or acceptance claimed. Main untouched.

### Corrected candidate — owner-reported local verification and advisory review (13 December 2026)

Verification target: `646438d2a23e63be2350408bf57f5acd5fd00509` on `testing/css-ux-refinements`; comparison with main `e721cc88050d96971828efee0a34e40819c19fc6` showed 82 commits ahead, zero behind, and no package manifests, npm/Cargo lockfiles, workflow or root verification-entrypoint changes. The owner reported success after the instructions to switch/pull this exact candidate and run `npm run verify:portable`, then separately reported `npm run verify:native` passed and manual UX tests passed. Record these as owner-reported results, not independently inspected execution. The successful suite totals, clean-checkout/HEAD output, exact host architecture/OS, native ignored-test counts and individual attended/automation scenario results were not supplied; do not reuse the failed run's totals as the successful run's totals. No new hosted workflow result or independent reviewer result is claimed. Prior source review limitations remain documented above.

The owner supplied the actual advisory output from the requested commands:

| Command | Reported result |
| --- | --- |
| `npm audit --package-lock-only --audit-level=high` | 11 moderate findings, no high/critical findings; no fix available for the root css-what advisories |
| `npm --prefix workers/unsplash-proxy audit --package-lock-only --audit-level=high` | Zero vulnerabilities |
| `npm --prefix workers/updates audit --package-lock-only --audit-level=high` | Zero vulnerabilities |
| `cargo audit --file apps/app/src-tauri/Cargo.lock` | 572 locked crates scanned; no vulnerability errors; 12 allowed warnings (11 unmaintained, one unsound) |

npm residual risk: GHSA-4x64-245j-54h4 (selector delimiter injection), GHSA-2xp8-p559-r942 (deep parser recursion) and GHSA-9j36-46c5-8qff (deep serialization recursion) affect css-what. Exact candidate root lockfile marks css-what 6.2.2, css-select 5.2.2, cheerio 1.2.0 and webdriverio 9.32.0 as dev-only; automation workspace declares its WebdriverIO tooling in devDependencies, and app runtime dependencies do not declare these packages. This supports retaining the isolated automation dependency graph rather than forcing a breaking upgrade; it is not a claim that development tooling is immune or a fresh packaged dependency inspection.

Rust residual risk: bincode 1.3.3 (RUSTSEC-2025-0141), chrono 0.4.45 (RUSTSEC-2026-0543), proc-macro-error 1.0.4 (RUSTSEC-2024-0370), unic-char-property 0.9.0 (RUSTSEC-2025-0081), unic-char-range 0.9.0 (RUSTSEC-2025-0075), unic-common 0.9.0 (RUSTSEC-2025-0080), unic-ucd-ident 0.9.0 (RUSTSEC-2025-0100), unic-ucd-version 0.9.0 (RUSTSEC-2025-0098), zbus_names 4.3.4 (RUSTSEC-2026-0371), zvariant 5.15.0 (RUSTSEC-2026-0370), zvariant_derive 5.15.0 (RUSTSEC-2026-0372): no fixed upgrades reported. glib 0.18.5 (RUSTSEC-2024-0429) is unsound; >=0.20.0 is patched. Previous native-target graph review identified six warnings in normal/build macOS graphs and six outside them; current exact-target graph and glib reachability have not been independently re-executed. No new advisory ignores or dependency changes. Recommend retaining the current graph and tracking upstream remediation, subject to explicit residual-risk acceptance; do not interpret the audit threshold as zero findings.

Open deferred issue: first Edit source after reopening a note can jump the viewport upward; the failed attempted fix was reverted with owner approval. See [embed boundary decision and deferral](../decisions/embed-block-boundaries.md#source-entry-scroll-correction-deferred-13-december-2026). Owner's manual pass does not close this known issue. Revisit as a separately authorised task, preserving the accepted Escape dismissal contract.

This checkpoint records evidence only and leaves the temporary ledger retired. No runtime, dependency, test, verification configuration or release changes. Local portable/native reruns are not warranted solely by this documentation delta if comparison confirms unchanged inputs. Separate native automation/hosted/Intel evidence remains unconfirmed; no exception to required verification is inferred from the earlier keyboard programme or from approval to document this batch. Explicit acceptance of residual risks, any required outstanding evidence or specifically authorised exception, and fast-forward promotion approval remain pending. Main untouched; no release authorisation.

### Owner acceptance of residual risks and local verification (13 December 2026)

The owner explicitly approved the preceding recommendation to accept the documented upstream npm/Rust findings, use the reported local portable/native and manual UX verification for this batch without repeating hosted regression, and fast-forward main with subsequent merged-branch cleanup. This is a scoped acceptance exception for the CSS and UX refinements batch only: separate hosted/Intel and native automation evidence and independent review remain unconfirmed, and the exact successful local logs/platform details remain limited as described above. No new ignored advisories, test exemptions or standing workflow amendments. The known first-open Edit source viewport jump remains explicitly deferred, not fixed. The accepted runtime/verification inputs are those of `646438d2a23e63be2350408bf57f5acd5fd00509`; the intervening acceptance records are documentation only. Before moving main confirm the documentation-only delta and fast-forward ancestry; no release or distribution approval is implied.


## Repository organisation and inherited regression repair — 17 December 2026

The folder-only candidate `02d85030e4ef78b227be97115ca4549998da5715` and its [immutable handover](https://github.com/vigram-sivakumar/Clutter/blob/02d85030e4ef78b227be97115ca4549998da5715/WORK_IN_PROGRESS.md) preserve the relocation review. Main baseline `45a202bef8f23fd35a6a756aba8610c3d6c204c7` reproduced the compiler errors, dependency cycle and failed tests; the earlier 158-failure full run had two worker exits and was incomplete. The owner separately authorised their repair on `testing/inherited-regression-repair`; no merge or release was authorised.

Repair checkpoints `fc99139d7fb8905f8c68385006c462ce442537a7` and `a09909887f746416721bee53b27ac79a6de09946` separate pure table endpoint queries from filter registration, consume completed cold Markdown parses, preserve safe list grammar starts within padding, prove composed dedent/numbering against original source with the existing source-only admission, retain genuine descendants during wide-step retries, reconcile quote gaps alongside canonical parent digits, and preserve explicit caret/history intent in required writing-line repairs. Existing root CM6 document/history, parser and source ownership remain authoritative. No new public API, durable state, parser, write path, dependencies or native implementation. The [repair handover](https://github.com/vigram-sivakumar/Clutter/blob/a09909887f746416721bee53b27ac79a6de09946/WORK_IN_PROGRESS.md) retains investigation details and the impact matrix.

Test migrations implement existing owner-approved amendments in the [structure contract](../editor/markdown-structure-and-integrity.md) and [menu dismissal contract](../design-system/keyboard-interaction.md#menu-dismissal-amendment-owner-approved-2026-12-13): canonical 1..N numbers; genuine caret subtrees; editable list/EOF blanks; visible due-date merges; terminal writing lines; source Setext versus explicit divider creation; source-derived code/list decoration; and Escape returning from an explicit panel before dismissal. The PDF static test retains stable anchor/visibility assertions for its existing grid layout. Ordinary structural paste retains payload margins and uses the minimum approved boundary gaps. Exact source, selection, protected bytes, refusals and undo/redo assertions remain; no timeout increase, test filtering in acceptance, skips or business-logic mocks were introduced.

Linux Node 24.24.0 focused evidence: compiler passed; table/root/semantic checkpoint tests 175/175; Enter/numbering diagnostics 178/178; affected editor diagnostic 1,282 passed and three newly added Setext assertions failed, then all three corrected cases passed; seven UI/paste suites 569/569. A separate ten-suite diagnostic passed Space, collection rename, date completion and separator cases under the repository CI two-worker configuration, without the earlier timeouts. At clean `a09909887f746416721bee53b27ac79a6de09946`, all four complete architecture gates passed: 3,256 tracked files, 1,288 syntax files, 6,934 imports; zero parse/read/config/unresolved-local diagnostics, ownership violations or unexpected cycles. Same-assistant source/diff review only; no independent reviewer.

These are development diagnostics, not acceptance. The final candidate is prepared by retiring the temporary ledger in a normal commit; record full portable/native/manual/hosted results against its exact SHA. Prior npm audits passed the high-severity threshold with 12 root and one Unsplash moderate finding, zero update-service findings; no dependency upgrades. macOS Cargo, actual Tauri/WebKit editor/table/overlay interactions and final hosted verification remain required. Missing, failed or partial evidence blocks promotion. Main remains unchanged pending complete verification and owner approval.


### Final audit correction — Vite 6.4.6

The fresh audits on `f4f897a6a45eb35f31a190c9c44f299cc4d37de8` reported critical [GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7) in both direct Vite 6.4.5 dependencies; the earlier audits had not reported it. The complete portable command on that clean candidate passed its tooling/architecture stages, entered unfiltered Vitest and was cancelled (exit 130) when the dependency correction superseded it. It is incomplete evidence, not a portable pass.

`b2c4ef141e01dfd205045edc90f440356bff7c33` changes the app and Unsplash manifests/lockfiles only from Vite 6.4.5 to the existing-major patched 6.4.6, including registry-generated archive/integrity. Unrelated dependency entries/order were preserved; no forced audit upgrade, source/configuration/native change or broader dependency update. Clean locked installs succeeded in the isolated root and Worker, the existing Markdown fragment patch verified, Worker tests passed 116/116 and the app production build passed with existing large-chunk warnings. The complete architecture audit passed on the committed correction with no new cycles or ownership violations. Patched root and Unsplash audits pass the high threshold with respectively 12 and one moderate findings; updates remains clean. The correction's [immutable ledger](https://github.com/vigram-sivakumar/Clutter/blob/b2c4ef141e01dfd205045edc90f440356bff7c33/WORK_IN_PROGRESS.md) preserves the failed-audit and review evidence. Final complete portable/native/hosted and real-app checks must target the patched candidate; no earlier run certifies it.


## Shared Entry focus correction — 19 December 2026

Pointer focus alone no longer reveals Entry actions after the pointer leaves.
Visible keyboard focus, nested keyboard controls and an open menu retain action
visibility. The shared input-mode tracker ignores modifier-only presses without
blurring the row or consuming shortcuts. These remain shared UI responsibilities,
with no feature-local focus state or persistence/editor changes.

Source checkpoint: `0ece3bd2e` (base `06007769a`). Source and dependency review
performed by the implementing agent (self-review).
Entry selector assertions were migrated and portable input-mode/Tab coverage
was added. **Main regression tests, full verification and native gesture/paint
checks were not run, following the user's explicit instruction to implement and
push without main regression execution.** This is source-reviewed publication,
not a claim that those checks passed. Linux behavior is also unverified.
