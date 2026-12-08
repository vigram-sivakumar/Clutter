# Page and folder image icons — rollout ledger

Status: isolated implementation candidate; verification deferred, not accepted.
Branch: `testing/url-paste-image-embed`. Phase 5A baseline: `007c63f83b7ccf017c9b96c1d37b63627b268c01`.

## Scope and existing contracts

Post-migration feature work. Rules 1, 2, 5, 6, 7, 9, 10 and 12 in ARCHITECTURE_RULES.md; frozen specification §§5–7, 11–12; ADR-017, ADR-048, ADR-049, ADR-081, ADR-083/084; durability contract. Existing aggregate operations retain ownership: `FolderOperations.create(name, parentId)`, `FolderOperations.open(id)`, `FolderOperations.rename(id, name)`, `PageOperations.rename(id, title)`, and both `updateMetadata` methods. No change to these signatures, persistence operations, queue admission, editor, navigation or sync policy. The existing Application media import boundary is extended for creation before a target id exists; its shared validated import uses the same Attachments path, indexed-resource check and trackWrite admission as existing-resource replacement. No separate asset writer or new subsystem.

A user-picked local path is temporary dialog state only. An imported, indexed vault-relative reference is the only new durable identity. Existing name, description and metadata updates keep their existing Committed/Durable/Reconciled lifecycle; no multi-file transaction or new durability guarantee. A successful import followed by a failed metadata write may leave the imported attachment, as for existing media imports. Rename and metadata are still separate operations (a successful rename is not rolled back if subsequent image import fails). Neither selection nor cancellation starts import or metadata writes. A pending local image uses the existing image glyph until imported, avoiding a raw external filesystem URL or enlarged native asset scope; an existing persisted image uses AppIcon/AppThumbnail.

## Phase 5A behavioural preservation

| Contract | Owner / entrypoints | Preserve / approved delta | Required assertions | Evidence |
| --- | --- | --- | --- | --- |
| One shared dialog and picker; ADR-048 | NewFolderContent, NewFolderDialog, ResourceMenuDialogs | Sidebar/collection create and note/folder rename gain the image tab. File rename, Create template and tags remain unchanged. | Existing emoji-only, name-only, duplicate-name, template, focus and Cancel tests retained; production create button accessibility label becomes Choose icon. | Source reviewed; tests unexecuted |
| Staged choice and explicit removal | NewFolderContent and IconPicker | Select emoji/image mutually exclusively; existing icon not touched by name-only edit; no import until Create/Save. | NewFolderContent tests for staged upload, Cancel, clear, unchanged identity, failed submit/retry. | Source reviewed; tests unexecuted |
| Canonical media ingress | Application.importIndexedResourceIcon, MediaImports, createAndOpenFolder | Existing-resource image upload still goes through setResourceIconFromUpload; new folders import before create; indexed reference only. | PageHost.folderCreation real in-memory import/registration/metadata and failed-import no-create cases. | Source reviewed; tests unexecuted |
| Correct resource and metadata ownership | buildResourceMenuOptions, PageOperations, FolderOperations | Existing name-first rename workflow preserved; unchanged image omitted from patch; explicit emoji/remove normalises both fields; failed upload retains previous identity. | PageHost.collectionRename tests: unchanged image, explicit clear, real image upload, failed upload; existing rename and unrelated-metadata tests retained. | Source reviewed; tests unexecuted |
| Failure and lifecycle | Existing facade and Gate boundaries | No direct Vault mutation or filesystem I/O in UI. Existing archived/read-only and capability rules unchanged. | Applicable archived controls, admission, metadata, sync and native focus/overlay tests at verification. | Source reviewed; tests unexecuted |

## Outstanding

Phase 5B: complete consumer and obsolete UI audit; review invalid/missing-reference policy against the approved current contract (archived historical plan contains earlier cleanup guidance; current resolver intentionally retains missing references), upload failure and concurrency edges, and review image outline/fallback geometry in native WebKit. Phase 6: exact final candidate typecheck, focused/affected tests, full portable regression/build, native checks and owner-approved fast-forward promotion. No runtime test command was invoked in this remote editing session; no green result or native acceptance claimed. The full regression suite remains deferred at the owner's instruction. No changes to the collection Add card, colours, tags, editor interactions or main branch.


## Phase 5B — consumer parity checkpoint

Source baseline `7645f8349c644d521727454619e6607e6ee8a27b`. UI/Features and Composition Root only. Frozen specification §§11–12; rules 5–7 and 11; ADR-048, ADR-081. Existing Application resolver `resolveIconImageForDisplay(reference: string | null | undefined): string | null` remains the only reference-to-URL owner. No aggregate API, persistence, Sync, import, template-application policy, selection, navigation or Markdown changes; no durability guarantee change.

| Contract | Owner and entrypoints | Preserve / correction | Required assertions | Evidence |
| --- | --- | --- | --- | --- |
| All existing template/folder identities | buildNoteLocationFolders, DefaultNoteLocationSetting, PreferredTemplates, TemplateSuggestions | Carry iconImage in the existing DTO and AppIcon; keep ordering, selection, settings writes and text-only trigger. Measure template row after identity changes. | Folder adapter, default-location fallback, preference picker/row, template suggestion selection tests; prior assertions retained. | Source reviewed; unexecuted |
| Active Space resolution | ActiveSpaceSettingsDialog (sibling of AppLayout), IdentityImageContext | Same indexed resolver, scoped to live Application; none while closed. No second resolver or cache. | Real Application/Settings integration, reference resolution and null Application, existing shell continuity tests retained. | Source reviewed; unexecuted |

Remaining: raw DOM emoji fallback parity, source-wide consumer and duplication audit, admission/failure and asset rewrite lifecycle, documentation. Current media rollout explicitly retains missing/conflicting references without destructive repair. No full regression, focused checks, build or native checks executed; no acceptance or main promotion.

### Native fallback parity

Baseline `a3a2dca716be1af75a3e52f7937b1cbe39289889`. Frozen specification §12, editor decision log (WikiLink icon/DOM structure, inline semantic token and nested editor ownership), ADR-048; presentation only, no new API, file writes, metadata repair, Markdown changes, transaction/selection changes or navigation. Existing native thumbnail adapter now selects the surviving emoji fallback when supplied, exactly as AppIcon does for hand-edited conflicting references. WikiLinkWidget, NoteEmbedWidget and completionRow pass their existing glyph styling. Ordinary asset previews still use their previous fallback policy. Shared thumbnail, WikiLink, embed and completion tests assert correct fallback before load and on failure, absence of the competing system glyph, image-only success, and unchanged source. Prior assertions retained. Source reviewed; typecheck, focused/full regression, build and native checks unexecuted. Remaining: consumer inventory beyond inspected paths, callback duplication, guarded upload/asset lifecycle audit, static test consistency and final documentation. No merge or acceptance.

### Guarded reference maintenance and real-import fixture audit

Baseline `ba56bc007273e2a25025010def0ac69975fa5233`. Rules 2, 5, 6, 9, 10 and 12; frozen specification §§5–7; ADR-048/049, ADR-083/084 and existing guarded asset move contract. Shared `normalizeIconPatch` distinguishes an explicit user selection (mutually exclusive, unchanged) from a guarded reference rewrite (requires a valid replacement path; may not edit the emoji). Both aggregate facades select maintenance mode only with an existing reference guard and expected icon path. No new Gate operation, admission lane, disk writer, reference planner or rollback guarantee. This preserves an externally authored fallback on relocation, not a new user-facing dual-selection feature. Expected path remains compared at the existing admitted mutation boundary; concurrent explicit emoji choice still clears the image and makes the obsolete move update a no-op.

| Contract | Owner / scope | Assertions | Evidence |
| --- | --- | --- | --- |
| Selection vs maintenance | iconPatch, PageOperations.updateMetadata, FolderOperations.updateMetadata | Valid guarded rewrite omits emoji from patch; rejects clear, invalid path and emoji changes; ordinary selection normalizes pair. | Source reviewed; unit coverage added, unexecuted |
| Actual move and durability | Application.assetMove; existing guarded post-move writers and serializer | Real note/folder conflicting metadata survives path rewrite in model and on disk; later explicit selection/removal still clears counterpart; existing stale-choice test retained. | Source reviewed; integration coverage added, unexecuted |
| Real import test setup | PageHost.collectionRename, PageHost.folderCreation, ActiveSpaceSettingsDialog | Direct Application fixtures assign the root as existing Application.assetMove test does, rather than relying on bootstrap-only root initialization; no production change to bootstrap. | Source reviewed; unexecuted |

No full regression, typecheck, focused runtime test or native execution. Remaining review: callback wiring and obsolete source, exact/case-insensitive reference resolution parity, post-import/pre-commit target lifetime, especially draft promotion. No acceptance or main promotion.

### Reference-resolution parity

Baseline `50ee6a766f28713d08f216b84610bd400e20fdbb`. Rules 4, 7, 9; ADR-039, ADR-049, ADR-083/084; frozen specification §§4–5. The existing shared icon metadata module now owns literal, indexed image-reference resolution; VaultPath owns segment validation. Display and asset catalogue use the same validation, resource kind and case folding; catalogue uses a disposable lookup, not persistent index/state. The move planner still rewrites exact spellings only and refuses a non-exact spelling that displays the moved image. Existing conservative alternate-spelling refusal and archive-retention rules remain, including retention for potentially restorable missing references. Ordinary cover, Markdown, WikiLink and avatar resolution, eligibility, persistence and admission ordering are unchanged. No change to Committed/Durable/Reconciled guarantees. No new writer or subsystem.

| Contract | Assertions | Evidence |
| --- | --- | --- |
| Render only a public indexed literal image; preserve case-insensitive display | Application.coverImage: exact/case variant, unsafe/unindexed/encoded/internal path rejection; missing image fallback | Source reviewed; unexecuted |
| Catalogue matches rendered identity | AssetCatalogBuilder: case variant counts, literal percent name not decoded, invalid/internal references do not count; existing cover/embed usage tests retained | Source reviewed; unexecuted |
| Conservative relocation | rewriteMovedAssetReferences: reject non-exact case spelling of displayed image; no writer invoked; exact reference and stale guard tests retained | Source reviewed; unexecuted |

Outstanding: post-import asset lifetime and draft promotion, callback and obsolete-source audit, native geometry and verification. Full regression remains deferred; no runtime tests executed, no main promotion.

### Owner-approved appearance amendment — 7 December 2026

Baseline `5f5e2fe3cd4f4a31fd814833ea342b1f10a73c6f` (outline removal). Owner requests removal of the drop-shadow cutout, scale rather than opacity on editable page/Space avatars, and correction of the Upload button contrast. Shared image identity uses the existing borderless AppThumbnail at full size; remove outline API/CSS from React and native renderers, retain fallback and ordinary asset inset edge. Shared editable picker trigger scales only the visual to 0.94 over 180ms, entering and leaving, with reduced-motion opt-out; Space details setup uses the same motion. Static/read-only controls remain unaffected, hit targets and overlay anchors stay fixed. Upload used a primary Button with a neutral background override; remove the override and select the existing filled variant through ImagePickerUpload, leaving the cover upload default primary. Rules 4, 6, 7; ADR-048; no new layout, persistence, admission or durability owner. Prior outline assertions change only to match the explicit appearance amendment; existing load/error and interaction tests retained; picker test asserts the selected Button variant. Source review only; typecheck, focused/full regression and native visual validation unexecuted. Remaining audit: asset lifetime during import/draft promotion, duplicate callbacks and source-wide obsolete code inventory. No main integration.

### Guarded imported-asset lifetime

Baseline `20a179019e959277a50bf9c3f93604c949bc6b36`. Rules 1, 2, 5, 6, 9, 10; frozen specification §§4–7, ADR-017, ADR-083/084 and durability contract. MediaImports returns the registered image and reference guard captured within the existing import admission, rather than looking up a reused pathname later. New-folder dialog passes the guard to its existing metadata update. Existing saved page/folder uploads retain expected-identity comparisons and add the asset dependency to the existing Gate admission. Guarded draft promotion uses that same optional dependency on the existing create operation; a losing guarded create refuses rather than merging stale body/identity, while a draft already promoted before updateMetadata follows the ordinary guarded save. No new queue/writer or nested lease; path remains admitted through the metadata mutation. This protects against reconciled in-process asset movement, archive and identity replacement, not arbitrary unobserved external changes. Import and target creation/metadata remain separate; failure may leave an imported asset or created folder, never blindly delete it. Existing general unguarded draft promotion races are not redesigned here. Committed/Durable/Reconciled semantics unchanged.

| Contract | Positive/negative evidence |
| --- | --- |
| Existing page/folder replacement | Existing import and stale-choice tests retained; new real archive-before-update tests preserve prior icon and refuse invalid image. Source reviewed, unexecuted. |
| Draft promotion | Existing draft image selection/removal test retained; invalid dependency refuses create and leaves draft alive. Source reviewed, unexecuted. |
| Folder creation | Same staged import, parent resolution, create, metadata, open order; guard travels to metadata; integration tests retained. Source reviewed, unexecuted. |

Remaining: deterministic overlapping admission/promotion race coverage and review of the ordinary losing-create metadata merge (including icon pair), callback duplication and obsolete-source audit. No typecheck, targeted/full test or native execution; isolated candidate only. No main promotion.

Follow-up source review: all local imports share the existing allocation/registration call; the unguarded folder create path retains the original two-argument metadata call. Added the positive guarded-draft promotion assertion. Tests remain unexecuted.

### Icon metadata promotion race

Baseline `03b578d0aa551f0f5d4f8a445b3c780422bd29e6`. ADR-017 §4, ADR-083, spec §§5–6, rules 1, 2, 5, 10. Existing create operation accepts an optional application-owned metadata-only intent for a draft icon selection. PageOperations supplies its already-normalised patch including explicit nulls and canonical spelling handling. When an earlier create wins, Gate applies that intent against the existing page and retains its current durable body rather than reconstructing the intent from serialized frontmatter (where null fields were omitted). Guarded upload still refuses a losing create at the admitted reference proof; ordinary body create and unrelated metadata promotion paths keep their established behavior. No new writer, operation kind, queue, storage format, or durability guarantee. Positive and reverse-order identity races, body preservation and guarded losing promotion assertions added through real PageOperations/Gate with persisted source checks. Source reviewed; all runtime checks unexecuted. Empty-draft no-op removal remains unchanged; no new cancellation semantics for pending uploads. Outstanding callback deduplication and obsolete code audit.

### Shared immediate picker feedback

Baseline `729e3d0f5bc1f922db29113146b0d525d9a2eaf6`. Rule 4 and ADR-048: existing ResourceIconUploadContext module owns the immediate upload/feedback adapter used by AppLayout, PageHost and resource menus. It forwards the exact resource identity and path, calls the same Application operation, and reports the same rejection once; no persistence or eligibility changes. Awaited Rename and folder creation submissions remain distinct because their dialog owns errors and retry state. Added adapter dispatch/failure assertions. Source reviewed; execution outstanding.

### Final source cleanup checkpoint

Baseline `b048f00cdec469a2c356ed3bfc29b905dc932f7a`. Post-migration UI/Features and shared presentation; rules 4, 6, 7 and ADR-048. No persistence, editor transaction, selection, navigation, indexing or admission changes. Checked the 172-file feature delta against the branch tree, removed-picker and former cutout/thumbnail selector references, and the shared React/DOM thumbnail contract. Existing picker components are retired in the branch; legacy names found only in test descriptions/comments (updated). Added-path imports in the compare patches resolve to branch files (static path inventory, not a TypeScript compiler). Decorative image pixels must not intercept the enclosing row/link/avatar; shared thumbnail CSS restores that contract, including native completion rows. Ordinary media-card previews are not AppThumbnail and remain untouched. Preserve explicit React loading visibility because CSS-free test hosts already assert it; no speculative removal of that fallback. Native load callback uses the existing handler directly. New source-style assertions cover non-interactive pixels, loading visibility, ordinary inset edge and the owner-approved absence of shape shadow. No geometry or hover changes. Full source-wide proof is limited by connector-based inspection (default-branch search plus exact candidate-file reads; not a checkout-wide grep). Remaining verification: local typecheck, focused tests, full regression, build, actual WebKit/manual acceptance, and fast-forward main preparation. No runtime verification or main integration. Do not treat the candidate as accepted.

### Image-tab URL ingress (owner approved, 7 December 2026)

Baseline `e572c4d2a25842a8ee5566e6b3733e7bbd5cf71b` (collection Add-card candidate). Post-migration UI/Features, Application/MediaImports, SpaceProfileStore and existing vault media allocation. Rules 1, 2, 4, 6, 7, 9, 10; ADR-048, ADR-063/064, ADR-083/084. IconPicker Image tab uses shared ImageUrlField/useImageUrlDraft extracted from the cover Link picker. URL input above neutral Upload, centred “or”, footer Cancel/primary Save spaced apart. Save validates direct HTTP(S) image load and submits through the same existing image-source callback; typing never submits; Cancel, edit, tab switch, remove, upload and dismissal invalidate an outstanding check. No Unsplash-specific icon browsing, photo-page conversion or cover resizing. Cover retains its provider attribution and download-reporting semantics. URL sources are downloaded and stored locally through existing managed image owners: public indexed Attachments for page/folder, private .clutter/media for Space avatars; existing byte/type/size validation, no-clobber allocator, Sync registration, expected-identity and admitted asset guards retained. No new remote metadata, storage shape, capability gate, writer, queue, reference-rewrite pipeline or rollback promise. In Create/Rename and Space setup the picker Save stages the URL and shows its thumbnail; parent dialog confirmation imports/commits as with upload. Cancel changes only picker draft; previous identity remains. Native upload applies through original immediate/staged host action without Save. Explicit URL Save can contact the source host and subsequent download may fail; imported public attachment can remain on a later metadata failure as already documented. Committed/Durable/Reconciled guarantees unchanged.

| Contract | Evidence | Status |
| --- | --- | --- |
| URL submit/cancel | Primary Save, empty disabled, no request on typing, valid load, invalid/failed URL, cancellation before probe resolves, upload supersedes pending check | Tests added, source reviewed, unexecuted |
| Cover Link | Existing URL validation, Unsplash lookup and tracking, Add and error tests retained | Unexecuted |
| Public icon import | Real Application: indexed attachment, old emoji cleared, cover/body unchanged, PDF refused | Tests added, unexecuted |
| Private avatar | Active/inactive Space use existing managed storage, failure preserves old reference | Tests added, unexecuted |
| Other hosts | Existing page/folder callbacks and parent dialog submission lifecycle reused, emoji-only unchanged, staged URL preview | Source review, native verification pending |

Isolated candidate only; full regression still deferred until merge preparation. No typecheck, focused execution, native visual or network verification yet. Previous manual acceptance applies to earlier picker tree, not this amendment.

Follow-up source review: added parent-dialog staged-URL thumbnail coverage and cover pending-edit/unmount cancellation assertions. Manual and portable/native execution remain outstanding. No tests were run in the remote-only environment.


### Compact Image-tab footer (owner approved)

Baseline `75deca2ad448a8906d986b1faa8571f8a674a44d`. Post-migration UI/Features only; frozen specification §12, rules 4, 6, 7 and ADR-048. Existing IconPicker and Button own presentation; no public API, import, persistence, navigation, editor, admission or durability change. Approved delta: Cancel uses outline, Save retains primary, both use existing small size (24px height, 6px radius); Image-tab bottom padding becomes 8px, matching existing 8px footer top padding. Emoji-tab bottom padding remains 12px; URL field, Upload, header, divider, inter-panel gaps and shared Button defaults remain unchanged. The existing tab state drives a scoped style selector, with no second state owner.

| Contract | Preserve / approved change | Assertions / evidence |
| --- | --- | --- |
| Shared picker presentation | Both footer controls compact; Cancel outline; Save primary; Upload still large/filled; Emoji layout retains original padding. | IconPicker tab-switch and class assertions added; CSS selector scoped to Image. Source reviewed, unexecuted. |
| URL draft and media actions | Save validation, disabled state, Cancel invalidation, native upload supersession and existing emoji/remove behaviour unchanged. | Existing URL, upload, cancel, removal and emoji-only assertions retained. Source reviewed, unexecuted. |

Isolated testing candidate only. Typecheck, affected tests, full portable/build and real WebKit geometry checks not executed in remote-only session; final verification remains required. No main promotion.

### Footer label typography (owner approved)

Baseline `09105634c74242c78f00fd711a504dbe51e4b32b`. Owner's 12px request interpreted as label font size, not control height. UI/Features only, frozen specification §12, rules 4, 6, 7 and ADR-048. Existing IconPicker footer uses the existing caption typography tokens (12px/16px); direct-child selector limits the change to Cancel and Save, including Saving… state. Preserve both 24px controls, 6px radius, outline/primary variants, existing spacing, Upload/input/header and other Button consumers. No API, state, callback, persistence or durability change. Existing semantic URL tests retained; portable source-style assertion added. Reviewed, unexecuted; typecheck, affected/full tests, build and native geometry remain pending. Isolated candidate only.

### Regression build correction — frozen WikiLink transport

Baseline `f7261ee84440bebea4f8cb78e78203a4d19c0453`; GitHub Actions run 47882207225: both native frontend builds failed TS2322 at SnapshotRenderJob.ts:88; Rust tests not reached; dependency audit passed; portable job pending at diagnosis. Post-migration UI/Features only, frozen spec §12, rules 4, 6, 7 and the binding WikiLink injected-resolution/editor-persistence contracts. The existing snapshot adapter reconstructs the discriminated union after replacing local URLs with frozen media; a conditional spread of previewUrl across both resolved variants widened the note-only undefined field. Narrow on the existing pageId discriminant before adding asset preview; keep shared iconUrl freezing. No change to the canonical resolver, its type, capture observation/manifest, editor renderer, Markdown, activation, persistence, or cache policy; no assertion/cast or contract relaxation.

| Contract | Preserve / correction | Evidence |
| --- | --- | --- |
| WikiLink semantic variants | Page identity only; non-page identity/preview; unresolved and ambiguous unchanged; exact observed inputs and inert activation | Existing exact-input test retained; new frozen note/folder/image/unresolved/ambiguous assertions and missing-media rejection | 
| Frozen media ownership | Same manifest URL substitution, missing media invalidates capture; no live fetch or new lookup owner | Existing snapshotMedia coverage retained; new transport checks source reviewed |

Isolated strict TypeScript reproduction of the union and adapter shape: original TS2322 reproduced, corrected shape passed with local tsc. This is not a full repository compile. New runtime tests unexecuted locally; exact candidate CI full regression, native and manual acceptance remain required. No main promotion.

### Full regression recovery — approved UI contract and optional metadata assertions

Baseline `3aca31ce6ce5d6ff1a179aceab1887a93209abe1`; run 47883789451 attempt 2: 19,209/19,222 tests passed, 13 failed in six files. Both native builds/Rust suites and security audit passed; architecture audit reported zero violations. Post-migration verification correction only; no production changes, public API, write path, admission, rendering, state or durability change. Frozen spec §§5–7, 12; rules 2, 4, 6, 7, 12; approved 7 December appearance amendment and shared picker/identity rollout above. PageMetadata/FolderMetadata explicitly permit absent or null iconImage; PageRebuilder/FolderBuilder preserve absence and FrontmatterSerializer omits null keys. Clear-intent remains explicit at the facade; test the actual absent-image semantic and durable absence rather than requiring an optional field to exist with null.

| Failing group | Contract and correction | Retained / additional assertions |
| --- | --- | --- |
| Daily Note (6), archived controls (2) | Shared header control exposes Change icon with image capability, not old Change emoji label. | Existing full create/change/remove/reopen/date/other-properties checks; archived negative selector checks both names, active positive asserts new label. |
| SpaceAvatar badge (1) | Shared AppThumbnail is the approved wrapper; badge remains sibling. | Assert wrapper, real nested image URL, initial fallback while loading, visible loaded image, fallback removal and retained badge. Initial and emoji checks retained. |
| Opacity contract (1) | Owner explicitly replaced avatar hover dimming with shared visual-only scale. | Check each consumer's trigger and visual hooks, no former hover dimming, shared 180ms/0.94 transform and reduced-motion opt-out. All unrelated opacity assertions retained. |
| Asset identity (2) | Optional iconImage absence is canonical after serialisation/reparse; explicit selection must still clear the counterpart. | Retain guarded path rewrite, fallback, indexed import, original bytes, stale-choice assertions; require existing page/folder, current emoji, absent image and persisted absence of both cleared keys. |
| Collection architecture (1) | Legacy creation callback ban must match actual identifiers, not onUploadIcon/onUploadPageIcon. | Retain all header/body shared-handler counts and exact legacy identifiers/direct action ban; no exception for a second collection creation path. |

All thirteen failures traced to contract-aligned assertion migration, not a demonstrated production defect. Exact CI regression is still required: source-reviewed test-only candidate, no test weakening/skips, no local runtime execution, no main merge. Real WebKit/manual acceptance remains outstanding.

### Page header image visibility amendment (2026-12-08)

Baseline `6ec4f4f9247930371fcf04734dd2262890491a54` on `testing/brand-palette`. Owner approved the page-header-specific removal of loading/error glyphs and empty icon geometry, with recovery through More actions. Post-migration UI/Features and shared presentation; rules 4, 6 and 7, frozen specification §12, ADR-048. No application facade, persistence, media import/resolver, asset lifecycle, indexing, metadata repair, navigation, editor or durability change (Committed/Durable/Reconciled unchanged). Other identity consumers (sidebar, collection, breadcrumb, Space avatar, native WikiLink/embed/completion and ordinary asset thumbnails) retain their existing fallback policy and the same shared thumbnail appearance. No new loader, image probe or duplicate load-state owner.

| Contract / owner | Approved change and preserved behaviour | Assertions / evidence |
|---|---|---|
| Shared React thumbnail / AppThumbnail | Existing status transitions, URL reset, hidden loading pixels and optional fallback preserved; allow layout to own the same load state and reject obsolete events. Native renderer unchanged. | Existing AppThumbnail and AppIcon tests retained; Page.iconImage exercises actual shared load/error and A→B→A transitions. Source reviewed; unexecuted. |
| Page / PageTitleSection / PageHeaderControls / PageHost | Optional custom image draws nothing and takes no layout or focus space until loaded; invalid/missing image renders no host. Existing emojis, fixed system icons and 72px image appearance preserved. Cover overlap depends on visible custom identity, not metadata presence. | Page.iconImage tests loading, success, failure, unresolved reference, replacement, removal, emoji and read-only; existing Page, PageTitleSection and PageHost tests retained. Source reviewed; unexecuted. |
| PageHeaderMoreActionsMenu / existing IconPicker | Recovery is available during loading/failure and retains explicit Remove icon capability. Open recovery session remains usable if the image completes; a visible image owns the direct picker on subsequent opens. Read-only cannot edit; no automatic removal or metadata repair. | Page.iconImage tests explicit removal, replacement and late completion; existing menu tests retained. Source reviewed; unexecuted. |

Verification blocker: remote connector editing only; no local typecheck, focused/full portable regression, build or native Tauri/WebKit evidence. Owner requested no hosted regression runs. Publish only as an explicitly unverified isolated testing-branch candidate; no main promotion. Native verification must confirm the hidden eager image loads in WebKit without a fallback flash or empty hit target, correct cover overlap, and recovery menu replacement/removal.
