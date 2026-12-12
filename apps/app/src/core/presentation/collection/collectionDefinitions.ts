/**
 * What each KIND of collection is, declared as data: which of the global properties it
 * offers, which are on by default, which layouts it supports, its default grouping and sort, which
 * actions it supports, and the few named behaviors that genuinely differ. A
 * `CollectionDefinition` is POLICY — a selection from the one property registry
 * (`core/properties/collectionProperties.ts`), never another copy of it: no labels, no
 * types, no sorting, no rendering.
 *
 * `properties` is MEMBERSHIP ONLY. Its array order means nothing; every consumer takes
 * property order from the registry (`resolveCollectionView` filters the registry's own
 * order by this membership).
 *
 * Capabilities are declared here and BOUND elsewhere: `actions` says a Workspace can create
 * a note, `PageHost` supplies what "create a note" does there.
 */
import { isAssetEditedDateEnabled } from '@core/featureFlags';
import type { Folder } from '@core/vault/models/Folder';
import { DailyNotePath } from '@core/vault/ingest/DailyNotePath';
import type { MembershipSelector } from '@core/application/membership/MembershipSelector';
import type { FilteredView } from '@core/workspace/Workspace';
import type { PropertyId } from '@core/properties/collectionProperties';
import type { CollectionSort } from '@core/properties/collectionSort';
import type { CollectionGroupBy, CollectionGroupingField, CollectionLayout } from '@core/properties/collectionViewConfig';

import { getSystemLocationForFolder } from '../systemPresentation';

export type CollectionKind =
  | 'folder'
  | 'inbox'
  | 'templates'
  | 'archive'
  | 'daily-notes'
  | 'workspace'
  | 'favorites'
  | 'tag'
  | 'assets'
  | 'tasks';

/**
 * A named behavior a collection has that no other has. Declarative on purpose: the identifier
 * lives here, what it DOES (the folder ordering, hiding the notes) is implemented in
 * `collectionBehaviors.ts`. The Daily Notes root holds only years and a year only months —
 * made by the calendar, listed in calendar order, never with notes — while a month holds days.
 * `notes-only` is a collection that lists just its notes: no folders section.
 */
export type CollectionBehavior = 'daily-notes-root' | 'daily-notes-year' | 'notes-only';

/**
 * What a collection can create or offer — capability only; the handler is bound by the page.
 * `create` is the one generic "add an item to this collection" capability: what it DOES is the
 * domain's (a note collection makes a note, the assets collection opens the file picker and imports
 * what is chosen); generic collection components receive the handler and contextual label.
 */
export interface CollectionActions {
  readonly create?: true;
  readonly createFolder?: true;
  /**
   * "From template" in the Add menu, next to New note (and New folder where it can be created).
   * Declared only where a note can be created from the page: it is an alternative way to make one.
   */
  readonly fromTemplate?: true;
}

export interface CollectionDefinition {
  /** False for collections with fixed property controls, such as the list-only Tasks collection. */
  readonly configurableProperties?: boolean;
  readonly kind: CollectionKind;
  /** The global properties this collection offers — membership only, never an ordering. */
  readonly properties: readonly PropertyId[];
  /** Implemented properties temporarily withheld from the UI, without discarding saved intent. */
  readonly hiddenProperties?: readonly PropertyId[];
  /** The offered properties that are shown until the user says otherwise (a subset of `properties`). */
  readonly defaultVisible: readonly PropertyId[];
  /**
   * A layout's own default, where it differs from `defaultVisible` — the List starts as just the Title
   * rather than inheriting the Table's columns. Read with `defaultVisibleFor`; never persisted.
   */
  readonly defaultVisibleByLayout?: Partial<Record<CollectionLayout, readonly PropertyId[]>>;
  readonly layouts: readonly CollectionLayout[];
  readonly defaultLayout: CollectionLayout;
  /** The initial grouping for collections that support it; an explicit user choice always wins. */
  readonly defaultGroupBy?: CollectionGroupBy;
  readonly groupByOptions?: readonly CollectionGroupBy[];
  /** The grouping intent field, when a dataset needs its own grouping choice. */
  readonly groupByField?: CollectionGroupingField;
  readonly defaultSort: CollectionSort;
  readonly actions: CollectionActions;
  readonly behavior?: CollectionBehavior;
  /** The one line an empty collection shows: what will appear here, or how to make the first item. */
  readonly emptyMessage: string;
  /**
   * Properties a layout always shows and the user cannot hide. Omitted, `DEFAULT_REQUIRED`
   * applies. A layout with no entry requires nothing.
   */
  readonly required?: Partial<Record<CollectionLayout, readonly PropertyId[]>>;
}

/** The base rule: the name anchors a row, a table row and a card. */
export const DEFAULT_REQUIRED: Readonly<Record<CollectionLayout, readonly PropertyId[]>> = {
  list: ['name'],
  table: ['name'],
  card: ['name'],
};

const ALL_LAYOUTS: readonly CollectionLayout[] = ['list', 'table', 'card'];
const DEFAULT_SORT: CollectionSort = { property: 'name', direction: 'down' };

/** What every note-shaped collection offers. Created is offered but off by default (the date shown is the last edit). */
const NOTE_PROPERTIES: readonly PropertyId[] = ['name', 'description', 'cover', 'created', 'updated'];

const NOTE_COLLECTION = {
  properties: NOTE_PROPERTIES,
  // The Table; the List is just the Title and the Card Name, Cover and Last edited.
  defaultVisible: ['name', 'description', 'cover', 'updated'],
  defaultVisibleByLayout: { list: ['name'], card: ['name', 'cover', 'updated'] },
  layouts: ALL_LAYOUTS,
  defaultLayout: 'table',
  defaultSort: DEFAULT_SORT,
} as const satisfies Partial<CollectionDefinition>;

export const FOLDER_COLLECTION: CollectionDefinition = {
  ...NOTE_COLLECTION,
  kind: 'folder',
  emptyMessage: 'Create notes or folders to organize your notes',
  actions: { create: true, createFolder: true, fromTemplate: true },
};

/** The Inbox accepts notes, not folders. */
export const INBOX_COLLECTION: CollectionDefinition = {
  ...NOTE_COLLECTION,
  kind: 'inbox',
  emptyMessage: 'Notes that aren’t in any folder will appear here',
  actions: { create: true, fromTemplate: true },
  behavior: 'notes-only',
};

/**
 * The template source: templates and folders of templates are created in it (ADR-049, amended), and
 * "From template" is not offered from it. Also the collection of every folder beneath Templates.
 */
export const TEMPLATES_COLLECTION: CollectionDefinition = {
  ...NOTE_COLLECTION,
  kind: 'templates',
  emptyMessage: 'Create templates to start new notes faster',
  actions: { create: true, createFolder: true },
};

/**
 * One unified collection of everything archived — folders, notes and files, as rows of the generic
 * List or Table (there is no Card). It offers only Name, Type (Note, Folder, Image, PDF), Description (a note's; off
 * until turned on) and the date it was archived (Archived): when an item was created or last edited, or how big it is, is
 * not what the Archive is for. A file has no archive date recorded, so its cell for that is simply
 * empty. Type and Archived are ordinary properties: they can be toggled and sorted like any other.
 */
export const ARCHIVE_COLLECTION: CollectionDefinition = {
  kind: 'archive',
  emptyMessage: 'Archived items will appear here',
  properties: ['name', 'type', 'description', 'archived'],
  defaultVisible: ['name', 'archived'],
  defaultVisibleByLayout: { list: ['name'] },
  layouts: ['list', 'table'],
  defaultLayout: 'table',
  defaultSort: DEFAULT_SORT,
  actions: {},
  required: { list: ['name'], table: ['name'] },
};

/**
 * What an empty archived folder says: an archived folder is read-only, so the usual line (which
 * invites creating something) does not apply. Informational only — no action goes with it.
 */
export const ARCHIVED_FOLDER_EMPTY_MESSAGE = 'Folder is empty';

/** The calendar makes these pages' contents; nothing is created by hand at any level. */
const DAILY_NOTES_BASE = {
  ...NOTE_COLLECTION,
  kind: 'daily-notes',
  actions: {},
  emptyMessage: 'Your daily notes will appear here as you write them',
} as const;
export const DAILY_NOTES_ROOT_COLLECTION: CollectionDefinition = { ...DAILY_NOTES_BASE, behavior: 'daily-notes-root' };
export const DAILY_NOTES_YEAR_COLLECTION: CollectionDefinition = { ...DAILY_NOTES_BASE, behavior: 'daily-notes-year' };
export const DAILY_NOTES_MONTH_COLLECTION: CollectionDefinition = { ...DAILY_NOTES_BASE };

export const WORKSPACE_COLLECTION: CollectionDefinition = {
  ...NOTE_COLLECTION,
  kind: 'workspace',
  emptyMessage: 'Create a note or folder to get started',
  actions: { create: true, createFolder: true, fromTemplate: true },
};

/** A filter, not a container: nothing is created in it. */
export const FAVORITES_COLLECTION: CollectionDefinition = {
  ...NOTE_COLLECTION,
  kind: 'favorites',
  emptyMessage: 'Notes and folders you star will appear here',
  actions: {},
};

/**
 * The note properties plus Source — the note a matching-content entry's line lives in (the same registry property the
 * Task Collection offers). A note entry has no Source. On in the Table like the other columns; the List stays Title-only.
 */
const TAG_PROPERTIES: readonly PropertyId[] = [...NOTE_PROPERTIES, 'source'];

export const TAG_COLLECTION: CollectionDefinition = {
  ...NOTE_COLLECTION,
  properties: TAG_PROPERTIES,
  defaultVisible: TAG_PROPERTIES,
  defaultVisibleByLayout: { list: ['name'] },
  kind: 'tag',
  emptyMessage: 'Notes you tag will appear here',
  actions: { create: true },
};

/**
 * Assets open as cards showing media, name and file size; the Table also shows name and size, the List is the
 * Title. Other file facts are opt-in. The Asset card is the one layout where the name can be hidden — everywhere else
 * it is required.
 */
export const ASSETS_COLLECTION: CollectionDefinition = {
  kind: 'assets',
  emptyMessage: 'Upload images and PDFs or add them to your notes',
  properties: ['name', 'size', 'created', 'updated'],
  get hiddenProperties(): readonly PropertyId[] {
    return isAssetEditedDateEnabled() ? [] : ['updated'];
  },
  defaultVisible: ['name'],
  defaultVisibleByLayout: { table: ['name', 'size'], card: ['name', 'size'] },
  layouts: ALL_LAYOUTS,
  defaultLayout: 'card',
  defaultSort: DEFAULT_SORT,
  actions: { create: true, createFolder: true },
  required: { list: ['name'], table: ['name'], card: [] },
};

/**
 * The Task Collection uses the generic List for every dataset. Layout and Properties controls are
 * not offered; saved property choices are retained, and obsolete Table selections resolve to List.
 * The default List shows Name, Due date and Source, including while grouped, so the trailing date remains the direct edit control.
 */
export const TASKS_COLLECTION: CollectionDefinition = {
  kind: 'tasks',
  configurableProperties: false,
  emptyMessage: 'Tasks you create or add to notes will appear here',
  properties: ['name', 'dueDate', 'source'],
  defaultVisible: ['name', 'dueDate', 'source'],
  defaultVisibleByLayout: { list: ['name', 'dueDate', 'source'] },
  layouts: ['list'],
  defaultLayout: 'list',
  defaultGroupBy: 'dueDate',
  groupByOptions: ['none', 'dueDate'],
  defaultSort: DEFAULT_SORT,
  actions: { create: true },
  required: { list: ['name'] },
};

/** Completed shares the Task Collection's properties and sort, but has its own grouping intent. */
export const TASKS_COMPLETED_COLLECTION: CollectionDefinition = {
  ...TASKS_COLLECTION,
  groupByOptions: ['none', 'dueDate', 'completedDate'],
  groupByField: 'completedGroupBy',
};

/** Same task collection behavior, with source fixed by membership rather than offered as a property. */
export const TASK_INBOX_COLLECTION: CollectionDefinition = {
  ...TASKS_COLLECTION,
  emptyMessage: 'Tasks you create in Inbox will appear here',
  defaultGroupBy: 'none',
  properties: ['name', 'dueDate'],
  defaultVisible: ['name', 'dueDate'],
  defaultVisibleByLayout: { list: ['name', 'dueDate'] },
};

/**
 * Which collection a folder page is: a Daily Notes level (decided by where it sits in the
 * calendar tree — years and months are ordinary-looking folders), a reserved folder, or an
 * ordinary one.
 */
export function collectionDefinitionForFolder(
  folder: Folder,
  vaultRoot: string,
  membershipSelector: MembershipSelector
): CollectionDefinition {
  const dailyNotesLevel = DailyNotePath.folderLevel(vaultRoot, folder.path);

  if (dailyNotesLevel === 'root') return DAILY_NOTES_ROOT_COLLECTION;
  if (dailyNotesLevel === 'year') return DAILY_NOTES_YEAR_COLLECTION;
  if (dailyNotesLevel === 'month') return DAILY_NOTES_MONTH_COLLECTION;

  // A folder inside Assets/ is part of the Assets collection: it opens as an Assets page.
  if (membershipSelector.isAssetsFolder(folder)) return ASSETS_COLLECTION;

  switch (getSystemLocationForFolder(folder, membershipSelector)) {
    case 'archive':
      return ARCHIVE_COLLECTION;
    case 'inbox':
      return INBOX_COLLECTION;
    case 'templates':
      return TEMPLATES_COLLECTION;
    default:
      // A folder anywhere beneath Templates is part of that collection, like one inside Assets/.
      return membershipSelector.isInTemplatesFolder(folder.id)
        ? TEMPLATES_COLLECTION
        : FOLDER_COLLECTION;
  }
}

/** Which collection a filtered view is. */
export function collectionDefinitionForFilteredView(view: FilteredView): CollectionDefinition | undefined {
  switch (view.kind) {
    case 'workspace':
      return WORKSPACE_COLLECTION;
    case 'favorites':
      return FAVORITES_COLLECTION;
    case 'tag':
      return TAG_COLLECTION;
    case 'assets':
      return ASSETS_COLLECTION;
    // Every task view is a dataset of the one Task Collection (ADR-046).
    case 'tasks-inbox':
      return TASK_INBOX_COLLECTION;
    case 'tasks-all':
    case 'tasks-unscheduled':
      return TASKS_COLLECTION;
    default:
      return undefined;
  }
}

/** Every definition, for tests that hold each to the same invariants. */
export const ALL_COLLECTION_DEFINITIONS: readonly CollectionDefinition[] = [
  FOLDER_COLLECTION,
  INBOX_COLLECTION,
  TEMPLATES_COLLECTION,
  ARCHIVE_COLLECTION,
  DAILY_NOTES_ROOT_COLLECTION,
  DAILY_NOTES_YEAR_COLLECTION,
  DAILY_NOTES_MONTH_COLLECTION,
  WORKSPACE_COLLECTION,
  FAVORITES_COLLECTION,
  TAG_COLLECTION,
  ASSETS_COLLECTION,
  TASKS_COLLECTION,
  TASKS_COMPLETED_COLLECTION,
  TASK_INBOX_COLLECTION,
];
