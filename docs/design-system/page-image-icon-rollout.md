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
