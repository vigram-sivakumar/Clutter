# Search and result activation

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

## Ownership and current scope

[ADR-061](../adr/061-search-is-a-read-only-in-memory-scan-in-the-application-layer.md) establishes SearchService as a read-only Application projection, no write path, persistent index or database. [ADR-081](../adr/081-coherent-committed-page-reads.md) requires coherent committed snapshots and actual positional provenance.

[SearchService.ts](../../apps/app/src/core/application/search/SearchService.ts) implements startSearch(rawQuery,wanted=50,now?), search(rawQuery,limit=50), recent(limit=24), startWarmup(now?). A blank query has no job. SearchJob owns step(budgetMs), results, isComplete, hasMore, loadMore(count=50); mapped hits retain exact ranked candidate identity. Warmup is optional disposable preparation.

Current candidate kinds: note (including Daily Note), template, asset, folder. Saved notes must be visible and not effectively archived; managed Inbox is excluded by visibility. Eligible open drafts participate; recent excludes an untouched blank draft. Folder search requires visible ancestry under a Workspace root, excluding system/Assets hierarchies. Assets use visible resource facts; folder/asset candidates are name-only, no synthetic body or page type. Recent is pages plus worthwhile drafts, sorted by file last-edit/creation time and existing tie-breaks, not an independent recent-history store.

## Ranking and evidence

[matchPage.ts](../../apps/app/src/core/application/search/matchPage.ts) combines field baseline, match quality, proximity and small recency weight. Current source baselines: title 600, close title 580, alias 500, close alias 480, tag 400, heading/body phrase 330, near body 320, spread body 250, mixed 230. Recency maximum 5, 30-day half-life; repetition does not create a frequency boost. Queries shorter than three non-space characters search titles only; at most eight distinct tokens; short words use word-start rules; up to three snippets. Typo matching is restricted to title/alias with same first letter and all query words accounted for. Current allowedEdits: fewer than 3 letters = 0; 3–5 = 1; more than 5 = 2. Partial longer-word fuzzy matching starts at 5 letters. This differs from ADR-061's original one-edit-only policy, tag ordering and narrower scope.

**Reconciliation required:** the current source and tests establish actual behavior, but the historical [global search implementation commit 1778d6d7](https://github.com/vigram-sivakumar/Clutter/commit/1778d6d7281514a04037cc4b625459e7b01a26b6) (verified ancestor of pinned main) establishes broader scope implementation, but this pass has not located the complete accepted amendment provenance for two-edit long words, elevated tag relevance, or template/folder/asset search. Do not silently mark the original ADR superseded in those respects or change runtime to make it conform. Locate later approved decisions and acceptance before authoritative cutover. [rankPages.ts](../../apps/app/src/core/application/search/rankPages.ts) and [visibleText.ts](../../apps/app/src/core/application/search/visibleText.ts) govern exact ranking/visible-source mapping; no blanket string-only parser replacement.

## Overlay and source reveal

[SearchOverlay.tsx](../../apps/app/src/features/search/SearchOverlay.tsx) is mounted only while open, remembers query through the existing owner during the Space lifetime, focuses/selects input and returns focus through the supplied reference. Current debounce 120 ms; ranking slices target 8 ms, not a guaranteed latency bound. Query or EffectivePageState revision changes replace the old job. Track the answered query/revision so stale results cannot be used as current. Show more resumes the same job; the per-result moreMatches badge is additional matching lines, not a result-count pagination control.

SearchResult carries id, kind, page type or asset kind, display title and highlights, folder path, icon, matchedBy/closeMatch, alias/tag details, snippets/moreMatches, optional BodySnapshot (required for note/draft producer, absent for assets/folders). Result mapping refuses changed page/source/name/type/parent/tag facts rather than combining old ranking and new snippets. A source reveal uses originating snapshot and coordinate-space policy; PageHost validates the actual editor text and range. No stale range replay. The launcher is before Create under the later 28 November ADR-061 amendment; Search is not a persistent sidebar tab.

Located [SearchService tests](../../apps/app/src/core/application/search/SearchService.test.ts) and [overlay tests](../../apps/app/src/features/search/SearchOverlay.test.tsx). Existing benchmark and acceptance records remain historical evidence. No fresh test or performance run.
