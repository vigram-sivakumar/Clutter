import type { ReactNode } from 'react';
import type { SystemIcon } from '@shared/icon';
import type {
  OverflowMenuPanelConfig,
  OverflowMenuSubmenuItemConfig,
} from '@components/menu/OverflowMenu';
import type { SidebarSort } from '@core/properties/sidebarSort';
import type { MoveZone } from '@core/vault/initialize/ReservedResources';

/**
 * The fixed semantic order every resource-action menu follows (ADR-048). A group boundary is a
 * divider; adding an action means choosing its group, never placing a divider.
 */
export const RESOURCE_ACTION_GROUPS = [
  'identity',
  'organize',
  'view',
  'location',
  'lifecycle',
  'destructive',
] as const;

export type ResourceActionGroup = (typeof RESOURCE_ACTION_GROUPS)[number];

export type ResourceKind = 'note' | 'daily-note' | 'folder' | 'asset' | 'tag' | 'task' | 'tag-line' | 'cover-image';

/**
 * What an action is right now, for one resource:
 * - `enabled`: offered.
 * - `unavailable`: applies to this resource but not in its current state (a draft has nothing to
 *   move yet). The surface decides: the topbar renders it disabled (ADR-017 item 9), others omit it.
 * - `hidden`: does not apply in this state (Restore on an active resource); omitted everywhere.
 */
export type ResourceActionAvailability = 'enabled' | 'unavailable' | 'hidden';

/** The resource state the definitions' labels and availability read — facts, not behavior. */
export interface ResourceActionContext {
  readonly isDraft?: boolean;
  readonly status?: 'active' | 'archived';
  /**
   * The resource is archived OR sits inside an archived folder (`MembershipSelector.
   * isEntityEffectivelyArchived`). The surface supplies the fact; the definitions decide what it
   * hides. `status` alone stays the resource's OWN state (what Restore reads).
   */
  readonly isEffectivelyArchived?: boolean;
  readonly isFavorite?: boolean;
  /** Tags only: whether the tag is pinned (stored as its `favorite` metadata). */
  readonly isPinned?: boolean;
  readonly isTemplate?: boolean;
  readonly isLocked?: boolean;
  readonly canToggleLock?: boolean;
  /** False when the surface cannot execute Move; omitted preserves the resource's normal availability. */
  readonly canMove?: boolean;
  /**
   * Notes and Daily Notes: the References section is not currently on screen — explicitly hidden, or
   * automatically hidden because the note has no references. Names what `toggle-references` will do
   * (ADR-052).
   */
  readonly referencesHidden?: boolean;
  /** Permanent Delete applies only to an archived resource or an Archive descendant. */
  readonly isDeletable?: boolean;
  /** Explicitly chosen sidebar sort; absent for default ordering. */
  readonly sort?: SidebarSort;
  /** The surface can change folder sorting even when no choice is saved. */
  readonly sortAvailable?: boolean;
  /**
   * Explicit operation capabilities (tasks, covers and image file actions). A capability-gated
   * action is offered only when its caller supplies the operation.
   */
  readonly executable?: readonly string[];
  /** Tasks only: the current value shown at the right of the Due date row. */
  readonly valueLabel?: string;
  /**
   * Selection menu only: how much of the collection is selected — none, some (fewer than every eligible item) or all.
   * Names the Select all icon: an empty circle, a circle with a minus, or the filled, ticked one.
   */
  readonly selectionState?: 'none' | 'some' | 'all';
  /** Folders only: the Move hierarchy the folder already sits in (see `moveZoneFor`). */
  readonly moveZone?: MoveZone;
  /** Assets only: which kind of file this is. */
  readonly assetKind?: 'image' | 'pdf';
  /** Assets only: a URL with no vault file — the menu swaps each file action for its URL counterpart. */
  readonly isRemote?: boolean;
  /** Assets only: `'enabled'` lists Set as cover image, `'disabled'` lists it unavailable, absent omits it. */
  readonly setAsCoverImage?: 'enabled' | 'disabled';
}

type FromContext<T> = T | ((context: ResourceActionContext) => T);

/**
 * One canonical action. `id` is also the handler key: surfaces bind it to the existing domain
 * operation through an id-keyed handler map (see `ResourceActionHandlers`).
 */
export interface ResourceActionDefinition {
  readonly id: string;
  readonly group: ResourceActionGroup;
  /** Position within the group (ascending). */
  readonly order: number;
  readonly label: FromContext<string>;
  readonly icon: FromContext<SystemIcon>;
  /** `'danger'` for an action that deletes, removes or discards something — carried onto the menu item. */
  readonly variant?: 'danger';
  /** Absent means always enabled. */
  readonly availability?: (context: ResourceActionContext) => ResourceActionAvailability;
  /** Selecting it mounts and focuses an inline editor (Rename) — see `OverflowMenuItemConfig`. */
  readonly opensInlineEdit?: boolean;
  readonly submenu?: readonly OverflowMenuSubmenuItemConfig[];
  /** Content at the row's far right (e.g. the current value) — see `OverflowMenuItemConfig.trailing`. */
  readonly trailing?: (context: ResourceActionContext) => ReactNode;
  /** Swaps the menu for a panel of choices (Sort by) — see `OverflowMenuItemConfig.panel`. */
  readonly panel?: (context: ResourceActionContext) => OverflowMenuPanelConfig;
}

/** Action id → the existing operation to run. The shape the topbar already used. */
export type ResourceActionHandlers = Partial<Record<string, () => void>>;

/** A persisted source to locate in Clutter, independent of editor occurrence reveals. */
export type ClutterRevealTarget = { readonly kind: 'page' | 'resource'; readonly id: string };
