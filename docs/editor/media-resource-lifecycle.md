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
