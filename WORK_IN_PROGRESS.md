# Repository folder organisation — temporary handover

**Date:** 2026-12-16 (Asia/Kolkata)  
**Branch:** `testing/repository-structure`  
**Base:** `45a202bef8f23fd35a6a756aba8610c3d6c204c7` (main; owner previously directed regression from main; no new acceptance evidence for that base in this task).  
**Candidate:** commit containing this ledger; source tree before adding ledger `182798fd8767a076f5a3dcbe01449ea9c50a4e88`. Source-reviewed isolated candidate, **not verified or accepted**.

## Authorised goal and decisions

The owner reviewed the repository folder recommendations and instructed us to proceed with structuring. Keep `apps/app/src/features/markdown/editor/codemirror/` where it is. Preserve the existing monorepo/layer split and every runtime owner. No behaviour, grammar, transaction, navigation, native, persistence, feature or file-basename changes are authorised in this batch.

- Adopt lower-case/kebab-case for internal source directories; keep user-visible content, tool-defined paths and the golden snapshot fixture convention. Migrate the 13 mixed-case internal paths.
- Move the shared tag collection deletion command and test into `features/tags/commands/` (page/sidebar still call it; TagOperations remains the domain owner).
- Move actual Notes action orchestrators, action factories and corresponding tests to `features/notes/commands/`; leave data helpers in `helpers/`.
- Organise page-specific resolvers, suggestions and properties under their existing composition owner. Retain PageHost and the existing layout subfolders.
- Group existing shared preferences, clipboard, downloads, native interactions and the existing time subtree by responsibility. No new store or bridge.
- Under the existing CodeMirror folder, group the former `table-engine/` as `table/engine/` and the former `table/` widget/root-integration files as `table/integration/`. No merger, second parser, change to root transactions/history/selection or table controller.
- Migrate exact architecture guard paths (atomic, native export, table paste), path-sensitive checks and live document crosswalks. Preserve historical archive, dated evidence/ledgers and their original paths. No generated/native contracts or distribution assets moved. File-name recommendations are separate, not applied.

## Checkpoint and impact matrix

| Binding contract | Owner / affected consumers | Preserve and proof | Evidence / outstanding |
|---|---|---|---|
| AGENTS.md; implementation workflow §7; naming; architecture rules | All moved modules, their imports, tests and scripts | Existing owners and dependency targets remain identical. No compatibility re-exports, duplicated implementations, new state or dependencies. | Complete Git tree/SHA/mode and static path review below; compiler, architecture and portable gate pending. |
| Frozen specification; ADR-063; durability and platform crosswalks | Atomic writer stack, parsed-note cache, existing native export bridge | Sole Vault write path, exact native command owner guards and export tickets unchanged. Preserve old and new forbidden path checks; migrate tests/shell path checks together. | Exact owner/test source reviewed; native and portable verification pending. |
| Editor structure/integrity, ADR-034, table contract | Existing CodeMirror block, selection, media and table modules | Same model/controller, widget and projection, clipboard owner, history/source and focus contracts; same test inventory and expectations (path-only changes, with scope guards covering both old and new folder spellings). | All moved sources and local resolved dependency targets checked; real editor and native final regression pending. |
| Naming §6, UI composition, canonical feature operations | Tags command, Notes commands, PageHost, shared utilities | Feature commands call the same injected existing facades; no change to UI copy or interaction/operation order. Preserve existing deletion/undo and property/resolver/suggestion tests. | Source/diff review, unchanged module graph targets; full integration tests pending. |

## Verified source evidence

- Original non-truncated tree: 3,254 tracked files, 338 directories. 2,921 applicable text source/config/test/current-doc files fetched at the pinned SHA; each calculated Git blob hash matched. Excluded binary/static assets, shipped content, generated permissions and archive evidence from source scanning.
- 434 file paths relocated, all basenames and modes retained; 556 files have changed contents (130 also relocated; 860 distinct original files affected). Changes consist of source-path references, path-sensitive test/guard updates and current naming/crosswalk documentation. No source owner removed or duplicated.
- Independent static reference check within the implementing session resolved 11,842 local import-like references in the original and candidate; all resolved targets match the old-to-new map, including 1,313 rewritten references. Remaining 30 unmatched original/candidate import-like strings are unchanged in count (includes synthetic test assertions, comments and workdir-relative script/dir literals); this check is not a compiler. All resolved current-doc relative file links retained targets. No case-insensitive path collisions; fixture `__golden__/` retained.
- Recursive candidate Git tree compared against every expected original or transformed blob SHA and file mode, with zero discrepancies, zero lost/extra project files, and 3,254 project files across 348 directories before adding this ledger. 1,068 .test.ts/.test.tsx/.test.mjs/.test.rs-named paths retained; this is not a test case pass count.
- Self-review: examined all affected content diffs and explicit non-import/FS/substring/regex path checks. Native export, atomic writer and table paste guards preserved, not disabled; no product logic or CSS declarations changed. No independent external reviewer or actual test/compile run; GitHub connector provides text and Git objects, not a complete runnable checkout with dependencies.

## Remaining work / gate

No additional structural change or root README/file-name migration is in this checkpoint. Review the complete candidate separately before acceptance, remove this temporary ledger in a normal commit once all outstanding implementation/review items are resolved, and execute the manual full final gate on the exact clean final candidate under AGENTS.md and rulebook §7. Start with `npm run verify:portable`, `npm run verify:native` on macOS where applicable; include dependency/advisory and required real-app table/editor/native interaction evidence; correct failures without weakening coverage. Do not infer test success from static path review, previous regression evidence or candidate publication. Do not merge/promote/release without explicit owner approval and required evidence; fast-forward only.
