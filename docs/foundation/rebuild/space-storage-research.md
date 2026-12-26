# Local database layout for multiple Spaces

The user approved **one app-managed SQLite content database per local Clutter profile**.
Each Space has a stable ID and display name. Every page, including task pages,
belongs to a Space. The approved setup is a name-only welcome flow.
The earlier folder-picker design remains an option if independent Space
locations become a product requirement. Research used the Structured checkout at
`8a786051f9fd59d7bfed46e68156393f0f3d4427`.

## Comparison

| Question | One database for all local Spaces | One database per Space |
| --- | --- | --- |
| Create and switch | Create a Space record. Switch the Space target in the running owner. | Provision and open a store for each Space. Keep a separate registry of store locations and manage their lifecycles. |
| Access isolation | Identifiers, foreign keys, queries and Core permissions enforce Space scope together. Every read and write path needs checks, including history, media, search and recovery. | File separation adds a boundary for accidental cross-Space joins. Store selection and Core authorization still need checks. |
| Move a note | One local transaction can commit the scoped ownership and dependent changes, the receipt, and any future pending transfer records. Links, tasks, historical access, and any externally stored asset work require explicit rules. | In WAL mode, SQLite guarantees atomicity per database. A move across files requires a recoverable workflow. |
| Backup and restore | SQLite can snapshot the whole database. A one-Space export or restore needs a scoped manifest, referenced history and assets, and import rules. Corruption of the shared database can affect every Space in the profile. | Individual database files make a one-Space snapshot and physical containment simpler. The relevant assets and a consistent snapshot are still required. |
| Load | One SQLite writer across the profile. Indexed per-Space reads can target the relevant rows. Startup audit and writer lock hold times need measurement. | Independent databases can admit independent writers. More stores add connection, startup, ownership and schema-version management. |
| Future sync or sharing | Use Space and entity IDs to select portable records and permission scopes. | The same record and permission model is needed for selective sync or sharing. |

[SQLite WAL](https://www.sqlite.org/wal.html),
[foreign keys](https://sqlite.org/foreignkeys.html#fk_composite), and
[Backup API](https://sqlite.org/backup.html) define the relevant guarantees.

## Local storage contract

- Represent Spaces as rows with stable IDs and display names. Keep file paths
  and names out of identity. Each page points to its Space. Keep Space scope
  in storage relationships where it protects an invariant. Use composite keys
  for same-Space history and references and qualify any deliberately allowed
  cross-Space relationships separately. Enable foreign-key enforcement on
  every connection. Review each scoped query and authorize every request in
  Core. A foreign key alone cannot prevent an unscoped read.
- Keep one runtime owner and one coordinated write path for the physical
  database. Preserve the logical Space service and explicit Space targets for
  the UI, CLI and MCP. Scope revision lookup, operation receipts and recovery
  along with page reads. The original development format had one Space identity
  with implicit scope on revision, receipt and asset queries. The shared format
  assigns explicit scope to those paths.
- Keep media next to the app-managed database and preserve Space-scoped
  reachability. Asset bytes may already exist when a local transaction
  changes references. Media access, retention and file staging still need
  their own durability checks. Keep UI state device-local and search data
  rebuildable. The count of physical files for local settings and projections
  is independent of the content database decision.
- Define explicit cross-Space moves through Core. A move needs authorization
  on both Spaces, stale-revision guards, and a defined policy for tasks,
  links, prior revisions and retained editors. A local SQL transaction covers
  local changes. Transfer to a different cloud access scope also needs a
  failure-safe publication policy.

Source references include the [current SQLite schema](../../../packages/desktop-runtime/src/sqlite-store.ts),
[SpaceStore port](../../../packages/core/src/ports.ts),
[Core Space admission](../../../packages/core/src/core.ts) and
[desktop owner](../../../packages/desktop-runtime/src/host/owner.mjs).

## Cloud implications

The confirmed product policy uses local-first saves and optional provider sync.
Each device owns its live database. The sync unit is a versioned record or
portable state package with stable Space, entity and revision IDs and the
required assets. Keep the live SQLite database and WAL on the device. Scope
sync per Space in the record model so the eventual settings policy can choose
what to publish. Preserve offline saves, restart-safe replay, deletion and
move semantics, and the competing versions required by the existing
whole-document winner policy. When implementing sync, qualify a durable
publication queue committed with local changes, and provider-neutral
reconciliation through Core. [Clutter sync and portability contract](../sync-and-portability.md)

CloudKit can group records into custom zones and share a zone or a record
hierarchy. Google Drive exposes file change tracking, and files in its app-data
folder cannot be shared. These capabilities fit different future transports.
Neither requires matching the number of on-device SQLite files to the number
of Spaces. Provider support remains unqualified. Live collaboration and
page-level sharing still require an authenticated service with its own
authorization and merge policy, independent of the local file layout.
[CloudKit Shared Records](https://developer.apple.com/documentation/CloudKit/shared-records)
· [Drive change tracking](https://developers.google.com/workspace/drive/api/guides/manage-changes)
· [Drive app-data constraints](https://developers.google.com/workspace/drive/api/guides/appdata#constraints_on_the_application_data_folder)

## Storage implementation and verification

The desktop runtime can create or reopen `clutter.sqlite` under its supplied
profile directory and create multiple named Spaces. The existing development
launcher uses the same schema and storage engine through its disposable
entry point. It upgrades marked development databases from schema 3 and
preserves their Space ID, pages, media and receipts. Fresh development
builds can start with an empty profile in the development app's data directory.
The profile marker makes a missing initialized profile an error on reopen.
The installed follow-up now launches without a development session and shares
one private per-profile connection across desktop, CLI and MCP. Core routes
content by explicit Space ID. CLI/MCP access supports revocation and read-only
grants. See [command usage](../../development.md#cli-and-mcp-space-commands).
Release distribution and broader security/durability qualification remain open.

Schema 10 adds nullable creation timestamps to Spaces and creation receipts.
The Core creation path supplies an immutable UTC ISO value. Historical metadata
receipts gain an explicit null field during the same migration transaction;
existing Spaces never receive an invented migration-time creation date. The
timestamp is exposed through Core, CLI and MCP without a graphical date field.

The runtime regression test creates two Spaces in a shared database without
mounting an editor. Both Spaces use the same page, attachment and operation
IDs. Concurrent saves, permission checks, history, receipt replay and media
isolation pass after reopen. Opening the same file under a second owner is
refused. Reopening a location with a missing database leaves it missing.
The upgrade also passed a smoke check using the original schema 3 implementation
to create a fixture with two receipts and an image.

On 26 December 2026, Mac automation on Node24.24.0 qualified the importer
at baseline `17cd9b6` against a disposable database written by the original
Structured implementation at `fad22677c` with its original locked dependencies.
Five exact receipts, three byte-identical roots, an associated image, a separate
unused prepared image, protected draft and pending editor command survived
import and two reopens. The current accepted head, media bytes, history and
foreign-key checks were preserved; imported note metadata uses unknown dates.
The existing runtime importer regression now covers those synthetic media,
receipt and protection cases without depending on Git history at test time.
This evidence covers that marked development fixture. It does not qualify
arbitrary historical profiles, recover metadata from already-upgraded broken
profiles, or establish native UI, security, durability or release acceptance.

The subsequent investigation reproduced the already-upgraded case with the
original `fad22677c` writer and `7e54dba5` importer: a schema-28 database can
retain accepted roots, receipts, media and recovery while its metadata table
is empty. SQLite's forward foreign keys cannot detect this absent reverse
relationship. Current profile verification now refuses BROKEN_STORE when a
saved note lacks metadata, preserving all existing logical rows. It never
derives lost template/Daily Note role, folder, Trash or personal fields from
content or opaque receipt fingerprints. Two synthetic regressions failed
before that check and pass after it; the original affected database refuses
without changes, while a fresh original-v3 import and two reopens still pass.
This is integrity enforcement, not automatic recovery of lost metadata.

## SQLite research fixture

The disposable fixture ran with bundled Node 24.22.1 and SQLite 3.53.4 in
WAL mode. Two synthetic Spaces intentionally shared page and operation IDs.
Space-scoped reads and receipt uniqueness behaved as expected, and a composite
foreign key refused a wrong-Space revision. With a write transaction held, a
second connection read the committed state and its own immediate write attempt
was refused. An injected invalid destination caused rollback. A committed
source change and destination addition, with revisions, receipts and pending
transfer records, survived reopen. Both SQLite integrity checks passed.

After adding 100,000 synthetic page rows across 40 additional Spaces, a
50-row keyset query used a covering index on `(space_id, deleted, page_id)`.
This was a query-plan check. Application throughput, installed launch time,
power-loss recovery, asset-inclusive restore and cloud operation remain
unverified. Existing process-level CLI/MCP checks still target one development
Space per session.

## Welcome port

The source files came from Markdown main at
`06007769a6b6ce950bf464fcd2807b384b9ec8a2`. The port uses the existing
centered overlay and the imported dialog, welcome, Space Details, Settings
Entry, background and styles. The approved name-only flow retains the name
card, Back and Create controls, focus, pending state and rejection feedback.
Main's folder picker, location card, avatar picker and starter content belong
to its folder-based flow.

The bundled browser test exercises first launch, Back, name focus, blank-name
feedback, a real database write and reopen. It saves a note through the
bundled CLI, opens the note from the sidebar and verifies that the shell is
visible before the restored editor mounts. A separate WebKit check verified
the 420px card geometry, theme changes, keyboard activation, focus and
create/reopen behavior. Native macOS window chrome remains unverified.

## First qualification slice

1. Specify the versioned installed profile format, logical IDs, scoped
   relationships and owner fencing. Use two disposable Spaces to prove
   creation, switching, reopen and scoped reads, writes, history and media
   through the app boundary and CLI/MCP, with zero mounted editor views.
2. Verify replay, interrupted writes, write contention, consistent snapshots
   with reachable assets, and a one-Space export and restore plan.
3. Measure startup and save behavior with realistic revision and media
   histories. Qualify sync separately with two offline replicas, duplicate
   and out-of-order deliveries, and provider-specific access and recovery
   tests before supporting either provider.

## Permanent Space deletion

The user replaced the retained-removal prototype with permanent deletion.
The shared Core `space.delete` command requires a target Space ID, exact current
display name, and operation ID. Settings uses the same command through a typed
confirmation. Deletion removes scoped content, task roots, history, recovery,
avatar, media references, and unshared asset files. Minimal deletion receipts
and retired creation-operation identifiers prevent replay from restoring
deleted content. A durable cleanup queue spans the SQL/filesystem boundary.

The runtime drains admitted requests for the target Space before deletion and
rejects later accesses. Open views discard their deleted Space’s contexts. Windows showing the deleted
Space close, with one survivor retained when every window showed that Space.
The survivor opens its own most-recent available Space, the first listed Space,
or Welcome in that order. Its recent visits live in its window-selection record. Other Spaces retain their data and shared
asset files. Schema 9 upgrades earlier profiles and makes previously hidden
Spaces visible for explicit confirmation.
