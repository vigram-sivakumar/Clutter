# Build, updates and publication

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. The existing rulebook, decisions and review gates remain binding. No new approval or release is inferred.

## Channel boundaries

The [distribution ODR](../sparkle-updater-and-beta-distribution-odr.md) defines one Markdown/persistence architecture with universal macOS artifacts. Direct DMG and Terminal installations use the unsandboxed Sparkle variant; the App Store variant retains the sandbox, security-scoped bookmarks and Apple update mechanism. This supersedes the earlier assertion that all packaged variants are sandboxed. Both require atomic writes and native authorisation. Direct Create Space uses Documents without Clutter's folder-authorisation panel; macOS may still request access. Profile migration preserves originals and does not move Space folders.

The pinned [Tauri config](../../apps/app/src-tauri/tauri.conf.json) uses `com.vigram.clutter`, minimum macOS 13.3 and the base entitlements; it runs version, atomic, privacy and production build checks before packaging. Base config alone does not describe the direct channel override. The universal architecture is not evidence of Intel runtime validation. Apple Silicon evidence and deferred Intel, Developer ID, notarization and App Store credential gates are recorded in the ODR and [security audit](../release-architecture-security-audit.md).

## Commands and gates

[Root and app scripts](../../apps/app/package.json) expose these development and read/verification actions:

| Purpose | Command |
| --- | --- |
| Native development | `npm run tauri dev` |
| Sandboxed development | `npm run dev:sandbox` |
| App build | `npm run build --workspace=apps/app` |
| Focused release checks | `npm run check:release` |
| Ad-hoc universal Store preflight | `npm run check:appstore` |
| Verify bundle | `npm run verify:bundle -- <path.app> <mode>` |

[check-release.sh](../../apps/app/scripts/check-release.sh) covers script syntax, provenance/bundle helper tests, version, Sparkle-enabled build, native permission and updater tests, and updates Worker checks. It does not establish native universal or delta installation. [check-appstore.sh](../../apps/app/scripts/check-appstore.sh) builds updater-free universal Store code without Apple distribution credentials; it does not upload or prove signed Store acceptance.

## Prepare and publish separately

The [release entry point](../../apps/app/scripts/release-channel.sh) requires explicit X.Y.Z matching the committed app manifest and, for Store, an explicit build number. It validates source/provenance and version, and takes a local lock. Prepare commands from the root (examples, not authorisation to execute):

```bash
npm run release:direct -- X.Y.Z --prepare
APP_STORE_BUILD_NUMBER=2 npm run release:appstore -- X.Y.Z --prepare
```

Follow the current runbook in [building and distribution](../building-and-distribution.md): clean exact source, immutable prepared artifacts, provenance.json, full app/build/native/packaged/channel checks, owner acceptance JSON external to the repository, then separate publication of the verified artifacts. Never treat the attestation as proof that tests ran; inspect evidence. Publishing is not a new build. Keep a single publisher, protect signing material and preserve recovery. The explicit publication commands and schema remain in the original runbook pending exact script crosswalk. No release approval is implied here.


## Active release checklist dependency and historical gates

The original [release checklist and verification baseline](../building-and-distribution.md#release-checklist-and-verification-baseline) is explicitly referenced by ADR-063, the Unsplash Worker runbook and sandbox automation. It cannot be replaced by a high-level command table; all current and historical checklist items, verification levels, exact evidence, owner/external gates and anchor references need individual disposition. The [App Store checklist](../mac-app-store-release-checklist.md#current-submission-gates) contains an explicit later Current submission gates section superseding older arm64-only checkbox and other baseline assumptions. Do not mark app name registration, signing credentials/profile, Apple validation, export-compliance determination, exact signed sandbox run, Intel runtime or install/update complete from universal ad-hoc packaging. The older permanent-delete choice is historical after ADR-072. Keep original runbooks binding until full checklist/command/credential-free evidence migration. No external account or publishing action is implied.
