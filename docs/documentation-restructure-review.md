# Documentation restructuring — preparation ledger

**Baseline:** `3768345ac2af63ced653088d256f192f3f714501`. **Branch:** `testing/documentation-restructure`. Owner authorised non-destructive preparation following migration proposal V4. Existing documents and root discovery paths remain binding. This is documentation-only; no architecture decision, runtime, build configuration, tests, legal publication, bundled content or release is changed.

## First checkpoint

The new [wiki entry](README.md) and [architecture index](architecture/README.md) are navigation drafts. Existing spec sections 4, 5 and 9 have been extracted without dropping their original body, except adjusted relative ADR links, under explicit non-authoritative working blocks. New read-model and durability drafts distinguish verified source facts from remaining contract reconciliation. This is a temporary working state; original and new copies must not remain competing authorities after cutover.

## Source reconciliation register

| Existing material | Finding / required treatment | Candidate owner |
|---|---|---|
| Specification §4 | API example omits admitted known-relocation and lifecycle surface; uncertainty/absence needs later ADR reconciliation | [Sync](architecture/sync.md) |
| Specification §5 | API example incomplete; duplicate example must not imply a new writer; preserve admitted guards and exact base/acknowledgement | [Persistence](architecture/persistence.md) |
| Specification §9 | Registry observation no longer pending; exact session and channel APIs and draft/close lifecycle need crosswalk | [Document lifecycle](architecture/document-lifecycle.md) |
| Specification §3 / ADR-003/004 | Rebuildability remains mandatory, not full rebuild after each write; ADR-080/081 amend read ownership | [Read models](architecture/read-models.md) |
| Durability model | CodeMirror history exists; distinguish user undo from persistent revision history; title/description channels and recovery native storage need reconciliation | [Durability](architecture/durability.md) |
| ADR-062, 067, 073 | Distinguish approval, implementation and verification. ADR-073 remains Proposed; do not infer acceptance from source | Decision catalogue (pending) |
| ADR-080–084 | Accepted direction and later implementation/owner evidence in ledger; preserve limitations and exact checkpoint provenance | Decision catalogue (pending) |
| Table help and task help; public support | Stale user guidance; protected product/public content, no incidental edits | Product/distribution (pending) |

## Coverage and remaining gate

This checkpoint does not complete the repository-wide audit. Remaining: all unextracted specification sections and sequences; all embedded ADR/ODR decisions and amendments; subsystem API/test reconciliation, product/editor/design/engineering/testing/distribution specifications, exact file and anchor migration map and all source/comment/test/tool references. Keep historical revision evidence; no obsolete path is removed yet. All original ADR identifiers remain intact, including the missing 075 number (do not invent a record).

Before retirement, review every binding source clause and its destination; report unresolved divergence and obtain owner approval of the complete migration map. Preserve root agent discovery and the entire [mandatory rulebook](implementation-rules.md). Existing architecture enforcement, parser guards, release checks and public-site paths must retain their semantics. Review final diff and run required architecture checks, build, full regression and applicable native checks before explicit fast-forward promotion approval. No release.

**Evidence status:** preparation based on pinned GitHub source and prior owner-reported verification, not a newly executed build or runtime test. Exact source/reference audit and final local acceptance remain outstanding.
