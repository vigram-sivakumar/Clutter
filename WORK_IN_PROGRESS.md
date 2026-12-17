# Inherited regression repair — temporary handover

Date: 2026-12-17 (Asia/Kolkata)
Branch: `testing/inherited-regression-repair`
Base: `02d85030e4ef78b227be97115ca4549998da5715` on `testing/repository-structure`.
Status: first source-reviewed repair checkpoint; final verification pending.

## Approval and scope

The owner explicitly approved a separate repair task after the restructuring review found inherited compiler errors, an editor dependency cycle and failed regression tests. Recover and correct those blockers against existing approved contracts, then complete final portable/native/advisory/runtime verification before requesting merge approval. No merge, release or new UX is authorised. Preserve the folder-only branch and its complete [handover](https://github.com/vigram-sivakumar/Clutter/blob/02d85030e4ef78b227be97115ca4549998da5715/WORK_IN_PROGRESS.md).

## Baseline and evidence

Main remains `45a202bef8f23fd35a6a756aba8610c3d6c204c7`. The inherited failures were reproduced there: two TypeScript errors, the structural-normalization/semantic-mode/table-root/native-reduction dependency cycle, and multiple runtime/assertion failures. The original full run had 158 failed tests, 21,502 passes and two worker exits; this is failed, incomplete verification. The latest restructuring correction passed 171 targeted tests. All three npm audits passed the high severity threshold, with moderate findings retained; no dependency updates.

## Contract and impact matrix

| Contract / operation | Existing owner and intended repair | Required preservation / verification |
| --- | --- | --- |
| AGENTS architecture rules; ADR-034 root transaction/history | Table root endpoint filter and pure root selection queries | Break the import cycle by separating existing pure queries from filter registration; keep one query implementation, exact function bodies and current filter order/validation. Do not whitelist the cycle. Existing full table/root/semantic tests plus architecture audit. |
| Structure contract §3, owner-approved 16 Dec canonical numbering | `orderedListStructuralNormalization` and explicit source planners | Each affected actual list starts at 1, nested groups independently; refuse unsafe digit-width changes atomically. Migrate only demonstrably superseded literal-tail test expectations; preserve ownership, selection, history and negative guards. No restored old planner or new numbering owner. |
| Structure contract §§2,5,6 | Canonical source roles, structural normalization, enter/delete/clipboard | Distinguish obsolete separator expectations from genuine regressions using approved source policy. Preserve editable blanks, exact protected bytes, full composed admission and all unaffected assertions. |
| Existing UI/native contracts | Real entrypoints, injected platform boundaries | Investigate runtime failures and timeouts independently; do not weaken timeouts/assertions or mock business logic to pass. Native/WebKit evidence remains a separate gate. |

## Discovery and next actions

- `structuralNormalization` calls `inSemanticBlockMode`; that module imports pure `tableAtCaret` from the filter-registration module; the same filter imports `validatesNativeReductionCommit`, which calls structural normalization. The table model already imports `tableGeometry` for padding, so moving model-dependent queries there would create a new cycle. Reuse the existing table integration owner with a cohesive pure-query collaborator instead; retain the root endpoint filter and its native validation.
- Two compiler failures are stale tests: removed `planSequenceOrderedListNormalization` is still imported, and nullable safe numbering output is passed directly to `changes`. Reconcile their exact expected outcomes against canonical 1..N and refusal contracts before changing them.
- Next: complete pure-query extraction and migrate every import; fix the two compiler tests with positive/negative source assertions; execute focused coverage and architecture/type checks. Continue related source repair only after known failed contracts are understood. Final complete gate runs once the coherent candidate is ready; retain this ledger until then.

Review and execution limitations: same-assistant source review; no external reviewer. Linux execution is available; native macOS and hosted final-candidate checks remain pending. No checks claimed beyond exact recorded evidence.

## Checkpoint 1 — query dependency and compiler repairs

- Moved the existing pure `snapRootSelection`, `tableAtCaret`, separator snapping and their internal helpers, with identical function bodies, from `tableRootSelectionSnap.ts` to `tableRootSelectionQueries.ts` under the same table integration owner. The existing filter still performs native-reduction validation and calls the same query. All seven production query import sites migrated directly; no compatibility re-export, duplicate implementation, new state or parser. Existing filter-registration imports and registration order unchanged. The table geometry/model reciprocal dependency was rejected as an extraction destination.
- Migrated the removed sequence-numbering test API to `planStructuralOrderedListNormalization`, including exact canonical 1..N expected source. The unsafe native-reduction test now explicitly asserts the shared planner's null refusal and constructs the old destructive digit edits only as a controlled counterexample, retaining its negative descendant-kind and exact unchanged source/selection/history assertions. No null-to-empty fallback and no restored obsolete planner.
- Linux Node 24.24.0: `tsc --noEmit` passed. `CI=true npm run test:run -- tableRootSelectionSnap.test.ts tableBoundaryNavigation.test.ts tableEngine.test.ts semanticBlockMode.test.ts`: 4 files / 175 tests passed. Focused unsafe native-reduction case: 1 passed, 355 unselected by test-name diagnostic. No final-gate pass. `git diff --check` passed. Source reviewed by the implementing assistant; no external independent review.
- The architecture collector requires a clean committed revision; the precommit invocation correctly refused the dirty checkout. Run the unmodified complete ownership/cycle audit immediately after committing this checkpoint, then record its exact SHA and result. The full quote suite diagnostic is running separately; do not start a full gate during ongoing repairs.
