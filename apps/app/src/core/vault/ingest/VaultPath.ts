/**
 * The one place path-string semantics live outside `platform/` — per
 * ARCHITECTURE_RULES.md rule 10. A pure value object: it knows only how to
 * interpret a path string, nothing about the filesystem, `Vault`, ids,
 * `Page`/`Folder`, metadata, persistence, or any other business rule. Every
 * method takes plain strings and returns plain strings/booleans.
 *
 * Future extension point: a `.folder.md` sibling-metadata-file path (e.g.
 * for a folder's own metadata file, or an eventual vault-root metadata
 * file) is pure path composition and belongs here when that work is
 * scheduled — not as an ad hoc string concatenation at whichever call site
 * needs it first.
 */
export class VaultPath {
  static filename(path: string): string {
    const lastSlashIndex = path.lastIndexOf('/');
    return lastSlashIndex >= 0 ? path.slice(lastSlashIndex + 1) : path;
  }

  static parentDirectory(path: string): string {
    const lastSlashIndex = path.lastIndexOf('/');
    return lastSlashIndex >= 0 ? path.slice(0, lastSlashIndex) : '';
  }

  /**
   * The one spelling two paths are compared in when they must name the same entry but come from different
   * places (a stored `originalPath`, an archive record, a path derived from an archived folder, a path composed
   * from a link). Unicode NFC, `\\` read as `/`, repeated separators collapsed, no trailing separator. Case is
   * kept: lookups by path (`getPageByPath` and the rest) are case-sensitive, and so is this.
   */
  static normalizeForMatch(path: string): string {
    return path.normalize('NFC').replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/(.)\/+$/, '$1');
  }

  /** Literal slash-delimited segments, without normalization or loss of empty segments. */
  static literalSegments(path: string): string[] {
    return path.split('/');
  }

  /** A literal relative path has no empty, current-directory or parent-directory segment. */
  static hasCanonicalRelativeSegments(path: string): boolean {
    return this.literalSegments(path).every(segment => segment !== '' && segment !== '.' && segment !== '..');
  }

  static isDescendantOf(path: string, ancestorPath: string): boolean {
    return path.startsWith(`${ancestorPath}/`);
  }

  /**
   * `path` relative to `root` (e.g. `/vault/Assets/hero.png` + `/vault` ->
   * `Assets/hero.png`) — the inverse of the `${root}/${relative}` join
   * already scattered at call sites like `Vault.getReservedFolder`/
   * `isReservedTopLevelFolderPath`. Returns `path` unchanged if it isn't
   * actually rooted under `root`, rather than producing a nonsensical
   * slice.
   */
  static relativeTo(path: string, root: string): string {
    return this.isDescendantOf(path, root) ? path.slice(root.length + 1) : path;
  }

  /**
   * `path` with its extension (per `extension()`) removed, preserving
   * every directory segment — unlike `pageName()`/`stemName()`, which both
   * discard the directory because their only callers ever needed the bare
   * filename for display. A canonical WikiLink target
   * (`docs/decisions/editor-decision-log.md`'s "vault-relative, no
   * extension") needs the full relative path with `.md` stripped, e.g.
   * `Projects/Roadmap.md` -> `Projects/Roadmap`, so this keeps everything
   * before the extension rather than re-deriving just the filename.
   */
  static withoutExtension(path: string): string {
    const extension = this.extension(path);
    return extension ? path.slice(0, -extension.length) : path;
  }

  /**
   * Whether two paths refer to the same filesystem entry on a
   * case-insensitive (but case-preserving) filesystem — the default for
   * both macOS (APFS) and Windows (NTFS), which LocalVaultProvider writes
   * to. `mkdir`/`writeFile` for a path differing from an existing one only
   * in case silently resolves to the *same* directory/file on disk rather
   * than erroring or creating a second entry — every place Vault decides
   * whether a candidate path collides with an existing one must ask this
   * question, not raw `===`, or a case-variant "new" folder/page silently
   * reuses (and can corrupt) an existing one's on-disk content while the
   * in-memory Vault projection ends up with two separate records for what
   * is physically one entry. `toLowerCase()` mirrors the ASCII-only
   * identity fold `normalizeTagName()` already uses for the same class of
   * problem (Tag.ts) — this codebase's existing precedent for "the domain
   * treats X as case-insensitive," not a new convention.
   */
  static equalsCaseInsensitive(a: string, b: string): boolean {
    return VaultPath.caseInsensitiveKey(a) === VaultPath.caseInsensitiveKey(b);
  }

  /** Same folding as equalsCaseInsensitive, for disposable collision lookup tables. */
  static caseInsensitiveKey(path: string): string {
    return path.toLowerCase();
  }

  /**
   * A page's display name — its filename, minus a trailing `.md` — derived
   * from its path the same way everywhere it's needed: PageBuilder (initial
   * scan), PageOperations (a still-unpersisted draft's default title), and
   * Vault.updatePagePath (recomputed after a move or rename). One
   * implementation, not three (rule 4).
   */
  static pageName(path: string): string {
    const fileName = this.filename(path);
    return fileName.endsWith('.md') ? fileName.slice(0, -3) : fileName;
  }

  /**
   * A file's extension, lowercased and including the leading dot (e.g.
   * `.png`), or `''` if the filename has none. A leading dot with nothing
   * before it (`.gitignore`, `.folder`) is not an extension. Used to
   * classify a vault entry by file type (SupportedResourceKind) without
   * scattering ad hoc suffix checks at each call site (rule 9).
   */
  static extension(path: string): string {
    const fileName = this.filename(path);
    const dotIndex = fileName.lastIndexOf('.');
    return dotIndex > 0 ? fileName.slice(dotIndex).toLowerCase() : '';
  }

  /**
   * A file's display name minus its own extension (as defined by
   * extension() above) — the generic, any-extension counterpart to
   * pageName()'s `.md`-specific stripping. A filename with no extension
   * (extension() returns '') is returned unchanged, same as pageName()
   * would leave a non-`.md` filename unchanged.
   *
   * Used by VaultResource's own rename/archive path resolvers
   * (MoveService), which must never hardcode `.md` the way pageName()
   * does — a resource's extension varies (`.png`, `.pdf`, ...) and must be
   * preserved, never assumed.
   */
  static stemName(path: string): string {
    const fileName = this.filename(path);
    const extension = this.extension(path);

    return extension ? fileName.slice(0, -extension.length) : fileName;
  }
}
