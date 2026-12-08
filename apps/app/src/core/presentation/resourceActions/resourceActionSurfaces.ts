import type { ResourceActionContext, ResourceKind } from './resourceActionTypes';

/**
 * Where resource-action menus appear, and what each surface deliberately leaves out. These are
 * presentation decisions, not second implementations: an omitted action is still one definition
 * and one handler elsewhere (ADR-048). Every omission here states why.
 */
export type ResourceActionSurface = 'sidebar' | 'favorites' | 'topbar' | 'overlay' | 'context' | 'assets-collection';

export interface ResourceActionSurfaceProfile {
  /** Action ids this surface never shows. */
  readonly omit: readonly string[];
  /** Action ids this surface hides for a particular resource kind or state (an explicit, tested rule). */
  readonly omitWhen?: (kind: ResourceKind, context: ResourceActionContext) => readonly string[];
  /** How an `unavailable` action renders: disabled in place, or left out. */
  readonly unavailable: 'disable' | 'hide';
}

/**
 * An archived resource is never rendered in the sidebar tree, so it has no Restore/Delete there.
 * A Tag or Task has no Archive — its Delete is its removal action, so it keeps it everywhere.
 */
const archivedOnlyActionsExceptTag = (kind: ResourceKind): readonly string[] =>
  kind === 'tag' || kind === 'task' ? [] : ['restore', 'delete'];

const SIDEBAR_PROFILE: ResourceActionSurfaceProfile = {
  // Hide/Show references is a display preference of the open note's page, so it belongs to the page's
  // own topbar only.
  omit: ['toggle-references', 'toggle-lock'],
  omitWhen: archivedOnlyActionsExceptTag,
  unavailable: 'hide',
};

const TOPBAR_PROFILE: ResourceActionSurfaceProfile = {
  // The title is editable inline and the header already exposes the icon control, so Rename and
  // Change icon are not repeated here. Sort by is a sidebar view preference. A tag's page
  // exposes no Pin today (adding it is a product decision, not an accident of the menu).
  omit: ['rename', 'change-icon', 'sort-by', 'toggle-pin'],
  // Reveal in Finder is a topbar action for an ordinary, active Note only — not a Daily Note,
  // Template, Folder or archived note. (Assets and Tags have no resource-action topbar.) The
  // sidebar rows keep it for every resource.
  omitWhen: (kind, context) =>
    kind === 'note' && !context.isTemplate && context.status !== 'archived' ? [] : ['reveal-in-finder'],
  // ADR-017 item 9: disabled, not omitted.
  unavailable: 'disable',
};

const OVERLAY_PROFILE: ResourceActionSurfaceProfile = {
  // The image overlay, PDF embed and PDF viewer: an asset's More actions with no place to rename
  // it in.
  omit: ['rename', 'toggle-lock'],
  // This surface IS where an archived file is opened (from the Archive), so its Restore and Delete
  // belong here — unlike the sidebar, which never lists an archived resource.
  omitWhen: () => [],
  // A listed-but-unavailable action stays visible and disabled (Set as cover image on a remote
  // image does nothing yet; a live control must never be a silent no-op).
  unavailable: 'disable',
};

export const RESOURCE_ACTION_SURFACES: Readonly<
  Record<ResourceActionSurface, ResourceActionSurfaceProfile>
> = {
  sidebar: SIDEBAR_PROFILE,
  // A favorited resource is shown the same menu as that resource in the sidebar: one profile, so a
  // future action can never reach one and not the other. (Sort by never reaches either unless the
  // caller supplies a sort — a Favorites row lists no children, so it supplies none.)
  favorites: SIDEBAR_PROFILE,
  overlay: OVERLAY_PROFILE,
  topbar: TOPBAR_PROFILE,
  // A right-click menu on a Collection View item (a card, list row or table row) is the topbar's menu
  // for that item — the same actions, order, groups and disabled states — so it is the topbar profile,
  // not a second list. Two differences: Hide/Show references is a display preference of the OPEN note's page
  // (like the sidebar, which omits it for the same reason), so it is not offered for an item the user has not
  // opened; and Rename and Change icon ARE offered — the topbar leaves them out only because the open page's
  // title is editable inline and its header has the icon control, which an item in a collection has not.
  context: { ...TOPBAR_PROFILE, omit: ['sort-by', 'toggle-pin', 'toggle-references', 'toggle-lock'] },
  // A vault file's right-click menu in an Assets collection: the viewer's actions (the overlay profile) plus Rename,
  // which the viewer leaves out only because it has no place to rename the file in — a collection item does.
  'assets-collection': { ...OVERLAY_PROFILE, omit: [] },
};
