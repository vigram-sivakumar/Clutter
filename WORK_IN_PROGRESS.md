# CSS and UX refinements

- Branch: `testing/css-ux-refinements`; baseline and reviewed parent: `e721cc88050d96971828efee0a34e40819c19fc6` (main).
- Scope: owner-requested small CSS and UX refinements; no unrelated refactoring. Final acceptance pending the end of the batch.
- Approved: use `surface-raised` instead of `surface-tertiary` for the shared unchecked checkbox glyph's filled variant and enabled hover/keyboard focus. The token is already defined in both themes (`theme.css`: light neutral-25, dark neutral-890). Existing shared owner `components/checkbox/Checkbox.css`; collection selection uses the shared Checkbox. Reuse the existing glyph selectors; no new token, variant or behaviour.
- Preserve: transparent button slot and resting unfilled glyph, outline colours, checked/disabled styles, focus/hover guards, selection interactions, editor task checkbox rendering. `useCollectionSelection.test.tsx` already asserts the filled and hover/focus glyph selectors, wrapper transparency and checked colours; migrate only the two approved fill assertions.
- Verification: source and changed-line review only; targeted and full execution not run, native visual evidence pending. Manual final gate and owner approval required before fast-forward promotion.
- Next: receive the next UX refinement; after the batch, review complete diff, preserve durable decisions as applicable, remove this temporary ledger and run final verification.
