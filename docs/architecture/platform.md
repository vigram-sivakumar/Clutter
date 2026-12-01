# Platform and native filesystem

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not change runtime behaviour to resolve a discrepancy in this draft.

## Contract summary

Platform owns OS-level I/O and watcher mechanics, not domain mutation policy. Application code depends on the filesystem interface; the Gate and Sync own domain ordering. Native file replacement, conditional expected-content intents, no-clobber operations, supported-volume refusal and authorization protect the actual physical operation. A per-path native writer lock is distinct from shared Gate/Sync scope admission and is not an external-process lock. See [persistence](persistence.md), [synchronisation](sync.md) and [durability](durability.md).

## Reconciliation before cutover

[VaultFileSystem](../../apps/app/src/core/vault/providers/VaultFileSystem.ts) declares write intents (`create`, `replace`, `upsert`, conditional `replaceIf`), raw file stat, destination collision semantics and bounded automatic destination retries. [LocalVaultProvider](../../apps/app/src/core/vault/providers/LocalFileSystem.ts), [AtomicWriteFileSystem](../../apps/app/src/core/vault/atomicWrite/AtomicWriteFileSystem.ts) and [native atomic replacement](../../apps/app/src-tauri/src/atomic_replace.rs) implement distinct boundaries. The native source explicitly documents per-path locking; the original blanket statement below that Platform has no concurrency control must be narrowed to domain policy rather than native physical safety. Preserve scope authorization, symlink/volume validation, no-clobber and outcome reporting; reconcile exact interfaces with ADR-063/069 and native tests. Do not infer external-process lock protection.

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

The following preserves the original section of the [frozen specification](../architecture-specification.md), including historical wording and examples, with relative decision links adjusted for this location. These are temporary working blocks; reconcile every API and clause before replacing the original.

## 1. Platform

### Responsibilities
Provide OS-level file I/O and change notification, with zero knowledge of vaults, pages, or folders.

### Public API

```ts
+ interface VaultFileSystem {
    exists(path: string): Promise<boolean>;
    readFile(path: string): Promise<string>;
    writeFile(path: string, content: string): Promise<void>;
    deleteFile(path: string): Promise<void>;   // hard delete: internal cleanup and rollback only (ADR-072)
    // optional (ADR-072): move to the OS Trash; the Gate's only way to permanently delete for a user. Never deletes on failure.
    trashFile?(path: string): Promise<void>;
    moveFile(from: string, to: string): Promise<void>;
    createDirectory(path: string): Promise<void>;
    readDirectory(path: string): Promise<DirectoryEntry[]>;
    // optional, read-only (ADR-038): size / birthtime / mtime for resource metadata
    stat?(path: string): Promise<VaultFileStat>;
    // optional (ADR-039 amendment): raw bytes, for saving a remote asset into the vault
    writeBinaryFile?(path: string, bytes: Uint8Array): Promise<void>;
  }

+ interface VaultFileSystemWatcher {
    start(rootPath: string): Promise<void>;
    stop(): Promise<void>;
    subscribe(listener: (event: VaultFileChange) => void): Unsubscribe;
  }

+ type VaultFileChange =
    | { kind: 'created'; path: string }
    | { kind: 'changed'; path: string }
    | { kind: 'deleted'; path: string }
    | { kind: 'moved'; from: string; to: string };
```

### Internal collaborators
`- LocalFileSystem` (Tauri fs plugin adapter), `- LocalFileSystemWatcher` (Tauri event listener + `invoke('start_vault_watcher'|'stop_vault_watcher')`), the Rust module (`vault_watcher.rs`) behind the two invoked commands.

### Lifecycle
Constructed once by the Composition Root during `bootstrap()`. `start()` is called once the Vault exists (watcher events are meaningless before there's a model to reconcile into). `stop()` is called on `Application.close()`. No other lifecycle states.

### Invariants
- `VaultFileSystem` methods are the *only* way any TypeScript code touches disk. No subsystem outside Platform calls a Tauri fs API directly.
- ADR-083: watcher events are hints, including our own echoes. The live Application passes them to Sync; path-only self-write counters cannot prove the event's origin. Sync takes the shared path admission, reads the current file and skips a replacement only when its installed content identity and file times are unchanged. A missing/coalesced echo must not hide external bytes.

### Concurrency model
No concurrency control of its own — Platform is a pass-through to OS calls. Concurrency is the Persistence Gate's and Sync's problem, not Platform's. Rename-pairing inside `vault_watcher.rs` uses a bounded 300ms correlation window (this is a Platform-internal detail, not part of the public contract — callers only ever see the resolved `moved` event).

### Ownership
Platform owns the storage seam. It must never own path-shape assumptions beyond the interface's own `string` type — any splitting/joining of path segments happens in the `VaultPath` helper (§2, Vault Ingest), not here.

### Extension points
A second backend (cloud, git-backed, etc.) is a new pair of `VaultFileSystem`/`VaultFileSystemWatcher` implementations, wired at the Composition Root. No other subsystem's code changes.

### Testing strategy
`- InMemoryVaultFileSystem` and `- FakeVaultFileSystemWatcher` (already exist) are the canonical test doubles; every subsystem above Platform tests against these, never against `LocalFileSystem`. Platform's own tests exercise the Rust rename-pairing logic directly (already covered — `vault_watcher.rs`'s test module is the model to keep extending) and a thin TS-side test that `LocalFileSystemWatcher` correctly maps Tauri events to `VaultFileChange`.

### Example
```ts
const fs = new LocalFileSystem();
await fs.writeFile('/vault/Notes/Idea.md', '# Idea\n');
// The admitted Sync owner checks actual disk identity before treating an echo as a no-op.
```

