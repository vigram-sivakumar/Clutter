import { taskMatchesQuery } from './task-query.ts';
import { taskDueStatus } from './task-dates.ts';
import { applyPropertyPatch, normalizePropertySettings } from './collection-properties.ts';
import { parsePageMetadata, parsePageDeletion, parsePageIconFile, parsePageMetadataList, parsePageMetadataUpdate, parseFolderDeletion, parseResourceMetadataList, parseResourceOpened, parseCollectionViews, parseCollectionViewUpdate } from './contracts.ts';
import { plainTitle } from './page-fields.ts';
import { sha256 } from './root-envelope.ts';
import {
  parseCommand,
  parseRecurrenceResult,
  parseResourceDuplication,
  parseTaskMove,
  parsePageList,
  parseTaskList,
  fromBase64,
  parseAssetLinks,
  parseAssetMeta,
  parseTaskState,
  parsePageCover,
  parseSpaceCreation,
  parseSpaceList,
  parseFolderList,
  parseFolderCreation,
  parseFolderIconFile,
  parseFolderCoverFile,
  parseSpaceAvatarFile,
  parseSpaceDeletion,
  stable,
} from './contracts.ts';
import type {
  Command,
  PageSnapshot,
  Receipt,
  Reply,
  ResultFor,
  EditorCheckout,
  ProtectedDraft,
  MediaSnapshot,
  MediaFile,
} from './contracts.ts';
export type Transport = (command: Command) => Promise<unknown>;
/** A metadata-only read carries no payload; a full read carries exactly the declared bytes. */
async function matchesPayload(
  command: { payload?: false },
  file: { payload?: string; bytes: number; hash: string }
): Promise<boolean> {
  if (command.payload === false) return file.payload === undefined;
  if (file.payload === undefined) return false;
  const bytes = fromBase64(file.payload);
  return bytes.length === file.bytes && (await sha256(bytes)) === file.hash;
}
export class CoreClient {
  private readonly transport: Transport;
  readonly subscribe: (
    listener: (hint: { pageIds: string[]; sequence: number }) => void
  ) => () => void;
  constructor(transport: Transport, subscribe?: CoreClient['subscribe']) {
    this.subscribe = subscribe ?? (() => () => {});
    this.transport = transport;
  }
  async execute<C extends Command>(input: C): Promise<Reply<ResultFor<C>>> {
    const c = parseCommand(input);
    try {
      const r = (await this.transport(c)) as Reply;
      if (
        !r ||
        typeof r.ok !== 'boolean' ||
        (r.ok ? !r.value : typeof r.error?.code !== 'string')
      )
        throw Error('INVALID_REPLY');
      if (r.ok) {
        const v = r.value;
        if (c.method === 'recurrence.next') {
          const { next } = parseRecurrenceResult(v);
          if (next && (next.type !== c.anchor.type ||
              (next.type === 'date' ? next.date <= c.after : next.at <= c.after ||
                (c.anchor.type === 'time' && next.timeZone !== c.anchor.timeZone)))) throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'task.move') {
          const saved = parseTaskMove(v);
          const same = c.spaceId === c.destinationSpaceId && (c.fromNote?.noteId ?? null) === (c.inNote?.noteId ?? null);
          const expected = new Set([c.destinationSpaceId + ':' + c.pageId]);
          if (!same && c.fromNote) expected.add(c.spaceId + ':' + c.fromNote.noteId);
          if (!same && c.inNote) expected.add(c.destinationSpaceId + ':' + c.inNote.noteId);
          if (saved.spaceId !== c.spaceId || saved.destinationSpaceId !== c.destinationSpaceId ||
              saved.operationId !== c.operationId || saved.pageId !== c.pageId || !saved.task.active ||
              saved.task.noteId !== (c.inNote?.noteId ?? null) ||
              (!same && c.inNote && saved.task.blockId !== c.inNote.blockId) ||
              saved.changes.length !== expected.size || saved.changes.some(change => !expected.has(change.spaceId + ':' + change.pageId)) ||
              !saved.changes.some(change => change.spaceId === c.destinationSpaceId && change.pageId === c.pageId && change.head === saved.head) ||
              new Set(saved.changes.map(change => change.spaceId + ':' + change.pageId)).size !== saved.changes.length ||
              saved.changes.some(change => change.spaceId !== c.spaceId && change.spaceId !== c.destinationSpaceId)) throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'page.duplicate' || c.method === 'folder.duplicate') {
          const saved = parseResourceDuplication(v);
          const sourceId = c.method === 'page.duplicate' ? c.pageId : c.folderId;
          const kind = c.method === 'page.duplicate' ? 'page' : 'folder';
          const mappings = kind === 'page' ? saved.pages : saved.folders;
          if (saved.spaceId !== c.spaceId || saved.operationId !== c.operationId ||
              saved.sourceId !== sourceId || saved.resourceType !== kind || saved.resourceId === sourceId ||
              !mappings.some(item => item.sourceId === sourceId && item.resourceId === saved.resourceId)) throw Error('INVALID_REPLY');
          for (const items of [saved.folders, saved.pages])
            if (new Set(items.map(item => item.sourceId)).size !== items.length ||
                new Set(items.map(item => item.resourceId)).size !== items.length ||
                items.some(item => items.some(source => item.resourceId === source.sourceId))) throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'page.metadata.list') {
          const { metadata } = parsePageMetadataList(v);
          if (metadata.some(item => item.spaceId !== c.spaceId) ||
              new Set(metadata.map(item => item.pageId)).size !== metadata.length) throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if(c.method==='page.delete') {
          const saved=parsePageDeletion(v);
          if(saved.spaceId!==c.spaceId || saved.pageId!==c.pageId || saved.operationId!==c.operationId || !saved.pageIds.includes(c.pageId))throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if(c.method==='page.trash' || c.method==='page.restore' || c.method==='page.move') {
          const saved=parsePageMetadataUpdate(v),destination=c.method==='page.move'?c.destinationSpaceId:c.spaceId;
          if(saved.spaceId!==destination || saved.pageId!==c.pageId || saved.operationId!==c.operationId ||
            (saved.revision!==c.expectedRevision+1 && !(c.method==='page.move' && saved.revision===c.expectedRevision)) ||
            (c.method==='page.trash' && (!saved.trashedAt || saved.status!=='trashed')) || (c.method==='page.restore' && saved.trashedAt))throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'page.metadata.update') {
          const saved = parsePageMetadataUpdate(v);
          if (saved.spaceId !== c.spaceId || saved.pageId !== c.pageId ||
              saved.operationId !== c.operationId || saved.revision !== c.expectedRevision + 1 ||
              (c.patch.description !== undefined && saved.description !== (c.patch.description?.trim() || null)) ||
              (c.patch.favorite !== undefined && saved.favorite !== c.patch.favorite)) throw Error('INVALID_REPLY');
          if (c.patch.icon !== undefined) {
            const icon = c.patch.icon;
            const expected = icon && 'payload' in icon
              ? { type: 'image', hash: await sha256(fromBase64(icon.payload)), mime: icon.mime, bytes: fromBase64(icon.payload).length }
              : icon;
            if (stable(saved.icon) !== stable(expected)) throw Error('INVALID_REPLY');
          }
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'page.icon.read') {
          const file = parsePageIconFile(v);
          if (file.spaceId !== c.spaceId || file.pageId !== c.pageId || file.hash !== c.hash ||
              !await matchesPayload(c, file)) throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'resource.metadata.list') {
          const { resources } = parseResourceMetadataList(v);
          if (resources.some(item => item.spaceId !== c.spaceId) ||
              new Set(resources.map(item => item.resourceType + ':' + item.resourceId)).size !== resources.length)
            throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'resource.opened') {
          const result = parseResourceOpened(v);
          if (result.spaceId !== c.spaceId || result.resourceId !== c.resourceId ||
              result.resourceType !== c.resourceType || result.operationId !== c.operationId) throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'collection.view.list') {
          const { views } = parseCollectionViews(v);
          if (views.some(view => view.spaceId !== c.spaceId || view.area !== c.area || view.revision < 1) ||
              new Set(views.map(view => view.parentFolderId)).size !== views.length) throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'collection.view.update') {
          const view = parseCollectionViewUpdate(v);
          // Historical exact receipts retain their accepted shape; compare the canonical effective settings.
          if (view.spaceId !== c.spaceId || view.area !== c.area || view.parentFolderId !== c.parentFolderId ||
              view.operationId !== c.operationId || view.revision !== c.expectedRevision + 1 ||
              (c.sort && stable(view.sort) !== stable(c.sort)) || (c.manualOrder && stable(view.manualOrder) !== stable(c.manualOrder)) ||
              (c.properties !== undefined && stable(normalizePropertySettings(view.properties) ?? null) !== stable(normalizePropertySettings(c.properties ?? undefined) ?? null)) ||
              // The accepted view must satisfy the explicit patch; applying it again changes nothing.
              (c.propertiesPatch && stable(applyPropertyPatch(view.properties, c.propertiesPatch) ?? null) !== stable(normalizePropertySettings(view.properties) ?? null)) ||
              (c.layout !== undefined && (view.layout ?? null) !== c.layout))
            throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'space.list') {
          parseSpaceList(v);
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'space.delete') {
          const deleted = parseSpaceDeletion(v);
          if (deleted.spaceId !== c.spaceId || deleted.operationId !== c.operationId)
            throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'space.rename') {
          const saved = parseSpaceCreation(v);
          if (saved.operationId !== c.operationId || saved.spaceId !== c.spaceId ||
              (c.method === 'space.rename' && saved.displayName !== c.name.trim()))
            throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'space.create' || c.method === 'space.update') {
          const saved = parseSpaceCreation(v);
          if (saved.operationId !== c.operationId ||
              (c.method === 'space.create' && saved.displayName !== c.name.trim()) ||
              (c.method === 'space.update' && saved.spaceId !== c.spaceId))
            throw Error('INVALID_REPLY');
          const avatar = c.method === 'space.create' ? c.avatar : c.patch.avatar;
          const expected = avatar ?? undefined;
          if (avatar && 'payload' in avatar) {
            const bytes = fromBase64(avatar.payload);
            const asset = { type: 'image', hash: await sha256(bytes), mime: avatar.mime, bytes: bytes.length };
            if (stable(asset) !== stable(saved.avatar)) throw Error('INVALID_REPLY');
          } else if (stable(expected) !== stable(saved.avatar)) throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'space.avatar.read') {
          const file = parseSpaceAvatarFile(v);
          if (file.spaceId !== c.spaceId || file.hash !== c.hash || !await matchesPayload(c, file))
            throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'folder.delete') {
          const result = parseFolderDeletion(v);
          if (result.spaceId !== c.spaceId || result.folderId !== c.folderId || result.operationId !== c.operationId) throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'folder.trash' || c.method === 'folder.restore') {
          const folder = parseFolderCreation(v);
          if (folder.folderId !== c.folderId || folder.spaceId !== c.spaceId || folder.operationId !== c.operationId || folder.revision !== c.expectedRevision + 1 ||
              (c.method === 'folder.trash' && (folder.status !== 'trashed' || !folder.trashedAt)) ||
              (c.method === 'folder.restore' && folder.trashedAt !== undefined)) throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'folder.list') {
          const { folders } = parseFolderList(v);
          if (new Set(folders.map(folder => folder.folderId)).size !== folders.length ||
              folders.some(folder => folder.spaceId !== c.spaceId || folder.area !== c.area ||
                ((c.status ?? 'active') !== 'all' && (folder.status ?? 'active') !== (c.status ?? 'active')) ||
                (c.parentFolderId !== undefined && folder.parentFolderId !== c.parentFolderId)))
            throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'folder.create') {
          const folder = parseFolderCreation(v);
          const icon = c.icon && 'payload' in c.icon
            ? { type: 'image', hash: await sha256(fromBase64(c.icon.payload)), mime: c.icon.mime, bytes: fromBase64(c.icon.payload).length }
            : c.icon;
          if (folder.spaceId !== c.spaceId || folder.area !== c.area || folder.parentFolderId !== c.parentFolderId ||
              folder.name !== c.name.trim() || folder.operationId !== c.operationId ||
              folder.description !== (c.description?.trim() || undefined) || stable(folder.icon) !== stable(icon))
            throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'folder.move') {
          const folder = parseFolderCreation(v);
          if (folder.folderId !== c.folderId || folder.spaceId !== c.destinationSpaceId ||
              folder.parentFolderId !== c.parentFolderId || folder.operationId !== c.operationId ||
              (folder.revision !== c.expectedRevision + 1 &&
                !(c.spaceId === c.destinationSpaceId && folder.revision === c.expectedRevision)))
            throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'folder.rename' || c.method === 'folder.update') {
          const folder = parseFolderCreation(v);
          if (folder.folderId !== c.folderId || folder.spaceId !== c.spaceId ||
              folder.operationId !== c.operationId || folder.revision !== c.expectedRevision + 1)
            throw Error('INVALID_REPLY');
          if (c.method === 'folder.rename' && folder.name !== c.name.trim()) throw Error('INVALID_REPLY');
          if (c.method === 'folder.update' && c.patch.name !== undefined && folder.name !== c.patch.name.trim())
            throw Error('INVALID_REPLY');
          if (c.method === 'folder.update' && c.patch.description !== undefined &&
              folder.description !== (c.patch.description?.trim() || undefined)) throw Error('INVALID_REPLY');
          if (c.method === 'folder.update' && c.patch.favorite !== undefined &&
              folder.favorite !== c.patch.favorite) throw Error('INVALID_REPLY');
          if (c.method === 'folder.update' && c.patch.icon !== undefined) {
            const icon = c.patch.icon;
            const expected = icon && 'payload' in icon
              ? { type: 'image', hash: await sha256(fromBase64(icon.payload)), mime: icon.mime, bytes: fromBase64(icon.payload).length }
              : icon ?? undefined;
            if (stable(folder.icon) !== stable(expected)) throw Error('INVALID_REPLY');
          }
          if (c.method === 'folder.update' && c.patch.cover !== undefined) {
            const cover = c.patch.cover;
            // An upload becomes a stored asset; a link or Unsplash photo is kept exactly as given.
            if (cover === null) { if (folder.cover !== undefined) throw Error('INVALID_REPLY'); }
            else if (cover.provider === 'upload') {
              const bytes = fromBase64(cover.payload);
              const stored = folder.cover;
              if (stored?.provider !== 'asset' || stored.hash !== await sha256(bytes) || stored.mime !== cover.mime ||
                  stored.bytes !== bytes.length) throw Error('INVALID_REPLY');
            } else if (stable(folder.cover) !== stable(cover)) throw Error('INVALID_REPLY');
          }
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'folder.cover.read') {
          const file = parseFolderCoverFile(v);
          if (file.spaceId !== c.spaceId || file.folderId !== c.folderId || file.hash !== c.hash ||
              !await matchesPayload(c, file)) throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'folder.icon.read') {
          const file = parseFolderIconFile(v);
          if (file.spaceId !== c.spaceId || file.folderId !== c.folderId || file.hash !== c.hash ||
              !await matchesPayload(c, file)) throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'task.list') {
          const result = parseTaskList(v, c.limit ?? 50, c.afterId);
          if ((c.now !== undefined && result.context.now !== c.now) ||
              (c.timeZone !== undefined && result.context.timeZone !== c.timeZone) ||
              result.tasks.some(row => !taskMatchesQuery(row.task, c, result.context) ||
                stable(taskDueStatus(row.task, result.context)) !== stable({ dueToday: row.dueToday, overdue: row.overdue }))) throw Error('INVALID_REPLY');
          return r as Reply<ResultFor<C>>;
        }
        if (c.method === 'page.list') {
          parsePageList(v, c.limit ?? 50, c.afterId);
          return r as Reply<ResultFor<C>>;
        }
        if (!('pageId' in v)) throw Error('INVALID_REPLY');
        if (
          v.pageId !== c.pageId ||
          !/^[a-f0-9]{64}$/.test(v.head) ||
          !Number.isSafeInteger(v.sequence) ||
          v.sequence < 1
        )
          throw Error('INVALID_REPLY');
        if (c.method === 'page.update' && c.metadata) {
          const metadata = parsePageMetadata((v as Receipt).metadata);
          if (metadata.spaceId !== c.spaceId || metadata.pageId !== c.pageId ||
              metadata.revision !== c.metadata.expectedRevision + 1 ||
              (c.metadata.patch.description !== undefined && metadata.description !== (c.metadata.patch.description?.trim() || null)) ||
              (c.metadata.patch.favorite !== undefined && metadata.favorite !== c.metadata.patch.favorite)) throw Error('INVALID_REPLY');
          const icon = c.metadata.patch.icon;
          if (icon !== undefined) {
            const expected = icon && 'payload' in icon
              ? { type: 'image', hash: await sha256(fromBase64(icon.payload)), mime: icon.mime, bytes: fromBase64(icon.payload).length } : icon;
            if (stable(metadata.icon) !== stable(expected)) throw Error('INVALID_REPLY');
          }
        }
        if (c.method === 'media.list') {
          const m = v as MediaSnapshot;
          const links = Object.fromEntries(
            Object.entries(m.assets).map(([id, a]) => {
              parseAssetMeta({ mime: a.mime, bytes: a.bytes });
              return [id, { hash: a.hash, name: a.name, role: a.role }];
            })
          );
          parseAssetLinks(links);
          if (c.atSequence !== undefined && m.sequence > c.atSequence)
            throw Error('INVALID_REPLY');
        } else if (c.method === 'media.read') {
          const m = v as MediaFile;
          parseAssetLinks({
            [m.attachmentId]: { hash: m.hash, name: m.name, role: m.role },
          });
          parseAssetMeta({ mime: m.mime, bytes: m.bytes });
          if (
            m.attachmentId !== c.attachmentId ||
            !await matchesPayload(c, m) ||
            (c.atSequence !== undefined && m.sequence > c.atSequence)
          )
            throw Error('INVALID_REPLY');
        } else if (c.method === 'page.read') {
          if (
            !('kind' in v) ||
            (c.atSequence !== undefined && v.sequence > c.atSequence) ||
            (c.atHead !== undefined && v.head !== c.atHead)
          )
            throw Error('INVALID_REPLY');
          const page = v as PageSnapshot;
          if (page.cover !== undefined) parsePageCover(page.cover);
          if (page.kind === 'task') parseTaskState(page.task);
          else if (page.task !== undefined) throw Error('INVALID_REPLY');
          if (!page.content || !page.properties || page.title !== plainTitle(page.content.value))
            throw Error('INVALID_REPLY');
          parseCommand({
            apiVersion: 1,
            spaceId: c.spaceId,
            method: 'page.create',
            operationId: 'reply-validation',
            pageId: page.pageId,
            kind: page.kind,
            content: page.content,
            properties: page.properties,
          });
        } else if (
          c.method === 'editor.open' ||
          c.method === 'editor.recovery'
        ) {
          const e = v as EditorCheckout | ProtectedDraft;
          if (
            e.contextId !== c.contextId ||
            typeof e.payload !== 'string' ||
            !['note', 'task'].includes(e.kind)
          )
            throw Error('INVALID_REPLY');
          if ((await sha256(fromBase64(e.payload))) !== e.head)
            throw Error('INVALID_ROOT_DIGEST');
          if (
            c.method === 'editor.open' &&
            (!('grant' in e) ||
              !('epoch' in e) ||
              !/^[a-zA-Z0-9_-]{1,128}$/.test(e.grant) ||
              !/^[a-zA-Z0-9_-]{1,128}$/.test(e.epoch) ||
              !Number.isSafeInteger(e.generationFloor) ||
              e.generationFloor < 0)
          )
            throw Error('INVALID_REPLY');
          if (
            c.method === 'editor.recovery' &&
            (!('generation' in e) ||
              !Number.isSafeInteger(e.generation) ||
              e.generation < 1)
          )
            throw Error('INVALID_REPLY');
          if (c.method === 'editor.recovery' && 'pending' in e && e.pending)
            parseCommand(e.pending);
        } else if (
          !('operationId' in v) ||
          v.operationId !== c.operationId ||
          !v.changedHeads ||
          (c.method === 'editor.protect' &&
            (!v.protection ||
              v.protection.contextId !== c.contextId ||
              v.protection.generation !== c.generation ||
              v.protection.baseHead !== c.baseHead ||
              Object.keys(v.changedHeads).length !== 0)) ||
          (c.method === 'media.prepare' &&
            (Object.keys(v.changedHeads).length !== 0 ||
              v.preparedAsset !== await sha256(fromBase64(c.payload)))) ||
          (c.method !== 'editor.protect' && c.method !== 'media.prepare' &&
            v.changedHeads[c.pageId] !== v.head) ||
          Object.entries(v.changedHeads).some(
            ([k, h]) =>
              !/^[a-zA-Z0-9_-]{1,128}$/.test(k) || !/^[a-f0-9]{64}$/.test(h)
          )
        )
          throw Error('INVALID_REPLY');
      }
      return r as Reply<ResultFor<C>>;
    } catch {
      return {
        ok: false,
        error: {
          code: !('operationId' in c)
            ? 'TRANSPORT_UNAVAILABLE'
            : 'OUTCOME_UNKNOWN',
          ...('operationId' in c ? { operationId: c.operationId } : {}),
        },
      };
    }
  }
}
