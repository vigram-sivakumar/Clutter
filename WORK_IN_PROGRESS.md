# Work in progress — consolidated structural UX: manual acceptance follow-up

Branch: `testing/asset-embed-refinements`. Accepted main baseline `b311a19d4f6a8300c1f05828c16ff6e47ae32af1`. Last reviewed candidate `ebee45bbc131ff22b558b0709c58c2dde41be330`. Phase: reopened UX discussion/source audit before full regression; no runtime change authorised in this documentation checkpoint.

## Objective and controlling principle

Consistent UX **and** Markdown behaviour across block types. Start with universal editing rules, not block-specific fixes. Whenever one type behaves differently from another, question the difference, demonstrate actual grammar/ownership constraints and user benefit, compare simpler alternatives, and obtain owner agreement for genuine exceptions. Passing existing tests or historical implementation alone is not justification. No special-case proliferation, custom parser, parallel source model or visual indentation disconnected from Markdown.

## Recovered evidence

- [Prior development handover](https://github.com/vigram-sivakumar/Clutter/blob/8ee2af61362dad237e3d4d7793e735335cb2427e/WORK_IN_PROGRESS.md) retains full UX 1–76, checkpoints and tests. [Permanent evidence](docs/editor/structural-block-boundaries.md) retains 379/380 plus corrected 1/1 and earlier focused results. Ledger retired in b700a296 and doc-only successor ebee45bb; manual acceptance began before the full gate. No full portable/native/advisory/hosted acceptance or main promotion.
- Owner reports quote indent/dedent works under ordered lists but not other destinations during manual testing. Actual source has no ordered-only quote admission: markdownIndentContext computes a four-column step; markdownIndentKeymap resolves entire quote scopes; markdownIndentAdmission checks actual parsed owner and final source; structuralBlockPolicy/sourceBlockPartition and blockInsertionBoundaries supply capabilities, ownership and gap repair. Existing standardQuoteEditing.fullStack.test.ts contains direct bullet-parent multiline quote Tab/dedent and no-root-destination refusal; semanticBlockLiveWiring.test.ts covers independent selected quote under bullet parent. Those tests do not prove the owner's current native reproduction. Task/emoji/heading/paragraph contexts need actual representative evidence, not assumptions.
- Prior contract explicitly excludes ordinary paragraph as a quote destination, while ordinary adjacent prose continuation may remain prose without creating hierarchy. Do not confuse source indentation with visual nesting or a quote's up-to-three-space root syntax tolerance with the canonical four-column Tab step.

## Owner-approved global rule, 15 December 2026

Binding amendment recorded in [Markdown structure and integrity §3](docs/editor/markdown-structure-and-integrity.md#3-indentation--dedentation).

- No eligible preceding destination: Tab is a no-op for independent document prose/list/task/emoji/quote; no first-root exception for quote.
- Nothing structurally indents beneath a table, fenced code, standalone embedded note/image/PDF/invalid embed or divider.
- Tab on another independent root quote is a no-op. Existing compatible nested quote merge within a real list and valid dedent are distinct.
- Bullet, ordered, task and emoji list destinations follow one principle. Paragraph/heading destination eligibility must be assessed consistently rather than forbid them only for quote targets; actual grammar still has to preserve block identity. Do not promise unsupported nesting. Four-column step, 20-column ceiling, common-delta whole subtree, original type, unrelated bytes, exact selection/caret/history and protected gaps remain binding.
- Explicit literal body/cell operations and intentional editable blanks are existing distinct capabilities, not new document-level nesting destinations. Shift-Tab valid dedent remains distinct from Tab destination policy. No change to external paste import or unrelated integrated UI scope.

## Next action and blocker

Audit a small complete source/UX destination matrix across paragraph/list/task/emoji/quote, first/root vs valid parent, preceding protected blocks, distinct root quote vs nested quote, both directions, caret and semantic selection. Verify actual parser result and current final admission before proposing a shared policy extension; check whether previous block is genuinely a destination rather than merely visually above. Resolve grammar limitations (notably root quote or list below prose/heading at four columns) with the owner; do not silently introduce 3-space steps, new syntax, code conversion or presentation-only hierarchy. Investigate the owner's precise manual reproduction where available. Only implement after discussion resolves remaining grammar-dependent behaviour. Keep existing scope and prior verified work; no new full regression until owner manually accepts UX. Retire this temporary ledger again after correction/source review and before exact final gate. No main merge without approval.
