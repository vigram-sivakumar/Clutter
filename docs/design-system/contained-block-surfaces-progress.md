# Contained block surfaces — follow-up

**Status:** source-reviewed, unverified testing candidate. 2026-12-03.

Base: `ac9f9d2444c80d2b519c3f2ab6b75b15087a7b0d` (typography sprint accepted; tested runtime `53960451`, 18,647 tests in 983 files; owner native acceptance recorded). Branch: `testing/contained-block-surfaces`. This is a separate follow-up; the previous sprint ledger remains historical.

## Root cause and approved change

Owner's old/new native screenshot showed extended note/code card paint crossing the image/document boundary. The typography sprint introduced negative 6px inline insets in three permanent surface owners and removed internal header inset. Owner explicitly approved contained boundaries over outside marker alignment and preserving blue object selection. The authoritative amendment is in [typography.md](typography.md). Post-migration UI presentation under frozen spec §12, workflow §7, existing editor geometry and embed atomicity contracts. No new capability, domain/API, persistence, parser, source, transaction, history, selection owner, global token or event changes. No CM6 line/block margins.

| Contract / owner | Approved delta / preservation | Evidence / required check |
| --- | --- | --- |
| Code background layer and first-line header CSS | Paint inset zero; restore 6px header origin + existing marker/gap; existing layer, fold bounds, line-number gutters, raw fence editing and controls unchanged | Existing header icon tests migrated for approved inset; new contained paint guard; native folded/expanded, reveal, caret/selection, source editing and scroll |
| Note embed / invalid card CSS | Paint inset zero; restore 6px internal header padding; shared invalid path includes failed images/PDFs/notes; retain nested flat header, truncation, content padding and 1px invalid caret reserve | New source assertions; existing note/invalid/atomicity tests retained; native resolved/collapsed/expanded/nested and invalid, narrow widths and keyboard/pointer |
| Selection and reveal | Blue shared object overlay unchanged byte-for-byte (4px extension); ordinary-line navigation layer unchanged; note/invalid reveal follows its contained permanent paint | Source guard for selection and ordinary reveal declarations; native select/deselect, keyboard transitions, copy/delete/undo, reveal fade and no double paint |
| Rest of typography and editor | All tokens, source and logical interaction unchanged; code geometry layer and reveal state unchanged; no table engine changes | Full build and regression incl. editor/table integration, actual WebKit acceptance |

## Verification

Source comparison against previous/current main reviewed. CSS regression assertions distinguish permanent paint from temporary selection; existing raw fence and embed interaction expectations retained. No executable tests or native checks run by agent (remote connector only). Run production build and full `npm run test:run` on exact candidate; native visual/interaction checks and explicit owner approval before fast-forward promotion. No release.
