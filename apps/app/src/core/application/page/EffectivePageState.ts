import { isTaskInboxPath } from '../../vault/initialize/ReservedResources';
import { MarkdownAnalyzer } from '../../vault/ingest/analysis/MarkdownAnalyzer';
import type { DocumentRevision } from '../../engine/DocumentRevision';
import type { DocumentRegistry } from '../../engine/DocumentRegistry';
import type { DocumentSession } from '../../engine/DocumentSession';
import { DocumentState } from '../../engine/DocumentState';
import { PageAnalysisMapper } from '../../vault/ingest/PageAnalysisMapper';
import type { TaskOccurrence } from '../../vault/models/occurrences/TaskOccurrence';
import type { Vault } from '../../vault/models/Vault';
import type { CoverCredit } from '../../vault/models/PageMetadata';
import type { VaultQuery } from '../../vault/queries/VaultQuery';
import type { Workspace } from '../../workspace/Workspace';
import type { PageType, PageSource, PageAnalysis } from '../../vault/models/Page';
import { resolveEffectivePageDates } from '../../vault/models/effectivePageDates';
import type { PageOperations } from './PageOperations';
import { normalizeTagName } from '../../vault/models/Tag';

type Unsubscribe = () => void;

/** One immutable body identity, valid even after a newer revision replaces it. */
export type BodySnapshot = Readonly<{ pageId: string; source: DocumentRevision | PageSource; markdown: string }>;
export type BodyAnalysis = Omit<PageAnalysis, 'aliases'>;
export type OpenTagUse = Readonly<{ pageId: string; isDraft: boolean; names: readonly string[] }>;

/**
 * Per-id reconciliation of what's Committed (an open DocumentSession/draft)
 * with what's Durable (a Vault page) — ADR-020's merge contract, Categories
 * 1-4. The complete, deliberately minimal read model for page-list
 * rendering (ADR-020's M3 amendment) — a presentation read model, not a
 * second domain model: `description`/`icon`/`favorite` are the only
 * Category 2/4 fields included, because they're the only ones a page-list
 * row needs to render without a second Vault read. `Page`'s `analysis`,
 * `path`, and `status` are deliberately excluded; add a field only when a
 * shipped consumer demonstrably needs it, never speculatively.
 * `createdAt`/`updatedAt` are the one timestamp pair included, added for
 * the collection Table view's Created/Last edited columns
 * (`toCollectionPageModel`'s shipped consumer) — a draft never has
 * persisted `PageMetadata`, so it always resolves both to `null`
 * pre-promotion, same as `icon`/`favorite` above.
 * `favorite` was added for the sidebar's per-row Favorite/Unfavorite menu
 * item, which needs current state to pick its label — same exception
 * ARCHITECTURE_RULES.md rule 13 already documents for getFavoritePages():
 * a draft never has a persisted `favorite` (PageMetadata field, no
 * DraftDescriptor equivalent), so it always resolves to `false`
 * pre-promotion.
 * `cover`/`coverHidden`/`coverPositionAbove` were added for the Notes
 * Card preview (collection Card view), a read-only consumer — same
 * "durable-structural, never tracked by a draft or open session" rule as
 * `icon`: a draft resolves them to `null`/`false`/`50`
 * (PageMetadata's own defaults) pre-promotion.
 */
export interface EffectivePage {
  readonly id: string;
  readonly type: PageType;
  readonly folderId: string | null;
  readonly isDraft: boolean;
  /**
   * Whether this page is a Template (a saved page inside the reserved Templates folder, ADR-041).
   * Carried on the page itself so every surface that lists it — the Tags sidebar's expanded rows
   * included — applies Template rules without knowing where it is being shown.
   */
  readonly isTemplate: boolean;
  readonly name: string;
  readonly description: string | null;
  readonly markdown: string;
  readonly icon: string | null;
  readonly favorite: boolean;
  readonly cover: string | null;
  /** The Unsplash credit for `cover` (ADR-054). */
  readonly coverCredit?: CoverCredit | null;
  readonly coverHidden: boolean;
  readonly coverPositionAbove: number;
  readonly createdAt: string | null;
  readonly updatedAt: string | null;
  /**
   * `PageMetadata.archivedAt` — read by the Archive collection's "Archived"
   * column only. Same durable-structural rule as `createdAt`/`updatedAt`: a
   * draft is never archived, so it resolves to `null` pre-promotion.
   */
  readonly archivedAt: string | null;
}

/**
 * ADR-020: an Application-Layer read projection reconciling Vault (Durable)
 * with PageOperations'/DocumentEditing's in-memory state (Committed) — for
 * consumers that need "what should currently be shown," not just "what's
 * been persisted."
 *
 * Owns subscriptions, never independent state (ADR-020 §7): every EffectivePage is
 * recomputed on each call from Vault, PageOperations.getDraft(), and any
 * open DocumentSession's current revision. No independent projected state
 * is retained. Subscription bookkeeping is separate from the disposable
 * body-analysis memo, keyed solely by immutable source identity
 * (ADR-020 §7 and the demonstrated repeated-read cost; like ADR-061).
 *
 * ADR-080: observe registry membership directly, by actual session identity.
 * Workspace notifications still describe view/draft membership and retargeting,
 * not session existence.
 */
export class EffectivePageState {
  private readonly sessionUnsubscribes = new Map<DocumentSession, Unsubscribe>();
  private readonly bodyAnalyses = new WeakMap<BodySnapshot['source'], BodyAnalysis>();
  private readonly analyzer = new MarkdownAnalyzer();
  private readonly analysisMapper = new PageAnalysisMapper();
  private readonly listeners = new Set<() => void>();
  private readonly vaultUnsubscribe: Unsubscribe;
  private readonly workspaceUnsubscribe: Unsubscribe;
  private readonly registryUnsubscribe: Unsubscribe;
  private readonly fieldsUnsubscribe: Unsubscribe;
  private version = 0;

  /** Stable external-store snapshot; increments before notifying any consumer. */
  public readonly getSnapshot = (): number => this.version;
  private disposed = false;

  constructor(
    private readonly vault: Vault,
    private readonly query: VaultQuery,
    private readonly pageOperations: PageOperations,
    private readonly workspace: Workspace,
    private readonly documentRegistry: DocumentRegistry
  ) {
    this.vaultUnsubscribe = this.vault.subscribe(() => this.notify());
    this.workspaceUnsubscribe = this.workspace.subscribe(() => this.notify());
    this.fieldsUnsubscribe = this.pageOperations.subscribeCommittedFields(() => this.notify());
    this.registryUnsubscribe = this.documentRegistry.subscribe(() => {
      this.syncSessionSubscriptions();
      this.notify();
    });
    this.syncSessionSubscriptions();
  }

  /**
   * Reconciled state for a single id — a Vault page, an open draft, or
   * both (during the narrow promotion window; see resolve()'s precedence).
   * Undefined if the id is neither a Vault page nor a currently-open draft.
   */
  public getPage(id: string): EffectivePage | undefined {
    return this.resolve(id);
  }

  /** Body authority is independent of ordinary page-list visibility (including the managed Task Inbox). */
  public getBodySnapshot(pageId: string): BodySnapshot | undefined {
    const page = this.vault.getPage(pageId);
    const revision = this.liveSession(pageId)?.currentRevision;
    if (!page && (!revision || !this.pageOperations.getDraft(pageId))) return undefined;
    const source = revision ?? page?.source;
    return source ? { pageId, source, markdown: source.markdown } : undefined;
  }

  /**
   * One lazy semantic contribution per immutable body, using the existing ingest
   * recognition and mapping. Historical snapshots use their own text, not the
   * current registry revision. Aliases are deliberately not body-derived.
   */
  public getBodyAnalysis(snapshot: BodySnapshot): BodyAnalysis {
    const existing = this.bodyAnalyses.get(snapshot.source);
    if (existing) return existing;
    const durable = this.vault.getPage(snapshot.pageId);
    if (durable?.source.markdown === snapshot.markdown) {
      const { tasks, tags, links, embeds, headings, blockReferences } = durable.analysis;
      const analysis: BodyAnalysis = { tasks, tags, links, embeds, headings, blockReferences };
      this.bodyAnalyses.set(snapshot.source, analysis);
      return analysis;
    }

    const { pageId, markdown } = snapshot;
    const analyzer = this.analyzer;
    const mapper = this.analysisMapper;
    let tasks: BodyAnalysis['tasks'] | undefined;
    let tags: BodyAnalysis['tags'] | undefined;
    let links: BodyAnalysis['links'] | undefined;
    let embeds: BodyAnalysis['embeds'] | undefined;
    let headings: BodyAnalysis['headings'] | undefined;
    let blockReferences: BodyAnalysis['blockReferences'] | undefined;
    const analysis: BodyAnalysis = {
      get tasks() { return tasks ??= mapper.buildTasks(pageId, analyzer.scan('tasks', markdown)); },
      get tags() { return tags ??= mapper.buildTags(pageId, analyzer.scan('tags', markdown)); },
      get links() { return links ??= mapper.buildLinks(pageId, analyzer.scan('links', markdown)); },
      get embeds() { return embeds ??= mapper.buildEmbeds(pageId, analyzer.scan('embeds', markdown)); },
      get headings() { return headings ??= mapper.buildHeadings(analyzer.scan('headings', markdown)); },
      get blockReferences() { return blockReferences ??= mapper.buildBlockReferences(analyzer.scan('blockReferences', markdown)); },
    };
    this.bodyAnalyses.set(snapshot.source, analysis);
    return analysis;
  }

  /**
   * Conservative action/cleanup input, not visible membership. All non-disposed
   * registry sessions participate, including sessions outside the open view set
   * and archived sources. Keep the draft descriptor and body facts independent.
   */
  public getOpenTagUses(): readonly OpenTagUse[] {
    const uses: OpenTagUse[] = [];
    for (const session of this.documentRegistry.getAll()) {
      if (this.liveSession(session.id) !== session) continue;
      const page = this.vault.getPage(session.id);
      const draft = page ? undefined : this.pageOperations.getDraft(session.id);
      const revision = session.currentRevision;
      const snapshot: BodySnapshot = { pageId: session.id, source: revision, markdown: revision.markdown };
      const names = [
        ...this.getBodyAnalysis(snapshot).tags.map(tag => tag.name),
        ...(page?.metadata.tags ?? draft?.tags ?? []),
      ];
      if (names.length) uses.push({ pageId: session.id, isDraft: draft !== undefined, names });
    }
    return uses;
  }

  /** Active tasks with open sessions/drafts overriding durable analysis, without waiting for autosave. */
  public getTasks(): readonly TaskOccurrence[] {
    const overridden = new Set<string>();
    const live: TaskOccurrence[] = [];
    for (const id of this.workspace.openPages) {
      const snapshot = this.getBodySnapshot(id);
      if (!snapshot) continue;
      const durable = this.vault.getPage(id);
      if (durable && isTaskInboxPath(this.vault.root, durable.path) && snapshot.source === durable.source) continue;
      const folderId = durable ? durable.parentId : (this.pageOperations.getDraft(id)?.folderId ?? null);
      overridden.add(id);
      if (
        this.vault.isFolderWithinReservedFolder(folderId, 'templates') ||
        this.vault.isFolderWithinReservedFolder(folderId, 'archive') ||
        (durable && this.vault.isPageEffectivelyArchived(durable))
      ) continue;
      for (const task of this.getBodyAnalysis(snapshot).tasks) live.push(task);
    }
    const result: TaskOccurrence[] = [];
    for (const task of this.vault.tasks()) {
      if (!overridden.has(task.sourcePageId)) result.push(task);
    }
    for (const task of live) result.push(task);
    return result;
  }

  /**
   * Every page that should currently be considered a child of folderId
   * (null = root) — Vault's durable children plus any open draft targeting
   * this folder that hasn't been promoted yet. Ordering is an internal
   * implementation detail (ADR-020's amendment): today's durable order is
   * preserved exactly, with not-yet-persisted drafts appended after it.
   * This is not a public contract — it is not configurable and must not be
   * relied on beyond "durable pages keep their existing relative order."
   */
  public getChildPages(folderId: string | null): EffectivePage[] {
    const durablePages =
      folderId === null
        ? this.query.getRootPages()
        : this.query.getChildPages(folderId);

    const durableIds = durablePages.map((page) => page.id);

    const draftOnlyIds = this.workspace.openPages.filter((id) => {
      if (this.vault.getPage(id)) {
        return false;
      }

      const draft = this.pageOperations.getDraft(id);
      return draft !== undefined && draft.folderId === folderId;
    });

    return [...durableIds, ...draftOnlyIds]
      .map((id) => this.resolve(id))
      .filter((entry): entry is EffectivePage => entry !== undefined);
  }

  /**
   * Every page that should currently be considered a favorite — Vault's
   * favorited (durable-only, per ARCHITECTURE_RULES.md rule 13's
   * documented exception: the favorite flag lives in PageMetadata, which a
   * draft never has) pages, reconciled the same way getChildPages()
   * reconciles folder membership, so a favorited-but-currently-open page
   * reflects its live, uncommitted content rather than only what's on
   * disk. The single owner of this reconciliation — Favorites' sidebar
   * list and the Favorites collection page (ADR-022) both call this
   * instead of each re-deriving their own resolve-or-fallback logic.
   */
  public getFavoritePages(): EffectivePage[] {
    return this.query
      .getFavoritePages()
      .map((page) => this.resolve(page.id))
      .filter(
        (entry): entry is EffectivePage =>
          entry !== undefined && entry.type === 'note'
      );
  }

  /**
   * Every page that should currently be shown under the tag `name`: the
   * pages the TagIndex says use it (inline or frontmatter — exactly what
   * `Tag.usageCount` counts), plus any open, not-yet-promoted draft opened
   * with this tag (a tag's "new note"), appended after the durable ones like
   * getChildPages() does — it vanishes with the draft if abandoned. Each is
   * resolved through resolve() so a currently-open page's live, uncommitted
   * title/description/icon show correctly, same as every other page-list read
   * here.
   */
  public getPagesByTag(name: string): EffectivePage[] {
    const durableIds = this.query.getPagesByTag(name).map((page) => page.id);

    return [...durableIds, ...this.draftIdsForTag(name)]
      .map((id) => this.resolve(id))
      .filter((entry): entry is EffectivePage => entry !== undefined);
  }

  /**
   * Whether an open draft carries the tag `name` — all it takes for an
   * otherwise-unused tag to be worth expanding. Looks only at the open
   * pages, never the vault.
   */
  public hasDraftForTag(name: string): boolean {
    return this.draftIdsForTag(name).length > 0;
  }

  private draftIdsForTag(name: string): string[] {
    const key = normalizeTagName(name);

    return this.workspace.openPages.filter(
      (id) =>
        !this.vault.getPage(id) &&
        this.liveSession(id) !== undefined &&
        (this.pageOperations.getDraft(id)?.tags ?? []).some((tag) => normalizeTagName(tag) === key)
    );
  }

  /**
   * The number of DocumentSessions currently subscribed to — exposed
   * read-only for tests to assert against directly, mirroring
   * DocumentRegistry.size's precedent, not a value any production
   * consumer needs.
   */
  public get subscribedSessionCount(): number {
    return this.sessionUnsubscribes.size;
  }

  public readonly subscribe = (listener: () => void): Unsubscribe => {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  };

  /**
   * Unsubscribes from Vault, Workspace, DocumentRegistry, and every currently-tracked
   * DocumentSession. Idempotent, mirroring Application.close()'s own
   * idempotency (safe under React Strict Mode / repeated teardown calls).
   * Must run before DocumentRegistry.clear() in Application.close()'s
   * sequence — see ADR-020 §5.
   */
  public dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;

    this.vaultUnsubscribe();
    this.workspaceUnsubscribe();
    this.registryUnsubscribe();
    this.fieldsUnsubscribe();

    for (const unsubscribe of this.sessionUnsubscribes.values()) {
      unsubscribe();
    }

    this.sessionUnsubscribes.clear();
    this.listeners.clear();
  }

  /**
   * Category 1-4 reconciliation for one id, per ADR-020 §3. A Vault page
   * (if one exists) is authoritative for identity and durable-structural
   * fields (folderId, icon, and other unedited metadata). ADR-081 uses
   * PageOperations' committed title/description channels and the live
   * DocumentSession for display inputs without changing durable identity.
   */
  private resolve(id: string): EffectivePage | undefined {
    const page = this.vault.getPage(id);
    if (page && isTaskInboxPath(this.vault.root, page.path)) return undefined;
    const draft = page ? undefined : this.pageOperations.getDraft(id);

    const snapshot = this.getBodySnapshot(id);
    // A descriptor can outlive its session during facade teardown. It is
    // not an independent draft authority once the session has closed.
    if (!snapshot || (!page && !draft)) {
      return undefined;
    }
    const dates = page ? resolveEffectivePageDates(page) : undefined;
    const liveDescription = page ? this.pageOperations.getLiveDescription(id) : undefined;

    return {
      id,
      type: page ? page.type : (draft as NonNullable<typeof draft>).type,
      folderId: page
        ? page.parentId
        : (draft as NonNullable<typeof draft>).folderId,
      isDraft: !page,
      isTemplate: page ? this.vault.isFolderWithinReservedFolder(page.parentId, 'templates') : false,
      name: page
        ? (this.pageOperations.getLiveTitle(id) ?? page.name)
        : ((draft as NonNullable<typeof draft>).title ?? ''),
      description: liveDescription !== undefined ? liveDescription : (page?.metadata.description ?? null),
      markdown: snapshot.markdown,
      icon: page ? page.metadata.icon : null,
      favorite: page ? page.metadata.favorite : false,
      cover: page ? page.metadata.cover : null,
      coverCredit: page ? (page.metadata.coverCredit ?? null) : null,
      coverHidden: page ? page.metadata.coverHidden : false,
      coverPositionAbove: page ? page.metadata.coverPositionAbove : 50,
      createdAt: dates?.createdAt ?? null,
      updatedAt: dates?.updatedAt ?? null,
      archivedAt: page ? page.metadata.archivedAt : null,
    };
  }

  private liveSession(id: string): DocumentSession | undefined {
    const session = this.documentRegistry.get(id);
    return session?.state === DocumentState.Disposed ? undefined : session;
  }

  /**
   * Reconcile subscriptions only when actual registry membership changes.
   * Object identity distinguishes a reopened document from its old session.
   * The map stores unsubscribe handles, never another copy of document state.
   */
  private syncSessionSubscriptions(): void {
    const sessions = new Set(this.documentRegistry.getAll());

    for (const [session, unsubscribe] of this.sessionUnsubscribes) {
      if (!sessions.has(session)) {
        unsubscribe();
        this.sessionUnsubscribes.delete(session);
      }
    }

    for (const session of sessions) {
      if (this.sessionUnsubscribes.has(session)) continue;
      this.sessionUnsubscribes.set(session, session.subscribe(() => {
        // Disposal notifies direct session observers before registry removal.
        // Publish the membership transition from the registry instead.
        if (this.liveSession(session.id) === session) this.notify();
      }));
    }
  }

  private notify(): void {
    this.version += 1;
    for (const listener of this.listeners) {
      listener();
    }
  }
}
