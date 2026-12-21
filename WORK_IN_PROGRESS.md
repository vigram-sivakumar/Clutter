# Retained page covers across Top/Right placement

Objective: implement the same approved retained-cover architecture on Markdown main,
without merging Structured or changing main's persisted cover layout, credit, source,
position, asset, admission or Gate semantics. Dedicated branch
`testing/retained-cover-presentation` from main `358788ac3`; original main is untouched.

Source discovery (baseline): `PageHost` supplies note/daily-note/folder cover metadata
and routes layout changes to the respective existing `updateMetadata` facade;
`Page` renders one JSX description but alternately mounts it in the content scrollport
or beside the document. The resource key cannot preserve React state across those
parents. `PageCover` owns loaded image presentation through `useDisplayImage` and
shared quality retention; the session registry is a URL/width hint, not bytes. ADR-054
owns source/credit and cover admission. Frozen spec §12, architecture rules 1, 5–7, 12
and workflow §7: UI presentation only, no duplicate writer/reader/service. No need
for a new ADR altering a binding contract.

Alternatives: cache/preload or two covers duplicate responsibility and do not preserve
the mounted image. CSS-only reordering cannot place the same box inside the single
scrollport and outside it without altering page/topbar/scroll contracts. Use one stable
React portal host in Page and two layout slots, each real geometry box when occupied.
Unlike moving an animated box, separate slots make Top/Right a layout change rather
than animating a previous slot's visibility: inactive slot is `display:none`, and the
active slot owns existing flex/overlap/collapse rules. This also preserves the direct
content-box observation of `usePageScrollClearance`. Slots keyed by resource to avoid
Hide/Show animations during navigation. Existing PageCover retains image, credit,
controls, retry and candidate state; side width measurement listens to its actual slot.
No new abstraction/dependency/persistence; no alternative render path. React 18 public
createPortal/DOM insertion; no newer browser API required. Self-review, not independent.

| Impact | Preserve/check |
| --- | --- |
| Note/daily/folder Page | Same cover and decoded image, one occupied slot, top scroll/header/banner ordering, right outside scroll; no extra scrollport |
| Geometry/visibility | Existing height, padding, overlap, side flex transition, fixed image width, failed/hidden collapse; instant switch and resource navigation, responsive suppression |
| Image lifecycle | Existing canonical source, credit, initial/quality policy; retain loaded and pending nodes, error/retry, source/resource replacement, remove; no duplicate image/source |
| Interaction | Existing Position menu rows and exact callback, separate crop axes, cancel, overlay return focus, drag strip, download/copy/change; do not change data |
| Persistence | Existing page/folder metadata update paths and admission/ADR-054 only; no changed write/concurrency surface |

Phase: approved; establish failing component regression, implement, review and run
focused portable coverage/type checks. Native WebKit layout/paint and exact final
full gate required before promotion. No push/merge without owner acceptance.

Implementation checkpoint (21 December 2026): Page owns a stable portal host and
resource-keyed Top/Right geometry slots. PageCover retains its actual image and
quality candidate; its existing visibility width guard observes the real slot's
transition events. Explicit layout changes cancel transient positioning/menu state.
Existing metadata facades and image policy are untouched. ADR-054 documents this
presentation clarification. Self-review completed against the actual source diff,
CSS consumers and scroll geometry owner; no independent review was performed.

Executed evidence:
- Baseline regression failed as expected: Top/Right remounted the loaded aside/image.
- `npm run test:run -- src/app/layouts/page src/components/tauri-drag-strip src/shared/thumbnail src/shared/image`:
  148 files, 2,767 tests passed (97.50s). This preceded the final two added regressions.
- `npm run test:run -- src/app/layouts/page/Page.test.tsx src/app/layouts/page/Page.coverLoadFailureControls.test.tsx --maxWorkers=2`:
  2 files, 85 tests passed (3.58s), including decoded/pending Unsplash retention,
  failed-cover Retry, separate crop axes, resource/source reset and removal.
- App `tsc --noEmit` passed; `git diff --check` passed.
- npm warned about the existing http-proxy environment config.

Status: isolated implementation candidate, not accepted or merged. Remaining before
promotion: full portable/native/advisory gates on the clean committed candidate,
real WebKit paint and interaction verification, and owner acceptance. Native checks:
loaded cover Top↔Right without blank frames; Right Hide/Show (also interrupted and
reduced motion); responsive suppression; Top scroll, banner and emoji overlap;
quality upgrade during movement; failed source and Retry; resource navigation;
reposition/cancel/save and overlay focus. No push or merge performed.
