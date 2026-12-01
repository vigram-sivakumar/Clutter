# Security, privacy and licences

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. The existing rulebook, decisions and review gates remain binding. No new approval or release is inferred.

## Security boundaries and evidence

The [release architecture/security audit](../archive/legacy/release-architecture-security-audit.md) is a dated evidence ledger, not certification. Keep filesystem authorisation, atomic writes, recovery, renderer/IPC trust boundaries, network permissions, Worker configuration and distribution gates separate. The [base Tauri configuration](../../apps/app/src-tauri/tauri.conf.json) contains production CSP, empty static asset scope and default capability selection; dev CSP is separate. This is configuration evidence, not a proof of all effective native grants or packaged CSP behaviour. Read actual permission, native and renderer owners before making security assertions.

## Public documents and external evidence

[Privacy release record](../privacy-release.md), [privacy audit](../privacy-audit-2026-11-06.md), [privacy and App Store](../privacy-and-app-store.md), [App Store checklist](../mac-app-store-release-checklist.md), [public policy](../privacy-policy.md) and [support](../support.md) retain their original paths. Public-site files and legal/public text are protected from incidental restructuring. Older statements about unpublished policy or missing links must be reconciled against the later publication evidence, not blindly copied.

The 25 November Cloudflare dashboard confirmation closed the agreed logging verification scope. Account-wide API enumeration returned 403 and independent provider retention periods remain unverified; preserve those qualifications. This is historical evidence, not a fresh service check. Do not change external configuration or claim new privacy assurances.

## Licence and signing evidence

[Production dependency licences](../third-party-dependency-licenses.md) and [machine-readable inventory](../third-party-dependency-inventory.json) are a version-bound review, including bundled notices and source-availability links. Recheck on production dependency or bundled asset changes. Do not relocate machine inputs or notice files without checking build consumers. [Sparkle signing key recovery](../sparkle-signing-key-recovery.md) is an operational runbook; preserve restrictions and never include private signing material. Exact security reference and archive migration remain outstanding.
