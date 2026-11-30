# Lezer Markdown open-start fragment boundary — candidate investigation

Status: unverified testing-branch candidate, not an accepted architecture decision.

## Evidence

Locked @lezer/markdown 1.7.2, @lezer/common 1.5.2 and @codemirror/lang-markdown 6.5.2. Native outdent correctly changes source and rebuilds decorations, but retains the original CodeBlock tree. Standalone reproduction confirms node identity reuse. Deleting four leading spaces maps the old node from 4 to 0, with fragment.from=0, offset=4 and openStart=true. Both minGap=0 and 128 reproduce. Eight following-block variants fail (paragraph, heading, list, task-like list, quote, fence, rule, table); the no-suffix control passes. Trimming the first affected line experimentally passes all nine. An earlier 1.8.3 upgrade experiment was confounded by other dependency changes and did not resolve the reproduction.

## Candidate

At FragmentCursor.moveTo, reject reuse when an open fragment starts exactly at the current line start. The previous guard already rejects fragments starting later than the line start before reuse is accepted. This narrower guard is a hypothesis derived from the confirmed boundary failure, not a proven universal solution. It does not change grammar, source, keymaps, decorations or table logic. It leaves later lines eligible for normal reuse and adds constant-time work to the existing eligibility check.

A version-guarded, idempotent install script applies the same one-condition change to ESM and CommonJS distributions. No dependency version change. Unexpected version or source shape fails installation rather than silently bypassing the correction. This introduces a root postinstall lifecycle; installations with scripts disabled must apply the script explicitly before build/test. Audit package resolution and packaging before acceptance.

## Required verification and removal

Compare incremental and fresh trees including node ranges for direct edits, indentation, nested lists/quotes, fences, tables, paste/range replacement, undo/redo and repeated edits. Verify unaffected subtree identity reuse and large-document timing. Run targeted parser/editor tests, build, full application suite and native editor/table acceptance contract under implementation-rules section 7. Resolve the separate table-above fixture failure without dropping meaningful coverage. Remove temporary diagnostics before promotion.

No upstream release fixing this exact reproduction has been verified. Remove the script and lifecycle hook when a compatible upstream version passes the complete regression matrix without the patch. Re-evaluate on any dependency upgrade. No main integration or release without explicit approval.
