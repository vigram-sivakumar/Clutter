import {
  type CreateDirectoryOptions,
  DestinationExistsError,
  type MoveFileOptions,
  type VaultEntry,
  type VaultFileStat,
  type VaultFileSystem,
} from '../providers/VaultFileSystem';
import { resolveLocalDuplicatePath } from '../providers/localDuplicateNaming';
import { VaultPath } from '../ingest/VaultPath';

/**
 * In-memory implementation of VaultFileSystem for tests.
 *
 * Backs files and directories with plain Maps/Sets so vault-layer tests can
 * exercise real read/write/move/delete flows without Tauri or a real disk.
 */
export class InMemoryVaultFileSystem implements VaultFileSystem {
  private readonly files = new Map<string, string>();
  private readonly directories = new Set<string>();
  /** Per-file timestamps, set on write; a file without a record (the initial files) reports the construction time. */
  private readonly times = new Map<string, { createdAt: Date; modifiedAt: Date }>();
  private readonly constructedAt = new Date();

  constructor(initialFiles: Record<string, string> = {}) {
    for (const [path, contents] of Object.entries(initialFiles)) {
      this.files.set(path, contents);
    }
  }

  async exists(path: string): Promise<boolean> {
    return this.files.has(path) || this.directories.has(path);
  }

  /**
   * Mirrors LocalFileSystem's recursive mkdir: creating a nested path also
   * creates every intermediate ancestor, so a scan starting from a shared
   * root can walk down into it via readDirectory the same way it would on
   * a real filesystem.
   *
   * Also mirrors real `mkdir`'s case-insensitive-but-case-preserving
   * behavior on macOS/Windows (empirically confirmed against APFS: `mkdir
   * Test` when `test` already exists returns success and creates nothing
   * new) — an ancestor segment that already exists under a *different*
   * case is left as-is rather than added as a second, distinct tracked
   * directory. Without this, a test creating "test" then "Test" would see
   * two independent directories, which is exactly the divergence this
   * fake filesystem exists to reproduce, not paper over.
   */
  async createDirectory(path: string, options?: CreateDirectoryOptions): Promise<void> {
    if (options?.exclusive) {
      // Mirrors `LocalVaultProvider`'s exclusive creation: anything at the name (a folder or a file, in either
      // case) refuses, and a missing parent is an error rather than being created.
      if (this.occupied(path)) {
        throw new DestinationExistsError(path);
      }
      const parent = path.slice(0, path.lastIndexOf('/'));
      if (parent && !this.findCaseInsensitiveMatch(parent, this.directories)) {
        throw new Error(`InMemoryVaultFileSystem: parent directory not found: ${parent}`);
      }
      this.directories.add(path);
      return;
    }

    const segments = path.split('/');

    for (let i = 1; i <= segments.length; i++) {
      const ancestor = segments.slice(0, i).join('/');

      if (ancestor && !this.findCaseInsensitiveMatch(ancestor, this.directories)) {
        this.directories.add(ancestor);
      }
    }
  }

  /**
   * Same case-collapsing as createDirectory() above, but for individual
   * files — mirrors real `writeFile`'s behavior for a case-variant of an
   * already-existing path: it silently writes into the *existing* file,
   * not a new one (empirically confirmed: writing to "Test/.folder.md"
   * when only "test/.folder.md" exists overwrites the latter). Resolving
   * to the already-tracked key (rather than the caller's casing) is what
   * makes that corruption reproducible in a test — a Gate write meant for
   * a "new" case-variant folder observably clobbers the original's file.
   */
  private findCaseInsensitiveMatch(
    path: string,
    keys: Iterable<string>
  ): string | undefined {
    for (const key of keys) {
      if (VaultPath.equalsCaseInsensitive(key, path)) {
        return key;
      }
    }

    return undefined;
  }

  async readDirectory(path: string): Promise<VaultEntry[]> {
    const prefix = path.endsWith('/') ? path : `${path}/`;
    const entries: VaultEntry[] = [];

    for (const filePath of this.files.keys()) {
      if (filePath.startsWith(prefix) && !filePath.slice(prefix.length).includes('/')) {
        entries.push({
          name: filePath.slice(prefix.length),
          path: filePath,
          isDirectory: false,
        });
      }
    }

    for (const dirPath of this.directories) {
      if (dirPath.startsWith(prefix) && !dirPath.slice(prefix.length).includes('/')) {
        entries.push({
          name: dirPath.slice(prefix.length),
          path: dirPath,
          isDirectory: true,
        });
      }
    }

    return entries;
  }

  async readFile(path: string): Promise<string> {
    const contents = this.files.get(path);

    if (contents === undefined) {
      throw new Error(`InMemoryVaultFileSystem: file not found: ${path}`);
    }

    return contents;
  }

  /**
   * Also case-collapsing, for the same empirically-confirmed reason as
   * createDirectory() above: writing "Test/.folder.md" when only
   * "test/.folder.md" is tracked overwrites the existing key rather than
   * creating a second one — this is the exact mechanism by which a Gate
   * create-folder write can silently corrupt a pre-existing case-variant
   * folder's metadata.
   */
  async writeFile(path: string, contents: string): Promise<void> {
    const existingKey = this.findCaseInsensitiveMatch(path, this.files.keys());

    const key = existingKey ?? path;
    const now = new Date();
    const previous = this.times.get(key);

    this.files.set(key, contents);
    this.times.set(key, { createdAt: previous?.createdAt ?? now, modifiedAt: now });
  }

  /** Mirrors a real `stat`: size in UTF-8 bytes, plus the recorded (or default) timestamps. Throws for a missing file. */
  async stat(path: string): Promise<VaultFileStat> {
    const contents = this.files.get(path);

    if (contents === undefined) {
      throw new Error(`InMemoryVaultFileSystem: file not found: ${path}`);
    }

    const times = this.times.get(path);

    return {
      size: new TextEncoder().encode(contents).length,
      createdAt: times?.createdAt ?? this.constructedAt,
      modifiedAt: times?.modifiedAt ?? this.constructedAt,
    };
  }

  /**
   * Whether anything — a file or a folder — is at `path`, ignoring case like the real volume does (`Photo.png` and
   * `photo.png` are one name on APFS).
   */
  private occupied(path: string): boolean {
    return (
      this.findCaseInsensitiveMatch(path, this.files.keys()) !== undefined ||
      this.findCaseInsensitiveMatch(path, this.directories) !== undefined
    );
  }

  /**
   * Writes bytes as exact byte-valued code units, so a test can read back the original bytes. Mirrors
   * `LocalVaultProvider.writeBinaryFile`: it never replaces, so something already at the path throws
   * `DestinationExistsError` and keeps its contents.
   */
  async writeBinaryFile(path: string, bytes: Uint8Array): Promise<void> {
    if (this.occupied(path)) {
      throw new DestinationExistsError(path);
    }

    // TextDecoder('latin1') follows the WHATWG windows-1252 alias on
    // conforming hosts, so bytes 0x80–0x9F can become unrelated code points.
    // Store a reversible byte string, independent of the host ICU build.
    // Use bounded chunks to avoid a spread-argument limit on large assets.
    let contents = '';
    for (let offset = 0; offset < bytes.length; offset += 8192) {
      contents += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    }
    await this.writeFile(path, contents);
  }

  /** Reads back what `writeBinaryFile` stored. */
  async readBinaryFile(path: string): Promise<Uint8Array> {
    const contents = await this.readFile(path);

    return Uint8Array.from(contents, (character) => character.charCodeAt(0) & 0xff);
  }

  /** Test helper: pins a file's reported timestamps. */
  setFileTimes(path: string, times: { createdAt: Date; modifiedAt: Date }): void {
    this.times.set(path, times);
  }

  /**
   * Deletes a file, or a directory, matching real filesystem rmdir/unlink
   * semantics: a directory with anything still tracked under it throws
   * unless `{ recursive: true }` is passed (mirrors LocalFileSystem's
   * `remove(path, { recursive })` — real disk rejects a non-empty
   * directory the same way, which is exactly the ENOTEMPTY class of bug
   * this fidelity exists to reproduce in tests rather than paper over).
   */
  async deleteFile(path: string, options?: { recursive?: boolean }): Promise<void> {
    if (this.files.has(path)) {
      this.files.delete(path);
      return;
    }

    if (this.directories.has(path)) {
      if (options?.recursive) {
        this.removeRecursively(path);
        return;
      }

      if (this.hasChildren(path)) {
        throw new Error(`InMemoryVaultFileSystem: directory not empty: ${path}`);
      }

      this.directories.delete(path);
      return;
    }

    throw new Error(`InMemoryVaultFileSystem: path not found: ${path}`);
  }

  /** Every path handed to `trashFile`, in order: what the user's Trash would hold. */
  readonly trashed: string[] = [];

  /**
   * Stands in for the operating system's Trash (ADR-072): the entry, and everything under a directory, leaves the
   * tree, and the path is recorded in `trashed`. A directory needs no `recursive` flag, as with the real Trash. A
   * path that is not there rejects, as the real one does.
   */
  async trashFile(path: string): Promise<void> {
    if (this.files.has(path)) {
      this.files.delete(path);
    } else if (this.directories.has(path)) {
      this.removeRecursively(path);
    } else {
      throw new Error(`InMemoryVaultFileSystem: path not found: ${path}`);
    }

    this.trashed.push(path);
  }

  private hasChildren(path: string): boolean {
    const prefix = `${path}/`;

    for (const filePath of this.files.keys()) {
      if (filePath.startsWith(prefix)) {
        return true;
      }
    }

    for (const dirPath of this.directories) {
      if (dirPath.startsWith(prefix)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Moves a file, or a directory and everything nested inside it (ADR-024
   * — mirrors LocalFileSystem.moveFile()'s real behavior: an OS-level
   * rename of a directory implicitly changes every descendant path too,
   * since they're resolved relative to it). Renaming/moving a directory
   * without cascading its contents' tracked paths would leave this double
   * silently out of sync with what Vault.moveFolder() computes for the
   * same operation.
   */
  async moveFile(sourcePath: string, destinationPath: string, options?: MoveFileOptions): Promise<void> {
    if (
      options?.noClobber &&
      (this.files.has(sourcePath) || this.directories.has(sourcePath)) &&
      (this.files.has(destinationPath) || this.directories.has(destinationPath))
    ) {
      throw new DestinationExistsError(destinationPath);
    }

    if (this.files.has(sourcePath)) {
      const contents = this.files.get(sourcePath)!;
      this.files.delete(sourcePath);
      this.files.set(destinationPath, contents);
      return;
    }

    if (this.directories.has(sourcePath)) {
      const prefix = `${sourcePath}/`;

      for (const filePath of [...this.files.keys()]) {
        if (filePath.startsWith(prefix)) {
          const contents = this.files.get(filePath)!;
          this.files.delete(filePath);
          this.files.set(destinationPath + filePath.slice(sourcePath.length), contents);
        }
      }

      for (const dirPath of [...this.directories]) {
        if (dirPath === sourcePath || dirPath.startsWith(prefix)) {
          this.directories.delete(dirPath);
          this.directories.add(destinationPath + dirPath.slice(sourcePath.length));
        }
      }

      return;
    }

    throw new Error(`InMemoryVaultFileSystem: path not found: ${sourcePath}`);
  }

  async copyFile(
    sourceAbsolutePath: string,
    destinationAbsolutePath: string
  ): Promise<void> {
    const contents = this.files.get(sourceAbsolutePath);

    if (contents === undefined) {
      throw new Error(
        `InMemoryVaultFileSystem: source file not found: ${sourceAbsolutePath}`
      );
    }

    // Mirrors `LocalVaultProvider.copyFile`: never replaces, and the source is left as it was.
    if (this.occupied(destinationAbsolutePath)) {
      throw new DestinationExistsError(destinationAbsolutePath);
    }

    this.files.set(destinationAbsolutePath, contents);
  }

  /**
   * Mirrors LocalFileSystem.duplicate() exactly (ADR-029): the same shared
   * fallback naming decision (resolveLocalDuplicatePath), then a plain
   * structural copy — a file's bytes, or an empty directory — at the
   * resolved path.
   */
  async duplicate(sourcePath: string, kind: 'file' | 'directory'): Promise<string> {
    const destinationPath = await resolveLocalDuplicatePath(this, sourcePath, kind);

    if (kind === 'directory') {
      await this.createDirectory(destinationPath, { exclusive: true });
    } else {
      const contents = await this.readFile(sourcePath);
      await this.writeFile(destinationPath, contents);
    }

    return destinationPath;
  }

  /**
   * Test-only helper to seed or inspect file contents without going through
   * the async VaultFileSystem contract.
   */
  seedFile(path: string, contents: string): void {
    this.files.set(path, contents);
  }

  /**
   * Test-only helper simulating a bulk external deletion: removes a file or
   * an entire directory subtree from the fake filesystem synchronously, in
   * one call, so a test can set up "disk state after everything under this
   * path vanished" before emitting whatever single watcher event shape
   * (an individual `deleted`, or a single directory-level `changed`) is
   * under test — without needing one deleteFile() call per descendant.
   */
  removeRecursively(path: string): void {
    this.files.delete(path);
    this.directories.delete(path);

    const prefix = `${path}/`;

    for (const filePath of [...this.files.keys()]) {
      if (filePath.startsWith(prefix)) {
        this.files.delete(filePath);
      }
    }

    for (const dirPath of [...this.directories]) {
      if (dirPath.startsWith(prefix)) {
        this.directories.delete(dirPath);
      }
    }
  }

  getFileSync(path: string): string | undefined {
    return this.files.get(path);
  }

  hasFileSync(path: string): boolean {
    return this.files.has(path);
  }
}
