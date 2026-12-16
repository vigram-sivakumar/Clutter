import type { OverflowMenuItemConfig } from '@components/menu/OverflowMenu';

import { RESOURCE_ACTION_SURFACES, type ResourceActionSurface } from './resourceActionSurfaces';
import {
  RESOURCE_ACTION_GROUPS,
  type ResourceActionContext,
  type ResourceActionDefinition,
  type ResourceKind,
} from './resourceActionTypes';
import { INLINE_MEDIA_FILE_ACTIONS, RESOURCE_ACTIONS } from './resourceActionDefinitions';

function resolve<T>(value: T | ((context: ResourceActionContext) => T), context: ResourceActionContext): T {
  return typeof value === 'function' ? (value as (context: ResourceActionContext) => T)(context) : value;
}

/**
 * Builds a resource's menu for one surface from its canonical definitions (ADR-048): drops what the
 * surface omits and what is hidden, orders by group then order, and sets `separatorBefore` on the
 * first item of each group after the first — the only place a divider is decided.
 */
export function buildResourceActionMenu(
  kind: ResourceKind,
  context: ResourceActionContext,
  surface: ResourceActionSurface
): OverflowMenuItemConfig[] {
  return buildMenuFromDefinitions(RESOURCE_ACTIONS[kind], context, surface, kind);
}

/** The builder over an explicit definition list — what `buildResourceActionMenu` runs on a kind's. */
export function buildMenuFromDefinitions(
  definitions: readonly ResourceActionDefinition[],
  context: ResourceActionContext,
  surface: ResourceActionSurface,
  kind?: ResourceKind
): OverflowMenuItemConfig[] {
  const profile = RESOURCE_ACTION_SURFACES[surface];
  const omitted = [...profile.omit, ...(kind ? (profile.omitWhen?.(kind, context) ?? []) : [])];
  const items: { definition: ResourceActionDefinition; disabled: boolean }[] = [];

  for (const definition of definitions) {
    if (omitted.includes(definition.id)) {
      continue;
    }

    const availability = definition.availability?.(context) ?? 'enabled';

    if (availability === 'hidden' || (availability === 'unavailable' && profile.unavailable === 'hide')) {
      continue;
    }

    items.push({ definition, disabled: availability === 'unavailable' });
  }

  items.sort(
    (a, b) =>
      RESOURCE_ACTION_GROUPS.indexOf(a.definition.group) - RESOURCE_ACTION_GROUPS.indexOf(b.definition.group) ||
      a.definition.order - b.definition.order
  );

  return items.map(({ definition, disabled }, index) => {
    const previous = items[index - 1]?.definition;
    const item: OverflowMenuItemConfig = {
      id: definition.id,
      label: resolve(definition.label, context),
      icon: resolve(definition.icon, context),
    };

    if (disabled) {
      item.disabled = true;
    }
    if (definition.variant) {
      item.variant = definition.variant;
    }
    if (definition.opensInlineEdit) {
      item.opensInlineEdit = true;
    }
    if (definition.submenu) {
      item.submenu = [...definition.submenu];
    }
    if (definition.trailing) {
      item.trailing = definition.trailing(context);
    }
    if (definition.panel) {
      item.panel = definition.panel(context);
    }
    if (previous && previous.group !== definition.group) {
      item.separatorBefore = true;
    }

    return item;
  });
}

/** One inline media admission policy. Resource lifecycle actions belong to
 * standalone asset surfaces; a Markdown occurrence only removes itself.
 * Image-only file operations are not admitted for PDFs even if supplied. */
export function buildInlineMediaFileMenu(executable: readonly string[], kind: 'image' | 'pdf', isRemote: boolean): OverflowMenuItemConfig[] {
  const definitions = kind === 'image' ? INLINE_MEDIA_FILE_ACTIONS
    : INLINE_MEDIA_FILE_ACTIONS.filter(action => !['save-to-vault', 'set-as-cover-image', 'copy-image'].includes(action.id));
  return buildMenuFromDefinitions(definitions, { executable, isRemote: kind === 'image' && isRemote }, 'overlay');
}

/** Common file grouping: only admitted resource actions, no occurrence policy. */
function assetActionSections(items: readonly OverflowMenuItemConfig[]) {
  const directIds = ['set-as-cover-image', 'copy-image'];
  const extracted = new Set([...directIds, 'move-to', 'archive']);
  const direct = directIds.flatMap(id => items.filter(item => item.id === id));
  const groups: OverflowMenuItemConfig[][] = [];
  let boundary = false;
  for (const item of items) {
    boundary ||= !!item.separatorBefore;
    if (extracted.has(item.id)) continue;
    if (boundary || !groups.length) groups.push([]);
    groups[groups.length - 1]!.push(item);
    boundary = false;
  }
  const identity = groups.flatMap(group => group.filter(item => item.id === 'rename'));
  const remaining = groups.map(group => group.filter(item => item.id !== 'rename'));
  return { file: [identity, direct, items.filter(item => item.id === 'move-to'), ...remaining],
    archive: items.filter(item => item.id === 'archive') };
}

function flattenActionSections(sections: readonly (readonly OverflowMenuItemConfig[])[]): OverflowMenuItemConfig[] {
  return sections.filter(section => section.length > 0).flatMap((section, index) => section.map((item, row) => ({
    ...item, separatorBefore: index > 0 && row === 0,
  })));
}

/** Standalone asset menu: no editor presentation or occurrence actions. */
export function buildAssetActionMenu(items: readonly OverflowMenuItemConfig[]): OverflowMenuItemConfig[] {
  const { file, archive } = assetActionSections(items);
  return flattenActionSections([...file, archive]);
}

/** Embed projection adds its own presentation and occurrence sections. */
export function buildMediaActionMenu(items: readonly OverflowMenuItemConfig[], options: {
  presentation?: readonly OverflowMenuItemConfig[];
  editSource?: OverflowMenuItemConfig;
  remove?: OverflowMenuItemConfig;
} = {}): OverflowMenuItemConfig[] {
  const { file, archive } = assetActionSections(items);
  return flattenActionSections([options.presentation ?? [], ...file,
    options.editSource ? [options.editSource] : [], archive, options.remove ? [options.remove] : []]);
}
