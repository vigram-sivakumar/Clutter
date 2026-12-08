import { isTaskInboxPath, taskInboxPath } from '../../vault/initialize/ReservedResources';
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
import { KnowledgeGraphBuilder } from '../../vault/knowledge/KnowledgeGraphBuilder';
import { PageIndex } from '../../vault/knowledge/PageIndex';
import { findFirstHeadingOccurrence } from '../../vault/ingest/extractors/headingSemantics';
import type { KnowledgeGraph } from '../../vault/models/graph/KnowledgeGraph';
import type { GraphEdge } from '../../vault/models/graph/GraphEdge';
import type { PageType, PageSource, PageAnalysis } from '../../vault/models/Page';
import { resolveEffectivePageDates } from '../../vault/models/effectivePageDates';
import type { PageOperations } from './PageOperations';
import { normalizeTagName, serializeTagName, compareTagNames, tagUsageContribution, type Tag } from '../../vault/models/Tag';
import { groupTagLineContexts, type TagLineContext } from '../../presentation/getTagLineContexts';

type Unsubscribe = () => void;

/** One immutable body identity, valid even after a newer revision replaces it. */
export type BodySnapshot = Readonly<{ pageId: string; source: DocumentRevision | PageSource; markdown: string }>;
export type BodyAnalysis = Omit<PageAnalysis, 'aliases'>;
/** Ephemeral action row: domain facts plus the exact source that produced them. */
export type SourcedTask = Readonly<TaskOccurrence & { snapshot: BodySnapshot; sourceLocked?: boolean }>;
export interface ReferenceSource {
  readonly snapshot: BodySnapshot;
  readonly edges: readonly GraphEdge[];
}
interface ReferenceResolution {
  readonly pageIndex: PageIndex;
  readonly contributions: WeakMap<BodySnapshot['source'], readonly GraphEdge[]>;
}
export type OpenTagUse = Readonly<{ pageId: string; isDraft: boolean; names: readonly string[] }>;
export interface TagChild {
  readonly note: EffectivePage;
  readonly snapshot: BodySnapshot;
  readonly hasFrontmatterMembership: boolean;
  readonly lineContexts: readonly TagLineContext[];
}
interface TagDelta {
  readonly removed: Set<string>;
  readonly added: Map<string, string>;
}
interface LiveTags {
  readonly byKey: ReadonlyMap<string, Tag>;
  readonly tags: readonly Tag[];
  readonly deltas: ReadonlyMap<string, TagDelta>;
}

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
  readonly iconImage?: string | null;
  readonly favorite: boolean;
  readonly locked?: boolean;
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
  private readonly graphBuilder = new KnowledgeGraphBuilder();
  // Reuse the durable graph's existing identity index and memoize only changed
  // source contributions by actual immutable revision and durable graph identity.
  private readonly referenceResolutions = new WeakMap<KnowledgeGraph, ReferenceResolution>();
  private readonly listeners = new Set<() => void>();
  private readonly vaultUnsubscribe: Unsubscribe;
  private readonly workspaceUnsubscribe: Unsubscribe;
  private readonly registryUnsubscribe: Unsubscribe;
  private readonly fieldsUnsubscribe: Unsubscribe;
  private version = 0;
  private liveTags: LiveTags | undefined;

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

  /** Exact identity, or opening an unchanged durable source into a session. */
  public isBodySnapshotCurrent(snapshot: BodySnapshot): boolean {
    const current = this.getBodySnapshot(snapshot.pageId);
    if (!current || current.markdown !== snapshot.markdown) return false;
    return current.source === snapshot.source || this.pageOperations.getOpenedFromSource(snapshot.pageId) === snapshot.source;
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

  /**
   * Current incoming relationship sources for one persisted target. The durable
   * graph stays authoritative for rewrite/safety. Changed sources replace their
   * saved contribution, including an explicit empty replacement; unchanged
   * sources can acquire/lose a fragment match as the target body changes.
   */
  public getIncomingReferences(pageId: string): readonly ReferenceSource[] {
    const target = this.vault.getPage(pageId);
    if (!target || this.vault.isPageEffectivelyArchived(target) ||
        isTaskInboxPath(this.vault.root, target.path)) return [];
    const targetSnapshot = this.getBodySnapshot(pageId);
    if (!targetSnapshot) return [];
    const graph = this.vault.knowledgeGraph();
    const targetChanged = targetSnapshot.markdown !== target.source.markdown;
    const durableEdges = targetChanged ? graph.incomingCandidates(pageId) : graph.incomingEdges(pageId);

    const replacements = new Map<string, ReferenceSource>();
    let resolution: ReferenceResolution | undefined;
    // Match the existing task projection's open-view eligibility so a retained
    // non-view session cannot mix a live backlink with a stale due-date task.
    const openPageIds = new Set(this.workspace.openPages);
    for (const id of openPageIds) {
      if (id === pageId || !this.liveSession(id)) continue;
      const source = this.vault.getPage(id);
      if (!source || this.vault.isPageEffectivelyArchived(source) ||
          this.vault.isFolderWithinReservedFolder(source.parentId, 'templates')) continue;
      const snapshot = this.getBodySnapshot(source.id)!;
      if (snapshot.markdown === source.source.markdown) continue;

      const { links, embeds } = this.getBodyAnalysis(snapshot);
      let edges: readonly GraphEdge[] = [];
      if (links.length || embeds.length) {
        resolution ??= this.referenceResolution(graph);
        let candidates = resolution.contributions.get(snapshot.source);
        if (!candidates) {
          candidates = this.graphBuilder.resolveCandidates(links, embeds, resolution.pageIndex);
          resolution.contributions.set(snapshot.source, candidates);
        }
        edges = candidates.filter(edge => edge.targetPageId === pageId && this.matchesReferenceFragment(edge, targetSnapshot));
      }
      replacements.set(source.id, { snapshot, edges });
    }

    const sources = new Map<string, { snapshot: BodySnapshot; edges: GraphEdge[] }>();
    for (const edge of durableEdges) {
      if (edge.sourcePageId === pageId || replacements.has(edge.sourcePageId)) continue;
      if (targetChanged && !this.matchesReferenceFragment(edge, targetSnapshot)) continue;
      const source = this.vault.getPage(edge.sourcePageId);
      if (!source || this.vault.isPageEffectivelyArchived(source) ||
          this.vault.isFolderWithinReservedFolder(source.parentId, 'templates')) continue;
      const group = sources.get(source.id);
      if (group) group.edges.push(edge);
      else {
        const snapshot: BodySnapshot = openPageIds.has(source.id)
          ? this.getBodySnapshot(source.id)!
          : { pageId: source.id, source: source.source, markdown: source.source.markdown };
        sources.set(source.id, { snapshot, edges: [edge] });
      }
    }
    for (const [id, replacement] of replacements) {
      if (replacement.edges.length) sources.set(id, { snapshot: replacement.snapshot, edges: [...replacement.edges] });
    }
    const result = [...sources.values()];
    // Restore the builder's link-first, then embed, then durable source order
    // for stable sort ties when replacement sources join an existing group.
    if (resolution) {
      const index = resolution.pageIndex;
      result.sort((a, b) =>
        Number(a.edges[0]?.kind === 'embed') - Number(b.edges[0]?.kind === 'embed') ||
        index.sourceOrder(a.snapshot.pageId) - index.sourceOrder(b.snapshot.pageId));
    }
    return result;
  }

  private referenceResolution(graph: KnowledgeGraph): ReferenceResolution {
    const existing = this.referenceResolutions.get(graph);
    if (existing) return existing;
    // Builder-created graphs retain their already-built PageIndex. The fallback
    // supports directly constructed seed graphs and runs once per graph, not
    // per read/edit. Production ingest and lazy rebuild both use the builder.
    const resolution: ReferenceResolution = {
      pageIndex: graph.targetIndex ?? new PageIndex(
        [...this.vault.pages()].filter(page => !this.vault.isPageEffectivelyArchived(page)),
        this.vault.root
      ),
      contributions: new WeakMap(),
    };
    this.referenceResolutions.set(graph, resolution);
    return resolution;
  }

  private matchesReferenceFragment(edge: GraphEdge, target: BodySnapshot): boolean {
    if (edge.heading && !findFirstHeadingOccurrence(this.getBodyAnalysis(target).headings, edge.heading)) return false;
    if (edge.blockReference && !this.getBodyAnalysis(target).blockReferences.some(block => block.id === edge.blockReference)) return false;
    return true;
  }

  /** Active tasks with open sessions/drafts overriding durable analysis, without waiting for autosave. */
  public getTasks(): readonly SourcedTask[] {
    const overridden = new Set<string>();
    const live: SourcedTask[] = [];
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
      for (const task of this.getBodyAnalysis(snapshot).tasks) live.push({ ...task, snapshot, ...(durable?.metadata.locked && { sourceLocked: true }) });
    }
    const result: SourcedTask[] = [];
    const durableSnapshots = new Map<string, BodySnapshot>();
    for (const task of this.vault.tasks()) {
      if (overridden.has(task.sourcePageId)) continue;
      let snapshot = durableSnapshots.get(task.sourcePageId);
      if (!snapshot) {
        const page = this.vault.getPage(task.sourcePageId);
        if (!page) continue;
        snapshot = { pageId: page.id, source: page.source, markdown: page.source.markdown };
        durableSnapshots.set(page.id, snapshot);
      }
      result.push({ ...task, snapshot, ...(this.vault.getPage(task.sourcePageId)?.metadata.locked && { sourceLocked: true }) });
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

  /** Current eligible membership, keeping retained durable ids in index order. */
  public getPagesByTag(name: string): EffectivePage[] {
    const delta = this.tagProjection().deltas.get(normalizeTagName(name));
    const ids = new Set(this.query.getPagesByTag(name).map(page => page.id));
    for (const id of delta?.removed ?? []) ids.delete(id);
    for (const id of delta?.added.keys() ?? []) ids.add(id);
    return [...ids].map(id => this.resolve(id)).filter((entry): entry is EffectivePage => entry !== undefined);
  }

  public tags(): readonly Tag[] {
    return this.tagProjection().tags;
  }

  public getTagByName(name: string): Tag | undefined {
    return this.tagProjection().byKey.get(normalizeTagName(name));
  }

  public hasDraftForTag(name: string): boolean {
    const delta = this.tagProjection().deltas.get(normalizeTagName(name));
    return [...(delta?.added.keys() ?? [])].some(id => !this.vault.getPage(id));
  }

  /** One child model for both tag surfaces, from one selected source. */
  public getTagChildren(name: string): readonly TagChild[] {
    const key = normalizeTagName(name);
    const inline: TagChild[] = [];
    const other: TagChild[] = [];
    for (const note of this.getPagesByTag(name)) {
      const snapshot = this.getBodySnapshot(note.id);
      if (!snapshot) continue;
      const tags = this.getBodyAnalysis(snapshot).tags;
      const child: TagChild = {
        note,
        snapshot,
        hasFrontmatterMembership: this.metadataTagNames(note.id).some(tag => normalizeTagName(tag) === key),
        lineContexts: groupTagLineContexts(snapshot.markdown, tags, name),
      };
      (tags.some(tag => normalizeTagName(tag.name) === key) ? inline : other).push(child);
    }
    return [...inline, ...other];
  }

  private metadataTagNames(id: string): readonly string[] {
    const page = this.vault.getPage(id);
    return page ? page.metadata.tags ?? [] : this.pageOperations.getDraft(id)?.tags ?? [];
  }

  /**
   * Derived once per notification, never a second authoritative tag index.
   * Cost is proportional to the durable catalogue and open contributions,
   * not all pages or all membership lists.
   */
  private tagProjection(): LiveTags {
    if (this.liveTags) return this.liveTags;
    const deltas = new Map<string, TagDelta>();
    const deltaFor = (key: string): TagDelta => {
      let delta = deltas.get(key);
      if (!delta) {
        delta = { removed: new Set(), added: new Map() };
        deltas.set(key, delta);
      }
      return delta;
    };
    const replace = (id: string, before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>): void => {
      for (const key of before.keys()) {
        if (!after.has(key)) deltaFor(key).removed.add(id);
      }
      for (const [key, spelling] of after) {
        if (!before.has(key)) deltaFor(key).added.set(id, spelling);
      }
    };
    const durableContribution = (page: NonNullable<ReturnType<Vault['getPage']>>) =>
      tagUsageContribution([...page.analysis.tags.map(tag => tag.name), ...(page.metadata.tags ?? [])]);

    // The internal Task Inbox is not a page-list row. Its durable index
    // contribution remains intact for safety; exclude it only here.
    const inbox = this.vault.getPageByPath(taskInboxPath(this.vault.root));
    if (inbox && !this.vault.isPageEffectivelyArchived(inbox)) {
      replace(inbox.id, durableContribution(inbox), new Map());
    }
    const openViews = new Set(this.workspace.openPages);
    for (const session of this.documentRegistry.getAll()) {
      if (this.liveSession(session.id) !== session || session.id === inbox?.id) continue;
      const page = this.vault.getPage(session.id);
      if (page ? this.vault.isPageEffectivelyArchived(page) : !openViews.has(session.id)) continue;
      const draft = page ? undefined : this.pageOperations.getDraft(session.id);
      if (!page && (!draft || this.vault.isFolderWithinReservedFolder(draft.folderId, 'archive'))) continue;
      const snapshot = this.getBodySnapshot(session.id);
      if (!snapshot || (page && page.source.markdown === snapshot.markdown)) continue;
      const before = page ? durableContribution(page) : new Map<string, string>();
      const after = tagUsageContribution([
        ...this.getBodyAnalysis(snapshot).tags.map(tag => tag.name),
        ...this.metadataTagNames(session.id),
      ]);
      replace(session.id, before, after);
    }

    const byKey = new Map<string, Tag>();
    for (const tag of this.vault.tags()) {
      const key = normalizeTagName(tag.name);
      const delta = deltas.get(key);
      const usageCount = tag.usageCount - (delta?.removed.size ?? 0) + (delta?.added.size ?? 0);
      if (usageCount > 0 || tag.declared) {
        byKey.set(key, usageCount === tag.usageCount ? tag : { ...tag, usageCount });
      }
    }
    for (const [key, delta] of deltas) {
      if (byKey.has(key) || !delta.added.size) continue;
      byKey.set(key, {
        name: serializeTagName(delta.added.values().next().value!),
        usageCount: delta.added.size,
        favorite: false,
        declared: false,
      });
    }
    return this.liveTags = { byKey, tags: [...byKey.values()].sort((a, b) => compareTagNames(a.name, b.name)), deltas };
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
    this.liveTags = undefined;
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
      ...(page?.metadata.iconImage !== undefined && { iconImage: page.metadata.iconImage }),
      favorite: page ? page.metadata.favorite : false,
      ...(page?.metadata.locked === true && { locked: true }),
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
    this.liveTags = undefined;
    this.version += 1;
    for (const listener of this.listeners) {
      listener();
    }
  }
}
