# Work in progress — Agent governance consolidation and evaluation

Updated: 2026-12-10 (IST).
Task branch: `testing/agent-handover-governance`.
Reviewed governance revision: `521306840f1c141cf03dea86d16699c8840dd215`. Actual Git HEAD is authoritative; this ledger is a documentation-only checkpoint.
Starting main baseline: `e7f663ed50a7fb07f55b7671425293a4a978f92c`.
Status: planned evaluations complete. Owner authorised documentation-only governance promotion on 2026-12-10, with no regression tests. Runtime changes, Markdown architecture promotion and release are outside scope. This final handover is retained in Git history before temporary file removal.

## Objective and approved scope

Improve independent engineering judgement across Clutter rather than accumulate feature-specific rules. Agents should question requirements, discover actual implementations, prove reuse and limitations, compare viable alternatives, actively challenge their own proposals, choose the simplest complete architecture, and support conclusions with evidence. Preserve accepted contracts, architectural boundaries, regression coverage, manual final verification and owner-approved fast-forward promotion. Keep one authoritative home for each instruction. Chat prompts should route to the existing instructions instead of duplicating them.

Read [AGENTS.md](AGENTS.md), [implementation workflow](docs/engineering/implementation-workflow.md), [architecture rules](ARCHITECTURE_RULES.md), [compliance](docs/engineering/architecture-compliance.md) and applicable domain contracts. Use [new chat and continuation prompts](docs/engineering/agent-prompts.md) when resuming. This ledger contains leads and progress, not new architectural contracts or acceptance evidence for runtime features.

## Completed governance checkpoints

| Revision | Work |
| --- | --- |
| `5d3fef9` | Source-discovery and reuse gate; trace real owners, preconditions, entrypoints, consumers and evidence. |
| `6c51e8c` | Temporary branch-local handover ledger and cleanup lifecycle. |
| `51ef6ed` | Reusable new-chat and resume prompts, linked from documentation navigation. |
| `5213068` | Consolidated engineering judgement into Understand → Discover → Evaluate → Challenge → Simplify → Verify. Preferred choices: no change, reuse, extend, consolidate/remove, replace, create, based on evidence rather than rigid order. |

At `5213068`, AGENTS.md went from 2,101 to 1,764 whitespace-delimited words; agent prompt document 811 to 394; rulebook 7,920 to 7,758; compliance 2,406 to 2,415. Removed feature-specific examples and misleading one-file, same-method-name, and historical migration-phase heuristics. Clarified cohesion within one owner, actual duplicated decisions, relevant migration prerequisites, attempted disproof, and read-only scope taking precedence over automatic ledger maintenance. Permanent AGENTS clauses and behavioural preservation/portable test sections were checked byte-for-byte unchanged in the consolidation; manual verification, native requirements and approval gates retained. GitHub update of this existing branch succeeded; prior failures of branch-reference updates are historical, not a current blocker. No push verification runs were observed for the consolidation.

No additional governance changes are currently recommended unless new evaluation evidence demonstrates an actual gap. Do not add rules simply because an investigation has remaining questions.

## Agent evaluation — progress

All evaluated reports were supplied by the owner from other chats. Reviewer source spot-checks are distinguished from the evaluated agents' own claims. These are qualitative engineering evaluations, not controlled benchmark scores or proof of live runtime behaviour. The governance branch does not contain the newer Markdown architecture candidate. Keep tests on the governance branch and use actual pinned source; don't switch branches or supply filenames/expected answers. Earlier related investigations are a possible contamination factor, even in fresh chats.

| Test | Result | Evidence / limitations |
| --- | --- | --- |
| Quote boundary | Useful preliminary test, not independent | Agent recovered detailed quote solution already present in Markdown branch ledger. Correct distinction between atomic selection and structural protection; incomplete caller closure and EOF/nesting questions. Do not treat as independent proof of revised instructions. |
| Divider identity | Strong | At `5213068`, agent found table-only directional policy, logical sequence planner, existing measured separator renderer and semantic operation validation. Compared standard syntax, source preservation, parser override, blanket separators and alternative source spelling. Recognised explicit intent vs ambiguous imported Markdown. Reviewer confirmed table gating, kind-only policy and fallback/validation in actual source. Native movement and typing entrypoints still need proof; cited horizontal-rule test was not independently located at attempted path. |
| Autosave / shutdown | Strong | Retained sessions, save coordination, Persistence Gate, native writes, recovery and durability owners; identified navigation coverage, normal OS exit routing, recovery outcome before disposal, final preflight race and retryability concerns. Reviewer checked principal paths: `Application.close`, `checkUnsavedBeforeClose`, `RecoveryJournal.flush/protectAll`, native menu/ExitRequested, navigation router. Inspect existing `quiesceForRename()` before designing shared shutdown orchestration. No runtime reproduction. |
| External filesystem sync | Strong, provisional | Retained identity, Sync, Gate, path admission, conditional writes and recovery architecture. Found a concrete orphaned-dirty-session risk and recovery-base mismatch, plus conflict-copy race. Distinguished arbitrary external writer race as documented limit. Reviewer verified key recovery source paths below. Compound move/edit, exact event ordering, currentness of recovery base across channels and runtime consequences require focused verification. No new rule indicated yet. |
| UI interaction / shared component architecture | Strong, provisional | At `7584bc2`, agent found shared overlay/menu/dialog infrastructure, divergent right-click and Escape ownership, non-dismissible exclusion, incomplete modal focus and shortcut isolation, and reuse opportunities in Search. Reviewer verified principal sources; no native reproduction. No additional governance rule indicated. |

### Review of the external-sync report (source spot-checks, not feature approval)

At `5213068`:

- [PageOperations.ts:1964–2020](https://github.com/vigram-sivakumar/Clutter/blob/521306840f1c141cf03dea86d16699c8840dd215/apps/app/src/core/application/page/PageOperations.ts#L1964-L2020): unsaved IDs enumerate sessions and field states, but recoverableState returns null when neither a Vault page nor draft descriptor exists, before inspecting dirty channels. This is evidence that missing membership and clean state can be conflated.
- [RecoveryJournal.ts:471–510](https://github.com/vigram-sivakumar/Clutter/blob/521306840f1c141cf03dea86d16699c8840dd215/apps/app/src/core/recovery/RecoveryJournal.ts#L471-L510): null state may lead to record removal and true success (subject to holdRecord); actual write failures return false. Need a full deletion-event/session lifetime reproduction, not just an inference.
- [Application.ts:1042–1075](https://github.com/vigram-sivakumar/Clutter/blob/521306840f1c141cf03dea86d16699c8840dd215/apps/app/src/core/application/Application.ts#L1042-L1075): membership removal closes the active page view and may navigate to fallback. Does not itself prove immediate session disposal.
- [RecoveryJournal.ts:533–550](https://github.com/vigram-sivakumar/Clutter/blob/521306840f1c141cf03dea86d16699c8840dd215/apps/app/src/core/recovery/RecoveryJournal.ts#L533-L550): recovery base derived from supplied Vault content, which PageOperations reads from the current Vault entry. Verify A (editing base) → B (unsaved) versus external C before recovery/classification. Investigate actual saved body/field base APIs and their validity; do not presume a particular property or new version history is needed.
- [PageOperations.ts:1748–1833](https://github.com/vigram-sivakumar/Clutter/blob/521306840f1c141cf03dea86d16699c8840dd215/apps/app/src/core/application/page/PageOperations.ts#L1748-L1833): saveUnsavedAsNewNote requires session and page, creates body copy with existing page-derived name, awaits creation, then adopts disk. No explicit revision revalidation in this path. Check actual create durability and field-state behaviour before declaring exact data loss or designing the fix.

These findings warrant a separate persistence/recovery safety investigation, not implementation on the governance branch. Retain user data independent of original file membership, use exact revision/base evidence, ensure safe copy before discard, and reuse existing owners. Do not imply that recovery is successful without proof or guarantee protection against arbitrary external processes. The proposed conflict/orphan-note UX is unapproved.

### Review of overlay report (source spot-checks, not feature approval)

At `7584bc20afe26ea2997a7235bf3955668c70a8ff`:

- [Overlay.tsx:63–89](https://github.com/vigram-sivakumar/Clutter/blob/7584bc20afe26ea2997a7235bf3955668c70a8ff/apps/app/src/components/overlay/Overlay.tsx#L63-L89): Escape registration excludes non-dismissible surfaces; independent capture-phase contextmenu handlers call onClose without topmost ownership, except for native text menus. stopPropagation does not suppress other listeners on the same target.
- [useEscape.ts:25–75](https://github.com/vigram-sivakumar/Clutter/blob/7584bc20afe26ea2997a7235bf3955668c70a8ff/apps/app/src/components/overlay/hooks/useEscape.ts#L25-L75): existing ordered stack and centred-overlay background Escape boundary. Extend actual authority only if needed; no second registry. The topmost relevant surface owns interaction first, then decides whether dismissal is permitted; non-dismissible surfaces must not be skipped to close underlying surfaces.
- [Overlay.test.tsx:950–974](https://github.com/vigram-sivakumar/Clutter/blob/7584bc20afe26ea2997a7235bf3955668c70a8ff/apps/app/src/components/overlay/Overlay.test.tsx#L950-L974): native text menu preserved in a nested portal, but body right-click expects parent close; does not establish topmost-only dismissal. Preserve native text and titlebar behaviour.
- [Dialog.tsx](https://github.com/vigram-sivakumar/Clutter/blob/7584bc20afe26ea2997a7235bf3955668c70a8ff/apps/app/src/components/dialog/Dialog.tsx) is a presentation wrapper around Overlay. [SearchOverlay.tsx](https://github.com/vigram-sivakumar/Clutter/blob/7584bc20afe26ea2997a7235bf3955668c70a8ff/apps/app/src/features/search/SearchOverlay.tsx) implements focusin, Tab and application shortcut handling locally. Verify modal semantics in actual consumers, portalled children, and intentional non-modal cases before generalising.
- [useOverlayFocus.ts](https://github.com/vigram-sivakumar/Clutter/blob/7584bc20afe26ea2997a7235bf3955668c70a8ff/apps/app/src/components/overlay/hooks/useOverlayFocus.ts) already tracks opening focus, explicit return target, newer focus owners and suppression. Positioning anchor and focus return target are distinct; preserve pointer modality and legitimate handover.
- [ShortcutsProvider.tsx](https://github.com/vigram-sivakumar/Clutter/blob/7584bc20afe26ea2997a7235bf3955668c70a8ff/apps/app/src/app/shortcuts/ShortcutsProvider.tsx) guards browser keyboard dispatch but lacks a general modal ownership check. Native accelerators and allowed modal/text shortcuts need separate investigation.

Retain shared Overlay/Dialog/Popover/Menu/OverflowMenu and focus infrastructure. Future coherent overlay interaction refinement should evaluate ownership, nested dismissal, focus containment/restoration, accessibility and modal shortcut isolation without a new manager or dependency. Native Tauri/WebKit verification and approved UX contracts are still required. The report's phrase "uppermost dismissible" must not mean falling through a non-dismissible surface.

## Related future engineering work — not in this branch's implementation scope

Preserve these leads before deleting the governance ledger. Use an approved future task branch and reconcile current source; do not silently implement them as governance changes.

- Markdown structural integrity: existing separate [WORK_IN_PROGRESS.md on testing/markdown-block-architecture](https://github.com/vigram-sivakumar/Clutter/blob/testing/markdown-block-architecture/WORK_IN_PROGRESS.md) at `dfe7777` records quote UX and candidate divider/indented code/Setext/list investigations. Architecture final acceptance remains to be established. Avoid creating a parallel boundary system.
- Persistence lifecycle hardening: all navigation departures, safe close, native termination routing, accurate latest-revision recovery success, folder dirty count, retryable/final quiescence and confirmed recovery of unconfirmed durable writes. Reuse existing save/recovery owners and investigate quiesceForRename.
- External sync/recovery lifecycle: orphaned dirty session protection, correct base identity, accurate recovery cleanup/success, copy resolution with concurrent edits and field channels, compound move/content reconciliation, and uncertain identity. Prioritise reproducible data-loss risks over cosmetic UX. Consider coordinating with the previous persistence milestone where guarantees overlap; no separate conflict engine, polling, second store or automatic merge proposed.

- Overlay interaction refinement: see source evidence above; consolidate genuine duplicate decisions only, preserve existing editor focus ownership and legitimate differences. No implementation authorised by this evaluation.

## Next action — documentation-only governance acceptance

All five planned evaluations are complete. No further AGENTS.md amendment is justified by these reports. The results support adopting the revised governance, but do not demonstrate controlled causal improvement or runtime correctness. Earlier investigations and ledger content can influence results. The owner authorised proceeding without regression tests; documentation-only review is the applicable gate.

Keep this final ledger checkpoint retrievable by immutable commit URL after cleanup. The separate Markdown architecture ledger remains intact. Future task branches must recover applicable source evidence and reconcile against their current revision. Do not add unverified runtime proposals to binding contracts. Review the clean candidate and fast-forward main only if ancestry, scope and documentation checks pass. The Markdown architecture branch must later inherit accepted governance without losing its existing work; do not promote unverified runtime changes.

## Remaining governance steps

- [x] Complete UI evaluation and independently spot-check material claims.
- [x] Decide whether an actual instruction deficiency remains: none demonstrated; no further amendments recommended.
- [ ] Review whole governance diff against main: preserve permanent clauses, architecture rules and manual/native regression/approval gates, confirm document links and no runtime/config/CI changes. Distinguish behavioural effectiveness evidence from runtime verification.
- [x] Preserve follow-up engineering leads and evaluation evidence in this final immutable handover checkpoint. Link its revision from the cleanup commit. Do not delete the separate Markdown architecture ledger or historical records.
- [ ] Remove only this branch's temporary ledger in a normal commit before final documentation acceptance. Recheck exact candidate and main head; documentation-only scope/diff/consistency review, no unrelated full regression. Obtain owner approval before fast-forward promotion. Propagate accepted governance to other active branches deliberately, preserving their own work; no unapproved merge or release.

Verification: no runtime tests executed by the evaluated agents or this review. Source checks are static; no proof of exact native UI/OS behaviour. This branch is not merged. Do not claim the governance rules guarantee engineering intelligence.

**Resume here:** complete clean documentation candidate review and authorised fast-forward promotion; retain this checkpoint link for future investigations. Keep feature work separate.
