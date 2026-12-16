# Platform and native filesystem

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not change runtime behaviour to resolve a discrepancy in this draft.

## Contract summary

Platform owns OS-level I/O and watcher mechanics, not domain mutation policy. Application code depends on the filesystem interface; the Gate and Sync own domain ordering. Native file replacement, conditional expected-content intents, no-clobber operations, supported-volume refusal and authorization protect the actual physical operation. A per-path native writer lock is distinct from shared Gate/Sync scope admission and is not an external-process lock. See [persistence](persistence.md), [synchronisation](sync.md) and [durability](durability.md).

## Reconciliation before cutover

[VaultFileSystem](../../apps/app/src/core/vault/providers/VaultFileSystem.ts) declares write intents (`create`, `replace`, `upsert`, conditional `replaceIf`), raw file stat, destination collision semantics and bounded automatic destination retries. [LocalVaultProvider](../../apps/app/src/core/vault/providers/LocalFileSystem.ts), [AtomicWriteFileSystem](../../apps/app/src/core/vault/atomic-write/AtomicWriteFileSystem.ts) and [native atomic replacement](../../apps/app/src-tauri/src/atomic_replace.rs) implement distinct boundaries. The native source explicitly documents per-path locking; the original blanket statement below that Platform has no concurrency control must be narrowed to domain policy rather than native physical safety. Preserve scope authorization, symlink/volume validation, no-clobber and outcome reporting; reconcile exact interfaces with ADR-063/069 and native tests. Do not infer external-process lock protection.

## Current filesystem interface and physical-operation boundary

The actual [VaultFileSystem.ts](../../apps/app/src/core/vault/providers/VaultFileSystem.ts) is the infrastructure contract, not the old minimal API sample. It declares:

| Operation | Signature / boundary |
| --- | --- |
| Probe and read | exists(path): Promise<boolean>; readDirectory(path): Promise<VaultEntry[]>; readFile(path): Promise<string> |
| Directory | createDirectory(path, options?: CreateDirectoryOptions): Promise<void> |
| Text | writeFile(path, contents, intent?: VaultWriteIntent): Promise<void> |
| Internal cleanup | deleteFile(path, { recursive? }?): Promise<void> |
| User permanent deletion | optional trashFile(path): Promise<void>; always through trashThrough |
| Move | moveFile(sourcePath, destinationPath, options?: MoveFileOptions): Promise<void> |
| Copy | copyFile(sourceAbsolutePath, destinationAbsolutePath): Promise<void> |
| Duplicate | optional duplicate(sourcePath, kind: 'file' or 'directory'): Promise<string> |
| Metadata | optional stat(path): Promise<VaultFileStat> |
| Binary | optional writeBinaryFile(path, bytes): Promise<void>; readBinaryFile(path): Promise<Uint8Array> |

VaultEntry is name/path/isDirectory. VaultFileStat carries byte size and nullable Date birth/modification times; no fabricated timestamps. writesAreAtomic is optional capability evidence, not a guarantee that every provider or web fixture supports native durable replacement.

CreateDirectoryOptions.exclusive means create exactly one directory, refuse any existing entry and never create missing parent; default directory creation is idempotent and recursive. MoveFileOptions.noClobber means atomically refuse destination occupation rather than preflight exists; ordinary rename may replace. Copy and binary creation must never overwrite. DestinationExistsError carries destinationPath and EEXIST. retryDestinationCollision defaults to eight attempts and only retries that typed collision, with a newly calculated destination; never automatically suffix a user-selected exact destination or hide restore conflict. The optional provider duplicate primitive retains its file/directory type even though the product only authorizes Note Duplicate (ADR-028/029); no new folder Duplicate capability follows.

VaultWriteIntent is create, replace, upsert or replaceIf exact text. The caller supplies intent, not an existence probe. Replace never recreates a deleted note, create refuses occupied path, upsert is reserved for app-state/appropriate folder metadata, conditional replacement requires matching actual bytes. The interface comments describe weaker test/browser/plugin provider semantics; they are not permission to downgrade the in-force native text-write contract. Desktop safety is governed by ADR-063/069 and native implementation. trashThrough rejects if Trash unsupported; no hard-delete fallback. Native/provider locks and checks implement physical safety; shared admitted scope and domain ordering are Gate/Sync policy, not additional Platform business logic.

Exact provider-specific authorization, native outcome union, filesystem error mapping and test matrix still require review. The source interface has been read, no physical operation or test executed.

## Existing specification extraction

The former temporary extraction is now a direct reference to the full relocated binding specification. All original clauses, diagrams, examples and applicable amendments remain there; the source crosswalk in this page does not supersede an accepted decision. Consult the original sections together with later accepted ADRs:

- [1. Platform](frozen-specification.md#1-platform)

## Native atomic replacement and command contract

The active [native commands](../../apps/app/src-tauri/src/atomic_commands.rs), [replacement implementation](../../apps/app/src-tauri/src/atomic_replace.rs) and [TypeScript wire contract](../../apps/app/src/core/vault/atomic-write/AtomicWriteContract.ts) implement ADR-063. Their old unwired/experimental file-header comments are historical, not current activation state. [createAtomicWriteStack](../../apps/app/src/core/vault/atomic-write/createAtomicWriteStack.ts) constructs the native writer, AtomicWriteFileSystem and DurabilityTracker; absent/forbidden IPC registration refuses readiness, not a switch to the truncating plugin. Registration probe is not proof that a particular path is authorized. Space grant restoration is best effort, and actual native authorization remains mandatory.

Native request authorization: main webview, absolute existing directory root within runtime fs scope, real .clutter directory, absolute target within runtime scope, canonical target parent within canonical root. Root and marker narrow authorization; neither grants authority. The static plugin HOME scope is not the native runtime grant. No backend-open-Space registry or arbitrary caller-supplied volume allowlist is implied. Preserve the later security/authorization amendments, actual path checks and separate direct/Store channel permissions.

Physical sequence: validate target and explicit intent/volume; create unique same-directory .clutter-tmp file; write full bytes; preserve and verify existing metadata (mode, ownership, flags, ACL/xattr and birth-time policies); set modification time; flush completed temporary file; recheck current target/conditional content; atomically rename; flush parent; clean up only operation-owned artifacts. Existing replacement uses rename; creation uses RENAME_EXCL, never downgrades to overwriting rename. A refused exclusive create stays create. APFS is the only production supported filesystem; ADR-069 replaces the disk-space probe with volume-type resource value, not the APFS restriction. F_FULLFSYNC is the strongest request, with supported fsync fallback explicitly reported as unconfirmed. No torn visible replacement is the intended local guarantee, not proof against hardware/power failure. Inode changes and old open handles/hard links do not follow the new inode.

Native per-path lock covers write, inspect and flush confirmation, using canonical case-folded path. The native source explicitly records that Unicode normalization-equivalent path spellings are not folded by this lock; retain that limitation and scanner spelling. This lock is not the Gate's identity queue, shared admission lease, or protection across independent processes. Conditional final comparison narrows, but does not eliminate, the race with unrelated writers. No RENAME_SWAP rollback design. After a rename error the native writer classifies from temp/target identity evidence, not the error string: temp still under its name means this operation did not install it; temp identity at target with temp name cleared means installed; unresolved observation means uncertain. Never assume an unacknowledged operation is safe to replay.

See [durability outcome matrix](durability.md#exact-native-outcome-and-retry-policy) for caller handling. Existing regression sources: [wire contract](../../apps/app/src/core/vault/atomic-write/AtomicWriteContract.test.ts), [native IPC adapter](../../apps/app/src/core/vault/atomic-write/NativeAtomicVaultWriter.test.ts), [stack readiness](../../apps/app/src/core/vault/atomic-write/createAtomicWriteStack.test.ts), [atomic provider](../../apps/app/src/core/vault/atomic-write/AtomicWriteFileSystem.test.ts), and native test modules in the commands/replacement files. The real native verification evidence and its limits stay in ADR-063 and the release/architecture ledgers; these tests were not run in the documentation pass.
