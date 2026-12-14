import type { EditorHistorySnapshot } from './createEditorView';

/** Session-lifetime per-page undo/redo history and selection. Only an
 * unchanged document may restore its snapshot. Page navigation owns
 * scroll separately: every destination starts at the top. */
export interface CachedEditorSession {
  readonly history: EditorHistorySnapshot;
}

const cache = new Map<string, CachedEditorSession>();

/**
 * Looks up a page's cached session (from a prior `setCachedEditorSession`
 * call, at that page's last unmount). `undefined` means "no cache entry"
 * — the caller falls back to creating a fresh editor state.
 */
export function getCachedEditorSession(pageId: string): CachedEditorSession | undefined {
  return cache.get(pageId);
}

/**
 * Stores a page's session (history and selection) for later restoration —
 * called from `MarkdownEditor`'s mount-effect cleanup, right before
 * `view.destroy()`.
 */
export function setCachedEditorSession(pageId: string, session: CachedEditorSession): void {
  cache.set(pageId, session);
}

/**
 * Drops a page's cached session outright — called when a page is permanently
 * deleted (the one truly destructive, non-reversible page action; archive
 * and restore deliberately do *not* call this, since an archived page can
 * come back and its prior editing session is still meaningful history to
 * have). The app layer's `useDeletedPageEditorCacheCleanup` calls it for
 * every permanent-delete path (a single note, a folder's subtree, Empty
 * archive, the automatic cleanup), only after the delete succeeded: this
 * feature-layer cache module cannot be imported from `core/application`
 * without pointing the dependency direction this codebase enforces the
 * wrong way, so `Application` announces the deletion and the app layer
 * bridges it.
 *
 * Best effort: an editor that is still mounted can write its entry back as
 * it unmounts. The delete has already succeeded by the time this runs, so
 * that unmount normally happens first; and a re-populated entry for a
 * deleted page is inert (its id is never looked up again), so the worst
 * case is a no-op, never incorrect behavior.
 */
export function clearCachedEditorSession(pageId: string): void {
  cache.delete(pageId);
}

/** Test-only: empties the cache so tests don't leak state into each other. */
export function __clearAllCachedEditorHistoryForTests(): void {
  cache.clear();
}
