import type {
  PageContent,
  PageKind,
  Receipt,
  Mutation,
  EditorApply,
  AssetLinks,
  AssetMeta,
  AssetLink,
  TaskPlacement,
  UnsplashCover,
  Space,
  SpaceAvatar,
  SpaceDeletion,
  Folder,
  FolderArea,
  ResourceMetadata,
  PageMetadata,
  ResourceRef,
  CollectionView,
  CollectionSort,
  FolderPosition,
  FolderStatusFilter,
  FolderDeletion,
} from './contracts.ts';
export type SpaceOperation = { id: string; actorId: string };
export type NewFolder = Pick<Folder, 'spaceId' | 'parentFolderId' | 'area' | 'name' | 'description' | 'icon'> & { nameKey: string };
export type FolderPatch = { name?: string; nameKey?: string; description?: string | null; icon?: SpaceAvatar | null; favorite?: boolean };
export type PageMetadataPatch = { description?: string | null; icon?: SpaceAvatar | null; favorite?: boolean };
export interface ProfileSpaceStore {
  listResourceMetadata(spaceId: string): ResourceMetadata[];
  listPageMetadata(spaceId: string): PageMetadata[];
  updatePageMetadata(spaceId: string, pageId: string, expectedRevision: number,
    patch: PageMetadataPatch, operation: SpaceOperation, updatedAt: string): PageMetadata;
  readPageIcon(spaceId: string, pageId: string, hash: string): { mime: string; bytes: Uint8Array };
  recordResourceOpened(spaceId: string, resource: ResourceRef, operation: SpaceOperation, openedAt: string): ResourceMetadata;
  listCollectionViews(spaceId: string, area: FolderArea): CollectionView[];
  updateCollectionView(spaceId: string, area: FolderArea, parentFolderId: string | null,
    expectedRevision: number, sort: CollectionSort, manualOrder: ResourceRef[] | undefined, operation: SpaceOperation): CollectionView;
  moveFolder(spaceId: string, folderId: string, expectedRevision: number, destinationSpaceId: string,
    parentFolderId: string | null, operation: SpaceOperation, updatedAt: string, position?: FolderPosition): Folder;
  updateFolder(spaceId: string, folderId: string, expectedRevision: number, patch: FolderPatch,
    operation: SpaceOperation, updatedAt: string): Folder;
  listFolders(spaceId: string, area: FolderArea, parentFolderId?: string | null, status?: FolderStatusFilter): Folder[];
  createFolder(input: NewFolder, operation: SpaceOperation, createdAt: string): Folder;
  assertFolderOperationAvailable(spaceId: string, operation: SpaceOperation): void;
  changeFolderLifecycle(spaceId: string, folderId: string, expectedRevision: number, action: 'trash' | 'restore', operation: SpaceOperation, timestamp: string): Folder;
  deleteFolder(spaceId: string, folderId: string, expectedRevision: number, confirmationName: string, operation: SpaceOperation): FolderDeletion;
  readFolderIcon(spaceId: string, folderId: string, hash: string): { mime: string; bytes: Uint8Array };
  listSpaces(): Space[];
  findSpace(spaceId: string): Space | undefined;
  assertSpaceCreationAvailable(operation: SpaceOperation): void;
  renameSpace(spaceId: string, name: string, operation: SpaceOperation): Space;
  deleteSpace(spaceId: string, confirmationName: string, operation: SpaceOperation): SpaceDeletion;
  createSpace(displayName: string, operation?: SpaceOperation, avatar?: SpaceAvatar, createdAt?: string | null): Space;
  updateSpaceAvatar(spaceId: string, avatar: SpaceAvatar | null, operation: SpaceOperation): Space;
  publishAvatarImage(mime: string, bytes: Uint8Array): Promise<Extract<SpaceAvatar, { hash: string }>>;
  readAvatarImage(spaceId: string, hash: string): { mime: string; bytes: Uint8Array };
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
  create(pageId: string, kind: PageKind, content: PageContent): Root;
  update(previous: Root, content: PageContent & { cover?: UnsplashCover | null }): Root;
  project(root: Root): PageContent & { title: string; task?: TaskPlacement; cover?: UnsplashCover };
  createInlineTask?(pageId: string, task: TaskPlacement): Root;
  withTaskPlacement?(previous: Root, task: TaskPlacement): Root;
  assetLinks?(root: Root): AssetLinks;
  withAssetLinks?(root: Root, links: AssetLinks): Root;
  applyUpdate?(latest: Root, base: Root, update: Uint8Array): Root;
}
/** SpaceStore implements atomic storage and guards; it contains no page/task workflow. */
export type RootChange = {
  root: Root;
  expectedHead: string | null;
  links?: AssetLinks;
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
  timestamp?: string;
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
  readonly spaceId: string;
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
