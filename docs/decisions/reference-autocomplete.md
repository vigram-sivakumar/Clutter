# Reference autocomplete — shared discovery and grouped presentation

**Decision:** Accepted by owner on 1 December 2026 for WikiLink and Embed autocomplete. Corrected runtime candidate has passed the owner-reported local automated regression and manual acceptance; promotion to main is subject to the separate owner approval in implementation workflow §7.

## Context and scope

The baseline is `3ef2cd07f2730c20a011f6acbe22ded96adb01f1` (main). The owner reported 18,413 passing tests across 976 files at `166c67ac6a2c973042db57855a1e93740aba3568`; the subsequent two commits are documentation-only. The documentation migration's verification record remains the baseline evidence, not a new regression or native run.

Previously the providers selected and matched targets differently, bare Embed offered only media including managed attachments, and the same CM6 row renderer had separate asset sizing and configurable grouped/flat layouts. The owner approved permanent category grouping after reviewing an example of category-grouped search, then explicitly approved one shared UI and standard icon slot for images.

## Decision

- One reference discovery pipeline for eligible durable notes, Daily Notes, templates and local resources, reusing the existing title/alias relevance ranking, date search text, qualified path matching, resource membership and effective display-label helpers. WikiLink additionally offers linkable folders and the existing no-match Create action. Embed excludes folders and Create. Alias matching is available in both; only WikiLink inserts the alias as display text.
- Both empty and typed queries always use the same categories in fixed order: Notes, Daily notes, Folders (WikiLink only), Assets. Templates remain Notes; images and PDFs share Assets. No header for an absent category; the Create action remains standalone. Within each category preserve relevance for typed queries and recent-first ordering for pages and assets on empty queries. Reserved folders retain their current order and other folders use natural path order. Retain the shared five-results-per-section cap and existing expansion interaction. Do not reorder categories dynamically.
- Managed Attachments storage is excluded from empty-query recommendations for both triggers, but eligible attachments remain discoverable when searching, including qualified paths. Other eligible local resources retain discovery; this is not a change to the Assets library or catalog membership (ADR-079). Preserve managed attachment breadcrumb suppression except where the existing breadcrumb helper needs disambiguation.
- Use the existing one CM6 completion instance, shared row renderer and fixed section definitions. All resource types use the existing icon slot and row metrics. Image previews occupy the same 16px drawing bounds as the existing SVG icons, with the normal image icon on load failure. PDF uses the existing PDF icon, without first-page rendering. This does not affect PDF previews elsewhere. Keep extension-free asset labels and canonical extension-included targets. Show existing breadcrumbs for typed queries and duplicate titles on the empty list; unique empty-query rows remain compact. Display names do not replace durable lookup identities.
- Preserve the original editor decision log's locked acceptance contract: insertion is not navigation. Keep distinct source parsing/serialization and acceptance, existing link alias and Create behavior, heading completion, selection and focus, native editing, table transport and block-embed exclusion, and root Markdown/CM6 history ownership. No new syntax, storage, index, preference, service, or write path.

## Alternatives rejected

Trigger-specific grouping or thumbnails would retain the inconsistent presentation and duplicate policy. Flattening search results would remove the stable categories the owner requested. Suppressing attachments entirely would remove intentional reuse. Adding a new autocomplete framework would duplicate existing CM6 ownership.

## Implementation and verification

Post-migration UI/Features scope (frozen specification §12). Rules 5–8, 10, 13 and 14 apply: reuse canonical membership/paths and the existing injected boundary, no domain mutation or parallel state, preserve the effective display-name contract and the mandatory verification gate. Existing application facade and persistence APIs are unchanged. The shared discovery function replaces the duplicated implementation in the WikiLink and Embed suggestion providers; their existing injection signatures remain. The row mapping, section policy and icon slot converge; obsolete mixed grouping and popup-only PDF thumbnail code are retired. Tag/date/heading completion, other pickers, library/media storage and resolution remain outside scope.

Regression coverage includes provider parity, alias discovery, attachment filtering/search, category/section parity, per-section expansion, duplicate names and thumbnail fallback. Previous tests asserting intentionally superseded empty/flat/media-first behavior are migrated, not used to justify changing insertion or interaction contracts.

Initial candidate verification status (historical): static source and diff review only in the remote session. Type checking, production build, architecture policy checks, targeted and full app regression, and actual native Tauri/WebKit interaction/layout are **not run**. The isolated `testing/unified-reference-autocomplete` candidate is not accepted, not merged and not released. Review exact revision and run all applicable checks before promotion under [implementation workflow §7](../engineering/implementation-workflow.md#7-mandatory-architecture-and-regression-gate-all-contributors-and-ai-agents).

## Candidate regression correction — 1 December 2026

Owner-supplied regression output for the preceding candidate `0a7405ab61b2d3e0a57f2cf6e4e95a30ad2c1e3c`: 18,410 passed / 18,412 total, 974 passed / 976 files, 226.86 seconds. The two failing tests were the qualified Embed path query (incorrectly admitted `My Project Notes` for `Projects/`) and the asset row breadcrumb assertion (expected `Assets` rather than the fixture's actual `Images` folder). Owner reports manual testing appears to have passed; this is tentative evidence for the earlier candidate only. The excerpt does not show build/policy output or the terminal revision/clean-tree check; no independent claim of those checks is made.

Root cause: the shared discovery provider allowed the general fuzzy title/alias scorer to determine eligibility even for slash-qualified queries. Restore the pre-consolidation Embed literal relative-path substring admission rule in the shared owner, using the existing search fold for case/diacritic handling; rank only those admitted candidates, retain literal matches the ranker cannot score, and do not use aliases for qualified path matching. No change to ordinary name/alias matching, stored paths, folder resolution, editor serialization or insertion. The breadcrumb test now independently asserts `Assets` category and `Images` parent. Coverage exercises both providers, case variants, nested and partial paths, alias/fuzzy false positives and WikiLink Create fallback. No new facade, service, storage, write path, or concurrency surface. Existing editor and architecture contracts remain unchanged. At this correction checkpoint the new build, architecture checks, full regression and applicable native smoke checks were outstanding; none were executed remotely. See the subsequent acceptance record below.

## Corrected candidate acceptance — 1 December 2026

Runtime revision: `ab98817ec24187b93db2405eb03ebaa6b042d343` on `testing/unified-reference-autocomplete`. The owner supplied the final local regression transcript showing **18,413 / 18,413 tests passing, 976 / 976 files passing, 243.20 seconds, zero test failures**, followed by the exact runtime SHA and a terminal prompt with no short-status entries. The shared qualified-path regression is included (26 tests passed in `wikiLinkSuggestions.nonPage.test.ts`). Both preceding failures are resolved. Logged stderr from intentional failure-path tests did not fail the suite.

The verification command supplied to the owner was the following success-chained sequence:

```bash
git pull --ff-only &&
npm run build --workspace=apps/app &&
node apps/app/scripts/audit-architecture.mjs --check-core-ui --check-native-owners --check-cycles --check-source-owners > /tmp/clutter-architecture-audit.jsonl &&
node --test apps/app/scripts/audit-architecture-policy.test.mjs apps/app/scripts/audit-architecture-resolution.test.mjs &&
npm run test:run &&
git diff --check &&
git rev-parse HEAD &&
git status --short
```

The supplied transcript is the tail of the run, not the full build or architecture audit output. The final SHA/clean status are consistent with successful completion of the supplied chained commands; build and architecture-policy success is inferred from that sequence, not independently observed or rerun remotely. The owner subsequently explicitly confirmed manual testing passed, in response to the requested final check of the corrected folder-qualified search in both popups. Manual acceptance is owner-reported, not a remote native execution; individual native test steps were not separately logged.

The correction is ready for separate promotion approval under implementation workflow §7. No runtime changes are made by this acceptance record. Before promotion, verify that the acceptance commit differs from the tested revision only in documentation and that the main ref can be fast-forwarded. Do not publish a release.
