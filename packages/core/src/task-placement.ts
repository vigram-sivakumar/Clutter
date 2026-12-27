import { Fault } from './contracts.ts';
import type { Json, TaskMoveCommand } from './contracts.ts';
import type { PageEngine, Root, Stored, ProfileSpaceStore, RootChange, TaskMovePlan } from './ports.ts';
import { hasSubstantiveBodyContent } from './page-content.ts';

export function taskSlots(content: Json): Map<string, string> {
  const { content: blocks } = content as { content: { type: string; attrs: { blockId: string; taskId?: string } }[] };
  const slots = new Map<string, string>();
  for (const { type, attrs } of blocks) {
    if (type !== 'task_block') continue;
    const taskId = attrs.taskId!;
    if (slots.has(taskId)) throw new Fault('DUPLICATE_TASK_PLACEMENT');
    slots.set(taskId, attrs.blockId);
  }
  return slots;
}

/** Creation and explicit movement append through the same canonical engine path. */
export function appendTaskBlock(engine: PageEngine, note: Root, taskId: string, blockId: string): Root {
  const fields = engine.project(note);
  const value = fields.content.value as { type: string; content: Json[] };
  if (taskSlots(fields.content.value).has(taskId)) throw new Fault('TASK_PLACEMENT_CONFLICT');
  return engine.update(note, { properties: fields.properties, content: { ...fields.content,
    value: { ...value, content: [...value.content, { type: 'task_block', attrs: {
      blockId, indent: 0, parentId: null, taskId,
    } }] } } });
}

export function planTaskMove(store: ProfileSpaceStore, engine: PageEngine, command: TaskMoveCommand): TaskMovePlan {
  if (!engine.withTaskState || !engine.removeBlock) throw new Fault('TASKS_UNAVAILABLE');
  const source = store.space(command.spaceId);
  store.space(command.destinationSpaceId);
  const task = source.load(command.pageId);
  if (!task) { source.assertPageCreationAvailable(command.pageId); throw new Fault('NOT_FOUND'); }
  if (task.kind !== 'task') throw new Fault('TASK_REQUIRED');
  const state = engine.project(task).task;
  if (!state?.active) throw new Fault('NOT_FOUND');
  if (task.head !== command.expectedHead) throw new Fault('CONFLICT');
  if (state.noteId !== (command.fromNote?.noteId ?? null)) throw new Fault('TASK_PLACEMENT_CONFLICT');
  source.assertWritablePages([task.pageId, ...(state.noteId ? [state.noteId] : [])]);
  const note = (spaceId: string, id: string, expectedHead: string): Stored => {
    const space = store.space(spaceId), root = space.load(id);
    if (!root) throw new Fault('NOT_FOUND');
    if (root.kind !== 'note') throw new Fault('NOTE_REQUIRED');
    space.assertWritablePages([id]);
    if (root.head !== expectedHead) throw new Fault('CONFLICT');
    return root;
  };
  const from = command.fromNote && note(command.spaceId, command.fromNote.noteId, command.fromNote.expectedHead);
  if (from && taskSlots(engine.project(from).content.value).get(task.pageId) !== state.blockId)
    throw new Fault('TASK_PLACEMENT_CONFLICT');
  const into = command.inNote && note(command.destinationSpaceId, command.inNote.noteId, command.inNote.expectedHead);
  const unchanged = command.spaceId === command.destinationSpaceId && state.noteId === (command.inNote?.noteId ?? null);
  const next = unchanged ? state : into ? { ...state, noteId: into.pageId, blockId: command.inNote!.blockId }
    : { ...state, noteId: null, blockId: null, active: true as const, pageEnabled: true as const };
  const groups = new Map<string, TaskMovePlan['groups'][number]>();
  const add = (spaceId: string, root: Root, expectedHead: string) => {
    const group = groups.get(spaceId) ?? { spaceId, pageId: root.pageId, changes: [] };
    const change: RootChange = { root, expectedHead, links: engine.assetLinks?.(root) ?? {},
      hasContent: () => hasSubstantiveBodyContent(engine.project(root).content.value) };
    group.changes.push(change); groups.set(spaceId, group);
  };
  if (!unchanged && from) add(command.spaceId, engine.removeBlock(from, state.blockId!), from.head);
  if (!unchanged && into) add(command.destinationSpaceId, appendTaskBlock(engine, into, task.pageId, command.inNote!.blockId), into.head);
  add(command.destinationSpaceId, unchanged ? task : engine.withTaskState(task, next), task.head);
  groups.get(command.destinationSpaceId)!.pageId = task.pageId;
  return { task, state: next, groups: [...groups.values()] };
}
