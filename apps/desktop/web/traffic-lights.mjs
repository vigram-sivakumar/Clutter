// Native chrome follows the shared UI's declared layout. No native APIs or
// platform globals belong in the shared React app; send one target per change.
export function observeTrafficLights(root, present) {
  if (typeof present !== 'function') return () => {};
  const view = root.ownerDocument.defaultView;
  const reduced = view.matchMedia('(prefers-reduced-motion: reduce)');
  let previous;
  let frame;
  let animate = false;
  let disposed = false;
  const update = () => {
    frame = undefined;
    const workspace = root.querySelector('.workspace');
    const panel = workspace?.querySelector('.workspace__sidebar-slot > .sidebar');
    const controls = panel?.querySelector('.sidebar__controls');
    const button = controls?.querySelector('button');
    if (!panel || !button) {
      present({ x: 16, y: 26, duration: 0, curve: [0.45, 0, 0.15, 1] });
      previous = undefined;
      return;
    }
    // Preserve empty-header window dragging now that the sidebar is above
    // the shell's drag region. Buttons keep their own ordinary hit targets.
    controls.setAttribute('data-tauri-drag-region', '');
    panel.querySelector('.sidebar__header')?.setAttribute('data-tauri-drag-region', '');
    const style = view.getComputedStyle(workspace);
    const inset = Number.parseFloat(style.getPropertyValue('--sidebar-panel-inset')) || 0;
    const collapsed = workspace.dataset.sidebarCollapsed === 'true';
    const shown = !collapsed || workspace.hasAttribute('data-sidebar-floating');
    const curve = style.getPropertyValue('--sidebar-slide-easing').match(/[\d.]+/g)?.map(Number);
    if (!curve || curve.length !== 4) return;
    // offset geometry is unaffected by the panel's running transform. In this
    // shell the workspace starts at the window origin; controls centre owns y.
    const target = {
      x: 16 + (shown ? inset : -panel.offsetWidth),
      y: inset + button.offsetTop + button.offsetHeight / 2,
      duration: previous && animate && !reduced.matches
        ? Number.parseFloat(style.getPropertyValue('--layout-transition-duration')) / 1000 : 0,
      curve,
    };
    animate = false;
    // A resize can reset native titlebar geometry even with the same target.
    present(target);
    previous = target;
  };
  const schedule = (motion) => {
    if (disposed) return;
    animate ||= motion;
    if (frame === undefined) frame = view.requestAnimationFrame(update);
  };
  const observer = new view.MutationObserver(records => {
    if (records.some(record => record.target.matches?.('.workspace') ||
      (record.type === 'childList' && [...record.addedNodes, ...record.removedNodes].some(node =>
        node.matches?.('.workspace') || node.querySelector?.('.workspace')))))
      schedule(true);
  });
  observer.observe(root, { subtree: true, childList: true, attributes: true,
    attributeFilter: ['data-sidebar-collapsed', 'data-sidebar-floating', 'style'] });
  const resize = () => schedule(false);
  view.addEventListener('resize', resize);
  reduced.addEventListener('change', resize);
  schedule(false);
  const stop = () => {
    disposed = true;
    observer.disconnect();
    view.removeEventListener('resize', resize);
    reduced.removeEventListener('change', resize);
    if (frame !== undefined) view.cancelAnimationFrame(frame);
  };
  stop.refresh = resize;
  return stop;
}
