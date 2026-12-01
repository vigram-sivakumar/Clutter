# Security, privacy and licences

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. The existing rulebook, decisions and review gates remain binding. No new approval or release is inferred.

## Security boundaries and evidence

The [release architecture/security audit](../archive/legacy/release-architecture-security-audit.md) is a dated evidence ledger, not certification. Keep filesystem authorisation, atomic writes, recovery, renderer/IPC trust boundaries, network permissions, Worker configuration and distribution gates separate. The [base Tauri configuration](../../apps/app/src-tauri/tauri.conf.json) contains production CSP, empty static asset scope and default capability selection; dev CSP is separate. This is configuration evidence, not a proof of all effective native grants or packaged CSP behaviour. Read actual permission, native and renderer owners before making security assertions.

## Public documents and external evidence

[Privacy release record](../privacy-release.md), [privacy audit](../privacy-audit-2026-11-06.md), [privacy and App Store](../privacy-and-app-store.md), [App Store checklist](../mac-app-store-release-checklist.md), [public policy](../privacy-policy.md) and [support](../support.md) retain their original paths. Public-site files and legal/public text are protected from incidental restructuring. Older statements about unpublished policy or missing links must be reconciled against the later publication evidence, not blindly copied.

The 25 November Cloudflare dashboard confirmation closed the agreed logging verification scope. Account-wide API enumeration returned 403 and independent provider retention periods remain unverified; preserve those qualifications. This is historical evidence, not a fresh service check. Do not change external configuration or claim new privacy assurances.

## Licence and signing evidence

[Production dependency licences](../third-party-dependency-licenses.md) and [machine-readable inventory](../third-party-dependency-inventory.json) are a version-bound review, including bundled notices and source-availability links. Recheck on production dependency or bundled asset changes. Do not relocate machine inputs or notice files without checking build consumers. [Sparkle signing key recovery](../sparkle-signing-key-recovery.md) is an operational runbook; preserve restrictions and never include private signing material. Exact security reference and archive migration remain outstanding.

## App Store privacy declaration — accepted decision

The owner-approved answer sheet in the [original privacy release record](https://github.com/vigram-sivakumar/Clutter/blob/4222dd3aa8090a774a557e30df8058a4faccf317/docs/privacy-release.md#app-privacy-declaration-app-store-connect-answer-sheet) declares Search History and Product Interaction, both not linked to identity, not used for tracking, and for App Functionality only. Do not select Data Not Collected. Notes and attachments processed solely on-device are not declared as collected. Preserve the complete original data-type matrix and submission answers; keep the declaration, manifest and published policy consistent. No new owner decision or Apple validation is inferred.

The [privacy manifest](../../apps/app/src-tauri/PrivacyInfo.xcprivacy) declares those two data types, no tracking, and file timestamp reasons 3B52.1, C617.1 and DDA9.1. ADR-069 removed the disk-space API rather than claiming an inapplicable reason. Run the existing privacy and bundle verifiers for the exact release; Apple validation remains a separate gate. Encryption/export classification remains open; bundled TLS is not evidence for an exemption.

## External verification and limitations

Use the 25 November evidence in the original privacy release record, not the superseded 6 November publication or dashboard instructions. Both Workers had persistent logging disabled, Logpush false and no tail consumers; the owner dashboard closed the agreed account verification scope despite API enumeration returning 403. Provider operational retention and rate-limit key retention remain unverified. DPA applicability was recorded on the basis of the self-service terms, not an independently verified historical acceptance record.

The Unsplash proxy keeps credentials server-side, validates forwarded requests, uses per-client rate limiting and does not persist search history. Direct image requests expose IP and request metadata to the receiving host. Production approval, deployed key tier, attribution registration and local-copy/hotlinking questions must be supported by the relevant external evidence, not assumed from a successful request. Do not change deployed configuration or legal text during documentation restructuring. Preserve the original network and local-data inventories as dated evidence, not current exhaustive guarantees; the earlier no-update-service statement predates direct updates.
