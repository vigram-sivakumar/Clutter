# Collection card document preview — investigation and continuation ledger

**Date:** 2026-12-05  
**Status:** Native standalone capture feasibility demonstrated; visual parity and Tauri integration outstanding. No production migration approved or implemented.  
**Branch:** `testing/collection-card-presentation`  
**Baseline main:** `a72c24ac27dc6c1d96ad3393600bcc20c79e7753`  
**Latest runtime experiment at this checkpoint:** `562469a714a2ec7ef4b22d5de493046e707cd6c2`

This is the single task-specific research and handover ledger, not an ADR or an amendment of binding product or architecture contracts. Update it after each verification checkpoint with actual evidence, decisions, changed files, commits, failed checks and the next action. Do not treat pending checks as passed.

## 1. Goal and owner-approved direction

The collection Card view should faithfully represent the real note body, including tasks, formatted Markdown links, table geometry and the other supported Markdown constructs. The reported symptom was a note whose editor presentation differed from its collection card (notably visible link destinations and inconsistent table/task presentation). Exact native reproduction of the original report is still outstanding.

Owner-approved direction for feasibility testing:

- Reuse the existing editor presentation and canonical Markdown, rather than create a new parser, table engine, or independent interpretation of source.
- Investigate image snapshots as the primary candidate, with native WebKit capture first. Retain the isolated live-CM6 experiment and existing production static renderer until an evidence-based decision.
- Snapshot **only the Markdown editor body**. Title, cover, property list and References are excluded. Existing card chrome, title, cover, metadata, selection and navigation stay ordinary UI. Do not introduce new metadata into cards merely because it exists in the note page.
- Use the existing `--editor-width-max` token, currently **720 CSS px**. Do not hardcode a second width token or inherit the currently resized application window's width. At narrow window sizes the actual editor may wrap differently; the canonical-width preview represents the full-width layout intentionally.
- Height is **not decided**. Measure actual rendered content; compare bounded capture heights (initial experiment: 720, 1080, 1440 CSS px). Short bodies should not contain unnecessary blank area; long bodies should be cropped, not vertically compressed; empty bodies need no image. Final choices depend on evidence.
- Test 1× and 2× output resolution (illustratively 720 and 1440 image pixels wide). CSS points, backing scale and image pixels are distinct; verify actual pixel dimensions, including Retina/non-Retina. PNG is the initial lossless candidate, not a permanent format decision.
- No new dependency, rendering service, cloud upload, screen recording permission, visible capture window, focus stealing, per-card persistent editor instance, or change to editing/persistence without separate justification and verification.
- Preserve the current card aspect ratio and clipping; no new snapshot-specific aspect ratio or card resizing policy. Reuse one image across display widths where its captured extent/resolution suffices.

## 2. Craft comparison — direct evidence versus unknowns

Owner inspected Craft Web's collection preview cards in Chrome DevTools. Four cards contained `IMG._previewImg_dhebv_262` and a separate gradient `_imageFader_dhebv_275`. Image layout width and rendered width were both approximately 208 CSS px. Card outer transforms were identity; one background transform was 1.02×, not document scaling. The subsequent image inspection established:

| Observation | Evidence |
| --- | --- |
| Delivery | `https://res.craft.do/render/document_preview/v1/…` (redacted identifiers) |
| Intrinsic image | 640 × 960 pixels for all four sampled images |
| Display | 208 × 311–312 CSS px |
| Query parameters | `dark=true&size=m&theming=true` |
| Rendering at card | Image element, not evidence of a live scaled editor |

The images are remotely delivered document previews. Their roughly 3.08× width ratio supports high-density display. The service's generation method, library, cache policy, actual layout width and native macOS implementation are unknown. A headless browser is a hypothesis only. Do not claim that Craft uses WebKit, Puppeteer, Playwright, or any particular screenshot library. Do not copy Craft's 640 × 960 dimensions as a product requirement. No full private URLs or access tokens are retained.

## 3. Existing Clutter source and baseline findings

All paths are relative to the repository root. Read the actual current revision on resumption.

| Owner / source | Finding |
| --- | --- |
| `apps/app/src/core/application/page/EffectivePageState.ts` | Existing effective body snapshot and revision/provenance boundary; live eligible session wins over saved source. Use this rather than a second source of note content. |
| `apps/app/src/features/collection/page/CollectionEntryModel.ts`, `toCollectionPageModel.ts`, `apps/app/src/app/layouts/page/body/CollectionBody.tsx` | Collection model and card-only rich body; list/table remain compact readable-string projections. |
| `apps/app/src/features/collection/components/note/toNoteCardProps.tsx` | Card cover, header, metadata and divider are separate from body. Existing card shape 3:4; preserve. |
| `apps/app/src/features/collection/components/note/preview/NotePageCanvas.tsx` | Existing static body painter, currently laid out at its own 600px width; do not change production yet. Hover preview also uses this canvas; audit all consumers before retirement. |
| `apps/app/src/features/collection/components/scale/ScaledCanvas.tsx`, `useHasBeenNearViewport.ts` | Near-viewport lazy rendering; currently retains mounted content after first entry (400px preload margin). Not a suitable unbounded permanent CM6 lifecycle without evidence. |
| `apps/app/src/features/markdown/render/renderMarkdownBlocks.tsx`, `renderRichMarkdownSpans.tsx`, `extractPreviewBlocks.ts` | Separate rich block/inline painter and bounded source extraction (3000 chars, 60 lines, 40 blocks, minimum fill 2000 chars). Inline label handling, truncation and independent HTML table projection are plausible drift sources. No confirmed original reproduction/root cause. |
| `apps/app/src/core/presentation/sharedMarkdownParser.ts`, `apps/app/src/features/markdown/render/inlineSpan.ts` | Shared grammar and inline vocabulary already exist. Do not introduce another parser. |
| `apps/app/src/app/layouts/page/reference/ReferencePreview.tsx` | Existing read-only CM6 lifecycle; uses `createEditorView`, `buildEditorExtensions`, `syncMarkdownIntoView`, `refreshEditorPresentation`; no history or folding; destroys on unmount. Its Embed-as-WikiLink policy is specific to References, not a card-media policy. |
| `apps/app/src/features/markdown/editor/codemirror/buildEditorExtensions.ts`, `createEditorView.ts` | Existing authoritative presentation and read-only enforcement. Read-only is not automatically inert: rendering extensions may include navigation/widgets. No session, persistence, focus or editable callbacks for the snapshot experiment. |
| `apps/app/src/features/markdown/editor/codemirror/table-engine/` | Production table model, static inactive cells, one active nested cell at most per editable root; no active cell controller in preview. Reuse actual read-only projection. |
| `apps/app/src/features/markdown/editor/codemirror/embed/noteEmbedAncestry.ts` | Source page identity and cycle/depth protection; use real source identity. Check resolver context (especially relative paths) rather than assume collection-host context is correct. |
| `apps/app/src/design-system/tokens.css`, `apps/app/src/features/markdown/editor/MarkdownEditor.css` | Verified on main: `--content-width: calc(100% - 80px)`, `--editor-width-max: 720px`; editor width uses both. Measure the body box itself, not a 720px viewport that shrinks body to 640px due to insets. |
| `apps/app/src-tauri/src/traffic_lights.rs` | Existing main-thread `with_webview` native access precedent. Not a screenshot API. |
| `apps/app/src-tauri/Cargo.toml`, `Cargo.lock` | Tauri 2.11.3, objc2 ecosystem already used; `objc2-web-kit` 0.3.2 is in the locked transitive graph. Direct dependency/features and completion-block binding still need explicit review and compilation; no new library installed for this task. |
| `apps/native-verify/` | Existing isolated native Tauri verification executable for filesystem/IPC contracts. Assess whether an isolated capture fixture can use this infrastructure without changing those contracts. |
| [ADR-053](../adr/053-persistent-parsed-note-cache.md) | Existing disposable native app-cache precedent, separate from Markdown space and Persistence Gate. Not permission to reuse the parse-cache format or silently add a new subsystem. |

The prior source investigation did not finish the full historical decision crosswalk or complete consumer/retirement inventory. Read the governing contracts again before implementation.

## 4. Technology research

Public references for continuation (recheck the version-specific signatures before coding):

- [Apple WKWebView.takeSnapshot](https://developer.apple.com/documentation/webkit/wkwebview/takesnapshot(with:completionhandler:))
- [Apple WKSnapshotConfiguration](https://developer.apple.com/documentation/webkit/wksnapshotconfiguration)
- [Tauri WebviewWindow](https://docs.rs/tauri/2.11.3/tauri/webview/struct.WebviewWindow.html)
- [objc2-web-kit 0.3.2](https://docs.rs/objc2-web-kit/0.3.2/objc2_web_kit/)
- [SnapDOM](https://github.com/zumerlab/snapdom)
- [modern-screenshot](https://github.com/qq15725/modern-screenshot)
- [html-to-image](https://github.com/bubkoo/html-to-image)
- [html2canvas documentation](https://html2canvas.hertzen.com/documentation)

Native WebKit captures rendered pixels and is the preferred feasibility candidate. `WKSnapshotConfiguration.rect`, `snapshotWidth` and `afterScreenUpdates` control the region/width/update timing; on macOS the completion returns a native image or error. The rectangle must fit the capture WebView bounds. A dedicated rendering viewport is independent of main-window/screen width, but actual backing pixel dimensions may depend on the environment. A successful native snapshot of a visible window does not establish reliable capture of a hidden/unattached/occluded window. GPU-backed media, font readiness and asynchronous image/PDF rendering require real tests.

SnapDOM and modern-screenshot are DOM-to-image alternatives; their cloning, CSS/font/image embedding and SVG/canvas rasterisation introduce fidelity and WebKit/CSP/local-asset risks. Test SnapDOM if native capture fails or comparison is useful; do not install several overlapping dependencies without evidence. html2canvas reconstructs appearance, rather than capturing native pixels, and is lower priority. Playwright/Puppeteer may be useful test infrastructure but are not preferred production browser dependencies. Do not use screen recording or desktop capture as a workaround.

## 5. Git and verification checkpoint

- Main baseline: `a72c24ac27dc6c1d96ad3393600bcc20c79e7753`.
- Isolated test candidate `15dd7eeb0e7b3846c513057a40b6cd85604b0801`: adds only `apps/app/src/features/collection/components/note/preview/CollectionCardCm6Experiment.test.tsx`. Five cases compare complete fixture rendering, read-only/history/source/update/disposal, resolver refresh, circular embed, lazy mounting.
- [CI #95](https://github.com/vigram-sivakumar/Clutter/actions/runs/47502930587): failed. Portable suite had 2/5 probe failures (missing inert attribute, circular placeholder absent). Native build hit TS2322 for React's unsupported inert prop. Cause of circular fixture failure: missing actual resource-decline resolver functions prevented existing note-embed branch from being reached.
- Correction `562469a714a2ec7ef4b22d5de493046e707cd6c2`: test-only; set inert through native DOM attribute, supply the same unresolved-image/non-PDF resolver outcomes as production note-embed fixtures. Existing assertions preserved.
- [CI #96](https://github.com/vigram-sivakumar/Clutter/actions/runs/47508327522), checked during this handover: Apple Silicon native passed; Intel native and portable regression still in progress; dependency advisory failed at Audit all npm lockfiles (known pre-existing issue, previously deferred by owner, not a green audit). Recheck exact candidate logs/results before implementation; do not conflate native toolchain checks with actual capture verification.
- No production file changes, cache, capture implementation, benchmark result, dependency installation, main merge or release. Local execution/handoff was not available. Native visual reproduction, focus/invisibility and performance are unverified.

## 6. Mandatory gates and behavioural impact matrix

Read [AGENTS.md](../../AGENTS.md), [implementation workflow](../engineering/implementation-workflow.md) in full, [architecture rules](../../ARCHITECTURE_RULES.md), [frozen specification](../architecture/frozen-specification.md), [compliance checklist](../engineering/architecture-compliance.md), [editor wiki](README.md), [presentation](presentation.md), [decision log](../decisions/editor-decision-log.md), [crosswalk](../decisions/editor-log-crosswalk.md), [tables](tables.md), [embed boundaries](../decisions/embed-block-boundaries.md), ADR-034 and applicable accepted amendments. Establish §1 pre-implementation answers, complete the contract crosswalk and exact impact matrix before runtime edits. This is post-migration feature investigation, not a table-engine rewrite.

| Contract / owner | Preserve / proposed delta | Positive and negative checks / current evidence |
| --- | --- | --- |
| Effective source; EffectivePageState and ADR-081 provenance | Preview reads eligible live body, never owns edit buffer or changes source | Live edit/undo/redo, save, external update, rename/move, stale job rejection; verify no document transaction/save/draft promotion due to capture. Probe sync only; integration outstanding. |
| Read-only CM6; editor factories and References | Same rendering semantics; preview is inert and has no history, focus, navigation, edit admission or persistence | Probe checks read-only raw edit rejection, no history, updates and unmount. Actual keyboard/pointer/focus and native teardown outstanding. References embed-as-WikiLink unchanged. |
| Tables/geometry; ADR-034, editor DOM and strike contracts | No table parser/controller rewrite, no editable cell view, no nested strike, no margin on CM6-managed lines/blocks | Compare real table projection, sizing, headers, alignment, wrapping, selection absence; native geometry and full table/editor regression outstanding. |
| Embeds; existing resolver and ancestry | Preserve correct source identity, nested content, unresolved/circular/depth handling | Direct cycle probe; indirect cycles, local/remote images, PDF, async media, source-relative links and resolver invalidation outstanding. No background fetch expansion or extra privileges. |
| Cards, hover, compact projections; existing presentation contract | Only potential rich body replacement after acceptance; no chrome or list/table/sidebar/References regression | Existing zero-EditorView card test remains binding for current static implementation; snapshot card must retain zero live editor instances. No changes to card click, clipping, cover, selection, collection scroll owner or bottom spacer. |
| Platform/caches; ADR-053, rule 8, space isolation | Disposable derived image only; no Markdown writes, no sync, no broader capability or arbitrary path IPC | Future native capability review, app sandbox and asset/CSP scope checks, corruption/miss/eviction/space-forget tests. No cache work before capture decision. |

The isolated experiment does not supersede any production contract. If a chosen design conflicts with a binding decision, obtain explicit amendment approval before migration. No spot fixes or new runtime work while a candidate gate is blocked. Use the owner-approved isolated testing-branch exception only for source-reviewed candidates with regression coverage and precise missing-evidence disclosure. Do not modify main or release. Fast-forward-only promotion after all applicable gates and explicit owner approval.

## 7. Next milestone — native capture proof of concept

**Resume here after rechecking CI #96.** If failing, identify exact failures and repair the test harness without weakening assertions; do not stack unrelated runtime changes. If required native execution is unavailable, report the blocker and keep any permitted candidate isolated. The prior dependency advisory remains an explicit separately tracked risk, not an implied waiver of other checks.

Smallest experiment, using synthetic fixtures only:

1. Verify version-specific WKWebView configuration, Tauri main-thread lifetime and completion handler safety; review feature flags/lockfiles and scope before adding direct Rust bindings. Prefer an isolated dev/test executable or harness, not an always-enabled production command.
2. Compare a visible reference renderer with an invisible dedicated WebView. Reuse existing read-only CM6 factories and editor CSS, with real source identity and injected fixture resolvers. Use no application editing session, fold/history persistence, or document save callbacks. No user window movement or activation.
3. Resolve canonical body width from the existing CSS token. The WebView must fit the body **and required layout insets**; measure body rectangle after layout. Assert actual body width equals token value. Use a capture viewport tall enough for the tested region. Do not depend on screen/window width, zoom, or scroll position of the active note.
4. Wait on explicit bounded readiness (CM6 parse/measure, fonts, table sizing, relevant media decode or known placeholder). No arbitrary delay presented as a correctness guarantee; timeout and distinguish incomplete capture.
5. Capture 720/1080/1440 CSS px maximum-height candidates and 1×/2× resolution targets; record actual body/capture rect and output pixel size. Compare short/long/empty notes and clipping. Verify image is nonblank and matches the corresponding visible body, not just that PNG encoding succeeded.
6. Assert hidden state remains hidden, existing active window/focus/selection/content unchanged, no permissions prompt, no retained editor/renderer after disposal, no capture of surrounding page chrome. Exercise consecutive jobs, cancellation, errors and rapid source changes. Record environment (OS, architecture, scale, packaged/dev), exact fixture and measurements.
7. Compare visual fidelity and capture latency against current static renderer and live CM6 experiment. Native capture must be proven on actual WebKit/Tauri; jsdom and Rust compile alone cannot establish it. If hidden capture unreliable, test SnapDOM under actual WebKit/asset/CSP configuration rather than showing a window or requesting screen recording.

## 8. Fixture and measurement plan

Use a synthetic Markdown corpus containing:

- Paragraphs, line breaks, all headings, empty body, very long paragraphs/fences and long notes.
- Ordered/unordered/nested lists, tasks, completed metadata; quote, divider, code fence and indented code.
- Bold/italic/strike/highlight/inline code and nested formatted Markdown link labels; long destinations; WikiLinks resolved/unresolved/ambiguous; tags, dates, emoji lists.
- Tables with ragged rows, escaped pipes, WikiLinks, nested inline styles, breaks, alignment, header toggles, narrow/overflowing content.
- Standard images and image embeds, note and PDF embeds, missing/circular/depth-limit cases; local asset URLs; both themes; different body typography settings.

Compare at identical canonical body width before scaling. Record screenshot artefacts or reproducible paths, pixel dimensions, text wrapping, table and marker alignment, missing media/controls, image byte size, cold/warm latency (median/p95 and sample count), memory/CPU, scroll/frame stability, maximum concurrent live views and teardown. Use collections of 10/50/100/500 notes for scale tests; no fabricated timing targets or results. Establish acceptable budget from baseline and owner review. A cap on capture dimensions alone does not bound parse/widget work; measure very large bodies and embed fan-out. Do not truncate through a Markdown token as a shortcut to bounded work.

## 9. Later phases — proposed, not yet authorised architecture changes

After native feasibility and comparison:

- Decide capture backend, output density and height policy based on evidence. Record a reviewable architecture amendment if needed.
- Design one bounded reusable rendering lifecycle, priority for visible/near-visible cards, deduplicated work, revision checks, cancellation and stale-result rejection. Avoid per-card permanent CM6 and unbounded queues; handle multiple windows/space switches and renderer shutdown.
- Cache only if measured useful. Candidate location is app cache directory (e.g. `~/Library/Caches/com.vigram.clutter/document-previews/` in direct macOS builds; resolve through platform API, not hardcoded). Per-space isolation, native constrained access, bounded storage and atomic disposable writes; no user Markdown/sync/cloud changes. Memory-only unsaved previews and persisted saved-content previews are a proposal, to review with actual source lifecycle. No draft content leakage.
- Cache identity must account for body snapshot, source identity, renderer/version, canonical width, capture policy/density, appearance, typography, locale/date/tag/emoji preferences, table headers, resolved link labels and embedded dependencies/media readiness. Title/cover/property/reference changes alone should not invalidate unless they affect body rendering. Card resize should reuse a sufficient image. Never serve stale bytes for a changed revision/space; failure/miss is safe and recoverable. Handle cache eviction, delete/forget, corrupted images, upgrades and app restart. Do not create duplicate dependency indexes when existing provenance/invalidation owners suffice.
- Integrate collection Card and applicable hover preview only after acceptance. Keep compact list/table/sidebar and References unchanged. Preserve card layout and accessibility, image clipping and lazy decode. Audit every consumer before retiring `renderMarkdownBlocks`, `renderRichMarkdownSpans`, `extractPreviewBlocks`, related CSS/tests or `ScaledCanvas`; do not delete a shared path still needed by another consumer.
- Complete portable-first regression, typecheck/build, full affected editor/table suite, actual native smoke/visual and performance evidence. Use `npm run verify:portable`, `npm run verify:native`, `npm run test:run` as required by workflow; report exact commands, counts, failures and hashes. No acceptance or promotion until all applicable gates and explicit owner approval.

## 10. Resume prompt

> Continue the Clutter collection-card document preview investigation in vigram-sivakumar/Clutter on testing/collection-card-presentation. Read docs/editor/collection-card-preview-investigation.md first, then AGENTS.md and all applicable binding contracts. Recheck branch/main SHA and CI #96 for the last test candidate (562469a). Fix any new regression failures without weakening tests; retain static production rendering. Once the applicable gate permits, implement the smallest isolated native WKWebView capture proof of concept using existing read-only CM6 and --editor-width-max (currently 720px), body only. Test heights and output resolution; do not lock the height before evidence. Prove hidden capture, no focus stealing, actual pixels and source/geometry parity on native WebKit. No caching or card migration until feasibility is established. Update this ledger with evidence, blockers, exact commit SHA and next actions after each checkpoint. No main merge, force push, release, new parser or table engine. Follow portable-first and behavioural preservation gates. The owner has approved the investigation sequence, not a production migration or a waiver of verification.



## 11. Native WebKit capture feasibility — measured checkpoint (2026-12-05)

**Candidate:** `d8c96439268acb0add53be033b9ccf2c1ef9bce7`, test-only [standalone harness](../../apps/app/devtools/collection-preview-snapshot.sh). Owner ran the harness on macOS and supplied the complete `clutter-preview-probe.280qmh.zip` evidence in chat. Archive SHA-256: `235b55762f3aa5049870d84a31e7d0a8b07d18999f77d2191e2cfd35b58f8b6c`. Generated images are not committed. Review verified all 24 PNG file lengths and dimensions against report.json, inspected short/long light/dark PNGs at editor and card display scales, and calculated medians from all 24 report rows. No source files or user notes in the fixture.

### Observed results (not production acceptance)

- Environment: arm64, macOS 26.6.2 (25G83), devicePixelRatio 2, native standalone AppKit/WKWebView harness loading the actual CM6 factories/CSS through local Vite. Not yet a Tauri integration or packaged-app test.
- Native log: **24 capture records; 0 failures**. All 24 reported nonblank samples, aspect match, source-validity, hidden window and unchanged frontmost process. The reported view was hidden/unfocused and window not visible/not key. This proves hidden capture feasibility in this setup; does not prove every native platform/window lifecycle.
- All measured editor bodies were 720 CSS px wide, sourced from the existing token; viewport 1000 × 1600 CSS px. Short body height 524 CSS px, long 6284 CSS px. Caps 720/1080/1440 produced exact min(bodyHeight, cap) dimensions in this run. Short output was byte-identical across the three cap values for each theme/density.
- Requested snapshotWidth 720 points produced **1440 actual image pixels**; requested 1440 points produced 2880 actual pixels, both on DPR 2. Requested density labels are not actual pixel density. Do not multiply by backing scale twice; define a target pixel width, normalize and verify on actual Retina/non-Retina and Intel as available.
- Both themes show heading, unchecked/checked task, completed style, strong formatted Markdown link label without long URL, three table rows, inline code, quote and syntax highlighting. Note/PDF/image/tag/date resolution, larger documents/embedded fan-out, and exact parity with an active note remain untested.

| Requested setting / actual pixel width | Samples | Minimum / median / maximum milliseconds | PNG byte range |
| --- | ---: | --- | --- |
| 1× / 1440 | 12 | 73.6 / 83.5 / 115.5 | 95,958–315,056 |
| 2× / 2880 | 12 | 116.5 / 146.3 / 265.8 | 236,979–706,129 |

Timing includes snapshot callback, PNG encoding/write, sampled-colour check, frontmost comparison and JS source-validity check. Excludes view creation, parse/layout/font readiness, scheduling and full cache lifecycle. Do not describe these as end-to-end latency or throughput; no cold/warm or memory benchmark yet.

| Actual capture height (CSS px) | 1440px-wide PNG dimensions | Byte range (light/dark) |
| --- | --- | --- |
| 524 | 1440 × 1048 | 95,958–100,206 |
| 720 | 1440 × 1440 | 130,446–139,218 |
| 1080 | 1440 × 2160 | 208,709–226,365 |
| 1440 | 1440 × 2880 | 288,255–315,056 |

### Visual parity defect discovered outside existing harness assertions

The short fixture ends in a fenced code block: its syntax and language/line number render, but the surrounding rounded code-block background/border is absent in both themes. The long fixture starts with the same Markdown prefix and has the expected surface behind the same code block. At 1440px output, comparing the first 1048 pixel rows of the long 720-CSS-px capture to the corresponding short capture found ~18.19% (light) and ~18.17% (dark) unequal RGB pixels; this is not a general parity metric but corroborates that the prefix is not identical. Short vs long bodies have different EOF geometry, so do not expect every pixel to match unconditionally.

The established background owner is `fencedCodeBackgroundLayer.ts` (CM6 layer/RectangleMarker; geometry delegated to `fencedCodeBlockGeometry.ts`). Investigate whether EOF geometry, hidden-view measurement/async readiness, or an existing editor rendering defect explains the difference. Compare real visible/read-only editor at identical canonical width and theme; inspect marker existence/rect, visible ranges, parse state, computed CSS and layer geometry, and explicitly prove the correct background at EOF. Do not add independent snapshot-only painters or CSS spot fixes. Existing harness pass criterion does not check this surface or actual expected output density: 24/24 therefore proves rasterisation, not complete visual correctness.

### Decision proposal and next actions

1. Continue with native capture as the leading candidate. No need to add a DOM-to-image library unless later native evidence warrants it.
2. Resolve the short-note fenced-code surface discrepancy at the actual owner/readiness boundary. Add targeted assertions in the existing test harness and compare a visible reference; extend fixtures for media, embeds, resolver context, broken/circular/depth states, table settings and actual editor CSS scope.
3. Evaluate max height **960 CSS px** as a proposed value, not an accepted token: 720 × 4/3 = 960 covers the theoretical height of a 3:4 card at canonical width; actual body is smaller after insets/chrome, and hover preview extent must be checked. Test output widths 720 and 1440 actual pixels at representative card sizes, compare visual sharpness and storage, and agree final policy with owner.
4. Prove capture through an isolated actual Tauri WebView, including CSP/asset protocol and local media, renderer lifecycle/readiness, resize, failure, cancellation and stale revision rejection. No production IPC or cache integration until feasible.
5. Measure end-to-end cold/warm latency, memory, image decode and scrolling for representative note corpus/collection sizes. Then propose bounded cache/invalidation and review architecture amendment before replacing the current painter.

Owner requested batching exploratory verification and full regression before main promotion. Use targeted applicable verification during the isolated probe; do not treat this native feasibility result as accepted production behaviour. No test weakening, no production changes, no force push, no merge/release. Previous automated CI workflow is separate from this experiment. This documentation-only checkpoint does not require a redundant runtime regression run; the exact eventual runtime candidate must pass all applicable mandatory gates before promotion.

**Resume from §11 rather than the historical pre-capture status in §§5/7/10.** Read the ledger and governing repository contracts, check current head and verification evidence, and proceed with the targeted visual parity/height/output pixel investigation. Keep actual results and hypotheses separate.


## 12. Owner acceptance requirement — visual parity and one CSS source (2026-12-05)

The owner explicitly requires **no intentional visual differences from the canonical-width real editor body**, except a demonstrated, significant technical constraint that is presented with evidence for separate approval. Performance/size optimisation is welcome only while the displayed image remains crisp. This is approval of the investigation criterion, not approval to migrate production or silently change existing editor behaviour.

- Source/rendering parity comes before capture optimisation: same Markdown, source identity/resolvers, width token, editor extensions, DOM geometry, typography, spacing, colour, tables, lists, code and media. Read-only capture excludes interaction-only caret/selection/hover/menus and page chrome. Compare to the matching idle/read-mode editor, then review against the actual normal editor outside active-token states. Raster scaling/antialiasing need not yield identical raw pixels at different densities; all visible discrepancies must be investigated, not dismissed by a broad pixel threshold. No knowingly incorrect image publication.
- **One CSS source, not a preview stylesheet.** The experiment imports the existing production CSS files, not a copied set of rules. The final rendering path should reuse the actual shared editor presentation entrypoint and styles, not maintain a second list of style rules or a second Markdown painter. Inventory runtime CSS dependencies and share the existing entrypoint if needed, with a reviewed contract amendment before production integration. Snapshot host dimensions/position/clipping are capture mechanics, not a second body styling system. Do not introduce snapshot-only fixes for the fenced code surface or other editor elements.
- CSS changes must flow into newly rendered images automatically. Existing stored images also need invalidation: include a renderer/build presentation fingerprint that changes when editor/theme/token/font/widget/CSS resources change, plus live preference and body/dependency revisions. Never rely on developers remembering to edit a parallel stylesheet or manually bump an unrelated preview-specific version. Verify invalidation with changed CSS and appearance/preferences before accepting a persistent cache. This mechanism is a requirement for the future cache, not implemented yet.

### Targeted probe v2

Candidate `dbd8bb824571f99d0169e49578965272ae5406d2` modifies only the existing standalone devtools harness. No production files, CSS rules, dependencies or cache changed. It adds:

- Actual pixel-width targets 720, 960 and 1440 (720 CSS px layout remains untouched). On the previous Retina run, WebKit multiplied the configured width by DPR, so v2 requests targetPixels / DPR and explicitly checks encoded width; this is an experiment, not an assumed universal API guarantee. For a 240px displayed body, these targets give 3×, 4× and 6× image sampling. Prefer the smallest crisp target measured at real card sizes; assess the hover consumer independently.
- Candidate height caps 720 and 960 CSS px, with short bodies cropped to actual height. No final height or image format change accepted.
- Three fixtures: original short EOF fence, same content with terminal newline, and existing long fixture with following paragraphs. Both themes, two caps, three widths, 36 records per run.
- Diagnostic geometry for the existing fenced-code marker, layer, line classes, parse node ranges, visible ranges and viewport. Wait for stable geometry and request CM6 measurement after font readiness. Require a nonzero existing surface marker and actual pixel width; preserve existing nonblank/aspect/source/window/focus checks. A passing marker assertion is not proof of correct paint or parity.
- Optional explicitly visible, nonactivating reference run using the same standalone renderer. The production strategy must remain hidden. Compare matching PNGs at equal actual resolution and inspect geometry and pixel differences. This is an initial native control, not an actual Tauri/normal-editor reference yet.

Run from the local macOS checkout after fetching the branch:

```sh
git pull --ff-only
bash apps/app/devtools/collection-preview-snapshot.sh
bash apps/app/devtools/collection-preview-snapshot.sh --visible-reference
```

The second command deliberately shows a separate synthetic test window for comparison, without activating it. Each run writes its own evidence directory; retain both reports and PNGs even if assertions fail. Zip/share those directories, not generated artefacts in Git. The remote candidate is source-reviewed, not compiled or run on macOS in this step; hidden/visible parity, correct target pixel widths, latency and the code surface defect remain to be established. Do not claim the defect fixed solely because the probe now records it. The probe still uses the standalone WKWebView, not actual Tauri runtime or the full supported media/semantic corpus.

**Resume at §12:** review the two probe results, isolate the first divergent rendering state (syntax/geometry/paint), correct only at the established shared owner if necessary, then extend the fixture set and test actual Tauri integration. No extra CSS, no premature production migration, and no full regression run merely for a documentation/probe iteration; retain all required checks for the coherent runtime batch and before main promotion. The owner's request to batch exploratory testing does not waive test integrity or acceptance gates.


## 13. Probe v2 hidden run — measured evidence (2026-12-05)

Archive supplied by owner: `clutter-preview-probe.8TEBK1.zip`, SHA-256 `44e34b0f409ba8eecd2fa722676dd8598bc90b5c0a4f26522287c9bd48505f4b`. Report mode is **hidden**; no visible-reference archive was supplied at this checkpoint. All 36 PNG file lengths and dimensions independently match report.json. Native log: 36 capture records, 24 failures. All 36 passed aspect, hidden-window, unchanged foreground process, source-validity and exact pixel-width assertions. Only the 24 short/trailing fixture records failed the code-surface assertion; all 12 long fixture records passed. Environment arm64 macOS 26.6.2 (25G83), DPR 2.

| Actual output width | Samples | Minimum / median / maximum ms | PNG bytes, minimum–maximum |
| --- | --- | --- | --- |
| 720 | 12 | 63.28 / 66.76 / 75.37 | 39,442–90,282 |
| 960 | 12 | 65.18 / 70.99 / 76.73 | 55,734–122,338 |
| 1440 | 12 | 71.96 / 77.85 / 87.82 | 95,958–206,840 |

720px layout is preserved; 720 actual output pixels are the leading collection-card candidate. At a 240 CSS px displayed width the image has 3 physical pixels per CSS pixel; this is not a guarantee at all zooms/hover sizes. Reviewed synthetic long light/dark images downsampled to 360 physical pixels across all three output targets; all appeared comparable at this sampled size. Final density/height remains open until actual card/hover sizing and media corpus are tested. Timings are native capture/encoding/write/diagnostic times, excluding initial renderer readiness, and not an end-to-end production benchmark.

### Localised discrepancy

Both themes show identical values below for the three fixture families, with the same rendered code line top positions 428, 464, 488 CSS px, heights 36, 24, 36, widths 720. The parsed fence range is [364,393) in every case.

| Fixture | DOM body height | CM6 contentHeight | Reported lineBlockAt fence top/bottom | Existing layer marker |
| --- | ---: | ---: | --- | --- |
| Short | 524 | 326 | 272 / 326 | Absent |
| Trailing newline | 560 | 352 | 272 / 326 | Absent |
| Long | 6284 | 6284 | 416 / 524 | Present; x=0, y=428, w=720, h=96 |

The native snapshot is not losing an already-present marker: the marker is absent in the short/trailing DOM before capture. The layer container exists in all cases. The short/trailing measured internal height differs from DOM height by 198/208px; the long fixture agrees. The parsed node and visible ranges include the fence. A trailing newline does not fix it. This is evidence of a CM6 measurement/layer readiness discrepancy in the hidden harness, not proof of the ultimate root cause or of a production editor defect. Diagnostic top/bottom are raw lineBlockAt values and may include adjacent widgets; use the shared fencedCodeVisualBounds owner for exact text-block geometry before changing code.

**Next:** obtain the matching `--visible-reference` archive, inspect identical fixtures at identical density, and determine whether stale height-map/measurement and missing layer marks also occur in the visible reference. Do not adjust production CSS or implement caching yet. If hidden-only, investigate the shared renderer's readiness/lifecycle (including CM6 measurement scheduling and viewport visibility); if visible too, investigate the existing shared owner and reproduce in the real editor. Keep the same source and no visual workaround. No new runtime commit or regression run for this evidence checkpoint.


## 14. Probe v2 visible-reference run — exact image comparison (2026-12-05)

Owner supplied `clutter-preview-probe.RWm7o1.zip`, SHA-256 `a39e13beaf0c806814ce75c0f7c2b6893b7b1a4fa1c88d9e1d1a1d7a833fcf80`. Same v2 harness and synthetic fixtures as §13. Report mode visible-reference; native window visible, not key, foreground PID unchanged (29056 before/after). 36 captures, 24 failed surface assertions (short/trailing), 12 long captures passed. All 36 exact requested pixel widths/aspects and source checks passed. Compared the corresponding 36 PNGs against the §13 archive: **36/36 byte-identical files and zero differing RGBA pixels**. This establishes equality of the two sampled raster outputs, not correctness against the active editor.

| Fixture | DOM height | CM6 contentHeight | Fence top/bottom | Marker |
| --- | ---: | ---: | --- | --- |
| Short | 524 | 326 | 272 / 326 | Missing |
| Trailing newline | 560 | 352 | 272 / 326 | Missing |
| Long | 6284 | 6284 | 416 / 524 | Present |

These values exactly reproduce §13. Both reports still show document.visibilityState = hidden and document.hasFocus() = false, including the native visible-reference window. The nonactivating visible window therefore did NOT establish a genuinely visible/active WebKit document control. Do not conclude this is an existing normal-editor defect, or that visibility/throttling is excluded. Rasterisation itself did not introduce a difference between these samples. Missing marker and stale height map precede capture.

Visible-reference median capture/encode/write/diagnostic milliseconds by actual width: 720px 66.87, 960px 71.57, 1440px 78.54. File size ranges identical to §13. 720px remains leading collection-card output candidate, not final hover/large display policy.

**Next diagnostic:** establish a genuinely visible document control (assert visibilityState visible and report focus state) using the actual app editor or an explicitly opted-in foreground synthetic reference only. Production capture must never activate a window. Compare initial and subsequent CM6 height-map, in-view/viewport state and layer lifecycle with the hidden instance, including geometry after fonts and table-widget sizing. Inspect shared fencedCodeVisualBounds and CM6 measurement readiness; do not add preview CSS, synthetic decoration or source changes as workaround. If actual editor differs, isolate hidden readiness; if actual editor exhibits the same defect, fix at the shared owner only after reproduction and contract review. Keep media corpus, Tauri integration and cache milestones pending. No production change or additional regression execution in this evidence-only checkpoint.


## 15. Targeted measurement diagnostic v3 (2026-12-05)

Candidate `46438cf8ca7eea3cbac13a957ea7bb25f318c3db` modifies only the standalone probe. Earlier comparisons showed a missing existing CM6 background marker before rasterisation and no pixel difference between two documents whose WebKit visibility was hidden. No production root cause is proven yet.

CodeMirror's [system guide](https://codemirror.net/docs/guide/) describes its animation-frame measurement phase; the [reference](https://codemirror.net/docs/ref/) exposes requestMeasure read/write callbacks and public geometry queries. The next experiment tests scheduling and geometry rather than using a private measure() method, arbitrary CSS changes or a replacement background painter. Exact pinned implementation internals were not independently retrieved from the public source in this step.

- `--diagnose-hidden`: preserves the invisible, nonactivating window and unchanged foreground-app requirement.
- `--foreground-reference`: explicitly opted-in synthetic diagnostic only; uses a regular, titled/key test window, activates the standalone application, and requires both native foreground/key state and document.visibilityState=visible. Checks visibility again at capture. On exit attempts to restore the former foreground application if the probe is still active. Never use foreground activation in production capture.
- Both modes capture just six images: short/trailing/long fixture × light/dark, 720 actual output pixels, 720 CSS px height cap. Same canonical width, editor factory and CSS. No repeated density sweep.
- Reports first observation, stable pre-extra-measure state, post-extra-measure state and post-capture state; includes CM6 inView, visible ranges, viewport, contentDOM height, contentHeight before/after geometry read, measurement request/read/write counts, independent requestAnimationFrame callback count, document origin/padding, shared fencedCodeVisualBounds and existing marker/line geometry. The extra diagnostic uses public requestMeasure and lineBlockAt; one bounded observation interval is for diagnosis, not a production readiness guarantee. Matching marker-to-line extent is required in diagnostic modes, in addition to earlier nonblank/width/aspect/source/window checks. These checks still cannot substitute for visual review or a normal Tauri editor comparison.
- No production or CSS edits, no dependency/cache changes, no full regression manually triggered. Source-reviewed only; native compile and execution not established here. Foreground control may fail on a particular macOS environment; report that failure rather than interpreting it as a successful visible comparison.

Run from the existing testing-branch checkout:

```sh
git pull --ff-only
bash apps/app/devtools/collection-preview-snapshot.sh --diagnose-hidden
bash apps/app/devtools/collection-preview-snapshot.sh --foreground-reference
```

Keep the foreground synthetic window active while it runs. Retain both output directories even if an assertion fails. Compare request/read/write and frame progress, inView and exact marker bounds across the same fixtures. If foreground geometry resolves and hidden does not, narrow the cause to the hidden layout/measurement lifecycle and find a supported nonactivating mechanism. If both remain wrong, reproduce in the actual normal editor before altering the shared owner. If both resolve after a measured phase, prove the minimal deterministic readiness contract before adopting it. A missing frame callback alone is not proof of root cause.

**Resume at §15** with both reports; no cache or production migration until the parity issue is resolved. Existing owner's single-source CSS and visual fidelity requirement in §12 remains binding.


## 16. Hidden v3 result, foreground control failure and public measurement-flush candidate (2026-12-05)

The owner's `clutter-preview-probe.oHK0Mt.zip` (SHA-256 `d030bd0c357d319d0edaf6504b7bf136b4b40fd0a4d86bc39a4c938e9b29b2ee`) contains six hidden diagnostic records, four surface/geometry failures (short and trailing in both themes). All six reported inView=true, document visibility hidden, focused=false and three measurement requests. Short/trailing had zero read/write callbacks, zero animation frame callbacks and contentHeight 326/352 vs contentDOMHeight 524/560. Long had two measurement read/write callbacks despite zero frame callbacks, contentHeight=contentDOMHeight=6284, correct existing marker. This narrows the issue to pending CM6 measurements, not absence of rendered lines or a failure to enter the view.

The subsequent foreground-reference run reported zero records and one failure: readiness deadline exceeded after printing the foreground control prompt. The failure occurred at the native active/key/document-visible gate, before mounting any fixture; no actual foreground geometry or pixels were obtained. The exact failing gate member is unknown from the old report. Do not infer an editor defect or waive the gate. No need to repeat the broken foreground control immediately.

Upstream [EditorView implementation](https://github.com/codemirror/view/blob/main/src/editorview.ts) provides a more direct candidate: requestMeasure schedules via requestAnimationFrame; lineBlockAt(pos) reads viewState directly, while elementAtHeight(height), lineBlockAtHeight(height) and coordsAtPos(pos) call readMeasured(), which flushes pending measurement when idle. The v3 probe used lineBlockAt(0), so it was not a reliable synchronous measurement barrier. This was verified against the upstream main source, not the exact pinned package implementation (the pinned raw source was unavailable via lookup). Candidate `f2f0707c3ce1dbfc4460bae4ae16267497817986` changes the isolated diagnostic to call public elementAtHeight(0) after requesting a measurement, recording immediate before/after heights and read/write counts, then retains the bounded observation and existing strict geometry checks. Reports actual runtime method source and installed package version to verify the local implementation, and the foreground gate status if that optional mode is run again. No private method invocation, global animation-frame shim, source mutation, painter or CSS changes.

Next run only:
```sh
git pull --ff-only
bash apps/app/devtools/collection-preview-snapshot.sh --diagnose-hidden
```
Retain six images and report regardless of pass/fail. If the flush yields accurate geometry and existing markers without focus/visibility changes, investigate deterministic readiness of all visible content and async widgets, compare against a genuinely active real editor, and extend the corpus before accepting the production design. If not, inspect the actual installed implementation and reported state before another hypothesis. The prior foreground activation mechanism was not fixed in this candidate; its failure now has better diagnostics, and actual-editor comparison remains necessary. Native candidate unexecuted, no production changes or full regression triggered. Resume from §16.


## 17. Shipped welcome guide capture (owner-requested next fixture)

The owner wants to inspect real shipped welcome notes rather than artificial blank-line-heavy examples. Candidate `48bb9f88b92f31de7c25a0d49c0f4d53a91bb877` adds a `--welcome` mode to the existing isolated native harness.

- Loads all eleven entries named by the existing `WELCOME_GUIDE_ORDER` through `bundledWelcomeManifest()`, excluding the known Finder duplicate, folder markers and other non-guide entries. Uses the actual `FrontmatterParser.parse()` body, not a copied or reformatted fixture. No extra blank lines, no changed Markdown, no title/cover/properties/references in the body image.
- Same production CM6 factories and existing CSS imports, canonical width token, hidden/nonactivating window, and public measurement-flush candidate from §16. Two themes, 720 actual output pixels, 720 CSS px height cap (22 captures total). This is the same reduced-size diagnostic policy, not a final card height choice.
- Uses the shipped IDs and emojis for a limited test-only exact-match WikiLink resolver for the guide notes. This is not the production Space path/alias resolver. Tags/date/media resolution and real Tauri/normal-editor context remain outside this standalone test. It must not be represented as complete Space-dependent visual parity.
- Report includes fixture title/path, original body blank-line count, native capture results, measurement/geometry diagnostics; filenames use manifest order (welcome-01 through welcome-11). Notes without a rendered fenced code block require zero code-surface markers; the existing code-block guide requires the existing marker and matching geometry if its block is rendered. No new body CSS. Keep all evidence even on failure.

Run:
```sh
git pull --ff-only
bash apps/app/devtools/collection-preview-snapshot.sh --welcome
open "$(ls -td "${TMPDIR:-/tmp}"/clutter-preview-probe.* | head -1)"
```

Review generated PNGs against the corresponding unchanged shipped Markdown and actual editor, especially compact spacing, lists, headings, tables, quotes, code and separators. The candidate has been source-reviewed remotely; it has not been compiled or run on native macOS in this step. No new generated images are available until the native run. No production edits or full regression run; single-source CSS and visual parity requirements still apply. Resume at §17 with the welcome-mode evidence.


## 18. Owner-approved snapshot card inset and integration boundary (2026-12-05)

Owner approves 12 CSS px padding at the top, left and right of the snapshot presentation, zero bottom padding. Reuse existing `--space-12` (12px in design-system/tokens.css). This is card chrome, not a Markdown/editor CSS rule or pixels baked into the PNG. Keep canonical editor width and source spacing unchanged. Changing card padding must not invalidate image bytes. Preserve fixed 3:4 card shape, clipping and existing bottom fade, cover and header treatment, selection and card activation.

Source review: `CollectionCard.css` currently owns main-section padding and gap through `--collection-card-inset: var(--space-8)`, and drops bottom padding when it has content. `toNoteCardProps.tsx` explicitly gives NotePageCanvas inset 0 because the parent already pads it. `NotePageCanvas.css` owns the scaled body's clipping/fade and its separate rich body styling. `NotePreviewCard.css` is the distinct WikiLink hover surface with 6px outer padding; do not confuse it with collection card. The new body snapshot must use the existing shell's available content box and the approved effective top/side inset, not add 12px on top of the existing 8px. Preserve header/cover placement and verify alignment; if header inset needs to change, identify that as a separate visual decision. No global CollectionCard token change affecting unrelated card types. Hover consumer sizing/insets remain separately reviewed.

The current production card still uses the approved M3 separate painter (docs/editor/presentation.md, Rich cards contract). Do not implement a snapshot-specific visual adjustment on the retiring painter merely to imitate a future image. The approved inset is recorded for the snapshot consumer migration; no runtime styling has been changed at this checkpoint.

Next integration batch, in order:
1. Record exact native evidence for the successful public measurement-flush and shipped welcome-note runs from the supplied reports; preserve reported foreground-PID assertion failures as distinct from hidden-window checks. Establish real editor comparison.
2. Prepare a narrow amendment to the Rich cards presentation contract: replace independent body painter with raster output of the shared read-only CM6 renderer, preserve compact strings and References and all source/table/interaction contracts. No silent amendment by implementation.
3. Prove an isolated actual Tauri native capture using existing editor styles, actual effective source/resolvers, local media and preference contexts, nonactivating lifecycle, public layout measurement and bounded readiness. No per-card permanent editor. Evaluate foreground preservation and end-to-end cost. Keep 720 actual pixels as leading candidate, height cap subject to real card/hover dimensions.
4. Review bounded cache/invalidation and integrate the consumer with the approved card inset, without duplicate editor CSS or additive padding. Validate real card and hover against normal editor and retire old painter only after auditing all consumers. Full applicable portable/native/regression and explicit approval before main.

No new production files or full regression run at this checkpoint. The owner approved the snapshot card inset, not a global card styling change, cache implementation, or waiver of the real-runtime parity gate.


## 19. Isolated Tauri runtime probe and proposed presentation contract (2026-12-05)

**Evidence checkpoint:** owner supplied `clutter-preview-probe.Vr41L5.zip`; the earlier analysis reported six successful hidden synthetic captures after `elementAtHeight(0)`, short/trailing internal height corrected from 326/352 to 524/560 CSS px, three completed measurement writes in the short case, and pixel-identical corresponding prefixes. The subsequent welcome archive `clutter-preview-probe.v6hd5g.zip` was reported to contain 22 images, all with correct geometry/width/source and hidden-window checks; 11 foreground PID equality checks failed. Earlier analysis reported median native capture/encode/write/diagnostic time 74.9ms, total PNG storage 2.02 MB. These are prior reviewed results, not fresh independently reproduced results in this step. Foreground changes must not be attributed to the user as a fact; cause was not proven. Actual normal-editor and resolved-media parity remain open.

### Narrow presentation amendment — proposed, not yet accepted

The existing M3 rich-card contract (summarised in docs/editor/presentation.md) approves a separate rich painter. Proposed replacement: rich note-body cards display a disposable raster of the existing shared read-only CM6 presentation at the canonical editor width; use the same effective body, semantic resolvers, preferences, CSS and widget owners. Keep compact strings, References' embed-as-WikiLink policy, editor/table editing/history, note data, card cover/title/metadata, selection and accessibility contracts unchanged. No permanent per-card editor or second parser/painter/CSS. Image creation is derived presentation, not a note persistence operation. Cache and production IPC/lifecycle require their own reviewed design and permission boundaries before integration. Adopt the approved snapshot-only inset from §18. This proposal does not alter the accepted M3 rule until the owner approves the explicit amendment and corresponding acceptance evidence.

### Test-only candidate

Commit `5d58df2bbb509f4f1560e7531d2fdf2cb2d5622a` adds `--tauri-welcome` to the existing harness. Rather than inventing another painter or another capture implementation, the same Swift capture/readiness/report routine is now shared by the standalone path and a test-only C ABI invoked via Tauri's native `with_webview` callback. [Tauri native WebView API](https://docs.rs/tauri/latest/tauri/webview/struct.WebviewWindow.html#method.with_webview) documents the macOS WKWebView pointer and UI-thread callback; exact pinned native API/ABI compatibility remains to be compiled against this checkout.

- Generates a temporary Cargo example in the existing app crate, refuses to overwrite an existing file, cleans it on script exit; compiles with existing lockfile. Compiles the shared Swift harness into a temporary dylib and links only the example, no Cargo dependency, feature or lockfile edits.
- Uses the app crate's Tauri context with an in-memory diagnostic identifier and no configured main window. Creates one disposable, hidden, unfocused, nonfocusable incognito Tauri window with a unique label, then passes its borrowed native WKWebView to the same harness. Does not run Clutter startup, menu, Space or persistence services or register production commands/plugins/capability grants. The original production config and main-window permissions are unchanged.
- Loads only the same local Vite welcome fixture, 11 original notes × two appearances, 720 actual pixel width, 720 CSS px height cap, same existing CSS imports. This deliberately isolates the Tauri-owned native window boundary; it is **not** the full running Clutter UI, packaged asset/CSP or real Space resolver/media integration. Tauri's normal event-loop interaction with the existing Swift nested RunLoop diagnostic is an explicit experimental risk; do not ship this synchronous bridge or its loop in production.
- Shared native assertions remain intact: source, actual dimensions, surface/geometry, window hidden, foreground PID unchanged. Native build logs, compiler JSON diagnostics, report and PNGs stay in the temporary evidence directory. Watchdog bounds a stuck native test process. Temporary source is removed on exit; cargo compiled example artifacts may remain in the normal build target directory. No user note writes or persistent image cache.
- Source-reviewed only; neither the new native example nor refactored standalone harness has been compiled or run on macOS in this step. Tauri API/Swift linker, generated context, native window attachment and nested event loop are open feasibility checks. Do not claim full runtime acceptance.

Run on the current testing branch:
```sh
git pull --ff-only
bash apps/app/devtools/collection-preview-snapshot.sh --tauri-welcome
```
Expected 22 images if all stages succeed. Open the printed evidence directory and retain build diagnostics even if compilation fails. Compare matching output pixels and geometry to §17 before attempting real in-app source/resolver/media wiring. Do not modify production capabilities, CSP, startup, editor CSS or card renderer to make the probe pass. No full regression manually triggered; all applicable acceptance/promotion gates remain mandatory.

**Resume at §19** with the Tauri probe evidence; the proposed rich-card amendment is still pending acceptance. After boundary proof, design actual asynchronous production integration with effective source, resolver parity and strict per-Space revision lifecycle, then bounded cache and consumer migration.


## 20. Tauri probe Swift build correction (2026-12-05)

Owner archive `clutter-preview-probe.G9e2aQ.zip` inspected directly. Contains Swift source/build log, Vite log and architecture/version metadata; no Cargo build log, native report or PNG. Swift compilation failed with eight diagnostics ("expressions are not allowed at the top level" / "statements are not allowed at the top level") in the standalone entrypoint at lines 216–234, even though the library build selects TAURI_PREVIEW_PROBE. No Tauri runtime or rendering result was obtained.

Candidate `32a4e3437371e0f42b0b44a6827982113cc24019` moves the standalone executable statements into a conditional @main struct, builds standalone with swiftc -parse-as-library and explicitly compiles the dylib with -parse-as-library. Both retain the shared runProbe routine; no change to fixture, renderer, CSS, snapshot assertions, dependencies or permissions. Source-reviewed; macOS compile/run not yet verified. Repeat only the `--tauri-welcome` command from §19, retaining the next evidence directory including any build failure. No full regression triggered; presentation amendment remains pending.


## 21. Successful native build, executable discovery correction (2026-12-05)

Owner archive `clutter-preview-probe.PaG0pM.zip` (SHA-256 `16d6708a0a5cbcd10969b97e5bf9c01c118de7ff20c423c2ec4ca1f2db27ed53`) inspected directly. Swift build log empty and dylib present. Cargo completed successfully in 10.98s; only three unrelated app-lib warnings. Build JSONL has 444 parseable records including exactly one matching executable example artifact and a final successful build-finished record. Apple Silicon and @codemirror/view 6.43.9 confirmed. No native.log, report or PNG: execution did not begin.

Root cause in the shell wrapper: JavaScript split used a double-escaped newline literal, so it did not split the newline-delimited Cargo output. The discovery expression exited nonzero under set -e without printing a diagnostic. Verified against the supplied archive: literal-backslash-n split produces one item; real line splitting parses 444 records and yields exactly one executable matching the example target.

Candidate `8b2bd5beb8a79627eeda20457b27ddcbca949d21` corrects the split, requires the example target and executable string, reports discovery failure explicitly, checks the executable exists and is executable, records the generated Rust example in the evidence directory and prints build/launch stages. No changes to rendering, bridge, native assertions, production code, dependencies or permissions. The artifact selection logic was checked against the supplied JSONL; the full updated shell/native execution remains unverified. Re-run only `--tauri-welcome` as in §19. Actual Tauri capture, application comparison and production migration remain pending; no full regression triggered.


## 22. Tauri welcome capture evidence (2026-12-05)

Owner archive `clutter-preview-probe.VoLrwQ.zip`, SHA-256 `ba09c189b31a77295e17c7d3fb9d1ebdd65c6aca098ab776c3be2f11f894b7b6`, inspected directly. Native Swift and Rust compilation, launch, Vite fixture load and 22 PNG captures completed on macOS 26.6.2 (25G83). All 22 pass nonblank (at least 50 sampled colours), width, aspect, source, code-surface/geometry, hidden-window and mode assertions. All document visibility states hidden and document.hasFocus false before and after capture. Report windowVisible=false, windowKey=false. All 22 fail focusMatches solely because frontUnchanged=false (initial foreground PID 35143, final PID 29056). No foreground PID/name timeline or own process PID in this report, so cause and activation timing are unknown; do not blame the user or assert no focus theft. The original composite acceptance still fails 22/22; do not weaken it.

Compared each corresponding image directly against the prior standalone archive `clutter-preview-probe.v6hd5g.zip`: 22/22 PNGs byte-identical, zero RGBA pixel differences, matching dimensions. Native capture/encoding/write/check interval min/median/max 62.307/63.469/68.107 ms; prior standalone median 74.931ms, 15.3% lower in this run. Total PNG bytes 2,016,926, identical to standalone. These exclude mounting/readiness, and are not evidence of lower end-to-end latency. The 720px canonical layout and output width, 720px cap, same shipped source and test-only resolver are unchanged. Visually inspected code and table images in both themes. This establishes Tauri-owned versus standalone WKWebView parity for the limited corpus, not normal editor, production CSP/asset protocol, Space state, or media parity.

Next gate: investigate foreground lifecycle explicitly, distinguishing process launch from hidden-window construction and capture, with own PID, foreground PID/app identity before and after each lifecycle stage and activation changes. Keep original strict no-foreground-change assertion; test actual running app's hidden window lifecycle before treating the disposable harness's startup as representative. Do not repeat density/fixture sweeps solely for appearance, alter shared CSS, add production permissions, or start a persistent cache to address this. Production migration/presentation-contract amendment and real editor/media parity remain open.


## 23. Focus-lifecycle isolation (2026-12-05)

Candidate `b6cdc814e5802c8213bce41d814cacd09a09e3f7` adds `--tauri-focus`. The preceding 22 matching images establish limited native raster parity, so this mode captures only the ninth shipped guide (Code blocks), light and dark, using the exact same existing rendering and output configuration.

- Incremental `focus-timeline.jsonl` records monotonic uptime, sequence, own PID, foreground PID/bundle/name, observed application notification subject, native app active/policy state and available window visibility/key/main state. Records process entry, context generation boundary, builder, setup, accessory policy request/result boundary, hidden window creation, callback, fixture load/ready, mount, pre/post capture, disposal and exit request. Registers NSWorkspace activation/deactivation and NSApplication active/resign and NSWindow key/main notifications before the Tauri app is created. Does not explicitly initialise NSApplication to obtain the initial sample, activate/restore another app, or change the previous window configuration. Notification delivery is asynchronous; use the stage samples as well as the event order, not notification timing alone.
- Trace is local diagnostic evidence and contains application names/bundle IDs (not note content, window titles or user paths); share only as appropriate. Original foreground PID equality and native window assertions are retained, and failure output now names the precise failed checks. No baseline reset or exception for focus changes. The separate app's own initial PID observation is at process entry, not a measurement before executable launch; any activation before entry or an actual running Clutter app's lifecycle is outside this probe's coverage. Trace file creation and observer behaviour require native verification. Any focus change remains an acceptance blocker until explained and the real running-app lifecycle is validated.
- No production card, renderer, CSS, IPC, permissions, cache, dependencies or user data changes. Source-reviewed isolated candidate, not natively compiled/run here. Full regression deferred to the applicable acceptance gates, not waived.

Run:
```sh
git pull --ff-only
bash apps/app/devtools/collection-preview-snapshot.sh --tauri-focus
```
Keep the current foreground application unchanged during this brief capture phase, and retain the output directory including the timeline/report even on failure. If the first PID change is before the window build/capture, investigate Tauri process/setup activation and distinguish it from the already-running application's secondary window lifecycle. If the probe itself activates or becomes key, fix the relevant native owner before proceeding. If another application activates, identify what the evidence supports without blaming the operator. Resume at §23; actual app resolver/media/normal editor parity, explicit M3 amendment acceptance and production migration remain open.


## 24. Successful isolated focus-lifecycle verification (2026-12-05)

Owner archive `clutter-preview-probe.voAR8K.zip`, SHA-256 `a96329b4317949d4f82c171aea7ec90b7f3c41eb3fb0a321db259569c7d36040`, inspected directly. Native Swift and Cargo builds completed; Cargo reports 7.26s with the same three unrelated app-lib warnings. Native log: two capture records, zero failures. Report confirms both 720×720 captures pass aspect, nonblank, code-surface/geometry, source, hidden-window, mode and strict foreground PID equality checks. Light/dark capture+encode/write/check times 68.514/68.719ms; 97,032/86,661 bytes respectively. Timings exclude readiness and are not end-to-end performance.

Focus timeline contains 23 stage observations, process.entry through setup.return after exit request, spanning 4.314s of monotonic uptime. Foreground PID 89721 (Arc, company.thebrowser.Browser) remains identical in all samples; probe PID 42321 is distinct. NSApplication absent in first three observations, inactive from setup entry onward; activation policy changes from regular (0) to accessory (1) before window construction. Every available native window observation (webview callback through capture.complete) has visible=false, key=false, main=false. No activation/deactivation or key/main notifications recorded. No original assertion weakened. The earlier 22-record foreground failure was not reproduced; its exact cause remains unknown. This successful run proves the isolated Tauri-owned window can capture without foreground changes under these conditions, not universal no-focus-theft or full real-app lifecycle acceptance. The trace ends before process teardown completes.

Next milestone: actual running-app integration design and isolated verification of the secondary-window lifecycle while Clutter is active and inactive, with no changes to the application's activation policy; preserve original focus checks and distinguish active application from secondary-window focus. Use real effective source and shared resolver/preferences context, same canonical layout and CSS, asynchronous bounded readiness and capture, no permanent per-card editor. Existing startup reveal, persistence, capabilities and asset scope must remain protected. Do not implement production renderer replacement until explicit narrow M3 presentation amendment (§19) is accepted. No more standalone fixture repetitions required absent a relevant change. Cache and card inset integration remain pending real-runtime acceptance. Evidence-only checkpoint, no runtime change or full regression triggered.


## 25. Owner UX direction and implementation discussion handoff (2026-12-05)

Owner explicitly moved from native feasibility research to implementation/UX discussion. Do not start another standalone experiment unless a material new question requires it. Native rendering and isolated focus feasibility are evidenced in §§22–24. Actual running Clutter lifecycle, real effective source/resolvers/preferences/media, normal editor parity and end-to-end timing remain integration acceptance checks, not completed research claims.

### Owner decisions (supersede conflicting suggestions in earlier discussion)

1. **Keep the current card aspect ratio and existing bottom fade.** Do not change to the suggested conditional-only fade or redesign the overall appearance. Notes currently use 3:4; assets use 4:5. Preserve the previously agreed snapshot inset (12px top/left/right, 0 bottom, outside PNG; §18) unless the owner revises it during component discussion. Do not globally change existing card padding or count it twice.
2. **Snapshots should already be generated and cached when the user opens a collection card view.** Viewport-only generation on first viewing is not the desired primary strategy. Design proactive generation/refresh and cache reuse, with visible demand as a priority/recovery path, not the sole trigger. The aspiration is ready-on-entry, not a proven guarantee for cold caches, new Spaces, invalidation or arbitrarily large collections.
3. **Use an animated loading placeholder** when a snapshot is not ready. The owner attached a Craft screenshot (first card, Getting Started, shows a stack of muted rounded horizontal placeholder bars). The still image establishes the appearance, not the exact animation timing/easing. Keep card title/metadata and stable layout; discuss use of existing skeleton/loading primitives, animation and reduced-motion behaviour. No blank-only loading preference from the previous recommendation. Empty-note and error states are distinct from loading. Whether to display an older same-note image during refresh is not yet decided; do not assume stale-while-revalidate is approved.
4. **Always reflect the latest effective note when entering a collection card view**, without capturing on every keystroke. Be smart about generation/invalidation timing. Discuss before choosing precise triggers, debounce/idle windows, scheduling, cache storage/bounds, revision handling and dependencies. Latest means effective live eligible body when present, not just persisted disk source. Do not present stale bytes as current, including after source, dependency, theme, CSS or preference changes. Reuse matching cache entries. Do not introduce note saves or source mutation just to generate a snapshot.
5. **Revisit the reusable card component before implementing card migration.** Owner wants one flexible card for assets and notes, with building blocks: asset image, icon + title, description, last edited, created, other metadata, divider (boolean), cover image, snapshot. Suggested leading/content/trailing slot model for discussion; names/API/order and layout policy are NOT approved yet. Preserve each existing surface's interaction/selection/rename, media placement and property visibility contracts until an explicit change is agreed.
6. **Cleanly remove the old renderer and obsolete CSS/helpers after migration.** No parallel long-term preview pipelines, fallback duplicate painter or dead adapters. Audit consumers and migrate tests/invariants before deleting anything; retain genuinely shared parser/projection/editor functionality. Owner explicitly prioritises clean repo structure.

### Current component inventory (source reviewed on testing/collection-card-presentation)

- `apps/app/src/features/collection/components/card/CollectionCard.tsx` is already the shared note/asset shell. Current API: optional `media`, `header`, `divider: ReactNode`, `children`, `mediaHeight`, `showContent`, `showDivider`, `aspectRatio`, selection/activation/empty behaviour. Current DOM order: edge-to-edge media, main section containing header, optional divider (only if header and content), flex content; selection checkbox is independent out-of-flow overlay. `CollectionCard.css` owns card surface, inset/gap token (8px), main content bottom padding zero, clipping and states. Preserve shared shell rather than create a second card. Reconcile slot names/boolean divider and layout flexibility deliberately; avoid duplicative props.
- `card/CardTitleSection.tsx` already owns generic icon/emoji + title (or rename titleContent), description, ordered metadata strings, horizontal/vertical metadata layout and optional minimum lines. Keep property visibility/formatting in mappers, do not teach generic card note/asset semantics.
- `note/toNoteCardProps.tsx` maps note cover via CollectionImage as media, CardTitleSection with note icon/emoji, description and dates, optional CardDivider, NotePageCanvas body, ratio 3:4, grid min 200/max 5. NotePageCanvas currently inset 0 because shell already pads it.
- `asset/toAssetCardProps.tsx` maps AssetPreview to media with mediaHeight='100%', showContent=false, then optional CardTitleSection (visible name/icon, inline rename content, size description, dates), ratio 4:5, grid min 180/max 6. When name hidden, metadata still renders; rename disables open activation; retain data-resource-id F2 hook. No divider today. This is the same shell, not an independent asset card.
- `note/preview/NotePreviewCard.tsx` is a separate floating WikiLink hover surface using the same NotePageCanvas with cover + body and optional CardTitleSection; has Empty note state and inert fixed-size opaque surface. Include hover consumer in replacement/cleanup review; do not silently alter its padding, cover/title or interaction behaviour.
- `note/notePreviewResolvers.ts` currently extends RichMarkdownResolvers imported from `renderRichMarkdownSpans.tsx`; separate semantic resolver contract from old painter ownership as appropriate, reuse actual editor resolver factories. `resolveNoteCoverUrl` has its own useful cover semantics and is not inherently obsolete.
- Initial default-branch code search shows `NotePageCanvas.tsx/.css`, `renderMarkdownBlocks.tsx`, `renderRichMarkdownSpans.tsx` are candidate retirement areas, with tests in renderer, editor full-stack, design-system typography/colour, settings and collection characterization. Search results are preliminary and not a complete branch-wide usage audit. `ScaledCanvas`, `extractPreviewBlocks`, rich CSS, resolver types and helper lifetimes must be checked individually before removal. Preserve compact string projection, shared parser/tokenisation, actual CM6/table semantics, References and live source resolution. Historical ADR/decision records must remain as history; amend governing current contract and replace active stale docs/tests, not erase rationale.

### Discussion sequence to resume in a new chat

A. Record these decisions (this checkpoint). B. Discuss and approve precise shared Card slot/API and layout with examples for note with/without cover, asset with/without metadata, and loading state. Consider leading/main/trailing or media/header/content alternatives against actual owners; do not invent a general-purpose framework. C. Agree proactive snapshot lifecycle/cache policy and stale/failure UX, with concrete triggers, revision/dependency fingerprint, deduplication, bounded work, cold start, appearance/preference changes and cancellation on Space close. D. Explicitly approve the narrow M3 rich-card presentation amendment from §19 and design actual app runtime integration. E. Implement coherent isolated milestones with portable contract tests and native acceptance; migrate both consumers, remove old render path/duplicate CSS and verify all dependent tests/contracts. F. Full applicable regression and owner-approved fast-forward-only merge; no release unless separately instructed.

**Status:** discussion only; no component, renderer, cache or production changes in this checkpoint. Owner asked to update this document first for continuity across chats. Resume at §25 with the card component discussion (and retain all earlier evidence). Branch `testing/collection-card-presentation`; do not assume approval of unresolved slot design, caching strategy, stale-image policy or M3 amendment. No new regression run.


## 26. Shared card simplification discussion (2026-12-05)

Further owner UX decisions: note cover moves below the optional divider, inside the padded content area with rounded corners. Divider is inset, not edge-to-edge. Asset image remains edge-to-edge at the top, clipped by the outer card radius; asset details remain below with padding. Retain existing aspect ratios and bottom snapshot fade, as in §25. Loading replaces the snapshot area, not the header or an already available cover.

Owner initially considered leading/content/trailing and then direction/contentPadding. Latest owner proposal is to use an asset slot instead of direction and contentPadding. Recommended final shape for discussion: retain the existing domain-neutral `media` slot for edge-to-edge preview, `header` for details, and React `children` for inset body. No new slot name or card wrapper component. Fixed normal-flow order: media, header, optional inset divider, children. Media fills remaining height on asset cards (no note body); note cards supply no media and their children fill remaining height. Cover belongs inside note children, not media. Both media and children are not needed by identified production callers; agree their contract before implementation (do not silently ignore supplied content). Prefer the existing main wrapper if needed for a single inset/gap owner rather than remove useful structure for DOM count alone. No reverse flex order or direction/contentPadding options.

Proposed API deletions: `mediaHeight` (including asset's 100% sizing workaround), `showContent` (omit children instead), `showDivider` (one boolean `divider` replaces render-node plus separate toggle). Keep `media`, `header`, `children`, aspectRatio, selection, activation, isEmpty, ref and HTML attributes. Divider draws only between present header and body. Reuse the existing CardDivider internally, deleting it as an independent component only if audit demonstrates no other owner/consumer and consolidation is useful. Keep shared shell domain-free, note and asset mappers responsible for their respective content.

Further source review: `collectionCreate.tsx` uses children-only isEmpty CreateCard with shared activation, fixed grid aspect and accessible label; preserve centred plus. CollectionBody and AssetsCollectionBody pass selection/context menu/drag props; preserve existing F2/inline rename, context menu, marquee, multi-selection, hover corner, focus and keyboard behaviour. `collectionArchitecture.test.ts` requires domain-free generic components, mappers and common interaction. `CollectionCard.test.tsx` asserts old media/main structure, optional slots, divider, old flags/height and CSS; migrate only explicitly superseded structure/API assertions, preserve real behaviour tests. `CardTitleSection` already provides title/emoji/icon, rename titleContent, description, ordered metadata. Initial default-branch search found minMetadataLines only in implementation/tests, horizontal metadata layout only in implementation/tests (both card mappers request vertical; hover provides no metadata). Verify all branch consumers before removing these unused options; keep vertical metadata and name-hidden behaviour. Do not simplify unrelated components.

Next: confirm this revised API and the exact padding/gap/cover sizing policy, then agree proactive generation/freshness/cache and explicit presentation-contract amendment before runtime work. This is a source-reviewed design proposal, not implementation or a completed branch-wide reference audit. No production changes or tests run. Resume at §26.


## 27. Shared card simplification — isolated runtime candidate

Owner approved §26 and proceeding with card simplification before snapshot generation. This is a post-migration presentation change, frozen specification §12, architecture rules 5–7 and 14, workflow §7; no mutation/persistence, effective source, editor/CM6, navigation, property registry, or Space lifecycle changes. Main unchanged; compare against starting branch `713fb03f` confirmed prior runtime differences from main limited to the isolated experiment test, not card sources.

| Binding contract/source | Owner and affected operation | Preserve / explicitly approved change | Required assertions | Evidence |
| --- | --- | --- | --- | --- |
| §25–26 card UX and CollectionCard/mapper tests | CollectionCard and note/asset mappers | Note cover moves under optional divider; asset media stays flush; same note/asset ratios and grid, focal position, no attribution, property visibility | Note/asset mapper, CollectionBody, characterization tests; native grid with cover/no cover and visibility toggles | Source reviewed; candidate unexecuted |
| collectionArchitecture.test.ts, shared activation/selection | CollectionCard, CreateCard, CollectionBody, AssetsCollectionBody | Same domain-free shell and mappers; preserve event/ref/HTML passthrough, selection/checkbox, context menu, drag, rename, Enter/Space, empty card | Existing interaction, architecture, selection/context/drag and body tests unchanged except retired API expectations; native keyboard/rename and layout | Pending |
| CardTitleSection and mapper tests | Existing title section | Retain icon/emoji, titleContent, description, one line per metadata item, hidden name independent of metadata. Retire unused horizontal/reserved-row options (verified indexed main consumers plus branch diff) | Metadata order, no phantom rows, hidden-name and rename tests | Pending |
| Existing divider role and CSS tests | CollectionCard | Boolean divider only between supplied header and body; migrate separator role and zero-own-spacing assertions from retired CardDivider | New owner tests, inset native geometry | Pending |
| §19 M3 presentation contract | NotePageCanvas and hover | Unchanged rich body renderer for now; no new snapshot cache/bridge; keep hover rendering, shared parser, compact projections | Existing body/editor/hover tests | Pending |

Implementation: retain existing media/main wrapper and header/children normal flow, media grows without mediaHeight, omit absent content rather than showContent, one boolean divider replaces node plus showDivider; internal 1px separator with role=separator, delete standalone CardDivider TSX/CSS/test after migrating assertions and CSS owner registry. Neither direction nor contentPadding is introduced. When both media and body supplied, both participate in ordinary flex sizing (no consumer requires this combination; preserve rendering of both). Main owns all inset and gaps. Asset header stays at existing 8px inset, asset image has none. Note body main uses approved 12px top/side inset, existing 8px section gap, no bottom padding; Create card remains centred and unpadded. Cover uses existing 56px banner height (not new sizing decision), saved focal position, existing radius-md, independent of body. Missing/unresolvable/failed image leaves no banner. No separate cover wrapper needed. Final snapshot-only padding/fade/height verified at actual snapshot integration. Existing rich renderer and hover remain until full migration, not a new fallback. Remove unused metadataLayout/minMetadataLines and associated CSS, one vertical metadata layout. Old structure expectations migrated solely for approved changes; preserve positive and negative behavior tests including separator role, missing cover, source title exclusion, no inner focusable controls and activation.

Verification status: remote source review only; no local runtime/build environment available here. Isolated testing candidate under §7 exception, no full-suite run triggered as owner requested until coherent promotion. Required before acceptance: typecheck/build, targeted collection card/mapper/body/architecture/selection/context/rename and design-system tests, native card appearance/focus/drag and complete applicable full regression before merge. No main merge or release. Next discuss proactive snapshot freshness/cache and explicit M3 amendment; do not treat this shell refactor as snapshot implementation.



## 28. Snapshot lifecycle decision (2026-12-05)

Owner approved proceeding with generation after two seconds of editing inactivity or immediately on leaving the modified note, whichever occurs first. This is a starting scheduling policy to validate with workload evidence, not an exact latency guarantee. Component enhancements beyond §27 are deferred. No per-keystroke capture. Source changes immediately invalidate the prior revision; the scheduler coalesces requests to the newest effective source. Revalidate before starting and publishing; old in-flight results cannot replace a newer revision or cross Space/session identity. Reuse valid snapshots without capture. No note save solely for preview generation.

Recommended accompanying policy from the discussion: proactive low-priority warm-up of missing/outdated snapshots on Space open, foreground demand for visible card/hover, recent edits next, other outdated and missing entries last; one reusable hidden renderer and bounded serial queue. Cached snapshot is current only if its complete rendering fingerprint matches effective body and all presentation-affecting dependencies. Body, embedded source, referenced media, theme, preferences, CSS/renderer changes invalidate when relevant. Pure card size/padding/sort/cover/description/timestamp changes do not independently invalidate body rendering; metadata used by body resolution is an exception. Missing or stale result shows animated loading until current snapshot ready; empty body is not loading. Detailed scheduling, fairness, cancellation, dependency tracking, persistence/budget and failure policy still need design/approval. Actual integration and explicit §19 M3 amendment remain outstanding. No runtime change in this checkpoint.

Next discussion: cache identity and storage lifecycle, including durable versus unsaved effective revisions, cache bounds, dependency fingerprinting and invalidation; then native service integration plan. Do not run new full regression until owner-directed batch acceptance. Resume here.


## 29. Cache direction and adaptive snapshot dimensions (2026-12-05)

Owner agreed with proposed local per-Space disposable cache direction (§28 discussion): PNG, reuse valid results across restarts, current snapshot per note/theme as needed, remove deleted note entries, regenerate missing cache, unsaved effective-source images held in memory until eligible for durable reuse. Proposed internal location `.clutter/cache/snapshots/`; exact existing cache owner/path/exclusion rules, atomic storage/index design, quota and eviction parameters still require source audit and design before implementation. No new note persistence or authority.

Owner explicitly permits reducing output resolution below 720 physical pixels if needed, provided the preview stays clear/crisp, and requests a short image for a short note (e.g. two lines). Preserve canonical editor layout width of 720 CSS px (independent of raster output width), actual shared CSS/rendering and semantic parity. Capture the natural measured body extent, bounded by the useful preview height; do not capture a tall blank canvas for a two-line note or stretch its output vertically. Empty body does not require an image. Preserve note card ratio 3:4, existing bottom fade, separate cover/header and approved inset. A shorter image is top-aligned in the fixed card body; remaining space belongs to the card surface. Measure complete visual bounds including widgets and code background after renderer readiness; do not estimate height from Markdown line count. Cap without changing editor layout, avoid cutting off useful content needed by other consumers (including hover). Keep width/height/aspect ratio and crop metadata as part of derived presentation contract; no extra padding baked into the raster. Initial candidate output width 720 physical pixels, no approved lower bound or final height cap yet. Evaluate smaller output using actual card widths, backing scale and native parity/readability evidence. Lower captured area is expected to reduce storage and raster work, not a proven end-to-end latency improvement.

Status: owner-approved sizing direction and cache proposal, no code change or new tests. Next settle exact cache ownership/bounds, complete rendering fingerprint, generation service and explicit M3 amendment. Component enhancement remains deferred. Record choices here and preserve prior acceptance gates.


## 30. Application-cache location and service architecture discussion (2026-12-05)

Owner approved replacing the earlier in-Space cache location proposal in §29 with application cache storage, logically isolated per Space. Source review of accepted ADR-053 (`docs/adr/053-persistent-parsed-note-cache.md`) establishes the existing native app_cache_dir convention, opaque canonical-root identity, atomic writes, bounded reads, privacy/retention and deliberate rejection of .clutter/cache inside the Space (sync conflicts, generated data in user folders). Reuse those conventions and appropriate existing primitives; do not change the parse-cache format or make snapshots part of parsed note content. Proposed separate snapshot-cache namespace, individual PNGs, provisional 256 MiB per Space / 1 GiB total, LRU eviction, 90-day unused-Space retention, removal on forgetting a Space, safe corruption recovery. These budgets are starting proposals to validate; no broad filesystem scope, database or general-purpose framework. Verify actual current Space removal, cache/asset security owners and native command permissions before implementing. Cached pixels contain private note content; memory-only handling for any unsaved root or dependency revision, no upload or diagnostic export of user notes.

Proposed one snapshot service, scoped to the running Space, with one reusable hidden WebView renderer for both collection card body and floating WikiLink preview consumers. Cards only consume current status/image; no per-card editor, cache ownership or scheduling. Existing EffectivePageState body snapshot and currentness check, existing editor semantic resolvers and preferences provide the inputs; no duplicate resolution algorithm or source authority. The native bridge owns capture/cleanup, never note mutation or application focus. One bounded serial queue coalesces newest requests, prioritises visible demands, and warms missing/outdated cache off the startup critical path. Capture only natural useful body bounds at canonical editor width and shared CSS. Distinguish empty, pending, ready and failure states; outdated bytes must not be shown as current. No duplicate painter as fallback. Handle transient failures with bounded retries and a stable failure state, no infinite loading/retry loop. Cache fingerprint includes exact effective content and presentation-relevant resolved dependencies, rendering identity and actual effective appearance/preferences; revalidate before publish, cancel on Space closure and reject stale asynchronous completions. Exact dependency coverage and renderer IPC/ACL need implementation design and evidence, not assumed solved.

Next: approve the narrow §19 M3 rich-card amendment explicitly (replace separate rich painter with shared read-only editor raster for note body cards and hover previews; preserve compact list/table/sidebar and References contracts), then implement shared scheduler/cache/renderer lifecycle in coherent milestones. Actual running-app parity, native focus, media readiness and end-to-end latency remain outstanding. No runtime code or tests changed in this checkpoint.


## 31. Approved implementation programme (2026-12-05)

Owner confirmed application-cache location outside the Space and approved the final rendering contract by requesting documentation and proceeding with the programme. The narrow M3 amendment is recorded in [presentation.md](presentation.md#approved-amendment--shared-editor-raster-previews-2026-12-05). It replaces only M3's separate rich painter requirement, not the compact/References/editor/table contracts. Preserve historical records. Component enhancement beyond the shared-card candidate (§27) is deferred. All changes stay on testing/collection-card-presentation; no main merge or release.

### Target architecture and UX

One Space-lifetime snapshot service, one reusable hidden WebView, actual shared editor rendering, one serial capture queue, one bounded local application cache. Use EffectivePageState and existing semantic resolver/preference owners; no copied parser, editor CSS, persistent domain state or note writes. Note and WikiLink preview surfaces consume the same derived body image; card metadata, cover, current aspect, inset and fade remain UI. Empty body is not loading. Animated skeleton for missing/stale current image; never show a stale snapshot as current. Stable failure state and bounded retry. Effective changes invalidate immediately; capture after 2 seconds of settled typing, or leaving edited note / visible demand sooner. Proactive low-priority warm-up after startup usability, not on critical path. Coalesce and revalidate, reject stale or cross-Space work. Initial 720 physical px output, independent of 720 CSS px layout; natural body height capped to useful area, reduce raster dimensions only with visual evidence. Cache outside Space in app_cache_dir()/snapshot-cache/<opaque-space-id>/, individual PNGs; memory-only for unsaved root/dependencies. Proposed quotas 256 MiB per Space, 1 GiB total, 90-day unused-Space retention. Validate actual native cache and security ownership; no broad filesystem grants. Exact cache manifest/key, native bridge readiness, dependency completeness, output cap, budgets and retry timing remain technical design/evidence decisions, not fixed measured constants.

### Milestones and acceptance

| Milestone | Deliverable | Required evidence |
| --- | --- | --- |
| M1 | Space-local serial snapshot scheduler; coalescing, 2s idle, immediate demand, priority, cancellation, currentness and bounded admission | Portable deterministic tests incl. stale completion, disposal, failure, duplicate, queued revision replacement and capacity; no renderer or card switch yet |
| M2 | Actual running app hidden renderer lifecycle and shared read-only editor entry; native async capture/cleanup, narrow IPC and real resolver inputs | Native focus/window/startup isolation, hidden measurement, source and CSS parity, media readiness and actual editor comparison; full applicable editor/native gate |
| M3 | Snapshot service orchestration, effective source and dependency fingerprint, durable/memory eligibility, cache read/write/eviction/cleanup | Source/target rename/add/delete/unsaved edit, theme/style change, asset bytes, remote resource validity, corrupt/missing cache, race and Space closure tests; native bounded path/atomic writes/security |
| M4 | Existing collection card consumes snapshot state, loading animation, natural dimensions, retained fade | Loading/empty/error/ready, visibility/property toggles, card aspect, selection/context/keyboard/rename, reduced motion, cold/warm collection |
| M5 | WikiLink hover uses same cache and body image | Shared identity, inert preview, hover lifecycle, unresolved/empty/cover policy, no duplicate capture |
| M6 | Retire old rich painter and CSS/helper/adapter consumers after both migrations | Complete tracked-tree reference audit, keep shared semantic parser/compact projection/editor/table contracts, update active docs and preserve historical rationale |
| M7 | Batch acceptance and owner-directed promotion | Actual visual parity (light/dark, shipped content, table/code/embed/images/PDFs), cold/warm latency and storage/workload evidence, full portable/build/native/regression on exact runtime tree, owner manual acceptance; separate fast-forward-only merge approval |

### M1 scope before code

Add one snapshot-specific scheduler under feature presentation ownership, with injected currentness/capture/result functions, no new domain or platform owner, no actual running renderer, no persistent cache, no production consumer yet. Queue owns work only, not note source or readiness state. Source adapter will use existing BodySnapshot provenance and complete rendering fingerprint at M3. Serial capture must hold slot until cancellation settles; renderer deadline/abort cleanup is M2 responsibility. A bounded queue must explicitly signal backpressure (producer retries current visible demand first; incremental warmup, no silent loss). No retry loop inside scheduler; service policy handles retry/backoff later. Test portable transitions at scheduler boundary; not evidence of native renderer behaviour. Preserve §27 card candidate and all existing tests; no unrelated enhancements. Applicable frozen spec §12, architecture rules 4–8/13–14, workflow §7, EffectivePageState read-model contract, existing parsed-cache convention. Local execution unavailable in this remote-only session; use isolated candidate exception, no claim of acceptance. Defer full regression per owner batch instruction, not waiver of checks.

**Resume:** M1 implementation, then M2; update ledger with actual commits and unverified gates. Do not restart standalone research. 


## 32. M1 — isolated snapshot scheduler candidate

Source base `4ada036e7fbb`. No current production consumer or renderer activation. New feature-local `features/collection/snapshots/SnapshotScheduler.ts` owns only serial work admission/timing/cancellation, injected currentness/capture callbacks and delivery of derived PNG metadata. Actual Space composition, effective source/fingerprint construction, cache state and native bridge are subsequent milestones, not duplicated here. Existing app and card runtime paths unchanged. Initial pending admission limit 128 plus one active capture, provisional; explicit rejection/backpressure and capacity notification let the later service retry visible demand ahead of incremental warmup. FIFO among equally urgent eligible requests; visible before edited before background. Edited requests settle 2 seconds after newest fingerprint; repeat demand does not extend deadline, visible demand promotes immediately. A later service uses visible urgency for leaving edited note even without a visible card. Invalidation aborts old work; renderer must settle cancellation before another capture can use it. No scheduler retry loop; no stale-result publication; dispose on Space close. Callback contract: service callbacks are synchronous and nonthrowing; capture handles native deadlines/cleanup in M2. No native claims.

| Contract | Owner/delta | Positive and negative assertions | Evidence |
| --- | --- | --- | --- |
| §§28–31 idle and demand policy | SnapshotScheduler (new narrow presentation owner) | Latest only, duplicate deadline, visible promotion, serial priority; no per-keystroke capture | Portable fake-timer tests added, unexecuted |
| ADR-081/EffectivePageState read provenance | Existing read owner unchanged; injected isCurrent | Reject stale on admission/start/completion; invalidate deletion/dependency/Space closure; late capture cannot publish | Boundary tests added; actual integration pending |
| Renderer lifecycle and bounded work | One active slot, bounded pending map, abort; no second render before settling | Aborted-but-resolving work, failure, capacity/refill, disposal; no retry loop or stale error | Boundary tests added; native lifecycle pending |
| M3 amendment and existing presentation contracts | Existing consumers/CM6, cache and metadata paths unchanged | No production imports of scheduler yet; no change to source, selection, history, files, startup or card appearance | Source review, no runtime test run |

Required M1 command: `npm run test:run -- apps/app/src/features/collection/snapshots/SnapshotScheduler.test.ts` (or workspace-relative filter `src/features/collection/snapshots/SnapshotScheduler.test.ts`), TypeScript/build and full applicable batch gates before acceptance. No local execution in remote-only session; isolated candidate, source review only, unverified. Existing §27 native card checks outstanding. No merge/release. Resume with M2 actual running-app renderer design/implementation, then M3 service wiring; no standalone experiment restart.


## 33. Owner clarification and strict renderer isolation (2026-12-05)

Owner confirmed proactive generation as soon as practical without harming editing performance, not only on closing a note. External changes enter through existing Sync reconciliation and EffectivePageState, not a new watcher: an externally added or edited note is queued when its accepted effective rendering inputs change; unresolved external conflicts must not override current effective source. Invalidate affected dependent snapshots (including embedded notes and newly resolvable targets) on the same accepted transition. Existing two-second editing inactivity, immediate leaving/visible demand, background warm-up, serial capture and stale-result rejection remain. A separate WebView does not guarantee no performance impact; CPU/memory are shared, so verify responsiveness and tune scheduling with measurements.

**Hard safety/UX requirement:** the rendering WebView must never be shown, flashed, raised, made key/main/focusable, included as a user window, or activate Clutter or another app — including on creation, navigation, failure, timeout, cancellation, Space switch and quit. Fail closed, never reveal it to obtain layout. No normal app startup, watcher, registry, persistence, navigation, menu or recovery prompt in the renderer. No broad capability; use fixed trusted local entry, deny arbitrary navigation/popups, do not expose note writes or general filesystem access. Test foreground app identity and main window focus/selection during actual native rendering, creation, cancellation/error and teardown. Missing or outdated snapshot => animated skeleton within body area; ready => current image; empty => no image/loader; failure => quiet finite failure state (no legacy renderer and no infinite loading). Preserve existing header/cover and card shape/fade. This clarification is binding on all M2–M7 work.

M2 source inspection: `src-tauri/src/lib.rs` currently uses a process-wide startup watchdog, `frontend_ready(window)` reveals the caller, `frontend_failed(app,...)` can request recovery, and `on_page_load` clears RETRY_PENDING for any WebView. Default capability is exactly main; command manifest/handler/capability parity is tested in command_permissions.rs. Before any additional WebView creation, explicitly restrict all startup paths to main. ADR-073 is still proposed; a renderer is not a second application/window and must not initialise any of those owners. Existing AppShell close/quit/Space lifecycle, menu, scope and permissions need preservation. Initial native probe used a disposable accessory app and a nested diagnostic runloop, not suitable for production; actual native integration must be asynchronous, bounded, and never alter NSApplication activation policy. No new production WebView launched until fixed local route, capability and lifetime/cleanup contract are in place.


## 34. M2a — startup isolation and shared read-only body host (candidate)

Base `b28291739389`. This is the first actual-app renderer integration step, **not a complete native capture path**. Before editing, read current startup/ACL/asset scope/close/menu owners, ADR-073 (proposed only), production editor factory/options/CSS and verified diagnostic approach. No new Tauri commands, window, route, IPC, filesystem scopes, or note-data transfer in this substep. No hidden host is launched from production yet. No duplicate app bootstrap. The next substep must supply the actual fixed local renderer entry and native lifecycle, not a separate standalone experiment.

| Contract/source | Owner and affected path | Preserve / approved change | Required assertions and evidence |
| --- | --- | --- | --- |
| §33 invisible/nonfocusable renderer; ADR-056 main startup | lib.rs frontend_ready, frontend_failed, on_page_load | Only exact main label can reveal/focus or alter startup recovery/retry; existing main startup and idempotence preserved; no permission changes | Native unit predicate test added; exact real-main startup, ready/failure/navigation and renderer denial/visibility tests pending actual M2b host |
| M3 amendment, shared editor and table contracts | MarkdownEditor existing CSS imports and SnapshotRenderSurface | One shared stylesheet entry (same existing CSS, import order), actual createEditorView/buildEditorExtensions, real host page id, actual embeds, no history/folding/mutation/activation; no second CSS or parser | Portable real-editor DOM cases for read-only including unfiltered dispatch, static table/label, circular embed, resolver remount and cleanup added; unexecuted, no native visual claim |
| §29 dimensions and native probe §16–24 | Shared body host | Use canonical width token; measure via public CM6 requestMeasure/elementAtHeight; no synthetic fixed height or guessed source truncation | Measurement readiness/geometry, natural/capped raster, font/media, hidden native and parity gate M2b; geometry read alone not readiness |
| ADR-081 read model and §32 queue | Existing application/Space and scheduler | No duplicate lookup/domain owner, no source writes, no new consumer activation; caller injects actual semantic resolver functions | Actual frozen transport, source/dependency currentness, cancellation and composition M2b/M3; existing tests unchanged |

Source changes: restrict all three startup pathways to exact main window identity, retaining capability manifest unchanged. Extract existing editor surface CSS imports into one module consumed by both MarkdownEditor and new SnapshotRenderSurface; no stylesheet declarations changed. Surface owns one inert host at editor-width-max, mounts real read-only editor for each job and destroys prior view before mounting next; no history/folding, no direct action handlers, canEdit false protects non-external document dispatch even with filter:false; use existing shared resolver contract and actual identity. Native bridge must supply validated frozen resolver data with no live activation callbacks, resolved appearance/preferences, bounded font/media readiness, cancellation and cleanup. No actual window/focus test possible remotely. This is an unverified isolated candidate per workflow §7, not accepted milestone. Added four portable jsdom cases and one Rust unit test; no test/build execution available, full CI deferred by owner. Required exact-candidate checks include affected scheduler, editor, read-only/table/embed and startup tests, typecheck/build and native gate. No main merge/release. Next: M2b native host and local entry/transport, never reveal on error, ensure main destruction closes renderer and pending capture settles; then M3 source and cache orchestration.


## 35. Owner-approved card shape and surface amendment (2026-12-05)

Owner explicitly changed the note card ratio to 4:5 (width/height 0.8), and resting card background to #1d1d1d dark / #fbfbfb light. Snapshot background must derive from the card, never the editor surface. This supersedes the prior 3:4 note ratio and translucent resting card appearance only. Apply the same 4:5 shape to the matching Create card via its existing mapper constant; asset cards already 4:5. To share an identical resting backdrop and avoid incompatible rasters for the two planned consumers, also align the floating WikiLink preview's shape and resting surface (implementation choice, disclosed). The shared collection surface token is the only colour source; use it in the snapshot host and eventual dedicated renderer document. Leave editor surface tokens, grid widths, card spacing, header, divider, cover, fade, selection semantics and activation unchanged. The existing interactive hover/selected states remain distinct; M4/M5 must verify visually coherent blending across those states without regenerating on transient hover/selection. Resting surface changes invalidate cached raster identity; no separate background colour constant in the native bridge. Future capture still shares editor CSS and layout; approved backdrop is a deliberate presentation exception, not a second painter.

| Contract | Affected code | Evidence required |
| --- | --- | --- |
| §25/27/29/31 ratio and appearance amended here | note mapper, Create consumer, shared card CSS, floating preview, shared snapshot host | literal 4:5 note/create assertions, source token and shared surface CSS assertions, native light/dark card/hover/selected/snapshot match; asset ratio unchanged |
| Existing card behaviours | shared card shell and all note/asset/create consumers | existing interaction/selection/layout/metadata tests unchanged except explicitly approved shape/background; no generic API change |
| Editor and source authority | snapshot host background only | no editor token changes, no source/history/cache changes, no per-card render; actual native capture pending |

Source reviewed candidate only; no tests/build/native checks run. No main merge or release. Continue M2b native integration, retaining this amendment. 


## 36. M2b.1 — dedicated renderer entry and transport candidate

Base `5fb126c52d52`. Post-migration UI/Features and Platform work under approved §§31/33/35. Existing editor, source, Sync, Gate, navigation and cache owners unchanged. Added a separately bundled renderer HTML entry, never the normal App bootstrap. The entry consumes an immutable job of existing semantic resolver observations and appearance, not a second lookup model; unknown resolver inputs fail rather than silently render placeholders. Existing preference owners apply to the future separate nonpersistent WebKit store; never load this job entry in the main window. Existing editor factories/CSS and shared card token supply actual layout/background. Public CM6 parsing and measurement, font readiness, image completion and PDF canvas paint completion feed the readiness check. The PDF primitive now marks successful paint and clears that marker on cancellation, without changing its rendering algorithm. Geometry is natural body extent capped provisionally at 1.25 times canonical width. Recheck state after native capture. Actual frozen dependency collection and complete presentation identity are M3; no fixture fallback. This is not an active app renderer: native host/capture command still to follow. Portable resolver boundary test added, existing PDF/editor tests preserved; actual media/geometry/appearance/readiness, separate preference store, build and native checks pending. No test/build execution here. No main merge or release.


## 37. M2b.2 — native capture bridge candidate

Base `392be2e11602`. Approved §31/33/35; post-migration UI/Features and Platform. Existing effective state, Sync, persistence, editor, navigation and cache authorities unchanged. New fixed renderer HTML entry now has a native host and two narrow main-only native commands (registered/listed/granted together, no renderer capability). Pinned Tauri v2.11.3 builder methods checked; WKWebView geometry/pixel conversion based on the existing native probe. The renderer receives only structured job data through the native WebKit argument dictionary, not script interpolation. No caller-selected URL, executable JS, output path, new filesystem grant or app bootstrap. The native builder supplies a dedicated entry marker; native independently checks nonpersistent WebKit storage before applying appearance. Ignore no-op DOM attribute changes in readiness tracking. No ordinary production consumer invokes these commands yet.

| Contract | Source delta | Evidence required |
| --- | --- | --- |
| Strict invisible/no focus/no app bootstrap | Native hidden nonfocusable incognito window, fixed local navigation, deny popups; excluded from Window menu/cycling; verify hidden/key/main and nonpersistent store; main destroy and exit cleanup | Actual native focus/window/activation and permission denial across success/failure/cancellation/quit, including another app foreground. No claim that native checks have passed. |
| Shared renderer and §35 surface | Dedicated entry, same CM6 and CSS, actual state checks before and after capture, measured body crop, PNG | Native parity, correct fonts and images/PDFs, viewport/long note/short note, exact light/dark background and output size |
| Serial capture/cancel | One native slot and epoch, asynchronous WebKit callbacks; 15s native deadline / 20s worker receive bound, discard on error/cancel, bounded removal wait, disable on unrecoverable error | Prove reuse, actual cleanup before next native admission, race and late callbacks, native deadline and cancellation in running app. Reset during an admitted capture invalidates its result; the current job retains slot until completion/deadline and discard. |
| Read model & cache | Frozen job transport from §36 and native PNG response, no new cache or source write | M3 must gather actual complete existing resolver observations, provenance, dependencies, fingerprint, cache eligibility and attach reset to Space lifecycle; no fixture fallback. |
| Portable verification | Caller predicate and two PNG header test cases; existing ACL parity test still applies, no broad grant | All tests unexecuted; verify generated permission manifests and actual compiled native bridge, both mac architectures. |

Source-reviewed isolated candidate only, no local Mac execution. Provisional output 720 physical px wide and cap 900 px (901 rounding allowance); 2 MiB serialized job / 8 MiB PNG admission, no persistent cache yet. Native bridge does not reveal or focus the renderer, never changes application activation policy, and does not use a nested runloop; actual app-level visibility/focus, readiness, performance and failure behaviour must be demonstrated before acceptance. Cancellation of in-flight native work is cooperative/bounded, not immediate interruption of WebKit. Source review cannot prove native safety or successful compilation; no test/build execution, full CI deferred per owner. Next: M3 source/dependency and cache integration, then actual native acceptance before card/hover cutover. No main merge/release.


## 38. M3a — disposable snapshot cache storage candidate

Base `921a6155bfa8`. Post-migration presentation/Platform work under §§29–31/33/35; ADR-053 and rules 2 (domain-write scope), 4 (Platform boundary), 8 (disposable projections), 11 (composition) apply. No change to Committed/Durable/Reconciled semantics, persistence Gate, Sync, existing parsed cache, note mutation, or editor. Native cache is a separate narrow infrastructure seam, not VaultFileSystem or a second persistence owner. Main-only command manifest/handler/grants are updated together; existing runtime authorization for read/write; no general filesystem grant. Cache-only removal can address a forgotten absolute root even when unavailable; canonical-root identity fallback can leave an inaccessible old symlink-derived namespace until eviction. No production caller activated yet.

| Contract | Implementation | Verification |
| --- | --- | --- |
| Local, per-Space, disposable | app_cache_dir()/snapshot-cache/<existing opaque space id>/; native page hash + theme + rendering fingerprint + PNG SHA-256 filename; no manifest/database | Exact-match miss, cross-Space separation, corruption detection, latest revision/theme and removal tests |
| Bounded retention | 256 MiB per Space, 1 GiB global, 8 MiB per PNG, 90-day unused Space retention; metadata last-use, oldest-first eviction and bounded scans | Native quota and eviction tests, actual budget/performance evidence pending |
| Atomic and narrow storage | Cross-process nonblocking lock on generated namespace, exclusive staging file, sync + rename; regular files/dirs only, reject symlinks and multi-link files, private modes for generated files; cleanup only recognised owned names | Native unit tests; path-swap TOCTOU limitations remain as in existing filesystem model; actual ACL/build and multi-process verification pending |
| Effective source authority | Space-bound TS cache seam only; exact fingerprint is supplied by future producer; storage never reads note content | M3b must prove all root/dependency durability/currentness before any write, collect identity, subscribe to accepted external changes and attach remove/close/forget hooks; no unsaved snapshot writes enabled in this candidate |

Cache failures are misses or bounded write failures, never source failures. A budget pass happens before write (may conservatively evict even an entry being replaced); entries contain private pixels. Scan bound and quotas are provisional. The existing native lock primitive is reused in a snapshot-specific namespace; no new Cargo dependency. Added five Rust boundary tests; header-shaped fixtures test byte integrity/metadata, not actual PNG decoding. No build/test/native execution in remote session. No main merge/release. Next M3b: effective-source dependency identity and service orchestration, including cache eligibility, external invalidation, deletion/forget cleanup and native reset. Do not enable real card consumers until native and service gates pass.


## 39. M3b.1 — snapshot service orchestration and effective-source seam

Base `201b9184e6ad`. Post-migration UI/Features + composition seam; rules 2/4/8/11/13–14, ADR-053/081, §§28–38. No changes to the Domain, Ingest, DocumentSession, Gate, Sync, Platform file scope, Committed/Durable/Reconciled guarantees or source writes. Existing effective API `getBodySnapshot(id)`, `isBodySnapshotCurrent(snapshot)`, `subscribe(listener)` is the read authority. Existing resolver owners remain authoritative. No production composition or card switch yet.

| Contract | Candidate change | Evidence required |
| --- | --- | --- |
| Single Space-lifetime snapshot service | SnapshotService consumes prepared source proof, native capture and cache seams; four distinct states, shared request identity, bounded tracking (256) and ready pixel memory (32 MiB), explicit demand/backpressure | Portable service tests for miss/hit, coalescing, failure/retry, empty, disposal; actual visible retention and incremental warmup producer still pending |
| Exact currentness and durable-only disk | SnapshotSource.prepare/validate; service checks before/after cache read/capture/write, never reads or writes cache for unproven inputs; app effective-source adapter adds actual root provenance and installed durable body check | Real resolver observation completeness, nested body and effective label/tag evidence, asset bytes/remote validity, actual build fingerprint and appearance still M3b.2; source proof must be complete or no persistent reuse. |
| External reconciliation and cancellation | existing EffectivePageState subscription, stale proofs synchronously invalidate, next capture serialized; root text changes currently conservatively debounce, dependency-only changes queue immediately | M3b.2 must classify accepted external edits distinctly and promote edited note on leaving; no new watcher. Bound source scans and prove stale pending work, theme/date/asset updates, cold/warm scheduling |
| Cleanup and lifecycle | awaitable service close invalidates all work, waits for capture and reset; explicit remove waits for admitted work before cache deletion | Wire actual Space open/close/switch and permanent/accepted external delete, saved registry removal in composition. Native reset/Space close races require actual running app evidence. |

Source type and fingerprint helper retain renderer job + build + dependency identity, not ephemeral revision numbers. Actual observation collection is **not** implemented here; injected proof is mandatory. Do not enable production cache writes by using a fake proof. Memory limits provisional. Added eight portable orchestration tests (unexecuted), no native/build execution. Full CI deferred per owner. Next M3b.2 actual resolver/dependency collection and fingerprint (shared editor grammar, no new parser), source notifications/appearance and composition, including external immediate queue and forget cleanup. Existing legacy renderer remains production. No main merge/release.


## 40. M3b.2a — accepted external edits and Space removal cleanup

Base `70f241273695`. Owner reconfirmed deletion of all snapshot files when a Space is removed from Clutter; ordinary switching and quit retain them; re-adding regenerates; no original note or asset changes. Post-migration feature/composition work under §§30–39 and ADR-053/081; rules 2/4/8/11/13–14, no domain, Gate, Sync or durability guarantee changes. Existing EffectivePageState body identity and Vault installed body are the only classification inputs. Existing saved-registry removal wrapper is the single cleanup commit boundary, no new watcher or lifecycle owner.

| Contract | Delta | Evidence |
| --- | --- | --- |
| §33 external reconciliation | isRootDurable on source boundary, root text change queues immediately when installed durable body matches, otherwise existing idle debounce; dependency-only invalidation keeps visible priority | One added service case; existing unsaved and dependency cases retained |
| §30 forget cleanup | AppShell passes native snapshot cache removal to existing saved-registry wrapper; independently attempts bookmark and cache cleanup only after registry persistence | Three added tests for removal vs switch/rename, failed registry save, bookmark failure |
| Privacy and Space teardown | No production generation yet, remove only native hashed cache namespace; existing registry and access semantics preserved | When service becomes active, ensure close and all admitted cache writes settle before forget cleanup; race/lock contention handling and actual native checks outstanding |

Removal is best-effort on storage errors (existing cleanup logging policy); native contention or inaccessible old canonical-root identities can leave disposable data until eviction. Must verify/strengthen ordered cleanup when actual Space service is composed; no claim of guaranteed deletion under failure. Source reviewed only; four tests added, unexecuted; no build/native test or main merge/release. Next M3b.2b: actual semantic observations and full proof; renderer build/media identity and lifecycle composition remain outstanding. 


## 41. M3b.2b — semantic dependency observation collector

Base `f66dd6753bc8`. Post-migration feature/presentation candidate under §§31/33/35/39–40, ADR-081 and rules 4/8/11. Reuses the shared Markdown presentation parser, existing scanners, existing static table model/cell text, actual resolver functions and the editor's existing note-embed ancestry guard. No new parser, source store, lookup policy, watcher or visual painter. No editor or table runtime changes. Collect exact arguments and frozen JSON semantic values, including unresolved and ambiguous targets, excluding action functions; repeated calls deduplicated. Follow resolved embedded sections to the same cycle/depth boundary; table cells use existing projected cell source and do not render note/image embeds as independent widgets. Recheck all captured resolver results; hidden transport already fails closed if an actual render requests an unobserved input. Conservative traversal is not proof of exhaustive parity: table/complex inline variants and actual capture need regression evidence.

| Contract | Change | Evidence |
| --- | --- | --- |
| Existing grammar/actual resolution | collectSnapshotObservations produces frozen existing resolver outputs, not a second lookup | Seven added portable cases for exact args, dedup, labels/missing targets, nested dependency/cycles, table/code, media routing, traversal bounds |
| §33 currentness | Re-evaluate the observations with the same resolver functions; source/body proof remains the effective source adapter's responsibility | Actual source and dependency invalidation integration still pending |
| §30 durable-only cache | No cache eligibility inferred from semantic results alone; media URLs do not prove bytes, and effective tag/title values may be unsaved | Actual durable dependency/asset proof, appearance and automatically derived renderer identity still required before cache activation |
| Bounded work | 512k traversed source chars, 2,048 observations, 128 parsed bodies/cells provisional limits; exceed => fail, never silent partial result | Validate realistic table/long-note coverage and latency; tune budgets if necessary |

Source-reviewed isolated candidate, tests unexecuted. No new production consumer or cache admission. No main merge/release. Next: integrate collector into actual prepared-source producer and complete proof of media, metadata, appearance and renderer build identity, then Space lifetime/warmup wiring. Preserve the remaining native verification gates; no claim of complete dependency tracking yet.


## 42. M3b.2c — prepared semantic source, appearance and packaged renderer identity

Base `fab1b0efc5ba`. Post-migration feature/composition/build candidate; §§30–41, ADR-053/081 and rules 4/8/11. Preserve existing editor/table/grammar, source authority, Gate, Sync and app preferences. Added actual Space composition factory using the same PageHost resolver factories; optional effective reader in page-embed resolver selects the existing durable fallback for cache comparison, not a second lookup. No changes to active editor callers. The prepared-source producer collects effective and installed-durable semantic observations, compares both, validates resolved dependency body durability and attaches appearance, date/environment and renderer identity. The existing effective source adapter supplies root provenance. No service activation yet.

| Contract | Candidate | Required evidence |
| --- | --- | --- |
| Single presentation authority | Existing preference owners, applied theme attribute, locale/timezone/local day and browser environment; compare before publication; subscribe to existing preference events, theme changes and focus/visibility; 30s check only notifies on environment change | Actual native theme/preferences/date rollover and CPU impact pending; conservative date stamp currently invalidates all prepared jobs |
| CSS or renderer change invalidates disk | Build-only Vite post-write manifest hashes actual output files (JS/CSS/fonts/workers/public assets) and native bridge/config/lock inputs; fixed local manifest read; dev or missing manifest memory-only | Verify deterministic build and Tauri packaging/manifest loading; native OS/font identity beyond browser UA remains unproven |
| No unsaved pixel persistence | Compare effective and durable observations through existing factories; require root/resolved dependency durable body and recheck semantic/appearance proof | Five added portable source cases, unexecuted; native parity and actual integration remain pending |
| Mutable media | Detect standard images, resolved image/PDF embeds, image WikiLink thumbnails; never read/write disk for these yet; accepted resource changes invalidate memory jobs via existing Vault events | Exact byte/content evidence (including remote and same-metadata changes) NOT complete. Memory capture is provisional and must not be exposed as guaranteed current for mutable URLs. Need media-byte capture/revalidation and appropriate freshness policy before cutover. |

Build identity is deliberately conservative (any packaged output change invalidates snapshots). No persistent reuse in dev, including same bundle identifier. No production service/consumer enabled, no tests/build/native checks run; source-reviewed isolated candidate only. Outstanding: exact media content proof, actual environment/native identity and readiness, dependency invalidation notification/race checks, service lifetime/warmup, ordered removal, scheduler fairness, then card/hover migration. Do not claim M3 complete or merge/release. 


## 43. M3b.2d — bounded local media byte evidence and frozen transport

Base `17857d996adf`. Post-migration feature/Platform candidate, §§33/36–42 and ADR-053/081. Existing source/resolution, asset protocol/scope, editor widgets and PDF.js renderer remain authoritative. No new resource lookup, native permission, filesystem writer, independent painter or external fetch policy. The local source adapter reads only successful existing resolver asset URLs through the existing asset protocol. Standard Markdown unresolved/external URLs fail closed in this candidate; no proactive network requests to remote hosts. Resolved standard images, image embeds, image WikiLink thumbnails and PDF embeds deduplicate by URL, read bounded bytes and hash SHA-256. Native renderer substitutes frozen data URLs for the same widget inputs, never re-fetches the mutable original URL. PDF worker decodes the bounded PDF data URL and feeds existing PDF.js getDocument({data}) without a CSP expansion; regular URL opens unchanged. Before publication, read the same sources again and compare MIME, length and exact digest. The service retains only validation proof after capture, not full base64 jobs in each record.

| Contract | Candidate | Evidence required |
| --- | --- | --- |
| Exact local media | SnapshotMedia reader, digest and frozen transport; fail on unobserved media | Six new transport cases incl same-size byte replacement, shared resolver inputs, PDF, external denial, cap and cancellation; actual asset-protocol streaming and native PDF/image capture not run |
| Publication | Async byte recheck on cache hit/capture before delivery; synchronous existing source/appearance/resource proof before and after | Native end-to-end and service publication race tests pending; resource epoch invalidates ready memory on accepted resource changes, same-metadata changes not observed by Sync still need a freshness/revalidation strategy |
| Privacy/bounds | Existing 2 MiB native serialized limit retained; 1 MiB aggregate raw media, five-second read bound, no extra remote permissions or fetches | Provisional limits can reject real notes with larger attachments or multiple assets. Need bounded large-media transport and remote-image freshness/privacy policy before cutover. Unsupported media/byte proof failure yields quiet failure, not stale output. |
| Persistence | All media jobs remain memory-only until verified; no cache activation change | Native media parity/readiness, exact media freshness beyond publication, storage admission pending. No claim of complete media support. |

Source-reviewed isolated candidate, no tests/build/native execution. Added six portable cases and updated prepare-source test expectations (one new remote-denial case). Media transport and exact pre-publication evidence implemented for bounded local resources; remaining native verification includes real image MIME handling, GIF/SVG rendering, PDF text-layer readiness, WebKit asset fetch and renderer isolation. Next: Space service lifecycle and warm-up composition with cutover still gated; address unresolved media support and freshness before production adoption. No main merge/release. 


## 44. M3b.3a — incremental warm-up producer

Base 193d77a84e28. Post-migration feature candidate, frozen spec §12, rules 4/8/11/13–14, §§28–43. No source, editor, Gate, Sync, navigation, Space registry or persistence changes. One incremental producer over an injected iterator waits for each low-priority page to settle, yields after 16 skipped/settled pages, uses 25ms scheduling between batches and existing service notifications for backpressure rather than polling or preloading every id. Scheduler settled callback handles stale proof during async preparation so an abandoned request does not strand warm-up. Existing priority/coalescing/cancellation contract unchanged. Two added portable cases; not executed. Actual app integration follows in M3b.3b; no activation, main merge or release. Performance/fairness/large-Space evidence and native verification outstanding.


## 45. M3b.3b — Space lifecycle composition candidate

Base 8a6b8b511979. Post-migration composition/UI, frozen spec §§3/11/12, rules 4/8/11/13–14, §§28–44. AppShell remains sole Space transition owner; helper serializes only derived snapshot activation/teardown/removal, using existing Application.close, EffectivePageState body snapshot/subscription, Vault pages/subscription and Workspace activePageId. No domain, Gate, Sync, editing, navigation, registry persistence or source-save changes. Existing AppShell close/discard/switch/quit/restart/unmount/active removal/rename paths route through snapshot teardown before closing the application. Existing unsaved-work confirmation precedes close. Stop warm-up and subscriptions, await admitted work/native reset and per-page removals; stale activation refused; reset failure disables new snapshot starts but does not prevent source close. Saved-registry forget waits behind matching service teardown, and re-add starts behind cache removal. Accepted page removal uses the service existence recheck. Existing cross-process cache contention and unavailable canonical path cleanup remain best effort. Effective active edits debounce; leaving promotes; accepted durable Vault add/change/move requests background work. Warm-up lazily iterates non-archived pages. Native development opt-in only: VITE_CLUTTER_SNAPSHOT_WARMUP=1, after loading frame and first paint; ordinary packaged app and legacy card/hover renderer unchanged. Dev persistent admission stays disabled. Four added lifecycle cases (six total across §§44–45), unexecuted. Actual compilation, native focus/visibility, lifecycle, media, cache integrity, close latency, performance and fairness gates outstanding. No main merge/release. Next: targeted compilation and running-app acceptance, complete media/freshness before production card/hover migration.


## 46. M3b.4a — integrated verification entry and native evidence instrumentation

Base 3113446d10e0. Post-migration verification-only work, §§31/33/36–45 and workflow §7. No new painter, production activation, permission, persistence or source behavior. Added devtools/verify-collection-snapshot.sh: compile actual frontend and check dedicated entry/build identity, run focused snapshot/collection/Space/PDF suites, existing architecture gates, filtered locked native tests and command permission tests; optional --run-app launches existing dev app with warm-up and debug native trace enabled. Existing full verification commands remain unchanged. Actual-app trace brackets creation/reuse, asynchronous capture and discard from AppKit main thread, samples frontmost PID and key/main identity, subscribes to workspace/app activation and key/main notifications, reports capture stage, byte count, width/height/DPR and hidden/nonpersistent flags. Trace records contain no note/Space names, source, paths, media or exception text. This is additional debug-only evidence, not proof that every OS focus event was observed; deliberate user focus changes make a sample inconclusive, never excuse a renderer activation. Inspect successful trace for equal front PIDs, same key/main, zero activation/key/main events, hidden/non-key/non-main/nonpersistent/window-present and expected PNG geometry. A boundary_unavailable line, missing records or capture failure is not a pass. Actual editor pixel parity and timing/responsiveness, deletion/forget, lifecycle/timeout/cancel, both mac architectures and full gates still required. Repository connector read/write available but local execution environment is Linux, GitHub DNS/network clone unavailable, no native Mac runtime. No test/build/native execution performed here. No CI trigger, no main merge/release. Next obtain focused verification output from a Mac or authorized runner, fix demonstrated failures without weakening gates; then real-app native acceptance and M4/M5 cutover.


## 47. M3b.4b — native verification blocker: parallel scratch fixture collision

Base `961a23a7bbcadcbcc4f5a4a389810e6c2fdd9da0`; test-only candidate `04b4e05a71941da1f3a77240aa7550e1c076ed6c`. Owner supplied macOS terminal evidence for the base: architecture audit classified 3,007 tracked files, zero parse/read/config diagnostics, unresolved local imports, core/UI, native/source owner and unexpected cycle violations. The six filtered native snapshot tests returned five passes and one failure (`rejects_untrusted_keys_and_overlapping_lock`). Panic at snapshot_cache.rs:349:35 is `fs::create_dir(&path).unwrap()` in Scratch::new, before the lock/key assertions: OS error 17 AlreadyExists. The fixture used PID and wall-clock nanoseconds alone; parallel tests can share a clock tick. A leftover path is another possible collision source. The log does not prove which occurred. Dev application compiled and launched, but ordinary traffic-light logs do not establish snapshot capture or native isolation. Three compiler warnings were reported; not addressed in this scope. The supplied excerpt starts within the architecture audit, not at the frontend/portable steps, and the failed script did not reach command_permissions.

| Contract | Owner / change | Preservation and evidence |
| --- | --- | --- |
| §38 exclusive cache lock, key validation and storage safety; workflow §7 test integrity | snapshot_cache.rs test-only Scratch helper | Add process-wide atomic sequence, exclusive directory creation with bounded retries on AlreadyExists only. Never reuse or delete a foreign fixture directory. All existing lock/key/cache assertions unchanged. |
| Test isolation and cleanup | Same helper; deterministic same-timestamp regression across threads | Assert distinct paths, independent marker bytes and independent RAII cleanup. Existing cache tests continue to exercise real native filesystem/lock. Fixture regression is OS-independent Rust test in existing native module; no new OS restriction or dependency. |
| Architecture scope / exclusions | Post-migration verification-only; rules 2/4/8 unchanged | Production source above cfg(test) byte-identical. No public API, source/durability, editor, renderer, scheduler, card, media, permissions, Space lifecycle or cache policy change. No new persistence or concurrency surface in production. |

Candidate source reviewed; no Rust toolchain or macOS execution available in this session. No red/green execution claim. Required next check on Mac: `cargo test --locked --manifest-path apps/app/src-tauri/Cargo.toml snapshot_` (expected seven tests, actual result pending), then `bash apps/app/devtools/verify-collection-snapshot.sh --run-app` for the complete focused batch and opt-in native capture trace. A plain `npm run desktop` does not enable snapshot warm-up or tracing. Review trace, native safety/parity, media/freshness, performance, cleanup and lifecycle; full gates and M4/M5 remain outstanding. Do not cut over card/hover renderer or promote to main/release while acceptance is blocked. No release or merge performed.


## 48. M3b.4c — focused automated checks pass; runtime launch blocked by occupied port

Owner-supplied Mac verification output identifies exact revision `22f574affb5466cbce97b02e76ea01f8c20ab51b`. Architecture audit: all 3,007 tracked files classified, zero parse/read/config diagnostics, unresolved imports, core/UI, native/source owner and unexpected cycle violations. Native snapshot filter: **7 passed, 0 failed** (including the formerly failing overlapping-lock test and deterministic scratch-isolation regression; 297 filtered out). Separate command_permissions suite: **8 passed, 0 failed**. The script's completion marker confirms focused frontend compilation/build identity and portable tests also completed successfully, though their individual output/counts are not present in the excerpt. Three existing compiler warnings remain (unused unsafe in mailto_handler.rs and two unused update-menu constants).

The optional `--run-app` stage failed before the renderer could be exercised: Vite port 1421 is occupied, likely by an earlier dev instance (process identity not established). No native capture trace, focus/visibility proof or visual/performance evidence was produced. This is a launch-environment blocker, not a demonstrated capture defect. No production/test change needed. Close the previous dev instance gracefully (Ctrl-C in its terminal after saving work), confirm port is free if needed with `lsof -nP -iTCP:1421 -sTCP:LISTEN`, and run only `VITE_CLUTTER_SNAPSHOT_WARMUP=1 CLUTTER_SNAPSHOT_TRACE=1 npm run desktop` on the same runtime tree. Use disposable Welcome Space and retain SNAPSHOT_TRACE lines. Full regression, actual native safety/media/parity/lifecycle/performance, other architecture and packaged acceptance and M4/M5 remain outstanding. No promotion or release; this checkpoint is documentation-only.


## 49. M3b.4d — successful actual-app hidden capture and foreground preservation

Owner supplied the real macOS dev launch with both `VITE_CLUTTER_SNAPSHOT_WARMUP=1` and `CLUTTER_SNAPSHOT_TRACE=1`. Port blocker resolved, Rust dev build 3.56s (same three unrelated warnings). Runtime tree at the previous verified `22f574affb5466cbce97b02e76ea01f8c20ab51b` checkpoint is unchanged on remote through documentation commit `ffe9c567232f428ced37b33e1fdc5182eac95956`; the trace itself does not print the local HEAD or working-tree status, so exact local tree remains conditional on the prior checkout.

- 16 complete begin/raster/capture/end sequences; all `ok=1 stage=clear`, no reported capture failure.
- Every capture reports visible=0, key=0, main=0, persistent=0, window_present=1. Every end reports identical before/after foreground PID, key_same=1, main_same=1 and zero activation/key/main events. 13 samples with Clutter foreground and three with a different foreground PID. No focus theft observed in either condition; sampled evidence does not establish all creation/teardown/cancellation/error paths.
- All raster widths 720 physical pixels at DPR 2; heights 48–900 pixels, one at the cap. PNG transport 2,722–145,225 bytes each, 626,706 bytes total. This is output geometry and transport evidence, not pixel-content or cache-disk verification.
- First observed capture 468.66ms; subsequent 15 samples 49.63–104.00ms, median 54.50ms, mean 60.31ms. Native trace boundary timing, not whole scheduler latency, editor responsiveness or guaranteed cold/warm performance. No measured CPU/memory impact.
- Dev build intentionally disables persistent cache admission. No disk reuse, exact visual comparison, media identity/readiness, stale-result handling, theme switching, Space removal or shutdown proof follows from these traces.

Actual-app successful-capture isolation checkpoint passed for the observed cases. M2/M3 complete acceptance remains pending: test accepted external edit and active edit/leave transitions in a disposable Space, capture/reset on Space switch and quit, and obtain actual pixel parity evidence using an explicit local diagnostic display of resulting images or controlled synthetic fixtures (never reveal the hidden WebView or export private user-note pixels). Media completeness/freshness limitations from §§42–43 remain blockers before consumer cutover; do not infer correctness from PNG byte count. No production changes, test rerun, main integration or release at this documentation-only checkpoint.


## 50. M3b.4e — local visual/currentness inspection candidate

Base `2eee04a04ccb661eb913de6b152ae1f1a7fd713b`. Verification-only candidate on the existing testing branch. §12 requires actual editor visual parity, §31 M2/M3 requires currentness proof and §33 forbids revealing the renderer under any circumstances. The prior trace demonstrated transport and sampled native isolation, not actual image content. This diagnostic observes the **existing** Space service's public read/subscription seam; it never mounts an editor, makes a capture request, invokes native commands, exports files or writes source/cache. It is gated by Vite DEV **and** explicit VITE_CLUTTER_SNAPSHOT_INSPECT=1, within the existing opt-in warm-up session. The visible panel is an ordinary local diagnostic image element in the main app, not the renderer WebView. Use synthetic/disposable notes only. No production visual or lifecycle contract change; existing card and hover consumers remain untouched.

| Contract/source | Owner / delta | Positive and negative assertions / evidence |
| --- | --- | --- |
| §§12/31/33 shared actual render, no hidden-window reveal | Space snapshot composition attaches read-only inspection to existing service | Actual ready bytes as local blob URL, no capture requests, no duplicate owner, no image export; native visual comparison pending |
| §§39/45 currentness and cleanup | Diagnostic refresh on existing service/source notifications, active/previous page status | Immediately remove old image and revoke URL on pending/empty/failed/navigation; previous note status only, no previous pixels; unsubscribe/revoke/remove on close; three portable jsdom tests added, unexecuted |
| Frozen spec §§11/12, rules 4/8/11, workflow §7 | No runtime change outside explicit dev inspection, no additional persistence/native permission/source watcher | No domain/source/history, editor styles, scheduler, cache, navigation, media or permission changes; ordinary dev and packaged builds don't activate diagnostic. Build/tree-shaking and actual runtime evidence outstanding. |

Run from the existing branch after stopping the dev instance and pulling fast-forward only. Run focused inspection test, then opt-in dev launch:

```sh
npm run test:run -- src/app/spaces/snapshotInspection.test.ts
VITE_CLUTTER_SNAPSHOT_WARMUP=1 VITE_CLUTTER_SNAPSHOT_INSPECT=1 CLUTTER_SNAPSHOT_TRACE=1 npm run desktop
```

Use a disposable synthetic note containing headings, paragraphs, links, lists/tasks, table and fenced code, then separate local image/PDF/embedded-note cases. Widen the app window to compare canonical editor content against active image in the top-right diagnostic; repeat light/dark. A deliberate card-owned background difference is approved in §35. Edit an active note, check the old image disappears then a current image appears after idle; edit again and immediately switch to another note, inspect the previous-note status and return to compare content. Change a closed synthetic Markdown note externally, reopen and check latest image; switch Spaces and verify old diagnostic is gone. Frontend SNAPSHOT_INSPECT messages are in the WebKit inspector console, not necessarily terminal; native SNAPSHOT_TRACE remains terminal. Do not share private-note screenshots or export private image bytes. The diagnostic is intentionally passive: initial status can be pending until existing warm-up/edited demand processes the note. It does not measure exact last-keystroke scheduling latency or force generation. A successful visible comparison is not a complete media/freshness or packaged-cache gate.

Source-reviewed isolated candidate only, no build/test execution here; local execution declined/unavailable. The panel occupies overlay space intentionally only in opt-in development mode, not a new product UI. Need actual portable tests, production build and Mac diagnostic verification before M4; outstanding §43 media size/remote/same-metadata freshness and actual lifecycle/full acceptance still apply. No main merge or release.

Post-implementation review of `918fd2a3539e24e6fce2eed553c72f77d5cc2aa9`: explicit image display state now follows `hidden` so inline display styling cannot override the browser's hidden rule; regression assertions cover ready/pending display. This is a diagnostic-only correction; verification remains pending.


## 51. M3b.4f — diagnostic tests and repeated native capture verified

Owner-supplied Mac terminal output records fast-forward to exact candidate `ab5ea358fcc8b6ba9b09edf660e8ca14dc847676` and all three snapshotInspection.test.ts cases passing (39ms test duration, 942ms total). The jsdom tests establish diagnostic image/state transitions, URL revocation, previous-note status and cleanup at the isolated observer seam, not the actual editor's scheduling or visible image parity.

Dev launch with all three opt-in flags succeeded, with the same three existing Rust warnings. All 16 native captures succeeded at DPR 2, width 720 and heights 48–900; dimensions and byte counts match the preceding trace in §49. First capture 475.34ms, subsequent samples 50.53–106.90ms. Every capture has visible=0, key=0, main=0, persistent=0 and window_present=1; front PID remained unchanged, key/main identities unchanged, zero activation/key/main events. All samples in this run have Clutter foreground. No image hashes or screenshots are present; matching byte lengths do not prove pixel equality. No runtime SNAPSHOT_INSPECT messages appear in the terminal excerpt (the listed messages are Vitest stdout). The actual diagnostic panel's visible behaviour, editor comparison, real edit/leave/external change, Space switch/quit, responsiveness and media/freshness remain unverified. Production build/full regression and packaged cache acceptance remain pending.

Next: use the currently running diagnostic to compare a disposable Welcome note's editor and raster, preferably a note containing rich text/table/code, and observe the image after editing. Record actual visual discrepancies before modifying the renderer or enabling M4. No rerun of the three passing tests needed merely for this documentation checkpoint; no source change, main merge or release.

## 52. M3b.4g — owner-approved readable preview layout

Base `7a9badde5c0e19da06cb49d63a95a4dc8fc3004d`. Owner reported the prior diagnostic "Looks good", then raised small text at card size, selected 360 CSS px and directed proceeding. This is a narrow explicit visual contract amendment (§12, §31, presentation.md): replace the canonical 720 CSS px snapshot host with 360 CSS px, keep 720 physical pixel raster width (2x at approved layout), 900 physical pixel height cap (450 CSS px at exact width), 4:5 card, card-owned background and existing shared editor typography/CSS. Expected apparent body text for 217px card with 12px side insets is about 8px vs 4px previously, not actual measured product font size. Natural paragraph/table/media reflow is intended; no normal editor width, CSS, source/history, interactive table, card/hover consumer, renderer lifecycle or permission change. One fixed layout for both eventual consumers; no variants or new user preference. No additional capture path.

| Contract | Owner / change | Preservation and required evidence |
| --- | --- | --- |
| §12/§31 rendering and approved width exception | SnapshotRenderSurface, snapshotGeometry, snapshotRendererEntry | Actual shared read-only CM6 body at 360 CSS px; unchanged render extensions and stylesheet. Geometry check rejects old/incorrect width, nonfinite or empty measurement; natural height capped to 4:5. Portable geometry tests and existing host lifecycle test assert new width without weakening original source/history/focus assertions. Actual visual reflow/overflow and media readiness pending. |
| §35 card shape, §37 raster and isolation | Native snapshot bridge unchanged output contract; debug trace adds layout_width and layout_height | Same 720 encoded width, max 900 with existing 901 rounding tolerance, native bounds/aspect/PNG/hidden/focus checks unchanged. No new commands, window or activation. Native trace at changed geometry required. |
| §§38–43 disposable cache and complete rendering identity | SnapshotSource fingerprint includes shared geometry in canonical input | Prior fingerprints differ even with same source/build; no new cache namespace, format, permission, persistence or read/write path. Existing build identity still applies; dev remains memory-only. |
| Rules 4/7/8/14, frozen presentation/editor boundaries, workflow §7 | Existing feature presentation owner only; portable geometry regression coverage, existing native tests retained | No new source-of-truth, domain state, table engine or persistence stage change. No new native-only test requirement beyond actual native capture gate. Prior user qualitative approval is not a full parity/media/currentness proof. |

Candidate only, source-reviewed; remote editing environment cannot run repository toolchain or native macOS. Verify with existing integrated script and all three dev flags (the script itself does not enable inspection unless passed in environment):

```sh
git pull --ff-only
VITE_CLUTTER_SNAPSHOT_INSPECT=1 bash apps/app/devtools/verify-collection-snapshot.sh --run-app
```

Expected raster trace layout_width=360.00, layout_height <=450, width=720, height <=900 (existing native tolerance 901), successful capture and zero focus/activation events. Compare actual image at card-sized width; specifically verify wide tables, code, lists, wraps, images/PDFs and embeds in both themes. Remaining edit/leave/external change, Space lifecycle, responsiveness, media freshness/completeness, packaged and full regression evidence still required before cutover. No main merge/release.

## 53. M4a — opt-in collection body raster consumer candidate

Owner confirmed "all good proceed" after the 360px checkpoint; record as owner-reported acceptance, not an independently inspected test log. Base `f8bdf119805c2932c32c57d89db78b74e1c87ca8`. Existing §43 media size/remote/freshness limitations and full native/runtime/packaged gates are unresolved: **no production activation or retirement of the existing painter**. This candidate makes the planned collection consumer available strictly for local evaluation (Vite DEV, native, existing warmup flag and new VITE_CLUTTER_SNAPSHOT_CARDS=1). No new service/capture path or source authority. Existing non-opted-in paths and WikiLink preview remain unchanged. Normal editor remains unchanged.

| Contract | Shared owner/delta | Assertions and exclusions |
| --- | --- | --- |
| §§31/35/52 card UX | Existing toNoteCardProps maps to SnapshotNoteBody; existing note-page-canvas clips/fades; generic card shell supplies 12px top/sides, zero bottom, cover/header/divider/selection | No generic component variant, no new font or card background, 4:5 stays; natural image ratio, no nested interactive target; hover/selected opaque raster blending must be evaluated in actual UI. |
| §§39/44/45 service identity and demand | SpaceSnapshotLifecycle exposes only current Application's service, AppShell injects through feature context | Same service for warmup/visible demand; pending until attachment (null), legacy only if feature disabled (undefined), no legacy fallback for failure. Detach before teardown; no global second service registry. |
| §§33/39 freshness/state | SnapshotNoteBody visible-only IntersectionObserver, service version subscription, pending requests on existing scheduler and capacity notifications; no request while rendering | Missing/stale current image -> skeleton, reduced motion static; empty/failed -> quiet empty body; ready natural-height blob image; release URL on replacement/offscreen/unmount, no old pixels on stale state. Same source-note id for tag-context entries, no change to tag-line title or navigation. |
| Frozen spec §12, rules 4/7/8/11/13/14, workflow §7 | App composition only and feature body presentation, no new native command, parser, filesystem scope, save/history, cache format, domain/write path or table interaction | Three new portable component tests; legacy tests retained without expectation changes. Native layout, memory/load, actual edit/leave/external-change, cover/header/fade/selection/reduced-motion and media verification outstanding. |

Source-reviewed remote-only candidate; no local build or test execution available. On the existing testing branch, stop the dev instance, pull fast-forward only, run the focused integrated gate and opt-in card launch:

```sh
git pull --ff-only
VITE_CLUTTER_SNAPSHOT_CARDS=1 bash apps/app/devtools/verify-collection-snapshot.sh --run-app
```

The diagnostic overlay is not enabled in this run; use actual Collection card layout in the disposable Welcome Space. Verify layout and states, cover/header/property toggles, selection/context/activation, cold/warm scrolling and appearance changes; no claim that all required media or cache behavior is ready. The card consumer is an isolated evaluation seam, not a production cutover. M5/legacy retirement/full activation remain gated. No main merge or release.

Follow-up source review of `50ac97b43143963f345bf74a6ac50fc07436c403`: narrow the lifecycle's exposed service type to the consumer read/demand interface and add a portable lifecycle regression proving Application identity isolation and publication/detachment before async teardown. Four new tests total; execution pending.


## 54. M4b — correct single-focus-target regression assertion

Owner-supplied Mac verification at exact revision `06d1b8235c9e8d1692083a57b4b69252017aa04b`: TypeScript and production Vite build passed (1479 modules, 5.16s; renderer bundle identity `f9726a56f9417e9cde46ee3aad72bf916d5037a43a2a7f7d9f2d8157f1960968`). Focused portable batch 57/58 files, 642/643 tests passed, including geometry 2/2, lifecycle 5/5, collection architecture 19/19, old card mapper 21/21 and first two raster consumer tests. Failure at SnapshotNoteBody.test.tsx:111: querying descendants of card with querySelectorAll('[tabindex]') cannot include the card itself. Zero descendants is the intended invariant; the legacy passing mapper test queries the enclosing container instead. Shared CollectionCard/buildActivationProps still supply role=button and tabindex=0 for an active card; no demonstrated runtime regression. The original new assertion was incorrect, not an approved weakening of focus policy.

Test-only correction: assert card role/tabindex explicitly, exact enclosing-container focus-target array [card], zero nested interactive/focusable controls, actual ready raster existence, one activation per click/Enter/Space, and no activation from nested raster key events. This strengthens the original intent, preserves the existing legacy tests and changes no production code, styles, feature flags, renderer, persistence, permissions or architecture. Existing chunk-size and overlapping-act warnings observed; no failure attributed to them. Integrated script stopped at portable test failure, so architecture audit, Rust/native permission tests and actual M4 app launch were not reached. No runtime evidence inferred. Corrected candidate unexecuted here; rerun the same integrated gate with VITE_CLUTTER_SNAPSHOT_CARDS=1. No M5, production cutover, main merge or release until the relevant gates pass.

## 55. M4c — owner-approved no-blank loading and shared visible retry

Base `e8bd8670a1fb669f65079c7881c6ddf0a9e95878`. Owner reported the corrected integrated gate passed and manually confirmed the collection card view; no new terminal log inspected. During a layout-width experiment/reload owner observed several blank previews and explicitly rejected an unavailable message, preferring skeleton and continued retry until successful. This narrowly supersedes the visual quiet-failure rule in §§31/33/53 and stable-no-auto-retry for visible demand only. Internal failed state remains distinct; no user-facing failure text, stale image, legacy fallback or immediate retry loop. Empty notes stay blank. Prior code suppressed the skeleton until intersection measurement, painted ready URLs before decode, and rendered failed captures blank; the exact screenshot cause is not proven.

| Contract | Existing owner / change | Preservation and required evidence |
| --- | --- | --- |
| §33/53 visible presentation | SnapshotNoteBody: static skeleton before visibility/service attachment; animate only while visible, retain through failed/missing-root/decode states; hide undecoded image until load, revoke URL on change | Empty remains blank; no message or new layout, card shell unchanged. Portable cases for initial/failed/decode and attachment states. |
| §§31/39 one service and queue | SnapshotService reference-counted visible leases and one Space-local retry wake timer, 1/2/4/8/16/30s backoff capped at 30s | Visible failures retry; multiple consumers coalesce, stop after last lease/close/deletion; no background retry storm or new renderer. Source changes invalidate identity; queue/backpressure/currentness remain authoritative. Explicit retry retained. |
| §§39–43 exact raster identity | Decode failure reported for exact current image only; bypass rejected cache entry on retry | No stale error invalidates newer image; existing cache admission/write proof. No new format/permissions. A decoded but visually blank raster remains a native parity issue; image load is not pixel validation. |
| Rules 4/7/8/11/13/14, workflow §7 | Existing service and consumer own retry and presentation; real service clock tests and boundary doubles | No source/write/history/normal editor/Space lifecycle ownership changes. Failed-body visual assertion explicitly migrated under owner approval; prior source, geometry and activation assertions retained. |

Current media transport fails closed for unsupported/oversized/remote media; retries cannot solve permanent limitations until media capability is corrected. Capped visibility-limited retries do not expand permissions or fetch remote media. Production activation remains blocked on §43 and full native/packaged acceptance. M4 pass is owner-reported; changed candidate unverified. M5 source search found NotePreviewCard exported but no runtime caller in the current tree (GitHub code search only definition and architecture/typography references; PageHost/MarkdownEditor do not mount it). Do not invent hover activation as part of the blank-card fix. M5 remains pending. No main merge or release.

Verify integrated focused gate and repeat width-change/reload observation:

```sh
git pull --ff-only
VITE_CLUTTER_SNAPSHOT_CARDS=1 bash apps/app/devtools/verify-collection-snapshot.sh --run-app
```

## 56. M4d / M5a — approved skeleton geometry and shared floating-preview surface

Base `1268b0b707b99a43dd9f91e17ad54e062cb37a93`. Owner observed the previous skeleton in the running app, rejected its short uneven bars, chose four equal full-width bars, 20px height, 8px gap and 8px radius, retaining the synchronised pulse. The approved visual example uses a 1.6s group pulse from .04 to .11 of the foreground colour, returning to .04; use existing spacing/radius/foreground tokens, 104px total natural height before existing viewport clipping, no additional skeleton padding. Static .07 opacity for reduced motion and offscreen/startup placeholders. No stagger, shimmer or distinct loading widget. Existing §55 retry/state/decode rules remain in force; owner visual inspection does not establish the complete previous gate.

Owner also directed proceeding to the next milestone. M5a migrates the existing exported floating NotePreviewCard surface to the same SnapshotNoteBody and current Space context as collection cards. It requires the resolved source page id (null for unresolved) and cannot use alias/title as identity. Existing empty/unresolved "Empty note" presentation is retained; a failed non-empty resolved body shows the shared skeleton, never a failure message. Existing disabled path, optional header, 240px/4:5 floating shell, 6px outer and 4px canvas inset, headless spacing, cover visibility/focal point and fade remain. In raster mode the cover is separately rendered with the legacy 600:154 proportion, 20/600 gap and 6px approximate rounded corner; body uses the identical cached image without cover in its key. No new editor, renderer, cache, retry timer, permission or source owner; no domain/write/history/selection/navigation or source resolution change.

| Contract | Owner/delta | Required verification |
| --- | --- | --- |
| §55 no blank or message for nonempty loading | SnapshotNoteBody + stylesheet, four existing spans, token heights and group pulse | Existing visibility/decode/retry assertions retained; add exact count check; real WebKit visual motion and clipping pending. |
| §§31/35/52 shared body, independent shell | NotePreviewCard -> SnapshotNoteBody, existing context, resolved identity, optional cover and inset | Three new portable tests for exact demand id, cover, failed/decoded state, inertness and release; empty/unresolved; disabled path. No existing assertions removed. |
| Rules 4/7/8/11/13/14, frozen spec §12, workflow §7 | Feature presentation only, one service and existing runtime gate | No new native permissions, source/persistence or editor interaction. Actual native hover acceptance not reached. |

**M5 integration blocker:** current tree contains an exported NotePreviewCard but no active runtime mount for it. WikiLinkWidget and wikiLinkMouseHandlers handle existing link display and click/edit activation; no hover handler exists to migrate. The component-level seam is now prepared, not a shipped hover feature. Adding hover triggering/anchoring/dismissal is a separate interaction change, not inferred from this component's existence. Keep dormant rather than introduce speculative interaction or pretend the app has an active hover consumer. M5 overall remains incomplete until the real integration is established and verified; M6 retirement remains gated. Media/freshness and full native/packaged gates also remain open.

Source-reviewed candidate only. No execution environment for repo toolchain or macOS here. Verify in the isolated testing branch using the integrated gate (same flags as §55), including the newly added floating component tests. No main merge or release.

## 57. M5b — owner-approved live WikiLink hover trigger

Base `64270cbf28b7ca7c147123527a27f060eec9cc43`. Owner explicitly directed enabling hover and proceeding to the next milestone. Implement in the existing page-editor composition rather than modify CM6 mouse/selection extensions or add a per-widget editor or React root. WikiLinkWidget exposes a weak DOM identity for resolved note widgets; it does not change its existing event admission, DOM shape, click/modifier-click, editor state, source, or rendering semantics. MarkdownBody owns one passive hover surface; PageHost re-resolves the actual path/alias and checks the same page id, reads the existing effective note model and current cover, icon and title. No alias as cache identity; the snapshot consumer continues to borrow the one Space service.

Interaction choices (owner requested activation, exact timing not specified): 350ms mouse hover, one 240px 4:5 preview, title visible, 8px anchor gap, bottom placement with existing collision/position hook. Resolved note targets only, including empty notes (existing Empty note state); no popup for unresolved, ambiguous, folder or asset targets, no note creation on hover. Pointer-inert portal has no backdrop, tab stop, focus restoration or event suppression. Closes immediately on leaving the widget, pointer press, key, scroll, resize, window blur, widget removal or host navigation; changes inside the same widget do not restart its delay. Existing snapshot dev gate controls activation, so normal production and standalone renderer/reference surfaces are unaffected. Cover remains separate from raster and existing §55 retry policy applies to resolved nonempty bodies.

| Contract | Owner and delta | Verification |
| --- | --- | --- |
| §31 M5 shared preview, §55 retry | Existing SnapshotNoteBody/NotePreviewCard/context; host resolves page identity, no second scheduler | New portable DOM tests use real WikiLinkWidget and MarkdownBody, assert delay, alias identity, shared request, focus and click preservation, cancellation, child transitions, removed anchors, non-note targets and gate off. |
| Locked shared semantic interaction, editor/persistence boundary; rules 4/7/8/11/13/14 | Read-only weak widget identity and app composition; no changes to CM6 events, parsers, histories, source/persistence, native permissions, cache or normal editor behaviour | Focused script adds WikiLink and PageHost editor-sync regressions; actual WebKit focus, selection, pointer, positioning, scroll, edit, navigation and full gates still required. |

Candidate not executed here; no macOS or repo test runner. M5 is implemented for opt-in evaluation, not accepted. M6 retirement cannot remove the production fallback before shared renderer native/media/freshness/packaged acceptance; see §43 and §56. Do not promote or release. No main merge.

## 58. M6a — legacy retirement inventory and acceptance boundary

Base `ba30633c41ad082a1099d2477e8525b0b5322ebf`. Owner requested continuing to the next milestone. M6a source inventory performed, not production retirement. GitHub indexed code searches (default branch, not asserted exhaustive) for NotePageCanvas, renderMarkdownBlocks, renderRichMarkdownSpans, ScaledCanvas, extractPreviewBlocks, NotePreviewResolvers and rich-markdown, reconciled with current testing-tree files and the current SnapshotNoteBody/toNoteCardProps/NotePreviewCard call sites. Also added an integration regression through real AppLayout/PageHost/CodeMirror widget and existing effective source, with snapshot service only at the injected boundary. It checks alias vs source identity, demand, document/revision/selection/undo/focus preservation and navigation teardown. Previous editor-sync fixtures unchanged by default. This test is included in the focused gate and unexecuted here.

| Retirement candidate | Current dependency / gate |
| --- | --- |
| NotePageCanvas.tsx and rich-body/cover CSS | SnapshotNoteBody's explicit flag-disabled production path; remove only after production cutover approval. Split clipping/fade/headless inset into the retained snapshot presentation owner, preserving tests and geometry. |
| renderMarkdownBlocks / renderRichMarkdownSpans / extractPreviewBlocks | Legacy canvas rendering chain; renderer/list-settings and editor full-stack tests reference it. Migrate behavioural parity assertions to real editor/snapshot where relevant before removing only obsolete painter-specific tests. Never remove shared parser/selection/semantic resolver contracts. |
| ScaledCanvas / useHasBeenNearViewport | Existing legacy canvas plus architecture and lifecycle tests. Verify all branch-wide import edges and dynamic consumers before deletion. |
| NotePreviewResolvers / cover helpers | Retain cover URL resolution and any shared effective-source resolver contract; separate legacy-only type dependencies only after proving no remaining consumers. |
| Compact projection, inline labels, selectedBlockSpans, pageEmbedResolution, References and editor/table helpers | Shared or independent contracts, not blanket retirement candidates. Retain unless separately proven exclusive to retired painter. |
| Design token, typography, table header, bullet and rich CSS tests | Existing expectations cover cross-surface semantics. Review individually against approved raster target; no weakening or deleting active editor/settings assertions. |

Retirement sequencing: (1) verify §55–57 focused and full native/editor gates; (2) resolve media transport/freshness gaps and validate actual same-width pixel parity, cache invalidation, responsiveness, failure recovery and packaged macOS Intel/Apple Silicon behaviour; (3) obtain explicit production cutover approval; (4) migrate remaining dependencies and coverage, remove disabled legacy branch and only proven-unused owners; (5) run complete portable/native and package acceptance, verify branch-wide imports/bundle, update authoritative docs. Do not flip flag/remove painter simply to meet a roadmap count. The source inventory is a completed preparatory step only. M6 runtime retirement and M7 final acceptance are blocked by the same unverified requirements; no main merge/release.
