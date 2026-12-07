# Page and folder image icons — rollout ledger

Status: isolated implementation candidate; verification deferred, not accepted.
Branch: `testing/url-paste-image-embed`. Phase 5A baseline: `007c63f83b7ccf017c9b96c1d37b63627b268c01`.

## Scope and existing contracts

Post-migration feature work. Rules 1, 2, 5, 6, 7, 9, 10 and 12 in ARCHITECTURE_RULES.md; frozen specification §§5–7, 11–12; ADR-017, ADR-048, ADR-049, ADR-081, ADR-083/084; durability contract. Existing aggregate operations retain ownership: `FolderOperations.create(name, parentId)`, `FolderOperations.open(id)`, `FolderOperations.rename(id, name)`, `PageOperations.rename(id, title)`, and both `updateMetadata` methods. No change to these signatures, persistence operations, queue admission, editor, navigation or sync policy. The existing Application media import boundary is extended for creation before a target id exists; its shared validated import uses the same Attachments path, indexed-resource check and trackWrite admission as existing-resource replacement. No separate asset writer or new subsystem.

A user-picked local path is temporary dialog state only. An imported, indexed vault-relative reference is the only new durable identity. Existing name, description and metadata updates keep their existing Committed/Durable/Reconciled lifecycle; no multi-file transaction or new durability guarantee. A successful import followed by a failed metadata write may leave the imported attachment, as for existing media imports. Rename and metadata are still separate operations (a successful rename is not rolled back if subsequent image import fails). Neither selection nor cancellation starts import or metadata writes. A pending local image uses the existing image glyph until imported, avoiding a raw external filesystem URL or enlarged native asset scope; an existing persisted image uses AppIcon/AppThumbnail.

## Phase 5A behavioural preservation

| Contract | Owner / entrypoints | Preserve / approved delta | Required assertions | Evidence |
| --- | --- | --- | --- | --- |
| One shared dialog and picker; ADR-048 | NewFolderContent, NewFolderDialog, ResourceMenuDialogs | Sidebar/collection create and note/folder rename gain the image tab. File rename, Create template and tags remain unchanged. | Existing emoji-only, name-only, duplicate-name, template, focus and Cancel tests retained; production create button accessibility label becomes Choose icon. | Source reviewed; tests unexecuted |
| Staged choice and explicit removal | NewFolderContent and IconPicker | Select emoji/image mutually exclusively; existing icon not touched by name-only edit; no import until Create/Save. | NewFolderContent tests for staged upload, Cancel, clear, unchanged identity, failed submit/retry. | Source reviewed; tests unexecuted |
| Canonical media ingress | Application.importIndexedResourceIcon, MediaImports, createAndOpenFolder | Existing-resource image upload still goes through setResourceIconFromUpload; new folders import before create; indexed reference only. | PageHost.folderCreation real in-memory import/registration/metadata and failed-import no-create cases. | Source reviewed; tests unexecuted |
| Correct resource and metadata ownership | buildResourceMenuOptions, PageOperations, FolderOperations | Existing name-first rename workflow preserved; unchanged image omitted from patch; explicit emoji/remove normalises both fields; failed upload retains previous identity. | PageHost.collectionRename tests: unchanged image, explicit clear, real image upload, failed upload; existing rename and unrelated-metadata tests retained. | Source reviewed; tests unexecuted |
| Failure and lifecycle | Existing facade and Gate boundaries | No direct Vault mutation or filesystem I/O in UI. Existing archived/read-only and capability rules unchanged. | Applicable archived controls, admission, metadata, sync and native focus/overlay tests at verification. | Source reviewed; tests unexecuted |

## Outstanding

Phase 5B: complete consumer and obsolete UI audit; review invalid/missing-reference policy against the approved current contract (archived historical plan contains earlier cleanup guidance; current resolver intentionally retains missing references), upload failure and concurrency edges, and review image outline/fallback geometry in native WebKit. Phase 6: exact final candidate typecheck, focused/affected tests, full portable regression/build, native checks and owner-approved fast-forward promotion. No runtime test command was invoked in this remote editing session; no green result or native acceptance claimed. The full regression suite remains deferred at the owner's instruction. No changes to the collection Add card, colours, tags, editor interactions or main branch.

