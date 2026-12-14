import { describe, expect, it } from 'vitest';

import { buildMediaActionMenu, buildInlineMediaFileMenu, buildMenuFromDefinitions, buildResourceActionMenu } from './buildResourceActionMenu';
import { RESOURCE_ACTIONS } from './resourceActionDefinitions';
import { RESOURCE_ACTION_SURFACES } from './resourceActionSurfaces';
import {
  RESOURCE_ACTION_GROUPS,
  type ResourceActionDefinition,
  type ResourceKind,
} from './resourceActionTypes';

const ids = (items: { id: string }[]) => items.map((item) => item.id);
const dividedIds = (items: { id: string; separatorBefore?: boolean }[]) =>
  items.filter((item) => item.separatorBefore).map((item) => item.id);

describe('canonical definitions', () => {
  const kinds = Object.keys(RESOURCE_ACTIONS) as ResourceKind[];

  it.each(kinds)('%s: ids are unique', (kind) => {
    const list = ids([...RESOURCE_ACTIONS[kind]]);
    expect(new Set(list).size).toBe(list.length);
  });

  it.each(kinds)('%s: every action sits in a known group', (kind) => {
    for (const definition of RESOURCE_ACTIONS[kind]) {
      expect(RESOURCE_ACTION_GROUPS).toContain(definition.group);
    }
  });

  it('every action that deletes permanently is in the destructive group, and only those', () => {
    for (const kind of kinds) {
      for (const definition of RESOURCE_ACTIONS[kind]) {
        expect(definition.id === 'delete').toBe(definition.group === 'destructive');
      }
    }
  });

  it('Move to… is in the organize group', () => {
    const move = RESOURCE_ACTIONS.note.find((definition) => definition.id === 'move-to');
    expect(move?.group).toBe('organize');
  });
});

describe('group ordering and automatic dividers', () => {
  const archivedNote = { status: 'archived', isDeletable: true } as const;

  it('orders a persisted note by group and puts a divider on each group boundary', () => {
    const menu = buildResourceActionMenu('note', { status: 'active' }, 'topbar');

    expect(ids(menu)).toEqual([
      'toggle-favorite',
      'duplicate',
      'move-to',
      'create-template',
      'toggle-references',
      'reveal-in-finder',
      'copy-path',
      'archive',
    ]);
    expect(dividedIds(menu)).toEqual(['toggle-references', 'reveal-in-finder', 'archive']);
  });

  it('places the destructive action last, behind its own divider', () => {
    const menu = buildResourceActionMenu('note', archivedNote, 'topbar');

    expect(ids(menu).at(-1)).toBe('delete');
    expect(dividedIds(menu)).toContain('delete');
    expect(ids(menu).slice(-2)).toEqual(['restore', 'delete']);
  });

  it('never emits a divider before the first item', () => {
    const menu = buildResourceActionMenu('note', { status: 'active' }, 'sidebar');
    expect(menu[0]?.separatorBefore).toBeUndefined();
  });

  it('REGRESSION: a new action gets its group position and divider on every surface without any surface knowing', () => {
    const newAction: ResourceActionDefinition = {
      id: 'brand-new',
      group: 'view',
      order: 10,
      label: 'Brand new',
      icon: 'clock',
    };
    // Without toggle-references: it already occupies the `view` group on the topbar, so there a new `view`
    // action joins it instead of opening its own divided group (covered by the References tests below).
    const definitions = [...RESOURCE_ACTIONS.note.filter((definition) => definition.id !== 'toggle-references'), newAction];

    for (const surface of Object.keys(RESOURCE_ACTION_SURFACES) as (keyof typeof RESOURCE_ACTION_SURFACES)[]) {
      const menu = buildMenuFromDefinitions(definitions, { status: 'active' }, surface);
      const order = ids(menu);

      // After the organize group, before the location group …
      expect(order.indexOf('brand-new')).toBeGreaterThan(order.indexOf('duplicate'));
      expect(order.indexOf('brand-new')).toBeLessThan(order.indexOf('reveal-in-finder'));
      // … and it opens its own divided group.
      expect(dividedIds(menu)).toContain('brand-new');
      expect(dividedIds(menu)).toContain('reveal-in-finder');
    }
  });
});

describe('surface filtering', () => {
  it('the topbar omits Rename and Change icon; the sidebar offers them', () => {
    expect(ids(buildResourceActionMenu('note', { status: 'active' }, 'topbar'))).not.toContain('rename');
    expect(ids(buildResourceActionMenu('note', { status: 'active' }, 'topbar'))).not.toContain('change-icon');
    expect(ids(buildResourceActionMenu('note', { status: 'active' }, 'sidebar'))).toEqual(
      expect.arrayContaining(['rename', 'change-icon'])
    );
  });

  it('Favorites is the SAME menu as the sidebar — same actions, order and dividers, Rename included', () => {
    const contexts = [
      ['note', { status: 'active', isFavorite: true }],
      ['note', { status: 'active', isFavorite: true, isTemplate: true }],
      ['folder', { status: 'active', isFavorite: true }],
      ['folder', { status: 'active', isFavorite: true, sort: { key: 'name', direction: 'down' } }],
    ] as const;
    for (const [kind, context] of contexts) {
      const favorites = buildResourceActionMenu(kind, context, 'favorites');
      expect(favorites).toEqual(buildResourceActionMenu(kind, context, 'sidebar'));
      expect(ids(favorites)).toContain('rename');
    }
  });

  it('the sidebar never offers Restore or Delete for an archived note', () => {
    const menu = ids(buildResourceActionMenu('note', { status: 'archived', isDeletable: true }, 'sidebar'));
    expect(menu).not.toContain('restore');
    expect(menu).not.toContain('delete');
  });
});

describe('availability', () => {
  it('a draft shows no sidebar menu at all', () => {
    expect(buildResourceActionMenu('note', { isDraft: true }, 'sidebar')).toEqual([]);
  });

  it('a draft on the topbar keeps its actions, disabled rather than omitted', () => {
    const menu = buildResourceActionMenu('note', { isDraft: true }, 'topbar');
    expect(ids(menu)).toContain('archive');
    expect(menu.every((item) => item.disabled)).toBe(true);
  });

  it('Archive and Restore are mutually exclusive on status', () => {
    expect(ids(buildResourceActionMenu('note', { status: 'active' }, 'topbar'))).toContain('archive');
    expect(ids(buildResourceActionMenu('note', { status: 'active' }, 'topbar'))).not.toContain('restore');
    expect(ids(buildResourceActionMenu('note', { status: 'archived' }, 'topbar'))).toContain('restore');
    expect(ids(buildResourceActionMenu('note', { status: 'archived' }, 'topbar'))).not.toContain('archive');
  });

  it('Move is absent for an archived note, and present for a Template on every surface (Templates are movable)', () => {
    const archived = buildResourceActionMenu('note', { status: 'archived' }, 'topbar');
    expect(ids(archived)).not.toContain('move-to');
    for (const surface of ['sidebar', 'favorites', 'topbar'] as const) {
      expect(ids(buildResourceActionMenu('note', { isTemplate: true, status: 'active' }, surface))).toContain('move-to');
    }
  });

  it('Delete appears only when the resource is deletable', () => {
    expect(ids(buildResourceActionMenu('note', { status: 'active' }, 'topbar'))).not.toContain('delete');
    expect(ids(buildResourceActionMenu('note', { status: 'archived', isDeletable: true }, 'topbar'))).toContain(
      'delete'
    );
  });

  it('the favorite label and icon follow its state', () => {
    const on = buildResourceActionMenu('note', { isFavorite: true }, 'sidebar').find(
      (item) => item.id === 'toggle-favorite'
    );
    const off = buildResourceActionMenu('note', { isFavorite: false }, 'sidebar').find(
      (item) => item.id === 'toggle-favorite'
    );
    expect(on).toMatchObject({ label: 'Remove from favorites', icon: 'favouriteFilled' });
    expect(off).toMatchObject({ label: 'Add to favorites', icon: 'favouriteOutline' });
  });
});

describe('daily note', () => {
  it('offers Change icon, Save as template, location and lifecycle actions on the sidebar', () => {
    expect(ids(buildResourceActionMenu('daily-note', { status: 'active' }, 'sidebar'))).toEqual([
      'change-icon',
      'create-template',
      'reveal-in-finder',
      'copy-path',
      'archive',
    ]);
  });

  it('its menus never contain rename, favorite, duplicate or move actions', () => {
    for (const surface of ['sidebar', 'favorites', 'topbar'] as const) {
      for (const context of [{ status: 'active' }, { status: 'archived', isDeletable: true }] as const) {
        const menu = ids(buildResourceActionMenu('daily-note', context, surface));
        for (const absent of ['rename', 'toggle-favorite', 'duplicate', 'move-to']) {
          expect(menu).not.toContain(absent);
        }
      }
    }
  });

  it('a draft has no sidebar menu; on the topbar its actions are disabled, not omitted', () => {
    expect(buildResourceActionMenu('daily-note', { isDraft: true }, 'sidebar')).toEqual([]);
    const topbar = buildResourceActionMenu('daily-note', { isDraft: true, isDeletable: true }, 'topbar');
    expect(ids(topbar)).toEqual(['create-template', 'toggle-references', 'copy-path', 'archive', 'delete']);
    expect(topbar.every((item) => item.disabled)).toBe(true);
  });

  it('on the topbar, an archived daily note offers Restore then a divided Delete', () => {
    const menu = buildResourceActionMenu('daily-note', { status: 'archived', isDeletable: true }, 'topbar');
    expect(ids(menu)).toEqual(['restore', 'delete']);
    expect(dividedIds(menu)).toEqual(['delete']);
  });

  it('Copy path offers As Markdown (a Daily Note is a page)', () => {
    const copy = buildResourceActionMenu('daily-note', { status: 'active' }, 'topbar').find(
      (item) => item.id === 'copy-path'
    );
    expect(copy?.submenu?.map((leaf) => leaf.id)).toContain('copy-path-as-markdown');
  });
});

describe('folder menu', () => {
  const sort = { key: 'created', direction: 'up' } as const;

  it('groups identity | organize | view | location | lifecycle on the sidebar', () => {
    const menu = buildResourceActionMenu('folder', { status: 'active', sort }, 'sidebar');
    expect(ids(menu)).toEqual([
      'rename',
      'change-icon',
      'toggle-favorite',
      'move-to',
      'sort-by',
      'reveal-in-finder',
      'copy-path',
      'archive',
    ]);
    expect(dividedIds(menu)).toEqual(['toggle-favorite', 'sort-by', 'reveal-in-finder', 'archive']);
  });

  it('Sort by exists only where a sort is supplied, and only on the sidebar', () => {
    expect(ids(buildResourceActionMenu('folder', { status: 'active' }, 'sidebar'))).not.toContain('sort-by');
    expect(ids(buildResourceActionMenu('folder', { status: 'active', sort }, 'topbar'))).not.toContain('sort-by');
    expect(ids(buildResourceActionMenu('folder', { status: 'active', sort }, 'favorites'))).toContain('sort-by');
  });

  it("Sort by is one row whose panel lists the sort options and marks only the active key", () => {
    const row = buildResourceActionMenu('folder', { status: 'active', sort }, 'sidebar').find(
      (item) => item.id === 'sort-by'
    );
    expect(row?.panel?.title).toBe('Sort by');
    expect(row?.panel?.items.map((item) => item.label)).toEqual(['Name', 'Created', 'Last edited', 'Manual']);
    expect(row?.panel?.items.find((item) => item.id === 'sort:created')?.icon).toBe('tick');
    expect(row?.panel?.items.find((item) => item.id === 'sort:created')?.trailing).toBe('Oldest first');
    expect(row?.panel?.items.find((item) => item.id === 'sort:name')?.trailing).toBeUndefined();
  });

  it('Manual is a Sort by choice with a tick but no direction label', () => {
    const items = buildResourceActionMenu('folder', { status: 'active', sort: { key: 'manual', direction: 'down' } }, 'sidebar').find(
      (item) => item.id === 'sort-by'
    )?.panel?.items;
    expect(items?.find((item) => item.id === 'sort:manual')?.icon).toBe('tick');
    expect(items?.find((item) => item.id === 'sort:manual')?.trailing).toBeUndefined();
  });

  it('is never duplicable and its Copy path has no As Markdown', () => {
    const menu = buildResourceActionMenu('folder', { status: 'active' }, 'topbar');
    expect(ids(menu)).not.toContain('duplicate');
    expect(menu.find((item) => item.id === 'copy-path')?.submenu?.map((leaf) => leaf.id)).toEqual([
      'copy-path-at-vault',
      'copy-path-full-path',
    ]);
  });

  it('on the topbar: Move is hidden when archived, Restore replaces Archive, and Delete ends the menu', () => {
    const menu = buildResourceActionMenu('folder', { status: 'archived', isDeletable: true }, 'topbar');
    expect(ids(menu)).not.toContain('move-to');
    expect(ids(menu)).not.toContain('archive');
    expect(ids(menu).slice(-2)).toEqual(['restore', 'delete']);
    expect(dividedIds(menu)).toContain('delete');
  });

  it('the sidebar offers no Restore or Delete even for an archived folder', () => {
    const menu = ids(buildResourceActionMenu('folder', { status: 'archived', isDeletable: true }, 'sidebar'));
    expect(menu).not.toContain('restore');
    expect(menu).not.toContain('delete');
    expect(menu).not.toContain('archive');
  });
});

describe('asset menu', () => {
  const asset = (context: Parameters<typeof buildResourceActionMenu>[1], surface: Parameters<typeof buildResourceActionMenu>[2] = 'sidebar') =>
    buildResourceActionMenu('asset', { status: 'active', ...context }, surface);

  it('shares image file action labels and icons with the viewer, and gates Copy image by capability and kind', () => {
    const executable = ['save-to-vault', 'set-as-cover-image', 'copy-link', 'copy-image', 'download'];
    const inline = buildInlineMediaFileMenu(executable, 'image', true);
    const viewer = asset({ assetKind: 'image', isRemote: true, setAsCoverImage: 'enabled', executable }, 'overlay');
    expect(ids(inline)).toEqual(executable);
    expect(dividedIds(inline)).toEqual(['copy-link']);
    expect(dividedIds(viewer)).toEqual(['open-in-browser']);
    for (const item of inline) {
      const shared = viewer.find(candidate => candidate.id === item.id);
      expect(shared).toMatchObject({ id: item.id, label: item.label, icon: item.icon });
    }
    const accessOnly = buildInlineMediaFileMenu(['download', 'copy-image', 'copy-link'], 'image', true);
    expect(ids(accessOnly)).toEqual(['copy-link', 'copy-image', 'download']);
    expect(dividedIds(accessOnly)).toEqual([]);
    const organizeOnly = buildInlineMediaFileMenu(['set-as-cover-image', 'save-to-vault'], 'image', true);
    expect(ids(organizeOnly)).toEqual(['save-to-vault', 'set-as-cover-image']);
    expect(dividedIds(organizeOnly)).toEqual([]);
    expect(ids(buildInlineMediaFileMenu(['copy-link'], 'image', true))).toEqual(['copy-link']);
    expect(buildInlineMediaFileMenu([], 'image', true)).toEqual([]);
    const local = buildInlineMediaFileMenu(['copy-link'], 'image', false);
    const remote = buildInlineMediaFileMenu(['copy-link'], 'image', true);
    expect(local).toEqual([{ id: 'copy-link', label: 'Copy path', icon: 'link' }]);
    expect(remote).toEqual([{ id: 'copy-link', label: 'Copy URL', icon: 'link' }]);
    expect(ids(buildInlineMediaFileMenu(['move-to', 'copy-link'], 'image', false))).toEqual(['move-to', 'copy-link']);
    expect(ids(buildInlineMediaFileMenu(['move-to', 'copy-link'], 'image', true))).toEqual(['copy-link']);
    expect(ids(asset({ assetKind: 'image' }, 'overlay'))).not.toContain('copy-image');
    expect(ids(asset({ assetKind: 'image', executable: ['copy-image'] }, 'overlay'))).toContain('copy-image');
    expect(ids(asset({ assetKind: 'pdf', executable: ['copy-image'] }, 'overlay'))).not.toContain('copy-image');
  });

  it('an image on the sidebar: Rename | Move to… | Reveal, Copy path, Download | Archive', () => {
    const menu = asset({ assetKind: 'image' });
    expect(ids(menu)).toEqual(['rename', 'move-to', 'reveal-in-finder', 'copy-path', 'download', 'archive']);
    expect(dividedIds(menu)).toEqual(['move-to', 'reveal-in-finder', 'archive']);
  });

  it('omits unavailable Move capability before grouping PDF actions', () => {
    const menu = asset({ assetKind: 'pdf', canMove: false }, 'overlay');
    expect(ids(menu)).toEqual(['reveal-in-finder', 'copy-path', 'archive']);
    expect(dividedIds(menu)).toEqual(['archive']);
    expect(ids(asset({ assetKind: 'pdf', canMove: true }, 'overlay'))).toContain('move-to');
  });
  it('gates Reveal in Clutter by the actual reachable local source, with the same location order', () => {
    const executable = ['reveal-in-clutter', 'reveal-in-finder', 'copy-image', 'download'];
    const inline = buildInlineMediaFileMenu(executable, 'image', false);
    expect(ids(inline)).toEqual(executable);
    expect(dividedIds(inline)).toEqual([]);
    const menu = asset({ assetKind: 'image', executable }, 'overlay');
    expect(menu.find(item => item.id === 'reveal-in-clutter')).toMatchObject(inline[0]!);
    expect(ids(asset({ assetKind: 'image' }, 'overlay'))).not.toContain('reveal-in-clutter');
    for (const assetKind of ['image', 'pdf'] as const) {
      expect(ids(asset({ assetKind, executable }, 'assets-collection'))).not.toContain('reveal-in-clutter');
      expect(ids(asset({ assetKind, executable }, 'overlay'))).toContain('reveal-in-clutter');
    }
    expect(ids(asset({ assetKind: 'image', isRemote: true, executable }, 'overlay'))).not.toContain('reveal-in-clutter');
    expect(ids(asset({ assetKind: 'image', status: 'archived', executable }, 'overlay'))).not.toContain('reveal-in-clutter');
  });
  it('PDF Download is capability-gated and shares the canonical image label, icon and location group', () => {
    expect(ids(asset({ assetKind: 'pdf' }))).toEqual(['rename', 'move-to', 'reveal-in-finder', 'copy-path', 'archive']);
    const menu = asset({ assetKind: 'pdf', executable: ['download'] }, 'overlay');
    expect(ids(menu)).toEqual(['move-to', 'reveal-in-finder', 'copy-path', 'download', 'archive']);
    expect(menu.find(item => item.id === 'download')).toEqual(
      asset({ assetKind: 'image' }, 'overlay').find(item => item.id === 'download')
    );
  });

  it('Copy path offers From vault, Full path, As Markdown, in that order', () => {
    const copy = asset({ assetKind: 'image' }).find((item) => item.id === 'copy-path');
    expect(copy?.submenu?.map((leaf) => leaf.label)).toEqual(['From vault', 'Full path', 'As Markdown']);
  });

  it('the overlay surface has no Rename and lists Set as cover image ahead of the location group', () => {
    const menu = asset({ assetKind: 'image', setAsCoverImage: 'enabled' }, 'overlay');
    expect(ids(menu)).toEqual(['move-to', 'set-as-cover-image', 'reveal-in-finder', 'copy-path', 'download', 'archive']);
  });

  it('a remote image swaps each file action for its URL counterpart, in the same groups', () => {
    const menu = asset({ assetKind: 'image', isRemote: true, setAsCoverImage: 'disabled' }, 'overlay');
    expect(menu.map((item) => [item.id, item.label])).toEqual([
      ['save-to-vault', 'Save to vault'],
      ['set-as-cover-image', 'Set as cover image'],
      ['open-in-browser', 'Open in browser'],
      ['copy-link', 'Copy URL'],
      ['download', 'Download'],
    ]);
    expect(menu.find((item) => item.id === 'set-as-cover-image')?.disabled).toBe(true);
    expect(dividedIds(menu)).toEqual(['open-in-browser']);
  });

  it('a remote asset has nothing to rename, move, reveal or archive', () => {
    const menu = ids(asset({ assetKind: 'image', isRemote: true }, 'overlay'));
    for (const absent of ['rename', 'move-to', 'reveal-in-finder', 'copy-path', 'archive']) {
      expect(menu).not.toContain(absent);
    }
  });

  it('an archived file offers Restore and Delete on the overlay, where it is opened from the Archive', () => {
    const menu = ids(asset({ assetKind: 'image', status: 'archived', isDeletable: true }, 'overlay'));
    expect(menu).toContain('restore');
    expect(menu).toContain('delete');
  });
});

describe('Reveal in Finder on the topbar (surface rule)', () => {
  const hasReveal = (kind: Parameters<typeof buildResourceActionMenu>[0], context: Parameters<typeof buildResourceActionMenu>[1], surface: Parameters<typeof buildResourceActionMenu>[2] = 'topbar') =>
    ids(buildResourceActionMenu(kind, context, surface)).includes('reveal-in-finder');

  it('is offered for a saved, active note — in the location group, divided from organize', () => {
    const menu = buildResourceActionMenu('note', { status: 'active' }, 'topbar');
    expect(ids(menu)).toContain('reveal-in-finder');
    expect(menu.find((item) => item.id === 'reveal-in-finder')).toMatchObject({
      label: 'Reveal in Finder',
      icon: 'folder',
      separatorBefore: true,
    });
  });

  it('is disabled (not omitted) for an unsaved draft note', () => {
    expect(
      buildResourceActionMenu('note', { isDraft: true }, 'topbar').find((item) => item.id === 'reveal-in-finder')?.disabled
    ).toBe(true);
  });

  it('is hidden on the topbar for a template, an archived note, a daily note and a folder', () => {
    expect(hasReveal('note', { status: 'active', isTemplate: true })).toBe(false);
    expect(hasReveal('note', { status: 'archived' })).toBe(false);
    expect(hasReveal('daily-note', { status: 'active' })).toBe(false);
    expect(hasReveal('folder', { status: 'active' })).toBe(false);
  });

  it('is unchanged on the sidebar, where every resource keeps it', () => {
    expect(hasReveal('daily-note', { status: 'active' }, 'sidebar')).toBe(true);
    expect(hasReveal('folder', { status: 'active' }, 'sidebar')).toBe(true);
    expect(hasReveal('asset', { assetKind: 'image', status: 'active' }, 'sidebar')).toBe(true);
  });
});

describe('tag menu', () => {
  it('sidebar: Rename, Change icon | Pin | Delete, with dividers from the groups', () => {
    const menu = buildResourceActionMenu('tag', {}, 'sidebar');
    expect(ids(menu)).toEqual(['rename', 'change-icon', 'toggle-pin', 'delete']);
    expect(dividedIds(menu)).toEqual(['toggle-pin', 'delete']);
    expect(menu.find((item) => item.id === 'toggle-pin')).toMatchObject({ label: 'Pin', icon: 'pin' });
    expect(menu.find((item) => item.id === 'delete')).toMatchObject({ label: 'Delete', icon: 'trash' });
  });

  it('keeps Pin / Unpin wording (a distinct concept from Favorites)', () => {
    const pinned = buildResourceActionMenu('tag', { isPinned: true }, 'sidebar');
    expect(pinned.find((item) => item.id === 'toggle-pin')?.label).toBe('Unpin');
    expect(ids(pinned)).not.toContain('toggle-favorite');
  });

  it('a tag keeps Delete in the sidebar even though other resources do not (it has no Archive)', () => {
    expect(ids(buildResourceActionMenu('tag', {}, 'sidebar'))).toContain('delete');
    expect(ids(buildResourceActionMenu('note', { status: 'archived', isDeletable: true }, 'sidebar'))).not.toContain(
      'delete'
    );
  });

  it('the tag page topbar offers only Delete', () => {
    expect(ids(buildResourceActionMenu('tag', {}, 'topbar'))).toEqual(['delete']);
  });
});

describe('task menu', () => {
  const all = ['edit', 'duplicate', 'change-due-date', 'open-in-note', 'delete'];

  it('identity | organize | destructive: Edit, Show in note | Due date, Duplicate | Delete', () => {
    const menu = buildResourceActionMenu('task', { executable: all }, 'sidebar');
    expect(ids(menu)).toEqual(['edit', 'open-in-note', 'change-due-date', 'duplicate', 'delete']);
    expect(dividedIds(menu)).toEqual(['change-due-date', 'delete']);
  });

  it('the sidebar row and the Collection right-click menu are the same menu', () => {
    expect(buildResourceActionMenu('task', { executable: all }, 'context')).toEqual(
      buildResourceActionMenu('task', { executable: all }, 'sidebar')
    );
  });

  it('lists an action only when its operation was supplied', () => {
    expect(ids(buildResourceActionMenu('task', { executable: ['open-in-note'] }, 'sidebar'))).toEqual(['open-in-note']);
    expect(buildResourceActionMenu('task', {}, 'sidebar')).toEqual([]);
  });

  it('shows the current due date at the right of the Due date row', () => {
    const menu = buildResourceActionMenu('task', { executable: all, valueLabel: 'Tomorrow' }, 'sidebar');
    expect(menu.find((item) => item.id === 'change-due-date')?.trailing).toBe('Tomorrow');
  });

  it('Delete is a task\'s removal action, so the sidebar keeps it (a task has no Archive)', () => {
    expect(ids(buildResourceActionMenu('task', { executable: all }, 'sidebar'))).toContain('delete');
  });
});

describe('Save as template (ADR-048 organize group)', () => {
  const has = (kind: Parameters<typeof buildResourceActionMenu>[0], context: Parameters<typeof buildResourceActionMenu>[1], surface: Parameters<typeof buildResourceActionMenu>[2] = 'topbar') =>
    ids(buildResourceActionMenu(kind, context, surface)).includes('create-template');

  it('is visible for an active regular Note and an active Daily Note, on every surface', () => {
    for (const surface of ['sidebar', 'favorites', 'topbar'] as const) {
      expect(has('note', { status: 'active' }, surface)).toBe(true);
      expect(has('daily-note', { status: 'active' }, surface)).toBe(true);
    }
  });

  it('is hidden for a Template, an archived Note and an archived Daily Note', () => {
    for (const surface of ['sidebar', 'favorites', 'topbar'] as const) {
      expect(has('note', { status: 'active', isTemplate: true }, surface)).toBe(false);
      expect(has('note', { status: 'archived' }, surface)).toBe(false);
      expect(has('daily-note', { status: 'archived', isDeletable: true }, surface)).toBe(false);
    }
  });

  it('is hidden for an Archive / archived resource of any kind and for resources that cannot be templates', () => {
    expect(has('folder', { status: 'archived' })).toBe(false);
    expect(has('folder', { status: 'active' })).toBe(false);
    expect(has('asset', { assetKind: 'image', status: 'active' }, 'sidebar')).toBe(false);
    expect(has('asset', { assetKind: 'image', status: 'archived' }, 'overlay')).toBe(false);
    expect(ids(buildResourceActionMenu('tag', {}, 'sidebar'))).not.toContain('create-template');
    expect(ids(buildResourceActionMenu('task', { executable: ['duplicate', 'delete'] }, 'sidebar'))).not.toContain(
      'create-template'
    );
  });

  it('is unavailable for an unsaved draft: disabled on the topbar, absent from the sidebar', () => {
    expect(buildResourceActionMenu('note', { isDraft: true }, 'topbar').find((item) => item.id === 'create-template')?.disabled).toBe(true);
    expect(has('note', { isDraft: true }, 'sidebar')).toBe(false);
  });

  it('"Use as template" no longer exists on any surface or kind', () => {
    for (const kind of ['note', 'daily-note', 'folder'] as const) {
      for (const surface of ['sidebar', 'favorites', 'topbar'] as const) {
        for (const context of [{ status: 'active' }, { status: 'active', isTemplate: true }, { isDraft: true }] as const) {
          expect(ids(buildResourceActionMenu(kind, context, surface))).not.toContain('use-as-template');
        }
      }
    }
  });

  it('sits in the organize group, after Move to… and before the location group, with no hand-written divider', () => {
    const menu = buildResourceActionMenu('note', { status: 'active' }, 'topbar');
    const order = ids(menu);

    expect(order.indexOf('create-template')).toBeGreaterThan(order.indexOf('move-to'));
    expect(order.indexOf('create-template')).toBeLessThan(order.indexOf('reveal-in-finder'));
    // Same group as the previous organize item, so no divider before it.
    expect(menu.find((item) => item.id === 'create-template')?.separatorBefore).toBeUndefined();
    expect(menu.find((item) => item.id === 'create-template')).toMatchObject({ label: 'Save as template', icon: 'template' });
  });
});

describe('archived resources: inapplicable actions are hidden, never disabled (Phase 2)', () => {
  const SURFACES = ['sidebar', 'favorites', 'topbar', 'overlay'] as const;
  const ARCHIVED = { status: 'archived', isDeletable: true, isEffectivelyArchived: true } as const;
  /** A resource that is itself active but sits inside an archived folder. */
  const INSIDE_ARCHIVED_FOLDER = { status: 'active', isDeletable: true, isEffectivelyArchived: true } as const;

  const NOTE_HIDDEN = [
    'rename',
    'change-icon',
    'toggle-favorite',
    'duplicate',
    'move-to',
    'create-template',
    'reveal-in-finder',
    'copy-path',
    'archive',
  ];

  it('an archived Note offers only Restore and Delete on the topbar', () => {
    expect(ids(buildResourceActionMenu('note', ARCHIVED, 'topbar'))).toEqual(['restore', 'delete']);
  });

  it('an archived Note: none of the organizing/editing actions on any surface', () => {
    for (const surface of SURFACES) {
      for (const id of NOTE_HIDDEN) {
        expect(ids(buildResourceActionMenu('note', ARCHIVED, surface)), `${surface} ${id}`).not.toContain(id);
      }
    }
  });

  it('an archived Folder offers only Restore and Delete on the topbar', () => {
    expect(ids(buildResourceActionMenu('folder', ARCHIVED, 'topbar'))).toEqual(['restore', 'delete']);
  });

  it('an archived Folder: Favorite, Move, Copy path, Rename, Change icon, Reveal are hidden everywhere', () => {
    for (const surface of SURFACES) {
      const menu = ids(buildResourceActionMenu('folder', { ...ARCHIVED, sort: undefined }, surface));
      for (const id of ['rename', 'change-icon', 'toggle-favorite', 'move-to', 'reveal-in-finder', 'copy-path', 'archive']) {
        expect(menu, `${surface} ${id}`).not.toContain(id);
      }
    }
  });

  it('an archived Daily Note offers only Restore and Delete on the topbar', () => {
    expect(ids(buildResourceActionMenu('daily-note', ARCHIVED, 'topbar'))).toEqual(['restore', 'delete']);
  });

  it('an archived Daily Note: Copy path, Reveal, Save as template and Archive are hidden everywhere', () => {
    for (const surface of SURFACES) {
      const menu = ids(buildResourceActionMenu('daily-note', ARCHIVED, surface));
      for (const id of ['copy-path', 'reveal-in-finder', 'create-template', 'archive']) {
        expect(menu, `${surface} ${id}`).not.toContain(id);
      }
    }
  });

  it('an archived Asset (a file): reorganizing actions are hidden; Download, Restore and Delete are what is offered', () => {
    const context = { assetKind: 'image', setAsCoverImage: 'enabled', ...ARCHIVED } as const;

    for (const surface of SURFACES) {
      const menu = ids(buildResourceActionMenu('asset', context, surface));
      for (const id of ['rename', 'move-to', 'set-as-cover-image', 'reveal-in-finder', 'copy-path', 'archive', 'toggle-favorite']) {
        expect(menu, `${surface} ${id}`).not.toContain(id);
      }
    }
    // The overlay is where an archived file is opened: viewing it, downloading it, and its own two actions.
    expect(ids(buildResourceActionMenu('asset', context, 'overlay'))).toEqual(['download', 'restore', 'delete']);
  });

  it('an archived PDF offers Restore and Delete (Download is image-only)', () => {
    expect(ids(buildResourceActionMenu('asset', { assetKind: 'pdf', ...ARCHIVED }, 'overlay'))).toEqual(['restore', 'delete']);
  });

  it('the sidebar never lists an archived file, so it offers no Restore or Delete there', () => {
    const menu = ids(buildResourceActionMenu('asset', { assetKind: 'image', ...ARCHIVED }, 'sidebar'));

    expect(menu).not.toContain('restore');
    expect(menu).not.toContain('delete');
  });

  it('an asset inside an archived folder (not archived by itself) can be deleted but not restored on its own', () => {
    const menu = ids(buildResourceActionMenu('asset', { assetKind: 'image', status: 'active', isEffectivelyArchived: true, isDeletable: true }, 'overlay'));

    expect(menu).toEqual(['download', 'delete']);
  });

  it('an active asset keeps its ordinary actions and gains neither Restore nor Delete', () => {
    const menu = ids(buildResourceActionMenu('asset', { assetKind: 'image', status: 'active' }, 'overlay'));

    expect(menu).toEqual(expect.arrayContaining(['move-to', 'archive', 'download']));
    expect(menu).not.toContain('restore');
    expect(menu).not.toContain('delete');
  });

  it('a remote image never offers Restore or Delete', () => {
    const menu = ids(buildResourceActionMenu('asset', { assetKind: 'image', isRemote: true, status: 'active' }, 'overlay'));

    expect(menu).not.toContain('restore');
    expect(menu).not.toContain('delete');
  });

  it('a resource INSIDE an archived folder is treated like an archived one, even with an active own status', () => {
    for (const kind of ['note', 'daily-note', 'folder'] as const) {
      const menu = ids(buildResourceActionMenu(kind, INSIDE_ARCHIVED_FOLDER, 'topbar'));

      for (const id of NOTE_HIDDEN) {
        expect(menu, `${kind} ${id}`).not.toContain(id);
      }
      // Delete is reachable (it is an Archive descendant); Restore is the archived root's own action.
      expect(menu, kind).toContain('delete');
      expect(menu, kind).not.toContain('restore');
    }
  });

  it('nothing in an archived resource\'s menu is rendered disabled', () => {
    for (const kind of ['note', 'daily-note', 'folder'] as const) {
      for (const surface of SURFACES) {
        expect(buildResourceActionMenu(kind, ARCHIVED, surface).filter((item) => item.disabled), `${kind} ${surface}`).toEqual([]);
      }
    }
  });

  it('Restore and Delete remain on the topbar for an archived Note, Daily Note and Folder', () => {
    for (const kind of ['note', 'daily-note', 'folder'] as const) {
      const menu = ids(buildResourceActionMenu(kind, ARCHIVED, 'topbar'));
      expect(menu, kind).toEqual(expect.arrayContaining(['restore', 'delete']));
    }
  });

  it('an active resource is unaffected', () => {
    const menu = ids(buildResourceActionMenu('note', { status: 'active', isEffectivelyArchived: false }, 'topbar'));
    expect(menu).toEqual(expect.arrayContaining(['toggle-favorite', 'duplicate', 'move-to', 'copy-path']));
  });
});

describe('Hide / Show references (ADR-052)', () => {
  const refs = (kind: 'note' | 'daily-note', context: Parameters<typeof buildResourceActionMenu>[1], surface: 'topbar' | 'sidebar' | 'favorites' = 'topbar') =>
    buildResourceActionMenu(kind, context, surface).find((item) => item.id === 'toggle-references');

  it.each(['note', 'daily-note'] as const)('%s: sits in the view group, between Save as template and Reveal in Finder, divided on both sides', (kind) => {
    const menu = buildResourceActionMenu(kind, { status: 'active' }, 'topbar');
    const order = ids(menu);

    expect(order.indexOf('toggle-references')).toBe(order.indexOf('create-template') + 1);
    // A Daily Note's topbar omits Reveal in Finder, so its location group opens with Copy path.
    const next = kind === 'note' ? 'reveal-in-finder' : 'copy-path';
    expect(order.indexOf('toggle-references')).toBe(order.indexOf(next) - 1);
    expect(dividedIds(menu)).toEqual(expect.arrayContaining(['toggle-references', next]));
  });

  it('the label names what the click does, and the icon is the branch icon', () => {
    expect(refs('note', { status: 'active' })).toMatchObject({ label: 'Hide references', icon: 'branch' });
    expect(refs('note', { status: 'active', referencesHidden: false })).toMatchObject({ label: 'Hide references' });
    expect(refs('note', { status: 'active', referencesHidden: true })).toMatchObject({ label: 'Show references' });
  });

  it('is offered regardless of anything about the note\'s references (availability is not coupled to detection)', () => {
    expect(refs('note', { status: 'active', referencesHidden: true })?.disabled).toBeUndefined();
    expect(refs('note', { status: 'active', referencesHidden: false })?.disabled).toBeUndefined();
  });

  it('a draft sees it disabled on the topbar (persistedOnly)', () => {
    expect(refs('note', { isDraft: true })?.disabled).toBe(true);
  });

  it.each([{ status: 'archived' as const, isDeletable: true }, { status: 'active' as const, isEffectivelyArchived: true }])(
    'is hidden for an archived note (%o)',
    (context) => {
      expect(refs('note', context)).toBeUndefined();
      expect(refs('daily-note', context)).toBeUndefined();
    }
  );

  it('is a topbar-only action: the sidebar and Favorites never list it, and no other kind has it', () => {
    expect(refs('note', { status: 'active' }, 'sidebar')).toBeUndefined();
    expect(refs('note', { status: 'active' }, 'favorites')).toBeUndefined();
    for (const kind of ['folder', 'asset', 'tag', 'task'] as const) {
      expect(ids(buildResourceActionMenu(kind, { status: 'active' }, 'topbar'))).not.toContain('toggle-references');
    }
  });
});

describe('danger variant', () => {
  const variantOf = (items: { id: string; variant?: string }[], id: string) => items.find((item) => item.id === id)?.variant;

  it('Move to archive (archive) carries variant danger on every kind and surface that lists it', () => {
    for (const kind of ['note', 'daily-note', 'folder', 'asset'] as const) {
      for (const surface of ['sidebar', 'favorites', 'topbar', 'overlay'] as const) {
        const items = buildResourceActionMenu(kind, { status: 'active', assetKind: 'image' }, surface);
        if (ids(items).includes('archive')) {
          expect(variantOf(items, 'archive')).toBe('danger');
        }
      }
    }
    expect(ids(buildResourceActionMenu('note', { status: 'active' }, 'sidebar'))).toContain('archive');
  });

  it('Delete permanently and the tag/task Delete carry variant danger', () => {
    expect(variantOf(buildResourceActionMenu('note', { status: 'archived', isDeletable: true }, 'topbar'), 'delete')).toBe('danger');
    expect(variantOf(buildResourceActionMenu('tag', {}, 'sidebar'), 'delete')).toBe('danger');
    expect(variantOf(buildResourceActionMenu('task', { executable: ['delete'] }, 'sidebar'), 'delete')).toBe('danger');
  });

  it('no other action carries a variant', () => {
    const withVariant = new Set(['archive', 'delete']);
    for (const kind of Object.keys(RESOURCE_ACTIONS) as ResourceKind[]) {
      for (const definition of RESOURCE_ACTIONS[kind]) {
        expect(definition.variant === 'danger').toBe(withVariant.has(definition.id));
      }
    }
    const items = buildResourceActionMenu('note', { status: 'active', isDeletable: true }, 'sidebar');
    expect(items.filter((item) => item.variant).map((item) => item.id)).toEqual(['archive']);
  });
});

describe('cover-image kind: the right-click menu of a page cover', () => {
  const menu = (executable: string[]) => buildResourceActionMenu('cover-image', { executable }, 'context');

  it('lists Copy and Copy URL, in that order and one group, when both are executable', () => {
    const items = menu(['copy-image', 'copy-image-address']);

    expect(items.map((item) => item.label)).toEqual(['Copy', 'Copy URL']);
    expect(ids(items)).toEqual(['copy-image', 'copy-image-address']);
    expect(dividedIds(items)).toEqual([]);
  });

  it('lists only what the page can execute', () => {
    expect(ids(menu(['copy-image-address']))).toEqual(['copy-image-address']);
    expect(ids(menu(['copy-image']))).toEqual(['copy-image']);
    expect(ids(menu([]))).toEqual([]);
  });
});

describe('note locking is exclusive to the page topbar', () => {
  it.each(['note', 'daily-note'] as const)('%s exposes lock and unlock only on the topbar', kind => {
    for (const isLocked of [false, true]) {
      const context = { status: 'active' as const, canToggleLock: true, isLocked };
      expect(buildResourceActionMenu(kind, context, 'topbar').find(item => item.id === 'toggle-lock')).toMatchObject({
        label: isLocked ? 'Unlock note' : 'Lock note',
        icon: 'lock',
      });
      for (const surface of ['sidebar', 'favorites', 'context', 'overlay', 'assets-collection'] as const) {
        expect(ids(buildResourceActionMenu(kind, context, surface))).not.toContain('toggle-lock');
      }
    }
  });

  it('does not offer locking for drafts or archived notes', () => {
    expect(ids(buildResourceActionMenu('note', { isDraft: true, canToggleLock: true }, 'topbar'))).not.toContain('toggle-lock');
    expect(ids(buildResourceActionMenu('note', { status: 'archived', canToggleLock: true }, 'topbar'))).not.toContain('toggle-lock');
  });

  it('continues suppressing editing actions for locked sidebar and collection notes', () => {
    for (const surface of ['sidebar', 'favorites', 'context'] as const) {
      const items = ids(buildResourceActionMenu('note', { status: 'active', isLocked: true }, surface));
      for (const id of ['rename', 'change-icon', 'toggle-favorite', 'duplicate']) expect(items).not.toContain(id);
    }
  });
});


describe('shared media layout', () => {
  it('keeps move and destructive sections direct and preserves nested path actions', () => {
    const source = buildResourceActionMenu('asset', {
      assetKind: 'image', setAsCoverImage: 'enabled', executable: ['copy-image', 'reveal-in-clutter'],
    }, 'overlay');
    const menu = buildMediaActionMenu(source, { remove: { id: 'remove-embed', label: 'Remove', variant: 'danger' } });
    expect(ids(menu)).toEqual(['set-as-cover-image', 'copy-image', 'move-to', 'reveal-in-clutter', 'reveal-in-finder', 'copy-path', 'download', 'archive', 'remove-embed']);
    expect(dividedIds(menu)).toEqual(['move-to', 'reveal-in-clutter', 'archive', 'remove-embed']);
    expect(menu.find(item => item.id === 'copy-path')?.submenu).toEqual(source.find(item => item.id === 'copy-path')?.submenu);
    expect(menu.some(item => item.panel)).toBe(false);
  });

  it('does not create empty groups or leading dividers when capabilities are absent', () => {
    const item = { id: 'download', label: 'Download', separatorBefore: true };
    expect(buildMediaActionMenu([])).toEqual([]);
    expect(buildMediaActionMenu([item])).toEqual([{ ...item, separatorBefore: false }]);
    expect(buildMediaActionMenu([{ id: 'move-to', label: 'Move to…' }])).toEqual([{ id: 'move-to', label: 'Move to…', separatorBefore: false }]);
  });
});


describe('inline PDF and image share the occurrence action policy', () => {
  it('admits identical common actions and rejects asset lifecycle and image-only actions for PDFs', () => {
    const grants = ['move-to', 'reveal-in-clutter', 'reveal-in-finder', 'copy-link', 'download', 'archive', 'rename', 'restore', 'delete'];
    const image = buildInlineMediaFileMenu(grants, 'image', false);
    const pdf = buildInlineMediaFileMenu([...grants, 'copy-image', 'set-as-cover-image', 'save-to-vault'], 'pdf', false);
    expect(pdf).toEqual(image);
    expect(pdf.map(item => item.id)).toEqual(['move-to', 'reveal-in-clutter', 'reveal-in-finder', 'copy-link', 'download']);
    expect(pdf.find(item => item.id === 'copy-link')?.submenu).toBeUndefined();
  });
});
