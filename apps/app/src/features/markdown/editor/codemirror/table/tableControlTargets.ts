/** The table owns these controls even when they are outside real cells.
 * Shared by document-level frame selection and table-level pointer routing:
 * the frame sweep must never claim an interactive table control before its
 * own delegated pointer handler runs. The selection outline is not a control.
 */
export const TABLE_HANDLE_CONTROL_SELECTOR = [
  '.cm-table-row-handle', '.cm-table-column-handle',
  '.cm-table-row-handle-hit', '.cm-table-column-handle-hit',
  '.cm-table-axis-active-handle', '.cm-table-axis-dot',
].join(', ');
export const TABLE_CONTROL_SELECTOR = `button, .cm-table-quick-add-track, ${TABLE_HANDLE_CONTROL_SELECTOR}`;

// Presentation-only suppression leases belong to the live pointer gestures.
// Multiple gesture cleanups must not re-enable another gesture's controls.
const quickAddLeases = new WeakMap<HTMLElement, Set<symbol>>();

export function tableQuickAddSuppressed(wrapper: HTMLElement): boolean {
  return !!quickAddLeases.get(wrapper)?.size;
}

export function suppressTableQuickAdd(wrapper: HTMLElement): () => void {
  const leases = quickAddLeases.get(wrapper) ?? new Set<symbol>();
  quickAddLeases.set(wrapper, leases);
  const lease = Symbol();
  leases.add(lease);
  wrapper.setAttribute('data-table-quick-add-suppressed', '');
  wrapper.querySelectorAll<HTMLButtonElement>('.cm-table-quick-add').forEach(button => { button.disabled = true; });
  return () => {
    if (!leases.delete(lease) || leases.size) return;
    quickAddLeases.delete(wrapper);
    wrapper.removeAttribute('data-table-quick-add-suppressed');
    wrapper.querySelectorAll<HTMLButtonElement>('.cm-table-quick-add').forEach(button => { button.disabled = false; });
  };
}
