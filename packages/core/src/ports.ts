import type { CollectionLayout, PropertySettings } from './collection-properties.ts';
import type {
  PageContent,
  PageKind,
  Receipt,
  Mutation,
  EditorApply,
  AssetLinks,
  AssetMeta,
  AssetLink,
  TaskState,
  PageCover,
  ExternalPageCover,
  FolderCover,
  Space,
  SpaceAvatar,
  SpaceDeletion,
  Folder,
  FolderArea,
  CollectionViewArea,
  PageRole,
  ResourceMetadata,
  PageMetadata,
  ResourceRef,
  CollectionView,
  CollectionSort,
  FolderPosition,
  FolderStatusFilter,
  FolderDeletion,
  PageDeletion,
  DuplicateCommand,
  ResourceDuplication,
  TaskMoveCommand,
  TaskMove,
} from './contracts.ts';
export type SpaceOperation = { id: string; actorId: string };
export type NewFolder = Pick<Folder, 'spaceId' | 'parentFolderId' | 'area' | 'name' | 'description' | 'icon'> & { nameKey: string };
export type FolderPatch = { name?: string; nameKey?: string; description?: string | null; icon?: SpaceAvatar | null; cover?: FolderCover | null; favorite?: boolean; defaultTemplateId?: string | null };
// A durable replay returns the original folder without an accepted new effect.
export type FolderUpdateOutcome = { folder: Folder; replayed: true } |
  { folder: Folder; replayed: false; previousCover: FolderCover | undefined };
export type PageMetadataPatch = { description?: string | null; icon?: SpaceAvatar | null; favorite?: boolean };
/** A Core-projected exact set of current roots, including all owned tasks.
 * The storage transaction independently validates note membership and heads. */
export type PageTransfer = { pageId: string; expectedHead: string; kind: PageKind };
export type PageSortProjection = { pageId: string; expectedHead: string; title: string };
export type TaskMovePlan = {
  task: Stored;
  state: TaskState;
  groups: { spaceId: string; pageId: string; changes: RootChange[] }[];
};
export type DuplicationPlan = {
  folders: { source: Folder; copy: Folder }[];
  /** `role` is what the copy is stored as: a copy of a template is a template, unless it is made from one (a new note). */
  pages: { source: Stored; metadata?: PageMetadata; root: Root; links: AssetLinks; parentFolderId: string | null; favorite: boolean; role: 'note' | 'template' }[];
  creation?: Extract<Mutation, { method: 'page.create' }>;
  views: { source: CollectionView; copy: CollectionView }[];
};
export interface ProfileSpaceStore {
  taskMoveOutcome(command: TaskMoveCommand, operation: SpaceOperation): TaskMove | undefined;
  moveTask(command: TaskMoveCommand, operation: SpaceOperation, plan: TaskMovePlan, timestamp: string): TaskMove;
  duplicateOutcome(command: DuplicateCommand, operation: SpaceOperation): ResourceDuplication | undefined;
  duplicateResources(command: DuplicateCommand, operation: SpaceOperation, plan: DuplicationPlan, timestamp: string): ResourceDuplication;
  changePageLifecycle(spaceId:string,pageId:string,expectedRevision:number,action:'trash'|'restore',operation:SpaceOperation,timestamp:string):PageMetadata;
  movePage(spaceId:string,pageId:string,expectedRevision:number,expectedHead:string,destinationSpaceId:string,parentFolderId:string|null,operation:SpaceOperation,timestamp:string,pages:readonly PageTransfer[]):PageMetadata;
  deletePage(spaceId:string,pageId:string,expectedRevision:number,expectedHead:string,operation:SpaceOperation,pages:readonly PageTransfer[]):PageDeletion;
  space(spaceId: string): SpaceStore;
  listResourceMetadata(spaceId: string): ResourceMetadata[];
  listPageMetadata(spaceId: string): PageMetadata[];
  updatePageMetadata(spaceId: string, pageId: string, expectedRevision: number,
    patch: PageMetadataPatch, operation: SpaceOperation, updatedAt: string): PageMetadata;
  readPageIcon(spaceId: string, pageId: string, hash: string): { mime: string; bytes: Uint8Array };
  /** Authorizes the same reference as readPageIcon without reading its bytes. */
  pageIconAsset(spaceId: string, pageId: string, hash: string): AssetMeta;
  recordResourceOpened(spaceId: string, resource: ResourceRef, operation: SpaceOperation, openedAt: string): ResourceMetadata;
  listCollectionViews(spaceId: string, area: CollectionViewArea): CollectionView[];
  updateCollectionView(spaceId: string, area: CollectionViewArea, parentFolderId: string | null,
    expectedRevision: number, sort: CollectionSort | undefined, manualOrder: ResourceRef[] | undefined,
    properties: PropertySettings | null | undefined, propertiesPatch: PropertySettings | undefined,
    layout: CollectionLayout | null | undefined, operation: SpaceOperation): CollectionView;
  moveFolder(spaceId: string, folderId: string, expectedRevision: number, destinationSpaceId: string,
    parentFolderId: string | null, operation: SpaceOperation, updatedAt: string, position?: FolderPosition, pages?: readonly PageTransfer[], pageSiblings?: readonly PageSortProjection[]): Folder;
  updateFolder(spaceId: string, folderId: string, expectedRevision: number, patch: FolderPatch,
    operation: SpaceOperation, updatedAt: string): FolderUpdateOutcome;
  listFolders(spaceId: string, area: FolderArea, parentFolderId?: string | null, status?: FolderStatusFilter): Folder[];
  createFolder(input: NewFolder, operation: SpaceOperation, createdAt: string): Folder;
  assertFolderOperationAvailable(spaceId: string, operation: SpaceOperation): void;
  changeFolderLifecycle(spaceId: string, folderId: string, expectedRevision: number, action: 'trash' | 'restore', operation: SpaceOperation, timestamp: string): Folder;
  deleteFolder(spaceId: string, folderId: string, expectedRevision: number, confirmationName: string, operation: SpaceOperation, pages?: readonly PageTransfer[]): FolderDeletion;
  readFolderIcon(spaceId: string, folderId: string, hash: string): { mime: string; bytes: Uint8Array };
  /** Authorizes the same reference as readFolderIcon without reading its bytes. */
  folderIconAsset(spaceId: string, folderId: string, hash: string): AssetMeta;
  readFolderCover(spaceId: string, folderId: string, hash: string): { mime: string; bytes: Uint8Array };
  /** Authorizes the same reference as readFolderCover without reading its bytes. */
  folderCoverAsset(spaceId: string, folderId: string, hash: string): AssetMeta;
  listSpaces(): Space[];
  findSpace(spaceId: string): Space | undefined;
  assertSpaceCreationAvailable(operation: SpaceOperation): void;
  renameSpace(spaceId: string, name: string, operation: SpaceOperation): Space;
  deleteSpace(spaceId: string, confirmationName: string, operation: SpaceOperation): SpaceDeletion;
  createSpace(displayName: string, operation?: SpaceOperation, avatar?: SpaceAvatar, createdAt?: string | null): Space;
  updateSpaceAvatar(spaceId: string, avatar: SpaceAvatar | null, operation: SpaceOperation): Space;
  publishAvatarImage(mime: string, bytes: Uint8Array): Promise<Extract<SpaceAvatar, { hash: string }>>;
  readAvatarImage(spaceId: string, hash: string): { mime: string; bytes: Uint8Array };
  /** Authorizes the same reference as readAvatarImage without reading its bytes. */
  avatarAsset(spaceId: string, hash: string): AssetMeta;
}
export type Root = {
  pageId: string;
  kind: PageKind;
  head: string;
  bytes: Uint8Array;
};
export type Stored = Root & { sequence: number };
/** Engine owns codec/schema interpretation, not persistence. */
export interface PageEngine {
  blankContent(): PageContent;
  create(pageId: string, kind: PageKind, content: PageContent): Root;
  update(previous: Root, content: PageContent & { cover?: ExternalPageCover | null }): Root;
  project(root: Root): PageContent & { title: string; task?: TaskState; cover?: PageCover };
  createInlineTask?(pageId: string, task: TaskState): Root;
  withTaskState?(previous: Root, task: TaskState): Root;
  removeBlock?(previous: Root, blockId: string): Root;
  assetLinks?(root: Root): AssetLinks;
  withAssetLinks?(root: Root, links: AssetLinks): Root;
  applyUpdate?(latest: Root, base: Root, update: Uint8Array): Root;
}
/** SpaceStore implements atomic storage and guards; it contains no page/task workflow. */
export type RootChange = {
  root: Root;
  expectedHead: string | null;
  links?: AssetLinks;
  /** Evaluated by storage only for a Daily Note, to keep its sticky has-content flag. */
  hasContent?: () => boolean;
};
export type ProtectionPlan = {
  contextId: string;
  generation: number;
  baseHead: string;
  root: Root;
  links?: AssetLinks;
  pending?: EditorApply;
};
export type CommitOptions = {
  /** An ordinary create using the folder default uses the same copy plan and original page.create receipt. */
  defaultTemplateCopy?: { folder: Folder; pages: DuplicationPlan['pages'] };
  metadata?: { expectedRevision: number; patch: PageMetadataPatch };
  timestamp?: string;
  creationFolderId?: string|null;
  /** The stored role of a page being created (Core validates it); a template lives in the templates area. */
  creationRole?: PageRole;
  /** Calendar day of a Daily Note being created; set by Core after validating the request. */
  creationDay?: string;
  /** Current page/owning note IDs whose effective lifecycle must allow a
   * content mutation. Storage rechecks after async preparation in the same
   * transaction as the root and receipt. Protection is not a content edit. */
  writablePageIds?: readonly string[];
  actorId?: string;
  protection?: ProtectionPlan;
  objects?: Record<string, AssetMeta>;
  preparation?: { root: Root; hash: string };
};
export type RecoveryRoot = {
  root: Stored;
  contextId: string;
  generation: number;
  baseHead: string;
  pending?: EditorApply;
};
export interface SpaceStore {
  publishAvatarImage?(mime: string, bytes: Uint8Array): Promise<Extract<SpaceAvatar, { hash: string }>>;
  readonly spaceId: string;
  /** Current accepted destination and candidate template metadata, not a presentation projection. */
  noteCreationContext(folderId: string): { folder: Folder; template?: PageMetadata };
  /** Guard the effective lifecycle of existing pages; a new page has no
   * persisted membership yet and is separately guarded by expectedHead. */
  assertWritablePages(pageIds: readonly string[]): void;
  /** Current note lifecycle from the same inherited-folder resolver used by writes. */
  noteStatus(noteId: string): 'active' | 'trashed';
  assertPageCreationAvailable(pageId: string): void;
  /** The stored role of an existing page; absent pages are plain notes. */
  pageRole(pageId: string): PageRole;
  publishAsset(
    command: Mutation & { mime: AssetMeta['mime'] },
    bytes: Uint8Array
  ): Promise<{ hash: string; meta: AssetMeta }>;
  assetMeta(hash: string): AssetMeta;
  readAsset(hash: string): Uint8Array;
  assetLinks(root: Root): AssetLinks;
  currentAttachment(
    attachmentId: string
  ): ({ pageId: string } & AssetLink) | undefined;
  imageAttachmentOwners(attachmentId: string): readonly string[];
  auditRoots(visitor: (root: Root, links: AssetLinks) => void): void;
  list(afterId: string, limit: number): Stored[];
  load(pageId: string, atSequence?: number): Stored | undefined;
  findRoot(pageId: string, head: string): Stored | undefined;
  recovery(
    pageId: string,
    contextId: string,
    actorId: string
  ): RecoveryRoot | undefined;
  outcome(command: Mutation, actorId?: string): Receipt | undefined;
  commit(
    command: Mutation,
    changes: readonly RootChange[],
    options?: CommitOptions
  ): Promise<Receipt>;
}
export type Principal = {
  spaceId: string;
  peerId?: string;
  scopes: readonly ('read' | 'write')[];
};
