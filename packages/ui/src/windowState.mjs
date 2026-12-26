import { parseNavigation } from './navigation.mjs';
import { initialSidebarState, parseSidebarState } from './features/sidebar/sidebarState.mjs';

/** One UI-owned decoder for persisted window snapshots and their read-only
 * diagnostics. The storage host keeps this payload opaque. */
export function parseWindowState(value) {
  if (value?.version === 2) {
    const keys = Object.keys(value).sort().join();
    if (keys !== 'navigation,sidebar,version' && keys !== 'autoHideTabs,navigation,sidebar,version')
      throw Error('INVALID_WINDOW_STATE');
    if (value.autoHideTabs !== undefined && typeof value.autoHideTabs !== 'boolean')
      throw Error('INVALID_WINDOW_STATE');
    return {
      navigation: parseNavigation(value.navigation),
      sidebar: parseSidebarState(value.sidebar),
      autoHideTabs: value.autoHideTabs ?? true,
    };
  }
  return { navigation: parseNavigation(value), sidebar: initialSidebarState(), autoHideTabs: true };
}
