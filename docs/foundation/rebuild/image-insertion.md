# Direct image insertion

Stage 3D implements the approved Image slash action, without an intermediate
block or upload/URL chooser. Generic PDF, image-URL and YouTube embeds remain
deferred. The scoped user acceptance is recorded below. The
[verification summary](../NATIVE-TEST-PROGRESS.md) records remaining checks.

## Accepted content and immutable media

The shared Image definition requests a single-file picker. Only after successful
Core preparation does the existing selected-object insertion transaction remove
the live slash trigger and insert or convert a block. Cancel, oversized file,
or an intervening document/selection/destination change does not mutate the
source document. Filled text is preserved; image objects use normal block
selection, Enter continuation, explicit deletion, reordering and context history.

`media.prepare` admits and publishes the same immutable bytes as existing media
ingress, and durably records the exact operation receipt and SHA-256 digest without
changing the accepted page head or adding an attachment. Exact retry is
idempotent. This stage is separate from semantic placement so a bad file never
introduces an invalid local draft. A prepared object without a placement is
retained until a future safe garbage-collection policy; it is not a visible
attachment or an independently editable page.

An `image_block` holds its ordinary identity/hierarchy plus
`attachmentId`, `hash` and original `name`. The engine derives its image-role
association from this node, not a second writable Y map. Core validates the
referenced immutable media metadata, duplicate IDs and attachment ownership, and SQLite
commits the root and association index together. Generic media replacement/removal
cannot separately alter a placed image. UI, CLI/MCP `page.update` and editor
updates use the same admitted root/association path. Undo removes the live
association; Redo restores the historical reference to the same immutable bytes.
Historical media and protected drafts retain their references. The NodeView asks
Core for verified bytes and creates/revokes disposable Blob URLs. No user files
or arbitrary filesystem paths are exposed in the editor.

## Image admission correction — 2026-12-16

The user explicitly requested a larger file allowance, no dimension restrictions,
and any image format. The old 256 KiB, 256×256 RGBA PNG fixture decoder has been
removed. The chosen implementation allowance is **20 MiB per file** (the user
did not specify a number). Image originals are stored as opaque immutable bytes
with an `image/*` MIME value and their original name. The picker accepts
`image/*`, selects only one file, and uses filename MIME hints when the OS does
not supply a type. There is no format allowlist, raster-size check, pixel-count
cap, conversion or resizing step.

The shared media payload, HTTP/CLI/MCP frame and durable-ingress limits derive
from the same allowance, including base64/envelope overhead. Editor-update and
document-root limits remain separately bounded. The binary codec uses bounded
chunks instead of building a huge character list; MCP accumulates each frame
without repeatedly copying an ever-growing buffer.

The webview decodes previews using the original MIME. An unsupported or invalid
image preview shows `Preview unavailable: <filename>` while retaining the
original and its normal history/reference. Import success is not a claim that
every proprietary format can be decoded on each platform. Storage checks byte
bounds and identity/hash closure; it no longer claims to validate PNG pixel data.
The existing PDF validation and cover workflow are separate. Unplaced immutable
objects remain pending a later safe garbage-collection policy.

Image views refresh after workspace synchronization as well as optional client
notifications, covering the actual desktop polling client. No second media
store, save path, insertion transform or history owner was introduced.

## macOS acceptance

Start a fresh synthetic Space with `npm run desktop -- --new`. Use an ordinary
screenshot or photo up to 20 MiB. The small synthetic PNG at
`packages/desktop-runtime/test/fixtures/image-block.png` also remains available.

1. In an empty body paragraph type `/image` and choose Image. The native
   single-file picker opens directly. Cancel; the original paragraph and slash
   text remain and no image appears.
2. Choose the test PNG. The object displays and is selected. Press Enter,
   type a paragraph, then type `/image` after existing text and choose the
   same file; the earlier text stays and a new image is placed below it.
3. Click an image to select it; Delete removes it. Cmd+Z restores the same
   image; Cmd+Shift+Z removes it. Use the normal handle to reorder an image.
4. Open the note in another view and check that images, deletion and restored
   placement agree. Close safely and run `npm run desktop:reopen`; confirm
   the accepted image and text persist.
5. Repeat with another format, such as JPEG, GIF or SVG. Width/height must not
   reject the file. Formats the webview cannot decode must remain imported and
   display unavailable-preview feedback. A file over 20 MiB must leave the
   existing text intact and show the byte-limit message.

## Scoped evidence

The earlier image slice passed 225/242 tests, with 17 sandbox localhost-listener
failures. That evidence predates this correction. Current focused checks cover
an actual 800×600 RGB PNG exceeding 1 MiB through the picker, shared editor history,
polling-only peer views and CLI atomic placement; GIF/SVG and opaque other-format
originals through UI/CLI/MCP; failed preview retention; 20 MiB binary roundtrip and
oversize rejection; and durable ingress replay above the old transport ceiling.
The native HTTP integration test also includes larger media and oversized frames.
Pinned Node 24.22.1 `node --test --test-force-exit packages/desktop-runtime/test/*.test.mjs`
finished 230/246 passed. The 16 failures concern local-owner connection/empty-launcher
or Connecting UI, including ECONNREFUSED; a representative local transport failure
was also reproduced on an isolated clean build-91 baseline. These were actual
failures at that checkpoint. The command used force-exit because an earlier run
retained handles after finishing its cases. The later launcher entry correction
resolved all 16; the complete suite now passes **254/254**, without force-exit or
skips. See [root cause and evidence](../../development.md#launcher-entry-regression--2026-12-16).

Strict TypeScript, package boundaries (65 files) and diff checks passed. The final
Mac bundle compiled/ad-hoc signed, passed signature verification and its launcher
reported `native-window-launched-not-qualified`. Computer-use UI inspection timed
out. On 2026-12-16 the user subsequently reported “image is rendering”. This is
a user-observed rendering pass for the tested file; its MIME, byte size and
dimensions were not provided. The user then replied “Works” to the selected-image
Delete → Cmd+Z → Cmd+Shift+Z checklist, confirming deletion, restoration and redo
removal. “Yes it works” then confirmed selected-image Enter followed by typing
creates a normal paragraph below the unchanged image. The user then replied
“passed” to the remaining handle reorder, picker cancellation, second-view and
quit/reopen checklist. Scoped Mac image acceptance is complete. This does not
by itself establish every image decoder, installed-data, durability or shipping
qualification. The automated startup failures were resolved separately as linked above.
