import { parseNavigation } from './navigation.mjs';
import { initialSidebarState, parseSidebarState } from './features/sidebar/sidebarState.mjs';

/** One UI-owned decoder for persisted window snapshots and their read-only
 * diagnostics. The storage host keeps this payload opaque. */
export function parseWindowState(value) {
  if (value?.version === 2) {
    if (Object.keys(value).sort().join() !== 'navigation,sidebar,version') throw Error('INVALID_WINDOW_STATE');
    return { navigation: parseNavigation(value.navigation), sidebar: parseSidebarState(value.sidebar) };
  }
  return { navigation: parseNavigation(value), sidebar: initialSidebarState() };
}
