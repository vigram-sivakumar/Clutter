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
} from './contracts.ts';
export type SpaceOperation = { id: string; actorId: string };
export interface ProfileSpaceStore {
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
