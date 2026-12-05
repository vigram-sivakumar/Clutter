# Collection card document preview — investigation and continuation ledger

**Date:** 2026-12-05  
**Status:** Active investigation; no production migration approved or implemented.  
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
