# Icon guidelines

How system icons are drawn, sized and checked. The rule that artwork carries no stroke width is in
[architecture.md](../architecture.md#shared-component-contracts) (item 5). Two checks enforce this page:
`packages/desktop-runtime/test/icon-svg.test.mjs` (source rules, runs in `npm test`) and
`npm run check:icons` (measures the rendered icons; needs Chromium, not part of `npm test`).

## Sizes and stroke

- Wrapper 20×20 (`--icon-wrapper`). Canvas 16×16 (`DEFAULT_ICON_SIZE`). Stroke 1.25 (`DEFAULT_ICON_STROKE_WIDTH`, `--icon-stroke`).
- `AppIcon` owns all three. An SVG file sets only `stroke="currentColor"` and the cap and join; never a width, `vector-effect` or `style`.
- `NoteCard` is not system artwork: it is a small picture of one note, with its own surface and colours, drawn by `AppIcon` when a `note` icon is given a `noteId`. Generic uses (the Notes view, "New note") keep the `note` glyph.
- Colour is `currentColor`. The only hardcoded colours are the reviewed ones in the test allowlist (brand marks, filled states).

## Keylines

Draw to the shape, not the centroid. Keep the ink box centred in the canvas.

| Shape | Ink size |
|---|---|
| Square | 12×12 |
| Circle | 12.5 diameter |
| Portrait | about 11×13 |
| Landscape | about 14×10 to 11 |
| Utility (chevron, caret, dismiss) | sized to 13px text |

Directional and glyph icons (arrows, brackets, comma, control, `position*`, `move*`, download, upload) keep their mass to one side on purpose. They are listed in `EXEMPT.centre` in `tools/check-icons.mjs`. Nothing longer than 15.5 on the 16 canvas, except the checkbox family and brand art.

## Radius scale

About a quarter of the shape's short side, snapped to 1, 1.5, 2, 2.5 or 3. Use 3 for 12px shapes, 2.5 for 10–11px shapes, 2 for smaller bodies, 1.5 for nested shapes and 1 for tiny details. Anything under 1 is a detail (a dot), not a corner. Round shapes drawn as one arc are exempt. Checkboxes keep 6.

## Gaps and counters

- Clear space between separate shapes is at least 1px at stroke 1.25 (the check allows 0.95 for measurement resolution).
- An enclosed counter of about 2px² or more must be at least 1px wide. Smaller ones are where strokes cross and are left alone.
- Dots: diameter 2.25, gap 2.25, pitch 4.5, the same span in both directions.
- Exempt by design: `keyEsc` and `calendarToday` (text).

## 12px set

One chevron and caret set: the 12-viewBox `caret*` icons. At size 12, `AppIcon` draws the `xSm` asset when the registry has one (`dismissSm`, `arrowUpSm`, `arrowDownSm`, `dragHandleSm`) instead of scaling the 16 asset. Files named `*-sm.jsx` and the four carets use `viewBox="0 0 12 12"`. A literal `size={12}` caller must name a caret, an icon with an `Sm` asset, or be listed in `SCALED_AT_12` in the test.

## Calendar

Frame 12×12, radius 1.5 (sharper outside; the 1.25 stroke leaves the inner cutout corners softer), solid header band and two binder tabs (filled 1.75×3.25 rects at x 5 and 11, top at y 0.25). `calendarToday` draws the day as live `<text>` (7.5px, weight 600; two digits are condensed with `textLength`). `AppIcon.css` sets text smoothing to `auto` so the digits stay solid.

## Adding an icon

1. Add `svg/<lowercase-hyphen>.jsx` on a 16 viewBox, spreading props on the root `<svg>`.
2. Register it once in `iconRegistry.ts`.
3. Run `node tools/test.mjs --test-name-pattern "icon"` and `npm run check:icons`.
4. If it is a real exception, add it to the matching list in `check-icons.mjs` with the reason.
