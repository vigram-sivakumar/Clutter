import { normalizeIconPatch } from './iconPatch';
import { assertNoteCreationAllowed, isTaskInboxPath } from '../../vault/initialize/ReservedResources';
import { NameTakenError } from '../NameTakenError';
import { AtomicExternalChangeError, classifySaveFailure, classifyWriteRefusal, isRetryableSaveFailure, type SaveFailureKind, type WriteRefusal } from '../../vault/atomic-write/atomicWriteErrors';
import type {
  CreateFromSourceOutcome,
  ShippedPageSource,
} from '../welcome-content/ShippedSource';
import { shippedSourceQueueKey, WrittenButNotRegisteredError } from '../welcome-content/ShippedSource';
import type { DocumentSession } from '../../engine/DocumentSession';
import { DocumentRegistry } from '../../engine/DocumentRegistry';
import { SaveCoordinator } from '../../engine/SaveCoordinator';
import { DocumentState } from '../../engine/DocumentState';
import type { RecoverableState } from '../../recovery/RecoveryJournal';
import { DocumentTransaction } from '../../engine/DocumentTransaction';
import { FieldEditState } from '../../engine/FieldEditState';
import { Vault } from '../../vault/models/Vault';
import type { DocumentRevision } from '../../engine/DocumentRevision';
import type { Page, PageType, PageSource } from '../../vault/models/Page';
import type { PageMetadata } from '../../vault/models/PageMetadata';
import { Workspace } from '../../workspace/Workspace';
import {
  PagePersistenceCoordinator,
  RestoreConflictError,
  RestoreNeedsDestinationError,
  type PersistenceOperation,
  type PersistenceResult,
  type ReferenceMutationGuard,
} from '../../vault/persistence/PagePersistenceCoordinator';
import { resolveFolderPathOrRoot } from '../../vault/persistence/resolveFolderPathOrRoot';
import { PagePathResolver } from './PagePathResolver';
import { PageCreator } from './PageCreator';
import { VaultPath } from '../../vault/ingest/VaultPath';
import { FrontmatterParser } from '../../vault/ingest/FrontmatterParser';
import { LinkResolver } from '../../vault/knowledge/LinkResolver';
import { PageIndex } from '../../vault/knowledge/PageIndex';
import {
  NO_REFERENCE_REWRITE,
  detectHeadingRename,
  findReferencingPageIds,
  isRepresentableHeadingFragment,
  isRepresentableLinkTarget,
  pageLinkTarget,
  referencesHeading,
  rewriteHeadingReferences,
  rewriteReferenceTargetMap,
  buildRelocationReferencePlan,
  relocationReferenceTarget,
  type RelocationReferenceEntry,
  type HeadingRename,
  type ReferenceRewriteSkipReason,
  type ReferenceRewriteSummary,
} from './pageReferenceRewrite';
import { resolvePageMetadata } from '../../vault/ingest/resolvePageMetadata';
import { isPageSystemPropertyKey, type PageSystemPropertyKey } from '../../properties/systemProperties';
import {
  addCustomPropertyLines,
  addSystemPropertyLines,
  deleteAllPropertiesLines,
  deleteCustomPropertyLines,
  removeSystemPropertyLines,
  renameCustomPropertyLines,
  reorderPropertiesLines,
  setSectionHiddenLines,
  systemValuePatch,
  type PropertyFrontmatter,
} from '../../vault/ingest/frontmatter/propertyLines';
import {
  removeCustomListItem,
  setCustomListValue,
  setCustomScalarValue,
  validateCustomPropertyName,
  type CustomScalarType,
  type CustomScalarValue,
  type NewCustomProperty,
} from '../../vault/ingest/frontmatter/customFrontmatter';
import { evaluateTemplateMarker } from '../../vault/ingest/frontmatter/templateMarker';
import type { PageFrontmatter } from '../../vault/ingest/frontmatter/PageFrontmatter';
import type { FolderOperations } from '../folder/FolderOperations';
import type { DailyNoteService } from '../daily-notes/DailyNoteService';
import { DailyNotePath } from '../../vault/ingest/DailyNotePath';
import type { VaultEntryDuplicator } from '../../vault/persistence/VaultEntryDuplicator';
import type { AdmittedScope, InFlightPaths } from '../../vault/providers/InFlightPaths';

/**
 * How long PageOperations.flushAll() (the shutdown flush) waits for
 * pending saves before giving up and letting the application close
 * anyway. A placeholder value, not a tuned one — same status as
 * SaveCoordinator's AUTOSAVE_DEBOUNCE_MS/AUTOSAVE_CEILING_MS
 * (docs/archive/legacy/autosave-strategy-analysis.md §7 Risk 2 explicitly defers exact
 * tuning as a product decision, separate from this architecture).
 */
export type RestoreOutcome =
  | { readonly status: 'restored'; readonly movedToInbox: boolean }
  | { readonly status: 'conflict'; readonly existingPageId: string }
  // Put in Archive/ from outside Clutter: no recorded original location, so the caller asks where it goes.
  | { readonly status: 'needs-destination' };

export const SHUTDOWN_FLUSH_TIMEOUT_MS = 5000;

/**
 * The title channel's own debounce/ceiling — deliberately longer than the
 * body's (SaveCoordinator.AUTOSAVE_DEBOUNCE_MS/AUTOSAVE_CEILING_MS), since
 * persisting a title change is a real filesystem rename (visible to git,
 * external tools, and other pages' by-name link resolution), not an
 * in-place content rewrite — materially more expensive per write, so the
 * title channel should coalesce more aggressively than the body does.
 * Placeholder values, not tuned ones, same status as the body's constants.
 */
export const TITLE_AUTOSAVE_DEBOUNCE_MS = 4000;
export const TITLE_AUTOSAVE_CEILING_MS = 60000;

/**
 * Thrown by mutateBody() when the Gate abandons the no-session-branch
 * write (PersistenceOperation's 'abandoned' status — e.g. the page was
 * deleted out from under the mutation between dispatch and dequeue).
 * A distinct, catchable type rather than a plain Error so a caller with
 * its own historical error phrasing for this one failure mode (e.g.
 * TaskOperations) can rewrap it without string-matching a message.
 */
export class MutateBodyAbandonedError extends Error {
  constructor(
    public readonly pageId: string,
    public readonly reason: string
  ) {
    super(`Failed to persist mutation for page ${pageId}: ${reason}`);
    this.name = 'MutateBodyAbandonedError';
  }
}

export interface CreatePageOptions {
  readonly folderId: string | null;
  readonly title?: string;
  /**
   * Whether create() also makes the new page the active view (default
   * `true` — every existing caller's behavior, unchanged). Pass `false`
   * for a caller that only needs the page to exist without switching the
   * user away from whatever they're currently looking at — e.g. WikiLink
   * autocomplete's "+ Create" acceptance, where accepting a completion
   * must only insert text, never navigate (docs/editor-architecture-
   * decisions.md's autocomplete-is-insertion-only invariant).
   */
  readonly activate?: boolean;
  /**
   * Initial Markdown body (default empty) — written in the same create, never a create-then-edit.
   * For a new page that starts as a copy of other content ("Create template").
   */
  readonly body?: string;
  /** Initial description, written in the same create (no value leaves it unset). */
  readonly description?: string;
}

/**
 * The subset of PageMetadata a caller may set through updateMetadata().
 * Deliberately excludes status/archivedAt/originalPath/originalParentId
 * (owned solely by archive()/restore()) — those fields already have a single
 * owner elsewhere, and updateMetadata() must not become a second way to reach
 * them. Created / Last edited are not page metadata at all (ADR-057/058): the
 * file's own times, declared by the `created` / `modified` keys.
 */
export type EditablePageMetadata = Pick<
  PageMetadata,
  | 'description'
  | 'icon'
  | 'iconImage'
  | 'cover'
  | 'coverCredit'
  | 'coverHidden'
  | 'coverLayout'
  | 'coverPositionAbove'
  | 'coverPositionSide'
  | 'favorite'
  | 'tags'
  | 'aliases'
  /**
   * The raw frontmatter lines of the page's custom properties (keys Clutter doesn't own). Settable
   * here only so a note made from a template gets them in the same create as everything else it
   * inherits; every other custom-property edit goes through the dedicated property methods.
   */
  | 'unownedFrontmatter'
>;

/** The public shape UI reads for a draft it can't find in the Vault yet — see PageOperations.getDraft(). */
export interface DraftInfo {
  readonly folderId: string | null;
  readonly type: PageType;
  readonly title?: string;
  /** Tags the draft will carry once promoted — see DraftDescriptor.tags. */
  readonly tags?: readonly string[];
  /**
   * The absolute path a Daily Note draft will be saved at (its date is in it), set only for an entry point with a known
   * target path — see DraftDescriptor.deterministicPath. Absent for a plain Note draft.
   */
  readonly deterministicPath?: string;
}

/**
 * The minimal, non-Vault descriptor a draft (ADR-017) needs before it has a
 * real Page: enough for PageOperations to persist it correctly on first
 * save, and enough for the UI to render a title/type/folder for it while
 * unpersisted. Owned here, not by DocumentEditing (ADR-018) and not shared
 * as a type with it — DocumentSession knows only an id and markdown.
 *
 * deterministicPath is set only for entry points with a known target path
 * before any content exists (Daily Notes) — see openAtPath. Regular Notes
 * leave it unset; their path is resolved at persist time via
 * PagePathResolver, same as eager create() already does.
 */
interface DraftDescriptor {
  readonly folderId: string | null;
  readonly type: PageType;
  readonly title?: string;
  readonly deterministicPath?: string;
  /**
   * Tags the draft should carry once promoted (e.g. "new note" from a tag's
   * collection page). Held in memory only — written into the first
   * frontmatter by persistDraft() — so the draft stays a draft (and is
   * discarded if abandoned empty) instead of being promoted by a metadata
   * edit. An explicit `tags` in a promoting updateMetadata() patch wins.
   */
  readonly tags?: readonly string[];
}

/**
 * Options for the app-initiated edit methods (`mutateBody`, `updateMetadata`).
 *
 * `allowArchived` lets a vault-wide maintenance operation (renaming or
 * deleting a tag) reach archived notes, which an ordinary edit may not
 * touch until they are restored. The page stays archived — same status,
 * same path — only its content/tags change. Never set by user-facing edit
 * paths.
 */
export interface EditOptions {
  readonly allowArchived?: boolean;
  readonly referenceGuard?: ReferenceMutationGuard;
  readonly expectedCover?: string;
  readonly expectedIconImage?: string;
  /** The identity shown when an asynchronous image import began. */
  readonly expectedIdentity?: { readonly icon: string | null; readonly iconImage: string | null };
}

/** What the save-failure UI shows for a page. See PageOperations.saveFailureStatus(). */
export type SaveFailureStatus = 'retrying' | 'retry-scheduled' | 'needs-action';
export type { SaveFailureKind, WriteRefusal };
// The UI classifies a failure through here, never from the atomic writer's own classes (the contract test enforces it).
export { classifySaveFailure, classifyWriteRefusal };

/**
 * Owns the entire lifecycle of a page as a single capability surface —
 * open, close, save, archive, restore, create, delete, move, rename, and
 * the earliest phase of that lifecycle: an unpersisted draft (ADR-017).
 *
 * rename() completes the capability spec §6 always listed but left
 * unimplemented pending a real caller (ADR-012's disposition) — Notes'
 * inline title-edit affordance is that caller, mirroring
 * FolderOperations.rename()'s shape exactly (same-parent path change via
 * the Gate's 'rename' kind). Only for a real, persisted page — a still-open
 * draft's title is updateDraftTitle()'s job, unchanged.
 */
export class PageOperations {
  private readonly ensuringPaths = new Map<string, Promise<string>>();
  /**
   * The one unsaved draft Clutter may hold at any time, across Notes and
   * Daily Notes alike (not one per folder, per date, or per type). Its
   * target (folder / date / type) is the descriptor and can be retargeted
   * while the draft is still empty — see acquireDraft().
   */
  private draft: { readonly id: string; readonly descriptor: DraftDescriptor } | undefined;

  /**
   * Tracks the currently in-flight requestSave() promise per page id, so a
   * concurrent call for the same id joins the real, already-running
   * attempt instead of independently evaluating and immediately
   * suppressing (found during M8's pre-implementation audit — without
   * this, PageOperations.flushAll() could believe a page was flushed
   * while a save started by an earlier, unawaited trigger — e.g. a
   * debounce timer — was still genuinely in progress). Populated and
   * cleared entirely within requestSave() itself; nothing else reads or
   * writes this map.
   */
  private readonly inFlightSaves = new Map<string, Promise<void>>();

  // Track the actual lifetime of body saves, including direct save() calls
  // that do not originate from requestSave(). A physical Gate tail can
  // settle before completeSave() has acknowledged the session revision.
  // This is observation of existing attempts, not another write queue.
  // Session identity prevents a reopened note joining a disposed session.
  private readonly pendingBodySaves = new WeakMap<DocumentSession, Map<Promise<void>, 'ordinary' | 'reference'>>();

  /**
   * Per-persisted-page title edit/save state — the title channel's
   * counterpart to DocumentRegistry's per-page DocumentSession, but never
   * shared with DocumentEditing (ADR-018 — title is domain identity, not
   * something the engine owns). Lazily created on a persisted page's first
   * commitTitle() call; a page with no title-editing activity has no
   * entry here at all. Never populated for a draft — a draft's title is
   * updateDraftTitle()'s job, unchanged (no commit/persist split needed
   * before the draft is promoted).
   */
  private readonly titleStates = new Map<string, FieldEditState<string>>();

  /**
   * Heading renames not yet carried into the notes that reference them. An entry exists ONLY while one is
   * outstanding: the page's heading texts as its references last agreed with them, the renamed heading's
   * slot still holding its old text. Initialised lazily (from the headings just before the save that first
   * changed one), deleted once everything is reconciled, never persisted — a restart forgets a pending one.
   * See reconcileHeadingRename().
   */
  private readonly pendingHeadingBaselines = new Map<string, readonly string[]>();

  /**
   * Per-persisted-page description edit/save state — the description
   * channel's counterpart to titleStates above, same FieldEditState<string>
   * + SaveCoordinator channel shape, but flushing through updateMetadata()
   * instead of rename(): a description edit is an ordinary metadata write,
   * not a filesystem rename, so it uses SaveCoordinator's own default
   * autosave cadence rather than title's deliberately longer one (see
   * TITLE_AUTOSAVE_DEBOUNCE_MS's doc comment for why title differs). Never
   * populated for a draft — a draft's description commits discretely
   * through updateMetadata()'s own draft-promotion branch instead,
   * mirroring updateDraftTitle().
   */
  private readonly descriptionStates = new Map<string, FieldEditState<string>>();
  // Only the exact initial durable source of a session opened by this facade.
  private readonly openedSources = new WeakMap<DocumentSession, PageSource>();

  private readonly committedFieldListeners = new Set<() => void>();

  /** Presentation observers read the settled field channels, not recovery signals. */
  public subscribeCommittedFields(listener: () => void): () => void {
    this.committedFieldListeners.add(listener);
    return () => { this.committedFieldListeners.delete(listener); };
  }

  private notifyCommittedFields(): void {
    for (const listener of [...this.committedFieldListeners]) listener();
  }

  constructor(
    private readonly vault: Vault,
    private readonly workspace: Workspace,
    private readonly documentRegistry: DocumentRegistry,
    private readonly saveCoordinator: SaveCoordinator,
    private readonly coordinator: PagePersistenceCoordinator,
    private readonly pathResolver: PagePathResolver,
    private readonly pageCreator: PageCreator,
    private readonly folderOperations: FolderOperations,
    private readonly dailyNoteService: DailyNoteService,
    /**
     * Composition-Root-injected hook, same shape as FolderOperations'
     * prepareNavigation — lets delete() ask "open whatever the app
     * considers its fallback page" without this class knowing what that
     * is (today: Application.openFallbackPage() resolves-or-drafts
     * today's Daily Note). Keeps the fallback-page decision an
     * application-policy concern (Composition Root, per ADR-019's own
     * framing of that decision) rather than duplicating it here.
     */
    private readonly openFallbackPage: () => void,
    /**
     * Backs duplicate() only (ADR-028). Holds the raw, non-self-write-
     * suppressed VaultFileSystem — every other collaborator here writes
     * through `coordinator` (the Persistence Gate) instead. Injected
     * rather than constructed here so PageOperations still never calls
     * VaultFileSystem directly, matching every other collaborator that
     * holds a filesystem reference on this class's behalf. Optional so
     * the many existing unit-test call sites that never exercise
     * duplicate() don't need an unrelated update just to keep
     * constructing this class — Application always supplies a real one
     * (see attachVault()); duplicate() itself throws if it's missing.
     */
    private readonly duplicator?: VaultEntryDuplicator,
    /**
     * Composition-Root-injected hook (same shape/rationale as
     * `openFallbackPage` above), applied to a document's own Markdown
     * immediately before it's handed to the durable write path (`save()`
     * below) — never during ordinary editing, never touching
     * `DocumentSession`/`currentRevision`. Exists so this class can shape
     * what actually reaches disk without depending on the concrete
     * implementation (table-column normalization,
     * `features/markdown/editor/codemirror/table/integration/tableColumnNormalization.test.ts`)
     * — that module depends on CM6/Lezer, which belongs to the editor/UI
     * layer, not the Application layer this class lives in; `PageOperations`
     * only ever sees the abstract `(markdown: string) => string` shape.
     * Optional, like `duplicator`, so the many existing unit-test call sites
     * that never exercise save-time normalization don't need an unrelated
     * update just to keep constructing this class — real boot always
     * supplies one (`Application.bootstrap()` → `AppShell.tsx`).
     */
    private readonly normalizeMarkdownForSave?: (markdown: string) => string,
    /**
     * Reads a file's current contents from disk. Used only by rename()'s reference rewrite, to refuse
     * to overwrite a note that changed on disk after the Vault last read it (TagOperations does the
     * same with its own filesystem). Optional like `duplicator`: without it that check is skipped.
     */
    private readonly readFile?: (path: string) => Promise<string>,
    /**
     * Told after a page was permanently deleted (never for archive, move or any other reversible
     * operation), so whoever keeps a per-page preference can drop it. Supplied by the Composition Root and
     * decides nothing here, the same shape as `openFallbackPage` (ADR-025). Optional: callers without any
     * such state need not supply it.
     */
    private readonly onPagesPermanentlyDeleted: (pageIds: readonly string[]) => void = () => {}
  ) {
    // The one rule for an empty draft's end of life, independent of HOW the user left it: whatever
    // changes the active view (a page, a folder, any filtered view, a history step, a direct
    // workspace.openPage) lands here, so no navigation path needs its own cleanup call. The draft that
    // WAS active is discarded when it is empty; flushActivePage()'s chained discard stays as the
    // path that also settles a draft with pending content before deciding.
    this.activeViewPageId = workspace.activePageId;
    this.unsubscribeActiveView = workspace.subscribe(() => {
      const previous = this.activeViewPageId;
      const next = workspace.activePageId;

      this.activeViewPageId = next;

      if (previous !== null && previous !== next) {
        this.discardAbandonedDraft(previous);
      }
    });
  }

  private activeViewPageId: string | null;
  private readonly unsubscribeActiveView: () => void;

  /** Stops watching the active view — the Composition Root's teardown. */
  public dispose(): void {
    this.unsubscribeActiveView();
  }

  /**
   * NAVIGATION SUPPORT ONLY — not a general-purpose persistence API.
   *
   * This exists to answer exactly one question: "the active page is about
   * to change (or be cleared) — does whatever was active need flushing
   * first?" It is the shared implementation behind every navigation entry
   * point's outgoing-page save request (docs/archive/legacy/autosave-execution-model.md §2,
   * T5) — this facade's own open()/openDraft()/openAtPath()/create(), and
   * (indirectly, via the page-agnostic prepareNavigation hook —
   * FolderOperations.ts) FolderOperations.open(). It is public only
   * because the Composition Root's wiring closure for that hook needs to
   * reach it from outside this class, not because it's meant to be a
   * second, more convenient way to trigger a save from arbitrary code.
   *
   * Do NOT call this to "make sure a page is saved" outside of a
   * navigation transition — for that, call requestSave(pageId) directly
   * (docs/archive/legacy/autosave-execution-model.md §3), which operates on an explicit id
   * regardless of what Workspace currently considers active. This method
   * exists specifically because navigation code doesn't have (and
   * shouldn't need) that id in hand — it reads workspace.activePageId
   * itself, at the moment it's called, which is only a meaningful
   * question to ask immediately before that value is about to change.
   * Calling it from unrelated code would silently couple that code to
   * "whatever happens to be the active page right now," which is almost
   * never what an unrelated caller actually wants.
   *
   * Every call site in this file calls this *after* its own validation/
   * existence checks and *before* the corresponding workspace.openPage()
   * — never the reverse — so a navigation attempt that's about to fail
   * never triggers a flush for a switch that isn't actually happening.
   * Fire-and-forget by design (docs/archive/legacy/autosave-strategy-analysis.md §1 —
   * navigation must not block on the outgoing save's completion);
   * requestSave() itself never throws (docs/archive/legacy/autosave-execution-model.md
   * §1.3a), so there is nothing to catch here.
   */
  public flushActivePage(): void {
    const activePageId = this.workspace.activePageId;

    if (activePageId) {
      // Leaving a page with unsaved work: its recovery snapshot is taken now (in the background), so leaving it and
      // then crashing before the next quiet period does not lose it. Cheap and a no-op when nothing is unsaved.
      this.emitUnsaved(activePageId, true);

      const bodySave = this.requestSave(activePageId);
      // Navigation-away is a "nothing dirty may survive this moment"
      // boundary for the whole page, not just its body — an uncommitted,
      // still-debouncing title rename must not be silently dropped here
      // any more than an unsaved body edit is. A no-op if this page has no
      // title-editing activity (requestTitleSave()'s own guard).
      const titleSave = this.requestTitleSave(activePageId);
      // Same "nothing dirty may survive this moment" boundary, extended to
      // the description channel now that it exists — a still-debouncing
      // description edit must not be silently dropped on navigation-away
      // any more than title's is. A no-op if this page has no
      // description-editing activity (requestDescriptionSave()'s own guard).
      const descriptionSave = this.requestDescriptionSave(activePageId);

      // Once every channel has settled — after promotion would have
      // happened, if this flush's content was enough to trigger one — an
      // unpersisted draft that's still sitting unpromoted has nothing left
      // to keep it alive. Chained, not awaited: flushActivePage() itself
      // stays fire-and-forget (doc comment above), this is just what runs
      // once the forgotten fire resolves.
      void Promise.all([bodySave, titleSave, descriptionSave]).then(() =>
        this.discardAbandonedDraft(activePageId)
      );
    }

    // This is the same pre-navigation flush boundary FolderOperations.open()
    // already calls this method for (via prepareNavigation) — extended to
    // cover the reverse direction: navigating into a page must flush an
    // outgoing folder's pending name edit the same way navigating between
    // folders already does. A no-op if no folder is active or it has no
    // name-editing activity (flushActiveFolder()'s own guards).
    this.folderOperations.flushActiveFolder();
  }

  /**
   * The other half of flushActivePage()'s navigation-away contract: a
   * draft that was never promoted (persistDraft() deletes it from
   * `drafts` the moment it is — ADR-017) has nothing left to keep it
   * alive once its owning flush has settled and the user has actually
   * moved on. Each guard is necessary:
   *
   * - `activePageId !== pageId` — the user may have navigated straight
   *   back to this exact draft before this callback ran; still-active
   *   drafts are never discarded out from under the person looking at
   *   them.
   * - `drafts.has(pageId)` — promotion (a real save) already deleted the
   *   entry; nothing to discard, this is now a real page.
   * - not `SaveError` — a draft that had real content but whose save
   *   attempt genuinely failed still has that content sitting in its
   *   session, unpersisted; discarding it here would silently destroy
   *   unsaved work instead of surfacing the failure.
   * - `canAutoDiscardDraft(descriptor)` — today's Daily Note draft is a
   *   product-level exception (not an ordinary abandoned draft): it acts
   *   as a persistent scratchpad for the current day, so it must survive
   *   navigating away empty. See canAutoDiscardDraft/shouldRetainDraft.
   *
   * Navigation history is deliberately NOT a guard: an empty draft is temporary however the user left it,
   * Daily Note drafts included. A Back/Forward entry that still names a discarded draft is stale, and
   * NavigationRouter skips it (stillExists) — it never reopens or recreates the draft. (An earlier rule kept an
   * empty Daily Note draft alive while history referenced it; it left empty drafts lingering in the sidebar
   * after the user had navigated to another Daily Note — see ADR-059.)
   */
  private discardAbandonedDraft(pageId: string): void {
    if (this.workspace.activePageId === pageId) {
      return;
    }

    const descriptor = this.draftFor(pageId);

    if (!descriptor) {
      return;
    }

    if (this.documentRegistry.get(pageId)?.state === DocumentState.SaveError) {
      return;
    }

    if (!this.canAutoDiscardDraft(descriptor)) {
      return;
    }

    // The one definition of "empty" (isEmptyDraft, the same one acquireDraft reuses a draft by): a
    // draft with any body content is meaningful work and is never discarded here. A committed title
    // or metadata change never reaches this point as a draft at all — it promotes the draft.
    if (!this.isEmptyDraft(pageId)) {
      return;
    }

    this.close(pageId);
  }

  /**
   * The one place that decides whether a draft is fair game for *any*
   * automatic lifecycle transition — not just discardAbandonedDraft's
   * "close it." A future automatic transition that can make a draft
   * disappear should consult this single predicate rather than carrying
   * its own copy of the Today's-Daily-Note exception — never re-derive
   * "is this protected" locally.
   *
   * Ordinary drafts (Notes, and any Daily Note draft other than today's)
   * are fair game — see the ADR-017 reasoning discardAbandonedDraft's own
   * doc comment already gives. Today's Daily Note is the sole named
   * exception: a product rule, not an implementation detail, kept here as
   * its own predicate (rather than inlined into each call site) so a
   * future draft type that earns persistence semantics has exactly one
   * place to extend, per this method's counterpart shouldRetainDraft.
   */
  private canAutoDiscardDraft(descriptor: DraftDescriptor): boolean {
    return !this.shouldRetainDraft(descriptor);
  }

  /**
   * True only for a draft targeting today's Daily Note path — the single
   * source of truth canAutoDiscardDraft (discardAbandonedDraft's
   * guard) consults. Compared against a freshly computed path (not cached) so the
   * exception tracks the actual calendar day rather than whatever day the
   * draft was opened on — a Daily Note draft opened just before midnight
   * and abandoned just after is "yesterday's" by the time this runs, and
   * yesterday's Daily Note is an ordinary draft (see canAutoDiscardDraft),
   * not today's.
   */
  private shouldRetainDraft(descriptor: DraftDescriptor): boolean {
    if (!descriptor.deterministicPath) {
      return false;
    }

    return descriptor.deterministicPath === this.todayDailyNotePath();
  }

  private todayDailyNotePath(): string {
    return DailyNotePath.absoluteFrom(this.vault.root, new Date());
  }

  /**
   * `options.recordHistory` (default true) passes straight through to
   * `workspace.openPage()` — ADR-027. The only caller that ever passes
   * `false` is `NavigationRouter.back()`/`.forward()`, replaying a
   * history entry through the normal open path (so session creation and
   * outgoing-page flush still happen exactly as they do for any other
   * open) without re-recording the replay as a new navigation.
   *
   * Destination-agnostic by id (ADR-017): `pageId` may resolve to a
   * persisted Vault page, or to a still-unpersisted draft this class
   * already tracks (`this.draft` — the same slot save()'s own
   * `!page && (this.draftFor(pageId) !== undefined)` check reads). A draft's
   * DocumentSession is already open (created by openDraft()/openAtPath())
   * — there's nothing to (re)build, it's simply reactivated as the active
   * view. Only an id that resolves to neither is unknown.
   */
  public async open(
    pageId: string,
    options?: { readonly recordHistory?: boolean }
  ): Promise<void> {
    const page = this.vault.getPage(pageId);
    if (page && isTaskInboxPath(this.vault.root, page.path)) {
      this.flushActivePage();
      this.workspace.openFilteredView({ kind: 'tasks-inbox' });
      return;
    }
    const draft = page ? undefined : this.draftFor(pageId);

    if (!page && !draft) {
      throw new Error(`Page not found: ${pageId}`);
    }

    // Flush right before the navigation actually happens, not before the
    // existence check above — a failed open() (unknown id) never switches
    // the active page, so it shouldn't trigger a flush either.
    this.flushActivePage();

    if (page) {
      this.openPersistedSession(page);
    }

    // Re-activating a draft (a sidebar row, a collection card, a history replay) is bound by the same rule
    // that opened it: a plain Note draft is looked at, never recorded as a history stop.
    this.workspace.openPage(
      pageId,
      draft ? { ...options, recordable: this.isRecordableDraft(draft) } : options
    );
  }

  /**
   * Read-only access to a draft's descriptor, for UI rendering when
   * `vault.getPage(pageId)` misses (ADR-017 §6/Decision item 8) — title,
   * type, and folder for something DocumentEditing (ADR-018) doesn't
   * know about, since it holds only an id and markdown. Undefined for
   * any id that's either a real page or not open at all.
   */
  public getDraft(pageId: string): DraftInfo | undefined {
    return this.draftFor(pageId);
  }

  /**
   * Opens the single global draft for a new Note: a DocumentSession with
   * no backing Vault page, no Gate call, no Vault call (ADR-017 Governing
   * Principle — navigation never creates durable knowledge). The id is
   * real and stable from this point on; first save() persists it under
   * this exact id via the same Gate path create() uses (see persistDraft).
   *
   * Never creates a second draft — see acquireDraft(): if a draft already
   * exists it is retargeted to this call's folder/type while still empty,
   * or simply reopened as-is once it holds content.
   *
   * Opened with `recordable: false` (Workspace) — a plain Note draft is a
   * valid destination to look at, but never a navigation-history stop,
   * unlike a Daily Note draft (openAtPath()). This is a product rule about
   * which destinations are worth returning to via Back/Forward, not a
   * page-existence question, so it belongs here at the one place a plain
   * Note draft is ever opened.
   */
  public async openDraft(
    options: CreatePageOptions & {
      readonly type?: PageType;
      readonly tags?: readonly string[];
    }
  ): Promise<string> {
    return this.acquireDraft(
      {
        folderId: options.folderId,
        type: options.type ?? 'note',
        title: options.title,
        tags: options.tags,
      },
      false
    );
  }

  /**
   * Resolve-or-draft for an entry point with a known target path before
   * any content exists (Daily Notes' "Today", a calendar date). Never calls
   * the Gate itself — either opens the real page (no draft involved), or
   * claims the single global draft for this path via acquireDraft().
   *
   * Resolves the parent folder from `path` itself (resolveDraftTarget) so
   * callers don't each duplicate that lookup.
   */
  public async openAtPath(
    path: string,
    options: { readonly type: PageType; readonly title?: string }
  ): Promise<string> {
    const existing = this.vault.getPageByPath(path);

    if (existing) {
      await this.open(existing.id);
      return existing.id;
    }

    return this.acquireDraft(this.resolveDraftTarget(path, options), true);
  }

  /**
   * The non-activating sibling of openAtPath(): resolves the page at a known
   * target path, or makes it real, without ever opening it or changing the
   * active view — for a caller that writes into a page the user isn't
   * looking at (a task added to a Daily Note from the All Tasks page).
   *
   * Three cases, none of which touches the single draft slot's occupant
   * unless it IS this path's draft:
   * - the page exists → its id;
   * - the live draft already targets `path` (Today's note, open and still
   *   unsaved) → that draft's id, so a later mutateBody()/requestSave()
   *   promotes the one draft rather than a second page racing it to the path;
   * - otherwise → persisted empty through persistDraft() (the same eager
   *   path create() uses, with the deterministic path and Daily Note folder
   *   chain resolved exactly as for a draft's first save).
   */
  public ensureAtPath(
    path: string,
    options: { readonly type: PageType; readonly title?: string }
  ): Promise<string> {
    const pending = this.ensuringPaths.get(path);
    if (pending) return pending;
    const work = this.ensureAtPathOnce(path, options);
    this.ensuringPaths.set(path, work);
    void work
      .finally(() => {
        if (this.ensuringPaths.get(path) === work)
          this.ensuringPaths.delete(path);
      })
      .catch(() => {});
    return work;
  }

  private async ensureAtPathOnce(
    path: string,
    options: { readonly type: PageType; readonly title?: string }
  ): Promise<string> {
    const existing = this.vault.getPageByPath(path);

    if (existing) {
      return existing.id;
    }

    const draft = this.draft;

    if (
      draft &&
      draft.descriptor.deterministicPath === path &&
      this.documentRegistry.get(draft.id)
    ) {
      return draft.id;
    }

    const id = this.pageCreator.generateId();
    const page = await this.persistDraft(id, this.resolveDraftTarget(path, options), '');

    return page.id;
  }

  /**
   * The one place a draft is ever created or repurposed, so the
   * "at most one unsaved draft, globally" invariant has exactly one
   * enforcement point (every entry point — New Note, a folder's "+", a
   * Daily Note date — calls this):
   *
   * - No live draft: mint one (fresh id, fresh empty session).
   * - A live draft that is still empty: retarget it in place — same id and
   *   session, descriptor replaced with `descriptor` ("the request's own
   *   target wins"). Nothing is persisted.
   * - A live draft that holds content: persist it first through the
   *   ordinary save path (persistExistingDraft → save → persistDraft →
   *   Gate), which frees the slot, then continue as "no live draft" —
   *   navigation is never silently refused. Only if that persist fails is
   *   the old draft reopened instead (its unsaved content is still in the
   *   session, flagged SaveError, and replacing it would destroy it).
   *
   * Never creates a second draft in any branch.
   */
  /**
   * An archived page — or one inside an archived folder — is read-only: the domain refuses to change it
   * until it is restored. `allowArchived` is the explicit maintenance exception (a tag rename).
   */
  public readonly isStructuralEditBlocked = (id: string): boolean => this.coordinator.isStructuralEditBlocked(id);
  public readonly subscribeStructuralEdits = (listener: () => void): (() => void) => this.coordinator.subscribeStructuralEdits(listener);

  private readonly lockingPages = new Set<string>();

  /** Live eligibility, also used by the editor before React applies its next read-only state. */
  public isNoteLocked(pageId: string): boolean {
    return this.lockingPages.has(pageId) || this.vault.getPage(pageId)?.metadata.locked === true;
  }

  /**
   * The sole lock writer. Drain existing edits before admission, refuse new edits
   * while the lock write is in flight, and recheck readiness within the Gate.
   * No drafts, no archive transition, no second metadata write path.
   */
  public async setNoteLocked(pageId: string, locked: boolean): Promise<void> {
    const page = this.vault.getPage(pageId);
    if (!page || this.vault.isPageEffectivelyArchived(page) || this.isStructuralEditBlocked(pageId)) {
      throw new Error('Only a saved, active note can be locked or unlocked.');
    }
    if (this.lockingPages.has(pageId)) throw new Error('A lock change is already in progress.');
    if (Boolean(page.metadata.locked) === locked) return;
    if (locked) await this.flushPagesBeforeArchive([pageId]);
    if (this.lockingPages.has(pageId)) throw new Error('A lock change is already in progress.');
    this.lockingPages.add(pageId);
    try {
      const result = await this.enqueueGate(pageId, {
        kind: 'save',
        metadataTransform: current => {
          if (this.vault.isPageEffectivelyArchived(current) || this.isStructuralEditBlocked(pageId)) {
            throw new Error('The note is no longer active.');
          }
          if (locked) this.assertPagesReadyForArchive([pageId]);
          if (Boolean(current.metadata.locked) === locked) return null;
          const spellings = current.metadata.frontmatterKeySpellings;
          if (spellings && 'locked' in spellings) {
            const { locked: _previousSpelling, ...remaining } = spellings;
            return { locked, frontmatterKeySpellings: remaining };
          }
          return { locked };
        },
      });
      if (result.status === 'abandoned') throw new Error('The note lock change was not saved.');
    } finally {
      this.lockingPages.delete(pageId);
    }
  }

  private assertEditable(pageId: string, options: EditOptions = {}): void {
    if (this.isNoteLocked(pageId)) throw new Error('Unlock the note before editing.');
    if (this.isStructuralEditBlocked(pageId)) throw new Error('Cannot edit while the item is being archived or deleted.');
    const page = this.vault.getPage(pageId);

    if (page && this.vault.isPageEffectivelyArchived(page) && !options.allowArchived) {
      throw new Error(`Cannot edit archived page: ${pageId}. Restore it before editing.`);
    }
  }

  /** Nothing is created in, or moved into, an archived folder (or one inside it). */
  private assertFolderAcceptsContent(folderId: string | null | undefined): void {
    if (folderId && this.isStructuralEditBlocked(folderId)) throw new Error('Cannot add to a folder being archived or deleted.');
    if (folderId && this.vault.isFolderEffectivelyArchived(folderId)) {
      throw new Error(`Cannot add to an archived folder: ${folderId}. Restore it first.`);
    }
  }

  private async acquireDraft(
    descriptor: DraftDescriptor,
    recordable: boolean
  ): Promise<string> {
    this.assertFolderAcceptsContent(descriptor.folderId);
    assertNoteCreationAllowed(this.vault.root, descriptor.deterministicPath ?? resolveFolderPathOrRoot(this.vault, descriptor.folderId));
    const existing = this.draft;

    if (existing && !this.documentRegistry.get(existing.id)) {
      // Stale slot (session already closed) — nothing left to protect.
      this.draft = undefined;
    } else if (existing) {
      if (this.isEmptyDraft(existing.id)) {
        this.draft = { id: existing.id, descriptor };
        this.flushActivePage();
        this.workspace.openPage(existing.id, { recordable });
        return existing.id;
      }

      if (!(await this.persistExistingDraft(existing.id))) {
        this.flushActivePage();
        this.workspace.openPage(existing.id, {
          recordable: this.isRecordableDraft(existing.descriptor),
        });
        return existing.id;
      }

      // Slot is free now — but another call may have claimed it while the
      // persist was in flight, so decide again rather than assume.
      return this.acquireDraft(descriptor, recordable);
    }

    const id = this.pageCreator.generateId();

    this.draft = { id, descriptor };
    this.flushActivePage();
    this.documentRegistry.open(id, '');
    this.workspace.openPage(id, { recordable });

    return id;
  }

  /**
   * Persists a draft that holds content through save() — the same
   * body-trigger path autosave uses, not a second one. True once the slot
   * is free; false if the save failed (the draft stays, in SaveError).
   */
  private async persistExistingDraft(pageId: string): Promise<boolean> {
    const session = this.documentRegistry.get(pageId);

    if (!session) {
      return false;
    }

    try {
      await this.save(pageId, session.currentRevision.markdown);
    } catch {
      return false;
    }

    return this.draftFor(pageId) === undefined;
  }

  /**
   * Whether leaving this draft may make it a Back/Forward stop. The one rule: a Daily Note draft is a
   * recorded stop; a plain Note draft never is (see openDraft()). Every place that (re)activates a draft
   * consults it — acquireDraft(), open(). Recording a stop does not keep the draft alive: an empty draft is
   * discarded on navigating away (discardAbandonedDraft), and NavigationRouter skips the stale entry.
   */
  private isRecordableDraft(descriptor: DraftDescriptor): boolean {
    return descriptor.type === 'daily-note';
  }

  private draftFor(pageId: string): DraftDescriptor | undefined {
    return this.draft?.id === pageId ? this.draft.descriptor : undefined;
  }

  private clearDraft(pageId: string): void {
    if (this.draft?.id === pageId) {
      this.draft = undefined;
    }
  }

  /**
   * The folderId/title/deterministicPath a draft targeting `path` should
   * carry — shared by openAtPath's fresh-mint and retarget branches so
   * neither reimplements the parent-folder lookup or title-defaulting
   * rule (Rule 4).
   */
  private resolveDraftTarget(
    path: string,
    options: { readonly type: PageType; readonly title?: string }
  ): DraftDescriptor {
    const directory = VaultPath.parentDirectory(path);
    const parentFolder = this.vault.getFolderByPath(directory);

    return {
      folderId: parentFolder ? parentFolder.id : null,
      type: options.type,
      // Defaults to the same name PageBuilder.getPageName() would derive
      // once this is actually persisted (filename minus .md), so the
      // title shown while drafting doesn't visibly change the moment it
      // saves. Computed here, once, rather than requiring every caller
      // (boot, the calendar's date-select) to duplicate PageBuilder's
      // naming rule.
      title: options.title ?? this.deriveNameFromPath(path),
      deterministicPath: path,
    };
  }

  private isEmptyDraft(id: string): boolean {
    const session = this.documentRegistry.get(id);

    return (session?.currentRevision.markdown ?? '').trim() === '';
  }

  /** VaultPath.pageName — the one shared implementation (rule 4). */
  private deriveNameFromPath(path: string): string {
    return VaultPath.pageName(path);
  }

  /**
   * Updates a still-unpersisted draft's title — pure in-memory replacement
   * of the DraftDescriptor entry, no Vault call, no Gate call, no disk
   * write on its own (ADR-017's "no durable knowledge before first save"
   * principle). persistDraft() already reads descriptor.title at persist
   * time; this ensures a typed title reaches it instead of falling back to
   * 'Untitled'.
   *
   * A non-empty, changed title is a committed, persistent, user-owned
   * change — the same category promoting the draft via a body save already
   * is — so it promotes here too, through the exact same persistDraft()
   * helper, for every draft type except Daily Notes (descriptor
   * .deterministicPath set): a Daily Note's title is derived from its date
   * and never consumed by persistDraft's deterministic-path branch, so
   * committing it carries no user intent to make today's note real — only
   * its own body/metadata commits do, unchanged from before this milestone.
   *
   * "Committed change" is verified here, not assumed from the caller: the
   * comparison is against descriptor.title itself (mirrors EditableText's
   * own change check), so a caller that isn't the current UI — a future
   * plugin, an accidental duplicate call — cannot trigger a spurious
   * promotion by calling this with a value that isn't actually new.
   *
   * Only valid for a genuine draft: (this.draftFor(pageId) !== undefined) is both
   * necessary and sufficient to check that, since persistDraft() deletes
   * the descriptor at the exact moment a draft is promoted (no window
   * where both a descriptor and a Vault page exist for the same id).
   *
   * Drafts have no Vault entry (ADR-017), so Workspace — the only object
   * already tracking which id is the current workspace target — is the
   * sole available signal that the active draft's presentation-relevant
   * state changed (ADR-006's amendment), for the case where this call
   * doesn't promote (Daily Notes). Once promotion happens, Vault's own
   * notify (fired by persistDraft's Gate 'create') is what UI already
   * observes — this call still refreshes Workspace either way, which is
   * redundant but harmless in the promoting case, not a second mechanism.
   */
  public async updateDraftTitle(pageId: string, title: string): Promise<void> {
    const descriptor = this.draftFor(pageId);

    if (!descriptor) {
      throw new Error(`No draft descriptor for page: ${pageId}`);
    }

    if (title === (descriptor.title ?? '')) {
      return;
    }

    if (!descriptor.deterministicPath) {
      const collision = this.findDraftRenameCollision(descriptor, title.trim());

      if (collision) {
        throw new Error(
          `A note named "${VaultPath.pageName(collision.path)}" already exists in this folder.`
        );
      }
    }

    this.draft = { id: pageId, descriptor: { ...descriptor, title } };
    this.workspace.refresh();

    if (descriptor.deterministicPath) {
      return;
    }

    const body =
      this.documentRegistry.get(pageId)?.currentRevision.markdown ?? '';

    await this.persistDraft(pageId, { ...descriptor, title }, body);
  }

  /**
   * Synchronous pre-check for an explicit in-place rename — a real,
   * persisted page or a still-open draft, dispatched the same way
   * updateDraftTitle()/rename() themselves already distinguish the two
   * (`vault.getPage(pageId)` present vs. `drafts.has(pageId)`, the same
   * idiom this file already uses elsewhere, e.g. the `isDraft` check near
   * openAtPath). Mirrors TagOperations.canRename()'s role exactly: lets an
   * EditableText onCommit reject a colliding submitted title immediately,
   * without waiting on the async rename()/updateDraftTitle() call — both
   * of which still re-check internally rather than trusting a caller
   * already did. An empty/whitespace title is never a collision here (it
   * resolves through the existing "Untitled" auto-generation instead,
   * unchanged) — this only rejects an exact, non-empty sibling-name match,
   * per the approved product decision: explicit rename rejects a
   * duplicate, it does not auto-suffix like create/duplicate/move do.
   */
  public canRename(pageId: string, title: string): boolean {
    const page = this.vault.getPage(pageId);

    if (page) {
      return !this.findRenameCollision(page, title.trim());
    }

    const descriptor = this.draftFor(pageId);

    if (!descriptor) {
      return false;
    }

    if (descriptor.deterministicPath) {
      return true;
    }

    return !this.findDraftRenameCollision(descriptor, title.trim());
  }

  /**
   * Whether a page titled `title` could be created in `folderId` without an exact-name
   * collision — the synchronous pre-check behind a create dialog, mirroring
   * FolderOperations.canCreate(). create() itself still auto-suffixes (the race between this check
   * and the write); this is the one place a caller-visible duplicate is refused up front.
   */
  public canCreate(folderId: string | null, title: string): boolean {
    const trimmedTitle = title.trim();

    if (!trimmedTitle) {
      return true;
    }

    return !this.vault.getPageByPathCaseInsensitive(
      `${resolveFolderPathOrRoot(this.vault, folderId)}/${trimmedTitle}.md`
    );
  }

  /**
   * The one exact-collision check shared by canRename() and rename() for a
   * persisted page — same folder scope, same "own current path is not a
   * collision with itself" exclusion MoveService.resolveRenameDestination
   * already uses, but never auto-suffixing: an occupied exact name is
   * simply rejected. Deliberately not reusing resolveRenameDestination
   * itself (that resolver's whole job is the auto-suffix behavior, which
   * must stay unchanged for every other caller — see PagePersistenceCoordinator's
   * runRename) — this is a distinct, narrower check.
   */
  private findRenameCollision(page: Page, trimmedTitle: string): Page | undefined {
    if (!trimmedTitle) {
      return undefined;
    }

    const folderPath = VaultPath.parentDirectory(page.path);
    const occupant = this.vault.getPageByPathCaseInsensitive(`${folderPath}/${trimmedTitle}.md`);

    return occupant && occupant.id !== page.id ? occupant : undefined;
  }

  /**
   * Same exact-collision check as findRenameCollision(), for a still-open
   * draft — scoped by the draft's own folderId (resolved to a path via
   * resolveFolderPathOrRoot, the same root-or-folder resolution
   * PagePathResolver.createNotePath() uses) rather than an existing page's
   * own path, since a draft has no Vault entry of its own yet (ADR-017) —
   * no self-exclusion is needed for the same reason.
   */
  private findDraftRenameCollision(
    descriptor: DraftDescriptor,
    trimmedTitle: string
  ): Page | undefined {
    if (!trimmedTitle) {
      return undefined;
    }

    const folderPath = resolveFolderPathOrRoot(this.vault, descriptor.folderId);

    return this.vault.getPageByPathCaseInsensitive(`${folderPath}/${trimmedTitle}.md`);
  }

  public close(pageId: string): void {
    this.workspace.closePage(pageId);
    this.documentRegistry.close(pageId);
    // No armed timer may survive a closed session (docs/archive/legacy/autosave-execution-model.md
    // §5) — cancelled explicitly here rather than relied upon to merely
    // resolve as a harmless no-op if it fires, since a cancelled timer
    // structurally cannot fire at all.
    this.saveCoordinator.cancelTimers(pageId);
    this.clearDraft(pageId);
    this.disposeTitleState(pageId);
    this.disposeDescriptionState(pageId);
    this.refreshSaveFailures();
    this.emitUnsaved(pageId);
  }

  /**
   * Releases the title and description edit state of pages that were just permanently deleted along with something
   * else (a folder's subtree), the same teardown `delete()` does for its own page. Idempotent: a page with no state
   * is skipped, so after `delete()` has already done it this does nothing. Never touches the disk or the Vault.
   */
  public releaseDeletedPageState(pageIds: readonly string[]): void {
    let released = false;

    for (const pageId of pageIds) {
      if (this.pendingHeadingBaselines.delete(pageId)) released = true;
      if (this.titleStates.has(pageId) || this.descriptionStates.has(pageId)) released = true;

      this.disposeTitleState(pageId);
      this.disposeDescriptionState(pageId);
    }

    if (released) {
      this.refreshSaveFailures();
      for (const pageId of pageIds) this.emitUnsaved(pageId);
    }
  }

  /**
   * Tears down a page's title channel, if it has one — the title
   * counterpart to DocumentRegistry.close()'s session teardown, called
   * from both close() and delete() for the same reason: no armed timer or
   * live FieldEditState may outlive the page it belongs to.
   */
  private disposeTitleState(pageId: string): void {
    const titleState = this.titleStates.get(pageId);

    if (!titleState) {
      return;
    }

    this.saveCoordinator.cancelTimers(this.titleChannelKey(pageId));
    const hadOverride = titleState.isDirty;
    titleState.markDisposed();
    this.titleStates.delete(pageId);
    if (hadOverride) this.notifyCommittedFields();
  }

  /** The description channel's counterpart to disposeTitleState() — same contract. */
  private disposeDescriptionState(pageId: string): void {
    const descriptionState = this.descriptionStates.get(pageId);

    if (!descriptionState) {
      return;
    }

    this.saveCoordinator.cancelTimers(this.descriptionChannelKey(pageId));
    const hadOverride = descriptionState.isDirty;
    descriptionState.markDisposed();
    this.descriptionStates.delete(pageId);
    if (hadOverride) this.notifyCommittedFields();
  }

  /**
   * Escape's channel-side counterpart: reverts the title channel's pending
   * value back to whatever's actually persisted and cancels its armed
   * timer, so a cancelled edit cannot silently persist later on its own
   * debounce/ceiling schedule (EditableText.onCancel, fired only on
   * Escape). Does not touch anything already durable — if a debounce/
   * ceiling already fired and completed (or is currently in flight)
   * before Escape was pressed, that write is not undone; this only
   * cancels work that hasn't happened yet, using the exact same
   * commit()/cancelTimers() primitives commitTitle() itself uses, not a
   * new rollback mechanism.
   */
  public cancelTitleEdit(pageId: string): void {
    const titleState = this.titleStates.get(pageId);

    if (!titleState) {
      return;
    }

    const changed = titleState.currentValue !== titleState.savedValue;
    titleState.commit(titleState.savedValue);
    this.saveCoordinator.cancelTimers(this.titleChannelKey(pageId));

    if (changed) this.notifyCommittedFields();
  }

  /**
   * The page's title as the user has typed it but not yet saved — undefined when there is no unsaved edit (the
   * Vault's own `Page.name` is then the title). Read-only: the title state stays owned by this class, and the
   * value is the same one the title channel is about to persist through `rename()`. Committed-field
   * observers are notified by this owner, independently of Workspace navigation (ADR-081).
   */
  public getLiveTitle(pageId: string): string | undefined {
    const titleState = this.titleStates.get(pageId);

    return titleState && titleState.state !== DocumentState.Disposed && titleState.isDirty ? titleState.currentValue : undefined;
  }

  /** Undefined means no override; null is a committed clear, not a durable fallback. */
  public getLiveDescription(pageId: string): string | null | undefined {
    const state = this.descriptionStates.get(pageId);
    return state && state.state !== DocumentState.Disposed && state.isDirty
      ? state.currentValue || null
      : undefined;
  }

  /** The description channel's counterpart to cancelTitleEdit() — same contract. */
  public cancelDescriptionEdit(pageId: string): void {
    const descriptionState = this.descriptionStates.get(pageId);

    if (!descriptionState) {
      return;
    }

    const changed = descriptionState.isDirty;
    descriptionState.commit(descriptionState.savedValue);
    this.saveCoordinator.cancelTimers(this.descriptionChannelKey(pageId));
    if (changed) this.notifyCommittedFields();
  }

  private openPersistedSession(page: Page): void {
    const existing = this.documentRegistry.get(page.id);
    const opened = this.documentRegistry.open(page.id, page.source.markdown);
    if (!existing) this.openedSources.set(opened, page.source);
    // Keep the existing disk baseline on reactivation.
    opened.diskFingerprint ??= page.sourceFingerprint;
  }

  /** Proven durable-to-initial-session bridge, never an equal-text guess. */
  public getOpenedFromSource(pageId: string): PageSource | undefined {
    const session = this.documentRegistry.get(pageId);
    if (!session || session.state === DocumentState.Disposed || !session.currentRevision.isInitial) return undefined;
    const source = this.openedSources.get(session);
    return source && this.vault.getPage(pageId)?.source === source &&
      session.currentRevision.markdown === source.markdown ? source : undefined;
  }

  /** Snapshot the current editable body for a guarded multi-document operation. */
  public getBodyForMutation(pageId: string): string {
    const page = this.vault.getPage(pageId);
    const session = this.documentRegistry.get(pageId);
    if (!page && !session) throw new Error(`Page not found: ${pageId}`);
    this.assertEditable(pageId);
    return session?.currentRevision.markdown ?? page!.source.markdown;
  }

  /** Whether a source is the managed Task Inbox, rather than an ordinary note. */
  public isTaskInbox(pageId: string): boolean {
    const page = this.vault.getPage(pageId);
    return page !== undefined && isTaskInboxPath(this.vault.root, page.path);
  }

  /** A transfer may remove its source only after the destination reached Durable, not merely Committed. */
  public async mutateBodyAndSave(
    pageId: string,
    transform: (markdown: string) => string
  ): Promise<void> {
    const throughSession = this.documentRegistry.get(pageId) !== undefined;
    let expected: string | undefined;
    await this.mutateBody(pageId, (markdown) => {
      expected = transform(markdown);
      return expected;
    });
    await this.requestSave(pageId);
    const session = this.documentRegistry.get(pageId);
    // Open sessions keep the user's raw Markdown while save() may normalize its durable representation.
    const durableExpected = throughSession && expected !== undefined && this.normalizeMarkdownForSave
      ? this.normalizeMarkdownForSave(expected)
      : expected;
    if (
      this.vault.getPage(pageId)?.source.markdown !== durableExpected ||
      session?.isDirty ||
      (session !== undefined && session.currentRevision.markdown !== expected)
    ) {
      throw new Error('The task changes have not been saved');
    }
  }

  public getSession(pageId: string): DocumentSession | undefined {
    return this.documentRegistry.get(pageId);
  }

  /**
   * The canonical entry point for every app-initiated body mutation — task
   * completion/reopening, and any future formatting command, template
   * insertion, bulk transform, or AI-assisted edit (ADR-031). `transform`
   * is a pure function from the page's current Markdown to its next
   * Markdown; callers never read Vault/DocumentSession content themselves
   * to compute it.
   *
   * Dispatch: if a DocumentSession is open for pageId, it is the exclusive
   * owner of "current content" (ADR-031) — transform() runs against
   * session.currentRevision.markdown (which reflects any unsaved, dirty
   * edits already committed to it, not just the last-saved content), and
   * the result is committed via commitEdit(), never session.commit()
   * directly. commitEdit() is what arms the existing SaveCoordinator
   * autosave timer (see its own doc comment) — calling session.commit()
   * here instead would silently strand the mutation in the session with no
   * scheduled persistence. No Gate call happens in this branch.
   *
   * If no session is open, transform() runs against the Vault's latest
   * durable page.source.markdown at dequeue time through the Gate's
   * existing 'save' kind — the same call TaskOperations.mutate() made
   * directly before this method existed, just relocated here so every
   * body-mutating feature facade shares one broker instead of
   * reimplementing this dispatch.
   *
   * Page-not-found and archived-page checks are evaluated before either
   * branch runs, mirroring save()'s own ordering (§ its doc comment) —
   * archived status is a Vault-domain fact, checked regardless of whether
   * a session happens to be open.
   */
  public async mutateBody(
    pageId: string,
    transform: (markdown: string, source: DocumentRevision | PageSource, openedFrom?: PageSource) => string,
    options: EditOptions = {}
  ): Promise<void> {
    this.assertEditable(pageId, options);
    const page = this.vault.getPage(pageId);
    const session = this.documentRegistry.get(pageId);

    if (!page && !session) {
      throw new Error(`Page not found: ${pageId}`);
    }

    if (page && this.vault.isPageEffectivelyArchived(page) && !options.allowArchived) {
      throw new Error(
        `Cannot edit archived page: ${pageId}. Restore it before editing.`
      );
    }

    if (session && options.referenceGuard) {
      const guard = options.referenceGuard;
      if (!page) throw new Error('Reference maintenance requires a persisted source');
      return this.trackBodySave(session, () => this.persistGuardedReferenceEdit(pageId, session, transform, options, guard), 'reference');
    }

    if (session) {
      const revision = session.currentRevision;
      const next = transform(revision.markdown, revision, this.getOpenedFromSource(pageId));

      // An archived page's open session cannot ride the debounced autosave (its save refuses an archived
      // page), so a maintenance edit that is allowed to reach it — a tag rename — is written through now.
      if (page && this.vault.isPageEffectivelyArchived(page)) {
        await this.save(pageId, next, { ...options, allowArchived: true });
        return;
      }

      this.commitEdit(pageId, next, options);
      return;
    }

    const result = await this.enqueueGate(pageId, {
      kind: 'save',
      content: page!.source.markdown,
      ...(options.referenceGuard && { referenceGuard: options.referenceGuard }),
      transform: (markdown, source) => {
        this.assertEditable(pageId, options);
        if (options.referenceGuard && this.documentRegistry.get(pageId)) {
          throw new Error('Reference source session changed');
        }
        return transform(markdown, source);
      },
    });

    if (result.status === 'abandoned') {
      throw new MutateBodyAbandonedError(pageId, result.reason);
    }
    if (options.referenceGuard && this.documentRegistry.get(pageId)) {
      throw new Error('Reference source opened during maintenance; reconcile the installed disk result');
    }
  }

  /**
   * The guard accompanies the transform to durable installation. No
   * speculative editor revision or autosave timer is created. The Gate
   * samples the live session at admitted dequeue and acknowledges the
   * installed result before releasing its existing per-id tail.
   */
  private async persistGuardedReferenceEdit(
    pageId: string,
    session: DocumentSession,
    transform: (markdown: string, source: DocumentRevision | PageSource, openedFrom?: PageSource) => string,
    options: EditOptions,
    guard: ReferenceMutationGuard
  ): Promise<void> {
    let sampledBase: string | undefined;
    let revision: DocumentRevision | undefined;
    let proposed: string | undefined;
    let publicationFailed = false;
    let headingsBefore: readonly string[] | undefined;
    const result = await this.coordinator.enqueue(pageId, {
      kind: 'save',
      content: '',
      referenceGuard: guard,
      sessionContext: {
        getBase: () => {
          this.assertEditable(pageId, options);
          if (this.documentRegistry.get(pageId) !== session || session.state === DocumentState.Disposed) return null;
          sampledBase = session.diskFingerprint;
          return { fingerprint: sampledBase };
        },
        acknowledge: (fingerprint, inspectedBase) => {
          if (proposed === undefined) return;
          if (this.documentRegistry.get(pageId) !== session || session.state === DocumentState.Disposed) {
            publicationFailed = true;
            return;
          }
          if (session.currentRevision !== revision || session.diskFingerprint !== sampledBase ||
              [...(this.pendingBodySaves.get(session)?.values() ?? [])].some(kind => kind === 'ordinary')) {
            // The disk write landed, but a competing edit/save owns the
            // editor now. Never advance its base over the newer buffer.
            if (session.diskFingerprint === sampledBase && sampledBase === undefined) {
              session.diskFingerprint = inspectedBase;
            }
            this.saveCoordinator.rejectSaveRequest(session);
            const path = this.vault.getPage(pageId)?.path;
            if (path) this.failureKinds.set(pageId, classifySaveFailure(new AtomicExternalChangeError(path)));
            publicationFailed = true;
            this.refreshSaveFailures();
            this.emitUnsaved(pageId);
            return;
          }
          this.saveCoordinator.acknowledgeInstalledEdit(
            session, new DocumentTransaction(proposed), fingerprint ?? inspectedBase ?? sampledBase
          );
          this.refreshSaveFailures();
          this.emitUnsaved(pageId);
        },
      },
      transform: (durableMarkdown) => {
        if (this.documentRegistry.get(pageId) !== session || session.state === DocumentState.Disposed ||
            session.diskFingerprint !== sampledBase) throw new Error('Reference source session changed');
        this.assertEditable(pageId, options);
        if ([...(this.pendingBodySaves.get(session)?.values() ?? [])].some(kind => kind === 'ordinary')) {
          throw new Error('Reference source has a competing body save');
        }
        revision = session.currentRevision;
        headingsBefore = this.durableHeadings(pageId);
        const next = transform(revision.markdown, revision, this.getOpenedFromSource(pageId));
        if (next === revision.markdown) return durableMarkdown;
        proposed = next;
        return this.normalizeMarkdownForSave ? this.normalizeMarkdownForSave(next) : next;
      },
    });
    if (result.status !== 'saved') {
      throw new Error(result.status === 'abandoned' ? result.reason : 'Reference changes have not been saved');
    }
    // A dirty source can include a genuine user heading edit. Preserve
    // that maintenance trigger after the Gate tail has released, without
    // re-entering requestSave or retrying an unchanged heading baseline.
    const headingsAfter = this.durableHeadings(pageId);
    if (headingsBefore && headingsAfter && (headingsBefore.length !== headingsAfter.length ||
        headingsBefore.some((heading, index) => heading !== headingsAfter[index]))) {
      await this.reconcileHeadingRename(pageId, headingsBefore);
    }
    if (publicationFailed) throw new Error('Reference changes reached disk but the editor changed; unsaved content retained');
  }

  /**
   * Commits a new revision into the page's open session without persisting
   * it — the Committed-stage half of autosave (docs/architecture/durability-contract.md, Stage
   * 1), decoupled from the Durable-stage write save() performs
   * (docs/archive/legacy/autosave-execution-model.md §3.1). No Gate call, no draft-promotion
   * check, no DocumentState transition beyond what DocumentSession.commit()
   * itself already does (a no-op commit leaves state untouched; a real one
   * stays in whatever state it was already in — Clean or Saving).
   *
   * A silent no-op if the page has no open session: mirrors §4.1's
   * treatment of a save request for a session that no longer exists —
   * nothing to commit into, nothing to do.
   *
   * A real (non-no-op) commit arms/resets this session's autosave timers
   * (docs/archive/legacy/autosave-execution-model.md §5) — checked via DocumentSession.commit()'s
   * own return value (a no-op returns the same revision reference it was
   * already holding), so an identical-content commit never wastes a timer
   * reset on nothing actually having changed.
   */
  public commitEdit(pageId: string, markdown: string, options: EditOptions = {}): void {
    const session = this.documentRegistry.get(pageId);

    if (!session) {
      return;
    }

    this.assertEditable(pageId, options);

    const revisionBefore = session.currentRevision;
    const revisionAfter = session.commit(new DocumentTransaction(markdown));

    if (revisionAfter === revisionBefore) {
      return;
    }

    this.saveCoordinator.scheduleSave(session.id, () => {
      void this.requestSave(pageId);
    });
    this.emitUnsaved(pageId);
  }

  /**
   * The single entry point every background save trigger (debounce, blur,
   * navigation-away, shutdown-flush) calls — never save() directly, and
   * never SaveCoordinator directly (docs/archive/legacy/autosave-execution-model.md §3).
   *
   * Carries no payload: a save request is a signal ("make this session
   * durable if it isn't already"), not content — the content to persist is
   * always read fresh from the session's own currentRevision at the moment
   * it's actually needed, never captured by the caller.
   *
   * Drives the session to a stable Durable state, not just one attempt:
   * if new content commits while this call's own save is still in flight,
   * that content is picked up and saved too, within this same call, before
   * it resolves — so a caller awaiting requestSave() (e.g. a future
   * shutdown flush) can rely on its resolution meaning "durable," not
   * "attempted once." See docs/archive/legacy/autosave-execution-model.md §2 (T9/T10) and §4.1.
   *
   * Never throws: every failure this method's own save() call can produce —
   * synchronous (archived page, missing session) or asynchronous (a Gate
   * failure) — is caught here and converted into the session's SaveError
   * state via SaveCoordinator.failSave(), so a background trigger that
   * doesn't await this call's result can never produce an unhandled
   * rejection (docs/archive/legacy/autosave-execution-model.md §1.3a, §6).
   *
   * Concurrent calls for the same pageId share one underlying attempt: if
   * a call is already in flight for this id, this returns that exact same
   * promise rather than starting a second, independent evaluation. This
   * matters beyond mere efficiency — it's what lets a caller like
   * flushAll() correctly await a save that a different, earlier, never-
   * awaited trigger (e.g. a debounce timer) already started, instead of
   * the redundant call's own evaluate() seeing Saving, suppressing, and
   * resolving immediately while the real write is still in progress.
   */
  public requestSave(pageId: string): Promise<void> {
    const existing = this.inFlightSaves.get(pageId);

    if (existing) {
      return existing;
    }

    const promise = this.runRequestSave(pageId).finally(() => {
      if (this.inFlightSaves.get(pageId) === promise) {
        this.inFlightSaves.delete(pageId);
      }
      this.refreshSaveFailures();
      this.emitUnsaved(pageId);
    });

    this.inFlightSaves.set(pageId, promise);

    return promise;
  }

  private async runRequestSave(pageId: string): Promise<void> {
    const session = this.documentRegistry.get(pageId);

    if (!session) {
      return;
    }

    for (;;) {
      if (this.documentRegistry.get(pageId) !== session) return;
      const pending = this.pendingBodySaves.get(session);
      if (pending?.size) {
        // Join all already-started attempts outside filesystem admission.
        // Re-evaluate the latest committed revision after they settle, even
        // if a new edit arrived during a direct save. Do not immediately
        // retry a failed attempt: retain the established failure policy.
        const settled = await Promise.allSettled([...pending.keys()]);
        if (settled.some(result => result.status === 'rejected') &&
            session.state === DocumentState.SaveError) return;
        continue;
      }
      const decision = this.saveCoordinator.evaluate(
        session.state,
        session.isDirty
      );

      if (decision === 'suppress') {
        return;
      }

      // The page's headings as last made durable — what a heading rename is detected against.
      const headingsBefore = this.durableHeadings(pageId);

      try {
        await this.save(pageId, session.currentRevision.markdown);
        await this.reconcileHeadingRename(pageId, headingsBefore);
      } catch (error) {
        // Two distinct failure shapes reach here (§1.3a's T11a vs T11b),
        // and only one of them still needs handling at this point:
        //
        // T11b (async Gate failure): save() already routed this through
        // saveCoordinator.failSave() and transitioned the session to
        // SaveError *before* re-throwing — nothing further to do here.
        // Calling rejectSaveRequest() again would still leave the state
        // correct (SaveError), but would fire a second, redundant
        // notify() for a state that hasn't actually changed again.
        //
        // T11a (synchronous validation failure — archived page, missing
        // session): save() threw *before* beginSave() ever ran, so the
        // session's state is untouched — still whatever it was before
        // this call (never SaveError from this attempt). Checking state
        // here is what distinguishes the two: only T11a leaves it as
        // anything other than SaveError, and only T11a is what
        // rejectSaveRequest() needs to handle.
        if (session.state !== DocumentState.SaveError) {
          this.saveCoordinator.rejectSaveRequest(session);
          return;
        }

        // T11b: the Gate failed, the revision stays dirty and the session shows as unsaved. Try again on a bounded
        // backoff (SaveCoordinator.scheduleRetry) rather than waiting for the next keystroke. The retry goes
        // through requestSave() again, which reads the *current* revision and shares one in-flight save per page,
        // so it can neither write a stale revision nor race a save another trigger already started. A validation
        // failure (T11a above) is not retried: nothing about it improves with time.
        this.failureKinds.set(pageId, classifySaveFailure(error));
        // A failure that retrying cannot change (a read-only file, a changed-on-disk file, a save whose outcome is
        // in doubt and is inspected on the next explicit save) is not put on the backoff: it waits as
        // 'needs-action' for the user, with the text still dirty and its recovery record kept (ADR-063).
        if (session.isDirty && isRetryableSaveFailure(error)) {
          this.saveCoordinator.scheduleRetry(pageId, () => {
            void this.requestSave(pageId);
            this.refreshSaveFailures();
          });
        }
        return;
      }
    }
  }

  // ---- Save-failure status (what the UI shows, and what a manual retry acts on) ----

  /** Pages whose save has failed and not yet been confirmed saved, with the status the UI should show. */
  private readonly failureStreaks = new Set<string>();
  /** Why each failed page failed, so the notice can say something truer than "try again" (ADR-063). */
  private readonly failureKinds = new Map<string, SaveFailureKind>();
  private failureSnapshot = '';
  private readonly failureListeners = new Set<() => void>();

  /**
   * The save-failure status of one page, or null when it has none.
   * - 'retrying': a retry is running right now.
   * - 'retry-scheduled': the last save failed and an automatic retry is armed.
   * - 'needs-action': the last save failed and no retry is armed (the automatic ones are used up, or the failure was
   *   not one that retries): nothing will save it until the user retries or edits.
   * A save that succeeded clears it; a failed one keeps it for as long as the changes remain unsaved.
   */
  public saveFailureStatus(pageId: string): SaveFailureStatus | null {
    if (!this.failureStreaks.has(pageId)) {
      return null;
    }

    const channels = this.channelStates(pageId);

    if (channels.some(({ state }) => state === DocumentState.Saving)) {
      return 'retrying';
    }

    if (channels.some(({ key }) => this.saveCoordinator.hasPendingRetry(key))) {
      return 'retry-scheduled';
    }

    return 'needs-action';
  }

  /** Why the page's last save failed (`failed` unless something more specific is known), or null when it has no failure. */
  public saveFailureKind(pageId: string): SaveFailureKind | null {
    return this.failureStreaks.has(pageId) ? (this.failureKinds.get(pageId) ?? 'failed') : null;
  }

  /**
   * Keeps the user's unsaved text of a note whose save cannot be retried safely (the file changed on disk) as a new
   * note beside it, and opens that note. Nothing is overwritten: the original note and its unsaved state are left as
   * they are. Returns the new note's id, or null when the note has no session to copy.
   */
  public async saveUnsavedAsNewNote(pageId: string): Promise<string | null> {
    const session = this.documentRegistry.get(pageId);
    const page = this.vault.getPage(pageId);

    if (!session || !page) {
      return null;
    }

    const copyId = await this.create({
      folderId: page.parentId,
      title: `${page.name} (my changes)`,
      body: session.currentRevision.markdown,
      activate: false,
    });
    // The user's text is safe in the copy: now the original follows the disk, which resolves the conflict. The file
    // on disk is never written by any of this.
    await this.adoptDiskVersion(pageId);

    return copyId;
  }

  /** Capture the exact session, sample its base at dequeue, and acknowledge inside the Gate tail. */
  private async enqueueGate(pageId: string, operation: PersistenceOperation, checkBodyEdit?: () => void): Promise<PersistenceResult> {
    const session = this.documentRegistry.get(pageId);
    if (operation.kind === 'save' && session) {
      let sampled: string | undefined;
      return this.coordinator.enqueue(pageId, {
        ...operation,
        sessionContext: {
          getBase: () => {
            checkBodyEdit?.();
            if (this.documentRegistry.get(pageId) !== session || session.state === DocumentState.Disposed) return null;
            sampled = session.diskFingerprint;
            return { fingerprint: sampled };
          },
          acknowledge: fingerprint => {
            if (this.documentRegistry.get(pageId) === session && session.state !== DocumentState.Disposed && session.diskFingerprint === sampled) {
              session.diskFingerprint = fingerprint ?? sampled;
            }
          },
        },
      });
    }
    // Structural operations retain their established acknowledgement until
    // the structural admission/reconciliation batch.
    const inStepWithVault = session !== undefined && session.diskFingerprint === this.vault.getPage(pageId)?.sourceFingerprint;
    const result = await this.coordinator.enqueue(pageId, operation);
    if (result.status === 'saved' && session && inStepWithVault && this.documentRegistry.get(pageId) === session) {
      session.diskFingerprint = result.page.sourceFingerprint ?? session.diskFingerprint;
    }
    return result;
  }

  /** Brings Sync's view of one path up to date from disk. Set by the Composition Root once Sync exists. */
  private externalReconciler: ((absolutePath: string) => Promise<void>) | null = null;

  public setExternalReconciler(reconcile: (absolutePath: string) => Promise<void>): void {
    this.externalReconciler = reconcile;
  }

  /**
   * Ends an editor-versus-disk conflict in the disk's favour: the session takes the text that is on disk now (the
   * unsaved text must already be somewhere safe) and becomes clean, with that text as its base. Writes nothing.
   */
  private async adoptDiskVersion(pageId: string): Promise<void> {
    const session = this.documentRegistry.get(pageId);
    const known = this.vault.getPage(pageId);

    if (!session || !known) {
      return;
    }

    await this.externalReconciler?.(known.path);
    const page = this.vault.getPage(pageId);

    if (!page) {
      return;
    }

    for (const { key } of this.channelStates(pageId)) {
      this.saveCoordinator.cancelPendingRetry(key);
    }
    session.publishInstalled(new DocumentTransaction(page.source.markdown), page.sourceFingerprint);
    this.refreshSaveFailures();
    this.emitUnsaved(pageId);
  }

  /** Every page currently in a save-failure streak, in a stable order. */
  public failedSavePageIds(): readonly string[] {
    return [...this.failureStreaks].sort();
  }

  /** Calls `listener` whenever a page enters, changes or leaves a save-failure status. Returns the unsubscribe. */
  public subscribeSaveFailures(listener: () => void): () => void {
    this.failureListeners.add(listener);

    return () => {
      this.failureListeners.delete(listener);
    };
  }

  /** A stable string that changes exactly when any page's save-failure status does (for useSyncExternalStore). */
  public saveFailureSnapshot(): string {
    return this.failureSnapshot;
  }

  /**
   * Retries a failed save now, by hand. It is the same request every automatic trigger makes (requestSave /
   * requestTitleSave / requestDescriptionSave), so it goes through the Persistence Gate, reads the newest revision,
   * and shares the one in-flight save per page: pressing it while a retry is already running joins that save instead
   * of starting a second. It does not refill the automatic retry budget.
   */
  public async retrySave(pageId: string): Promise<void> {
    for (const { key } of this.channelStates(pageId)) {
      this.saveCoordinator.cancelPendingRetry(key);
    }

    await Promise.all([
      this.requestSave(pageId),
      this.requestTitleSave(pageId),
      this.requestDescriptionSave(pageId),
    ]);
    this.refreshSaveFailures();
  }

  /** The save channels a page has open (body always when a session exists; title and description when edited). */
  private channelStates(pageId: string): { key: string; state: DocumentState; unsaved: boolean }[] {
    const channels: { key: string; state: DocumentState; unsaved: boolean }[] = [];
    const session = this.documentRegistry.get(pageId);

    if (session && session.state !== DocumentState.Disposed) {
      channels.push({ key: pageId, state: session.state, unsaved: session.isDirty || session.state === DocumentState.SaveError });
    }

    const title = this.titleStates.get(pageId);
    if (title) {
      channels.push({ key: this.titleChannelKey(pageId), state: title.state, unsaved: title.isDirty || title.state === DocumentState.SaveError });
    }

    const description = this.descriptionStates.get(pageId);
    if (description) {
      channels.push({
        key: this.descriptionChannelKey(pageId),
        state: description.state,
        unsaved: description.isDirty || description.state === DocumentState.SaveError,
      });
    }

    return channels;
  }

  /**
   * Re-derives the failure streaks and tells subscribers if anything the UI shows changed. A page enters a streak the
   * moment any of its channels is in SaveError, and leaves it only when none of its channels has unsaved changes
   * (so the notice does not flicker off while a retry is in flight).
   */
  private refreshSaveFailures(): void {
    const candidates = new Set<string>(this.failureStreaks);

    for (const session of this.documentRegistry.getAll()) {
      candidates.add(session.id);
    }
    for (const pageId of this.titleStates.keys()) {
      candidates.add(pageId);
    }
    for (const pageId of this.descriptionStates.keys()) {
      candidates.add(pageId);
    }

    for (const pageId of candidates) {
      const channels = this.channelStates(pageId);

      if (channels.some(({ state }) => state === DocumentState.SaveError)) {
        this.failureStreaks.add(pageId);
      } else if (!channels.some(({ unsaved }) => unsaved)) {
        this.failureStreaks.delete(pageId);
        this.failureKinds.delete(pageId);
      }
    }

    const snapshot = JSON.stringify(
      this.failedSavePageIds().map((pageId) => [pageId, this.saveFailureStatus(pageId), this.saveFailureKind(pageId)])
    );

    if (snapshot !== this.failureSnapshot) {
      this.failureSnapshot = snapshot;
      for (const listener of [...this.failureListeners]) {
        listener();
      }
    }
  }

  // ---- Recovery (what the RecoveryJournal snapshots) ----

  private readonly unsavedListeners = new Set<(pageId?: string, urgent?: boolean) => void>();

  /**
   * Calls `listener` whenever a page's unsaved work may have changed: an edit, a save completing or failing, a page
   * closing. The journal re-reads the state itself, so the notification carries no content.
   */
  public subscribeUnsaved(listener: (pageId?: string, urgent?: boolean) => void): () => void {
    this.unsavedListeners.add(listener);

    return () => {
      this.unsavedListeners.delete(listener);
    };
  }

  /** `urgent`: the user is leaving this page, so a snapshot of its unsaved work should be taken now, not after the quiet period. */
  private emitUnsaved(pageId?: string, urgent = false): void {
    for (const listener of [...this.unsavedListeners]) {
      listener(pageId, urgent);
    }
  }

  /** Ids of every page or draft with unsaved work (body, title or description). */
  public unsavedPageIds(): readonly string[] {
    const ids = new Set<string>();

    for (const session of this.documentRegistry.getAll()) ids.add(session.id);
    for (const pageId of this.titleStates.keys()) ids.add(pageId);
    for (const pageId of this.descriptionStates.keys()) ids.add(pageId);

    return [...ids].filter((pageId) => this.channelStates(pageId).some(({ unsaved }) => unsaved));
  }

  /**
   * Everything a recovery snapshot needs for one page or draft, read from where each value actually lives:
   * the body from its DocumentSession, a title or description from its FieldEditState (only when that field has an
   * unsaved change), a draft's folder/type/tags from its descriptor, and the vault's own copy from the Vault. Null
   * when the page has nothing unsaved.
   */
  public recoverableState(pageId: string): RecoverableState | null {
    const page = this.vault.getPage(pageId);
    const draft = page ? undefined : this.draftFor(pageId);

    if (!page && !draft) {
      return null;
    }

    const session = this.documentRegistry.get(pageId);
    const bodyDirty = session !== undefined && session.state !== DocumentState.Disposed && session.isDirty;
    const titleState = this.titleStates.get(pageId);
    const descriptionState = this.descriptionStates.get(pageId);
    const titleDirty = titleState !== undefined && titleState.isDirty;
    const descriptionDirty = descriptionState !== undefined && descriptionState.isDirty;

    if (!bodyDirty && !titleDirty && !descriptionDirty) {
      return null;
    }

    const markdown = bodyDirty ? session.currentRevision.markdown : null;
    const firstLine = (markdown ?? '').split('\n').find((line) => line.trim() !== '')?.replace(/^#+\s*/, '').trim() ?? '';

    return {
      pageId,
      kind: page ? 'page' : 'draft',
      label: page ? page.name : draft?.title || firstLine || 'Untitled note',
      pagePath: page ? page.path : null,
      body: bodyDirty ? { markdown: markdown ?? '', revision: session.revisionNumber } : null,
      title: titleDirty ? titleState.currentValue : null,
      description: descriptionDirty ? descriptionState.currentValue : null,
      vault: page ? { body: page.source.markdown, title: page.name, description: page.metadata.description ?? '' } : null,
      draft: draft
        ? {
            folderId: draft.folderId,
            type: draft.type,
            ...(draft.title !== undefined && { title: draft.title }),
            ...(draft.tags !== undefined && { tags: draft.tags }),
            ...(draft.deterministicPath !== undefined && { deterministicPath: draft.deterministicPath }),
          }
        : null,
    };
  }

  /**
   * How many open pages hold changes that are not safely saved: a body, title or description that is dirty, in
   * SaveError, or still saving. Read-only; used before the window closes to decide whether the user must be asked
   * (Application.checkUnsavedBeforeClose()).
   */
  public unsavedPageCount(): number {
    return this.unsavedPageIds().length;
  }

  /** The title channel's SaveCoordinator key — distinct from `pageId` so it can never collide with the body channel's timers/stale-guard entries for the same page. */
  private titleChannelKey(pageId: string): string {
    return `${pageId}:title`;
  }

  /**
   * Commits a persisted page's title in memory only — the title-channel
   * counterpart to commitEdit() (docs/archive/legacy/autosave-execution-model.md §3.1's
   * "commit without persisting" contract), then arms the title channel's
   * own, longer-cadence timers (TITLE_AUTOSAVE_DEBOUNCE_MS/CEILING_MS —
   * see their own doc comment for why title uses a different policy than
   * the body while sharing the identical SaveCoordinator mechanism).
   *
   * Only valid for a real, persisted page — a draft's title has no
   * separate commit/persist split and continues to go through
   * updateDraftTitle() unconditionally; a caller mistakenly calling this
   * for a draft id fails loudly here rather than entering a save loop
   * that can only ever fail (the Gate's 'rename' kind abandons for an id
   * with no Vault page).
   */
  public commitTitle(pageId: string, title: string): void {
    const page = this.vault.getPage(pageId);

    if (!page) {
      throw new Error(`Page not found: ${pageId}`);
    }

    this.assertEditable(pageId);

    const titleState =
      this.titleStates.get(pageId) ?? new FieldEditState(page.name);

    this.titleStates.set(pageId, titleState);

    const changed = titleState.currentValue !== title;
    titleState.commit(title);

    if (changed) this.notifyCommittedFields();

    this.saveCoordinator.scheduleSave(
      this.titleChannelKey(pageId),
      () => {
        void this.requestTitleSave(pageId);
      },
      {
        debounceMs: TITLE_AUTOSAVE_DEBOUNCE_MS,
        ceilingMs: TITLE_AUTOSAVE_CEILING_MS,
      }
    );
    this.emitUnsaved(pageId);
  }

  /**
   * The title channel's counterpart to requestSave() — same single-entry-
   * point, coalescing, and never-throws contract, evaluated against the
   * page's FieldEditState<string> instead of its DocumentSession. Every
   * trigger that should flush a still-debouncing title (its own timer,
   * blur, navigation-away, shutdown) calls this; a body-only trigger
   * (the body's own debounce) never does, so the two channels' cadences
   * stay genuinely independent (see SaveCoordinator's class doc comment).
   *
   * A silent no-op if this page has no title-editing activity (no
   * FieldEditState was ever created) — mirrors runRequestSave()'s "no
   * session" no-op for a page that was never opened.
   */
  public requestTitleSave(pageId: string): Promise<void> {
    const key = this.titleChannelKey(pageId);
    const existing = this.inFlightSaves.get(key);

    if (existing) {
      return existing;
    }

    const promise = this.runRequestTitleSave(pageId).finally(() => {
      if (this.inFlightSaves.get(key) === promise) {
        this.inFlightSaves.delete(key);
      }
      this.refreshSaveFailures();
      this.emitUnsaved(pageId);
    });

    this.inFlightSaves.set(key, promise);

    return promise;
  }

  private async runRequestTitleSave(pageId: string): Promise<void> {
    const titleState = this.titleStates.get(pageId);

    if (!titleState) {
      return;
    }

    const key = this.titleChannelKey(pageId);

    for (;;) {
      const decision = this.saveCoordinator.evaluate(
        titleState.state,
        titleState.isDirty
      );

      if (decision === 'suppress') {
        return;
      }

      const value = titleState.currentValue;

      titleState.beginSave();
      this.saveCoordinator.beginChannelSave(key, value);

      try {
        await this.rename(pageId, value);

        if (this.saveCoordinator.completeChannelSave(key, value)) {
          const before = this.getLiveTitle(pageId);
          titleState.markSaved(value);
          if (before !== this.getLiveTitle(pageId)) this.notifyCommittedFields();
        }
      } catch (error) {
        // A title another note already has is refused up front, not a failed save: nothing was written, and
        // "Couldn’t save changes" would be untrue. The channel returns to idle with its saved value as it was; the
        // field keeps what was typed (the title editor says why, and reverts or stays open as it always does).
        if (error instanceof NameTakenError) {
          if (this.saveCoordinator.failChannelSave(key, value)) {
            titleState.markSaved(titleState.savedValue);
          }
          return;
        }

        // Mirrors runRequestSave()'s T11a/T11b split: rename() can throw
        // either before enqueueing (page not found — a title-channel
        // entry for a since-deleted page) or after a Gate failure. Either
        // way, only a still-current (non-stale) failure should transition
        // this channel to SaveError — a superseded attempt's failure must
        // not clobber a newer, still-in-flight or already-succeeded one.
        if (this.saveCoordinator.failChannelSave(key, value)) {
          titleState.markSaveFailed();
          this.failureKinds.set(pageId, classifySaveFailure(error));
          // Same bounded backoff as the body (SaveCoordinator.scheduleRetry), through the same request path, and
          // only for a failure that retrying can change.
          if (isRetryableSaveFailure(error)) {
            this.saveCoordinator.scheduleRetry(key, () => {
              void this.requestTitleSave(pageId);
            });
          }
        }
        return;
      }
    }
  }

  /** The description channel's SaveCoordinator key — distinct from `pageId`/titleChannelKey() so it can never collide with either. */
  private descriptionChannelKey(pageId: string): string {
    return `${pageId}:description`;
  }

  /**
   * Commits a persisted page's description in memory only — the
   * description-channel counterpart to commitTitle(), same contract, but
   * armed with SaveCoordinator's default autosave cadence (no
   * debounceMs/ceilingMs override) rather than title's own longer one,
   * since a description edit is an ordinary metadata write, not a
   * filesystem rename.
   *
   * Only valid for a real, persisted page — a draft's description has no
   * separate commit/persist split and goes through updateMetadata()'s own
   * draft-promotion branch instead, unconditionally, mirroring
   * updateDraftTitle()'s relationship to rename().
   */
  public commitDescription(pageId: string, description: string): void {
    const page = this.vault.getPage(pageId);

    if (!page) {
      throw new Error(`Page not found: ${pageId}`);
    }

    this.assertEditable(pageId);

    const descriptionState =
      this.descriptionStates.get(pageId) ??
      new FieldEditState(page.metadata.description ?? '');

    this.descriptionStates.set(pageId, descriptionState);
    const changed = descriptionState.currentValue !== description;
    descriptionState.commit(description);
    if (changed) this.notifyCommittedFields();

    this.saveCoordinator.scheduleSave(this.descriptionChannelKey(pageId), () => {
      void this.requestDescriptionSave(pageId);
    });
    this.emitUnsaved(pageId);
  }

  /**
   * The description channel's counterpart to requestTitleSave() — same
   * single-entry-point, coalescing, never-throws contract, flushing
   * through updateMetadata({ description }) instead of rename(). A silent
   * no-op if this page has no description-editing activity.
   */
  public requestDescriptionSave(pageId: string): Promise<void> {
    const key = this.descriptionChannelKey(pageId);
    const existing = this.inFlightSaves.get(key);

    if (existing) {
      return existing;
    }

    const promise = this.runRequestDescriptionSave(pageId).finally(() => {
      if (this.inFlightSaves.get(key) === promise) {
        this.inFlightSaves.delete(key);
      }
      this.refreshSaveFailures();
      this.emitUnsaved(pageId);
    });

    this.inFlightSaves.set(key, promise);

    return promise;
  }

  private async runRequestDescriptionSave(pageId: string): Promise<void> {
    const descriptionState = this.descriptionStates.get(pageId);

    if (!descriptionState) {
      return;
    }

    const key = this.descriptionChannelKey(pageId);

    for (;;) {
      const decision = this.saveCoordinator.evaluate(
        descriptionState.state,
        descriptionState.isDirty
      );

      if (decision === 'suppress') {
        return;
      }

      const value = descriptionState.currentValue;

      descriptionState.beginSave();
      this.saveCoordinator.beginChannelSave(key, value);

      try {
        // Empty commits as `null`, not `''` — the same domain-level
        // null-means-no-value convention PageMetadata.description already
        // uses (resolvePageMetadata's own `?? null` default), so clearing a
        // description omits the frontmatter key on the next write instead
        // of leaving a literal, meaningless `description: ` line.
        await this.updateMetadata(pageId, { description: value || null });

        if (this.saveCoordinator.completeChannelSave(key, value)) {
          const before = this.getLiveDescription(pageId);
          descriptionState.markSaved(value);
          if (before !== this.getLiveDescription(pageId)) this.notifyCommittedFields();
        }
      } catch (error) {
        // Mirrors runRequestTitleSave()'s T11a/T11b split.
        if (this.saveCoordinator.failChannelSave(key, value)) {
          descriptionState.markSaveFailed();
          this.failureKinds.set(pageId, classifySaveFailure(error));
          if (isRetryableSaveFailure(error)) {
            this.saveCoordinator.scheduleRetry(key, () => {
              void this.requestDescriptionSave(pageId);
            });
          }
        }
        return;
      }
    }
  }

  /**
   * Shutdown flush (docs/archive/legacy/autosave-execution-model.md §7): flushes every
   * session that either has unsaved content or is already mid-save,
   * bounded by timeoutMs so a single hung write can never block
   * application exit indefinitely. Called once, from Application.close(),
   * before that method's own teardown sequence (watcher stop, service
   * disposal, timer cancellation, registry clear) — this must run first,
   * while every session is still live, since disposal makes a session's
   * commit()/beginSave()/markSaved()/markSaveFailed() inert (M1/M4) and
   * DocumentRegistry.clear() removes it from getAll() entirely.
   *
   * No special-casing between an already-Saving session and a dirty-but-
   * idle one — both are simply passed to requestSave(), uniformly.
   * Because requestSave() now shares one in-flight promise per id, a
   * Saving session's requestSave() call joins whatever attempt is already
   * running (rather than seeing Saving, suppressing, and resolving
   * immediately) — flushAll() genuinely waits for it, not just for a
   * redundant no-op.
   *
   * Every session's flush runs independently via Promise.allSettled —
   * never sequential await in a loop — so one slow or permanently-failing
   * document (e.g. archived out from under its session) never delays or
   * blocks another's successful flush, mirroring the Gate's own per-page
   * failure isolation. requestSave() itself never throws (§1.3a), so
   * "settled" and "resolved" are equivalent here in practice — allSettled
   * is used anyway as the explicit, defensive form of that guarantee.
   */
  /**
   * Whether any open page still has a change that is not saved (its body, title or description is dirty or
   * being saved). A synchronous snapshot — `flushAll` cannot say this, since it only acts on what was dirty when
   * it was called.
   */
  public hasUnsavedWork(): boolean {
    const isUnsaved = (state: { isDirty: boolean; state: DocumentState }) =>
      state.isDirty || state.state === DocumentState.Saving;

    return (
      this.documentRegistry.getAll().some((session) => session.isDirty || session.state === DocumentState.Saving) ||
      [...this.titleStates.values()].some(isUnsaved) ||
      [...this.descriptionStates.values()].some(isUnsaved)
    );
  }

  public async flushAll(timeoutMs: number): Promise<void> {
    const dirtyOrSaving = this.documentRegistry
      .getAll()
      .filter(
        (session) => session.isDirty || session.state === DocumentState.Saving
      );

    // Shutdown is the same "nothing dirty may survive this moment"
    // boundary flushActivePage() already applies to navigation, extended
    // to every open page's title channel, not just the active one's.
    const dirtyOrSavingTitlePageIds = [...this.titleStates.entries()]
      .filter(
        ([, titleState]) =>
          titleState.isDirty || titleState.state === DocumentState.Saving
      )
      .map(([pageId]) => pageId);

    // Same shutdown boundary, extended to the description channel.
    const dirtyOrSavingDescriptionPageIds = [
      ...this.descriptionStates.entries(),
    ]
      .filter(
        ([, descriptionState]) =>
          descriptionState.isDirty ||
          descriptionState.state === DocumentState.Saving
      )
      .map(([pageId]) => pageId);

    if (
      dirtyOrSaving.length === 0 &&
      dirtyOrSavingTitlePageIds.length === 0 &&
      dirtyOrSavingDescriptionPageIds.length === 0
    ) {
      return;
    }

    const flushes = Promise.allSettled([
      ...dirtyOrSaving.map((session) => this.requestSave(session.id)),
      ...dirtyOrSavingTitlePageIds.map((pageId) =>
        this.requestTitleSave(pageId)
      ),
      ...dirtyOrSavingDescriptionPageIds.map((pageId) =>
        this.requestDescriptionSave(pageId)
      ),
    ]);

    await Promise.race([
      flushes,
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }

  /**
   * Archived pages are view-only: editing one is rejected until it is
   * restored. This is the one business rule this method owns — it re-reads
   * the Vault rather than trusting the session's own snapshot, so a page
   * archived after its session was opened is caught on the very next edit.
   * Only applies once a page is real; a draft is never archived.
   *
   * If pageId has no Vault page yet, this is the draft's first save
   * (ADR-017 §4 — shouldPromoteDraft, "!vault.getPage(id)"): it persists
   * through the same Gate `create` path create() uses (persistDraft),
   * instead of the ordinary `save` kind. This is only ever a guess made
   * here for which Gate call to make — correctness against a second,
   * racing save on the same still-unpersisted draft is the Gate's own
   * dequeue-time guard (PagePersistenceCoordinator.runCreate), not this
   * check (ADR-017 §4 concurrency correction).
   */
  public save(pageId: string, markdown: string, options: EditOptions = {}): Promise<void> {
    const session = this.documentRegistry.get(pageId);
    if (!session) return this.saveOnce(pageId, markdown, options);
    if (options.referenceGuard) {
      const expected = session.currentRevision;
      return this.mutateBody(pageId, (_current, source) => {
        if (source !== expected) throw new Error('Reference source revision changed');
        return markdown;
      }, options);
    }
    return this.trackBodySave(session, () => this.saveOnce(pageId, markdown, options));
  }

  private trackBodySave(session: DocumentSession, run: () => Promise<void>, kind: 'ordinary' | 'reference' = 'ordinary'): Promise<void> {
    const pending = this.pendingBodySaves.get(session) ?? new Map<Promise<void>, 'ordinary' | 'reference'>();
    this.pendingBodySaves.set(session, pending);
    // Register before beginSave() can synchronously notify a subscriber
    // that requests a flush. Invoke saveOnce synchronously as before;
    // callers still commit their revision in invocation order.
    let resolve!: () => void;
    let reject!: (error: unknown) => void;
    const completion = new Promise<void>((done, fail) => {
      resolve = done;
      reject = fail;
    });
    pending.set(completion, kind);
    const settled = () => {
      pending.delete(completion);
      if (pending.size === 0) this.pendingBodySaves.delete(session);
    };
    void run().then(
      () => { settled(); resolve(); },
      error => { settled(); reject(error); }
    );
    return completion;
  }

  private async saveOnce(pageId: string, markdown: string, options: EditOptions): Promise<void> {
    this.assertEditable(pageId, options);
    options.referenceGuard?.assertCurrent();
    const session = this.documentRegistry.get(pageId);

    if (!session) {
      throw new Error(`No open document session for page: ${pageId}`);
    }

    const page = this.vault.getPage(pageId);
    const draftDescriptor = page ? undefined : this.draftFor(pageId);
    const isDraft = draftDescriptor !== undefined;

    // !page alone doesn't mean "draft" — a page opened normally can be
    // removed out from under its still-open session (e.g. by Sync). Only
    // an id this class itself registered via openDraft()/openAtPath()/
    // create() is a genuine draft; anything else missing from the Vault
    // is the pre-existing "vanished" error, unchanged.
    if (!page && !isDraft) {
      throw new Error(`Page not found: ${pageId}`);
    }

    if (page && this.vault.isPageEffectivelyArchived(page) && !options.allowArchived) {
      throw new Error(
        `Cannot edit archived page: ${pageId}. Restore it before editing.`
      );
    }

    session.commit(new DocumentTransaction(markdown));
    this.saveCoordinator.beginSave(session);

    const revision = session.currentRevision;
    // Table-column normalization (docs/architecture/durability-contract.md's Durable stage
    // only) — applied to the string handed to the Gate/draft-persist path,
    // never to `revision` itself: `session`'s own committed content (what
    // the open editor's `syncMarkdownIntoView`/undo history/dirty-check
    // all reason about) stays exactly what the user typed. `completeSave`
    // below is still called with this same, un-normalized `revision`, so
    // dirty-state tracking is entirely unaffected by what actually landed
    // on disk. A no-op function reference when unset (see this class's own
    // constructor doc comment) — every existing caller/test that doesn't
    // supply one keeps writing `revision.markdown` verbatim, unchanged.
    const durableContent = this.normalizeMarkdownForSave
      ? this.normalizeMarkdownForSave(revision.markdown)
      : revision.markdown;

    try {
      if (page) {
        const result = await this.enqueueGate(pageId, {
          kind: 'save',
          content: durableContent,
          ...(options.referenceGuard && { referenceGuard: options.referenceGuard }),
          // The Gate samples the captured session's base at dequeue.
        }, () => this.assertEditable(pageId, options));

        if (result.status === 'abandoned') {
          this.saveCoordinator.failSave(session, revision);
          return;
        }

        // The Gate has acknowledged the installed base before releasing its queue.
      } else {
        if (!draftDescriptor) {
          throw new Error(`Page not found: ${pageId}`);
        }

        const created = await this.persistDraft(pageId, draftDescriptor, durableContent);
        session.diskFingerprint = created.sourceFingerprint;
      }

      this.saveCoordinator.completeSave(session, revision);
    } catch (error) {
      this.saveCoordinator.failSave(session, revision);
      this.refreshSaveFailures();
      this.emitUnsaved(pageId);
      throw error;
    }
  }

  /**
   * Updates user-editable metadata (description, icon, cover, coverHidden,
   * coverLayout, favorite) for a page — persisted or still a draft.
   *
   * Persisted branch (unchanged from before this milestone): deliberately
   * does not touch DocumentSession or SaveCoordinator — a metadata edit is
   * not a document-revision event, so it persists the Vault's current
   * durable body (page.source.markdown) alongside the patch, leaving any
   * dirty editor buffer untouched. Reuses the Gate's 'save' kind (see
   * PagePersistenceCoordinator) rather than a dedicated operation kind,
   * since the write-parse-rebuild-replace pipeline it needs is exactly the
   * one 'save' already runs. Same archived-page guard as save(): metadata
   * is part of a page's editable surface, not a structural property like
   * status/path, so an archived page stays fully view-only until restored.
   *
   * Draft branch: a patch is a committed, persistent, user-owned change —
   * the same category as a title or body commit — only for the keys whose
   * value actually differs from what a blank page would already have.
   * "Blank page" is resolvePageMetadata({}) — the exact defaulting
   * PageBuilder itself uses for missing frontmatter, not a
   * separately-maintained table, so this check never needs revisiting when
   * a new EditablePageMetadata field is added (Description milestone,
   * draft-promotion generalization). A patch matching every field's
   * default (e.g. { favorite: false } on a draft that was never favorited)
   * is not a committed change: no promotion, no error, a true no-op — the
   * check is enforced here, not assumed from the caller, so a future
   * caller that isn't today's UI cannot trigger a spurious promotion.
   *
   * Daily Notes (descriptor.deterministicPath set) DO participate, per
   * ADR-017's second amendment (Cover Image milestone) — a genuine
   * committed metadata change (e.g. "Cover image") is the same kind of
   * explicit, affirmative user action as a body edit, not incidental
   * interaction with an unopened draft, so it promotes exactly like
   * save()'s body trigger already does for one. `persistDraft` already
   * resolves a deterministicPath draft's destination/folder chain
   * correctly (that's how body-triggered promotion already works for a
   * Daily Note), so no change was needed there — only this method's own
   * exclusion, which predated that reasoning being applied to metadata,
   * is removed. updateDraftTitle() remains excluded: a Daily Note's title
   * is derived from its date and is never user-committed, so there is no
   * affirmative action for it to represent.
   */
  public async updateMetadata(
    pageId: string,
    patch: Partial<EditablePageMetadata>,
    options: EditOptions = {}
  ): Promise<void> {
    this.assertEditable(pageId, options);
    patch = normalizeIconPatch(patch, options.referenceGuard && options.expectedIconImage !== undefined ? 'reference-rewrite' : 'selection');
    const page = this.vault.getPage(pageId);

    if (page) {
      if (this.vault.isPageEffectivelyArchived(page) && !options.allowArchived) {
        throw new Error(
          `Cannot edit archived page: ${pageId}. Restore it before editing.`
        );
      }

      const result = await this.enqueueGate(pageId, {
        kind: 'save',
        ...(options.referenceGuard && { referenceGuard: options.referenceGuard }),
        metadataTransform: current => {
          this.assertEditable(pageId, options);
          if (this.vault.isPageEffectivelyArchived(current) && !options.allowArchived) {
            throw new Error(`Cannot edit archived page: ${pageId}. Restore it before editing.`);
          }
          if (options.expectedCover !== undefined && current.metadata.cover?.trim() !== options.expectedCover) return null;
          if (options.expectedIconImage !== undefined && current.metadata.iconImage?.trim() !== options.expectedIconImage) return null;
          if (options.expectedIdentity && ((current.metadata.icon ?? null) !== options.expectedIdentity.icon || (current.metadata.iconImage ?? null) !== options.expectedIdentity.iconImage)) {
            throw new Error('The icon changed while the image was being imported');
          }
          return this.withEditedKeysCanonicalized(current, patch);
        },
      });

      if (result.status === 'abandoned') {
        throw new Error(`Page not found: ${pageId}`);
      }

      return;
    }

    const descriptor = this.draftFor(pageId);

    if (!descriptor) {
      throw new Error(`Page not found: ${pageId}`);
    }

    const defaults = resolvePageMetadata({});
    const keys = Object.keys(patch) as (keyof EditablePageMetadata)[];
    const isCommittedChange = keys.some((key) => key === 'iconImage'
      ? (patch.iconImage ?? null) !== (defaults.iconImage ?? null)
      : patch[key] !== defaults[key]);

    if (!isCommittedChange) {
      return;
    }

    const body =
      this.documentRegistry.get(pageId)?.currentRevision.markdown ?? '';

    // Custom-property lines are not a PageFrontmatter field: persistDraft writes them as their own
    // `unownedLines`, in the same create.
    const { unownedFrontmatter, ...metadataPatch } = patch;

    // An upload that loses a promotion race must never merge its stale full
    // draft body. The admitted create refuses instead of overwriting the winner.
    const referenceGuard = options.referenceGuard;
    const guardedDraft = referenceGuard && options.expectedIdentity ? {
      ...referenceGuard,
      assertCurrent: () => {
        referenceGuard.assertCurrent();
        if (this.vault.getPage(pageId) || !this.draftFor(pageId)) {
          throw new Error('The note changed while the image was being imported; choose the icon again');
        }
      },
    } : referenceGuard;
    // The serialized create intentionally omits cleared identity fields. If
    // another promotion wins, carry the original explicit metadata intent
    // (including nulls) rather than recovering it from that document.
    const metadataOnExisting = patch.icon !== undefined || patch.iconImage !== undefined
      ? (current: Page) => {
          this.assertEditable(pageId, options);
          return this.withEditedKeysCanonicalized(current, patch);
        }
      : undefined;
    await this.persistDraft(pageId, descriptor, body, metadataPatch, unownedFrontmatter, guardedDraft, metadataOnExisting);
  }

  /**
   * A property change on a draft: the draft has no frontmatter yet, so the change starts from
   * nothing, and what it writes is the draft's first persistent change — it is promoted through
   * persistDraft(), the one path every other promoting change (title, body, metadata) uses, with the
   * property lines in the same create. A change that writes nothing (`null`) or is refused (throws)
   * leaves the draft a draft: nothing is created.
   */
  private async materializeDraftWithProperties(
    pageId: string,
    change: (state: PropertyFrontmatter) => PropertyFrontmatter | null
  ): Promise<void> {
    const descriptor = this.draftFor(pageId);

    if (!descriptor) {
      throw new Error(`Page not found: ${pageId}`);
    }

    const next = change({ lines: [] });

    if (next === null) {
      return;
    }

    const body = this.documentRegistry.get(pageId)?.currentRevision.markdown ?? '';

    await this.persistDraft(pageId, descriptor, body, undefined, next.lines);
  }

  /**
   * Removes item `index` (shown as `value`) from list custom property
   * `key`, in this page's frontmatter only — the pill's dismiss button.
   * Only that item's text goes (removeCustomListItem): every other line of
   * preserved frontmatter stays byte-identical, and no other page is read
   * or written. Rejects, with no write, when the item there no longer has
   * `value` (the file changed since it was shown), the property isn't a
   * list, or the page is archived/unknown. Written like
   * renameCustomProperty(): the Gate's 'save' with a metadata patch.
   */
  public async removeCustomPropertyItem(
    pageId: string,
    key: string,
    index: number,
    value: string
  ): Promise<void> {
    await this.saveCustomFrontmatter(pageId, (lines) => removeCustomListItem(lines, key, index, value));
  }

  /**
   * Replaces list custom property `key`'s complete value with `value`, in
   * this page's frontmatter only — the pill editor committing its list
   * (adding, editing or removing a value). Only that property's lines
   * change (setCustomListValue): its flow/block form and every unchanged
   * item's spelling are kept, and every other line of preserved
   * frontmatter stays byte-identical. Rejects, with no write, when the
   * property isn't a list on this page, a value has a line break, or the
   * page is archived/unknown. Written like removeCustomPropertyItem(): the
   * Gate's 'save' with a metadata patch.
   */
  public async setCustomPropertyList(
    pageId: string,
    key: string,
    value: readonly string[]
  ): Promise<void> {
    await this.saveCustomFrontmatter(pageId, (lines) => setCustomListValue(lines, key, value));
  }

  /**
   * `patch` plus, when the file spells any of the patched properties'
   * keys differently from canonical (`Aliases:`), the page's key
   * spellings without those entries — so this, the first intentional edit
   * of that property, writes its canonical key (`aliases:`). Spellings of
   * properties the patch doesn't touch are kept, so an unrelated edit
   * never rewrites them. EditablePageMetadata's field names are their
   * canonical frontmatter keys.
   */
  private withEditedKeysCanonicalized(
    page: Page,
    patch: Partial<EditablePageMetadata>
  ): Partial<PageMetadata> {
    const spellings = page.metadata.frontmatterKeySpellings;

    if (!spellings || !Object.keys(patch).some((key) => key in spellings)) {
      return patch;
    }

    const kept = Object.fromEntries(
      Object.entries(spellings).filter(([key]) => !(key in patch))
    );

    return { ...patch, frontmatterKeySpellings: kept };
  }

  /**
   * Renames one of a page's custom properties (a frontmatter key Clutter
   * doesn't own) to `name`, in this page's frontmatter only — never across
   * other pages. Only the key changes: its value lines, and every other
   * line of preserved frontmatter, are written back byte-identical
   * (renameCustomProperty), so its value and inferred type are kept.
   *
   * Rejects (no write) when the name is empty, a system property's
   * canonical key in any letter case, unreadable as a key, or already
   * another custom key on this page (ignoring letter case — `Priority` and
   * `priority` can't coexist; a property may change only its own case) — validateCustomPropertyName, the same
   * rule the property-name field checks first for feedback. An unchanged
   * name is a no-op. Same archived-page guard as updateMetadata(); the
   * write is the Gate's 'save' with a metadata patch, exactly like it.
   */
  public async renameCustomProperty(pageId: string, key: string, name: string): Promise<void> {
    await this.saveFrontmatterState(pageId, (state) => {
      if (name.trim() === key) {
        return null;
      }

      const problem = validateCustomPropertyName(state.lines, key, name);

      if (problem) {
        throw new Error(`Cannot rename property "${key}" to "${name}": ${problem}.`);
      }

      return renameCustomPropertyLines(state, key, name);
    });
  }

  /**
   * Adds custom property `name` of the given type to this page's
   * frontmatter only, after every existing line — which stay
   * byte-identical (addCustomProperty). It starts empty or with a value,
   * written so it reads back as exactly its type: an empty number, date
   * or url keeps it as a `# type` comment, an empty list is `name: []`
   * (see customFrontmatter.ts). Rejects, with no write, a name that is
   * empty, a system property's key, unreadable as a key, or the same as
   * another custom key ignoring letter case — validateCustomPropertyName,
   * the one rule renameCustomProperty() also uses — or a value that
   * doesn't read back as the type. Same archived-page guard and Gate
   * `save` as renameCustomProperty().
   */
  public async addCustomProperty(
    pageId: string,
    name: string,
    property: NewCustomProperty
  ): Promise<void> {
    // A custom property is displayed because its key exists, so there is
    // nothing to list; adding one also lifts an explicit hide, so a first
    // property makes the section appear — all in the same save.
    await this.saveFrontmatterState(pageId, (state) => addCustomPropertyLines(state, name, property));
  }

  /**
   * Lists system property `key` (`tags`, `aliases`, `created`, `modified`)
   * on this page by declaring its key in the frontmatter (an empty `created:` /
   * `modified:` when the page has no value, `tags: []` / `aliases: []` for the
   * lists) — and lifts an explicit `showProperties: false`, so choosing a
   * property when none is shown makes the section appear — in one save.
   * Existing values are untouched. Already listed in a visible section is a no-op. Any other key
   * is refused, with no write: a custom property is displayed because its
   * key exists. Same guard and Gate `save` as renameCustomProperty().
   */
  public async addSystemProperty(pageId: string, key: PageSystemPropertyKey): Promise<void> {
    if (!isPageSystemPropertyKey(key)) {
      throw new Error(`"${key}" is not a system property that can be added.`);
    }

    // A draft has no entry order yet to declare the key in: persist it first (a new note declares no
    // dates), then declare the property against the file's own order, so listing one lists only that one.
    if (!this.vault.getPage(pageId) && this.draftFor(pageId)) {
      await this.materializeDraftWithProperties(pageId, () => ({ lines: [] }));
    }

    await this.saveFrontmatterState(pageId, (state) => addSystemPropertyLines(state, key));
  }

  /**
   * Sets scalar custom property `key`'s value on this page only, written
   * as `type` (setCustomScalarValue) — `null` clears it without losing
   * its type (`key: # date`; text just empties). Every other line stays
   * byte-identical. Rejects, with no write, a missing or list property,
   * or a value that doesn't read back as `type`. Same guard and Gate
   * `save` as renameCustomProperty().
   */
  public async setCustomPropertyValue(
    pageId: string,
    key: string,
    type: CustomScalarType,
    value: CustomScalarValue | null
  ): Promise<void> {
    await this.saveCustomFrontmatter(pageId, (lines) => setCustomScalarValue(lines, key, type, value));
  }

  /**
   * Hides or shows the whole Properties section. Hiding writes only
   * `showProperties: false` — every property and value stays as it is;
   * showing removes that entry (`showProperties: true` is never written). Setting what it already is writes nothing. Same guard and Gate
   * `save` as addSystemProperty().
   */
  public async setPropertiesSectionHidden(pageId: string, hidden: boolean): Promise<void> {
    await this.saveFrontmatterState(pageId, (state) => setSectionHiddenLines(state, hidden));
  }

  /**
   * Deletes custom property `key` from this page's frontmatter: its lines go
   * (removeCustomProperty) in a single save. Rejects, with no write, a key
   * that isn't a custom property here — a system Property (`tags`,
   * `created`, …) or the reserved `properties` cannot be deleted this way.
   * When nothing is left to show afterwards the note returns to its
   * never-configured state (see propertyLines.ts). Same guard and Gate
   * `save` as renameCustomProperty().
   */
  public async deleteCustomProperty(pageId: string, key: string): Promise<void> {
    await this.saveFrontmatterState(pageId, (state) => deleteCustomPropertyLines(state, key));
  }

  /**
   * Removes a system property from the Properties list: its key leaves the
   * frontmatter with its value (ADR-058 — a property is declared by its key).
   * Body `#tags` are independent of all of this. Not listed is a no-op.
   * Any other key is refused, with no write. Same guard and Gate `save` as
   * addSystemProperty().
   */
  public async removeSystemProperty(pageId: string, key: PageSystemPropertyKey): Promise<void> {
    if (!isPageSystemPropertyKey(key)) {
      throw new Error(`"${key}" is not a property that can be removed.`);
    }

    await this.saveFrontmatterState(pageId, (state) => removeSystemPropertyLines(state, key));
  }

  /**
   * Reorders the page's displayed properties to `keys` — system canonical keys and custom property
   * names, in the order they should now appear — by moving the property's whole frontmatter entry
   * (`movedKey`, when the caller knows which one moved) to its new place (reorderPropertiesLines): a nested
   * mapping or list goes with its key line, every other entry stays where it is, and no
   * configuration is written (ADR-058). The physical order of the entries is
   * the Properties list's order; nothing else stores it. An order that changes nothing writes nothing.
   * Same archived-page guard and Gate `save` as renameCustomProperty().
   */
  public async reorderProperties(pageId: string, keys: readonly string[], movedKey?: string): Promise<void> {
    await this.saveFrontmatterState(pageId, (state) => reorderPropertiesLines(state, keys, movedKey));
  }

  /**
   * Resets this page's properties: every custom property goes from its
   * frontmatter (removeCustomProperty — keys and values) and the whole
   * `properties:` block goes with them (removePropertiesBlock), so no system
   * property is listed and the section is neither hidden nor shown — the
   * never-configured state, in one save. System values (tags, aliases,
   * created, modified) are untouched. Every other line stays byte-identical;
   * a page already in that state writes nothing. Same guard and Gate `save`
   * as deleteCustomProperty().
   */
  public async deleteAllProperties(pageId: string): Promise<void> {
    await this.saveFrontmatterState(pageId, (state) => deleteAllPropertiesLines(state));
  }

  /**
   * The one write every property method above shares: the Gate's 'save' with a metadata patch carrying
   * this page's new preserved frontmatter lines — and, when a change moved entries, the new physical
   * order of the file's entries — only this page, never its body or any other page. `change` gets the
   * current state and returns the new one (or null for a no-op); it throws to refuse at dequeue, before any disk write. The order in the patch only matters to the write: the saved document is parsed again
   * and the page rebuilt from the file (the Gate's write-parse-rebuild-replace), so the page's order is
   * always the file's.
   */
  private async saveFrontmatterState(
    pageId: string,
    change: (state: PropertyFrontmatter) => PropertyFrontmatter | null
  ): Promise<void> {
    this.assertEditable(pageId);
    const page = this.vault.getPage(pageId);

    if (!page) {
      await this.materializeDraftWithProperties(pageId, change);
      return;
    }

    if (this.vault.isPageEffectivelyArchived(page)) {
      throw new Error(`Cannot edit archived page: ${pageId}. Restore it before editing.`);
    }

    const result = await this.enqueueGate(pageId, {
      kind: 'save',
      metadataTransform: current => {
        this.assertEditable(pageId);
        if (this.vault.isPageEffectivelyArchived(current)) {
          throw new Error(`Cannot edit archived page: ${pageId}. Restore it before editing.`);
        }
        const next = change({
          lines: current.metadata.unownedFrontmatter ?? [],
          order: current.metadata.frontmatterEntryOrder,
        });
        if (next === null) return null;
        return {
          unownedFrontmatter: next.lines,
          ...(next.order !== undefined && { frontmatterEntryOrder: next.order }),
          ...systemValuePatch(next),
        };
      },
    });

    if (result.status === 'abandoned') {
      throw new Error(`Page not found: ${pageId}`);
    }
  }

  /** A property change that only edits preserved lines (a value, a list item, the template marker): the entry order is as it was. */
  private async saveCustomFrontmatter(
    pageId: string,
    change: (lines: readonly string[]) => string[] | null
  ): Promise<void> {
    await this.saveFrontmatterState(pageId, (state) => {
      const lines = change(state.lines);

      return lines === null ? null : { lines, order: state.order };
    });
  }

  /**
   * Archiving is soft — the page still exists, just relocated and
   * restatused — so unlike delete() this never touches Workspace, whether
   * or not `pageId` is the active page: there is nothing to close and no
   * fallback is ever needed. Workspace tracks the active view by page id,
   * and the Gate's `archive` dispatch already updates that same page in
   * Vault in place, so an open active page simply keeps rendering itself
   * at its new Archive/ location — the same id-keyed reactivity that
   * already makes rename-driven path changes transparent to the open view.
   */
  public archive(pageId: string): Promise<void> {
    // A second request for a page whose archive is still running is the same request: it joins that one
    // instead of starting another that could only fail ("already archived"). Once it has settled, a later
    // request is judged by the page's state as usual.
    const running = this.archivesInFlight.get(pageId);

    if (running) {
      return running;
    }

    const request = this.archiveOnce(pageId).finally(() => {
      this.archivesInFlight.delete(pageId);
    });
    this.archivesInFlight.set(pageId, request);

    return request;
  }

  private readonly archivesInFlight = new Map<string, Promise<void>>();

  private async archiveOnce(pageId: string): Promise<void> {
    // Never archive over unsaved changes: the archive writes the page's last SAVED content, and once
    // archived every further save is rejected, so an edit still sitting in a debounce window would be lost.
    const expected = this.coordinator.structuralTargets(pageId, false);
    await this.flushPagesBeforeArchive(expected.pageIds);

    const result = await this.enqueueGate(pageId, {
      kind: 'archive',
      editProof: { expected, assertReady: targets => this.assertPagesReadyForArchive(targets.pageIds) },
    });

    if (result.status === 'abandoned') {
      throw new Error(`Page not found: ${pageId}`);
    }
  }

  /**
   * Saves every pending body, title and description edit of the given pages and confirms nothing is
   * left unsaved — the step an archive (of a page, or of a folder holding open pages) must complete
   * first. Pages with no Vault entry (drafts) or no pending edit are skipped. Throws, so the caller
   * aborts the archive, if any edit could not be saved: the edit stays in its session, intact.
   */
  public async flushPagesBeforeArchive(pageIds: readonly string[]): Promise<void> {
    const persisted = pageIds.filter((pageId) => this.vault.getPage(pageId) !== undefined);

    await Promise.all(
      persisted.flatMap((pageId) => [
        this.requestSave(pageId),
        this.requestTitleSave(pageId),
        this.requestDescriptionSave(pageId),
      ])
    );

    this.assertPagesReadyForArchive(persisted);
  }

  /** Final synchronous check under the Gate's complete admitted scope. */
  public assertPagesReadyForArchive(pageIds: readonly string[]): void {
    for (const id of pageIds) {
      const pending = [this.documentRegistry.get(id), this.titleStates.get(id), this.descriptionStates.get(id)];
      if (pending.some(state => state && (state.isDirty || state.state === DocumentState.Saving || state.state === DocumentState.SaveError))) {
        throw new Error(`Cannot archive: unsaved changes to page ${id} could not be saved.`);
      }
    }
  }

  /**
   * Restores an archived page to where it came from. When another page already occupies that
   * path — in practice, a Daily Note for a date that has since been created again — nothing is
   * touched and `{ status: 'conflict' }` comes back, so the caller can ask. Answered with
   * `onConflict`:
   *   - `'inbox'`: restore into the Inbox instead (a normal note there, not a Daily Note);
   *   - `'replace'`: permanently delete the occupying page, then restore into its place.
   * Any other restore is unchanged.
   */
  public async restore(
    pageId: string,
    options: {
      readonly onConflict?: 'inbox' | 'replace';
      /** Where to restore it, for an item with no recorded original location (`needs-destination`); `null` = the vault root. */
      readonly destinationFolderId?: string | null;
    } = {}
  ): Promise<RestoreOutcome> {
    const { destinationFolderId } = options;

    try {
      await this.enqueueRestore(pageId, undefined, destinationFolderId);
      return { status: 'restored', movedToInbox: false };
    } catch (error) {
      if (error instanceof RestoreNeedsDestinationError) {
        return { status: 'needs-destination' };
      }

      if (!(error instanceof RestoreConflictError)) {
        throw error;
      }

      if (options.onConflict === 'inbox') {
        await this.enqueueRestore(pageId, 'inbox', destinationFolderId);
        return { status: 'restored', movedToInbox: true };
      }

      if (options.onConflict === 'replace') {
        await this.delete(error.existingPageId, { allowActive: true });
        await this.enqueueRestore(pageId, undefined, destinationFolderId);
        return { status: 'restored', movedToInbox: false };
      }

      return { status: 'conflict', existingPageId: error.existingPageId };
    }
  }

  private async enqueueRestore(
    pageId: string,
    conflict?: 'inbox',
    destinationFolderId?: string | null
  ): Promise<void> {
    const result = await this.enqueueGate(pageId, {
      kind: 'restore',
      conflict,
      ...(destinationFolderId !== undefined && { destinationFolderId }),
    });

    if (result.status === 'abandoned') {
      throw new Error(`Page not found: ${pageId}`);
    }
  }

  private duplicateIngress?: {
    admission: InFlightPaths;
    reconcile: (path: string, scope: AdmittedScope) => Promise<void>;
    track: (run: () => Promise<string>) => Promise<string>;
  };

  /** Composition Root supplies the existing admission, Sync and lifecycle owners. */
  public setDuplicateIngress(ingress: NonNullable<PageOperations['duplicateIngress']>): void {
    this.duplicateIngress = ingress;
  }

  /**
   * ADR-028/029/040/083: raw provider copy, provider-owned naming, and
   * Sync-owned identity assignment under the same parent allocation scope.
   * No watcher-delivery dependency and no new persistence writer.
   * Selection/navigation remains the caller's decision.
   */
  public async duplicate(pageId: string): Promise<string> {
    this.assertEditable(pageId);
    const duplicator = this.duplicator;
    const ingress = this.duplicateIngress;
    if (!duplicator || !ingress) throw new Error('PageOperations.duplicate: ingress not configured');

    return ingress.track(async () => {
      for (;;) {
        const page = this.vault.getPage(pageId);
        if (!page) throw new Error(`Page not found: ${pageId}`);
        const parent = VaultPath.parentDirectory(page.path);
        const { scope, release } = await ingress.admission.acquireScope([parent]);
        try {
          const current = this.vault.getPage(pageId);
          if (!current) throw new Error(`Page not found: ${pageId}`);
          if (current.path !== page.path) continue;
          this.assertEditable(pageId);
          assertNoteCreationAllowed(this.vault.root, current.path);
          // If the source carries an explicit id, it must still belong to
          // this page. Markerless notes retain their path-derived identity.
          const parser = new FrontmatterParser();
          if (!this.readFile) throw new Error('Duplicate source reader not configured');
          const sourceId = parser.parse(await this.readFile(current.path)).frontmatter.id;
          if (sourceId && sourceId !== current.id) throw new Error('Duplicate source identity changed');
          const destination = await duplicator.duplicateFile(current.path);
          // Never replay a successful physical copy if registration fails.
          try {
            scope.require([destination]);
            await ingress.reconcile(destination, scope);
            const copy = this.vault.getPageByPath(destination);
            if (!copy || copy.id === pageId) throw new Error('Fresh duplicate identity was not registered');
            const persistedId = parser.parse(await this.readFile(destination)).frontmatter.id;
            // A copied explicit id must have been durably repaired. An
            // in-memory fresh id is not proof a refused repair succeeded.
            if ((sourceId || persistedId) && persistedId !== copy.id) {
              throw new Error('Fresh duplicate identity was not persisted');
            }
            return copy.id;
          } catch (error) {
            throw new Error(`Duplicate written but not registered: ${destination}`, { cause: error });
          }
        } finally {
          release();
        }
      }
    });
  }

  /**
   * Eager, immediate-persist entry point for non-interactive/programmatic
   * callers (ADR-017 §6) — unlike openDraft(), this always reaches the
   * Gate before returning. Shares persistDraft's path-resolution and Gate
   * call with the draft-promotion path in save() (Rule 4/Rule 12): both
   * register a descriptor and call the same helper, never two independent
   * "resolve path, enqueue create" implementations.
   */
  public async create(options: CreatePageOptions): Promise<string> {
    this.assertFolderAcceptsContent(options.folderId ?? null);
    const id = this.pageCreator.generateId();

    // Eager path: never occupies the single draft slot (a programmatic
    // create must not displace, or be blocked by, the user's open draft).
    const page = await this.persistDraft(
      id,
      { folderId: options.folderId, type: 'note', title: options.title },
      options.body ?? '',
      options.description ? { description: options.description } : undefined
    );

    // ADR-041: the Templates folder is the source of truth for template status, so a page created
    // inside it carries the `kind: template` marker from the start (a no-op everywhere else).
    await this.syncTemplateMarker(id);

    if (options.activate ?? true) {
      // Mirrors open()'s own documentRegistry.open() call: PageHost requires
      // a DocumentSession to exist before it will render anything (session
      // gate precedes the draft/page branch), and workspace.openPage() below
      // is about to make this page the active view — without this, the page
      // exists in Vault and is the active view but is unrenderable until
      // something else happens to open a session for it. Skipped entirely
      // when `activate: false` — the page is persisted but never becomes
      // the active view, so neither step is needed.
      this.openPersistedSession(page);
      this.flushActivePage();
      this.workspace.openPage(id);
    }

    return id;
  }

  /**
   * ADR-067: the one narrow, system-triggered verbatim create — the first-run welcome content. Enqueues exactly one
   * Gate `create` with `source.content` unchanged; the page keeps the frontmatter id the manifest read from it. Not
   * a second general-purpose creator (ARCHITECTURE_RULES.md rule 1's amendment): the input is an opaque
   * `ShippedPageSource` that only the welcome-content folder can mint, it opens no draft or session, and it never
   * navigates.
   *
   * It refuses, writing nothing, in the three cases the ADR-067 spike found the Gate would otherwise mishandle:
   * the id is already a page (a Gate `create` for an existing id is dispatched as a *save*, §5), the path is
   * already a page, or the parent is not a live Vault folder (the Gate never validates `parentId`). All three
   * reads and the `enqueue` call happen in one synchronous turn, and Vault mutation is synchronous, so nothing can
   * change the Vault between the checks and the call. What remains between the call and the queued write is made
   * harmless by construction rather than by checking again: the write runs under a queue slot that is never a page
   * id (`shippedSourceQueueKey`), so the Gate's existing-id branch can never turn it into a save, and the write
   * itself is create-only, so a file that appeared at the path meanwhile refuses it (the error propagates).
   */
  public async createFromSource(source: ShippedPageSource): Promise<CreateFromSourceOutcome> {
    if (this.vault.getPage(source.id)) return { status: 'skipped', reason: 'id-exists' };
    if (this.vault.getPageByPath(source.path)) return { status: 'skipped', reason: 'path-exists' };
    if (
      source.parentId === null ||
      !this.vault.getFolder(source.parentId) ||
      this.vault.isFolderEffectivelyArchived(source.parentId)
    ) {
      return { status: 'skipped', reason: 'parent-unknown' };
    }

    const result = await this.coordinator.enqueue(shippedSourceQueueKey(source), {
      kind: 'create',
      path: source.path,
      parentId: source.parentId,
      content: source.content,
    });

    // For `create`, `abandoned` only ever means the file was written and the Vault then refused it (ADR-067).
    if (result.status === 'abandoned') throw new WrittenButNotRegisteredError(source.path, 'page', result.reason);
    if (result.status !== 'saved') throw new Error(`Failed to create ${source.path}: ${result.status}`);

    return { status: 'created', id: result.page.id };
  }

  /**
   * Shared by create(), save()'s first-save branch, updateDraftTitle()'s
   * promotion branch, and updateMetadata()'s draft branch: resolves the
   * destination path (deterministic, if the descriptor was opened via
   * openAtPath — Daily Notes; collision-free via PagePathResolver,
   * otherwise), builds the document for the id the draft already has, and
   * enqueues the one Gate `create` call every caller uses. The only write
   * path from "this page doesn't exist in the Vault yet" to disk —
   * whichever kind of committed change triggered promotion (title, body,
   * or metadata), it converges here, never a second creation path.
   *
   * metadataPatch carries an editable-metadata patch when the first
   * persistent change was a metadata edit rather than a title/body one —
   * translated from EditablePageMetadata's string|null shape to
   * PageFrontmatter's string|undefined shape (null means "no value", which
   * frontmatter expresses by omitting the key, not by writing it) before
   * reaching PageCreator, which stays typed purely in terms of
   * PageFrontmatter.
   *
   * For a Daily Note, the parentId used here is re-resolved via
   * DailyNoteService.ensureFolderChain rather than trusting
   * descriptor.folderId (captured at draft-open time by openAtPath's own
   * best-effort folder lookup, which silently falls back to null whenever
   * the month folder hasn't been scanned or created yet — no directory is
   * scaffolded ahead of time, per ADR-019). Materializing the folder chain
   * only happens here, at the moment of an actual save — never at
   * open/navigation time, per ADR-017's governing principle.
   */
  private async persistDraft(
    id: string,
    descriptor: DraftDescriptor,
    body: string,
    metadataPatch?: Partial<EditablePageMetadata>,
    /** Raw frontmatter lines of custom properties, for a draft whose first change is a property — written in the same create. */
    unownedLines?: readonly string[],
    referenceGuard?: ReferenceMutationGuard,
    metadataOnExisting?: (current: Page) => Partial<PageMetadata>
  ): Promise<Page> {
    if (descriptor.deterministicPath) assertNoteCreationAllowed(this.vault.root, descriptor.deterministicPath);
    const destination = descriptor.deterministicPath
      ? {
          path: descriptor.deterministicPath,
          parentId:
            descriptor.type === 'daily-note'
              ? await this.dailyNoteService.ensureFolderChain(
                  this.vault,
                  this.folderOperations,
                  descriptor.deterministicPath
                )
              : descriptor.folderId,
        }
      : this.pathResolver.createNotePath(
          descriptor.folderId,
          descriptor.title ?? 'Untitled'
        );

    const effectivePatch: Partial<EditablePageMetadata> | undefined = descriptor.tags
      ? { tags: descriptor.tags, ...metadataPatch }
      : metadataPatch;

    const content = this.pageCreator.buildContent(
      id,
      descriptor.type,
      body,
      effectivePatch || unownedLines
        ? {
            ...(effectivePatch ? this.toFrontmatterMetadataPatch(effectivePatch) : {}),
            ...(unownedLines && { unownedLines }),
          }
        : undefined
    );

    const result = await this.enqueueGate(id, {
      kind: 'create',
      path: destination.path,
      parentId: destination.parentId,
      content,
      ...(referenceGuard && { referenceGuard }),
      ...(metadataOnExisting && { metadataOnExisting }),
    });

    if (result.status !== 'saved') {
      throw new Error(
        `Failed to persist draft at ${destination.path}: ${
          result.status === 'abandoned' ? result.reason : result.status
        }`
      );
    }

    this.clearDraft(id);

    return result.page;
  }

  /**
   * EditablePageMetadata's string|null fields mean "explicitly no value";
   * PageFrontmatter's string|undefined fields mean the same thing by
   * omitting the key (FrontmatterSerializer only skips undefined values —
   * writing a literal null would end up as the text "null" in the file).
   * Only keys actually present in the patch are translated, so a caller
   * that didn't mention a field never clears it.
   */
  private toFrontmatterMetadataPatch(
    patch: Partial<EditablePageMetadata>
  ): Partial<
    Pick<
      PageFrontmatter,
      | 'description'
      | 'icon'
      | 'iconImage'
      | 'cover'
      | 'coverCredit'
      | 'coverHidden'
      | 'coverLayout'
      | 'coverPositionAbove'
      | 'coverPositionSide'
      | 'favorite'
      | 'tags'
      | 'aliases'
    >
  > {
    const result: Partial<
      Pick<
        PageFrontmatter,
        | 'description'
        | 'icon'
        | 'iconImage'
        | 'cover'
        | 'coverCredit'
        | 'coverHidden'
        | 'coverLayout'
        | 'coverPositionAbove'
        | 'coverPositionSide'
        | 'favorite'
        | 'tags'
        | 'aliases'
      >
    > = {};

    if ('description' in patch) {
      result.description = patch.description ?? undefined;
    }
    if ('icon' in patch) {
      result.icon = patch.icon ?? undefined;
    }
    if ('iconImage' in patch) {
      result.iconImage = patch.iconImage ?? undefined;
    }
    if ('cover' in patch) {
      result.cover = patch.cover ?? undefined;
    }
    if ('coverCredit' in patch) {
      result.coverCredit = patch.coverCredit ?? undefined;
    }
    // The cover's presentation settings travel with the cover into a draft's first
    // frontmatter (a note created from a template inherits them) — without these the
    // promoting create dropped them and only the later 'save' path wrote them.
    if ('coverHidden' in patch) {
      result.coverHidden = patch.coverHidden;
    }
    if ('coverLayout' in patch) {
      result.coverLayout = patch.coverLayout;
    }
    if ('coverPositionAbove' in patch) {
      result.coverPositionAbove = patch.coverPositionAbove;
    }
    if ('coverPositionSide' in patch) {
      result.coverPositionSide = patch.coverPositionSide;
    }
    if ('favorite' in patch) {
      result.favorite = patch.favorite;
    }
    if ('tags' in patch) {
      result.tags = patch.tags ? [...patch.tags] : undefined;
    }
    if ('aliases' in patch) {
      result.aliases = patch.aliases ? [...patch.aliases] : undefined;
    }

    return result;
  }

  /**
   * Read-only twin of move(): would moving the page into `destinationFolderId` (`null` = the vault root)
   * be accepted? The same checks move() and the Gate's 'move' kind make — an archived destination, a Daily
   * Note or archived page, Daily Notes, move zones — enqueuing nothing. For UI that offers a destination
   * only where the move would succeed (drag feedback), so it never restates those rules; a drop still
   * calls move(), which validates again.
   */
  public canMove(pageId: string, destinationFolderId: string | null): boolean {
    try {
      this.assertFolderAcceptsContent(destinationFolderId);
    } catch {
      return false;
    }

    return this.coordinator.canMovePage(pageId, destinationFolderId);
  }

  public async move(
    pageId: string,
    destinationFolderId: string | null
  ): Promise<ReferenceRewriteSummary> {
    this.assertFolderAcceptsContent(destinationFolderId);
    let oldPath: string | undefined;
    let referencingPageIds: readonly string[] = [];
    const captureReferences = () => {
      const page = this.vault.getPage(pageId);
      oldPath = page?.path;
      referencingPageIds = page ? findReferencingPageIds(
        this.vault.pages(),
        id => this.documentRegistry.get(id)?.currentRevision.markdown,
        new Set([pageLinkTarget(page.path, this.vault.root)])
      ) : [];
    };

    const result = await this.enqueueGate(pageId, {
      kind: 'move',
      destinationFolderId,
      captureReferences,
    });

    if (result.status === 'abandoned') {
      throw new Error(`Page not found: ${pageId}`);
    }

    await this.syncTemplateMarker(pageId);

    if (!oldPath || referencingPageIds.length === 0 || result.status !== 'saved') {
      return NO_REFERENCE_REWRITE;
    }

    // The path the Gate actually chose — it may have auto-suffixed the destination.
    return this.rewriteReferencesAfterRename(pageId, oldPath, result.page.path, referencingPageIds);
  }

  /**
   * Keeps the page's `kind: template` frontmatter in step with where it
   * now lives (ADR-041) — the rule itself is evaluateTemplateMarker, shared
   * with Sync's reconciliation of external moves. A no-op (no write) when
   * the frontmatter already says the right thing, so an unrelated move never
   * costs a save.
   */
  public async syncTemplateMarker(pageId: string): Promise<void> {
    const page = this.vault.getPage(pageId);

    if (!page || this.vault.isPageEffectivelyArchived(page)) {
      return;
    }

    const result = await this.enqueueGate(pageId, {
      kind: 'save',
      metadataTransform: current => {
        if (this.vault.isPageEffectivelyArchived(current)) return null;
        const lines = evaluateTemplateMarker(current.metadata.unownedFrontmatter ?? [],
          this.vault.isFolderWithinReservedFolder(current.parentId, 'templates'));
        return lines === null ? null : { unownedFrontmatter: lines };
      },
    });
    if (result.status === 'abandoned') throw new Error(`Page not found: ${pageId}`);
  }

  /**
   * Renames a persisted page in place — same-parent path change only,
   * mirroring FolderOperations.rename()'s shape exactly. Only valid for a
   * real Vault page; a still-open draft's title goes through
   * updateDraftTitle() instead, which has no Gate call to make until the
   * draft is otherwise promoted.
   *
   * Rejects an exact sibling-name collision synchronously, before ever
   * enqueueing to the Gate — the Gate's own resolveRenameDestination()
   * still auto-suffixes (unchanged, still the correct behavior for a
   * race between this check and dequeue), but this method is now the one
   * place a caller-visible duplicate is refused rather than silently
   * renamed to "Title 2". This check is what makes the continuous,
   * debounced title-autosave channel (runRequestTitleSave, below) reject a
   * duplicate too, with no changes needed there: it already treats any
   * throw from this call as a save failure (titleState.markSaveFailed()),
   * so a collision now simply becomes one more reason this can throw — no
   * duplicate title is ever a debounced write's silent outcome, and the
   * user's typed value is preserved either way (FieldEditState's
   * currentValue is independent of what actually got persisted).
   */
  public async rename(pageId: string, title: string): Promise<ReferenceRewriteSummary> {
    this.assertEditable(pageId);
    const page = this.vault.getPage(pageId);

    if (page) {
      const collision = this.findRenameCollision(page, title.trim());

      if (collision) {
        throw new NameTakenError(
          `A note named "${VaultPath.pageName(collision.path)}" already exists in this folder.`,
          title.trim()
        );
      }
    }

    let oldPath: string | undefined;
    let referencingPageIds: readonly string[] = [];
    const captureReferences = () => {
      const page = this.vault.getPage(pageId);
      oldPath = page?.path;
      referencingPageIds = page ? findReferencingPageIds(
        this.vault.pages(),
        id => this.documentRegistry.get(id)?.currentRevision.markdown,
        new Set([pageLinkTarget(page.path, this.vault.root)])
      ) : [];
    };

    const result = await this.enqueueGate(pageId, {
      kind: 'rename',
      title,
      captureReferences,
    });

    if (result.status === 'abandoned') {
      throw new Error(`Page not found: ${pageId}`);
    }

    if (!oldPath || referencingPageIds.length === 0 || result.status !== 'saved') {
      return NO_REFERENCE_REWRITE;
    }

    // The path the Gate actually chose — it may have auto-suffixed the requested title.
    return this.rewriteReferencesAfterRename(pageId, oldPath, result.page.path, referencingPageIds);
  }

  /**
   * A single admitted page move/rename has its own reporting policy for
   * reoccupied paths and unrepresentable titles. Execute it through the
   * same per-source pipeline as a batch of folder/relocation targets.
   */
  private async rewriteReferencesAfterRename(
    pageId: string,
    oldPath: string,
    newPath: string,
    referencingPageIds: readonly string[]
  ): Promise<ReferenceRewriteSummary> {
    const root = this.vault.root;
    const from = pageLinkTarget(oldPath, root);
    const to = pageLinkTarget(newPath, root);
    if (from === to) return NO_REFERENCE_REWRITE;

    const { mapping, guard } = buildRelocationReferencePlan(root, [
      { kind: 'page', id: pageId, oldPath, newPath },
    ], entry => this.coordinator.assertRelocationCurrent(entry.kind, entry.id, entry.oldPath, entry.newPath));
    return this.executeRelocationReferenceRewrite(
      referencingPageIds,
      mapping,
      guard,
      `references to "${from}" were not all updated to "${to}"`,
      () => {
        if (this.vault.getPageByPath(oldPath)) return 'old-path-reoccupied';
        if (!isRepresentableLinkTarget(to)) return 'unsupported-title';
        return undefined;
      }
    );
  }

  /**
   * Execute the caller's already-filtered mapping for one relocation
   * batch. One rewrite and save per source, regardless of target count.
   * FolderOperations retains its mapping and feedback policy. ADR-084
   * external relocation will use this same application-owned executor.
   */
  public async rewriteReferences(
    referencingPageIds: readonly string[],
    mapping: ReadonlyMap<string, string>,
    guard?: ReferenceMutationGuard
  ): Promise<ReferenceRewriteSummary> {
    return this.executeRelocationReferenceRewrite(
      referencingPageIds,
      mapping,
      guard,
      `a batch of ${mapping.size} moved reference target(s) was not fully carried into every page that pointed at them`
    );
  }

  /**
   * Capture one immutable pre-transition reference-source view. Sync only
   * supplies proven installed identity/path facts later; source discovery,
   * syntax policy and durable writes remain here.
   */
  public captureExternalRelocationReferences(): (
    entries: readonly RelocationReferenceEntry[], assertWritable: () => void
  ) => Promise<ReferenceRewriteSummary> {
    const pages = [...this.vault.pages()];
    const live = new Map(this.documentRegistry.getAll().map(session => [session.id, session.currentRevision.markdown]));
    const sources = (targets: ReadonlySet<string>) =>
      findReferencingPageIds(pages, id => live.get(id), targets);

    return async (entries, assertWritable) => {
      const root = this.vault.root;
      const eligible: RelocationReferenceEntry[] = [];
      const unsupported = new Set<string>();
      for (const entry of entries) {
        const from = relocationReferenceTarget(entry.kind, entry.oldPath, root);
        const to = relocationReferenceTarget(entry.kind, entry.newPath, root);
        if (from === to) continue;
        if (!isRepresentableLinkTarget(to)) unsupported.add(from);
        else eligible.push(entry);
      }
      const { mapping, guard } = buildRelocationReferencePlan(root, eligible,
        entry => this.coordinator.assertRelocationCurrent(entry.kind, entry.id, entry.oldPath, entry.newPath));
      const sourceIds = sources(new Set(mapping.keys()));
      // Old ancestor absence may inspect the root and destination identity
      // is read from disk. Admit that complete footprint, not guessed leaves.
      const result = await this.rewriteReferences(sourceIds, mapping, {
        paths: [root],
        convergeIdentical: true,
        assertCurrent: () => {
          assertWritable();
          guard.assertCurrent();
        },
        validateAdmitted: async () => {
          for (const entry of eligible) {
            await this.coordinator.assertConfirmedRelocationOnDisk(entry.kind, entry.id, entry.oldPath, entry.newPath);
          }
        },
      });
      const skipped = sources(unsupported).flatMap(pageId => {
        const page = this.vault.getPage(pageId);
        return page ? [{ pageId, path: page.path, reason: 'unsupported-title' as const }] : [];
      });
      return skipped.length ? { ...result, skipped: [...result.skipped, ...skipped], complete: false } : result;
    };
  }

  /** Preserve the current session, disk-change checks, guarded mutation
   * and per-source outcome accounting for both relocation entry points. */
  private async executeRelocationReferenceRewrite(
    referencingPageIds: readonly string[],
    mapping: ReadonlyMap<string, string>,
    guard: ReferenceMutationGuard | undefined,
    description: string,
    preflight?: () => ReferenceRewriteSkipReason | undefined
  ): Promise<ReferenceRewriteSummary> {
    if (mapping.size === 0 || referencingPageIds.length === 0) {
      return NO_REFERENCE_REWRITE;
    }

    const rewrittenPageIds: string[] = [];
    const skipped: { pageId: string; path: string; reason: ReferenceRewriteSkipReason }[] = [];
    const failed: { pageId: string; path: string; message: string }[] = [];
    const transform = (markdown: string): string => rewriteReferenceTargetMap(markdown, mapping);

    for (const sourceId of referencingPageIds) {
      const source = this.vault.getPage(sourceId);

      if (!source) {
        continue;
      }

      try {
        const reason = preflight?.();
        if (reason) {
          skipped.push({ pageId: sourceId, path: source.path, reason });
          continue;
        }
        // External maintenance lets the Gate test the full intended bytes
        // on its conditional provider. Other callers retain their preflight.
        if (!guard?.convergeIdentical && !(await this.matchesDisk(source))) {
          skipped.push({ pageId: sourceId, path: source.path, reason: 'changed-on-disk' });
          continue;
        }

        const session = this.documentRegistry.get(sourceId);
        const current = session?.currentRevision.markdown ?? source.source.markdown;

        // Nothing to write when none of this page's references are in the (already-filtered) mapping.
        if (transform(current) === current) {
          continue;
        }

        guard?.assertCurrent();
        await this.mutateBody(sourceId, transform, { allowArchived: true, referenceGuard: guard });

        if (!guard && session && !this.vault.isPageEffectivelyArchived(source)) {
          await this.requestSave(sourceId);
          if (session.isDirty || session.state === DocumentState.SaveError) throw new Error('Reference changes have not been saved');
        }

        guard?.assertCurrent();
        rewrittenPageIds.push(sourceId);
      } catch (error) {
        failed.push({
          pageId: sourceId,
          path: source.path,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const complete = failed.length === 0 && skipped.length === 0;

    if (!complete) {
      console.warn(
        `PageOperations: ${description} — ` +
          `${failed.length} failed, ${skipped.length} skipped (${[...new Set(skipped.map((s) => s.reason))].join(', ') || 'none'}).`
      );
    }

    return { rewrittenPageIds, skipped, failed, complete };
  }

  /** The page's ATX-heading texts as last made durable, or `undefined` for a page that is not in the Vault (a draft). */
  private durableHeadings(pageId: string): readonly string[] | undefined {
    return this.vault.getPage(pageId)?.analysis.headings.map((heading) => heading.text);
  }

  /**
   * After a successful editor save: if exactly one heading was renamed, points every link and embed that
   * names the old heading at the new one. Never throws or awaits another page's requestSave loop;
   * guarded maintenance uses the existing Gate after the original body save releases its tail.
   *
   * The baseline is `pendingHeadingBaselines.get(pageId)` — the headings the references last agreed with —
   * else the headings just before this save. Outcomes:
   *   - nothing differs from the baseline, or the rewrite was complete -> no entry kept;
   *   - one rename, not fully carried (a source skipped or failed, an unsafe heading) -> the entry keeps the
   *     renamed slot's OLD text, so the next save re-detects the same transition (or, if the heading is
   *     edited again, the original old text -> the newest) and retries; sources already rewritten no longer
   *     contain the old text, so a retry only touches what is left;
   *   - something that is not one rename (insert, delete, reorder, several edits) while a rename was pending
   *     -> it can no longer be inferred: dropped, with a warning rather than silently.
   */
  private async reconcileHeadingRename(pageId: string, headingsBefore: readonly string[] | undefined): Promise<void> {
    try {
      const after = this.durableHeadings(pageId);

      if (!headingsBefore || !after) {
        return;
      }

      const pending = this.pendingHeadingBaselines.get(pageId);
      const baseline = pending ?? headingsBefore;

      if (baseline.length === after.length && baseline.every((text, i) => text === after[i])) {
        this.pendingHeadingBaselines.delete(pageId);
        return;
      }

      const rename = detectHeadingRename(baseline, after);

      if (!rename) {
        if (pending) {
          console.warn(
            `PageOperations: a heading rename in ${this.vault.getPage(pageId)?.path ?? pageId} could not be carried into ` +
              'its references before the headings changed again; they were left as they are.'
          );
        }

        this.pendingHeadingBaselines.delete(pageId);
        return;
      }

      const summary = await this.rewriteHeadingReferencesAfterRename(pageId, rename);

      if (summary.complete) {
        this.pendingHeadingBaselines.delete(pageId);
      } else {
        this.pendingHeadingBaselines.set(pageId, after.map((text, i) => (i === rename.index ? rename.from : text)));
      }
    } catch (error) {
      console.warn(`PageOperations: heading reference reconciliation failed for ${pageId}:`, error);
    }
  }

  /**
   * Rewrites the `#heading` of every link/embed that resolves to page `pageId` and names `rename.from`, in
   * every note (archived, Templates and the page itself included), one at a time through mutateBody — the
   * same guards as the note-rename rewrite (current session text so unsaved edits survive, disk-change
   * guard, one failure never stops the rest, a summary instead of a throw). What differs: a reference
   * belongs to this page by resolving to it (path, else a unique alias — the graph's own LinkResolver), not
   * by its text. Guarded body transforms await the existing Gate result, never another page's
   * requestSave loop, and run after the original Gate tail has released.
   */
  private async rewriteHeadingReferencesAfterRename(pageId: string, rename: HeadingRename): Promise<ReferenceRewriteSummary> {
    const { from, to } = rename;
    const resolver = new LinkResolver();
    const index = new PageIndex(this.vault.pages(), this.vault.root);
    const memo = new Map<string, boolean>();
    const targetsPage = (target: string): boolean => {
      let result = memo.get(target);

      if (result === undefined) {
        result = resolver.resolve([{ sourcePageId: '', target }], index)[0]?.targetPageId === pageId;
        memo.set(target, result);
      }

      return result;
    };

    const sources = Array.from(this.vault.pages())
      .filter((candidate) => {
        const saved =
          candidate.analysis.links.some((link) => link.heading?.trim() === from) ||
          candidate.analysis.embeds.some((embed) => embed.heading?.trim() === from);

        if (saved) {
          return true;
        }

        const unsaved = this.documentRegistry.get(candidate.id)?.currentRevision.markdown;

        return unsaved !== undefined && unsaved !== candidate.source.markdown && unsaved.includes(from);
      })
      .sort((a, b) => a.path.localeCompare(b.path));

    const rewrittenPageIds: string[] = [];
    const skipped: { pageId: string; path: string; reason: ReferenceRewriteSkipReason }[] = [];
    const failed: { pageId: string; path: string; message: string }[] = [];
    const targetPage = this.vault.getPage(pageId);
    const expectedHeadings = targetPage?.analysis.headings.map(heading => heading.text);
    const guard: ReferenceMutationGuard = {
      paths: targetPage ? [targetPage.path] : [],
      assertCurrent: () => {
        const live = this.vault.getPage(pageId);
        if (!live || live.path !== targetPage?.path || !expectedHeadings ||
            live.analysis.headings.length !== expectedHeadings.length ||
            live.analysis.headings.some((heading, index) => heading.text !== expectedHeadings[index])) {
          throw new Error('Heading relocation no longer current');
        }
      },
    };
    const transform = (markdown: string): string => {
      guard.assertCurrent();
      // Resolve aliases/paths again against the current index at the actual
      // mutation, not the discovery-time memo.
      const liveIndex = new PageIndex(this.vault.pages(), this.vault.root);
      return rewriteHeadingReferences(markdown, from, to, target =>
        resolver.resolve([{ sourcePageId: '', target }], liveIndex)[0]?.targetPageId === pageId);
    };

    for (const candidate of sources) {
      const source = this.vault.getPage(candidate.id);

      if (!source) {
        continue;
      }

      try {
        const session = this.documentRegistry.get(source.id);
        const current = session?.currentRevision.markdown ?? source.source.markdown;

        // Nothing here actually names this heading of this page (another note's heading, an alias to another page).
        if (!referencesHeading(current, from, targetsPage)) {
          continue;
        }

        if (!isRepresentableHeadingFragment(to)) {
          skipped.push({ pageId: source.id, path: source.path, reason: 'unsupported-heading' });
          continue;
        }

        if (!(await this.matchesDisk(source))) {
          skipped.push({ pageId: source.id, path: source.path, reason: 'changed-on-disk' });
          continue;
        }

        await this.mutateBody(source.id, transform, { allowArchived: true, referenceGuard: guard });
        guard.assertCurrent();
        rewrittenPageIds.push(source.id);
      } catch (error) {
        failed.push({
          pageId: source.id,
          path: source.path,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const complete = failed.length === 0 && skipped.length === 0;

    if (!complete) {
      console.warn(
        `PageOperations: references to heading "${from}" were not all updated to "${to}" — ` +
          `${failed.length} failed, ${skipped.length} skipped (${[...new Set(skipped.map((s) => s.reason))].join(', ') || 'none'}). ` +
          'The rename is kept pending and retried on the next save.'
      );
    }

    return { rewrittenPageIds, skipped, failed, complete };
  }

  /** Whether the file on disk still holds the body the Vault last read for this note. */
  /**
   * Whether the note's file still holds exactly what Clutter last read (an outside edit it has not reconciled yet makes
   * this false). A maintenance edit that rewrites a note checks this first, so it never overwrites such an edit.
   */
  public async isUnchangedOnDisk(pageId: string): Promise<boolean> {
    const page = this.vault.getPage(pageId);

    return page ? this.matchesDisk(page) : false;
  }

  private async matchesDisk(page: Page): Promise<boolean> {
    if (!this.readFile) {
      return true;
    }

    const onDisk = await this.readFile(page.path);

    return new FrontmatterParser().parse(onDisk).body === page.source.markdown;
  }

  /**
   * ADR-083: the admitted physical delete holds affected edits; teardown
   * follows successful deletion so a refused Trash preserves pending work. No existence check (ADR-017
   * §5/§7): a delete for a draft that was never persisted enqueues the
   * same `delete` kind as any other page and relies on the Gate's own,
   * already dequeue-time-correct "nothing to delete" guard — deciding
   * synchronously here whether to skip the Gate could race an in-flight,
   * not-yet-executed create for the same id and resurrect a "deleted"
   * draft once that create ran.
   *
   * The missing lifecycle transition this closes (see ADR-025): closePage()
   * already tries to restore a previously-open page for us — that's
   * Workspace's own navigation-history job, unchanged here. What was
   * missing is the next step when there is no previous page to restore:
   * without it, the app was left with no active page/folder at all after
   * deleting the last one open. We only ever ask the Composition Root to
   * open its fallback page — we never decide what that page is.
   */
  public async delete(pageId: string, options: { readonly allowActive?: boolean } = {}): Promise<void> {
    // Permanent delete belongs to the Archive: an active page is archived first. The one explicit
    // exception is replacing an occupying page during a restore (`allowActive`).
    const existing = this.vault.getPage(pageId);

    if (existing && !options.allowActive && !this.vault.isPageEffectivelyArchived(existing)) {
      throw new Error(`Cannot permanently delete a page that is not archived: ${pageId}. Archive it first.`);
    }

    // Checked again when the delete runs (not only above): a restore queued ahead of it must win.
    const result = await this.enqueueGate(pageId, {
      kind: 'delete',
      ...(!options.allowActive && { requireArchived: true }),
      ...(existing && { editProof: { expected: this.coordinator.structuralTargets(pageId, false) } }),
    });

    // Only when the Gate really deleted the page: a delete that threw, or was `abandoned` (restored in the meantime,
    // or never persisted), leaves the page, and so everything derived from it.
    if (result.status !== 'deleted' && this.vault.getPage(pageId)) return;
    // No disposal before successful Trash + Vault removal. A never-persisted
    // draft still closes when its ordered delete is abandoned as missing.
    this.documentRegistry.close(pageId);
    // Same reasoning as close() — a deleted page's session must not leave
    // a timer behind that could still fire against it.
    this.saveCoordinator.cancelTimers(pageId);
    this.clearDraft(pageId);
    this.disposeTitleState(pageId);
    this.pendingHeadingBaselines.delete(pageId);
    this.disposeDescriptionState(pageId);
    this.refreshSaveFailures();
    this.emitUnsaved(pageId);

    if (result.status === 'deleted') {
      this.onPagesPermanentlyDeleted([pageId]);
    }

    this.workspace.closePage(pageId);

    if (!this.workspace.activeView) {
      this.openFallbackPage();
    }
  }
}
