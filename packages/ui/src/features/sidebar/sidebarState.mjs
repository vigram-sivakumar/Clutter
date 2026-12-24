const ID = /^[a-zA-Z0-9_-]{1,128}$/;
export function initialSidebarState() {
  return { activeView: 'notes', sections: { favorites: true, recent: true, folders: true }, folders: {}, limits: {},
    selected: null, visible: true, width: null };
}

/** Window/Space UI state only. Sort and manual order are shared Core view data. */
export function parseSidebarState(value) {
  const object = input => input && typeof input === 'object' && !Array.isArray(input);
  const flags = input => object(input) && Object.keys(input).length <= 10000 &&
    Object.entries(input).every(([key, flag]) => ID.test(key) && typeof flag === 'boolean');
  if (!object(value) || Object.keys(value).sort().join() !== 'activeView,folders,limits,sections,selected,visible,width' ||
      !['notes', 'daily-notes', 'tasks', 'tags'].includes(value.activeView) ||
      // A state saved before Recent existed has no `recent` flag; it reads as open.
      !flags(value.sections) || !['favorites,folders', 'favorites,folders,recent'].includes(Object.keys(value.sections).sort().join()) ||
      !flags(value.folders) || !flags(value.limits) ||
      !(value.selected === null || typeof value.selected === 'string' && ID.test(value.selected)) ||
      typeof value.visible !== 'boolean' ||
      !(value.width === null || Number.isFinite(value.width) && value.width > 0 && value.width <= 4096))
    throw Error('INVALID_SIDEBAR_STATE');
  const state = structuredClone(value);
  if (state.sections.recent === undefined) state.sections.recent = true;
  return state;
}
