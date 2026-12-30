# Work in progress — Image block UX

## Scope/status — 30 December 2026

- User moved to Image: reuse the shared editor block without padding and explain
  available/proposed image actions. This is a UX discussion; no image implementation
  or new Core wiring is authorised by an agreed action set yet.
- Branch work/structured-ui-shell; checkout
  /workspace/scratch/848cb15164d7/Clutter-tasks. Clean starting HEAD
  be14105458d8070aadc4186caa7910cda983c707. Phase: investigated; action UX proposed.
- No tests/builds/lint/typecheck/boundary/Storybook plays/browser/native checks,
  per standing instruction. Source/Git/whitespace review only.

## Existing owners/evidence

- Read image-block-view.mjs, image schema, Editor.css image/selection rules,
  object-interactions.mjs, replica/read-only/insertion callers and the current
  media architecture/implementation plan. PM owns the existing atomic figure;
  host media resolver owns display URLs. Image loading has bounded retry/status.
- Existing image has zero padding but old local margins and a separate selected
  outline. It does not yet share the refined editor-block class/selection frame.
  Saved attrs are attachmentId/hash/name plus common identity/hierarchy; no
  persisted dimensions or caption. Reuse owners rather than add another image.
- Existing shared object behaviour selects the image, Enter continues below and
  Delete/Backspace removes it. Upload/insertion and read-only image rendering exist.
  No image-specific resize/crop/caption/replace toolbar was found in this slice.

## UX proposal — not implemented/accepted

- Same block radius, external margins, selection and external drag handle; zero
  internal padding, natural image aspect ratio, fit within content width. Image
  has no leading/trailing row slots. Hover controls overlay it without reflow.
- Proposed actions: open larger preview; replace; copy image; download; remove.
  Reuse generic block selection/move/duplicate actions where already supported.
  Resizing needs agreed UX/persisted size contract; caption/crop/rotate deferred.
- Next: discuss/confirm image actions and initial sizing before implementation;
  keep catalogue presentation separate from new Core/media action wiring.

## Previous completed checkpoint

- Straight 1px divider default restored in ddc626baf4ff4d1585caf5dbd4c034a4dff4fc6f;
  handoff be14105458d8070aadc4186caa7910cda983c707. Rounded 2px PenDrawn retained
  as a token-driven Storybook option. Exact source/tree/remote/clean readback passed;
  tests/builds/visual checks UNRUN. Other block geometry remains unchanged.
