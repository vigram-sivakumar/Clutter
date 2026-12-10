# Image and PDF resource lifecycle audit

Status: source audit started 10 December 2026. Baseline `defcbedf9562d81e34a313b97e4ef934fd464755` (main). Isolated candidate: `testing/media-resource-lifecycle`. No regression, typecheck, build or native execution until integration to main; do not claim runtime verification.

## Objective and invariants

Retain Markdown as the only document source, CodeMirror as the selection/history owner, existing validated media mutation admission and shared resize lifetime. Audit actual async, resource and render owners before introducing new caching or optimisation. No independent persistence, speculative network request, or spot fix. Distinguish resource identity from a rendered occurrence and its DOM lifetime. Read-only and nested projections retain existing contracts.

## Phase ledger

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Image loading, recovery, caching and invalidation | Initial source inventory complete; remaining investigation |
| 2 | PDF loading, rendering and cancellation | Initial cache lifetime hardening implemented; remaining audit |
| 3 | Shared resource identity and invalidation | Pending |
| 4 | Widget reuse and projection invalidation | Pending |
| 5 | Memory, worker and DOM cleanup | Pending |
| 6 | Nested embeds and read-only boundaries | Pending |
| 7 | Cross-owner audit and integration | Pending |

## Initial ownership inventory

- Native Markdown images and resolved wiki image embeds share `ImageWidget`. The image/embed projection plugins resolve resources through injected getters, with viewport, parse, UI, document, mode and explicit refresh invalidation. The host owns actual resource lookup.
- Image listeners belong to mounted DOM via a WeakMap of AbortControllers, not transient WidgetType instances. Detached probe promotes the loaded element; exact-occurrence synchronous recovery handoff reuses it once. Presentation-only updates preserve pending probes and loaded DOM. Source/range/URL/containment checks protect asynchronous results. Abort removes listeners, not necessarily the browser fetch. Browser caching behaviour is not yet measured.
- Images do not have a Clutter-managed cross-occurrence cache. Do not assume multiple src assignments imply multiple HTTP requests. Previously implemented image loading/recovery fixes remain intact.
- PDF embeds share a URL-keyed PdfLoadingHandle cache per embed projection/editor lifetime; standalone PDF viewer has its own loading hook. PDF page/canvas render ownership and native cancellation require detailed next-phase tracing. Existing cache already shares pending loads, evicts failures, and destroys cached handles at editor teardown.
- Shared media resize gesture, presentation commit, semantic selection, and undo/redo are existing owners and outside redesign scope unless a verified interaction with resource lifecycle requires change.

## Initial confirmed ownership gap and correction

The PDF cache exposed get() after destroyAll(): clearing its map made a retired owner eligible to open a new loading handle, with no guaranteed subsequent teardown. This violates the declared single-editor lifetime, even though a production late caller has not yet been reproduced. Make retirement terminal, reject late acquisitions without opening a worker/document, keep destroyAll idempotent, retain normal active failure retry. Added tests for late same/new URL acquisition and pending rejection after retirement. No renderer, cache key, image network behaviour, Markdown or history changes.

## Remaining source investigations

1. Trace source/URL change vs same-URL content replacement, recovery retry triggers, resource refresh and browser caching; distinguish observed defects from potential issues. A generic presentation refresh rebuilds decorations but equal widgets may retain their DOM; investigate whether explicit resource invalidation is required rather than forcing every image to reload.
2. Trace PDF load task, page rendering and cancellation through PdfEmbedWidget, pdfDocumentCache, pdfWorker, pdfPageRenderer and usePdfDocument. Check stale result publication, cancellation ordering, same-URL cache invalidation, cache growth, canvas memory and nested view teardown.
3. Trace host resolver identity and local-file modification signals; define appropriate lifetime boundaries before proposing shared resource caches.
4. Review widget reuse, offscreen behaviour, rapid presentation changes, collapsed nested embeds and read-only ownership.
5. Add targeted tests for confirmed fixes; defer execution as requested. Record native WKWebView and performance measurements as acceptance gates, not accomplished results.

See [media widgets](media-widgets.md), [semantic selection lifecycle](semantic-selection-lifecycle.md), and [structural block boundaries](structural-block-boundaries.md).

## Phase 1 checkpoint — accepted resource observation identity

Traced the host resolver through PageHost, EffectivePageState, Vault, and the existing asset URL adapter. Vault already emits resource-changed when stat facts differ, and resource-observed when Sync reports possible byte changes with equal stat facts (ADR-038). EffectivePageState already forwards those notifications to presentation refresh. The actual editor resolvers return a stable path-derived URL, however, and ImageWidget equality has no content evidence; re-resolution can therefore retain a stale widget when a local file changes in place. PDF cache identity has the analogous URL-only limitation. No native reproduction or browser network/cache measurement has been performed.

Implemented the narrow prerequisite in the existing Vault observation owner: a session-local per-resource content revision, advanced on added, changed and observed events before listeners run, removed on deletion, never changed by ordinary editor/preferences refresh. Equal metadata without explicit content evidence remains a no-op; resource object identity and persisted metadata remain untouched. Initial resources use zero; pair it with resource identity. No new watcher, filesystem reads, persisted data or global media cache. Tests cover unchanged and equal-stat observations, isolation, publication order and remove/re-add. This is an evidence token, not a digest.

Next wire resource identity/revision through the existing image resolution, live callback validation, reuse and recovery handoff; then apply the same evidence to PDF cache ownership. Do not append URL query parameters to Tauri asset URLs or promise fresh decoded bytes without verifying the native protocol/cache contract. Remote HTTP caching remains browser-owned. Phase 1 remains in progress. No tests, builds or type checks executed.

## Phase 1 checkpoint — image consumer revision admission

Wired the shared host resourceContentKey helper (resource identity + Vault observation revision) through both local image resolver contracts, native Markdown and wiki image live-source checks, and ImageWidget equality, updateDOM, pending result and exact-occurrence recovery handoff. A same-URL resource observation now invalidates old widget/probe identity. Equal resource keys and ordinary presentation refresh continue to reuse DOM; external URLs and snapshot/isolated resolvers may omit the key. Never rewrite the source URL or copy URL. Added host resolver and mounted image tests for same-URL observation, rejected stale results, recovery and wiki embed reuse. No tests executed.

Important limitation: reinitiating an image load with the same transport URL does not prove fresh bytes in WKWebView. A resource key proves observation identity only, not network/cache freshness. Do not append a query to native asset URLs or assume cross-session cache behaviour without verifying the native protocol. No new browser cache or native filesystem access was introduced. Phase 1 source admission implemented; native freshness and resource transport still need investigation.

### Handover — resume here

- Repository: vigram-sivakumar/Clutter. Work exclusively on testing/media-resource-lifecycle (based on main defcbed). Resolve current branch HEAD before edits. Do not merge or execute regression, typecheck or build until owner explicitly requests merge to main. Keep commits isolated and use non-force ref updates.
- Completed: terminal PDF cache lifetime (959a43c), per-resource Vault observation revision (ea1b247), image consumer revision admission (this checkpoint). Keep prior image recovery, resize, selection/history architecture intact.
- Next: inspect PdfEmbedWidget loading/render callbacks, pdfDocumentCache and pdfWorker ownership; wire the same resource observation identity into PDF cache acquisition and stale-result admission. Design eviction/active lease policy before destroying live documents. Trace Tauri asset protocol cache semantics before promising same-path fresh decoded bytes for either media kind.
- Then: widget reuse/invalidation, offscreen/canvas/worker cleanup and nested/read-only boundaries; finish cross-owner audit and native acceptance checklist. Update this document after each checkpoint with confirmed findings, code changes, evidence, limitations and next step. No speculative caching or spot fixes.

## Phase 2 checkpoint — PDF generation leases and live acquisition admission

Traced the existing per-editor PDF document cache, PdfEmbedWidget, pdfWorker and shared page renderer. The URL-only cache retained old handles for the full editor lifetime and could reuse an obsolete document after an accepted same-path resource observation. PdfEmbedWidget guarded async callbacks by destruction only and used construction-time source range/UI when load failed, despite presentation-only DOM reuse. getPage rejection is also currently unhandled; page-render ownership and broken-state recovery are distinct next checkpoints.

The existing PDF cache now acquires a per-widget lease keyed by URL + resource observation key. The latest generation stays reusable across reveal/hide and viewport rebuilds. When a new generation is acquired for the same URL, the previous generation retires: an idle generation is destroyed immediately, an active generation after its final lease releases. Failure evicts unusable handles; editor teardown destroys all generations exactly once. Widget render teardown precedes lease release. No new global cache or URL rewrite. This does not yet bound the number of distinct idle URLs retained by a long-lived editor.

The host PDF resolver uses the existing shared resourceContentKey. Widget equality and updateDOM require equal resource identity; load success, load failure and page publication re-resolve the live occurrence and compare URL, ID, observation key and current source end before publication. Failure reads current UI rather than captured construction-time values. Existing rendering, pagination, resize and source/history owners retained. Added cache lease/retirement and resolver/production-wiring tests; none executed. Standalone viewer resource generation refresh remains outside this checkpoint.

### Latest handover — resume here (supersedes previous next-step note)

Branch testing/media-resource-lifecycle, baseline main defcbed, preceding image checkpoint 4fec7e4. Resolve branch HEAD before edits. Phase 1 source admission implemented; Phase 2 PDF identity/cache leases and callback admission implemented, ongoing. Phase 3 shared observation identity in use by image and PDF embeds. Native same-URL byte freshness remains unverified. Next inspect PDF broken-state recovery (a resolved broken widget does not currently retry) and page getPage rejection, stale render/cancellation ordering and resize during pending page work. Then consider idle distinct-URL eviction with explicit active ownership and review standalone reader, asset transport, nested/read-only boundaries. Preserve all existing ownership contracts. Update this document with each checkpoint. No regression, build or typecheck until merge to main; no merge without user request.

## Phase 2B checkpoint — broken PDF recovery and page publication

A resolved broken PDF previously had no recovery path: the broken card never acquired a document, so changing the same resource could not clear its persisted-in-editor broken flag. Add one recovery acquisition per resolved broken DOM lifetime using the existing generation lease; a failed recovery stays broken without a transaction/retry loop, a successful recovery clears only the live occurrence's broken state and the replacement working widget reuses the cached document. Missing references have no URL and initiate no load. A failed working load may make one immediate invisible recovery attempt, matching the image pattern. Equal revision refresh does not retry indefinitely. Common live admission checks DOM containment, current range, URL, resource ID and resource key for working and recovery callbacks. Edit-source toggle reads the current UI field.

PDF embed getPage rejection previously escaped an unhandled promise; keep current page failure local to the preview with a generic status and pagination, ignore stale rejection and permit navigation/fit retry. Do not mark the whole document broken (that would cause a successful document recovery to loop on a bad page). During a resize gesture retire pending page publication and suppress new page requests; end settles via the existing fit hook. Existing visible canvas can continue painting during the gesture; no new canvas is published mid-drag. Added mounted cases for recovery on revision change with cached handoff and stale/current page rejection. Source reviewed only; no tests executed. Native pointer/layout behaviour and actual PDF.js cancellation remain unverified.

### Handover — current next steps

Branch testing/media-resource-lifecycle; base main defcbed; previous PDF generation lease checkpoint ab014b4. Resolve HEAD before editing. Phase 2B embed document recovery and page admission implemented. Next audit shared pdfPageRendererImpl (synchronous setup failures escape its async IIFE, render/text errors swallowed) and standalone PdfPageCanvas getPage failure/cancellation. Design coherent render outcome and ownership before changing public behaviour. Then bound idle distinct URL cache entries, review teardown/canvas memory and host/native transport freshness; nested/read-only and final integration gates follow. Continue updating this document, no regression/build/typecheck until main merge, main unchanged until explicit instruction.

## Phase 2C checkpoint — shared render failure admission and reader page lifecycle

Source audit: the shared PDF renderer's async setup could reject without a handler; canvas and text failures were silently conflated with cancellation, and standalone reader page and initial fit geometry requests lacked rejection handling. Introduced one optional shared render-failure observer distinguishing canvas/setup/module failures from text-layer failures, suppressing intentional cancellation. Preserve painted canvas on text failure; discard incomplete text overlay. Canvas readiness remains the existing pdfPainted marker (snapshot transport unchanged). Idempotent render cancellation. Inline embeds publish page-local failure through the same request/live-occurrence guard as getPage errors, preserving navigation. Standalone pages own their handle per effect and show a page-local failure, recover on a subsequent request. Initial viewer geometry failure now exits the loading status. Added focused renderer and reader cases; execution deferred.

Scope limits: no canvas pixel-budget changes or new global cache. Native PDF.js cancellation, page-size/reader layout and text selection not verified. Standalone reader same-path resource revision and stale fit geometry during document switching still need source review. Next bound idle distinct-URL PDF cache residency and verify release/eviction/teardown order, then audit native asset URL transport freshness, widget reuse and nested/read-only ownership. Branch testing/media-resource-lifecycle based on main defcbed; previous checkpoint 338e6d6. Resolve HEAD before edits. No regression, build or typecheck until merge to main; no merge without explicit request. Keep this document current.

## Phase 5A checkpoint — bounded idle PDF documents

The lease cache previously retained every distinct URL ever acquired by an editor, including pending loads and no-longer-mounted documents. Retain at most four idle current-generation documents per editor (chosen conservative starting policy, configurable in cache construction, not a measured optimum). Use least-recently-released order: the final lease release adds a warm entry; reacquisition removes it from the idle set; exceeding the budget disposes the oldest idle entry. Active leases are never eviction candidates. Retired generations are disposed after their final release; failed entries leave every index; terminal teardown still destroys all owned handles exactly once. No timers, global cache, change to Markdown or resource transport. This is a document-count budget, not a byte budget or app-wide memory limit; multiple nested editor views have independent caches. Idle pending loads count toward the same limit. Added deterministic cases for LRU order, active leases, zero budget, failed idle loads and invalid configuration.

Widget teardown removes its DOM-owned teardown closure and guarantees observer disconnection, lease release and resize cancellation through finally blocks even if another cleanup throws. Normal replacement cancels page render before release. Whole-editor teardown ordering relative to CM6 widget destruction and actual native cancellation/worker memory are still unverified; terminal cache destruction remains the final owner safety net. Explicit backing-store disposal and standalone reader virtualization are separate investigations, not included or claimed complete.

### Latest handover — resume here

Repository vigram-sivakumar/Clutter; branch testing/media-resource-lifecycle; base main defcbed; previous checkpoint 0384c67. Resolve current branch HEAD before edits. Completed source checkpoints: image resource admission, PDF generation leases, recovery/page admission, shared renderer failure handling and per-editor idle cache budget. Next trace native asset transport (Tauri convertFileSrc/asset protocol, PDF.js fetch and WKWebView caching), same-path byte freshness and standalone reader resource revision. Then widget reuse and nested/read-only lifetime, remaining canvas/worker cleanup and final audit. Do not introduce a transport rewrite without verifying native contract; do not claim measured memory savings or fresh bytes without native acceptance. Continue updating this document; no regression, typecheck or build until explicitly merged to main. Main unchanged until owner requests merge.

## Phase 5B checkpoint — standalone PDF observation and native transport trace

Traced the application transport: LocalCoverImageUrlResolver delegates to Tauri convertFileSrc; BrowserCoverImageUrlResolver returns the path unchanged; Application exposes the existing adapter for both media kinds; asset scope is registered through allow_vault_asset_scope and CSP already permits the existing asset schemes. Cargo.lock pins Tauri 2.11.5 and Wry 0.55.1. Public upstream Tauri asset handler source (https://docs.rs/tauri/latest/src/tauri/protocol/asset.rs.html) resolves request URI path, validates filesystem scope, opens the file. This suggests a separate query could distinguish requests without modifying path resolution, but the exact pinned source URL could not be retrieved and WKWebView custom-scheme cache behaviour has not been tested. Do not equate a new generation with verified fresh bytes. No change to native URL, scope, CSP, PDF range transport or persisted resource reference in this checkpoint.

Confirmed standalone PDF overlay retained opening-time VaultResource and the same URL reader could persist across generation changes. Store only the opening resource ID; re-resolve current resource and observation key on the existing Vault render path; retire opening intent if the resource disappears, and do not expand its original action grant (also disable mutation actions if resource becomes archived). PdfOverlay keys the reader by identity, URL and generation, restarting its existing document/geometry/zoom lifetime on an accepted change without a new owner or reloading on unrelated UI renders. Added source projection and overlay remount tests. This deliberately resets reader page/zoom on generation or path change, pending product acceptance. No regression, build or typecheck executed.

### Latest handover — resume here

Branch testing/media-resource-lifecycle, base main defcbed; preceding idle-budget checkpoint 8137a72. Resolve current HEAD before edits. Standalone PDF source identity implemented; image overlay still uses opening-time payload and requires the same live identity review with archived/read-only and cover-action semantics preserved. Next verify exact pinned Tauri asset transport and design a bounded native acceptance probe for same-path image/PDF byte freshness, including special-character paths and PDF range requests. No speculative query rewriting. Then continue widget reuse/invalidation, nested/read-only ownership, canvas/worker cleanup, final integration audit. No regression, typecheck, build or main merge until explicitly requested. Update handover after each checkpoint.

## Phase 5B continuation — standalone image identity and view-only authority

Local image overlays now derive the current path and resource observation key from Vault on existing notifications, preserve caption, and remount only the image element when its transport or observation identity changes. Missing resource closes the overlay; remote references stay untouched. Cover actions receive the current local reference rather than the path captured at opening. Viewing identity is distinct from action authority: read-only and archived-note image clicks retain resource identity while suppressing all menus; explicit Archive entry retains its archive menu only while actually archived. PDF read-only source previously used archived:true to mean no actions, which could expose archive delete affordances. Separate viewOnly from actual archive status, and gate archive permissions accordingly. Added projection cases for path/identity changes, remote, missing and permission separation. Source-level only; native URL byte freshness remains unresolved. No security scope or URL rewriting.

### Latest handover
Branch testing/media-resource-lifecycle, base main defcbed; previous checkpoint a6a8807. Resolve HEAD before edits. Standalone image/PDF observation identity source wiring complete. Next audit exact pinned Tauri asset protocol and define native same-path freshness acceptance (image, PDF full/range, path encoding); then nested editor refresh/reuse, canvas/worker cleanup, read-only controls and final cross-owner review. Verify source contracts and tests before merge; no regression, build or typecheck until main merge. Main unchanged until explicit request.
