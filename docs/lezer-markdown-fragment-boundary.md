# Lezer Markdown open-start fragment boundary — candidate investigation

Status: accepted for main promotion on owner-confirmed final runtime verification, targeted regression and comparative performance evidence.

## Evidence

Locked @lezer/markdown 1.7.2, @lezer/common 1.5.2 and @codemirror/lang-markdown 6.5.2. Native outdent correctly changes source and rebuilds decorations, but retains the original CodeBlock tree. Standalone reproduction confirms node identity reuse. Deleting four leading spaces maps the old node from 4 to 0, with fragment.from=0, offset=4 and openStart=true. Both minGap=0 and 128 reproduce. Eight following-block variants fail (paragraph, heading, list, task-like list, quote, fence, rule, table); the no-suffix control passes. Trimming the first affected line experimentally passes all nine. An earlier 1.8.3 upgrade experiment was confounded by other dependency changes and did not resolve the reproduction.

## Candidate

At FragmentCursor.moveTo, reject reuse when an open fragment starts exactly at the current line start. The previous guard already rejects fragments starting later than the line start before reuse is accepted. This narrower guard is a hypothesis derived from the confirmed boundary failure, not a proven universal solution. It does not change grammar, source, keymaps, decorations or table logic. It leaves later lines eligible for normal reuse and adds constant-time work to the existing eligibility check.

A version-guarded, idempotent install script applies the same one-condition change to ESM and CommonJS distributions. No dependency version change. Unexpected version or source shape fails installation rather than silently bypassing the correction. This introduces a root postinstall lifecycle; installations with scripts disabled must apply the script explicitly before build/test. Audit package resolution and packaging before acceptance.

## Required verification and removal

Compare incremental and fresh trees including node ranges for direct edits, indentation, nested lists/quotes, fences, tables, paste/range replacement, undo/redo and repeated edits. Verify unaffected subtree identity reuse and large-document timing. Run targeted parser/editor tests, build, full application suite and native editor/table acceptance contract under implementation-rules section 7. Resolve the separate table-above fixture failure without dropping meaningful coverage. Remove temporary diagnostics before promotion.

No upstream release fixing this exact reproduction has been verified. Remove the script and lifecycle hook when a compatible upstream version passes the complete regression matrix without the patch. Re-evaluate on any dependency upgrade. No main integration or release without explicit approval.

## Verification ledger — 2026-11-30

- 2765c6ba: patch applied successfully to ESM and CJS; 75/76 targeted tests passed. All eight original parser failures resolved. The remaining table-above failure preceded the edit and was caused by the test helper consuming a literal table pipe as a caret marker.
- 21d86f8d: explicit cursor fixture preserves all source pipes and the original table DOM assertion; 76/76 tests passed (2 files, 4.12 s).
- 0062109a: production TypeScript/Vite build passed (chunk-size warning reported); 89/89 targeted tests passed (2 files, 4.17 s). Exact node ranges, nested structural transitions, reversible edits and distant subtree identity reuse passed. The large-document test requires over 80% reuse of eligible measured heading objects, not a timing threshold. Working tree clean.
- 335ac5ed: removed temporary diagnostic logging and microtasks; owner subsequently reported original native reproduction fixed and all tests passed. Exact full-suite count, tested SHA, clean-install output and complete native editor/table checklist have not yet been supplied. Do not infer that every required gate has passed from this report alone.

Owner confirms clean installation and successful full regression after pulling 335ac5ed, as well as broader native editor/table checks and promotion approval. No release.

### Comparative performance — verified at 38de77c2

Benchmark command: `node scripts/benchmark-lezer-markdown.mjs`. 20 warm-up and 61 measured iterations per fixture; median milliseconds, original locked CJS parser vs patched CJS parser vs fresh patched parse. Working tree clean.

| Fixture | Characters | Original | Patched | Fresh | Original / patched correctness |
|---|---:|---:|---:|---:|---|
| Ordinary insertion | 36180 | 0.423 | 0.417 | 3.755 | pass / pass |
| Leading structural outdent | 36208 | 0.425 | 0.435 | 3.700 | fail / pass |
| Middle structural outdent | 36208 | 0.491 | 0.479 | 3.747 | pass / pass |

No material timing regression observed in these workloads. Patched incremental parsing remains substantially faster than fresh parsing. This is a local parser microbenchmark, not a claim about every workload or native UI latency.

### Owner acceptance report — 2026-11-30

Owner reports 18,000+ application tests passed in approximately 280 seconds; exact count, duration and tested SHA were not retained. Owner confirms the original native defect and broader native editor/table manual checks passed. Explicit approval for fast-forward promotion received. Remote comparison at 767c2cab shows main f60ee26f is an ancestor (16 commits ahead, zero behind), with no lockfile changes. Owner subsequently confirms the full regression was run after pulling 335ac5ed and running npm ci. Exact counts and logs remain unavailable; this is owner-attested evidence, not independently captured output.

Final runtime comparison against 335ac5ed confirms only the investigation documentation and standalone benchmark script changed after the verified runtime checkpoint. Promotion approved; fast-forward only.
