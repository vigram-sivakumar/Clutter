/** The I1a catalogue is the single source for request types and runtime schemas. */
import { COLLECTION_LAYOUTS, PROPERTY_IDS } from './collection-properties.ts';
import type { CollectionLayout, PropertyId, PropertySettings } from './collection-properties.ts';
export type Json =
  null | boolean | number | string | Json[] | { [key: string]: Json };
type Schema<T> = { json: Record<string, unknown>; parse(value: unknown): T };
type Infer<S> = S extends Schema<infer T> ? T : never;
export class Fault extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}
const bad = (): never => {
  throw new Fault('INVALID_REQUEST');
};
const scalar = <T>(
  json: Record<string, unknown>,
  check: (x: unknown) => boolean
): Schema<T> => ({ json, parse: (x) => (check(x) ? (x as T) : bad()) });
const literal = <T extends string | number | boolean>(value: T) =>
  scalar<T>({ const: value }, (x) => x === value);
const text = (max: number, pattern?: string) =>
  scalar<string>(
    { type: 'string', maxLength: max, ...(pattern ? { pattern } : {}) },
    (x) =>
      typeof x === 'string' &&
      x.length <= max &&
      (!pattern || new RegExp(pattern).test(x))
  );
const id = text(128, '^[a-zA-Z0-9_-]{1,128}$');
const boolean = scalar<boolean>(
  { type: 'boolean' },
  (x) => typeof x === 'boolean'
);
const sequence = scalar<number>(
  { type: 'integer', minimum: 1 },
  (x) => Number.isSafeInteger(x) && (x as number) > 0
);
const optional = <T>(s: Schema<T>): Schema<T | undefined> => ({
  json: s.json,
  parse: (x) => (x === undefined ? undefined : s.parse(x)),
});
type Fields<S extends Record<string, Schema<unknown>>> = {
  [K in keyof S as undefined extends Infer<S[K]> ? never : K]: Infer<S[K]>;
} & {
  [K in keyof S as undefined extends Infer<S[K]> ? K : never]?: Exclude<
    Infer<S[K]>,
    undefined
  >;
};
const object = <S extends Record<string, Schema<unknown>>>(
  fields: S
): Schema<Fields<S>> => ({
  json: {
    type: 'object',
    properties: Object.fromEntries(
      Object.entries(fields).map(([k, s]) => [k, s.json])
    ),
    required: Object.entries(fields)
      .filter(([, s]) => {
        try {
          return s.parse(undefined) !== undefined;
        } catch {
          return true;
        }
      })
      .map(([k]) => k),
    additionalProperties: false,
  },
  parse(x) {
    if (
      !x ||
      typeof x !== 'object' ||
      Array.isArray(x) ||
      Object.keys(x).some((k) => !Object.hasOwn(fields, k))
    )
      return bad();
    const out = Object.create(null);
    for (const [k, s] of Object.entries(fields)) {
      const v = s.parse((x as Record<string, unknown>)[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  },
});
const union = <S extends readonly Schema<unknown>[]>(
  ...options: S
): Schema<Infer<S[number]>> => ({
  json: { oneOf: options.map((s) => s.json) },
  parse(x) {
    for (const s of options) {
      try {
        return s.parse(x) as Infer<S[number]>;
      } catch {}
    }
    return bad();
  },
});
function jsonValue(x: unknown, depth = 0, count = { n: 0 }): Json {
  if (depth > 32 || ++count.n > 50000) return bad();
  if (
    x === null ||
    typeof x === 'boolean' ||
    (typeof x === 'number' && Number.isFinite(x))
  )
    return x;
  if (typeof x === 'string') return x.length <= 200000 ? x : bad();
  if (Array.isArray(x)) return x.map((v) => jsonValue(v, depth + 1, count));
  if (
    x &&
    typeof x === 'object' &&
    [Object.prototype, null].includes(Object.getPrototypeOf(x))
  ) {
    const out = Object.create(null);
    for (const [k, v] of Object.entries(x)) {
      if (['__proto__', 'constructor', 'prototype'].includes(k)) return bad();
      out[k] = jsonValue(v, depth + 1, count);
    }
    return out;
  }
  return bad();
}
const json: Schema<Json> = { json: {}, parse: (x) => jsonValue(x) };
const property = union(
  object({ type: literal('text'), value: union(text(10000), literalNull()) }),
  object({
    type: literal('date'),
    value: union(text(10, '^\\d{4}-\\d{2}-\\d{2}$'), literalNull()),
  }),
  object({
    type: literal('number'),
    value: union(
      scalar<number>(
        { type: 'number' },
        (x) => typeof x === 'number' && Number.isFinite(x)
      ),
      literalNull()
    ),
  }),
  object({
    type: literal('checkbox'),
    value: union(boolean, literalNull()),
  })
);
function literalNull(): Schema<null> {
  return scalar<null>({ type: 'null' }, (x) => x === null);
}
const properties: Schema<Record<string, Infer<typeof property>>> = {
  json: {
    type: 'object',
    maxProperties: 64,
    propertyNames: { minLength: 1, maxLength: 128 },
    additionalProperties: property.json,
  },
  parse(x) {
    if (
      !x ||
      typeof x !== 'object' ||
      Array.isArray(x) ||
      Object.keys(x).length > 64
    )
      return bad();
    const out = Object.create(null);
    for (const [k, v] of Object.entries(x)) {
      if (
        !k ||
        k.length > 128 ||
        ['__proto__', 'constructor', 'prototype'].includes(k)
      )
        return bad();
      out[k] = property.parse(v);
    }
    return out;
  },
};
const content = object({
  format: literal('clutter.page-json'),
  schemaVersion: literal(2),
  value: json,
});
const base = { apiVersion: literal(1), spaceId: id };
const unsplashPhotoId = text(128, '^[a-zA-Z0-9_-]{1,128}$');
const unsplashImageHosts = ['images.unsplash.com', 'plus.unsplash.com'];
const unsplashPageHosts = ['unsplash.com', 'www.unsplash.com'];
function httpsUrl(hosts: readonly string[]) {
  return scalar<string>({ type: 'string', maxLength: 2048, format: 'uri' }, (value) => {
    if (typeof value !== 'string' || value.length > 2048 || /[\u0000-\u001f\u007f]/.test(value))
      return false;
    try {
      const url = new URL(value);
      return hosts.includes(url.hostname) && url.protocol === 'https:' &&
        !url.port && !url.username && !url.password && !url.hash && url.href === value;
    } catch {
      return false;
    }
  });
}

const unsplashCover = object({
  provider: literal('unsplash'),
  photoId: unsplashPhotoId,
  src: httpsUrl(unsplashImageHosts),
  photographer: text(200, '^.+$'),
  profile: httpsUrl(unsplashPageHosts),
  downloadLocation: httpsUrl(['api.unsplash.com']),
});
export type UnsplashCover = Infer<typeof unsplashCover>;
export function parseUnsplashCover(value: unknown): UnsplashCover {
  const cover = unsplashCover.parse(value);
  const download = new URL(cover.downloadLocation);
  if (download.pathname !== '/photos/' + cover.photoId + '/download' ||
      download.searchParams.getAll('ixid').length > 1)
    return bad();
  for (const [key, value] of download.searchParams) {
    if (key !== 'ixid' || !/^[a-zA-Z0-9+/=_-]{1,512}$/.test(value)) return bad();
  }
  return cover;
}

const validatedUnsplashCover: Schema<UnsplashCover> = {
  json: unsplashCover.json,
  parse: parseUnsplashCover,
};
// A cover belongs to the shared page contract, independently of its picker host.
const linkedCover = object({
  provider: literal('link'),
  src: scalar<string>({ type: 'string', maxLength: 2048, format: 'uri' }, value => {
    if (typeof value !== 'string' || value.length > 2048 || /[\u0000-\u001f\u007f]/.test(value)) return false;
    try {
      const url = new URL(value);
      return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && url.href === value;
    } catch { return false; }
  }),
});
const externalCover = union(validatedUnsplashCover, linkedCover);
export type ExternalPageCover = Infer<typeof externalCover>;
export const parseExternalPageCover = externalCover.parse;

const head = text(64, '^[a-f0-9]{64}$');
export const MAX_ASSET_BYTES = 20 * 1024 * 1024;
export const MAX_ASSET_BASE64_LENGTH = Math.ceil(MAX_ASSET_BYTES / 3) * 4;
// Includes JSON/MCP envelopes and durable media-journal metadata.
export const MAX_COMMAND_FRAME_BYTES = MAX_ASSET_BASE64_LENGTH + 64 * 1024;
const binaryPattern = '^[A-Za-z0-9+/]*={0,2}$';
const binaryValue = (max: number) => scalar<string>(
  { type: 'string', maxLength: max, pattern: binaryPattern },
  (value) => typeof value === 'string' && value.length <= max &&
    value.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(value) &&
    !/[\r\n]/.test(value)
);
const binary = binaryValue(700000);
const mediaBinary = binaryValue(MAX_ASSET_BASE64_LENGTH);
// Display hosts revalidate a known reference without transferring its bytes.
const mediaPayloadOption = optional(literal(false));
const imageMimePattern = '^image/[a-z0-9][a-z0-9!#$&^_.+~-]*$';
export const isImageMime = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 128 &&
  new RegExp(imageMimePattern).test(value) && !/[\r\n]/.test(value);
const imageMime = scalar<string>(
  { type: 'string', maxLength: 128, pattern: imageMimePattern },
  isImageMime
);
const mime = union(imageMime, literal('application/pdf'));
const role = union(literal('body'), literal('cover'));
const attachmentRole = union(role, literal('image'));
const assetName = text(256, '^.+$');
const assetBytes = scalar<number>(
  { type: 'integer', minimum: 1, maximum: MAX_ASSET_BYTES },
  (x) =>
    Number.isSafeInteger(x) &&
    (x as number) > 0 &&
    (x as number) <= MAX_ASSET_BYTES
);
const assetLink = object({ hash: head, name: assetName, role: attachmentRole });
const assetMeta = object({ mime, bytes: assetBytes });
// Uploaded covers use the existing revision-owned cover attachment. Only its
// reference is projected; the upload payload never becomes part of the root.
const storedCover = object({ provider: literal('asset'), attachmentId: id, hash: head });
const pageCover = union(externalCover, storedCover);
export type PageCover = Infer<typeof pageCover>;
export function parsePageCover(value: unknown): PageCover { return pageCover.parse(value); }
const coverUpload = object({
  provider: literal('upload'), name: assetName, mime: imageMime, payload: mediaBinary,
});
const emptyCover = scalar<null>({ type: 'null' }, (value) => value === null);
const patch = object({
  title: optional(text(200000)),
  content: optional(content),
  properties: optional(properties),
  cover: optional(union(externalCover, coverUpload, emptyCover)),
});
export type AssetLink = Infer<typeof assetLink>;
export type AssetLinks = Record<string, AssetLink>;
export type AssetMeta = Infer<typeof assetMeta>;
export type AssetDescriptor = AssetLink & AssetMeta;
export function parseAssetLinks(value: unknown): AssetLinks {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length > 100
  )
    throw new Fault('INVALID_MEDIA_FIELDS');
  const links = Object.create(null);
  for (const [key, v] of Object.entries(value)) {
    id.parse(key);
    links[key] = assetLink.parse(v);
  }
  return links;
}
export const parseAssetMeta = (value: unknown): AssetMeta =>
  assetMeta.parse(value);
const editorBase = { ...base, pageId: id, contextId: id };
const editorApply = object({
  ...editorBase,
  method: literal('editor.apply'),
  operationId: id,
  grant: id,
  baseHead: head,
  update: binary,
  generation: sequence,
});
const utcTimestamp = scalar<string>(
  { type: 'string', format: 'date-time', pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$' },
  value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value
);
export const parseUtcTimestamp = utcTimestamp.parse;
/** Named zones only; native Intl owns the installed time-zone database. */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 128 || !/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)*$/.test(value)) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
}
const timeZone = scalar<string>({ type: 'string', maxLength: 128 }, isTimeZone);
export const parseTimeZone = timeZone.parse;
const calendarDay = scalar<string>({ type: 'string', format: 'date' }, value => typeof value === 'string' && isCalendarDay(value));
const dateValue = union(
  object({ type: literal('date'), date: calendarDay }),
  object({ type: literal('time'), at: utcTimestamp, timeZone }),
);
export type DateValue = Infer<typeof dateValue>;
export const parseDateValue = dateValue.parse;
const arrayOf = <T>(item: Schema<T>, max = 100000): Schema<T[]> => ({
  json: { type: 'array', items: item.json, maxItems: max },
  parse(value) { if (!Array.isArray(value) || value.length > max) return bad(); return value.map(item.parse); },
});
/** Shared recurrence data; UI presets compose these fields instead of owning algorithms. */
const recurrenceNumber = scalar<number>({ type: 'integer', minimum: 1, maximum: 10000 },
  value => Number.isSafeInteger(value) && (value as number) > 0 && (value as number) <= 10000);
const weekday = union(literal('MO'), literal('TU'), literal('WE'), literal('TH'), literal('FR'), literal('SA'), literal('SU'));
const weekdays = arrayOf(weekday, 7);
const recurrenceRule = object({
  frequency: union(literal('hourly'), literal('daily'), literal('weekly'), literal('monthly'), literal('yearly')),
  interval: recurrenceNumber,
  weekdays: optional(weekdays),
  invalidDate: optional(union(literal('omit'), literal('previous'))),
  end: optional(union(object({ type: literal('count'), count: recurrenceNumber }),
    object({ type: literal('until'), value: dateValue }))),
});
export type RecurrenceRule = Infer<typeof recurrenceRule>;
export const parseRecurrenceRule = recurrenceRule.parse;
const recurrenceFields = { anchor: dateValue, rule: recurrenceRule,
  after: union(utcTimestamp, calendarDay) };
const recurrenceInput = object(recurrenceFields);
export type RecurrenceInput = Infer<typeof recurrenceInput>;
export const parseRecurrenceInput = recurrenceInput.parse;
const recurrenceResult = object({ next: union(dateValue, literalNull()) });
export type RecurrenceResult = Infer<typeof recurrenceResult>;
export const parseRecurrenceResult = recurrenceResult.parse;
const taskRepeat = object({ anchor: dateValue, rule: recurrenceRule });
export type TaskRepeat = Infer<typeof taskRepeat>;
const taskPriority = union(literal('low'), literal('medium'), literal('high'));
export type TaskPriority = Infer<typeof taskPriority>;
const taskStateFields = union(object({
  noteId: id,
  blockId: id,
  active: boolean,
  completed: boolean,
  pageEnabled: boolean,
  due: optional(dateValue),
  repeat: optional(taskRepeat),
  priority: optional(taskPriority),
}), object({
  noteId: literalNull(),
  blockId: literalNull(),
  active: literal(true),
  completed: boolean,
  pageEnabled: literal(true),
  due: optional(dateValue),
  repeat: optional(taskRepeat),
  priority: optional(taskPriority),
}));
const taskState: Schema<Infer<typeof taskStateFields>> = {
  json: taskStateFields.json,
  parse(value) {
    const task = taskStateFields.parse(value);
    if (task.repeat && (!task.due || task.due.type !== task.repeat.anchor.type)) return bad();
    return task;
  },
};
export type TaskState = Infer<typeof taskState>;
export const parseTaskState = taskState.parse;
const taskFilter = union(
  object({ type: literal('all') }), object({ type: literal('inbox') }),
  object({ type: literal('note'), noteId: id }), object({ type: literal('day'), day: calendarDay }),
  object({ type: literal('focus') }),
);
export type TaskFilter = Infer<typeof taskFilter>;
const taskSummary = object({ pageId: id, kind: literal('task'), title: text(10000), head, sequence,
  task: taskState, cover: optional(pageCover), dueToday: boolean, overdue: boolean });
export type TaskSummary = Infer<typeof taskSummary>;
const taskList = object({ tasks: arrayOf(taskSummary, 100), next: optional(id), context: object({ now: utcTimestamp, timeZone }) });
export type TaskList = Infer<typeof taskList>;
export function parseTaskList(value: unknown, limit = 50, afterId = ''): TaskList {
  const result = taskList.parse(value);
  if (result.tasks.length > limit) return bad();
  let previous = afterId;
  for (const row of result.tasks) {
    if (!row.task.active || row.pageId <= previous) return bad();
    previous = row.pageId;
  }
  if (result.next !== undefined && (result.tasks.length !== limit || result.next !== previous)) return bad();
  return result;
}
/** Inbox is a real task location, not an invented owning note. Older standalone
 * roots had no task field; reading this known initial state never rewrites them. */
export function initialInboxTaskState(): TaskState {
  return { noteId: null, blockId: null, active: true, completed: false, pageEnabled: true };
}
const spaceName = text(4096, '\\S');
const emojiValue = scalar<string>({ type: 'string', minLength: 1, maxLength: 64 }, (value) =>
  typeof value === 'string' && value.length <= 64 &&
  /^(?:[0-9#*]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|\p{Extended_Pictographic}[\p{Mark}\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}[\p{Mark}\p{Emoji_Modifier}]*)*)$/u.test(value)
);
const emojiAvatar = object({ type: literal('emoji'), emoji: emojiValue });
const linkedAvatar = object({ type: literal('image'), src: httpsUrl(unsplashImageHosts) });
const avatarUpload = object({ type: literal('image'), mime: imageMime, payload: mediaBinary });
const avatarAsset = object({ type: literal('image'), hash: head, mime: imageMime, bytes: assetBytes });
const avatarInput = union(emojiAvatar, linkedAvatar, avatarUpload);
const avatar = union(emojiAvatar, linkedAvatar, avatarAsset);
export type SpaceAvatarInput = Infer<typeof avatarInput>;
export type SpaceAvatar = Infer<typeof avatar>;
export const parseSpaceAvatar = avatar.parse;
const spaceCreatedAt = union(utcTimestamp, literalNull());
export const parseSpaceCreatedAt = spaceCreatedAt.parse;
const space = object({ spaceId: id, displayName: spaceName, createdAt: spaceCreatedAt, avatar: optional(avatar) });
export type Space = Infer<typeof space>;
export const parseSpace = space.parse;
const spaceCreation = object({ spaceId: id, displayName: spaceName, createdAt: spaceCreatedAt, avatar: optional(avatar), operationId: id });
export type SpaceCreation = Infer<typeof spaceCreation>;
export const parseSpaceCreation = spaceCreation.parse;
const spaceDeletion = object({ spaceId: id, operationId: id, deleted: literal(true) });
export type SpaceDeletion = Infer<typeof spaceDeletion>;
export const parseSpaceDeletion = spaceDeletion.parse;
const spaceAvatarFile = object({ spaceId: id, hash: head, mime: imageMime, payload: optional(mediaBinary), bytes: assetBytes });
export type SpaceAvatarFile = Infer<typeof spaceAvatarFile>;
export const parseSpaceAvatarFile = spaceAvatarFile.parse;
export type SpaceList = { spaces: Space[] };
export function parseSpaceList(value: unknown): SpaceList {
  const x = value as SpaceList;
  if (!x || typeof x !== 'object' || Object.keys(x).length !== 1 || !Array.isArray(x.spaces))
    return bad();
  for (const entry of x.spaces) parseSpace(entry);
  return x;
}
const folderName = text(255, '\\S');
const folderArea = union(literal('notes'), literal('assets'), literal('templates'));
const folderMetadata = {
  name: folderName,
  parentFolderId: union(id, literalNull()),
  area: folderArea,
  description: optional(text(4096)),
};
// A folder cover is the shared external cover (Unsplash or link), or an uploaded image stored once by hash,
// exactly as a folder icon is. Notes keep their cover in the document; a folder has none, so it lives here.
const folderCoverAsset = object({ provider: literal('asset'), hash: head, mime: imageMime, bytes: assetBytes });
const folderCover = union(externalCover, folderCoverAsset);
export type FolderCover = Infer<typeof folderCover>;
export const parseFolderCover = folderCover.parse;
/** Report only a genuinely new provider photo after an accepted write, not
 * changes to its presentation or an exact receipt replay. */
export function isNewUnsplashSelection(previous: PageCover | FolderCover | undefined, selected: UnsplashCover): boolean {
  return previous?.provider !== 'unsplash' || previous.photoId !== selected.photoId;
}

const folderStatus = union(literal('active'), literal('trashed'));
export type FolderStatus = Infer<typeof folderStatus>;
export type FolderStatusFilter = FolderStatus | 'all';
const folderFields = {
  ...folderMetadata, folderId: id, spaceId: id,
  createdAt: utcTimestamp, updatedAt: utcTimestamp, revision: sequence,
  icon: optional(avatar),
  cover: optional(folderCover),
  favorite: optional(boolean),
  /** A Notes folder's default template: the template a new note in it is made from. Absent: none. */
  defaultTemplateId: optional(id),
  status: optional(folderStatus), trashedAt: optional(utcTimestamp),
};
export const parseFolder = object(folderFields).parse;
export const parseFolderCreation = object({ ...folderFields, operationId: id }).parse;
export const parseFolderIconFile = object({
  spaceId: id, folderId: id, hash: head, mime: imageMime, payload: optional(mediaBinary), bytes: assetBytes,
}).parse;
export const parseFolderCoverFile = object({
  spaceId: id, folderId: id, hash: head, mime: imageMime, payload: optional(mediaBinary), bytes: assetBytes,
}).parse;
export type FolderCoverFile = ReturnType<typeof parseFolderCoverFile>;
export type Folder = ReturnType<typeof parseFolder>;
export type FolderCreation = ReturnType<typeof parseFolderCreation>;
export const parseFolderDeletion = object({ spaceId: id, folderId: id, operationId: id, deleted: literal(true), deletedFolders: sequence }).parse;
export type FolderDeletion = ReturnType<typeof parseFolderDeletion>;
export type FolderIconFile = ReturnType<typeof parseFolderIconFile>;
export type FolderList = { folders: Folder[] };
export type FolderArea = Folder['area'];
export const folderNameKey = (name: string) => name.trim().normalize('NFC').toLowerCase();
export function parseFolderList(value: unknown): FolderList {
  const x = value as FolderList;
  if (!x || typeof x !== 'object' || Object.keys(x).length !== 1 || !Array.isArray(x.folders))
    return bad();
  for (const folder of x.folders) parseFolder(folder);
  return x;
}
const folderPatchFields = object({
  name: optional(folderName),
  favorite: optional(boolean),
  defaultTemplateId: optional(union(id, literalNull())),
  description: optional(union(text(4096), literalNull())),
  icon: optional(union(avatarInput, literalNull())),
  // The same three inputs a note cover accepts; null clears it.
  cover: optional(union(externalCover, coverUpload, emptyCover)),
});
const folderUpdatePatch: Schema<Infer<typeof folderPatchFields>> = {
  json: { ...folderPatchFields.json, minProperties: 1 },
  parse(value) {
    const patch = folderPatchFields.parse(value);
    if (Object.keys(patch).length === 0) return bad();
    return patch;
  },
};
const nonnegative = scalar<number>({ type: 'integer', minimum: 0 }, x => Number.isSafeInteger(x) && Number(x) >= 0);
const resourceType = union(literal('folder'), literal('page'));
const resourceRef = object({ resourceType, resourceId: id });
const resourceMetadata = object({
  spaceId: id, resourceType, resourceId: id,
  createdAt: spaceCreatedAt, lastEditedAt: spaceCreatedAt, lastOpenedAt: spaceCreatedAt,
});
export type ResourceRef = Infer<typeof resourceRef>;
export type ResourceMetadata = Infer<typeof resourceMetadata>;
export const parseResourceMetadata = resourceMetadata.parse;
export const parseResourceMetadataList = object({ resources: arrayOf(resourceMetadata) }).parse;
export type ResourceMetadataList = ReturnType<typeof parseResourceMetadataList>;
export const parseResourceOpened = object({
  spaceId: id, resourceType, resourceId: id,
  createdAt: spaceCreatedAt, lastEditedAt: spaceCreatedAt, lastOpenedAt: utcTimestamp, operationId: id,
}).parse;
export type ResourceOpened = ReturnType<typeof parseResourceOpened>;
export const parsePageIconFile = object({
  spaceId: id, pageId: id, hash: head, mime: imageMime, payload: optional(mediaBinary), bytes: assetBytes,
}).parse;
export type PageIconFile = ReturnType<typeof parsePageIconFile>;
const pageMetadataPatchFields = object({
  favorite: optional(boolean),
  description: optional(union(text(4096), literalNull())),
  icon: optional(union(avatarInput, literalNull())),
});
const pageMetadataPatch: Schema<Infer<typeof pageMetadataPatchFields>> = {
  json: { ...pageMetadataPatchFields.json, minProperties: 1 },
  parse(value) {
    const patch = pageMetadataPatchFields.parse(value);
    if (Object.keys(patch).length === 0) return bad();
    return patch;
  },
};
/** A page's identity: a stored role, never its title. A Daily Note also has an immutable calendar day. */
export const pageRoles = ['note', 'daily-note', 'template'] as const;
export type PageRole = (typeof pageRoles)[number];
// A Daily Note never joins Favorites. Allow removing an old invalid favorite
// without rewriting existing metadata/history on read or replay.
export function assertPageFavoriteAllowed(role: PageRole | undefined, favorite: boolean | undefined): void {
  if (role === 'daily-note' && favorite === true) throw new Fault('DAILY_NOTE_NOT_FAVORITABLE');
}
const pageRole = union(literal('note'), literal('daily-note'), literal('template'));
/** The folder area a page of this role lives in: a template in templates, every other note in notes. The one rule for Core, storage and clients. */
export function pageArea(role: PageRole | undefined): FolderArea {
  return role === 'template' ? 'templates' : 'notes';
}
const dailyDay = text(10, '^[0-9]{4}-[0-9]{2}-[0-9]{2}$');
/** A real calendar day (no 2026-02-30), not just the right shape. */
export function isCalendarDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
}
const pageMetadataFields = {
  spaceId: id, pageId: id, revision: sequence,
  role: optional(pageRole), day: optional(union(dailyDay, literalNull())),
  /** Daily Notes only: whether the note has ever held content, an icon or a description. Sticky. */
  hasContent: optional(boolean),
  parentFolderId: union(id, literalNull()),
  status: optional(folderStatus), trashedAt: optional(utcTimestamp), restoreFolderId: optional(id),
  description: union(text(4096), literalNull()), icon: union(avatar, literalNull()), favorite: boolean,
};
export const parsePageMetadata = object(pageMetadataFields).parse;
export const parsePageMetadataList = object({ metadata: arrayOf(object(pageMetadataFields)) }).parse;
export const parsePageMetadataUpdate = object({ ...pageMetadataFields, operationId: id }).parse;
export const parsePageDeletion = object({spaceId:id,pageId:id,operationId:id,deleted:literal(true),pageIds:arrayOf(id)}).parse;
export type PageDeletion = ReturnType<typeof parsePageDeletion>;
export type PageMetadata = ReturnType<typeof parsePageMetadata>;
export type PageMetadataList = ReturnType<typeof parsePageMetadataList>;
export type PageMetadataUpdate = ReturnType<typeof parsePageMetadataUpdate>;
const collectionSort = object({ key: union(literal('name'), literal('created'), literal('updated'), literal('opened'), literal('manual')), descending: boolean });
// The saved property choices, shared by every layout: which properties are shown (true or false, by property id) and the
// order they are in. Only a known property id is accepted (the registry in collection-properties.ts is the one list).
const propertyOverrides = object(Object.fromEntries(PROPERTY_IDS.map(key => [key, optional(boolean)])) as Record<PropertyId, Schema<boolean | undefined>>);
const propertyId = union(...PROPERTY_IDS.map(key => literal(key))) as Schema<PropertyId>;
const collectionProperties = object({
  visibility: optional(propertyOverrides),
  // The order the properties are shown in (intent only; the registry's order when absent).
  order: optional(arrayOf(propertyId, PROPERTY_IDS.length)),
}) as Schema<PropertySettings>;
const collectionLayout = union(...COLLECTION_LAYOUTS.map(layout => literal(layout))) as Schema<CollectionLayout>;
/** Where a saved collection view lives: a folder area, or `unsorted` for the Inbox page (the notes with no folder). It is not a
 * folder area: no folder is ever stored in it, so it has its own saved view and never shares the Folders header's order. */
const viewArea = union(literal('notes'), literal('assets'), literal('templates'), literal('unsorted'));
export type CollectionViewArea = FolderArea | 'unsorted';
/** The actual note collection is not always its folder area: unfiled notes
 * belong to Inbox, while root Templates may contain template pages. Daily
 * Notes have no collection membership. */
export function pageCollectionArea(role: PageRole | undefined, parentFolderId: string | null): CollectionViewArea | undefined {
  if (role === 'daily-note') return undefined;
  return role === 'template' ? 'templates' : parentFolderId === null ? 'unsorted' : 'notes';
}
/** One membership rule for accepted order, positional moves and UI collection projections. */
export function isActiveCollectionPage(page: Pick<PageMetadata, 'role' | 'parentFolderId' | 'status'>,
  area: CollectionViewArea, parentFolderId: string | null): boolean {
  const parent = page.parentFolderId ?? null;
  return page.status !== 'trashed' && parent === parentFolderId && pageCollectionArea(page.role, parent) === area;
}

const collectionFields = {
  spaceId: id, area: viewArea, parentFolderId: union(id, literalNull()),
  sort: collectionSort, manualOrder: arrayOf(resourceRef, 10000), revision: nonnegative,
  properties: optional(collectionProperties),
  layout: optional(collectionLayout),
};
export const parseCollectionView = object(collectionFields).parse;
export const parseCollectionViewUpdate = object({ ...collectionFields, operationId: id }).parse;
export const parseCollectionViews = object({ views: arrayOf(object(collectionFields)) }).parse;
export type CollectionView = ReturnType<typeof parseCollectionView>;
export type CollectionViews = ReturnType<typeof parseCollectionViews>;
export type CollectionViewUpdate = ReturnType<typeof parseCollectionViewUpdate>;
export type CollectionSort = CollectionView['sort'];

const folderPosition = object({ anchorFolderId: id, edge: union(literal('before'), literal('after')), expectedViewRevision: nonnegative });
export const parseFolderPosition = folderPosition.parse;
export type FolderPosition = ReturnType<typeof parseFolderPosition>;

export const catalogue = {
  'recurrence.next': object({ apiVersion: literal(1), method: literal('recurrence.next'), ...recurrenceFields }),
  // Apply a template in the chosen destination area (ordinary note by default, or an explicit template role).
  // Null is the top level of that area; retain the template title instead of adding Copy of.
  'page.duplicate': object({ ...base, method: literal('page.duplicate'), operationId: id,
    pageId: id, expectedHead: head, expectedRevision: sequence,
    fromTemplate: optional(object({ parentFolderId: union(id, literalNull()), role: optional(union(literal('note'), literal('template'))) })) }),
  'folder.duplicate': object({ ...base, method: literal('folder.duplicate'), operationId: id,
    folderId: id, expectedRevision: sequence }),
  'page.trash': object({...base,method:literal('page.trash'),operationId:id,pageId:id,expectedRevision:sequence}),
  'page.restore': object({...base,method:literal('page.restore'),operationId:id,pageId:id,expectedRevision:sequence}),
  'page.move': object({...base,method:literal('page.move'),operationId:id,pageId:id,expectedRevision:sequence,expectedHead:head,destinationSpaceId:id,parentFolderId:union(id,literalNull())}),
  'page.delete': object({...base,method:literal('page.delete'),operationId:id,pageId:id,expectedRevision:sequence,expectedHead:head,confirm:literal(true)}),
  'page.metadata.list': object({ ...base, method: literal('page.metadata.list') }),
  'page.metadata.update': object({ ...base, method: literal('page.metadata.update'), operationId: id,
    pageId: id, expectedRevision: sequence, patch: pageMetadataPatch }),
  'page.icon.read': object({ ...base, method: literal('page.icon.read'), pageId: id, hash: head, payload: mediaPayloadOption }),
  'resource.metadata.list': object({ ...base, method: literal('resource.metadata.list') }),
  'resource.opened': object({ ...base, method: literal('resource.opened'), operationId: id, resourceType, resourceId: id }),
  'collection.view.list': object({ ...base, method: literal('collection.view.list'), area: viewArea }),
  'collection.view.update': object({ ...base, method: literal('collection.view.update'), area: viewArea,
    parentFolderId: union(id, literalNull()), sort: optional(collectionSort), manualOrder: optional(arrayOf(resourceRef, 10000)),
    // Omitted keeps the saved choices; null clears them; an object replaces them (`visibility` by property id, and `order`).
    properties: optional(union(collectionProperties, literalNull())),
    // Partial intent: change only named visibility choices and an explicitly supplied order.
    // Cannot accompany a full replacement. The existing receipt stores this intent as sent.
    propertiesPatch: optional(collectionProperties),
    // Omitted keeps the saved layout; null returns to the collection's default.
    layout: optional(union(collectionLayout, literalNull())),
    expectedRevision: nonnegative, operationId: id }),
  'folder.list': object({ ...base, method: literal('folder.list'), area: folderArea,
    parentFolderId: optional(union(id, literalNull())), status: optional(union(folderStatus, literal('all'))) }),
  'folder.create': object({ ...base, method: literal('folder.create'), operationId: id,
    ...folderMetadata, icon: optional(avatarInput) }),
  'folder.rename': object({ ...base, method: literal('folder.rename'), operationId: id,
    folderId: id, expectedRevision: sequence, name: folderName }),
  'folder.update': object({ ...base, method: literal('folder.update'), operationId: id,
    folderId: id, expectedRevision: sequence, patch: folderUpdatePatch }),
  'folder.move': object({ ...base, method: literal('folder.move'), operationId: id,
    folderId: id, expectedRevision: sequence, destinationSpaceId: id, parentFolderId: union(id, literalNull()),
    position: optional(folderPosition) }),
  'folder.trash': object({ ...base, method: literal('folder.trash'), folderId: id, expectedRevision: sequence, operationId: id }),
  'folder.restore': object({ ...base, method: literal('folder.restore'), folderId: id, expectedRevision: sequence, operationId: id }),
  'folder.delete': object({ ...base, method: literal('folder.delete'), folderId: id, expectedRevision: sequence, operationId: id, confirmationName: folderName }),
  'folder.icon.read': object({ ...base, method: literal('folder.icon.read'), folderId: id, hash: head, payload: mediaPayloadOption }),
  'folder.cover.read': object({ ...base, method: literal('folder.cover.read'), folderId: id, hash: head, payload: mediaPayloadOption }),
  'space.list': object({ apiVersion: literal(1), method: literal('space.list') }),
  'space.create': object({
    apiVersion: literal(1),
    method: literal('space.create'),
    operationId: id,
    name: spaceName,
    avatar: optional(avatarInput),
  }),
  'space.rename': object({ ...base, method: literal('space.rename'), operationId: id, name: spaceName }),
  'space.delete': object({ ...base, method: literal('space.delete'), operationId: id, confirmationName: spaceName }),
  'space.update': object({
    ...base, method: literal('space.update'), operationId: id,
    patch: object({ avatar: union(avatarInput, literalNull()) }),
  }),
  'space.avatar.read': object({ ...base, method: literal('space.avatar.read'), hash: head, payload: mediaPayloadOption }),
  'task.list': object({ ...base, method: literal('task.list'), filter: optional(taskFilter), completed: optional(boolean),
    now: optional(utcTimestamp), timeZone: optional(timeZone), afterId: optional(id),
    limit: optional(scalar<number>({ type: 'integer', minimum: 1, maximum: 100 }, value => Number.isSafeInteger(value) && Number(value) >= 1 && Number(value) <= 100)) }),
  'task.update': object({
    ...base,
    method: literal('task.update'),
    operationId: id,
    pageId: id,
    expectedHead: head,
    completed: optional(boolean),
    due: optional(union(dateValue, literalNull())),
    repeat: optional(union(recurrenceRule, literalNull())),
    priority: optional(union(taskPriority, literalNull())),
    convert: optional(literal('page')),
    restoreFrom: optional(head),
  }),
  'task.move': object({ ...base, method: literal('task.move'), operationId: id, pageId: id, expectedHead: head,
    fromNote: union(literalNull(), object({ noteId: id, expectedHead: head })),
    destinationSpaceId: id,
    inNote: union(literalNull(), object({ noteId: id, expectedHead: head, blockId: id })),
  }),
  'page.list': object({
    ...base,
    method: literal('page.list'),
    afterId: optional(id),
    limit: optional(
      scalar<number>(
        { type: 'integer', minimum: 1, maximum: 100 },
        (x) =>
          Number.isSafeInteger(x) && (x as number) >= 1 && (x as number) <= 100
      )
    ),
  }),
  'media.prepare': object({
    ...base,
    pageId: id,
    method: literal('media.prepare'),
    operationId: id,
    mime: imageMime,
    payload: mediaBinary,
  }),
  'media.import': object({
    ...base,
    pageId: id,
    method: literal('media.import'),
    operationId: id,
    expectedHead: head,
    attachmentId: id,
    name: assetName,
    role,
    mime,
    payload: mediaBinary,
  }),
  'media.replace': object({
    ...base,
    pageId: id,
    method: literal('media.replace'),
    operationId: id,
    expectedHead: head,
    attachmentId: id,
    name: assetName,
    mime,
    payload: mediaBinary,
  }),
  'media.remove': object({
    ...base,
    pageId: id,
    method: literal('media.remove'),
    operationId: id,
    expectedHead: head,
    attachmentId: id,
  }),
  'media.list': object({
    ...base,
    pageId: id,
    method: literal('media.list'),
    atSequence: optional(sequence),
  }),
  'media.read': object({
    ...base,
    pageId: id,
    method: literal('media.read'),
    attachmentId: id,
    atSequence: optional(sequence),
    payload: mediaPayloadOption,
  }),
  'editor.open': object({ ...editorBase, method: literal('editor.open') }),
  'editor.apply': editorApply,
  'editor.protect': object({
    ...editorBase,
    method: literal('editor.protect'),
    operationId: id,
    grant: id,
    baseHead: head,
    update: binary,
    generation: sequence,
    pending: optional(editorApply),
  }),
  'editor.recovery': object({
    ...editorBase,
    method: literal('editor.recovery'),
  }),
  'page.create': object({
    ...base,
    method: literal('page.create'),
    operationId: id,
    pageId: id,
    kind: union(literal('note'), literal('task')),
    due: optional(dateValue),
    repeat: optional(recurrenceRule),
    inNote: optional(object({ noteId: id, expectedHead: head, blockId: id })),
    parentFolderId: optional(union(id,literalNull())),
    role: optional(pageRole),
    day: optional(dailyDay),
    content: optional(content),
    properties: optional(properties),
  }),
  'page.read': object({
    ...base,
    method: literal('page.read'),
    pageId: id,
    atSequence: optional(sequence),
    atHead: optional(head),
  }),
  'page.update': object({
    ...base,
    method: literal('page.update'),
    operationId: id,
    pageId: id,
    expectedHead: text(64, '^[a-f0-9]{64}$'),
    patch,
    metadata: optional(object({ expectedRevision: sequence, patch: pageMetadataPatch })),
  }),
} as const;
export type Command = Infer<(typeof catalogue)[keyof typeof catalogue]>;
export type ProfileCommand = Extract<Command, { method: `space.${string}` | `folder.${string}` | `resource.${string}` | `collection.${string}` | `page.metadata.${string}` | 'page.icon.read' | 'page.trash' | 'page.restore' | 'page.move' | 'page.delete' | 'page.duplicate' | 'task.move' | 'recurrence.next' }>;
export type SpaceCommand = Extract<Exclude<Command, ProfileCommand>, { spaceId: string }>;
export function isProfileCommand(command: Command): command is ProfileCommand {
  return ['recurrence.next','page.trash','page.restore','page.move','page.delete','page.duplicate','task.move'].includes(command.method) || /^(space|folder|resource|collection|page\.metadata|page\.icon)\./.test(command.method);
}
export type Mutation = Extract<SpaceCommand, { operationId: string }>;
export type TaskListCommand = Extract<Command, { method: 'task.list' }>;
export type EditorApply = Extract<Command, { method: 'editor.apply' }>;
export type EditorProtect = Extract<Command, { method: 'editor.protect' }>;
export type PageCreateCommand = Extract<Command, { method: 'page.create' }>;
export type PageContent = { content: Infer<typeof content>; properties: Infer<typeof properties> };
/** Omission of both content and properties is ordinary creation, not a request for explicit blank content. */
export function usesFolderDefault(command: PageCreateCommand): boolean {
  return command.kind === 'note' && (command.role ?? 'note') === 'note' &&
    command.day === undefined && !!command.parentFolderId &&
    command.content === undefined && command.properties === undefined;
}
export type PageKind = Extract<Command, { method: 'page.create' }>['kind'];
export type PageSnapshot = PageContent & {
  title: string;
  task?: TaskState;
  cover?: PageCover;
  pageId: string;
  kind: PageKind;
  head: string;
  sequence: number;
};
export type PageSummary = Pick<
  PageSnapshot,
  'pageId' | 'kind' | 'title' | 'head' | 'sequence'
> & { pageEnabled?: boolean; cover?: PageCover };
export type PageList = { pages: PageSummary[]; next?: string };
export function parsePageList(
  value: unknown,
  limit = 50,
  afterId = ''
): PageList {
  const x = value as PageList;
  if (
    !x ||
    typeof x !== 'object' ||
    Object.keys(x).some((k) => !['pages', 'next'].includes(k)) ||
    !Array.isArray(x.pages) ||
    x.pages.length > limit
  )
    return bad();
  let previous = afterId;
  for (const page of x.pages) {
    object({
      pageId: id,
      kind: union(literal('note'), literal('task')),
      title: text(10000),
      head,
      sequence,
      pageEnabled: optional(boolean),
      cover: optional(pageCover),
    }).parse(page);
    if (page.kind !== 'task' && page.pageEnabled !== undefined) return bad();
    if (page.pageId <= previous) return bad();
    previous = page.pageId;
  }
  if (x.next !== undefined && (x.pages.length !== limit || x.next !== previous))
    return bad();
  return x;
}
export type EditorCheckout = {
  pageId: string;
  kind: PageKind;
  head: string;
  sequence: number;
  contextId: string;
  grant: string;
  epoch: string;
  payload: string;
  generationFloor: number;
};
export type ProtectedDraft = {
  pageId: string;
  kind: PageKind;
  head: string;
  sequence: number;
  contextId: string;
  generation: number;
  baseHead: string;
  payload: string;
  pending?: EditorApply;
};
export type MediaSnapshot = {
  pageId: string;
  head: string;
  sequence: number;
  assets: Record<string, AssetDescriptor>;
};
export type MediaFile = AssetDescriptor & {
  pageId: string;
  head: string;
  sequence: number;
  attachmentId: string;
  /** Absent only when the read requested `payload: false`. */
  payload?: string;
};
const duplicatedIdentity = object({ sourceId: id, resourceId: id });
export const parseResourceDuplication = object({
  spaceId: id, operationId: id, resourceType, sourceId: id, resourceId: id,
  folders: arrayOf(duplicatedIdentity), pages: arrayOf(duplicatedIdentity),
}).parse;
export type ResourceDuplication = ReturnType<typeof parseResourceDuplication>;
export type DuplicateCommand = Extract<Command, { method: 'page.duplicate' | 'folder.duplicate' }>;
export type TaskMoveCommand = Extract<Command, { method: 'task.move' }>;
export const parseTaskMove = object({ spaceId: id, destinationSpaceId: id, operationId: id, pageId: id, head,
  task: taskState, changes: arrayOf(object({ spaceId: id, pageId: id, head, sequence }), 3) }).parse;
export type TaskMove = ReturnType<typeof parseTaskMove>;
/** A media read with `payload: false` authorizes the same reference and returns its metadata only. */
export type ResultFor<C extends Command> = C extends { payload: false }
  ? Omit<FullResultFor<C>, 'payload'> : FullResultFor<C>;
type FullResultFor<C extends Command> = C extends { method: 'task.list' } ? TaskList
  : C extends { method: 'recurrence.next' } ? RecurrenceResult
  : C extends TaskMoveCommand ? TaskMove
  : C extends { method: 'page.metadata.list' } ? PageMetadataList
  : C extends DuplicateCommand ? ResourceDuplication
  : C extends { method: 'page.metadata.update' | 'page.trash' | 'page.restore' | 'page.move' } ? PageMetadataUpdate
  : C extends { method: 'page.delete' } ? PageDeletion
  : C extends { method: 'page.icon.read' } ? PageIconFile
  : C extends { method: 'resource.metadata.list' } ? ResourceMetadataList
  : C extends { method: 'resource.opened' } ? ResourceOpened
  : C extends { method: 'collection.view.list' } ? CollectionViews
  : C extends { method: 'collection.view.update' } ? CollectionViewUpdate
  : FolderResultFor<C>;
type FolderResultFor<C extends Command> = C extends { method: 'folder.delete' } ? FolderDeletion : C extends { method: 'folder.list' }
  ? FolderList
  : C extends { method: 'folder.create' | 'folder.rename' | 'folder.update' | 'folder.move' | 'folder.trash' | 'folder.restore' }
    ? FolderCreation
    : C extends { method: 'folder.icon.read' }
      ? FolderIconFile
      : C extends { method: 'folder.cover.read' }
        ? FolderCoverFile
        : SpaceResultFor<C>;
type SpaceResultFor<C extends Command> = C extends { method: 'space.list' }
  ? SpaceList
  : C extends { method: 'space.create' | 'space.update' | 'space.rename' }
    ? SpaceCreation
    : C extends { method: 'space.delete' }
      ? SpaceDeletion
    : C extends { method: 'space.avatar.read' }
      ? SpaceAvatarFile
      : PageResultFor<C>;
type PageResultFor<C extends Command> = C extends { method: 'page.list' }
  ? PageList
  : C extends { method: 'media.list' }
    ? MediaSnapshot
    : C extends { method: 'media.read' }
      ? MediaFile
      : C extends { method: 'page.read' }
        ? PageSnapshot
        : C extends { method: 'editor.open' }
          ? EditorCheckout
          : C extends { method: 'editor.recovery' }
            ? ProtectedDraft
            : Receipt;
export type Receipt = {
  metadata?: PageMetadata;
  preparedAsset?: string;
  protection?: { contextId: string; generation: number; baseHead: string };
  changedHeads: Record<string, string>;
  operationId: string;
  pageId: string;
  head: string;
  sequence: number;
};
export type Reply<
  T =
    | PageList
    | TaskList
    | PageSnapshot
    | Receipt
    | EditorCheckout
    | ProtectedDraft
    | MediaSnapshot
    | MediaFile
    | SpaceList
    | SpaceCreation
    | SpaceAvatarFile
    | SpaceDeletion,
> =
  | { ok: true; value: T }
  | { ok: false; error: { code: string; operationId?: string } };
export function parseCommand(value: unknown): Command {
  const x = value as Record<string, unknown>;
  if (!x || typeof x.method !== 'string' || !Object.hasOwn(catalogue, x.method))
    return bad();
  return catalogue[x.method as keyof typeof catalogue].parse(value);
}
export const commandSchema = {
  type: 'object',
  oneOf: Object.values(catalogue).map((s) => s.json),
};
export function stable(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  return (
    '{' +
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => JSON.stringify(k) + ':' + stable(v))
      .join(',') +
    '}'
  );
}

/** Binary codec shared by transport/engine adapters; no Buffer or OS import. */
export function toBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  for (let at = 0; at < bytes.length; at += 32768)
    chunks.push(String.fromCharCode(...bytes.subarray(at, at + 32768)));
  return btoa(chunks.join(''));
}
export function fromBase64(value: string): Uint8Array {
  mediaBinary.parse(value);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  if ((value.endsWith('==') &&
      (alphabet.indexOf(value.at(-3)!) & 15) !== 0) ||
      (!value.endsWith('==') && value.endsWith('=') &&
      (alphabet.indexOf(value.at(-2)!) & 3) !== 0))
    throw new Fault('INVALID_BINARY');
  const decoded = atob(value), bytes = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
  return bytes;
}
