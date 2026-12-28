// Desktop presentation only. The actual CSS transition owns timing and reversal;
// native receives one bounded plan, never a stream of per-frame positions.
export function observeTrafficLights(root, present) {
  if (typeof present !== 'function') return () => {};
  const view = root.ownerDocument.defaultView;
  const reduced = view.matchMedia('(prefers-reduced-motion: reduce)');
  const watched = new WeakSet();
  const identities = new WeakMap();
  let nextIdentity = 0, sequence = 0, previous, frame, disposed = false;
  const schedule = () => {
    if (!disposed && frame === undefined) frame = view.requestAnimationFrame(update);
  };
  const update = () => {
    frame = undefined;
    const workspace = root.querySelector('.workspace');
    const panel = workspace?.querySelector('.workspace__sidebar-slot > .sidebar');
    const controls = panel?.querySelector('.sidebar__controls');
    const button = controls?.querySelector('button');
    if (!panel || !button) {
      if (previous !== 'empty') present({ sequence: ++sequence, x: 16, y: 26,
        fromX: 16, fromY: 26, startedAt: Date.now(), duration: 0, curve: [0.45, 0, 0.15, 1] });
      previous = 'empty';
      return;
    }
    controls.setAttribute('data-tauri-drag-region', '');
    panel.querySelector('.sidebar__header')?.setAttribute('data-tauri-drag-region', '');
    const style = view.getComputedStyle(workspace);
    const inset = Number.parseFloat(style.getPropertyValue('--sidebar-panel-inset')) || 0;
    const shown = workspace.dataset.sidebarCollapsed !== 'true' || workspace.hasAttribute('data-sidebar-floating');
    const x = 16 + (shown ? inset : -panel.offsetWidth);
    const y = inset + button.offsetTop + button.offsetHeight / 2;
    const slide = reduced.matches ? undefined : panel.getAnimations().find(animation =>
      animation.transitionProperty === 'transform' && animation.playState !== 'finished');
    if (slide && !watched.has(slide)) {
      watched.add(slide);
      identities.set(slide, ++nextIdentity);
      slide.finished.then(schedule, schedule);
    }
    // Wait for the CSS transition's actual start; native must not move first.
    if (slide?.pending || (slide && slide.currentTime === null)) {
      slide.ready.then(schedule, schedule);
      return;
    }
    const timing = slide?.effect.getComputedTiming();
    const progress = timing?.progress;
    const moving = slide && Number.isFinite(progress) && progress >= 0 && progress < 1 && timing.activeDuration > 0;
    const bounds = panel.getBoundingClientRect(), buttonBounds = button.getBoundingClientRect();
    const renderedX = 16 + bounds.left;
    const renderedY = buttonBounds.top + buttonBounds.height / 2;
    if (![renderedX, renderedY].every(Number.isFinite)) return;
    // No observable transition is not evidence that the panel has arrived.
    // Keep the previous native state until CSS exposes a motion plan or the
    // rendered controls are at their end pose. Lifecycle events retry the read.
    const tolerance = 0.5 / (view.devicePixelRatio || 1);
    if (!moving && (Math.abs(renderedX - x) > tolerance || Math.abs(renderedY - y) > tolerance)) return;
    const curve = (moving ? slide.effect.getTiming().easing : style.getPropertyValue('--sidebar-slide-easing'))
      .match(/[\d.]+/g)?.map(Number);
    if (!curve || curve.length !== 4) return;
    const key = JSON.stringify([x, y, moving ? identities.get(slide) : null, moving ? panel.offsetWidth : null]);
    if (key === previous) return;
    const now = Date.now();
    const plan = { sequence: sequence + 1, x, y, fromX: x, fromY: y,
      startedAt: now, duration: 0, curve };
    if (moving) {
      // Effect progress already includes CSS easing. Recover the actual start
      // without parsing percentage transforms or implementing another easing driver.
      plan.fromX = (renderedX - x * progress) / (1 - progress);
      plan.fromY = (renderedY - y * progress) / (1 - progress);
      plan.startedAt = now - Number(slide.currentTime);
      plan.duration = timing.activeDuration / 1000;
    }
    if (![plan.x, plan.y, plan.fromX, plan.fromY].every(value => Number.isFinite(value) && Math.abs(value) <= 10000)) return;
    sequence = plan.sequence;
    previous = key;
    present(plan);
  };
  const observer = new view.MutationObserver(records => {
    if (records.some(record => record.target.matches?.('.workspace') ||
      (record.type === 'childList' && [...record.addedNodes, ...record.removedNodes].some(node =>
        node.matches?.('.workspace') || node.querySelector?.('.workspace')))))
      schedule();
  });
  observer.observe(root, { subtree: true, childList: true, attributes: true,
    attributeFilter: ['data-sidebar-collapsed', 'data-sidebar-floating', 'style'] });
  const transitionEvents = ['transitionrun', 'transitionstart', 'transitioncancel', 'transitionend'];
  const onTransition = event => {
    if (event.propertyName === 'transform' && !event.pseudoElement &&
      event.target === root.querySelector('.workspace__sidebar-slot > .sidebar')) schedule();
  };
  for (const event of transitionEvents) root.addEventListener(event, onTransition);
  view.addEventListener('resize', schedule);
  reduced.addEventListener('change', schedule);
  schedule();
  return () => {
    disposed = true;
    observer.disconnect();
    for (const event of transitionEvents) root.removeEventListener(event, onTransition);
    view.removeEventListener('resize', schedule);
    reduced.removeEventListener('change', schedule);
    if (frame !== undefined) view.cancelAnimationFrame(frame);
  };
}
