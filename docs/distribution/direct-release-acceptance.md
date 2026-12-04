# Direct public release acceptance — working checklist

Evidence-only draft; no approval, licence decision, release version selection or publication. Baseline: `83159340152326a8584868ff01790d72406935a4` (0.0.17, Sparkle build 18). This checklist supplements, never replaces, [release.md](release.md), the binding architecture and original distribution evidence.

## Completed automated evidence

- [Consolidated regression Round 6](https://github.com/vigram-sivakumar/Clutter/actions/runs/47283181820): all four jobs passed, including portable and both macOS native architectures and npm audit.
- [Targeted storage and Rust probe](https://github.com/vigram-sivakumar/Clutter/actions/runs/47272862882) and [Intel storage evidence](https://github.com/vigram-sivakumar/Clutter/actions/runs/47268472895): real APFS ENOSPC refused replacement, preserved original bytes, no temporary leftovers on both architectures. Does not substitute for actual app crash/recovery testing.
- Rust lock remediation integrated; six unmaintained dependencies in macOS normal/build graphs, six further warnings outside those graphs. No vulnerability errors in targeted RustSec probe. Upstream maintenance risk remains for owner review.
- [Synthetic performance](https://github.com/vigram-sivakumar/Clutter/actions/runs/47265883722): core, search and persistence jobs passed. At 50k notes warm partial phrase median approximately 976 ms and cold preparation approximately 3.57 s; 10k in-memory folder relocation approximately 2.17 s. These are diagnostic workload timings, not app startup, responsiveness or native storage acceptance. Do not claim an arbitrary capacity or latency guarantee.
- [Current candidate packaging](https://github.com/vigram-sivakumar/Clutter/actions/runs/47285454351): universal integration bundle, code signature, privacy manifest, entitlements, icons, six universal Mach-O files, archive creation and metadata validation passed. Independent verifier retry [47287204974](https://github.com/vigram-sivakumar/Clutter/actions/runs/47287204974) pending at checklist preparation. Integration uses loopback feed and disposable key, not production identity.
- Support contact and Trash/recovery wording reconciled. Public privacy policy unchanged.

## Remaining automated evidence

- Complete independent archive integrity and tamper-rejection verification; record actual result.
- Refresh version-bound [production notices](../third-party-dependency-licenses.md). Locked Rust versions pin-project-lite and yoke-derive differ from recorded inventory. Confirm both target production graphs and npm closure, actual new crate licence files and checksums, update inventory and bundled notices together; do not assume notice bytes are unchanged.
- Check public privacy/contact endpoints and remote appcast read-only. Select a release version only after confirming monotonicity and owner approval; never replace an existing version with different bytes.
- Verify exact final source after any notice/version changes. Do not repeat unrelated diagnostic infrastructure work.

## Owner / attended Mac gates (direct ad-hoc channel only)

1. Confirm final version, distribution licence/terms and acceptance of upstream maintenance risks. Public source visibility does not itself grant an open-source licence.
2. Use a clean exact authorised source on the release Mac. Retain existing production Keychain identity and pinned public key, with backup available. Do not transfer the private key to CI. Check version and live feed before preparing. From repository root, set CLUTTER_RELEASE_SOURCE to the exact clean HEAD and run the existing `npm run release:direct -- X.Y.Z --prepare` command, with the approved committed version replacing X.Y.Z. No publication command here.
3. Confirm styled Finder installer DMG (requires interactive Finder access), image integrity, exact signed application bytes, universal direct bundle verification, ZIP/appcast signature and checksum, eligible delta/fallback and provenance. Keep prepared artefacts immutable.
4. On disposable Space/profile, verify launch, install/update/relaunch, both architecture runtime where available, core editor/notes/tasks/search interactions, atomic save and recovery, external edit reconciliation, actual UI behaviour and any still-outstanding binding manual acceptance cases. Verify full/delta update and corrupted/interrupted download rejection/fallback using the established test procedure; do not simulate with live user notes.
5. Confirm macOS Gatekeeper/ad-hoc installation behaviour. No Developer ID, notarisation or App Store submission in this scope. Do not instruct users to disable system protections. Publish only accurate instructions for the observed approved installation path; compatibility minimum macOS 13.3, Apple Silicon and Intel universal bundle; APFS Space requirement; local files and independent backups; automatic web image requests and online features described in policy.
6. Final customer-facing installation instructions, accurate release notes and known limitations, support and privacy links, distribution terms, website/download link to approved immutable artifact. Do not advertise a release or publish the website before approval. Existing separate website work remains separate.
7. Complete all five provenance gate references (full app, production build, native, packaged, channel-specific), owner acceptance JSON external to repository per release contract, and explicit publication approval. No merge or release is inferred by completing this checklist.

The production release process remains fail-closed. The interactive Finder step and production signing are not supplied by a successful hosted integration build.
