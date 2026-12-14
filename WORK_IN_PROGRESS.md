# Recent UI refinements — consolidated temporary handover

Target branch: `testing/asset-embed-refinements`. Accepted base: `b311a19d4f6a8300c1f05828c16ff6e47ae32af1`. Owner requested consolidation of all four recent testing branches on 2026-12-14. This supersedes the separate-branch execution plan recorded in the original checkpoint ledgers below. No promotion to main or release is authorised. Preserve original refs until acceptance; use this target for combined verification.

## Asset/embed — original checkpoint `83b57d381697830495d57dca8994831ea3359910`

### Asset and embed refinements — temporary handover

Branch: `testing/asset-embed-refinements`. Accepted base and reviewed source: `b311a19d4f6a8300c1f05828c16ff6e47ae32af1` (owner acceptance of CSS/UX batch; previous scoped verification exception is not a standing exception). See AGENTS.md, implementation-workflow §§1–7, frozen specification §§3, 5–7, 12, ADR-048, ADR-049, ADR-079 and ADR-084.

#### Scope and status

Owner requested backlog completion one by one; this branch is limited to related asset/embed refinements:
- [x] Assets collection vs standalone asset viewer action parity, distinguishing Markdown occurrence actions (candidate, tests pending).
- [x] Move to for eligible local assets, including Attachments promotion; existing shared path reviewed, missing-root opt-in destination edge corrected (candidate, tests pending).
- [x] Local path vs remote URL copy wording; canonical media menus reviewed, remote cover URL wording aligned (candidate, tests pending).
- [x] Invalid embed CSS, missing-note control wrapper and right-edge alignment; existing accepted implementation, owner confirmed complete.
- [ ] Final source review, permanent decision/evidence update, ledger retirement, manual acceptance gate and owner approval.

Separate later branches: shared UI (tooltips, shortcuts, submenu Escape and collection preferences), upload/Markdown import, Markdown paste/Shift+Enter/syntax audit, font size and Unsplash spinner. Completed task reveal is out of scope; first-open Edit source scroll jump previously deferred and remains out of scope. No merge/release authorised.

#### Discovery checkpoint (source only)

- PageHost.tsx passes local asset menu actions into buildAssetItemMenu in app/layouts/page/body/buildCollectionItemMenu.ts, and opens the same resource via AppLayout.openVaultResourceOverlay. Collection currently calls buildResourceActionMenu with assets-collection profile and a fixed active context: no executable image copy, reveal or PDF export grant and no local cover grant. AppLayout passes those actual grants to the opened viewer.
- ImageOverlayMoreActions.buildImageAssetMenu and PdfViewerMoreActions use buildLocalMediaAssetActionMenu (features/notes/helpers/buildAssetMenuHandlers.ts) for capability admission, then buildMediaActionMenu for active expanded viewers. That second layout also serves Markdown inline controls; it reorders Set as cover image/Copy image ahead of Move and separates Move. Collection bypasses it. Remote collection builder likewise bypasses the second layout.
- resourceActionSurfaces.ts and ResourceContextMenu.rename.test.tsx explicitly establish the approved collection-only Rename exception. Do not remove an existing capability or silently add rename to embed viewers. Preserve it unless owner expressly approves an amendment. Literal parity including Rename is therefore open.
- AppLayout resourceOverlay.fromEmbed already distinguishes occurrence-opened viewers; archive grant is withheld there. Preserve occurrence vs standalone semantics, locked-media safe grants, archived image/PDF distinctions, exact item/handler admission and shared canonical wording. No Markdown source edits, new persistence methods, domain policy, new history or duplicate action registry.
- createAssetMoveActions already prepares Assets destination including lazy root and uses ResourceOperations/FolderOperations. Gate/asset-reference maintenance remains authoritative. Collection currently builds its own picker binding with buildMoveDestinationItems/createFolderInZone and batch selection has separate awaitable domain calls; do not pass lazy UI sentinel into batch Gate.
- Canonical Copy URL/Copy path labels already exist in resourceActionDefinitions; inspect any remaining labels before changing.
- Existing invalidEmbedCard.ts/invalidEmbedCard.css own broken-media controls; inspect missing-note construction and CM6 boundary before alignment correction.
- Prior Shift+Enter decision is deliberate (2026-12-03, docs/editor/keyboard-and-folding.md, markdownEnterKeymap.ts). Defer to Markdown branch, do not treat as a bug or alter without scoped approval.

#### Menu parity checkpoint — owner approved separation

Asset collection and expanded viewers use the neutral asset projection in the canonical builder; inline Markdown retains its occurrence projection using the same file groups. Image admission and URL handlers moved from the editor component into the existing asset handler helper; collection grants real image copy/cover, Reveal and PDF export. Preserve collection-only Rename and existing locked/archived/embed-origin grants. Owner subsequently approved omitting Reveal in Clutter from both the Assets collection menu and viewers opened from that collection (13 December 2026); keep it in Markdown embeds and their viewers when granted, and preserve other opening contexts. Added collection parity and capability tests; no execution or acceptance claimed. No new UI primitive or mutation path. Existing asset picker/batch bindings unchanged.

#### Reveal in Clutter checkpoint (owner approved)

Reviewed source at `88628c3027384ade5874355ce6cc0c723b12741f`; restored baseline collection omission because the asset is already visible there. ADR-048 surface profile owns the omission, independent of Rename availability; PageHost no longer supplies the redundant grant. Existing handler/definition, Reveal in Finder, viewer and inline admission, move/persistence and archive/lock policies remain unchanged. Impact: collection image/PDF menus hide Reveal in Clutter with or without Rename, while viewers retain their executable grant; portable collection and canonical-builder assertions cover both sides, preserving shared action dispatch coverage. Self-reviewed source changes; tests not executed, final batch gate pending.

#### Asset-origin viewer Reveal checkpoint (owner clarified)

Reviewed `8549ab47b774aa81c2d9438899c29ceaf5c32719`. The collection click now passes its opening context through the existing AppLayout-owned overlay state; both local image and PDF viewer grants omit Reveal in Clutter when opened from an asset collection. Search, sidebar, save feedback, Markdown occurrence and existing lock/archive restrictions retain their current grants. No changes to shared action definitions, viewers, rename exception or persistence. Added real AppLayout collection-to-viewer menu assertions for image/PDF (Reveal absent, Finder/Move/archive present); existing PageHost.pdfEmbedExpand tests retain positive Markdown viewer/inline Reveal and hidden attachment assertions. Self-reviewed; portable and native execution pending final batch gate.

#### Move destination checkpoint — owner approved

Reviewed `8a1df36fedf151af2c3383f4d3b6941433ed2bfa`. PageHost and AppLayout already use createAssetMoveActions for inline and expanded media; useBlockResourceMove revalidates the occurrence and live grants, and the existing Gate owns reference-safe moves (including Attachments promotion, collision handling and refusal/incomplete feedback). Real library collection assets have an Assets root; existing collection and batch bindings stay unchanged. ADR-049's opt-in workspace destinations were accidentally skipped when the physical Assets root was absent: the shared buildMoveDestinationItems returned before its existing workspace walk. Skip only the absent subtree instead. Impact: with the preference enabled, ordinary destinations (including nested ones) remain visible without creating Assets; disabled preference, reserved/hidden/archived exclusions, file root prohibition, existing Assets-first ordering and passive lazy root behavior remain unchanged. The existing media helper still prepends its lazy Assets row and resolves it only on explicit selection; no sentinel enters batch or Gate. Added real MembershipSelector builder assertions for absent/present root and preference toggling. Existing PageHost.pdfEmbedPosition, PageHost.archivedControls and Application.assetMove cover lazy creation/cancellation, restrictions and reference maintenance. Source self-review only; execution pending final batch gate.

#### Copy path / Copy URL checkpoint

Reviewed `46267508c985071ecd5c7041eccb66cc3514f875`. Collection, overlay and PDF inline menus already bind local Copy path to createResourceLocationActions → createLocationActions and the existing From vault / Full path / As Markdown formats; the inline image intentionally copies the stored occurrence reference directly (embed-block-boundaries decision, 13 December). Remote asset surfaces already copy the original URL via the shared remote handlers; inline uses the same clipboard owner with live occurrence validation. Remote covers alone still used Copy image address / Image address copied. Align both cover triggers with the existing Copy URL label and remote URL handler; retain the existing cover-only remote admission, no new local cover action, no changes to bitmap copying, path representations or stored references. Tests updated for both cover menus, exact URL query preservation, feedback and local omission; canonical definitions share one URL label. Source self-review; tests not executed.

#### Invalid embed checkpoint — existing implementation retained

Owner confirmed this task was already completed. Source at `ae3fdb61a85b0a3b1d637e721ad3d1e92cb4b688` confirms invalidEmbedCard.ts uses the shared controls wrapper and primaryAction instead of More actions for a creatable missing note; NoteEmbedWidget supplies Create through that path. invalidEmbedCard.css owns the row padding, flex alignment and right-edge geometry. Existing accepted implementation retained without CSS or editor changes. No fresh native visual or regression execution claimed.

#### Next action

Review the complete branch against the accepted base, reconcile permanent decisions/evidence, retire the temporary ledger as prescribed, and prepare the exact final candidate for manual portable/native verification and owner approval. No merge authorised.

## Cover picker and spinner — original checkpoint `aa6c336a79c3325f4b8c48eb2116dba14e9f6d39`

### Cover picker thumbnail loading — temporary handover

Branch: testing/cover-picker-loading. Accepted base: b311a19d4f6a8300c1f05828c16ff6e47ae32af1. The asset-embed-refinements branch is deliberately separate, unmerged, and awaiting its own final gate.

Owner approved a centred shared 20px Spinner with no visible text until the entire current Unsplash thumbnail batch settles. Scope: Unsplash cover picker only; existing Assets/Link/upload, provider URLs, cache, search debounce/orientation, selection and attribution unchanged. AGENTS.md and implementation workflow apply; source reviewed at accepted base, including UI writing/naming, architecture rules, ADR-065.

Discovery: ImagePicker.Unsplash ends isLoading when metadata arrives, while ImagePickerThumbnail already owns DOM load/error via useImagePresentation and decodeLoadedImage. Preloading separate Image objects would duplicate requests/decoding; CSS-only spinner would not know readiness. Extend thumbnail with optional settled callback, use existing attempt-guarded owner for bounded failure, aggregate distinct indices in the result batch. Hide mounted cards (including keyboard access) until every image settles, then reveal together without remount. Spinner uses existing role/animation/reduced-motion. Failures retain the existing per-tile placeholder; 20-second per-image timeout for this blocking batch only (chosen to avoid indefinite network/decode stall); late callbacks cannot settle newer attempts. Retain same scroll owner, prior measured height during metadata and decode, initial height from existing grid maximum, and reserve attribution footprint while busy; error/empty separate. Metadata cache remains metadata-only; warm cached thumbnails need only actual browser load/decode, no added API request. No persistent state or new provider/loader.

Impact: initial/cached/search/shuffle and shape replacement, duplicate URLs, partial/failed/stalled thumbnails, stale requests, search accessible, all cards publish once settled; preserve selection/credit/tracking and scroll reset boundaries. Existing ImagePicker.Asset uses thumbnail without opt-in, unchanged. Added direct DOM load/decode/error/stall and stale-batch regression assertions, plus migrated real picker/cover/header integration tests to drive actual image load events (jsdom does not fetch images). Existing API/cache/selection/tracking/focus assertions retained; cached metadata alone no longer guarantees immediate visible tiles. Source self-review only; no execution, native visual check and final gate pending.

Owner-approved shared spinner styling refinement: 20 × 20px, active arc uses --foreground-secondary. Track, border thickness, duration, reduced-motion, placement and loading semantics unchanged. Updated shared Spinner CSS contract assertions; applies to every shared Spinner consumer. Existing independent PDF viewer indicator remains out of scope. Reviewed source; execution pending.

Owner approved rounded active-arc preview. Replace the shared Spinner's CSS border artwork with one decorative inline SVG (20px viewBox, 9px centreline radius, 2px stroke, quarter-circle arc with round caps), preserving the outer progressbar span, class, accessible name, token colours, transform animation and reduced-motion rule. Existing consumers position/fade the same outer element; no duplicate spinner, no changes to image loading or independent PDF viewer. Tests migrate the prior empty-DOM assertion to a single aria-hidden, non-focusable SVG and assert approved geometry/colour/animation. Source self-reviewed; runtime/native verification pending.

## Submenu Escape — original checkpoint `fe8caf7f2873f9081536409960ead2842dbcd9ea`

### Menu submenu Escape — temporary handover

Branch testing/menu-submenu-escape, base b311a19d4f6a8300c1f05828c16ff6e47ae32af1 (accepted main). Separate from unverified asset and cover branches. Owner approved 2026-12-13: explicit replacement/floating submenu Escape returns one step, subsequent Escape closes root; hover-only floating preview Escape closes the chain, click promotes it to intentional entry; outside click closes all, keyboard return restores opener. No scope changes to modal pickers, domain actions, editor/history, native text navigation or Tab.

Source discovery: OverflowMenuBody uses one parent Menu and either a keyed replacement panel or a backdrop-free child Overlay. CollectionViewMenu and FencedCodeActionsMenu directly compose replacement Menu views; cover/other picker transitions are modal, not submenus. Existing useEscape owns event admission, IME, capture/background handling, layer ordering and menuExitChain; BlockMenuOverlay/TableHandleOverlay have Escape-specific cleanup. Existing root onEscape must run on final dismissal, never on intermediate back. A per-feature key listener or nested artificial overlay would compete with this owner; passing an explicit onEscape through every OverflowMenuBody host duplicates dispatch wiring. One optional back-action slot scoped by each actual Overlay (no registry/listener, no persisted state) lets Menu declare replacement navigation; same dispatcher uses its existing chain traversal for hover dismissal. Hover vs pointer vs keyboard entry recorded by existing submenu state, not inferred from last key. Explicit ArrowLeft/Escape focus hands back to parent's existing active descendant; keyed replacement views remember opener identity for existing preference resolver, fall back to first enabled. Preserve pointer-neutral fresh opens, modal barriers, root cleanup, selection/command routing and prior return suppression. Applicable rules/source read at base; 2026-12-13 amendment recorded in keyboard contract and fenced-code current contract.

Impact and tests: shared OverflowMenu actual keyboard/click/hover and hover promotion, nested modal root Escape cleanup, panel Escape from container/Back, hover inside panel, outside click, same portal, no activation, focus/active id, root dismissal; actual CollectionViewMenu Properties/Sort by and real MarkdownEditor language picker (search focus, no editor undo or selection leak). Existing generic Overlay/Tab/backdrop/modal tests retained. Review exact diff and known coverage before publication. Source self-review only, not runtime execution; final portable/native and manual real-app checks, independent review and promotion approval pending. No merge authorized.

## Collection sort summary — original checkpoint `7a0389a2a1e291444878748fe781c57424f86d79`

### Collection sort summary — temporary handover

Branch testing/collection-sort-summary, accepted base b311a19d4f6a8300c1f05828c16ff6e47ae32af1. Separate from unverified menu-submenu-escape, cover-picker-loading and asset-embed-refinements. Owner approved root Sort by summary with secondary foreground text before chevron, including effective default; direction remains inside submenu.

Discovery: CollectionViewMenu already uses resolveCollectionView and shared folder levelSort; existing Entry trailing slot supports text plus icon, .secondary utility supplies exact requested token without new CSS. Canonical propertyLabel and SIDEBAR_SORT_OPTIONS avoid duplicate labels. Effective ordering and explicit saved selection intentionally differ for independent collections; folder sort uses effectiveSidebarSort (including Manual/legacy Kind). Display-only, no change to config, callbacks, order, sort ticks/direction, reset or Escape semantics. If effective independent key is not offered by the current projection, omit summary rather than imply a nonexistent option. Accessible name stays stable and current value has aria-description. Compared new component and shared metadata override; unnecessary and broader scope. Existing independent PDF/other menus untouched.

Coverage: default and explicit asset preferences, invalid fallback, direction omission, callback after actual selection and controlled rerender, folder Manual/legacy alias/shared order override, original root layout and no standalone option; existing integration selectors migrated from combined row text to canonical label without changing assertions. Design contract updated. Source review only; runtime, native 220px visual fit and final acceptance pending. No merge authorized.

Final candidate source review: the asset Last edited option is feature-gated at the accepted base; regression now checks its fallback in Assets and its valid label in notes. Existing selector assertions preserved. No tests executed.

## Integration checkpoint

All four source heads share the accepted base. Apply the cover, submenu and sort branch snapshots to the existing asset branch as a linear integration commit (no history rewrite, force push or merge into main). Retain exact original blob identities for non-overlapping paths. The only overlaps are the four ledgers (all evidence preserved above), CollectionViewMenu.tsx (keep panel identity/back navigation and add live sort summary), CollectionViewMenu.test.tsx (retain Escape regressions and add summary regressions), and PageHost.assetsCard.test.tsx (retain asset viewer tests and migrate both Sort by selectors). The authorised UX contracts are unchanged. Review integration diff and complete verification against this single branch before promotion. Prior source-only checkpoints and owner UX sign-offs are not test passes; native, portable and independent review remain outstanding. No full regression triggered during consolidation.
