# Clutter — Durability Model

> **Relocated guarantee record.** [Original context](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/durability-model.md) · [Exact archive](../archive/legacy/durability-model.md). This retains all original guarantees and exclusions. Read [durability and recovery](durability.md) and [document lifecycle](document-lifecycle.md) for later accepted amendments: scalar title/description commits are facade-owned, CM6 editor undo exists but saved-content history does not, legacy self-write suppression is retired, and later ADR-082/083/084 define current admission and publication. Historical statements about unverified native behavior refer to their original date, not a current verification verdict. Applicable original guarantees remain in force; no new guarantee is made by relocation.

## Purpose and scope

This document defines the durability vocabulary Clutter's architecture already implements, so that future ADRs and implementation work can refer to a specific stage by name instead of re-deriving what "saved" means each time the question comes up.

**This is not an ADR.** It makes no decision, proposes no feature, and changes no code. It is a precise description of guarantees the current, frozen architecture (`docs/architecture/frozen-specification.md`) already makes — and, equally precisely, guarantees it does not make. This revision reflects ADR-062's separate crash-recovery safety net and ADR-063's in-force atomic writer. Future version history and cloud sync remain outside this model.

**How to use this document:** a future ADR proposing a change to persistence, editing, or sync behavior should state which stage(s) it affects, using the names below, and whether it changes that stage's guarantee or adds a new one. "This strengthens Durable's guarantee against power loss" or "this adds a new stage between Committed and Durable" are the kinds of statements this vocabulary exists to make possible.

---

## Stage 1: Committed

**What enters this stage:** a user-authored or app-initiated edit (title or body) that has been committed to a `DocumentSession` via `DocumentSession.commit(transaction)`, producing a new immutable `DocumentRevision`. Per [ADR-031](../adr/031-app-initiated-body-mutation-routing.md), a body mutation the app itself computes and applies — task completion/reopening, a formatting command, a bulk transform, an AI-assisted edit — enters at this exact stage, through this exact call, whenever `PageOperations.mutateBody()` finds an open session for the target page: it calls `PageOperations.commitEdit(pageId, transform(session.currentRevision.markdown))` — the identical method (and therefore the identical `commit()` call plus autosave-arming `SaveCoordinator.scheduleSave()` step) a keystroke-originated edit already goes through. There is no separate stage, guarantee, or persistence trigger for a programmatic commit versus a typed one. Content sitting in an unfocused, uncommitted editor buffer (raw keystrokes not yet blurred/committed) has not yet entered this stage at all — it exists only in the DOM, with no guarantee whatsoever.

**Guarantee provided:** the edit is captured as the session's current, authoritative in-memory state — `session.currentRevision` reflects it, and any subscriber to that session (`session.subscribe`) observes it. Within the running application process, for as long as it keeps running, this is the true state of the document.

**Explicitly does not guarantee:**
- Survival of an application crash, an OS crash, or power loss merely by committing — the commit itself is in memory. The separate recovery journal can protect a completed snapshot, as described below.
- That disk space, permissions, or any other precondition for eventually writing this content actually holds — commit succeeds unconditionally, regardless of whether a subsequent write could ever succeed.
- Recoverability of what a commit overwrote — there is no history of prior revisions retained past the current and last-saved pointers; a destructive edit committed here is, from this stage's perspective, indistinguishable from any other edit.

**Owning subsystem:** `DocumentEditing` (`DocumentSession`, `DocumentRevision`, `DocumentRegistry`) — per its own contract, this subsystem owns only the live edit buffer and has no knowledge of `Page`, `Vault`, or whether the id it's tracking is backed by anything durable.

**Future capabilities that belong outside this stage, not inside it:**
- **Undo/redo** would consume the sequence of `DocumentRevision`s this stage already produces, but does not exist today — only the current and last-saved revision are retained, not a log. `DocumentRevision`'s own documentation names undo/redo as an anticipated consumer of the immutable-revision concept, not something this stage currently provides.
- **Crash recovery (ADR-062)** is a separate app-data safety net, not a second vault write path. Unsaved body/title/description snapshots are session-tagged and written by temp-file/rename, on a 1 s debounce and 2 s maximum-wait schedule (plus write time), with additional navigation, switch and shutdown triggers. Only a completed, readable snapshot is recoverable; later edits, failed snapshots and power-loss survival are not guaranteed. Startup classifies records against the vault and offers recovery; nothing is applied automatically. A conflict or missing note is recovered as a new note rather than overwriting disk. The journal is not version history or the source of truth. ADR-063 retains recovery while a committed save's durability is unconfirmed.

---

## Stage 2: Durable

**What enters this stage:** a committed revision's markdown (from Committed), or a metadata patch, passed to the Persistence Gate (`PagePersistenceCoordinator`) and run through `writeParseRebuildReplace` — write to disk, re-parse exactly what was written, rebuild the `Page`, replace it in `Vault`.

**Guarantee provided:** [ADR-063](../adr/063-atomic-vault-saves.md) is in force. Desktop vault text saves use the native atomic writer, replacing the whole file on supported volumes with explicit create/replace/expected-content intents. The Gate parses and rebuilds from the committed content, and the Vault reflects the installed revision. There is no in-place text-write fallback. The writer distinguishes not committed, committed with confirmed or unconfirmed durability, and uncertain outcomes. A not-committed save stays dirty; a committed save with unconfirmed durability is installed and marked saved but retains its recovery protection while flush-only confirmation runs. An uncertain save stays dirty and must be inspected before another write; it cannot be blindly retried. See ADR-063 decision 13 for exact handling and recovery cleanup.

**Explicitly does not guarantee:**
- Absolute physical durability — native flushes are requested and reported; power-loss survival is not proven. An unconfirmed flush does not justify rewriting an installed revision. Ordinary local APFS is the supported location; cloud-managed folders remain unverified (ADR-063).
- Atomicity across multiple files or an entire move/archive workflow — the native writer replaces one file atomically. A multi-step operation still has intermediate states and existing reconciliation/recovery rules.
- Detection of filesystem-level corruption — there are no checksums; bytes read back as valid are trusted as valid, regardless of whether the underlying storage silently corrupted them.
- Recoverability from deletion — `deleteFile` is a direct filesystem unlink (`delete_path`), kept for internal cleanup and rollback (temporary files, a failed duplicate): once it completes, this stage provides no path back. A user's permanent delete no longer uses it: since ADR-072 the Persistence Gate calls `trashFile`, which moves the item to the macOS Trash (`NSFileManager trashItemAtURL`), where the user can recover it in Finder (with Put Back). That recovery is the operating system's, not an app-owned trash or version history, and it is out of this stage's guarantee: Clutter does not track, expose or restore it. A failed move to the Trash leaves the item where it was and never becomes a hard delete. (`archive` remains a distinct, deliberately softer operation that moves within the Space.) Behaviour inside the App Sandbox is not yet verified (ADR-072).
- General concurrent-writer conflict resolution — the Gate checks expected content, refuses changed-on-disk saves and inspects uncertain outcomes. External applications do not take Clutter's native lock; the final check-to-rename window remains (ADR-063). Sync reconciles actual disk state; it is not a merge engine.

**Owning subsystem:** the Persistence Gate (`PagePersistenceCoordinator`), backed by `Platform` (`VaultFileSystem`) for the actual write and `Vault` for the resulting in-memory state. This is also the sole write path for page/folder content — no other subsystem writes to disk or mutates `Vault` in response to an app-initiated action.

**Future capabilities that belong outside this stage, not inside it:**
- **Version history / snapshots** would consume revisions that reach this stage (analogous to how Ulysses' Snapshots and Notion's page history sit on top of, and are triggered independently from, their respective save mechanisms) but no retained history exists today — once a page is replaced in `Vault`, its prior on-disk state is not kept anywhere by this stage.
- **Cloud sync** is a separate, later stage this one would eventually feed into — Durable's guarantee is local-disk durability only and says nothing about any second copy existing anywhere.

---

## Stage 3: Reconciled

**What enters this stage:** a filesystem event (including echoes), or a known-path/acknowledged-partial-relocation reconciliation request. ADR-083 admits the actual affected paths, and Sync checks current disk identity rather than trusting the event's origin. Identical installed page bytes and file times are a no-op; a different fingerprint or times are reconciled.

**Guarantee provided:** `Vault`'s in-memory model will come to match what the filesystem watcher reports for a given path, using the same trusted parse/rebuild logic the Gate's own writes use — not a separate, independently-trustworthy path. This is a consistency guarantee about `Vault`, not an additional durability guarantee about content: it cannot make anything more durable than Durable already made it, and if this stage never runs at all, whatever is on disk is still exactly as durable — `Vault` would simply be stale about it.

**Explicitly does not guarantee:**
- Resolution of a genuine write race — the admitted observation of installed content identity avoids redundant exact echoes, not the broader problem of two external writers producing different content for the same path in the same narrow window. Expected-content protection and uncertain-write inspection narrow and handle specific races (ADR-063); they do not provide general automatic merge or eliminate the final external-writer race.
- Recovery of content lost to an external tool's own failure (a crashed external editor, a failed sync client writing to the vault) — a write that never reaches disk produces no watcher event and nothing for this stage to reconcile.
- Content recovery from an externally-deleted file — this stage will correctly remove `Vault`'s now-stale entry (preventing an internally inconsistent state), but provides no path to recover what was deleted.
- Anything about a *second* copy of the vault on another device — this stage reconciles one local filesystem against one local `Vault`; it has no concept of a remote counterpart.

**Owning subsystem:** `Sync` (`VaultSyncService`), backed by Platform's watcher and the shared ADR-083 path admission with the Persistence Gate. The live composition no longer uses path-only suppression; the legacy constructor/fixtures are transitional.

**Future capabilities that belong outside this stage, not inside it:**
- **Cloud sync** is not this stage under a different name. Today's `Sync` reconciles *local* filesystem changes made by *other local processes* against `Vault`. A cloud-sync layer would be an additional, later stage reconciling this device's `Vault` against a remote copy — a different problem (network partitions, multi-device conflicts, a genuine second source of truth) than this stage solves, even though both would be named "sync" colloquially. Conflating the two in future design conversations is the specific confusion this document exists to prevent.
- **True conflict resolution** (as opposed to echo suppression) belongs to whichever future capability — local or cloud — actually takes on the "two writers, different content, same path" problem. Nothing today has taken it on.

---

## Named gaps: capabilities with no stage today

These do not extend an existing stage — they would each be a new stage, or a property added to an existing one, and neither is proposed here. Listed for completeness, because a durability model that omits what's missing would misstate the guarantees above by implication.

- **Recoverable** (undo, version history): no stage today retains anything beyond the current and last-saved revision. A destructive edit that reaches Durable is exactly as permanent as any other edit that reaches Durable — there is no separate, coarser-grained checkpoint to fall back to, unlike Notion's or Ulysses' explicitly separate version-history mechanisms.
- **Cloud-synced**: no stage today has any concept of a copy of the vault existing anywhere other than this device's local filesystem. Single-device loss (device destroyed, stolen, or its disk failing) is unrecoverable by anything in this architecture, by design absence rather than by a stated, accepted trade-off — worth naming as a gap distinct from Committed's *deliberately* accepted in-memory-only trade-off.

---

## Summary

| Stage | Owns | Guarantees | Explicitly does not guarantee |
|---|---|---|---|
| **Committed** | `DocumentEditing` | Current state within the running process | Crash/power-loss survival from the commit alone; saved-content history |
| **Durable** | Persistence Gate + `Vault` + native atomic writer | Whole-file atomic replacement on supported volumes; committed content reflected in Vault; explicit durability outcome and inspection/recovery for uncertain saves | Absolute power-loss survival; multi-file atomicity; corruption detection; general conflict resolution |
| **Reconciled** | `Sync` | `Vault` eventually matches disk for externally-made changes | Genuine write-race resolution; external tool's own data loss; content recovery from external delete; anything cross-device |
| Separate recovery safety net | `RecoveryJournal` / ADR-062 | Completed unsaved snapshots offered at startup; retained through unconfirmed durability | Newer unsnapshotted edits, power-loss survival, retained saved history |
| *(gap)* Version history | — none — | — | Saved-content history |
| *(gap)* Cloud-synced | — none — | — | Any copy of the vault beyond this device |
