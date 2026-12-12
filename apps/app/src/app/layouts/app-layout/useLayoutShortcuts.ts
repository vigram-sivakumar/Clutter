import { useRef, type FocusEvent, type RefObject } from 'react';
import { isFocusAvailable } from '@shared/interaction/focusAvailability';
import { captureRovingFocusPosition, isRovingFocusAvailable, sequentialFocusStops, type RovingFocusPosition } from '@shared/interaction/focusNavigation';
import type { ActiveView } from '@core/workspace/Workspace';
import { useShortcutHandlers } from '@app/shortcuts/ShortcutsProvider';
import type { SidebarTab } from '@core/application/workspace/WorkspaceSessionStore';

interface LayoutShortcutTargets {
  readonly navigation: {
    back(): void;
    forward(): void;
  };
  readonly workspace: { setActiveSidebarTab(tab: SidebarTab): void };
  readonly isSidebarVisible: boolean;
  readonly toggleSidebar: () => void;
  /** Opens the Search overlay (⌘K / Ctrl+K) — Search is an overlay, not a sidebar panel. */
  readonly openSearch: () => void;
  readonly regions: {
    sidebar: RefObject<HTMLElement>;
    page: RefObject<HTMLElement>;
    pageIdentity: ActiveView | null;
  };
}

type Region = 'sidebar' | 'page';
interface RememberedFocus {
  target: HTMLElement;
  position?: RovingFocusPosition;
  pageIdentity: ActiveView | null;
}

/**
 * The shortcuts whose actions the layout owns: history, the sidebar and its tabs, and Search. Each runs the function the
 * matching control already runs — the top bar's back/forward buttons (`navigation.back()` / `forward()`, no-ops when
 * there is nothing to go to), the sidebar toggle and the sidebar's tab switcher.
 * A tab shortcut also shows the sidebar when it is collapsed, since the tab is only visible there.
 */
export function useLayoutShortcuts({
  navigation,
  workspace,
  isSidebarVisible,
  toggleSidebar,
  openSearch,
  regions,
}: LayoutShortcutTargets) {
  // Two layout-owned regions, not a registry of individual controls.
  // Record actual focus, including ordinary Tab or pointer entry. The
  // current page identity prevents restoring a stale control on navigation.
  const memory = useRef<Partial<Record<Region, RememberedFocus>>>({});
  function rememberRegionFocus(event: FocusEvent<HTMLElement>) {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !isFocusAvailable(target)) return;
    const region = regions.sidebar.current?.contains(target) ? 'sidebar'
      : regions.page.current?.contains(target) ? 'page' : undefined;
    if (!region || target.tabIndex < 0) return;
    memory.current[region] = { target, position: captureRovingFocusPosition(target), pageIdentity: regions.pageIdentity };
  }

  function moveRegion(reverse: boolean) {
    const active = document.activeElement;
    const available: Region[] = isSidebarVisible ? ['sidebar', 'page'] : ['page'];
    const live = available.filter(region => {
      const root = regions[region].current;
      return root && isFocusAvailable(root);
    });
    if (!live.length) return;
    const index = live.findIndex(region => regions[region].current?.contains(active));
    // With only one available region, do not jump within it again.
    if (live.length === 1 && index === 0) return;
    const next = live[index < 0 ? (reverse ? live.length - 1 : 0)
      : (index + (reverse ? -1 : 1) + live.length) % live.length]!;
    const root = regions[next].current!;
    const saved = memory.current[next];
    const valid = saved && root.contains(saved.target) && saved.target.tabIndex >= 0 &&
      (next !== 'page' || saved.pageIdentity === regions.pageIdentity) &&
      (saved.position ? isRovingFocusAvailable(saved.position.root, saved.target, saved.position.id) : isFocusAvailable(saved.target));
    // Enter the actual page body before its chrome on first arrival. The
    // same DOM rule covers collections, editor and empty-state actions.
    const entry = next === 'page' ? root.querySelector<HTMLElement>('[data-region-entry]') : null;
    const candidates = [...new Set([...(valid ? [saved.target] : []),
      ...(entry ? sequentialFocusStops(entry) : []), ...sequentialFocusStops(root)])];
    for (const target of candidates) {
      target.focus();
      if (document.activeElement === target) return;
    }
  }
  const showTab = (tab: SidebarTab) => () => {
    workspace.setActiveSidebarTab(tab);
    if (!isSidebarVisible) toggleSidebar();
  };
  useShortcutHandlers({
    'go-back': () => navigation.back(),
    'go-forward': () => navigation.forward(),
    'next-region': () => moveRegion(false),
    'previous-region': () => moveRegion(true),
    'toggle-sidebar': toggleSidebar,
    'go-notes': showTab('notes'),
    'go-daily-notes': showTab('daily-notes'),
    'go-tasks': showTab('tasks'),
    'go-tags': showTab('tags'),
    'open-search': openSearch,
  });
  return { onRegionFocusCapture: rememberRegionFocus };
}
