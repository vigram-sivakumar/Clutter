# Security, privacy and licences

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. The existing rulebook, decisions and review gates remain binding. No new approval or release is inferred.

## Security boundaries and evidence

The [release architecture/security audit](../archive/legacy/release-architecture-security-audit.md) is a dated evidence ledger, not certification. Keep filesystem authorisation, atomic writes, recovery, renderer/IPC trust boundaries, network permissions, Worker configuration and distribution gates separate. The [base Tauri configuration](../../apps/app/src-tauri/tauri.conf.json) contains production CSP, empty static asset scope and default capability selection; dev CSP is separate. This is configuration evidence, not a proof of all effective native grants or packaged CSP behaviour. Read actual permission, native and renderer owners before making security assertions.

## Public documents and external evidence

[Original privacy release evidence](https://github.com/vigram-sivakumar/Clutter/blob/4222dd3aa8090a774a557e30df8058a4faccf317/docs/privacy-release.md), [privacy audit](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/privacy-audit-2026-11-06.md), [privacy and App Store](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/privacy-and-app-store.md), [App Store checklist](app-store-checklist.md), [public policy](../privacy-policy.md) and [support](../support.md) remain accessible; the former privacy release path is an approved compatibility pointer. Public-site files and legal/public text are protected from incidental restructuring. Older statements about unpublished policy or missing links must be reconciled against the later publication evidence, not blindly copied.

The 25 November Cloudflare dashboard confirmation closed the agreed logging verification scope. Account-wide API enumeration returned 403 and independent provider retention periods remain unverified; preserve those qualifications. This is historical evidence, not a fresh service check. Do not change external configuration or claim new privacy assurances.

## Licence and signing evidence

[Production dependency licences](../third-party-dependency-licenses.md) and [machine-readable inventory](../third-party-dependency-inventory.json) are a version-bound review, including bundled notices and source-availability links. Recheck on production dependency or bundled asset changes. Do not relocate machine inputs or notice files without checking build consumers. [Sparkle signing key recovery](../sparkle-signing-key-recovery.md) is an operational runbook; preserve restrictions and never include private signing material. Exact security reference and archive migration remain outstanding.

## App Store privacy declaration — accepted decision

The owner-approved answer sheet in the [original privacy release record](https://github.com/vigram-sivakumar/Clutter/blob/4222dd3aa8090a774a557e30df8058a4faccf317/docs/privacy-release.md#app-privacy-declaration-app-store-connect-answer-sheet) declares Search History and Product Interaction, both not linked to identity, not used for tracking, and for App Functionality only. Do not select Data Not Collected. Notes and attachments processed solely on-device are not declared as collected. Preserve the complete original data-type matrix and submission answers; keep the declaration, manifest and published policy consistent. No new owner decision or Apple validation is inferred.

The [privacy manifest](../../apps/app/src-tauri/PrivacyInfo.xcprivacy) declares those two data types, no tracking, and file timestamp reasons 3B52.1, C617.1 and DDA9.1. ADR-069 removed the disk-space API rather than claiming an inapplicable reason. Run the existing privacy and bundle verifiers for the exact release; Apple validation remains a separate gate. Encryption/export classification remains open; bundled TLS is not evidence for an exemption.

## External verification and limitations

Use the 25 November evidence in the original privacy release record, not the superseded 6 November publication or dashboard instructions. Both Workers had persistent logging disabled, Logpush false and no tail consumers; the owner dashboard closed the agreed account verification scope despite API enumeration returning 403. Provider operational retention and rate-limit key retention remain unverified. DPA applicability was recorded on the basis of the self-service terms, not an independently verified historical acceptance record.

The Unsplash proxy keeps credentials server-side, validates forwarded requests, uses per-client rate limiting and does not persist search history. Direct image requests expose IP and request metadata to the receiving host. Production approval, deployed key tier, attribution registration and local-copy/hotlinking questions must be supported by the relevant external evidence, not assumed from a successful request. Do not change deployed configuration or legal text during documentation restructuring. Preserve the original network and local-data inventories as dated evidence, not current exhaustive guarantees; the earlier no-update-service statement predates direct updates.

## Complete submission answer sheet and manifest evidence

The following preserves the accepted answer sheet and dated manifest investigation in full, with relocated relative links. The source is the archived privacy release record; external validation remains pending.

## App Privacy declaration (App Store Connect answer sheet)

Basis: Apple defines "collect" as transmitting data off the device so that you or your third-party partners can access it for longer than needed to service the request in real time, and says on-device processing is not collection ([App Privacy Details](https://developer.apple.com/app-store/app-privacy-details/)).

**Decision.** Declare two data types, both **not linked to the user**, **not used for tracking**, with purpose **App Functionality**: **Search History** and **Product Interaction**. Do not choose "Data Not Collected".

Why not "Data Not Collected": the search text and the report that a photo was picked or saved pass through Clutter's own Worker to Unsplash. The Worker keeps neither (code and settings checked). But whether Cloudflare keeps the request's URL beyond serving it is not established (Cloudflare gives no retention period for customer request data), and Unsplash's API terms say it may track searches and records downloads. Apple's definition names partners "whose code you've added to your app", which Unsplash is not, so "not collected" has a literal defense. The user's rule for unestablished third-party retention is the conservative declaration, so it is declared.

Why not more: image requests to Unsplash's image servers and to other websites are made by the web view directly, the way any web page loads an image. Clutter's code transmits nothing in them and Clutter's infrastructure is not involved, so they are described in the privacy policy rather than declared. IP addresses are not a data type in Apple's list. If App Review or Apple Developer Support says Unsplash's view tracking must be declared, add Product Interaction purposes accordingly; it is already declared.

### Data type by data type

| Data type | Collected | Linked | Tracking | Purpose | Retained beyond real-time processing |
| --- | --- | --- | --- | --- | --- |
| Search History | **Yes** (cover search text) | No | No | App Functionality | By Clutter: no. By Cloudflare or Unsplash: not established, so declared |
| Product Interaction | **Yes** (photo picked or saved, reported to Unsplash) | No | No | App Functionality | By Clutter: no. By Unsplash: yes, it records downloads |
| User Content (notes, attachments, photos) | No: processed on the device only | n/a | n/a | n/a | n/a |
| Contact info, health, financial, precise or coarse location, sensitive info, contacts | No | n/a | n/a | n/a | n/a |
| Browsing History | No (links open in the user's browser; Clutter sees none) | n/a | n/a | n/a | n/a |
| Identifiers (User ID, Device ID) | No: no account, no identifier, none sent | n/a | n/a | n/a | n/a |
| Purchases | No | n/a | n/a | n/a | n/a |
| Usage Data: Advertising Data, Other Usage Data | No | n/a | n/a | n/a | n/a |
| Diagnostics (crash, performance, other) | No: no crash or performance reporting | n/a | n/a | n/a | n/a |
| Surroundings, Body, Other Data | No | n/a | n/a | n/a | n/a |

### What to select in App Store Connect

1. App Privacy, "Do you or your third-party partners collect data from this app?": **Yes**.
2. Select **Search History** and, under Usage Data, **Product Interaction**. Select nothing else.
3. For each: linked to the user's identity? **No**. Used for tracking? **No**. Purpose: **App Functionality** only.
4. Privacy policy URL: the published address of [privacy-policy.md](../privacy-policy.md). Privacy choices URL: leave empty. Support URL: the published address of [support.md](../support.md).

Keep the label, the privacy manifest's `NSPrivacyCollectedDataTypes` and the policy identical. The label is the owner's attestation to Apple; if Cloudflare's or Unsplash's retention is later established as nil, it can be reduced.

## Privacy manifest

[PrivacyInfo.xcprivacy](../../apps/app/src-tauri/PrivacyInfo.xcprivacy), placed in `Contents/Resources` by `tauri.conf.json`.

| Key | Value |
| --- | --- |
| `NSPrivacyTracking` | false; `NSPrivacyTrackingDomains` empty |
| `NSPrivacyCollectedDataTypes` | Search History and Product Interaction, each not linked, not tracking, App Functionality (matches the sheet above) |
| `NSPrivacyAccessedAPITypes` | File timestamp only: `3B52.1` (files the user granted access to), `C617.1` (files in the app container), `DDA9.1` (shown to the user) |

Reason codes and API lists were read from Apple's documentation data on 2026-11-06 ([required reason API](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api)). Findings that changed the manifest work:

- **Disk space (`fstatfs`).** Apple's disk-space reasons are displaying free space, checking there is enough space to write or delete files (with observably different behavior), a user-submitted bug report, and health research. Clutter only read the filesystem *name*, which none describes, so declaring one would have been false. The call was removed instead: the volume type is now read through the system's volume type-name value ([ADR-069](../adr/069-volume-type-is-read-without-a-disk-space-api.md)), with identical results on APFS, HFS+, exFAT and FAT32 volumes. The shipped executable imports no `statfs`, `fstatfs`, `statvfs`, `fstatvfs` or `getattrlist`.
- **`clock_gettime`.** Apple's system-boot-time list names `mach_absolute_time` (and `systemUptime`); `clock_gettime` is not on it, and the executable does not import `mach_absolute_time`. No declaration.
- **Other categories.** User defaults, active keyboards: no use found (symbols and strings). Third-party SDK manifests: Apple's list of SDKs that need a manifest and signature names no Rust, Tauri or WebKit component; the executable's own manifest covers the APIs its statically linked crates use. `ring` derives from BoringSSL, which is on the list; reading of "repackaged" SDKs is unconfirmed.

Checks, run by `npm run check:privacy` (structure only) and by `verify:bundle` on a built bundle (structure and a match with the executable's imports; an undeclared category or a declared-but-unused one fails): see `apps/app/scripts/check-privacy-manifest.py`. **Not done:** Apple's own validation, which needs an upload with an Apple account (Transporter or `altool`). Apple's validator remains the last word.


## Current Cloudflare verification — 25 November 2026

This section supersedes the historical settings and publication statements below. Read-only API checks used the account selected by the existing Wrangler login. No service configuration or policy was changed.

| Surface | Verified deployed state |
| --- | --- |
| Updates Worker | Logpush false, observability null, no tail consumers. Only the release R2 bucket is bound. The deployed JavaScript matches the repository dry-run bundle byte-for-byte. |
| Unsplash proxy Worker | Logpush false, observability null, no tail consumers. Bindings are the allowed origins, per-client rate limiter and the Unsplash secret. The deployed JavaScript matches the repository dry-run bundle byte-for-byte. |
| Privacy Pages project | Web Analytics tag absent and analytics token unconfigured. No Analytics Engine datasets or service bindings are configured for production or preview. Production remains the approved 25 November deployment. |
| Public website | Homepage, privacy and contact returned successfully through curl and contain no script tags or analytics markers. The privacy page matches the committed HTML byte-for-byte. |
| Account-wide Logpush jobs | The API returned HTTP 403, code 10000. The existing login cannot enumerate account jobs. Both reviewed Workers independently report Logpush false. Dashboard confirmation completed below; API enumeration remains unverified. |

The update Worker writes no application request logs. The Unsplash proxy emits event names and upstream status only, uses the client IP for rate limiting, and does not persist search history. The deployed script comparison confirms that the reviewed behavior is live.

Cloudflare documents Workers Logs as an opt-in persistent log facility. Neither deployed Worker enables it. The absence of Workers Logs does not establish a zero-retention guarantee for Cloudflare's independent operational or security processing. Its privacy policy uses purpose-dependent retention, and the rate-limit binding documentation specifies its counting window without establishing a retention period for client keys. The published Clutter policy already explains provider receipt of IP/request information and processing and retention under provider policies. This review found no disclosure change needed.

### Owner dashboard confirmation — 25 November 2026

The owner signed in and supplied dashboard screenshots between 16:57 and 17:00 IST. Production Settings → Observability for both `updates` and `unsplash-proxy` show Logs, Traces and Issues disabled and no export destinations. The Unsplash dashboard separately reports Observability disabled and shows the encrypted API secret and rate-limiter binding. The account-level Observability → Export → Logpush page shows a subscription invitation, not a configured job list. Together with the earlier per-Worker API results (Logpush false and no tail consumers), this is accepted as sufficient dashboard evidence for the current release gate; the account-wide API enumeration still returned HTTP 403 and was not independently completed.

The owner confirmed standard free self-service account registration. Cloudflare states that its standard DPA is incorporated by reference in the Self-Serve Subscription Agreement; the published DPA is version 6.4, effective 3 April 2026. Applicability is recorded on that basis, not as an independently verified historical acceptance record. See [Cloudflare Customer DPA](https://www.cloudflare.com/cloudflare-customer-dpa/) and [Cloudflare GDPR FAQ](https://www.cloudflare.com/en-in/trust-hub/gdpr/).

**Disposition: Cloudflare account verification closed for the current release scope.** No configuration changes, subscription purchase or deployment were made or required by the check. Provider-side operational retention and rate-limit key retention remain without a verified fixed period. The conservative App Privacy answer sheet and published policy remain unchanged. Dashboard screenshots were reviewed in the conversation and are not committed to the public repository.

[Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/) · [Workers Logpush](https://developers.cloudflare.com/workers/observability/logs/logpush/) · [Rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) · [Cloudflare privacy and retention](https://www.cloudflare.com/privacypolicy/)


## Remaining privacy and service operational gates

The 6 November [original release record](https://github.com/vigram-sivakumar/Clutter/blob/4222dd3aa8090a774a557e30df8058a4faccf317/docs/privacy-release.md#unsplash-production-configuration) preserves the exact production-key check, quota/failure behaviour, referral registration, custom-domain migration dependencies and external approval instructions. These are conditional operational procedures, not authorisation to deploy, change a secret, or submit to Apple. The historical publication checklist is superseded by the 25 November deployed-page evidence; retain the current legal-link verifier and require matching published URLs for Store submission. The [original first privacy audit](https://github.com/vigram-sivakumar/Clutter/blob/4222dd3aa8090a774a557e30df8058a4faccf317/docs/privacy-and-app-store.md) records the unresolved bundled TLS classification, and the [second audit](https://github.com/vigram-sivakumar/Clutter/blob/4222dd3aa8090a774a557e30df8058a4faccf317/docs/privacy-audit-2026-11-06.md) records dated local-data and network inventories, attribution and saved-copy limitations. None is evidence of a new external check.

## Historical privacy audits — disposition

The [first audit](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/privacy-and-app-store.md) and [6 November audit](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/privacy-audit-2026-11-06.md) remain intact in the [historical archive](../archive/README.md). Their dated findings are evidence, not independent current policy. The later accepted answer sheet and 25 November verification above supersede earlier disclosure and logging assumptions; encryption classification and provider retention remain open. The unchanged shipped privacy manifest contains a historical comment citing the former audit path; its source evidence is preserved through the archive catalogue and original commit, not a new compatibility page. No manifest edit is required for this documentation migration.
